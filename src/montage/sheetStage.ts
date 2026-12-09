/**
 * Sprite sheets on the montage's stage: their images, read once and kept, and the frame a stage
 * clip shows at its time. The same `drawSheetStageProp` runs in the preview, the PNG still and the
 * MP4/WebM recorder (all three go through `drawScenarioFrame`'s `drawStageProp`).
 */
import { stagePropPose, type StageClip } from '@mascot-engine';
import { appsRootOf, isSheetProp, sheetFrameAt, sheetFrameRect, sheetMetaOfProp, sheetPathOf, type Invoke, type SheetMeta } from './sheetLibrary';

/** Reading one sheet: a big one is a few MB of base64 across the bridge. */
export const SHEET_READ_TIMEOUT_MS = 30_000;
/** How long an export waits for the sheets it shows before it starts without the missing ones. */
export const SHEET_READY_TIMEOUT_MS = 20_000;
/**
 * A sheet's frame spans this many units of the stage object space on its longest side (a drawn
 * object is about 80 wide). An effect leaves room around itself in its frame: at scale 1 the frame
 * covers about 44 % of the stage's short side, and the effect inside it about a set object's size.
 */
export const SHEET_UNITS = 200;

/** Images as the store needs them: decoded, with their size. */
export interface SheetImage {
  width: number;
  height: number;
}

/** Turns a data URL into a decoded image; injected so the store is testable without a DOM decoder. */
export type DecodeImage = (dataUrl: string) => Promise<CanvasImageSource & SheetImage>;

export const decodeDataUrl: DecodeImage = async (dataUrl) => {
  const img = new Image();
  img.src = dataUrl;
  await img.decode();
  return img;
};

function withTimeout<T>(p: Promise<T>, ms: number, code: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([
    p,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(code)), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

/**
 * The images of the sheets the montage shows, by prop. A sheet is read on first use (a draw asks
 * for it and gets nothing until it is there), and kept for the window's life. A sheet that failed
 * is not asked again until the folders are read again (`retryFailed`).
 */
export class SheetStore {
  private readonly images = new Map<string, CanvasImageSource & SheetImage>();
  private readonly pending = new Map<string, Promise<boolean>>();
  private readonly failed = new Map<string, string>();
  private root: Promise<string | null> | null = null;

  constructor(
    private readonly invoke: Invoke,
    /** Called when a sheet arrives, so a still preview can draw it. */
    private readonly onLoaded: () => void = () => {},
    private readonly decode: DecodeImage = decodeDataUrl
  ) {}

  /** The decoded image, or null while it is read (the read starts here) or when it failed. */
  image(prop: string): (CanvasImageSource & SheetImage) | null {
    const img = this.images.get(prop);
    if (img) return img;
    if (!this.failed.has(prop)) void this.load(prop);
    return null;
  }

  /** The decoded image if it is already there; starts no read. */
  peek(prop: string): (CanvasImageSource & SheetImage) | null {
    return this.images.get(prop) ?? null;
  }

  /** Why a sheet could not be shown, or null. */
  failure(prop: string): string | null {
    return this.failed.get(prop) ?? null;
  }

  /** Asks again for every sheet that failed (the folders were read again: it may be there now). */
  retryFailed(): void {
    this.failed.clear();
  }

  /** Reads one sheet; true once it is there. Concurrent calls share one read. */
  load(prop: string): Promise<boolean> {
    if (this.images.has(prop)) return Promise.resolve(true);
    const running = this.pending.get(prop);
    if (running) return running;
    const job = this.read(prop)
      .then((img) => {
        this.images.set(prop, img);
        this.failed.delete(prop);
        this.onLoaded();
        return true;
      })
      .catch((err: unknown) => {
        const code = err instanceof Error ? err.message : String(err);
        console.warn(`[mascot-studio] sprite sheet not shown (${code}):`, prop);
        this.failed.set(prop, code);
        return false;
      })
      .finally(() => this.pending.delete(prop));
    this.pending.set(prop, job);
    return job;
  }

  /** Waits for every sheet in `props`; returns the ones that are still missing. */
  async whenReady(props: Iterable<string>, timeoutMs = SHEET_READY_TIMEOUT_MS): Promise<string[]> {
    const wanted = [...new Set([...props].filter(isSheetProp))];
    await withTimeout(Promise.all(wanted.map((p) => this.load(p))), timeoutMs, 'SHEETS_TIMEOUT').catch((err: unknown) => {
      console.warn('[mascot-studio] sprite sheets still reading when the export starts:', err);
    });
    return wanted.filter((p) => !this.images.has(p));
  }

  private rootFolder(): Promise<string | null> {
    if (!this.root) {
      this.root = this.invoke<{ folder?: unknown }>('dialog.appFolder', {}, 0)
        .then((res) => (typeof res?.folder === 'string' ? appsRootOf(res.folder)?.root ?? null : null))
        .catch((err: unknown) => {
          // Asked again next time: the permission may be granted later
          this.root = null;
          throw err;
        });
    }
    return this.root;
  }

  private async read(prop: string): Promise<CanvasImageSource & SheetImage> {
    const meta = sheetMetaOfProp(prop);
    if (!meta) throw new Error('NOT_A_SHEET');
    const root = await this.rootFolder();
    const filePath = root ? sheetPathOf(root, prop) : null;
    if (!filePath) throw new Error('NO_APP_FOLDER');
    const res = await this.invoke<{ success?: boolean; content?: unknown; error?: string } | null>(
      'dialog.readFile',
      { filePath },
      SHEET_READ_TIMEOUT_MS
    );
    const url = res?.success && typeof res.content === 'string' ? res.content : '';
    if (!url.startsWith('data:image/png')) throw new Error(res?.error || 'NOT_READ');
    const img = await withTimeout(this.decode(url), SHEET_READ_TIMEOUT_MS, 'DECODE_TIMEOUT');
    // The name said one layout, the picture is another: cutting it would show torn frames
    if (img.width !== meta.cols * meta.w || img.height !== meta.rows * meta.h) throw new Error('SHEET_SIZE_MISMATCH');
    return img;
  }
}

/** The px box a sheet's frame fills when its longest side is `span` px, centred on 0,0. */
export function sheetBox(meta: Pick<SheetMeta, 'w' | 'h'>, span: number): { x: number; y: number; w: number; h: number } {
  const k = span / Math.max(meta.w, meta.h);
  const w = meta.w * k;
  const h = meta.h * k;
  return { x: -w / 2, y: -h / 2, w, h };
}

/**
 * Draws a sheet stage clip at its `localT`. True for every sheet prop, drawn or not yet read:
 * the library must not draw its own object (a lone shadow) in its place.
 */
export function drawSheetStageProp(
  ctx: CanvasRenderingContext2D,
  clip: StageClip & { localT?: number },
  width: number,
  height: number,
  store: SheetStore
): boolean {
  if (!isSheetProp(clip.prop)) return false;
  const meta = sheetMetaOfProp(clip.prop);
  const img = meta ? store.image(clip.prop) : null;
  if (!meta || !img) return true;
  const pose = stagePropPose(clip, width, height);
  if (pose.alpha <= 0) return true;
  const [sx, sy, sw, sh] = sheetFrameRect(meta, sheetFrameAt(meta, pose.localT));
  const box = sheetBox(meta, SHEET_UNITS);
  ctx.save();
  ctx.translate(pose.cx, pose.cy);
  if (pose.rot) ctx.rotate(pose.rot);
  ctx.scale((pose.flip ? -1 : 1) * pose.unit * pose.sx, pose.unit * pose.sy);
  ctx.globalAlpha *= Math.min(1, Math.max(0, pose.alpha));
  // Pixel art stays pixel art when it is scaled up
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(img, sx, sy, sw, sh, box.x, box.y, box.w, box.h);
  ctx.restore();
  return true;
}
