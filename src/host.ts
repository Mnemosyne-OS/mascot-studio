/**
 * host.ts — MascotStudio's bridge to the Mnemosyne OS host shell.
 *
 * Uses:
 * - `state.get` / `state.set` (ungated): durable persistence of favourites and prefs.
 * - `dialog.appFolder` + `dialog.writeAppBytes` (`dialog:open`): save PNG stickers.
 * - `dialog.appFolder({ create: true })` + `dialog.readDir` + `dialog.writeFile` (`dialog:open`):
 *   save SVG vector exports cleanly (SVG sits on writeFile's WRITABLE_EXTENSIONS list).
 * - `dialog.openInOS` (`dialog:open`): reveal exported file in the OS file manager.
 */
import { MnemoCartridgeSDK } from './sdk/mnemo-sdk';

export const PLUGIN_ID = '@mnemosyne-plugins/mascot-studio';
export const sdk = new MnemoCartridgeSDK(PLUGIN_ID);

export const inHost = (): boolean => window.parent !== window;

/** The host's origin, as the SDK resolves it (it does not export it). */
function hostOrigin(): string {
  const usable = (o: string | null | undefined): o is string => !!o && o !== 'null' && o !== 'file://';
  try {
    const ao = window.location.ancestorOrigins?.[0];
    if (usable(ao)) return ao;
  } catch (err) {
    console.warn('[mascot-studio] ancestor origin not read:', err);
  }
  try {
    if (document.referrer) {
      const o = new URL(document.referrer).origin;
      if (usable(o)) return o;
    }
  } catch (err) {
    console.warn('[mascot-studio] referrer origin not read:', err);
  }
  return '*';
}

/**
 * Asks the board to show this window fullscreen ('max') or back ('normal').
 * The host hears it from this frame only (infinity-edition hooks/useCartridgeWindowMode).
 */
export function requestWindowMode(mode: 'max' | 'normal'): void {
  if (!inHost()) return;
  window.parent.postMessage({ type: 'MNEMO_WINDOW_MODE', pluginId: PLUGIN_ID, mode }, hostOrigin());
}

export const NAME_TRIES = 20;
export const WRITE_TIMEOUT_MS = 30_000;
/** The app's copy is a small JSON: past this, the call is treated as failed (the SDK default is minutes). */
export const STATE_TIMEOUT_MS = 15_000;

export type SaveOutcome =
  | { kind: 'saved'; path: string; bytes: number }
  | { kind: 'refused'; code: string };

const codeOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

/** The app's copy of this studio's state, as last read or written (null before the first read). */
let hostCopy: Record<string, unknown> | null = null;
/** Writes run one after the other, so two merges never read the same base. */
let hostQueue: Promise<unknown> = Promise.resolve();

export async function loadHostState(): Promise<Record<string, unknown> | null> {
  if (!inHost()) return null;
  const res = await sdk.invoke<{ state?: unknown } | null>('state.get', undefined, STATE_TIMEOUT_MS);
  const st = res?.state;
  const state = st && typeof st === 'object' && !Array.isArray(st) ? (st as Record<string, unknown>) : null;
  hostCopy = state ?? {};
  return state;
}

/**
 * Saves some keys of the app's copy and keeps the others. `state.set` replaces the whole
 * object: on 2026-12-07 the 0.2 cast save wiped the favourites and voice profiles 0.1 kept there.
 */
export function mergeHostState(patch: Record<string, unknown>): Promise<void> {
  if (!inHost()) return Promise.resolve();
  const run = hostQueue.then(async () => {
    const base = hostCopy ?? (await loadHostState()) ?? {};
    const next = { ...base, ...patch };
    await sdk.invoke('state.set', { state: next }, STATE_TIMEOUT_MS);
    hostCopy = next;
  });
  hostQueue = run.catch((err) => console.warn('[mascot-studio] app copy not saved:', err));
  return run;
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buf = await blob.arrayBuffer();
  const bytes = new Uint8Array(buf);
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

export async function canvasToBase64Png(canvas: HTMLCanvasElement): Promise<string> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG_ENCODE_FAILED'))), 'image/png');
  });
  return blobToBase64(blob);
}

/**
 * Saves PNG bytes into the OS-managed MascotStudio app folder without overwriting existing files.
 */
export async function savePngInAppFolder(
  base64: string,
  nameFor: (copy: number) => string
): Promise<SaveOutcome> {
  try {
    await sdk.invoke<{ folder: string }>('dialog.appFolder', {}, 0);
  } catch (err) {
    console.error('[mascot-studio] no app folder:', err);
    return { kind: 'refused', code: codeOf(err) };
  }

  for (let copy = 1; copy <= NAME_TRIES; copy++) {
    try {
      const res = await sdk.invoke<{ path: string; bytes: number }>(
        'dialog.writeAppBytes',
        { rel: nameFor(copy), base64 },
        WRITE_TIMEOUT_MS
      );
      return { kind: 'saved', path: res.path, bytes: res.bytes };
    } catch (err) {
      const code = codeOf(err);
      if (code === 'EXISTS') continue;
      console.error('[mascot-studio] png save failed:', err);
      return { kind: 'refused', code };
    }
  }
  return { kind: 'refused', code: 'EXISTS' };
}

/**
 * Saves a UTF-8 text asset (SVG, JSON scenario, etc.) into the OS-managed MascotStudio folder
 * without overwriting existing files. Routes via dialog.writeFile (WRITABLE_EXTENSIONS).
 */
export async function saveTextInAppFolder(
  content: string,
  nameFor: (copy: number) => string
): Promise<SaveOutcome> {
  let folder = '';
  try {
    const res = await sdk.invoke<{ folder?: string }>('dialog.appFolder', { create: true }, 0);
    folder = typeof res?.folder === 'string' ? res.folder.trim() : '';
  } catch (err) {
    console.error('[mascot-studio] no app folder for text asset:', err);
    return { kind: 'refused', code: codeOf(err) };
  }
  if (!folder) return { kind: 'refused', code: 'NO_APP_FOLDER' };

  let existing: Set<string>;
  try {
    const dirRes = await sdk.invoke<{
      success?: boolean;
      files?: Array<{ name: string }>;
      error?: string;
    }>('dialog.readDir', { dirPath: folder }, WRITE_TIMEOUT_MS);
    if (!dirRes?.success) {
      return { kind: 'refused', code: dirRes?.error || 'READDIR_FAILED' };
    }
    existing = new Set((dirRes.files ?? []).map((f) => f.name.toLowerCase()));
  } catch (err) {
    console.error('[mascot-studio] app folder readDir failed:', err);
    return { kind: 'refused', code: codeOf(err) };
  }

  const sep = folder.includes('\\') ? '\\' : '/';
  const baseFolder = folder.replace(/[\\/]+$/, '');

  for (let copy = 1; copy <= NAME_TRIES; copy++) {
    const rel = nameFor(copy).trim();
    if (!rel || /[\\/]/.test(rel)) return { kind: 'refused', code: 'BAD_PATH' };
    if (existing.has(rel.toLowerCase())) continue;

    const filePath = `${baseFolder}${sep}${rel}`;
    try {
      const writeRes = await sdk.invoke<{ success?: boolean; error?: string }>(
        'dialog.writeFile',
        { filePath, content },
        WRITE_TIMEOUT_MS
      );
      if (!writeRes?.success) {
        const code = writeRes?.error || 'WRITE_FAILED';
        console.error('[mascot-studio] text write refused:', code);
        return { kind: 'refused', code };
      }
      const bytes = new TextEncoder().encode(content).byteLength;
      return { kind: 'saved', path: filePath, bytes };
    } catch (err) {
      const code = codeOf(err);
      console.error('[mascot-studio] text write failed:', err);
      return { kind: 'refused', code };
    }
  }
  return { kind: 'refused', code: 'EXISTS' };
}

export async function saveSvgInAppFolder(
  svgText: string,
  nameFor: (copy: number) => string
): Promise<SaveOutcome> {
  return saveTextInAppFolder(svgText, nameFor);
}

export async function showInFolder(filePath: string): Promise<void> {
  const res = await sdk.invoke<{ success?: boolean; error?: string } | null>('dialog.openInOS', { filePath });
  if (res && res.success === false) {
    throw new Error(res.error || 'OPEN_FAILED');
  }
}

/** The bridge as a plain function, for modules that take it injected (montage/loopLibrary.ts). */
export const hostInvoke = <T,>(action: string, payload?: unknown, timeoutMs?: number): Promise<T> =>
  sdk.invoke<T>(action, payload, timeoutMs);
