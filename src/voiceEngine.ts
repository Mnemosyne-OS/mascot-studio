/**
 * voiceEngine.ts — Synthesizes dialogue lines and prompt-designed character voices
 * using Mnemosyne OS's host TTS bridge (`reader.voiceConfig`, `reader.ttsVoices`,
 * `reader.ttsClones`, `reader.ttsSpeak`, and `reader.voiceDesign*`).
 */

import { inHost, sdk } from './host';

export interface HostEngineEntry {
  id: string;
  name?: string;
  label?: string;
  voiceIsLanguage?: boolean;
  hasSpeed?: boolean;
  voices?: Array<{ id: string; label: string }>;
}

export interface HostCloneEntry {
  name: string;
  seconds: number;
  isDefault: boolean;
  warning: string | null;
}

export interface HostVoiceCatalog {
  engine: string;
  defaultVoice: string;
  speed: number;
  engines: HostEngineEntry[];
  piperVoices: string[];
  clones: HostCloneEntry[];
}

export interface SynthesizedClipAudio {
  buffer: AudioBuffer;
  duration: number;
  envelope30fps: number[];
  waveformPeaks: number[];
  engine: string;
  voice: string;
  clone?: string;
  fallbackFrom?: string;
}

export interface VoiceDesignStatus {
  engine: boolean;
  model: boolean;
  resident: 'base' | 'design' | null;
}

export interface ForgedVoiceTake {
  id: string;
  wavBase64: string;
  buffer: AudioBuffer;
  duration: number;
  seconds: number | null;
  ms: number;
  seed: number;
  cold: boolean;
  instruct: string;
}

const TTS_TIMEOUT_MS = 60_000;
const GPU_PROBE_TIMEOUT_MS = 12_000;
const GPU_BUSY_COOLDOWN_MS = 90_000;
const DESIGN_TIMEOUT_MS = 240_000;

let gpuBusyFallbackUntil = 0;

/** Clears the temporary GPU-busy cooldown window (used in tests or manual engine switches). */
export function resetGpuBusyFallback(): void {
  gpuBusyFallbackUntil = 0;
}

const FEMALE_MASCOTS = new Set(['maya', 'princess', 'neko', 'mochi', 'nuage']);
const HOST_NEUTRAL_MASCOTS = new Set(['nova', 'bip', 'krab', 'octo', 'bitbot', 'mnemo']);

/**
 * Selects a distinct installed CPU Piper voice matching the character's timbre and language.
 */
export function pickPiperFallbackVoice(mascotId: string | undefined, langHint: string, piperVoices: string[]): string {
  const lang = (langHint || 'fr').toLowerCase();
  if (lang.startsWith('en')) {
    return piperVoices.find((v) => v.startsWith('en_')) ?? piperVoices[0] ?? 'en_US-amy-medium';
  }
  if (lang.startsWith('es')) {
    const wantFem = mascotId ? FEMALE_MASCOTS.has(mascotId) : false;
    if (wantFem) {
      return piperVoices.find((v) => v.includes('daniela')) ?? piperVoices.find((v) => v.startsWith('es_')) ?? 'es_ES-davefx-medium';
    }
    return piperVoices.find((v) => v.startsWith('es_ES')) ?? piperVoices.find((v) => v.startsWith('es_')) ?? 'es_ES-davefx-medium';
  }

  const frVoices = piperVoices.filter((v) => v.startsWith('fr_'));
  if (mascotId && FEMALE_MASCOTS.has(mascotId)) {
    return frVoices.find((v) => v.includes('siwis-medium')) ?? frVoices.find((v) => v.includes('siwis')) ?? frVoices[0] ?? piperVoices[0] ?? 'fr_FR-siwis-medium';
  }
  if (mascotId && HOST_NEUTRAL_MASCOTS.has(mascotId)) {
    return frVoices.find((v) => v.includes('upmc')) ?? frVoices.find((v) => v.includes('siwis-medium')) ?? frVoices[0] ?? piperVoices[0] ?? 'fr_FR-upmc-medium';
  }
  return frVoices.find((v) => v.includes('mls')) ?? frVoices.find((v) => v.includes('upmc')) ?? frVoices[0] ?? piperVoices[0] ?? 'fr_FR-mls-medium';
}

/** Decodes base64 16-bit signed little-endian PCM into normalized [-1, 1] Float32 samples. */
export function decodePcm16Base64(base64: string): Float32Array {
  const raw = atob(base64);
  const sampleCount = Math.floor(raw.length / 2);
  const out = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    const lo = raw.charCodeAt(i * 2);
    const hi = raw.charCodeAt(i * 2 + 1);
    let val = (hi << 8) | lo;
    if (val >= 0x8000) val -= 0x10000;
    out[i] = val / 0x8000;
  }
  return out;
}

/** Decodes a base64 WAV buffer via Web Audio `decodeAudioData`. */
export async function decodeWavBase64(audioCtx: AudioContext, base64: string): Promise<AudioBuffer> {
  const bin = atob(base64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return audioCtx.decodeAudioData(bytes.buffer.slice(0));
}

/** Computes a 30fps normalized RMS mouth-openness envelope [0..1] from mono audio samples. */
export function extractLipSyncEnvelope(samples: Float32Array, sampleRate: number): number[] {
  const fps = 30;
  const step = Math.max(1, Math.floor(sampleRate / fps));
  const out: number[] = [];
  for (let i = 0; i < samples.length; i += step) {
    let sumSq = 0;
    const end = Math.min(samples.length, i + step);
    const count = end - i;
    for (let j = i; j < end; j++) {
      const s = samples[j]!;
      sumSq += s * s;
    }
    const rms = count > 0 ? Math.sqrt(sumSq / count) : 0;
    out.push(Math.min(1, rms * 5.2));
  }
  return out;
}

/** Downsamples audio peaks for compact track visualization. */
export function extractWaveformPeaks(samples: Float32Array, buckets = 64): number[] {
  const step = Math.max(1, Math.floor(samples.length / buckets));
  const peaks: number[] = [];
  for (let i = 0; i < buckets; i++) {
    const start = i * step;
    const end = Math.min(samples.length, start + step);
    let max = 0;
    for (let j = start; j < end; j++) {
      const v = Math.abs(samples[j]!);
      if (v > max) max = v;
    }
    peaks.push(max);
  }
  return peaks;
}

function unwrapPiperVoices(raw: unknown): string[] {
  if (Array.isArray(raw)) return raw.filter((v): v is string => typeof v === 'string');
  if (raw && typeof raw === 'object') {
    const obj = raw as { voices?: unknown; data?: { voices?: unknown } };
    if (Array.isArray(obj.data?.voices)) return obj.data.voices.filter((v): v is string => typeof v === 'string');
    if (Array.isArray(obj.voices)) return obj.voices.filter((v): v is string => typeof v === 'string');
  }
  return [];
}

function unwrapClones(raw: unknown): HostCloneEntry[] {
  if (!raw || typeof raw !== 'object') return [];
  const obj = raw as { clones?: unknown; data?: { clones?: unknown } };
  const arr = obj.data?.clones ?? obj.clones;
  if (!Array.isArray(arr)) return [];
  return arr.filter((c): c is HostCloneEntry => Boolean(c && typeof c === 'object' && typeof (c as HostCloneEntry).name === 'string'));
}

export async function fetchHostVoiceCatalog(): Promise<HostVoiceCatalog | null> {
  if (!inHost()) return null;
  const cfg = await sdk.invoke<{
    engine?: string;
    voice?: string;
    speed?: number;
    engines?: HostEngineEntry[];
  }>('reader.voiceConfig', {}, 15_000);

  const [voicesRes, clonesRes] = await Promise.allSettled([
    sdk.invoke<unknown>('reader.ttsVoices', {}, 15_000),
    sdk.invoke<unknown>('reader.ttsClones', {}, 15_000),
  ]);

  const piperVoices = voicesRes.status === 'fulfilled' ? unwrapPiperVoices(voicesRes.value) : [];
  if (voicesRes.status === 'rejected') {
    console.warn('[mascot-studio] ttsVoices lookup failed:', voicesRes.reason);
  }

  const clones = clonesRes.status === 'fulfilled' ? unwrapClones(clonesRes.value) : [];
  if (clonesRes.status === 'rejected') {
    console.warn('[mascot-studio] ttsClones lookup skipped:', clonesRes.reason);
  }

  return {
    engine: typeof cfg?.engine === 'string' && cfg.engine ? cfg.engine : 'qwen3',
    defaultVoice: typeof cfg?.voice === 'string' ? cfg.voice : 'fr',
    speed: typeof cfg?.speed === 'number' && cfg.speed > 0 ? cfg.speed : 1,
    engines: Array.isArray(cfg?.engines) ? cfg.engines : [],
    piperVoices,
    clones,
  };
}

/**
 * Generates local TTS speech audio for a scenario line via Mnemosyne OS host TTS bridge.
 * Automatically falls back to fast CPU `piper` synthesis when GPU engines (`qwen3` / `chatterbox`)
 * time out under heavy VRAM contention (such as a running benchmark).
 */
export async function synthesizeClipDialogue(
  audioCtx: AudioContext,
  req: {
    text: string;
    mascotId?: string;
    engine?: string;
    voice?: string;
    clone?: string;
    speed?: number;
    catalog?: HostVoiceCatalog | null;
  }
): Promise<SynthesizedClipAudio> {
  const cleanText = req.text.replace(/^💭\s*/u, '').replace(/[*_#`~|]+/g, ' ').trim();
  if (!cleanText) throw new Error('EMPTY_DIALOGUE');
  if (!inHost()) throw new Error('VOICE_HOST_REQUIRED');

  const cfg = req.catalog ?? (await fetchHostVoiceCatalog());
  const rawEngine = req.engine || cfg?.engine || 'piper';
  const requestedEngine = rawEngine === 'browser' ? 'piper' : rawEngine;
  const clone =
    requestedEngine === 'qwen3' && typeof req.clone === 'string' && req.clone.trim() ? req.clone.trim() : undefined;
  const voice =
    requestedEngine === 'piper'
      ? req.voice && req.voice.includes('_')
        ? req.voice
        : pickPiperFallbackVoice(req.mascotId, req.voice || cfg?.defaultVoice || 'fr', cfg?.piperVoices ?? [])
      : req.voice && !req.voice.includes('_')
        ? req.voice
        : 'fr';
  const speed = req.speed && req.speed > 0 ? req.speed : cfg?.speed ?? 1;

  const canFallbackToPiper =
    requestedEngine !== 'piper' &&
    Boolean((cfg?.piperVoices && cfg.piperVoices.length > 0) || cfg?.engines?.some((e) => e.id === 'piper'));

  const invokeTts = async (eng: string, v: string, cl: string | undefined, timeoutMs: number) =>
    sdk.invoke<{
      success?: boolean;
      pcmBase64?: string;
      sampleRate?: number;
      error?: string;
    }>('reader.ttsSpeak', { text: cleanText, engine: eng, voice: v, speed, ...(cl ? { clone: cl } : {}) }, timeoutMs);

  let finalEngine = requestedEngine;
  let finalVoice = voice;
  let finalClone = clone;
  let fallbackFrom: string | undefined;
  let res: { success?: boolean; pcmBase64?: string; sampleRate?: number; error?: string } | undefined;

  if (canFallbackToPiper && Date.now() < gpuBusyFallbackUntil) {
    finalEngine = 'piper';
    finalVoice = pickPiperFallbackVoice(req.mascotId, voice, cfg?.piperVoices ?? []);
    finalClone = undefined;
    fallbackFrom = requestedEngine;
    res = await invokeTts(finalEngine, finalVoice, undefined, TTS_TIMEOUT_MS);
  } else {
    try {
      const probeTimeout = canFallbackToPiper ? GPU_PROBE_TIMEOUT_MS : TTS_TIMEOUT_MS;
      res = await invokeTts(requestedEngine, voice, clone, probeTimeout);
      if ((!res?.success || !res.pcmBase64) && canFallbackToPiper) {
        throw new Error(res?.error || 'TTS_FAILED');
      }
    } catch (err) {
      if (!canFallbackToPiper) throw err;
      console.warn('[mascot-studio] GPU TTS busy or timed out, falling back to CPU Piper:', err);
      gpuBusyFallbackUntil = Date.now() + GPU_BUSY_COOLDOWN_MS;
      finalEngine = 'piper';
      finalVoice = pickPiperFallbackVoice(req.mascotId, voice, cfg?.piperVoices ?? []);
      finalClone = undefined;
      fallbackFrom = requestedEngine;
      res = await invokeTts(finalEngine, finalVoice, undefined, TTS_TIMEOUT_MS);
    }
  }

  if (!res?.success || !res.pcmBase64) {
    throw new Error(res?.error || 'TTS_FAILED');
  }

  const rate = res.sampleRate && res.sampleRate > 0 ? res.sampleRate : 22050;
  const samples = decodePcm16Base64(res.pcmBase64);
  const buffer = audioCtx.createBuffer(1, samples.length, rate);
  buffer.getChannelData(0).set(samples);

  return {
    buffer,
    duration: buffer.duration,
    envelope30fps: extractLipSyncEnvelope(samples, rate),
    waveformPeaks: extractWaveformPeaks(samples),
    engine: finalEngine,
    voice: finalVoice,
    ...(finalClone ? { clone: finalClone } : {}),
    ...(fallbackFrom ? { fallbackFrom } : {}),
  };
}

export async function fetchVoiceDesignStatus(): Promise<VoiceDesignStatus | null> {
  if (!inHost()) return null;
  const raw = await sdk.invoke<{ success?: boolean; data?: VoiceDesignStatus; error?: string }>(
    'reader.voiceDesignStatus',
    {},
    15_000
  );
  if (!raw?.success || !raw.data) return null;
  return raw.data;
}

export async function forgeVoiceFromPrompt(
  audioCtx: AudioContext,
  req: { traits: string[]; free: string; lang: string; seed?: number }
): Promise<ForgedVoiceTake> {
  if (!inHost()) throw new Error('VOICE_HOST_REQUIRED');
  const raw = await sdk.invoke<{
    success?: boolean;
    data?: { id: string; wavBase64: string; seconds: number | null; ms: number; seed: number; cold: boolean; instruct: string };
    error?: string;
  }>('reader.voiceDesignTake', req, DESIGN_TIMEOUT_MS);

  if (!raw?.success || !raw.data?.wavBase64) {
    throw new Error(raw?.error || 'VOICE_DESIGN_FAILED');
  }
  const buffer = await decodeWavBase64(audioCtx, raw.data.wavBase64);
  return {
    ...raw.data,
    buffer,
    duration: buffer.duration,
  };
}

export async function keepForgedVoice(
  takeId: string,
  label: string
): Promise<{ name: string; label: string; lang: string; instruct: string }> {
  if (!inHost()) throw new Error('VOICE_HOST_REQUIRED');
  const raw = await sdk.invoke<{
    success?: boolean;
    data?: { name: string; label: string; lang: string; instruct: string };
    error?: string;
  }>('reader.voiceDesignKeep', { takeId, label }, 15_000);
  if (!raw?.success || !raw.data) {
    throw new Error(raw?.error || 'VOICE_DESIGN_KEEP_FAILED');
  }
  return raw.data;
}

export function releaseVoiceDesignSession(): void {
  if (!inHost()) return;
  sdk.invoke('reader.voiceDesignRelease', {}, 8_000).catch((err) => {
    console.warn('[mascot-studio] voice design release ignored:', err);
  });
}
