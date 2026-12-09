import { describe, expect, it, vi } from 'vitest';
import { drawScenarioFrame, normalizeStageClip, stagePropPose } from '@mascot-engine';
import { sheetPropId, type Invoke } from './sheetLibrary';
import { SHEET_UNITS, SheetStore, drawSheetStageProp, type DecodeImage } from './sheetStage';

const APP = 'C:/Users/alex/Documents/Mnemosyne Apps/MascotStudio';
const WISP = 'critters-wisp_128x104_96f_9x11_30fps_danger.png';
const PROP = sheetPropId('Pixel FX', WISP);
const PNG = 'data:image/png;base64,AAAA';

function host(read: (filePath: string) => unknown): Invoke & { calls: string[] } {
  const calls: string[] = [];
  const fn = (async (action: string, payload?: unknown) => {
    if (action === 'dialog.appFolder') return { folder: APP };
    if (action === 'dialog.readFile') {
      const p = (payload as { filePath: string }).filePath;
      calls.push(p);
      return read(p);
    }
    throw new Error(`unexpected ${action}`);
  }) as Invoke & { calls: string[] };
  fn.calls = calls;
  return fn;
}

/** A decoded picture of the size the file name promises (9 x 128 by 11 x 104). */
const decodeOk: DecodeImage = async () => ({ width: 9 * 128, height: 11 * 104 }) as unknown as CanvasImageSource & { width: number; height: number };

function recordingCtx() {
  const drawn: unknown[][] = [];
  const ctx = {
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    rotate: vi.fn(),
    scale: vi.fn(),
    drawImage: (...a: unknown[]) => drawn.push(a),
    globalAlpha: 1,
    imageSmoothingEnabled: true,
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, drawn, raw: ctx };
}

describe('SheetStore', () => {
  it('reads a sheet once, next to this app’s folder, and tells when it arrived', async () => {
    const h = host(() => ({ success: true, isBinary: true, content: PNG }));
    const onLoaded = vi.fn();
    const store = new SheetStore(h, onLoaded, decodeOk);
    expect(store.image(PROP)).toBeNull();
    expect(await store.load(PROP)).toBe(true);
    expect(store.image(PROP)).not.toBeNull();
    expect(h.calls).toEqual([`C:/Users/alex/Documents/Mnemosyne Apps/Pixel FX/sheets/${WISP}`]);
    expect(onLoaded).toHaveBeenCalledTimes(1);
  });

  it('refuses a picture whose size is not the layout its name gives, and does not ask again', async () => {
    const h = host(() => ({ success: true, content: PNG }));
    const store = new SheetStore(h, () => {}, async () => ({ width: 100, height: 100 }) as never);
    expect(await store.load(PROP)).toBe(false);
    expect(store.failure(PROP)).toBe('SHEET_SIZE_MISMATCH');
    expect(store.image(PROP)).toBeNull();
    expect(h.calls).toHaveLength(1);
  });

  it('names what the export will miss: an unreadable sheet, never a drawn object', async () => {
    const h = host(() => ({ success: false, error: 'File does not exist' }));
    const store = new SheetStore(h, () => {}, decodeOk);
    expect(await store.whenReady([PROP, PROP, 'coffee'])).toEqual([PROP]);
    expect(store.failure(PROP)).toBe('File does not exist');
  });

  it('asks again for a failed sheet once the folders are read again', async () => {
    let there = false;
    const h = host(() => (there ? { success: true, content: PNG } : { success: false, error: 'File does not exist' }));
    const store = new SheetStore(h, () => {}, decodeOk);
    expect(await store.load(PROP)).toBe(false);
    expect(store.image(PROP)).toBeNull();
    expect(h.calls).toHaveLength(1);
    there = true;
    store.retryFailed();
    expect(await store.load(PROP)).toBe(true);
    expect(store.failure(PROP)).toBeNull();
  });
});

describe('drawSheetStageProp', () => {
  const clip = (localT: number) => ({ ...normalizeStageClip({ prop: PROP, x: 0.2, y: -0.1, scale: 1.5, entrance: 'none', duration: 4 }), localT });

  it('draws the frame of the clip’s time, at the place a drawn object would stand, pixels kept sharp', async () => {
    const store = new SheetStore(host(() => ({ success: true, content: PNG })), () => {}, decodeOk);
    await store.load(PROP);
    const { ctx, drawn, raw } = recordingCtx();
    expect(drawSheetStageProp(ctx, clip(0), 1280, 720, store)).toBe(true);
    expect(drawSheetStageProp(ctx, clip(0.5), 1280, 720, store)).toBe(true);
    // Frame 0 is the first cell, frame 15 (0.5 s at 30 fps) sits in column 6 of row 1
    expect(drawn[0]!.slice(1, 5)).toEqual([0, 0, 128, 104]);
    expect(drawn[1]!.slice(1, 5)).toEqual([768, 104, 128, 104]);
    // Centred on its pose, longest side SHEET_UNITS units of the object space
    expect(drawn[0]!.slice(5)).toEqual([-SHEET_UNITS / 2, (-SHEET_UNITS * 104) / 128 / 2, SHEET_UNITS, (SHEET_UNITS * 104) / 128]);
    const pose = stagePropPose(clip(0), 1280, 720);
    expect(raw.translate).toHaveBeenCalledWith(pose.cx, pose.cy);
    expect(raw.scale).toHaveBeenCalledWith(pose.unit, pose.unit);
    expect(raw.imageSmoothingEnabled).toBe(false);
  });

  it('takes the place of the library’s object even before its sheet is read, and leaves other objects alone', () => {
    const store = new SheetStore(host(() => new Promise(() => {})), () => {}, decodeOk);
    const { ctx, drawn } = recordingCtx();
    expect(drawSheetStageProp(ctx, clip(1), 1280, 720, store)).toBe(true);
    expect(drawn).toHaveLength(0);
    expect(drawSheetStageProp(ctx, { ...normalizeStageClip({ prop: 'coffee' }), localT: 1 }, 1280, 720, store)).toBe(false);
  });

  it('reaches the frame through drawScenarioFrame, the path of the preview and of the export', async () => {
    const store = new SheetStore(host(() => ({ success: true, content: PNG })), () => {}, decodeOk);
    await store.load(PROP);
    const asked: number[] = [];
    const ctx = new Proxy(
      {},
      {
        get: (_t, key) => {
          if (key === 'drawImage') return (...a: unknown[]) => asked.push(a[1] as number);
          if (key === 'measureText') return () => ({ width: 10 });
          if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop: () => {} });
          if (key === 'canvas') return { width: 1280, height: 720 };
          return () => {};
        },
        set: () => true,
      }
    ) as unknown as CanvasRenderingContext2D;
    const timeline = { tracks: [{ id: 'v1', name: 'V1', clips: [] }], stageClips: [normalizeStageClip({ id: 's', prop: PROP, start: 1, duration: 4, entrance: 'none' })] };
    drawScenarioFrame(ctx, timeline, 1 + 2 / 30, {
      width: 1280,
      height: 720,
      drawStageProp: (c, sp, w, h) => drawSheetStageProp(c, sp, w, h, store),
    });
    // 2/30 s into the clip: frame 2, column 2 of the first row
    expect(asked).toEqual([256]);
  });
});
