import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { normalizeMix, normalizeTimeline } from '@mascot-engine';
import { AudioMixer, type MixerTrack } from './AudioMixer';
import { translate, type Key } from '../i18n/strings';

const t = (key: Key, vars?: Record<string, string | number>) => translate('en', key, vars);
const TRACKS: MixerTrack[] = [
  { id: 'voice', label: 'mix.voice', value: 1, max: 1.5 },
  { id: 'fx', label: 'mix.fx', value: 0.5, max: 1.5 },
  { id: 'music', label: 'mix.music', value: 0.38, max: 1.2 },
];

describe('AudioMixer', () => {
  it('opens on its icon, shows one fader per track, and hands a moved fader over', () => {
    const onChange = vi.fn();
    render(<AudioMixer tracks={TRACKS} t={t} onChange={onChange} />);
    expect(screen.queryByRole('slider', { name: 'FX' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: t('mix.title') }));
    expect(screen.getAllByRole('slider')).toHaveLength(3);
    fireEvent.change(screen.getByRole('slider', { name: 'FX' }), { target: { value: '0.2' } });
    expect(onChange).toHaveBeenCalledWith('fx', 0.2);
  });

  it('closes with Escape', () => {
    render(<AudioMixer tracks={TRACKS} t={t} onChange={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: t('mix.title') }));
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryAllByRole('slider')).toHaveLength(0);
  });
});

describe('montage mix', () => {
  it('starts the FX track a little under the voices and keeps what the person set', () => {
    expect(normalizeTimeline({ tracks: [{ id: 'v1', name: 'V1', clips: [] }] }).mix).toEqual({ voice: 1, fx: 0.8 });
    const kept = normalizeTimeline({ tracks: [{ id: 'v1', name: 'V1', clips: [] }], mix: { voice: 1.2, fx: 0.1 } });
    expect(kept.mix).toEqual({ voice: 1.2, fx: 0.1 });
    expect(normalizeMix({ voice: 9, fx: -1 })).toEqual({ voice: 1.5, fx: 0 });
  });
});
