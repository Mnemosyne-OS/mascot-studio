/**
 * The "add an FX sound" button of the montage toolbar: it opens the list of effects, and the one
 * picked is laid at the playhead. Escape or a click outside closes without adding anything.
 */
import { useEffect, useRef, useState } from 'react';
import type { Key } from '../i18n/strings';
import { IconSparkle } from '../Icons';

export interface FxChoice {
  id: string;
  accent: string;
}

/** The effect's name in the interface language; an effect without a translation keeps its id. */
const fxNameKey = (id: string): Key => `fxName.${id}` as Key;

export function FxPicker({
  effects,
  t,
  onPick,
}: {
  effects: FxChoice[];
  t: (key: Key, vars?: Record<string, string | number>) => string;
  onPick: (fxId: string) => void;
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
    <div className="ms-fxpick" ref={rootRef}>
      <button
        type="button"
        className="icon-btn"
        title={t('tl.addFx')}
        aria-label={t('tl.addFx')}
        aria-expanded={open}
        aria-haspopup="menu"
        onClick={() => setOpen((o) => !o)}
      >
        <IconSparkle />
      </button>
      {open && (
        <div className="ms-fxpick-pop" role="menu" aria-label={t('tl.addFx')}>
          {effects.map((fx) => {
            const key = fxNameKey(fx.id);
            const name = t(key);
            return (
              <button
                key={fx.id}
                type="button"
                role="menuitem"
                className="ms-fxpick-item"
                onClick={() => {
                  setOpen(false);
                  onPick(fx.id);
                }}
              >
                <span className="ms-fxpick-dot" style={{ background: fx.accent }} aria-hidden />
                <span>{name === key ? fx.id : name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
