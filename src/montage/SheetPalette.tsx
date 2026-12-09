/**
 * The animated visuals other cartridges saved (Pixel FX's sprite sheets), as a palette of the
 * montage. One group per app folder; a tile shows the sheet's middle frame and plays it while the
 * pointer is on it. A click puts it on the stage at the playhead, a drag puts it where it lands on
 * the objects lane. Opening the palette reads the folders again, so a sheet exported a minute ago
 * is there.
 */
import { useEffect, useRef, useState, type DragEvent } from 'react';
import type { Key } from '../i18n/strings';
import { IconLoop } from '../Icons';
import { MIME_MASCOT_ASSET, type DragAssetPayload } from '../TimelineAssetDrawer';
import { sheetFrameAt, sheetFrameRect, sheetLabel, type SheetEntry, type SheetListing } from './sheetLibrary';
import type { SheetStore } from './sheetStage';

export type SheetSourcesState =
  | { kind: 'loading' }
  | { kind: 'error'; code: string }
  | { kind: 'ready'; listing: SheetListing };

const TILE_PX = 40;

function SheetTile({
  sheet,
  store,
  version,
  selected,
  onAdd,
  onDragPayloadStart,
}: {
  sheet: SheetEntry;
  store: SheetStore;
  /** Bumped when a sheet arrives, so the tile draws once its image is there. */
  version: number;
  selected: boolean;
  onAdd: (prop: string) => void;
  onDragPayloadStart: (payload: DragAssetPayload | null) => void;
}): JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hover, setHover] = useState(false);
  const label = sheetLabel(sheet);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const img = store.peek(sheet.id);
    if (!canvas || !ctx || !img) return;
    const k = Math.min(canvas.width / sheet.w, canvas.height / sheet.h);
    const dw = sheet.w * k;
    const dh = sheet.h * k;
    const draw = (frame: number) => {
      const [sx, sy, sw, sh] = sheetFrameRect(sheet, frame);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, sx, sy, sw, sh, (canvas.width - dw) / 2, (canvas.height - dh) / 2, dw, dh);
    };
    if (!hover) {
      draw(Math.floor(sheet.frames / 2));
      return;
    }
    let raf = 0;
    const start = performance.now();
    const tick = (now: number) => {
      draw(sheetFrameAt(sheet, (now - start) / 1000));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [hover, sheet, store, version]);

  const payload: DragAssetPayload = { kind: 'stageProp', prop: sheet.id };
  const startDrag = (e: DragEvent<HTMLButtonElement>) => {
    const raw = JSON.stringify(payload);
    e.dataTransfer.setData(MIME_MASCOT_ASSET, raw);
    e.dataTransfer.setData('text/plain', raw);
    e.dataTransfer.effectAllowed = 'copyMove';
    onDragPayloadStart(payload);
  };

  return (
    <button
      type="button"
      className={`ms-mini-tile ms-sheet-tile${selected ? ' chosen' : ''}`}
      title={label}
      aria-label={label}
      aria-pressed={selected}
      draggable
      onDragStart={startDrag}
      onDragEnd={() => onDragPayloadStart(null)}
      onPointerEnter={() => setHover(true)}
      onPointerLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={() => setHover(false)}
      onClick={() => onAdd(sheet.id)}
    >
      <canvas ref={canvasRef} width={TILE_PX} height={TILE_PX} aria-hidden="true" />
    </button>
  );
}

export function SheetPalette({
  t,
  state,
  store,
  version,
  selectedProp,
  onAdd,
  onRefresh,
  onDragPayloadStart,
}: {
  t: (key: Key, vars?: Record<string, string | number>) => string;
  state: SheetSourcesState;
  store: SheetStore;
  version: number;
  selectedProp: string | null;
  onAdd: (prop: string) => void;
  /** Reads the folders again. */
  onRefresh: () => void;
  onDragPayloadStart: (payload: DragAssetPayload | null) => void;
}): JSX.Element {
  const refresh = useRef(onRefresh);
  refresh.current = onRefresh;
  useEffect(() => {
    refresh.current();
  }, []);

  // The miniatures read their sheets one after the other: a folder of big sheets at once
  // would queue many megabytes on the host's bridge
  // Each new listing (a refresh) runs it again: a sheet that failed before is asked once more
  const listing = state.kind === 'ready' ? state.listing : null;
  useEffect(() => {
    let alive = true;
    const ids = listing ? listing.sources.flatMap((s) => s.sheets.map((sh) => sh.id)) : [];
    void (async () => {
      for (const id of ids) {
        if (!alive) return;
        await store.load(id);
      }
    })();
    return () => {
      alive = false;
    };
  }, [listing, store]);

  if (state.kind === 'loading') return <p className="ms-sheet-note">{t('tl.sheets.loading')}</p>;
  if (state.kind === 'error') return <p className="ms-sheet-note err">{t('tl.sheets.failed', { code: state.code })}</p>;
  return (
    <div className="ms-sheet-palette">
      <div className="ms-sheet-head">
        <button type="button" className="icon-btn" title={t('tl.sheets.refresh')} aria-label={t('tl.sheets.refresh')} onClick={onRefresh}>
          <IconLoop />
        </button>
      </div>
      {state.listing.sources.map((source) => (
        <section key={source.name} className="ms-sheet-source" aria-label={source.name}>
          <h3 className="ms-drawer-sublabel">{source.name}</h3>
          {source.sheets.length === 0 ? (
            <p className="ms-sheet-note">{t('tl.sheets.empty', { app: source.name })}</p>
          ) : (
            <div className="ms-mini-grid">
              {source.sheets.map((sheet) => (
                <SheetTile
                  key={sheet.id}
                  sheet={sheet}
                  store={store}
                  version={version}
                  selected={selectedProp === sheet.id}
                  onAdd={onAdd}
                  onDragPayloadStart={onDragPayloadStart}
                />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
