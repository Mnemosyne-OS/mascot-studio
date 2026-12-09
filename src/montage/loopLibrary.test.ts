import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchLoopBytes, isLoopFile, listMusicLoopLoops, loopLabel, musicLoopFolderOf, type Invoke } from './loopLibrary';

const APP = 'C:\\Users\\alex\\Documents\\Mnemosyne Apps\\MascotStudio';
const LOOPS = 'C:\\Users\\alex\\Documents\\Mnemosyne Apps\\MusicLoop';

function fakeHost(dirs: Record<string, unknown[] | 'fail'>): Invoke {
  return (async (action: string, payload?: unknown) => {
    if (action === 'dialog.appFolder') return { folder: APP };
    if (action === 'dialog.readDir') {
      const dir = (payload as { dirPath: string }).dirPath;
      const files = dirs[dir];
      if (!files || files === 'fail') return { success: false, error: 'Directory does not exist' };
      return { success: true, files };
    }
    throw new Error(`unexpected ${action}`);
  }) as Invoke;
}

afterEach(() => vi.unstubAllGlobals());

describe('loopLibrary', () => {
  it('finds MusicLoop next to this app’s folder, on Windows and POSIX paths', () => {
    expect(musicLoopFolderOf(APP)).toBe(LOOPS);
    expect(musicLoopFolderOf('/home/alex/Mnemosyne Apps/MascotStudio/')).toBe('/home/alex/Mnemosyne Apps/MusicLoop');
    expect(musicLoopFolderOf('MascotStudio')).toBeNull();
  });

  it('keeps sounds only and names them without their extension', () => {
    expect(isLoopFile('beat.WAV')).toBe(true);
    expect(isLoopFile('cover.png')).toBe(false);
    expect(isLoopFile('.wav')).toBe(false);
    expect(loopLabel('Funky-2.wav')).toBe('Funky-2');
  });

  it('lists the loops of the folder first, newest first, then each sub-folder', async () => {
    const host = fakeHost({
      [LOOPS]: [
        { name: 'old.wav', path: `${LOOPS}/old.wav`, isDirectory: false, mtime: 1 },
        { name: 'new.wav', path: `${LOOPS}/new.wav`, isDirectory: false, mtime: 9 },
        { name: 'notes.txt', path: `${LOOPS}/notes.txt`, isDirectory: false, mtime: 5 },
        { name: 'pads', path: `${LOOPS}/pads`, isDirectory: true, mtime: 0 },
      ],
      [`${LOOPS}/pads`]: [{ name: 'Funky.wav', path: `${LOOPS}/pads/Funky.wav`, isDirectory: false, mtime: 3 }],
    });
    const res = await listMusicLoopLoops(host);
    expect(res.kind).toBe('loops');
    if (res.kind !== 'loops') return;
    expect(res.loops.map((l) => `${l.group}/${l.name}`)).toEqual(['/new.wav', '/old.wav', 'pads/Funky.wav']);
  });

  it('says none, not an error, when MusicLoop has no folder or no sound', async () => {
    expect((await listMusicLoopLoops(fakeHost({ [LOOPS]: 'fail' }))).kind).toBe('none');
    expect((await listMusicLoopLoops(fakeHost({ [LOOPS]: [{ name: 'a.txt', path: 'x', isDirectory: false }] }))).kind).toBe('none');
  });

  it('reads one loop through the URL the host opens, and reports a refusal', async () => {
    const bytes = new Uint8Array([1, 2, 3]).buffer;
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes })));
    const host = (async (action: string) =>
      action === 'dialog.mediaUrl' ? { success: true, data: { url: 'mnemo-media://f/x' } } : null) as Invoke;
    expect(await fetchLoopBytes(host, `${LOOPS}/new.wav`)).toBe(bytes);
    const refusing = (async () => ({ success: false, error: 'PATH_OUTSIDE_HOME' })) as Invoke;
    await expect(fetchLoopBytes(refusing, 'C:/x.wav')).rejects.toThrow('PATH_OUTSIDE_HOME');
  });
});
