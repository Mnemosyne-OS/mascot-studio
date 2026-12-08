/**
 * voiceCache.ts — Persistent IndexedDB cache for synthesized TTS dialogue clips.
 * Keyed by a deterministic signature of `(text, engine, voice, clone, speed)` so
 * voices survive window reloads, preset switches, JSON imports, and Ctrl+C/V pastes.
 */

const DB_NAME = 'mnemo-mascot-voice-cache';
const DB_VERSION = 1;
const STORE_NAME = 'clips';
const MAX_ENTRIES = 160;

export interface CachedVoiceRecord {
  sig: string;
  sampleRate: number;
  pcm16: ArrayBuffer;
  duration: number;
  updatedAt: number;
}

export interface VoiceSignatureInput {
  caption: string;
  engine: string;
  voice: string;
  clone?: string;
  speed?: number;
}

/** A line as the cache names it (markup and `|` removed): the last field of a signature. */
export function voiceText(caption: string): string {
  return caption.replace(/[*_#`~|]+/g, ' ').replace(/\s+/g, ' ').trim();
}

export function makeVoiceSignature(input: VoiceSignatureInput): string {
  const cleanText = voiceText(input.caption);
  const engine = (input.engine || 'qwen3').trim().toLowerCase();
  const voice = (input.voice || 'fr').trim();
  const clone = engine === 'qwen3' ? (input.clone ?? '').trim() : '';
  const speed = Number.isFinite(input.speed) && (input.speed ?? 0) > 0 ? Number(input.speed).toFixed(2) : '1.00';
  return `${engine}|${voice}|${clone}|${speed}|${cleanText}`;
}

export function encodeAudioBufferToPcm16(buffer: AudioBuffer): ArrayBuffer {
  const channel = buffer.getChannelData(0);
  const out = new Int16Array(channel.length);
  for (let i = 0; i < channel.length; i++) {
    const s = Math.max(-1, Math.min(1, channel[i]!));
    out[i] = s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff);
  }
  return out.buffer;
}

export function decodePcm16ToAudioBuffer(
  audioCtx: AudioContext,
  pcm16: ArrayBuffer,
  sampleRate: number
): AudioBuffer {
  const view = new Int16Array(pcm16);
  const floats = new Float32Array(view.length);
  for (let i = 0; i < view.length; i++) {
    floats[i] = view[i]! / 0x8000;
  }
  const rate = sampleRate > 0 ? sampleRate : 22050;
  const buf = audioCtx.createBuffer(1, floats.length, rate);
  buf.getChannelData(0).set(floats);
  return buf;
}

function openCacheDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'sig' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => {
        console.warn('[mascot-studio] voice IndexedDB open error:', req.error);
        resolve(null);
      };
    } catch (err) {
      console.warn('[mascot-studio] voice IndexedDB unavailable:', err);
      resolve(null);
    }
  });
}

export async function readCachedVoiceBuffer(
  audioCtx: AudioContext,
  sig: string
): Promise<AudioBuffer | null> {
  if (!sig) return null;
  const db = await openCacheDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(sig);
      req.onsuccess = () => {
        const rec = req.result as CachedVoiceRecord | undefined;
        db.close();
        if (!rec || !(rec.pcm16 instanceof ArrayBuffer)) {
          resolve(null);
          return;
        }
        try {
          resolve(decodePcm16ToAudioBuffer(audioCtx, rec.pcm16, rec.sampleRate));
        } catch (err) {
          console.warn('[mascot-studio] failed to decode cached voice:', err);
          resolve(null);
        }
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch (err) {
      console.warn('[mascot-studio] voice cache read failed:', err);
      db.close();
      resolve(null);
    }
  });
}

export async function writeCachedVoiceBuffer(sig: string, buffer: AudioBuffer): Promise<void> {
  if (!sig || buffer.length === 0) return;
  const db = await openCacheDb();
  if (!db) return;
  const record: CachedVoiceRecord = {
    sig,
    sampleRate: buffer.sampleRate,
    pcm16: encodeAudioBufferToPcm16(buffer),
    duration: buffer.duration,
    updatedAt: Date.now(),
  };

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(record);
      const countReq = store.count();
      countReq.onsuccess = () => {
        if (countReq.result > MAX_ENTRIES) {
          // Prune oldest records lazily when exceeding cache ceiling
          const cursorReq = store.openCursor();
          const all: CachedVoiceRecord[] = [];
          cursorReq.onsuccess = () => {
            const cursor = cursorReq.result;
            if (cursor) {
              all.push(cursor.value as CachedVoiceRecord);
              cursor.continue();
            } else {
              all.sort((a, b) => a.updatedAt - b.updatedAt);
              const excess = all.length - MAX_ENTRIES;
              for (let i = 0; i < excess; i++) {
                store.delete(all[i]!.sig);
              }
            }
          };
        }
      };
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        console.warn('[mascot-studio] voice cache write error:', tx.error);
        db.close();
        resolve();
      };
    } catch (err) {
      console.warn('[mascot-studio] voice cache write failed:', err);
      db.close();
      resolve();
    }
  });
}

/** The spoken text a signature names (`engine|voice|clone|speed|text`). */
export function textOfSignature(sig: string): string {
  return sig.split('|').slice(4).join('|');
}

/**
 * Deletes every cached voice that speaks one of `texts`, whatever its engine, voice or speed
 * (a deleted montage's lines, in every voice they were generated in). Resolves with the count.
 */
export async function deleteCachedVoicesByText(texts: ReadonlySet<string>): Promise<number> {
  if (texts.size === 0) return 0;
  const db = await openCacheDb();
  if (!db) return 0;
  return new Promise((resolve) => {
    let removed = 0;
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const cursorReq = tx.objectStore(STORE_NAME).openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (!cursor) return;
        if (texts.has(textOfSignature(String(cursor.key)))) {
          cursor.delete();
          removed += 1;
        }
        cursor.continue();
      };
      tx.oncomplete = () => {
        db.close();
        resolve(removed);
      };
      tx.onerror = () => {
        console.warn('[mascot-studio] voice cache cleanup error:', tx.error);
        db.close();
        resolve(0);
      };
    } catch (err) {
      console.warn('[mascot-studio] voice cache cleanup failed:', err);
      db.close();
      resolve(0);
    }
  });
}
