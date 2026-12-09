/**
 * Drives one fur stage (`fur/stage.html?puppet`) living in an iframe of the same origin.
 * Orders go by postMessage (`cfg`, `mood`, `move`, `talk`, `amp`, `listen`, `pose`, `scenario`);
 * the stage answers `puppetReady` once, and `snapshot` with a transparent PNG.
 * In capture mode (`&capture`) the stage does not animate by itself: `frame()` steps it by
 * 1/30 s and its WebGL canvas is read in the same task, which is how the montage draws it.
 */
import type { FurConfig } from '../model/characters';

export interface FurOrder {
  cfg?: FurConfig;
  mood?: string;
  move?: string;
  talk?: boolean;
  listen?: boolean;
  amp?: number;
  bubble?: string;
  scenario?: string | null;
  /** Light mode: fewer fur layers and a lower resolution. */
  eco?: boolean;
  pose?: Partial<Record<'x' | 'y' | 'ry' | 'rz' | 'gx' | 'gy' | 's', number>>;
}

/**
 * The montage's turn of the body, on top of the puppet's own pose: pitch (rx), yaw (ry, above 0
 * toward the right of the stage) and roll (rz) in radians, and the volume-keeping squash (s).
 * Set for every frame it steps, never smoothed, so a frame shows the pose of its own time.
 */
export interface FurRig {
  rx: number;
  ry: number;
  rz: number;
  s: number;
}

/** From the stage page's load (three.js downloaded and run) to its puppetReady: WebGL starting. */
const READY_TIMEOUT_MS = 15_000;
/** From the iframe's creation: the page and three.js (~1.5 MB) may come slowly over a web page's network. */
const LOAD_TIMEOUT_MS = 180_000;
const SNAPSHOT_TIMEOUT_MS = 8_000;

/** Relative to the page: the cartridge is built with `base: './'` and `fur/` sits beside index.html. */
export function furStageUrl(capture: boolean): string {
  return `fur/stage.html?puppet${capture ? '&capture' : ''}`;
}

type StageWindow = Window & { __frame?: (step?: number) => void; __rig?: (r: FurRig) => void; __cfg?: (cfg: FurConfig) => void };

export class FurPuppet {
  readonly ready: Promise<void>;
  private readonly frameEl: HTMLIFrameElement;
  private snapSeq = 0;
  private readonly pending = new Map<string, { resolve: (png: string) => void; reject: (e: Error) => void }>();
  private readonly onMessage: (e: MessageEvent) => void;
  private disposed = false;
  private readyTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly onLoad: () => void;

  constructor(frameEl: HTMLIFrameElement) {
    this.frameEl = frameEl;
    let markReady: () => void = () => undefined;
    let markFailed: (e: Error) => void = () => undefined;
    this.ready = new Promise<void>((resolve, reject) => {
      markReady = resolve;
      markFailed = reject;
    });
    // The clock for a broken stage starts once its page has loaded: on a slow network (a Space on
    // Hugging Face) three.js alone took more than 15 s, and the creatures never appeared
    const arm = (ms: number) => {
      if (this.readyTimer) clearTimeout(this.readyTimer);
      this.readyTimer = setTimeout(() => markFailed(new Error('FUR_STAGE_TIMEOUT')), ms);
    };
    arm(LOAD_TIMEOUT_MS);
    this.onLoad = () => {
      if (this.readyTimer) arm(READY_TIMEOUT_MS);
    };
    frameEl.addEventListener('load', this.onLoad);
    this.onMessage = (e: MessageEvent) => {
      if (e.source !== frameEl.contentWindow) return;
      const m = (e.data ?? {}) as { puppetReady?: boolean; snapshot?: string; png?: string; error?: string };
      if (m.puppetReady) {
        if (this.readyTimer) clearTimeout(this.readyTimer);
        this.readyTimer = null;
        markReady();
      }
      if (m.snapshot && this.pending.has(m.snapshot)) {
        const p = this.pending.get(m.snapshot)!;
        this.pending.delete(m.snapshot);
        if (m.png) p.resolve(m.png);
        else p.reject(new Error(m.error || 'SNAPSHOT_FAILED'));
      }
    };
    window.addEventListener('message', this.onMessage);
    // A rejected ready that nobody awaits would surface as an unhandled rejection
    this.ready.catch((err) => console.error('[mascot-studio] fur stage did not start:', err));
  }

  send(order: FurOrder): void {
    if (this.disposed) return;
    this.frameEl.contentWindow?.postMessage(order, '*');
  }

  /** A posed, transparent 180 px PNG of the creature as configured now. */
  snapshot(mood = ''): Promise<string> {
    const id = `s${++this.snapSeq}`;
    return new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error('SNAPSHOT_TIMEOUT'));
      }, SNAPSHOT_TIMEOUT_MS);
      this.pending.set(id, {
        resolve: (png) => {
          clearTimeout(timer);
          resolve(png);
        },
        reject: (err) => {
          clearTimeout(timer);
          reject(err);
        },
      });
      this.frameEl.contentWindow?.postMessage({ snapshot: id, mood }, '*');
    });
  }

  /**
   * Sets the montage's turn of the body, in the same task (a message would reach the stage after
   * the frame stepped next). A stage that does not know it yet ignores it.
   */
  rig(r: FurRig): void {
    if (this.disposed) return;
    const w = this.frameEl.contentWindow as StageWindow | null;
    w?.__rig?.(r);
  }

  /**
   * Sets the creature's look in the same task, so the next frame drawn shows it; a stage not
   * started yet gets it as a message, read when it starts.
   */
  setLook(cfg: FurConfig): void {
    if (this.disposed) return;
    const w = this.frameEl.contentWindow as StageWindow | null;
    if (w?.__cfg) w.__cfg(cfg);
    else this.send({ cfg });
  }

  /** Capture mode only: steps the stage one frame (1/30 s). */
  frame(): void {
    const w = this.frameEl.contentWindow as StageWindow | null;
    w?.__frame?.();
  }

  /** Capture mode only: draws the same instant again, with the turn rig() just set (no step). */
  redraw(): void {
    const w = this.frameEl.contentWindow as StageWindow | null;
    w?.__frame?.(0);
  }

  /** The stage's WebGL canvas. */
  canvas(): HTMLCanvasElement | null {
    return this.frameEl.contentDocument?.querySelector<HTMLCanvasElement>('#view canvas') ?? null;
  }

  dispose(): void {
    this.disposed = true;
    // A stage taken down before it answered did not fail: nobody waits for it any more
    if (this.readyTimer) clearTimeout(this.readyTimer);
    this.readyTimer = null;
    this.frameEl.removeEventListener('load', this.onLoad);
    window.removeEventListener('message', this.onMessage);
    for (const p of this.pending.values()) p.reject(new Error('DISPOSED'));
    this.pending.clear();
  }
}
