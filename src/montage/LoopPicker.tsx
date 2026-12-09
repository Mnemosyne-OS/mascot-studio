/**
 * The loops MusicLoop saved, as a list to pick the montage's music from. Opening it reads the
 * folder; a click loads that loop as the music track and closes. Nothing is played: the person
 * listens with the music panel's own test button. Escape or a click outside closes.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Key } from '../i18n/strings';
import { IconClose } from '../Icons';
import { fetchLoopBytes, listMusicLoopLoops, loopLabel, type Invoke, type LoopEntry } from './loopLibrary';

type Listing =
  | { kind: 'loading' }
  | { kind: 'error'; code: string }
  | { kind: 'none' }
  | { kind: 'loops'; loops: LoopEntry[] };

const codeOf = (err: unknown): string => (err instanceof Error ? err.message : String(err));

export function LoopPicker({
  invoke,
  t,
  onPick,
  onClose,
}: {
  invoke: Invoke;
  t: (key: Key, vars?: Record<string, string | number>) => string;
  /** Loads the bytes as the montage's music; a rejection is shown on the row. */
  onPick: (name: string, bytes: ArrayBuffer) => Promise<void>;
  onClose: () => void;
}): JSX.Element {
  const titleId = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  const [listing, setListing] = useState<Listing>({ kind: 'loading' });
  const [busy, setBusy] = useState<string | null>(null);
  const [failed, setFailed] = useState<{ path: string; code: string } | null>(null);

  useEffect(() => {
    let alive = true;
    listMusicLoopLoops(invoke)
      .then((res) => {
        if (alive) setListing(res.kind === 'loops' ? { kind: 'loops', loops: res.loops } : { kind: 'none' });
      })
      .catch((err) => {
        console.error('[mascot-studio] MusicLoop loops not listed', err);
        if (alive) setListing({ kind: 'error', code: codeOf(err) });
      });
    return () => {
      alive = false;
    };
  }, [invoke]);

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close.current();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      if (before?.isConnected) before.focus();
    };
  }, []);

  const pick = async (loop: LoopEntry) => {
    if (busy) return;
    setBusy(loop.path);
    setFailed(null);
    try {
      const bytes = await fetchLoopBytes(invoke, loop.path);
      await onPick(loopLabel(loop.name), bytes);
      close.current();
    } catch (err) {
      console.error('[mascot-studio] loop not loaded', err);
      setFailed({ path: loop.path, code: codeOf(err) });
    } finally {
      setBusy(null);
    }
  };

  const groups: Array<{ group: string; loops: LoopEntry[] }> = [];
  if (listing.kind === 'loops') {
    for (const loop of listing.loops) {
      const last = groups[groups.length - 1];
      if (last && last.group === loop.group) last.loops.push(loop);
      else groups.push({ group: loop.group, loops: [loop] });
    }
  }

  return createPortal(
    <div className="confirm-backdrop" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="confirm ms-loops" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <div className="ms-loops-head">
          <h2 id={titleId}>{t('loops.title')}</h2>
          <button ref={closeRef} type="button" className="ms-loops-close" title={t('loops.close')} aria-label={t('loops.close')} onClick={onClose}>
            <IconClose />
          </button>
        </div>
        {listing.kind === 'loading' && <p className="ms-loops-note" role="status">{t('loops.loading')}</p>}
        {listing.kind === 'error' && <p className="ms-loops-note ms-export-warn" role="alert">{t('loops.error', { error: listing.code })}</p>}
        {listing.kind === 'none' && <p className="ms-loops-note">{t('loops.none')}</p>}
        {listing.kind === 'loops' && (
          <div className="ms-loops-list">
            {groups.map((g) => (
              <section key={g.group || '.'} aria-label={g.group || t('loops.title')}>
                {g.group && <h3 className="ms-loops-group">{g.group}</h3>}
                {g.loops.map((loop) => (
                  <button
                    key={loop.path}
                    type="button"
                    className="ms-loops-row"
                    title={loop.name}
                    aria-busy={busy === loop.path}
                    disabled={busy !== null && busy !== loop.path}
                    onClick={() => void pick(loop)}
                  >
                    <span>{loopLabel(loop.name)}</span>
                    {busy === loop.path && <span className="ms-loops-tag">{t('loops.loadingOne')}</span>}
                    {failed?.path === loop.path && <span className="ms-loops-tag ms-export-warn">{t('loops.error', { error: failed.code })}</span>}
                  </button>
                ))}
              </section>
            ))}
          </div>
        )}
      </div>
    </div>,
    document.body
  );
}
