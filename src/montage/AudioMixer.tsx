/**
 * The montage's mixer: one fader per sound track (voices, FX, music), opened from an icon in the
 * transport bar. A fader sets the track's level on top of each clip's own volume; the montage
 * keeps it, so the export sounds like the preview. Escape or a click outside closes.
 */
import { useEffect, useRef, useState } from 'react';
import type { Key } from '../i18n/strings';
import { IconMixer } from '../Icons';

export interface MixerTrack {
  id: 'voice' | 'fx' | 'music';
  label: Key;
  value: number;
  max: number;
}

export function AudioMixer({
  tracks,
  t,
  onChange,
}: {
  tracks: MixerTrack[];
  t: (key: Key, vars?: Record<string, string | number>) => string;
  onChange: (id: MixerTrack['id'], value: number) => void;
}): JSX.Element {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [open]);

  return (
    <div className="ms-mixer" ref={rootRef}>
      <button
        type="button"
        className="icon-btn"
        title={t('mix.title')}
        aria-label={t('mix.title')}
        aria-expanded={open}
        aria-pressed={open}
        onClick={() => setOpen((o) => !o)}
      >
        <IconMixer />
      </button>
      {open && (
        <div className="ms-mixer-pop surface" role="group" aria-label={t('mix.title')}>
          {tracks.map((tr) => {
            const p = Math.round(tr.value * 100);
            const name = t(tr.label);
            return (
              <label key={tr.id} className="ms-mixer-strip">
                <span className="ms-mixer-val ms-mono">{p}</span>
                <input
                  type="range"
                  className="ms-mixer-fader"
                  min={0}
                  max={tr.max}
                  step={0.01}
                  value={tr.value}
                  aria-label={name}
                  aria-valuetext={t('mix.level', { track: name, p })}
                  title={t('mix.level', { track: name, p })}
                  onChange={(e) => onChange(tr.id, parseFloat(e.target.value) || 0)}
                />
                <span className="ms-mixer-name">{name}</span>
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}
