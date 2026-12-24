// The "Backup & restore" dialog and the reminder banner. A restore file is untrusted input: it is size-checked
// before reading, validated by parseBackup, previewed, and only written after Josie confirms. Mirrors
// BudgetBrotha's backupPanel.ts.
import { MAX_BACKUP_BYTES, backupFileName, createBackup, parseBackup, serializeBackup, type BackupCounts, type BackupFile } from "./backup.js";
import { exportLessons, lessonCount, replaceAllLessons } from "./db.js";
import { addDays, longDate, mediumDate, nowStamp, today } from "./dates.js";

const LAST_BACKUP_KEY = "jojosplanner.lastBackup";
// One-shot flag so the page reloaded after a restore can say what was restored.
const RESTORED_KEY = "jojosplanner.restored";
const REMIND_AFTER_DAYS = 30;

const $ = <T extends HTMLElement>(selector: string): T => {
  const el = document.querySelector<T>(selector);
  if (!el) throw new Error(`Missing element ${selector}`);
  return el;
};

const dialog = (): HTMLDialogElement => $<HTMLDialogElement>("#backup-dialog");
const fileInput = (): HTMLInputElement => $<HTMLInputElement>("#backup-file");
const preview = (): HTMLDivElement => $<HTMLDivElement>("#restore-preview");

// The validated backup waiting for confirmation. Only parseBackup's freshly built records are kept, never the raw file.
let pending: { backup: BackupFile; counts: BackupCounts } | null = null;
let busy = false;

// Status messages go to a polite live region, errors to an alert region, so screen readers announce both.
function showStatus(text: string): void {
  $("#backup-error").replaceChildren();
  $("#backup-message").textContent = text;
}

// Imported text only ever reaches the page through textContent, so a hostile file can't inject markup.
function showError(text: string, details: string[] = []): void {
  $("#backup-message").textContent = "";
  const heading = Object.assign(document.createElement("p"), { textContent: text });
  const list = document.createElement("ul");
  for (const detail of details) list.append(Object.assign(document.createElement("li"), { textContent: detail }));
  $("#backup-error").replaceChildren(heading, ...(details.length ? [list] : []));
}

function setBusy(next: boolean): void {
  busy = next;
  for (const id of ["#backup-download", "#backup-restore", "#restore-safety-download", "#restore-confirm", "#restore-cancel"]) {
    $<HTMLButtonElement>(id).disabled = next;
  }
}

const lessonsLabel = (n: number): string => `${n.toLocaleString()} ${n === 1 ? "lesson" : "lessons"}`;

function describeCounts(counts: BackupCounts): string {
  if (!counts.from || !counts.to) return "no lessons";
  const range = counts.from === counts.to ? `on ${mediumDate(counts.from)}` : `from ${mediumDate(counts.from)} to ${mediumDate(counts.to)}`;
  return `${lessonsLabel(counts.lessons)} ${range}`;
}

// ---------- Last-backup status and reminder ----------

function readLastBackup(): string | null {
  try {
    const stamp = localStorage.getItem(LAST_BACKUP_KEY);
    // Anything that isn't a date stamp (hand-edited storage) is treated as "never".
    return stamp && /^\d{4}-\d{2}-\d{2}T/.test(stamp) ? stamp : null;
  } catch {
    return null;
  }
}

function rememberBackup(stamp: string): void {
  try {
    localStorage.setItem(LAST_BACKUP_KEY, stamp);
  } catch {
    // Storage unavailable: the backup still downloaded, the reminder just won't know about it.
  }
}

/** Updates the dialog's status line, the header dot and the reminder banner. Call after lessons change. */
export async function refreshBackupStatus(): Promise<void> {
  const last = readLastBackup();
  const count = await lessonCount();
  $("#backup-status").textContent =
    `${lessonsLabel(count)} saved on this device. ` + (last ? `Last backup: ${longDate(last.slice(0, 10))}.` : "No backup yet.");

  // Only nag when there's something to lose.
  const stale = !last || addDays(last.slice(0, 10), REMIND_AFTER_DAYS) < today();
  const remind = count > 0 && stale;
  $("#backup-dot").hidden = !remind;
  $("#backup-banner").hidden = !remind;
  $("#backup-banner-text").textContent = last
    ? `It's been over ${REMIND_AFTER_DAYS} days since your last backup.`
    : "Your lessons are only saved in this browser. Download a backup to keep them safe.";
}

// ---------- Download ----------

// Some browsers only start the download for an anchor that is in the document, and they start it
// asynchronously, so the blob URL has to outlive the click.
function downloadText(text: string, fileName: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: "application/json" }));
  const link = Object.assign(document.createElement("a"), { href: url, download: fileName, hidden: true });
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

// Exports everything and downloads it. Each export is run back through the validator, so a backup that
// wouldn't restore is still saved (better than nothing) but Josie is told. Returns the first problem, if any.
async function downloadBackup(prefix?: string): Promise<{ stamp: string; fileName: string; problem?: string }> {
  const stamp = nowStamp();
  const text = serializeBackup(createBackup(await exportLessons(), stamp));
  const check = parseBackup(text);
  const fileName = backupFileName(stamp, prefix);
  downloadText(text, fileName);
  return { stamp, fileName, problem: check.ok ? undefined : check.errors[0] };
}

async function onDownload(): Promise<void> {
  if (busy) return;
  setBusy(true);
  try {
    const { stamp, fileName, problem } = await downloadBackup();
    rememberBackup(stamp);
    if (problem) showError(`Backup downloaded, but it may not restore correctly: ${problem}`);
    else showStatus(`Downloaded as ${fileName}. Keep it somewhere safe; it isn't encrypted.`);
    await refreshBackupStatus();
  } catch (err) {
    showError(`Couldn't create the backup: ${errorText(err)}`);
  } finally {
    setBusy(false);
  }
}

// ---------- Restore: pick, validate, preview, confirm ----------

function hidePreview(): void {
  pending = null;
  preview().hidden = true;
}

async function showPreview(backup: BackupFile, counts: BackupCounts): Promise<void> {
  pending = { backup, counts };
  $("#restore-summary").textContent = `Backup from ${longDate(backup.exportedAt.slice(0, 10))}: ${describeCounts(counts)}.`;
  // The safety copy is a separate tap rather than part of the restore: a download started just before the page
  // reloads can lose its file name on Android.
  $("#restore-safety-message").textContent = "";
  $("#restore-safety").hidden = (await lessonCount()) === 0;
  preview().hidden = false;
  // Focus moves to the preview (tabindex="-1") so screen readers read what is about to happen.
  preview().focus();
}

async function onFilePicked(): Promise<void> {
  const file = fileInput().files?.[0];
  // Clear the input so picking the same file again still fires "change". The File object stays usable.
  fileInput().value = "";
  if (!file || busy) return;
  hidePreview();

  // Checked before reading anything. The name, extension and MIME type are only hints and aren't trusted.
  if (file.size === 0) return showError("This file is empty, so it can't be restored.");
  if (file.size > MAX_BACKUP_BYTES) {
    return showError(`This file is larger than ${MAX_BACKUP_BYTES / (1024 * 1024)} MB, too big to be a JojosPlanner backup.`);
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    return showError("This file couldn't be read.");
  }

  const result = parseBackup(text);
  if (!result.ok) return showError("This file can't be restored.", result.errors);
  showStatus("");
  await showPreview(result.backup, result.counts);
}

async function onSafetyDownload(): Promise<void> {
  if (busy || !pending) return;
  setBusy(true);
  const message = $("#restore-safety-message");
  try {
    const { stamp, fileName, problem } = await downloadBackup("before-restore");
    rememberBackup(stamp);
    message.textContent = problem
      ? `Downloaded as ${fileName}, but it may not restore correctly: ${problem}`
      : `Downloaded as ${fileName}. Once it has saved, you can replace your lessons.`;
  } catch (err) {
    message.textContent = `Couldn't download your current lessons: ${errorText(err)}`;
  } finally {
    setBusy(false);
  }
}

async function onConfirmRestore(): Promise<void> {
  if (busy || !pending) return;
  const { backup, counts } = pending;
  setBusy(true);
  try {
    // One all-or-nothing transaction: if it throws, the current lessons are untouched.
    await replaceAllLessons(backup.data.lessons);
    try {
      sessionStorage.setItem(RESTORED_KEY, `Restored ${describeCounts(counts)} from the backup of ${longDate(backup.exportedAt.slice(0, 10))}.`);
    } catch {
      // The reloaded page just won't show the confirmation.
    }
    showStatus("Restored. Reloading…");
    location.reload();
  } catch (err) {
    showError(`The restore failed and your lessons were not changed: ${errorText(err)}`);
    setBusy(false);
  }
}

const errorText = (err: unknown): string => (err instanceof Error ? err.message : String(err));

function openBackupDialog(): void {
  showStatus("");
  hidePreview();
  void refreshBackupStatus();
  dialog().showModal();
  $<HTMLButtonElement>("#backup-download").focus();
}

/** After the reload that follows a restore, reopen the dialog to say what happened. */
function showRestoredMessage(): void {
  let message: string | null = null;
  try {
    message = sessionStorage.getItem(RESTORED_KEY);
    sessionStorage.removeItem(RESTORED_KEY);
  } catch {
    return;
  }
  if (!message) return;
  openBackupDialog();
  showStatus(message);
}

export function initBackupPanel(): void {
  $("#open-backup").addEventListener("click", openBackupDialog);
  $("#backup-banner-open").addEventListener("click", openBackupDialog);
  $("#backup-close").addEventListener("click", () => dialog().close());
  $("#backup-download").addEventListener("click", () => void onDownload());
  $("#backup-restore").addEventListener("click", () => {
    if (!busy) fileInput().click();
  });
  fileInput().addEventListener("change", () => void onFilePicked());
  $("#restore-safety-download").addEventListener("click", () => void onSafetyDownload());
  $("#restore-confirm").addEventListener("click", () => void onConfirmRestore());
  $("#restore-cancel").addEventListener("click", () => {
    if (busy) return;
    hidePreview();
    showStatus("Restore cancelled. Nothing was changed.");
    $<HTMLButtonElement>("#backup-restore").focus();
  });
  // Don't let Escape close the dialog half way through a restore.
  dialog().addEventListener("cancel", (event) => {
    if (busy) event.preventDefault();
  });
  showRestoredMessage();
  void refreshBackupStatus();
}
