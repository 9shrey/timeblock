/**
 * Host integration. The Tauri implementation talks to Rust commands; the web one
 * (plain browser, e.g. the GitHub Pages build) uses sql.js + localStorage.
 */
import { isTauri } from "@tauri-apps/api/core";
import type { SqlDriver } from "@/data/drivers/SqlDriver";

export type SystemTheme = "light" | "dark";

export interface OpenedFile {
  path: string;
  contents: string;
}

export interface FileFilter {
  name: string;
  extensions: string[];
}

export const JSON_FILTER: FileFilter = { name: "JSON", extensions: ["json"] };
export const ICS_FILTER: FileFilter = { name: "Calendar", extensions: ["ics"] };
export const CSV_FILTER: FileFilter = { name: "CSV", extensions: ["csv"] };
export const TEXT_FILTER: FileFilter = { name: "Text", extensions: ["txt"] };

export interface BackupInfo {
  name: string;
  /** Unix seconds. */
  createdAt: number;
  sizeBytes: number;
}

export interface Platform {
  readonly kind: "tauri" | "web";
  createDriver(): Promise<SqlDriver>;
  /** Returns the backup path, or null where backups are unsupported (web). */
  backupNow(reason: string): Promise<string | null>;
  backupIfStale(maxAgeHours: number): Promise<string | null>;
  /** Newest first; empty where backups are unsupported (web). */
  listBackups(): Promise<BackupInfo[]>;
  /** Replaces the live data with a backup (after backing up the current data). Reload afterwards. */
  restoreBackup(name: string): Promise<void>;
  /** Save dialog; returns the path written, or null if cancelled. */
  saveTextFile(defaultName: string, contents: string, filter: FileFilter): Promise<string | null>;
  /** Open dialog; null if cancelled. */
  openTextFile(filter: FileFilter): Promise<OpenedFile | null>;
  dataDir(): Promise<string | null>;
  revealDataDir(): Promise<void>;
  systemTheme(): Promise<SystemTheme>;
  onSystemThemeChange(cb: (theme: SystemTheme) => void): Promise<() => void>;
  appVersion(): Promise<string>;
  /** Keeps the window open until queued writes are saved (desktop) or warns before leaving (web). */
  guardClose(writes: { flush(): Promise<void>; pending(): number }): Promise<void>;
  /**
   * Shows a desktop notification tagged with `id`, requesting permission first if it hasn't
   * been granted or denied yet. A denied permission (or an unsupported platform) makes this
   * a silent no-op.
   */
  notify(id: number, title: string, body: string): Promise<void>;
  /** Fires with `id` when the user clicks a notification shown by `notify`. */
  onNotificationClick(cb: (id: number) => void): Promise<() => void>;
  /** Rebuilds the tray menu: next block, goals to start a timer on, the running timer. No-op on web. */
  setTrayMenu(menu: TrayMenu): Promise<void>;
  /** Shows and focuses the main window (it may be hidden in the tray). No-op on web. */
  showWindow(): Promise<void>;
  /** Whether Timeblock opens in the tray when you log in; null where that isn't possible (web). */
  getAutostart(): Promise<boolean | null>;
  setAutostart(enabled: boolean): Promise<void>;
  /** Whether closing the window hides it to the tray instead of quitting. No-op on web. */
  setCloseToTray(enabled: boolean): Promise<void>;
  /** Fires when a tray menu action needing app state (not just show/hide/quit) is clicked. */
  onTrayAction(cb: (action: TrayAction) => void): Promise<() => void>;
  /**
   * GETs an `https://` URL as text (a calendar subscription). Desktop goes through the Tauri
   * http plugin, scoped to https; the browser uses `fetch`, which most calendar hosts block
   * with CORS. Rejects with a readable message on a network error or a non-2xx status.
   */
  fetchText(url: string): Promise<string>;
  /**
   * Plain HTTP request for the sync server. Desktop goes through the Tauri http plugin
   * (no CORS, scoped to https and localhost); the browser uses `fetch`. Rejects only on a
   * network failure; any status resolves.
   */
  request(url: string, init: RequestInit): Promise<Response>;
  /** The newer release, or null if up to date. Always null on web. Rejects if the check fails. */
  checkForUpdate(): Promise<UpdateInfo | null>;
  /**
   * Backs up, downloads and installs the update found by the last `checkForUpdate`, then
   * restarts. Reports download progress, then `installing`. Rejects if any step fails.
   */
  installUpdate(onProgress?: (progress: InstallProgress) => void): Promise<void>;
  /** Opens an `https://` link in the default browser. */
  openUrl(url: string): Promise<void>;
}

export interface UpdateInfo {
  version: string;
  /** Release notes (the CHANGELOG section, as Markdown), if the release has any. */
  notes: string | null;
  /** Installing asks for the system password (Linux .deb/.rpm installs go through pkexec). */
  needsPassword: boolean;
}

export type InstallProgress =
  | { phase: "downloading"; downloaded: number; /** Bytes, when the server sends a length. */ total: number | null }
  | { phase: "installing" };

export const RELEASES_URL = "https://github.com/9shrey/timeblock/releases/latest";

/** The body of a successful response, or a readable error for a failed one. */
export async function responseText(res: Response): Promise<string> {
  if (!res.ok) throw new Error(`The server answered ${res.status}${res.statusText ? ` ${res.statusText}` : ""}.`);
  return res.text();
}

/** `startGoal:<goal id>` starts a timer on that goal. */
export type TrayAction = "startTimer" | "stopTimer" | "confirmRestOfDay" | `startGoal:${string}`;

export interface TrayMenu {
  /** "Gym · 18:00" for the running or next plan block today; null if there is none. */
  nextBlock: string | null;
  /** Goals offered under "Start timer". */
  goals: { id: string; name: string }[];
  /** "Gym, 12m" while a timer runs: the menu then offers "Stop timer" instead. */
  running: string | null;
}

export { isTauri };

let platform: Promise<Platform> | null = null;

export function getPlatform(): Promise<Platform> {
  platform ??= (async () => {
    if (isTauri()) return (await import("./tauri")).tauriPlatform;
    return (await import("./web")).webPlatform;
  })();
  return platform;
}
