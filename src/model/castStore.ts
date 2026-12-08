/**
 * Where the cast is kept: localStorage first (the host mirrors a cartridge's localStorage,
 * doc 73), and the host state as a second copy written a moment after each change. The montage
 * keeps its own scenario (montage/useLegacyTimeline.ts).
 */
import { loadHostState, mergeHostState } from '../host';
import { mergeCast, type Character } from './characters';

const CAST_KEY = 'mascot-studio.cast.v2';
/** Set while this window saved a cast without having read the app's copy (it may be defaults). */
const UNREAD_KEY = 'mascot-studio.cast.hostUnread';

function readJson(key: string): unknown {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    console.warn(`[mascot-studio] ${key} unreadable, starting fresh:`, err);
    return null;
  }
}

function writeJson(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch (err) {
    console.error(`[mascot-studio] ${key} not saved (storage full?):`, err);
    return false;
  }
}

export function readLocalCast(): Character[] {
  const raw = readJson(CAST_KEY);
  return mergeCast(Array.isArray(raw) ? (raw as Character[]) : null);
}

/**
 * The cast goes to the app's copy only once that copy was read, or when this window started from
 * its own copy. A failed read must never let the built-in defaults replace the person's cast there.
 */
let hostWrites = false;

/** This window started from its own saved cast: the app's copy may follow it. */
export function allowHostWrites(): void {
  hostWrites = true;
}

export function hostWritesAllowed(): boolean {
  return hostWrites;
}

/** The local cast was saved while the app's copy could not be read: it does not speak for the person yet. */
export function localCastUnconfirmed(): boolean {
  try {
    return localStorage.getItem(UNREAD_KEY) !== null;
  } catch (err) {
    console.warn('[mascot-studio] localStorage not reachable:', err);
    return true;
  }
}

/** The cast a first opening starts from. */
export function defaultCast(): Character[] {
  return mergeCast(null);
}

/** The host copy, read once at start when localStorage came back empty (a new origin, a wiped profile). */
export async function readHostCopy(): Promise<{ cast?: Character[] } | null> {
  const state = await loadHostState();
  hostWrites = true;
  try {
    localStorage.removeItem(UNREAD_KEY);
  } catch (err) {
    console.warn('[mascot-studio] read mark not cleared:', err);
  }
  if (!state) return null;
  return Array.isArray(state.cast) ? { cast: mergeCast(state.cast as Character[]) } : {};
}

export function hasLocalCopy(): boolean {
  try {
    return localStorage.getItem(CAST_KEY) !== null;
  } catch (err) {
    console.warn('[mascot-studio] localStorage not reachable:', err);
    return false;
  }
}

let hostTimer: ReturnType<typeof setTimeout> | null = null;
const hostSaveWatchers = new Set<(error: string | null) => void>();

/**
 * Hears how each save of the app's copy ended: null when it was kept, else the refusal (the app
 * refuses a copy past its size limit, about 16 deck photos). Returns the unsubscribe.
 */
export function watchHostSaves(cb: (error: string | null) => void): () => void {
  hostSaveWatchers.add(cb);
  return () => {
    hostSaveWatchers.delete(cb);
  };
}

/** Saves the cast; returns false when localStorage refused (the person is told). */
export function saveCast(cast: Character[]): boolean {
  const ok = writeJson(CAST_KEY, cast);
  if (!hostWrites) return ok && writeJson(UNREAD_KEY, 1);
  if (hostTimer) clearTimeout(hostTimer);
  hostTimer = setTimeout(() => {
    hostTimer = null;
    // Merged: the voice profiles of the montage live in the same copy
    mergeHostState({ cast })
      .then(() => hostSaveWatchers.forEach((cb) => cb(null)))
      .catch((err) => {
        console.warn('[mascot-studio] host copy not saved:', err);
        const code = err instanceof Error ? err.message : String(err);
        hostSaveWatchers.forEach((cb) => cb(code));
      });
  }, 1500);
  return ok;
}
