import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_EXPORT, estimateMB, exportFileName, exportSize, parseExportSettings, pickMime, videoBitrate } from './exportOptions';

describe('the export settings', () => {
  it('sizes the picture by its short side, landscape, portrait and square', () => {
    expect(exportSize(1280, 720, 1080)).toEqual({ width: 1920, height: 1080 });
    expect(exportSize(720, 1280, 1080)).toEqual({ width: 1080, height: 1920 });
    expect(exportSize(1080, 1080, 720)).toEqual({ width: 720, height: 720 });
    // 480 × 16/9 = 853.3: rounded to an even width
    expect(exportSize(1280, 720, 480)).toEqual({ width: 854, height: 480 });
  });

  it('keeps the usual quality without a ceiling, and spreads a ceiling over the length', () => {
    const s = { ...DEFAULT_EXPORT, short: 1080 as const };
    expect(videoBitrate(s, 10, true)).toEqual({ bps: 8_000_000, fits: true });
    expect(videoBitrate({ ...s, fps: 60 }, 10, true).bps).toBe(12_000_000);
    // 8 MB over 60 s with sound: 8e6 × 8 × 0.9 / 60 − 128 kb/s = 832 kb/s
    const capped = videoBitrate({ ...s, maxMB: 8 }, 60, true);
    expect(capped).toEqual({ bps: 832_000, fits: true });
    expect(estimateMB(capped.bps, 60, true)).toBeCloseTo(7.2, 5);
    // A large ceiling never raises the rate above the usual quality
    expect(videoBitrate({ ...s, maxMB: 500 }, 10, false).bps).toBe(8_000_000);
    // A ceiling too small for the length says so
    expect(videoBitrate({ ...s, maxMB: 1 }, 120, true)).toEqual({ bps: 200_000, fits: false });
  });

  it('picks the first recording type the recorder knows, MP4 with AAC before Opus', () => {
    const known = new Set(['video/mp4;codecs=avc1,opus', 'video/webm']);
    expect(pickMime('mp4', (m) => known.has(m))).toBe('video/mp4;codecs=avc1,opus');
    expect(pickMime('webm', (m) => known.has(m))).toBe('video/webm');
    expect(pickMime('mp4', () => false)).toBeNull();
    // A recorder that throws on a type is the same as one that says no
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    expect(pickMime('webm', () => { throw new Error('nope'); })).toBeNull();
    warn.mockRestore();
  });

  it('names the file after the montage title', () => {
    expect(exportFileName('Démo : Chubi & Kéro !', 'mp4')).toBe('demo-chubi-kero.mp4');
    expect(exportFileName('  ', 'webm')).toBe('mascot-scenario.webm');
  });

  it('reads stored settings back, falling back on anything unknown', () => {
    expect(parseExportSettings({ container: 'webm', short: 720, fps: 60, maxMB: 25 })).toEqual({ container: 'webm', short: 720, fps: 60, maxMB: 25 });
    expect(parseExportSettings({ container: 'avi', short: 999, fps: 24, maxMB: -3 })).toEqual(DEFAULT_EXPORT);
    expect(parseExportSettings(null)).toEqual(DEFAULT_EXPORT);
  });
});
