/**
 * Opens when the export button is pressed: the container (MP4 or WebM), the picture size, the
 * frame rate and a weight ceiling, with what the file will measure and weigh. Escape or a click
 * outside cancels; Enter on the Export button starts the recording.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Key } from '../i18n/strings';
import {
  estimateMB,
  exportSize,
  FPS_CHOICES,
  SHORT_SIDES,
  videoBitrate,
  WEIGHT_PRESETS,
  type ExportContainer,
  type ExportSettings,
} from './exportOptions';

export function ExportDialog({
  initial,
  aspectW,
  aspectH,
  durationSec,
  hasAudio,
  transparent,
  supported,
  t,
  onExport,
  onCancel,
}: {
  initial: ExportSettings;
  aspectW: number;
  aspectH: number;
  durationSec: number;
  hasAudio: boolean;
  /** The montage has no backdrop: WebM keeps the transparency, MP4 cannot. */
  transparent: boolean;
  supported: Record<ExportContainer, boolean>;
  t: (key: Key, vars?: Record<string, string | number>) => string;
  onExport: (s: ExportSettings) => void;
  onCancel: () => void;
}): JSX.Element {
  const titleId = useId();
  const goRef = useRef<HTMLButtonElement>(null);
  const cancel = useRef(onCancel);
  cancel.current = onCancel;
  const [s, setS] = useState<ExportSettings>(() => {
    // A container this window cannot record is swapped for the other one
    if (supported[initial.container]) return initial;
    const other: ExportContainer = initial.container === 'mp4' ? 'webm' : 'mp4';
    return supported[other] ? { ...initial, container: other } : initial;
  });
  const [customMB, setCustomMB] = useState(() =>
    initial.maxMB !== null && !WEIGHT_PRESETS.includes(initial.maxMB) ? String(initial.maxMB) : ''
  );

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    goRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        cancel.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (before?.isConnected) before.focus();
    };
  }, []);

  const size = exportSize(aspectW, aspectH, s.short);
  const rate = videoBitrate(s, durationSec, hasAudio);
  const mb = estimateMB(rate.bps, durationSec, hasAudio);
  const canExport = supported[s.container];
  const set = (patch: Partial<ExportSettings>) => setS((prev) => ({ ...prev, ...patch }));
  const tile = (chosen: boolean) => `chip-tile${chosen ? ' chosen' : ''}`;

  return createPortal(
    <div className="confirm-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onCancel()}>
      <div className="confirm ms-export" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{t('exp.title')}</h2>

        <div className="ms-export-row" role="group" aria-label={t('exp.format')}>
          <span className="ms-export-label">{t('exp.format')}</span>
          {(['mp4', 'webm'] as const).map((c) => (
            <button
              key={c}
              type="button"
              className={tile(s.container === c)}
              aria-pressed={s.container === c}
              disabled={!supported[c]}
              title={supported[c] ? undefined : t(c === 'mp4' ? 'exp.mp4Unsupported' : 'exp.webmUnsupported')}
              onClick={() => set({ container: c })}
            >
              {t(c === 'mp4' ? 'exp.mp4' : 'exp.webm')}
            </button>
          ))}
        </div>

        <div className="ms-export-row" role="group" aria-label={t('exp.size')}>
          <span className="ms-export-label">{t('exp.size')}</span>
          {SHORT_SIDES.map((side) => (
            <button key={side} type="button" className={tile(s.short === side)} aria-pressed={s.short === side} onClick={() => set({ short: side })}>
              {side}p
            </button>
          ))}
        </div>

        <div className="ms-export-row" role="group" aria-label={t('exp.fps')}>
          <span className="ms-export-label">{t('exp.fps')}</span>
          {FPS_CHOICES.map((fps) => (
            <button key={fps} type="button" className={tile(s.fps === fps)} aria-pressed={s.fps === fps} onClick={() => set({ fps })}>
              {fps}
            </button>
          ))}
        </div>

        <div className="ms-export-row" role="group" aria-label={t('exp.weight')}>
          <span className="ms-export-label">{t('exp.weight')}</span>
          <button
            type="button"
            className={tile(s.maxMB === null)}
            aria-pressed={s.maxMB === null}
            onClick={() => {
              setCustomMB('');
              set({ maxMB: null });
            }}
          >
            {t('exp.auto')}
          </button>
          {WEIGHT_PRESETS.map((n) => (
            <button
              key={n}
              type="button"
              className={tile(s.maxMB === n && customMB === '')}
              aria-pressed={s.maxMB === n && customMB === ''}
              onClick={() => {
                setCustomMB('');
                set({ maxMB: n });
              }}
            >
              {t('exp.mb', { n })}
            </button>
          ))}
          <input
            className="ms-export-mb"
            type="number"
            min={1}
            step={1}
            inputMode="numeric"
            placeholder={t('exp.mb', { n: '…' })}
            aria-label={t('exp.customMb')}
            value={customMB}
            onChange={(e) => {
              setCustomMB(e.target.value);
              const v = Number(e.target.value);
              set({ maxMB: e.target.value.trim() && Number.isFinite(v) && v > 0 ? v : null });
            }}
          />
        </div>

        <p className="ms-export-facts">
          {t('exp.estimate', {
            w: size.width,
            h: size.height,
            size: t('exp.mb', { n: mb < 10 ? mb.toFixed(1) : Math.round(mb) }),
            s: durationSec.toFixed(1),
          })}
        </p>
        {!rate.fits && <p className="ms-export-warn">{t('exp.tooSmall', { s: durationSec.toFixed(1) })}</p>}
        {transparent && s.container === 'mp4' && <p className="ms-export-facts">{t('exp.blackBg')}</p>}

        <div className="confirm-row">
          <button type="button" onClick={onCancel}>
            {t('montage.cancel')}
          </button>
          <button ref={goRef} type="button" className="primary" disabled={!canExport} onClick={() => onExport(s)}>
            {t('exp.go')}
          </button>
        </div>
      </div>
    </div>,
    document.body
  );
}
