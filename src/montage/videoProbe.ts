/**
 * Reads how long an imported video lasts.
 *
 * Measured 2026-12-07 in Chromium: a WebM written by MediaRecorder (a browser capture, our own
 * WebM export) has no duration in its header, and `video.duration` reads Infinity. Seeking far
 * past the end makes the element scan the file and report the real duration.
 */

/** How long a probe may take before the file is called unreadable. */
export const PROBE_TIMEOUT_MS = 15_000;

/** A duration a montage can use: finite and positive. */
export function usableDuration(d: number): boolean {
  return Number.isFinite(d) && d > 0;
}

/** Resolves with the video's duration in seconds; rejects with VIDEO_UNREADABLE. */
export function probeVideoDuration(url: string, timeoutMs = PROBE_TIMEOUT_MS): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = document.createElement('video');
    probe.preload = 'metadata';
    probe.muted = true;
    let settled = false;
    const finish = (d: number | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      probe.onloadedmetadata = probe.ondurationchange = probe.ontimeupdate = probe.onerror = null;
      probe.removeAttribute('src');
      probe.load();
      if (d === null) reject(new Error('VIDEO_UNREADABLE'));
      else resolve(d);
    };
    const timer = setTimeout(() => finish(null), timeoutMs);
    const check = () => {
      if (usableDuration(probe.duration)) finish(probe.duration);
    };
    probe.onloadedmetadata = () => {
      if (usableDuration(probe.duration)) return finish(probe.duration);
      // No duration in the header: a seek far past the end makes the element find the real one
      probe.ondurationchange = check;
      probe.ontimeupdate = check;
      probe.currentTime = 1e7;
    };
    probe.onerror = () => finish(null);
    probe.src = url;
  });
}
