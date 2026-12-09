/**
 * What MascotStudio looks like from across the board (see farModel).
 *
 * Three things survive the distance: which screen the studio is on, the three
 * screens to switch to, and the faces of the cast. Every length is the base
 * size times `k`, so the view reads the same at 30% as the studio does at 100%.
 *
 * The buttons are push buttons: they light while pressed and spring back, they
 * keep no state of their own. A click picks the screen the studio will show up
 * close; a double-click picks it AND opens the window fullscreen on it (the
 * host hears `onFullscreen`, a cartridge cannot fly the camera to itself).
 */
import { useEffect, useState } from 'react';
import type { Character } from '../model/characters';
import type { ViewId } from '../agentActions';
import type { Key } from '../i18n/strings';
import { IconFilm, IconGrid, IconStudio, KraboLogo } from '../Icons';
import { farLayoutScale } from './farModel';

/** At most this many faces: past six they are too small to tell apart. */
export const FAR_CAST_MAX = 6;

const FACE = 76;
const GAP = 16;
/** Base-size box of the whole view, the one `farLayoutScale` fits in the window. */
const BODY = { width: FAR_CAST_MAX * FACE + (FAR_CAST_MAX - 1) * GAP, height: 44 + GAP + 64 + GAP + FACE + 28 + GAP + 22 };

interface Props {
  zoom: number;
  cast: Character[];
  selectedId: string;
  onView: (view: ViewId) => void;
  onOpen: (id: string) => void;
  /** Asks the board for this window fullscreen. */
  onFullscreen: () => void;
  t: (key: Key, vars?: Record<string, string | number>) => string;
}

export function StudioFar({ zoom, cast, selectedId, onView, onOpen, onFullscreen, t }: Props): JSX.Element {
  // The frame's own box IS the window's size in world pixels; resizing the
  // window must re-fit the view.
  const [frame, setFrame] = useState(() => ({ w: window.innerWidth, h: window.innerHeight }));
  useEffect(() => {
    const sync = () => setFrame({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);

  const k = farLayoutScale(zoom, frame, BODY);
  const px = (n: number) => `${Math.round(n * k)}px`;
  const selected = cast.find((c) => c.id === selectedId) ?? cast[0];
  const screens: { id: ViewId; label: string; icon: JSX.Element }[] = [
    { id: 'deck', label: t('tab.deck'), icon: <IconGrid /> },
    { id: 'character', label: selected ? selected.name : t('tab.characterNone'), icon: <IconStudio /> },
    { id: 'montage', label: t('tab.montage'), icon: <IconFilm /> },
  ];
  const faces = cast.slice(0, FAR_CAST_MAX);

  return (
    <div className="ms-far" data-testid="studio-far" style={{ gap: px(GAP), padding: px(GAP) }}>
      <div className="ms-far-brand" style={{ gap: px(12), fontSize: px(30) }}>
        <KraboLogo size={Math.round(40 * k)} />
        <strong>MascotStudio</strong>
      </div>

      <nav className="ms-far-screens" aria-label={t('tab.list')} style={{ gap: px(GAP) }}>
        {screens.map((s) => (
          <button
            key={s.id}
            type="button"
            style={{ gap: px(10), fontSize: px(22), padding: `${px(14)} ${px(22)}`, borderRadius: px(14), borderWidth: px(2) }}
            onClick={() => onView(s.id)}
            onDoubleClick={() => {
              onView(s.id);
              onFullscreen();
            }}
          >
            <span className="ms-far-icon" style={{ width: px(26), height: px(26) }}>{s.icon}</span>
            <span>{s.label}</span>
          </button>
        ))}
      </nav>

      {faces.length > 0 && (
        <div className="ms-far-cast" style={{ gap: px(GAP) }}>
          {faces.map((c) => (
            <button
              key={c.id}
              type="button"
              title={c.name}
              style={{ width: px(FACE), gap: px(4), fontSize: px(14), borderRadius: px(14), borderWidth: px(2), padding: px(4) }}
              onClick={() => onOpen(c.id)}
              onDoubleClick={() => {
                onOpen(c.id);
                onFullscreen();
              }}
            >
              {c.thumb ? (
                <img src={c.thumb} alt="" style={{ width: px(FACE - 12), height: px(FACE - 12) }} />
              ) : (
                <span className="ms-far-initial" style={{ width: px(FACE - 12), height: px(FACE - 12), fontSize: px(32) }}>
                  {c.name.slice(0, 1).toUpperCase()}
                </span>
              )}
              <span className="ms-far-name">{c.name}</span>
            </button>
          ))}
        </div>
      )}

      <p className="ms-far-count" style={{ fontSize: px(16) }}>{t('far.cast', { n: cast.length })}</p>
    </div>
  );
}
