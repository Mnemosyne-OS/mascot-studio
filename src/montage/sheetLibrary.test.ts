import { describe, expect, it } from 'vitest';
import { normalizeStageClip, parseTimelineJson, serializeTimelineJson } from '@mascot-engine';
import {
  MAX_SHEET_PIXELS,
  appsRootOf,
  listSheetSources,
  parseSheetName,
  sheetClipSeconds,
  sheetFrameAt,
  sheetFrameRect,
  sheetLabel,
  sheetMetaOfProp,
  sheetPathOf,
  sheetPropId,
  sheetPropParts,
  type Invoke,
} from './sheetLibrary';

const ROOT = 'C:/Users/alex/Documents/Mnemosyne Apps';
const APP = 'C:\\Users\\alex\\Documents\\Mnemosyne Apps\\MascotStudio';
/** The sheet Pixel FX really wrote on a real machine on 2026-12-08. */
const WISP = 'critters-wisp_128x104_96f_9x11_30fps_danger.png';

function fakeHost(dirs: Record<string, unknown[]>): Invoke {
  return (async (action: string, payload?: unknown) => {
    if (action === 'dialog.appFolder') return { folder: APP };
    if (action === 'dialog.readDir') {
      const files = dirs[(payload as { dirPath: string }).dirPath];
      return files ? { success: true, files } : { success: false, error: 'Directory does not exist' };
    }
    throw new Error(`unexpected ${action}`);
  }) as Invoke;
}

const dir = (name: string) => ({ name, path: `${ROOT}/${name}`, isDirectory: true, mtime: 0 });
const file = (folder: string, name: string, mtime = 1) => ({ name, path: `${ROOT}/${folder}/sheets/${name}`, isDirectory: false, mtime });

describe('sheetLibrary', () => {
  it('reads the frame layout from a Pixel FX file name', () => {
    expect(parseSheetName(WISP)).toEqual({ label: 'critters-wisp', w: 128, h: 104, frames: 96, cols: 9, rows: 11, fps: 30 });
    // Mirrored, and a second copy of the same export
    expect(parseSheetName('fire-torch_48x64_24f_6x4_12fps_accent_mirrored-2.png')).toMatchObject({ label: 'fire-torch', frames: 24, cols: 6, rows: 4, fps: 12 });
    expect(parseSheetName('fire-torch_48x64_24f_6x4_12fps.png')?.w).toBe(48);
    expect(sheetLabel(parseSheetName(WISP)!)).toBe('critters wisp');
  });

  it('refuses a name that does not say how to cut the picture, or says it wrong', () => {
    expect(parseSheetName('cover.png')).toBeNull();
    expect(parseSheetName(WISP.replace('.png', '.jpg'))).toBeNull();
    expect(parseSheetName('_128x104_96f_9x11_30fps.png')).toBeNull();
    // More frames than cells
    expect(parseSheetName('a_10x10_13f_3x4_10fps.png')).toBeNull();
    expect(parseSheetName('a_10x10_4f_2x2_0fps.png')).toBeNull();
    const side = Math.ceil(Math.sqrt(MAX_SHEET_PIXELS / 4)) + 1;
    expect(parseSheetName(`a_${side}x${side}_4f_2x2_10fps.png`)).toBeNull();
  });

  it('keeps a sheet as a prop relative to Mnemosyne Apps, and never lets it leave that folder', () => {
    const id = sheetPropId('Pixel FX', WISP);
    expect(id).toBe(`sheet:Pixel FX/sheets/${WISP}`);
    expect(sheetPropParts(id)).toEqual(['Pixel FX', WISP]);
    expect(sheetMetaOfProp(id)?.frames).toBe(96);
    expect(sheetPathOf(ROOT, id)).toBe(`${ROOT}/Pixel FX/sheets/${WISP}`);
    expect(sheetPathOf('C:\\Docs\\Mnemosyne Apps\\', id)).toBe(`C:\\Docs\\Mnemosyne Apps\\Pixel FX\\sheets\\${WISP}`);
    expect(sheetPropParts(`sheet:../sheets/${WISP}`)).toBeNull();
    expect(sheetPropParts(`sheet:Pixel FX/other/${WISP}`)).toBeNull();
    expect(sheetPropParts(`sheet:C:\\x/sheets/${WISP}`)).toBeNull();
    expect(sheetPropParts('coffee')).toBeNull();
    expect(appsRootOf(APP)).toEqual({ root: 'C:\\Users\\alex\\Documents\\Mnemosyne Apps', own: 'MascotStudio' });
  });

  it('survives a save and a reload of the montage', () => {
    const id = sheetPropId('Pixel FX', WISP);
    const back = parseTimelineJson(serializeTimelineJson({ stageClips: [normalizeStageClip({ prop: id, duration: 3.2 })] }));
    expect(back.stageClips[0]?.prop).toBe(id);
  });

  it('plays frame by frame at the sheet’s rate, loops, and cuts the right cell', () => {
    const meta = parseSheetName(WISP)!;
    expect(sheetFrameAt(meta, 0)).toBe(0);
    expect(sheetFrameAt(meta, 0.5)).toBe(15);
    // 96 frames at 30 fps last 3.2 s: the clip loops past one play
    expect(sheetFrameAt(meta, 3.2)).toBe(0);
    expect(sheetFrameAt(meta, 3.25)).toBe(1);
    expect(sheetFrameRect(meta, 0)).toEqual([0, 0, 128, 104]);
    expect(sheetFrameRect(meta, 15)).toEqual([6 * 128, 1 * 104, 128, 104]);
    expect(sheetFrameRect(meta, 95)).toEqual([5 * 128, 10 * 104, 128, 104]);
    expect(sheetClipSeconds(meta)).toBe(3.2);
    expect(sheetClipSeconds({ frames: 6, fps: 12 })).toBe(2);
    expect(sheetClipSeconds({ frames: 300, fps: 10 })).toBe(8);
  });

  it('lists every sibling app folder that has a sheets folder, newest sheet first, never its own', async () => {
    const host = fakeHost({
      [`C:\\Users\\alex\\Documents\\Mnemosyne Apps`]: [dir('Pixel FX'), dir('MusicLoop'), dir('MascotStudio'), dir('Spark FX'), file('', 'stray.png')],
      [`${ROOT}/Pixel FX/sheets`]: [
        file('Pixel FX', WISP, 1),
        file('Pixel FX', 'fire-torch_48x64_24f_6x4_12fps_accent.png', 5),
        file('Pixel FX', 'notes.txt', 9),
      ],
      [`${ROOT}/MascotStudio/sheets`]: [file('MascotStudio', WISP)],
      [`${ROOT}/Spark FX/sheets`]: [],
    });
    const res = await listSheetSources(host);
    expect(res.sources.map((s) => s.name)).toEqual(['Pixel FX', 'Spark FX']);
    expect(res.sources[0]!.sheets.map((s) => s.label)).toEqual(['fire-torch', 'critters-wisp']);
    expect(res.sources[0]!.sheets[1]!.id).toBe(sheetPropId('Pixel FX', WISP));
    // A folder with nothing exported yet is still a source: its palette says so
    expect(res.sources[1]!.sheets).toEqual([]);
  });

  it('has no source when no app saved a sheets folder', async () => {
    const res = await listSheetSources(fakeHost({ [`C:\\Users\\alex\\Documents\\Mnemosyne Apps`]: [dir('MusicLoop')] }));
    expect(res.sources).toEqual([]);
  });
});
