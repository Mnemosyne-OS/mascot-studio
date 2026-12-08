/**
 * An imported video as the multi-track montage's backdrop (TimelineStudio).
 * It replaces the designed decor while it has a frame, never changes the montage's length, and
 * follows the playhead: played with the timeline, sought on a scrub, a loop or an export start.
 * Kept in memory only (an object URL): it is not saved with the scenario.
 */

export interface BackdropVideo {
  name: string;
  url: string;
  duration: number;
}

/** The video element's part this module uses (a real <video>, or a stand-in in tests). */
export interface VideoLike {
  currentTime: number;
  readonly duration: number;
  readonly paused: boolean;
  readonly seeking: boolean;
  play(): Promise<void>;
  pause(): void;
}

/** How far the video may drift from the playhead while playing before it is sought back. */
export const PLAY_DRIFT_S = 0.3;
/** How far a paused video may sit from the playhead (a scrub) before it is sought. */
export const PAUSED_DRIFT_S = 0.04;

/**
 * Keeps the video on the timeline's time `t`. Past its end it rests on its last frame.
 * Called on every drawn frame; it only acts when the video is off.
 */
export function syncBackdropVideo(v: VideoLike, t: number, play: boolean): void {
  const d = v.duration;
  const known = Number.isFinite(d) && d > 0;
  const target = known ? Math.min(t, d) : t;
  const pastEnd = known && t >= d;
  if (play && !pastEnd) {
    if (v.paused) {
      v.currentTime = target;
      v.play().catch((err) => console.warn('[mascot-studio] backdrop video did not start:', err));
    } else if (Math.abs(v.currentTime - target) > PLAY_DRIFT_S) {
      v.currentTime = target;
    }
    return;
  }
  if (!v.paused) v.pause();
  if (!v.seeking && Math.abs(v.currentTime - target) > PAUSED_DRIFT_S) v.currentTime = target;
}

/** Draws the video's current frame over the whole canvas, cropped (never stretched). */
export function drawVideoCover(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, width: number, height: number): boolean {
  if (video.readyState < 2) return false;
  const vw = video.videoWidth || width;
  const vh = video.videoHeight || height;
  const k = Math.max(width / vw, height / vh);
  const w = vw * k;
  const h = vh * k;
  ctx.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
  return true;
}

/** Waits until a fresh element can show its first frame; false on an error or after the time limit. */
export function whenVideoReady(v: HTMLVideoElement, timeoutMs = 15_000): Promise<boolean> {
  if (v.readyState >= 2) return Promise.resolve(true);
  return new Promise((resolve) => {
    const done = (ok: boolean) => {
      clearTimeout(timer);
      v.removeEventListener('loadeddata', onOk);
      v.removeEventListener('error', onErr);
      resolve(ok);
    };
    const onOk = () => done(true);
    const onErr = () => done(false);
    const timer = setTimeout(() => done(false), timeoutMs);
    v.addEventListener('loadeddata', onOk);
    v.addEventListener('error', onErr);
  });
}
