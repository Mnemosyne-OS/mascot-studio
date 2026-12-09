/**
 * Animated sprite sheets other cartridges saved, offered as stage objects of the montage.
 *
 * Pixel FX writes each effect it exports as one PNG in `Mnemosyne Apps/Pixel FX/sheets/`, and the
 * file's name says how to cut it: `critters-wisp_128x104_96f_9x11_30fps_danger.png` is frames of
 * 128 x 104 px, 96 of them, on a 9 x 11 grid, read left to right then top to bottom, at 30 fps.
 * That name is the whole contract. Any cartridge that saves its visuals the same way, in a
 * `sheets/` folder of its own app folder, shows up here too, under its folder's name, with no
 * code to add: the sibling folders of MascotStudio's app folder are all looked at.
 *
 * Read through `dialog.appFolder`, `dialog.readDir` and `dialog.readFile` (a PNG comes back as a
 * data URL, which never taints the export canvas), all gated by `dialog:open`.
 *
 * A clip keeps its sheet as `prop: "sheet:<folder>/sheets/<file>"`, relative to `Mnemosyne Apps`:
 * the montage reopens on another machine where that root sits elsewhere, and the frame layout is
 * read back from the file name, so drawing never waits for a listing.
 */

/** The sub-folder of an app folder that holds its sheets. */
export const SHEETS_DIR = 'sheets';
/** What a stage clip's `prop` starts with when it is a sheet. */
export const SHEET_PROP_PREFIX = 'sheet:';
/** Sibling app folders looked into, and sheets listed in all. */
export const MAX_SOURCES = 24;
export const MAX_SHEETS = 400;
/**
 * A sheet decodes whole in memory (4 bytes a pixel). The biggest Pixel FX sheet is 6000 x 6080
 * (about 146 MB decoded): it still fits, anything past this does not get listed.
 */
export const MAX_SHEET_PIXELS = 40_000_000;
/** One frame's side, in px, and the frame rate, kept sane against a hand-renamed file. */
const MAX_FRAME_SIDE = 4096;
const MAX_FPS = 120;

/** How to cut a sheet into frames: what its file name says. */
export interface SheetMeta {
  /** The name before the layout, `critters-wisp`. */
  label: string;
  /** One frame, in px. */
  w: number;
  h: number;
  frames: number;
  cols: number;
  rows: number;
  fps: number;
}

export interface SheetEntry extends SheetMeta {
  /** The stage clip's `prop`. */
  id: string;
  /** The app folder it comes from, `Pixel FX`. */
  source: string;
  path: string;
  mtime: number;
}

/** One app folder that has a `sheets/` folder; `sheets` may be empty (nothing exported yet). */
export interface SheetSource {
  name: string;
  sheets: SheetEntry[];
}

export interface SheetListing {
  /** `<…>/Mnemosyne Apps`. */
  root: string;
  sources: SheetSource[];
}

/** The host's bridge, injected so the listing is testable without a frame. */
export type Invoke = <T>(action: string, payload?: unknown, timeoutMs?: number) => Promise<T>;

interface DirEntry {
  name?: unknown;
  path?: unknown;
  isDirectory?: unknown;
  mtime?: unknown;
}

const LAYOUT = /_(\d{1,5})x(\d{1,5})_(\d{1,5})f_(\d{1,4})x(\d{1,4})_(\d{1,3}(?:\.\d{1,3})?)fps(?=[_.-]|$)/i;

/** The frame layout a sheet's file name gives, or null when the name does not give one. */
export function parseSheetName(name: string): SheetMeta | null {
  if (!/\.png$/i.test(name)) return null;
  const m = LAYOUT.exec(name);
  if (!m || m.index <= 0) return null;
  const [w, h, frames, cols, rows] = m.slice(1, 6).map((v) => parseInt(v, 10));
  const fps = parseFloat(m[6]);
  if (!(w >= 1 && h >= 1 && w <= MAX_FRAME_SIDE && h <= MAX_FRAME_SIDE)) return null;
  if (!(frames >= 1 && cols >= 1 && rows >= 1 && frames <= cols * rows)) return null;
  if (!(fps > 0 && fps <= MAX_FPS)) return null;
  if (cols * w * rows * h > MAX_SHEET_PIXELS) return null;
  return { label: name.slice(0, m.index), w, h, frames, cols, rows, fps };
}

/** A label for people: `critters-wisp` reads `critters wisp`. */
export function sheetLabel(meta: Pick<SheetMeta, 'label'>): string {
  return meta.label.replace(/[-_]+/g, ' ').trim();
}

export function isSheetProp(prop: string | null | undefined): prop is string {
  return typeof prop === 'string' && prop.startsWith(SHEET_PROP_PREFIX);
}

export function sheetPropId(source: string, fileName: string): string {
  return `${SHEET_PROP_PREFIX}${source}/${SHEETS_DIR}/${fileName}`;
}

/** `[folder, file]` of a sheet prop, or null when it is not one of ours (or tries to leave the root). */
export function sheetPropParts(prop: string): [string, string] | null {
  if (!isSheetProp(prop)) return null;
  const parts = prop.slice(SHEET_PROP_PREFIX.length).split('/');
  if (parts.length !== 3 || parts[1] !== SHEETS_DIR) return null;
  const [source, , file] = parts;
  const safe = (s: string) => s.length > 0 && s !== '.' && s !== '..' && !/[\\:]/.test(s);
  return safe(source) && safe(file) ? [source, file] : null;
}

/** The frame layout of a sheet prop, read from its file name. */
export function sheetMetaOfProp(prop: string): SheetMeta | null {
  const parts = sheetPropParts(prop);
  return parts ? parseSheetName(parts[1]) : null;
}

/** The file of a sheet prop under the root, with the root's own separator. */
export function sheetPathOf(root: string, prop: string): string | null {
  const parts = sheetPropParts(prop);
  if (!parts) return null;
  const sep = root.includes('\\') && !root.includes('/') ? '\\' : '/';
  return [root.replace(/[\\/]+$/, ''), parts[0], SHEETS_DIR, parts[1]].join(sep);
}

/** `<…>/Mnemosyne Apps/MascotStudio` → `<…>/Mnemosyne Apps` and `MascotStudio`. */
export function appsRootOf(appFolder: string): { root: string; own: string } | null {
  const trimmed = appFolder.replace(/[\\/]+$/, '');
  const cut = Math.max(trimmed.lastIndexOf('/'), trimmed.lastIndexOf('\\'));
  if (cut <= 0) return null;
  return { root: trimmed.slice(0, cut), own: trimmed.slice(cut + 1) };
}

/** Which frame plays at `localT` seconds into the clip: the sheet loops for as long as the clip lasts. */
export function sheetFrameAt(meta: Pick<SheetMeta, 'frames' | 'fps'>, localT: number): number {
  const i = Math.floor(Math.max(0, localT) * meta.fps + 1e-6);
  return i % meta.frames;
}

/** Frame `i`'s rectangle on the sheet, in px: `[x, y, w, h]`. */
export function sheetFrameRect(meta: Pick<SheetMeta, 'w' | 'h' | 'cols'>, i: number): [number, number, number, number] {
  return [(i % meta.cols) * meta.w, Math.floor(i / meta.cols) * meta.h, meta.w, meta.h];
}

/** One play of the sheet, in seconds. */
export function sheetPlaySeconds(meta: Pick<SheetMeta, 'frames' | 'fps'>): number {
  return meta.frames / meta.fps;
}

/** A new clip lasts one play, at least 2 s so it is seen, at most 8 s (it loops past one play). */
export function sheetClipSeconds(meta: Pick<SheetMeta, 'frames' | 'fps'>): number {
  return Math.min(8, Math.max(2, Math.round(sheetPlaySeconds(meta) * 10) / 10));
}

async function readDir(invoke: Invoke, dirPath: string): Promise<DirEntry[] | null> {
  const res = await invoke<{ success?: boolean; files?: unknown; error?: string } | null>('dialog.readDir', { dirPath }, 15_000);
  if (!res || res.success === false || !Array.isArray(res.files)) return null;
  return res.files as DirEntry[];
}

function sheetsIn(entries: DirEntry[], source: string): SheetEntry[] {
  const out: SheetEntry[] = [];
  for (const e of entries) {
    if (e.isDirectory === true || typeof e.name !== 'string' || typeof e.path !== 'string') continue;
    const meta = parseSheetName(e.name);
    if (!meta) continue;
    out.push({ ...meta, id: sheetPropId(source, e.name), source, path: e.path, mtime: typeof e.mtime === 'number' ? e.mtime : 0 });
  }
  return out.sort((a, b) => b.mtime - a.mtime || a.label.localeCompare(b.label));
}

/**
 * Lists the app folders next to MascotStudio's that hold a `sheets/` folder, and the sheets in it.
 * A folder without one is no source; no source at all is an empty list, never an error.
 * A refused `dialog.appFolder` (permission declined) throws its code.
 */
export async function listSheetSources(invoke: Invoke): Promise<SheetListing> {
  const res = await invoke<{ folder?: unknown }>('dialog.appFolder', {}, 0);
  const at = typeof res?.folder === 'string' ? appsRootOf(res.folder) : null;
  if (!at) throw new Error('NO_APP_FOLDER');
  const top = await readDir(invoke, at.root);
  if (!top) return { root: at.root, sources: [] };
  const folders = top
    .filter((e) => e.isDirectory === true && typeof e.name === 'string' && typeof e.path === 'string' && e.name !== at.own)
    .sort((a, b) => (a.name as string).localeCompare(b.name as string))
    .slice(0, MAX_SOURCES);
  const sources: SheetSource[] = [];
  let left = MAX_SHEETS;
  for (const f of folders) {
    const name = f.name as string;
    const inner = await readDir(invoke, `${(f.path as string).replace(/[\\/]+$/, '')}/${SHEETS_DIR}`);
    if (!inner) continue;
    const sheets = sheetsIn(inner, name).slice(0, Math.max(0, left));
    left -= sheets.length;
    sources.push({ name, sheets });
  }
  return { root: at.root, sources };
}
