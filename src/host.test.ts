import { afterEach, describe, expect, it, vi } from 'vitest';
import { NAME_TRIES, savePngInAppFolder, saveSvgInAppFolder, sdk } from './host';

describe('MascotStudio host file saving', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('saves SVG via dialog.appFolder({ create: true }) + dialog.readDir + dialog.writeFile without overwriting', async () => {
    const spy = vi.spyOn(sdk, 'invoke').mockImplementation(async (action) => {
      if (action === 'dialog.appFolder') return { folder: 'C:\\Users\\alex\\Documents\\Mnemosyne Apps\\MascotStudio' };
      if (action === 'dialog.readDir') return { success: true, files: [{ name: 'KRAB-happy.svg' }] };
      if (action === 'dialog.writeFile') return { success: true };
      throw new Error(`Unexpected action ${action}`);
    });

    const out = await saveSvgInAppFolder('<svg></svg>', (c) => (c === 1 ? 'krab-happy.svg' : `krab-happy-${c}.svg`));
    expect(out).toEqual({
      kind: 'saved',
      path: 'C:\\Users\\alex\\Documents\\Mnemosyne Apps\\MascotStudio\\krab-happy-2.svg',
      bytes: 11,
    });
    expect(spy).toHaveBeenNthCalledWith(1, 'dialog.appFolder', { create: true }, 0);
    expect(spy).toHaveBeenNthCalledWith(
      3,
      'dialog.writeFile',
      {
        filePath: 'C:\\Users\\alex\\Documents\\Mnemosyne Apps\\MascotStudio\\krab-happy-2.svg',
        content: '<svg></svg>',
      },
      30_000
    );
    expect(spy).not.toHaveBeenCalledWith('dialog.writeAppBytes', expect.anything(), expect.anything());
  });

  it('surfaces refused code when readDir or writeFile fails on SVG export', async () => {
    vi.spyOn(sdk, 'invoke').mockImplementation(async (action) => {
      if (action === 'dialog.appFolder') return { folder: '/home/alex/Mnemosyne Apps/MascotStudio' };
      if (action === 'dialog.readDir') return { success: false, error: 'PERMISSION_DENIED' };
      throw new Error(`Unexpected ${action}`);
    });

    const out = await saveSvgInAppFolder('<svg/>', () => 'bip.svg');
    expect(out).toEqual({ kind: 'refused', code: 'PERMISSION_DENIED' });
  });

  it('returns EXISTS when all numbered SVG filenames are occupied', async () => {
    const occupied = Array.from({ length: NAME_TRIES }, (_, i) => ({
      name: i === 0 ? 'bip.svg' : `bip-${i + 1}.svg`,
    }));
    vi.spyOn(sdk, 'invoke').mockImplementation(async (action) => {
      if (action === 'dialog.appFolder') return { folder: '/home/alex/Mnemosyne Apps/MascotStudio' };
      if (action === 'dialog.readDir') return { success: true, files: occupied };
      throw new Error(`Unexpected ${action}`);
    });

    const out = await saveSvgInAppFolder('<svg/>', (c) => (c === 1 ? 'bip.svg' : `bip-${c}.svg`));
    expect(out).toEqual({ kind: 'refused', code: 'EXISTS' });
  });

  it('saves PNG via dialog.writeAppBytes and retries on EXISTS', async () => {
    let tries = 0;
    const spy = vi.spyOn(sdk, 'invoke').mockImplementation(async (action) => {
      if (action === 'dialog.appFolder') return { folder: 'C:\\Users\\alex\\Mnemosyne Apps\\MascotStudio' };
      if (action === 'dialog.writeAppBytes') {
        tries++;
        if (tries === 1) throw new Error('EXISTS');
        return { path: 'C:\\Apps\\krab-1024px-2.png', bytes: 2048 };
      }
      throw new Error(`Unexpected ${action}`);
    });

    const out = await savePngInAppFolder('AAAA', (c) => (c === 1 ? 'krab-1024px.png' : `krab-1024px-${c}.png`));
    expect(out).toEqual({ kind: 'saved', path: 'C:\\Apps\\krab-1024px-2.png', bytes: 2048 });
    expect(spy).toHaveBeenCalledTimes(3);
  });
});
