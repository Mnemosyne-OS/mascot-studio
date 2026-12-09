/**
 * The loops MusicLoop saved, offered as the montage's music.
 *
 * MusicLoop writes its WAVs in the folder the OS gives it, `Mnemosyne Apps/MusicLoop`, and its
 * pad mixes in `pads/` under it. That folder is a sibling of MascotStudio's own app folder, so it
 * is found from `dialog.appFolder` with no new host door. `dialog.readDir` lists it and
 * `dialog.mediaUrl` reads one file (both gated by `dialog:open`, which this cartridge holds).
 * No folder, or a folder with no sound in it, means no loops: the list says so.
 */

/** The folder name the OS gives MusicLoop (its display name, `appFolderName` on the host). */
export const MUSIC_LOOP_FOLDER = 'MusicLoop';
/** Sounds the host's `dialog.mediaUrl` serves and Web Audio decodes. */
export const LOOP_EXTENSIONS = ['wav', 'mp3', 'm4a', 'aac', 'flac', 'ogg', 'oga', 'opus'] as const;
/** Sub-folders read under MusicLoop's folder (one level), and loops listed in all. */
export const MAX_SUBFOLDERS = 12;
export const MAX_LOOPS = 300;
/** One loop file fetched whole: a 60 s WAV is about 10 MB. */
export const LOOP_FETCH_TIMEOUT_MS = 30_000;

export interface LoopEntry {
  /** File name, extension included. */
  name: string;
  path: string;
  /** '' for MusicLoop's folder itself, else the sub-folder's name (`pads`). */
  group: string;
  mtime: number;
}

export type LoopListing =
  | { kind: 'loops'; folder: string; loops: LoopEntry[] }
  | { kind: 'none'; folder: string };

/** The host's bridge, injected so the listing is testable without a frame. */
export type Invoke = <T>(action: string, payload?: unknown, timeoutMs?: number) => Promise<T>;

interface DirEntry {
  name?: unknown;
  path?: unknown;
  isDirectory?: unknown;
  mtime?: unknown;
}

/** MusicLoop's folder, next to this app's folder: `<…>/Mnemosyne Apps/MascotStudio` → `<…>/Mnemosyne Apps/MusicLoop`. */
export function musicLoopFolderOf(appFolder: string): string | null {
  const trimmed = appFolder.replace(/[\\/]+$/, '');
  const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (cut <= 0) return null;
  const sep = trimmed[cut];
  return `${trimmed.slice(0, cut)}${sep}${MUSIC_LOOP_FOLDER}`;
}

export function isLoopFile(name: string): boolean {
  const dot = name.lastIndexOf('.');
  if (dot <= 0) return false;
  return (LOOP_EXTENSIONS as readonly string[]).includes(name.slice(dot + 1).toLowerCase());
}

/** A file name without its extension, for the list and the music chip. */
export function loopLabel(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

/** The newest loops first inside a group; MusicLoop's own folder first, then the sub-folders by name. */
export function sortLoops(loops: LoopEntry[]): LoopEntry[] {
  return [...loops].sort((a, b) => {
    if (a.group !== b.group) {
      if (a.group === '') return -1;
      if (b.group === '') return 1;
      return a.group.localeCompare(b.group);
    }
    return b.mtime - a.mtime || a.name.localeCompare(b.name);
  });
}

async function readDir(invoke: Invoke, dirPath: string): Promise<DirEntry[] | null> {
  const res = await invoke<{ success?: boolean; files?: unknown; error?: string } | null>('dialog.readDir', { dirPath }, 15_000);
  if (!res || res.success === false || !Array.isArray(res.files)) return null;
  return res.files as DirEntry[];
}

function loopsIn(entries: DirEntry[], group: string): LoopEntry[] {
  const out: LoopEntry[] = [];
  for (const e of entries) {
    if (e.isDirectory === true || typeof e.name !== 'string' || typeof e.path !== 'string') continue;
    if (!isLoopFile(e.name)) continue;
    out.push({ name: e.name, path: e.path, group, mtime: typeof e.mtime === 'number' ? e.mtime : 0 });
  }
  return out;
}

/**
 * Lists MusicLoop's loops. A missing folder is `none`, never an error: MusicLoop may simply not
 * be installed. A refused `dialog.appFolder` (permission declined) throws its code.
 */
export async function listMusicLoopLoops(invoke: Invoke): Promise<LoopListing> {
  const res = await invoke<{ folder?: unknown }>('dialog.appFolder', {}, 0);
  const folder = typeof res?.folder === 'string' ? musicLoopFolderOf(res.folder) : null;
  if (!folder) throw new Error('NO_APP_FOLDER');
  const top = await readDir(invoke, folder);
  if (!top) return { kind: 'none', folder };
  const loops = loopsIn(top, '');
  const subs = top
    .filter((e) => e.isDirectory === true && typeof e.name === 'string' && typeof e.path === 'string')
    .slice(0, MAX_SUBFOLDERS);
  for (const sub of subs) {
    const inner = await readDir(invoke, sub.path as string);
    if (inner) loops.push(...loopsIn(inner, sub.name as string));
  }
  const sorted = sortLoops(loops).slice(0, MAX_LOOPS);
  return sorted.length ? { kind: 'loops', folder, loops: sorted } : { kind: 'none', folder };
}

/** The bytes of one loop, through a URL the host opens for that file only. */
export async function fetchLoopBytes(invoke: Invoke, path: string): Promise<ArrayBuffer> {
  const res = await invoke<{ success?: boolean; data?: { url?: string }; error?: string } | null>('dialog.mediaUrl', { filePath: path }, 15_000);
  const url = res?.success ? res.data?.url : undefined;
  if (!url) throw new Error(res?.error || 'NOT_READ');
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LOOP_FETCH_TIMEOUT_MS);
  try {
    const got = await fetch(url, { signal: controller.signal });
    if (!got.ok) throw new Error(`HTTP_${got.status}`);
    return await got.arrayBuffer();
  } finally {
    clearTimeout(timer);
  }
}
