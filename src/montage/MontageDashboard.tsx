/**
 * The montage dashboard: what the Montage tab opens on. One card per montage (a still frame of
 * it, its format and length), opened with a click; the "+" card asks for the format, then opens
 * the new empty montage in the editor. A deletion is asked first and clears the voices only that
 * montage used (useLegacyTimeline.deleteMontage).
 */
import { useEffect, useRef, useState } from 'react';
import { drawScenarioFrame, getVideoFormatMeta, VIDEO_FORMATS, type VideoFormatId } from '@mascot-engine';
import { ConfirmDialog } from '../components/ConfirmDialog';
import type { Key } from '../i18n/strings';
import { FormatGlyph, IconClose, IconPlus, IconTrash } from '../Icons';
import { castIdOf } from './castActors';
import type { MontageSummary } from './useLegacyTimeline';

type T = (key: Key, vars?: Record<string, string | number>) => string;

const FORMAT_LABEL: Record<string, Key> = { '16:9': 'fmt.landscape', '9:16': 'fmt.vertical', '1:1': 'fmt.square' };

/** A still frame of the montage, drawn once (no animation loop per card). */
function MontageStill({ montage }: { montage: MontageSummary }): JSX.Element {
  const ref = useRef<HTMLCanvasElement>(null);
  const meta = getVideoFormatMeta(montage.format);
  const w = Math.round(meta.previewW / 3);
  const h = Math.round(meta.previewH / 3);
  useEffect(() => {
    const ctx = ref.current?.getContext('2d');
    if (!ctx) return;
    try {
      ctx.clearRect(0, 0, w, h);
      // The person's fur creatures need their 3D stage: the still shows the decor and the vector cast
      const at = Math.min(1.2, montage.duration * 0.3);
      drawScenarioFrame(ctx, montage.timeline, at, { width: w, height: h, loop: false, drawActor: (_c: unknown, spec: { mascot?: string }) => Boolean(castIdOf(spec?.mascot)) });
    } catch (err) {
      console.warn('[mascot-studio] montage still not drawn:', montage.id, err);
    }
  }, [montage, w, h]);
  return <canvas ref={ref} width={w} height={h} className="ms-dash-still" aria-hidden="true" />;
}

export interface MontageDashboardProps {
  montages: MontageSummary[];
  currentMontageId: string;
  onOpen: (id: string) => void;
  onNew: (format: VideoFormatId) => void;
  /** Resolves with the count of voices deleted with the montage. */
  onDelete: (id: string) => Promise<number>;
  t: T;
}

export function MontageDashboard({ montages, currentMontageId, onOpen, onNew, onDelete, t }: MontageDashboardProps): JSX.Element {
  const [picking, setPicking] = useState(false);
  const [deleting, setDeleting] = useState<MontageSummary | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  return (
    <div className="ms-dash">
      <header className="ms-dash-head">
        <h1>{t('tl.montages')}</h1>
        <span className="ms-muted ms-mono">{montages.length}</span>
      </header>
      {status && (
        <p className="ms-status surface ok" role="status">
          {status}
        </p>
      )}
      <div className="ms-dash-grid">
        <div className={`ms-dash-card ms-dash-new${picking ? ' picking' : ''}`}>
          {picking ? (
            <div className="ms-dash-formats" role="group" aria-label={t('dash.pickFormat')}>
              <div className="ms-dash-formats-head">
                <strong>{t('dash.pickFormat')}</strong>
                <button type="button" className="icon-btn" title={t('montage.cancel')} aria-label={t('montage.cancel')} onClick={() => setPicking(false)}>
                  <IconClose />
                </button>
              </div>
              <div className="ms-dash-format-row">
                {VIDEO_FORMATS.map((f) => (
                  <button
                    key={f.id}
                    type="button"
                    className="ms-dash-format"
                    aria-label={`${t(FORMAT_LABEL[f.id] ?? 'fmt.landscape')} ${f.id}`}
                    onClick={() => {
                      setPicking(false);
                      onNew(f.id);
                    }}
                  >
                    <FormatGlyph format={f.id} size={44} />
                    <span>{f.id}</span>
                    <small className="ms-muted">{t(FORMAT_LABEL[f.id] ?? 'fmt.landscape')}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <button type="button" className="ms-dash-new-btn" onClick={() => setPicking(true)}>
              <span className="ms-dash-plus" aria-hidden="true">
                <IconPlus />
              </span>
              <span>{t('tl.newMontage')}</span>
            </button>
          )}
        </div>

        {montages.map((m) => (
          <div key={m.id} className={`ms-dash-card${m.id === currentMontageId ? ' chosen' : ''}`}>
            <button type="button" className="ms-dash-open" aria-label={t('dash.open', { name: m.title })} onClick={() => onOpen(m.id)}>
              <span className={`ms-dash-frame fmt-${m.format.replace(':', '-')}`}>
                <MontageStill montage={m} />
              </span>
              <span className="ms-dash-title">{m.title}</span>
              <span className="ms-dash-meta ms-muted">
                <FormatGlyph format={m.format} size={14} />
                {t('dash.meta', { format: m.format, dur: m.duration.toFixed(1), tracks: m.tracks })}
              </span>
            </button>
            <button type="button" className="icon-btn ms-dash-trash" title={t('tl.deleteMontage', { name: m.title })} aria-label={t('tl.deleteMontage', { name: m.title })} onClick={() => setDeleting(m)}>
              <IconTrash />
            </button>
          </div>
        ))}
      </div>

      {deleting && (
        <ConfirmDialog
          title={t('tl.deleteMontageQ', { name: deleting.title })}
          confirmLabel={t('char.delete')}
          cancelLabel={t('montage.cancel')}
          onCancel={() => setDeleting(null)}
          onConfirm={async () => {
            const target = deleting;
            const voices = await onDelete(target.id);
            setDeleting(null);
            setStatus(t('tl.montageDeleted', { name: target.title, voices }));
          }}
        />
      )}
    </div>
  );
}
