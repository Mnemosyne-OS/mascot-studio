/**
 * What the export of a montage is made of: the container (MP4 or WebM), the picture size, the
 * frame rate and an optional weight ceiling. The recorder (MediaRecorder) records in real time,
 * so the weight is held through the bit rate: the ceiling, spread over the montage's length.
 */

export type ExportContainer = 'mp4' | 'webm';
/** The short side of the picture, in pixels (1080 = 1920 × 1080 in 16:9, 1080 × 1920 in 9:16). */
export type ExportShortSide = 480 | 720 | 1080;
export type ExportFps = 30 | 60;

export interface ExportSettings {
  container: ExportContainer;
  short: ExportShortSide;
  fps: ExportFps;
  /** Weight ceiling in MB (10^6 bytes); null = the size's usual quality, whatever it weighs. */
  maxMB: number | null;
}

export const DEFAULT_EXPORT: ExportSettings = { container: 'mp4', short: 1080, fps: 30, maxMB: null };
export const SHORT_SIDES: readonly ExportShortSide[] = [480, 720, 1080];
export const FPS_CHOICES: readonly ExportFps[] = [30, 60];
/** The usual ceilings: a Discord file, a WhatsApp video, an e-mail-friendly upload. */
export const WEIGHT_PRESETS: readonly number[] = [8, 25, 50];

export const AUDIO_BPS = 128_000;
const MIN_VIDEO_BPS = 200_000;
/** The share of the ceiling given to the streams: the container and the rate's swings take the rest. */
const WEIGHT_MARGIN = 0.9;
const BASE_VIDEO_BPS: Record<ExportShortSide, number> = { 480: 2_500_000, 720: 5_000_000, 1080: 8_000_000 };

/** The picture size for a montage of `aspectW × aspectH` whose short side is `short` (even numbers, as encoders want). */
export function exportSize(aspectW: number, aspectH: number, short: ExportShortSide): { width: number; height: number } {
  const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);
  if (aspectW >= aspectH) return { width: even((short * aspectW) / aspectH), height: short };
  return { width: short, height: even((short * aspectH) / aspectW) };
}

/**
 * The video bit rate. Without a ceiling, the size's usual quality (half again at 60 frames/s).
 * With one, the ceiling spread over the length, never above the usual quality. `fits` is false
 * when even the lowest rate weighs more than the ceiling.
 */
export function videoBitrate(s: ExportSettings, durationSec: number, hasAudio: boolean): { bps: number; fits: boolean } {
  const usual = BASE_VIDEO_BPS[s.short] * (s.fps === 60 ? 1.5 : 1);
  if (s.maxMB === null) return { bps: usual, fits: true };
  const seconds = Math.max(0.5, durationSec);
  const budget = (s.maxMB * 1_000_000 * 8 * WEIGHT_MARGIN) / seconds - (hasAudio ? AUDIO_BPS : 0);
  if (budget < MIN_VIDEO_BPS) return { bps: MIN_VIDEO_BPS, fits: false };
  return { bps: Math.round(Math.min(usual, budget)), fits: true };
}

/** What the file should weigh, in MB, at those rates. */
export function estimateMB(videoBps: number, durationSec: number, hasAudio: boolean): number {
  return ((videoBps + (hasAudio ? AUDIO_BPS : 0)) * Math.max(0, durationSec)) / 8 / 1_000_000;
}

const MIME_CANDIDATES: Record<ExportContainer, readonly string[]> = {
  // H.264 with AAC first (plays everywhere), then with Opus where the platform has no AAC encoder
  mp4: ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=avc1,opus', 'video/mp4'],
  webm: ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9', 'video/webm'],
};

/** The first recording type of the container this recorder can make, or null. */
export function pickMime(container: ExportContainer, isSupported: (mime: string) => boolean): string | null {
  for (const mime of MIME_CANDIDATES[container]) {
    try {
      if (isSupported(mime)) return mime;
    } catch (err) {
      console.warn('[mascot-studio] MediaRecorder.isTypeSupported failed for', mime, err);
    }
  }
  return null;
}

/** The download's name: the montage title in plain letters, or `mascot-scenario`. */
export function exportFileName(title: string, container: ExportContainer): string {
  const slug = title
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `${slug || 'mascot-scenario'}.${container}`;
}

/** Settings read back from storage; anything unknown falls back to the default. */
export function parseExportSettings(raw: unknown): ExportSettings {
  const o = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const container = o.container === 'webm' || o.container === 'mp4' ? o.container : DEFAULT_EXPORT.container;
  const short = SHORT_SIDES.includes(o.short as ExportShortSide) ? (o.short as ExportShortSide) : DEFAULT_EXPORT.short;
  const fps = FPS_CHOICES.includes(o.fps as ExportFps) ? (o.fps as ExportFps) : DEFAULT_EXPORT.fps;
  const maxMB = typeof o.maxMB === 'number' && Number.isFinite(o.maxMB) && o.maxMB > 0 ? o.maxMB : null;
  return { container, short, fps, maxMB };
}
