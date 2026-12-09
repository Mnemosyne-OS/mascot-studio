import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { LoopPicker } from './LoopPicker';
import { translate, type Key } from '../i18n/strings';
import type { Invoke } from './loopLibrary';

const APP = '/home/alex/Mnemosyne Apps/MascotStudio';
const LOOPS = '/home/alex/Mnemosyne Apps/MusicLoop';
const t = (key: Key, vars?: Record<string, string | number>) => translate('en', key, vars);

function host(files: unknown[] | null): Invoke {
  return (async (action: string, payload?: unknown) => {
    if (action === 'dialog.appFolder') return { folder: APP };
    if (action === 'dialog.readDir') {
      const dir = (payload as { dirPath: string }).dirPath;
      return dir === LOOPS && files ? { success: true, files } : { success: false };
    }
    if (action === 'dialog.mediaUrl') return { success: true, data: { url: 'mnemo-media://f/loop' } };
    return null;
  }) as Invoke;
}

afterEach(() => vi.unstubAllGlobals());

describe('LoopPicker', () => {
  it('lists the loops and hands the picked one over as music, then closes', async () => {
    const bytes = new Uint8Array([7]).buffer;
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => bytes })));
    const onPick = vi.fn(async () => {});
    const onClose = vi.fn();
    render(
      <LoopPicker
        invoke={host([{ name: 'Funky-House.wav', path: `${LOOPS}/Funky-House.wav`, isDirectory: false, mtime: 2 }])}
        t={t}
        onPick={onPick}
        onClose={onClose}
      />
    );
    fireEvent.click(await screen.findByRole('button', { name: 'Funky-House' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(onPick).toHaveBeenCalledWith('Funky-House', bytes);
  });

  it('says there is no loop when MusicLoop saved none', async () => {
    render(<LoopPicker invoke={host(null)} t={t} onPick={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByText(t('loops.none'))).toBeTruthy();
  });

  it('keeps the list open and shows why when a loop does not load', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, arrayBuffer: async () => new ArrayBuffer(1) })));
    const onClose = vi.fn();
    render(
      <LoopPicker
        invoke={host([{ name: 'bad.wav', path: `${LOOPS}/bad.wav`, isDirectory: false }])}
        t={t}
        onPick={vi.fn(async () => {
          throw new Error('EncodingError');
        })}
        onClose={onClose}
      />
    );
    fireEvent.click(await screen.findByRole('button', { name: /bad/ }));
    expect(await screen.findByText(t('loops.error', { error: 'EncodingError' }))).toBeTruthy();
    expect(onClose).not.toHaveBeenCalled();
  });
});
