/**
 * A small palette that floats over the montage's stage: opened from its icon on a rail
 * (PaletteRail), moved by its header, closed back to that icon, and kept where it was left
 * (localStorage `mascot-studio.palette.<id>`). It is placed inside its workspace (position
 * absolute), so it never covers the timeline a drop goes to. The place is kept as a distance from
 * the nearest side, so a palette on the right stays on the right when the window changes width.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { IconMinimize } from '../Icons';

export interface PalettePlace {
  side: 'left' | 'right';
  /** Distance from that side, px. */
  dx: number;
  /** Distance from the workspace's top, px. */
  y: number;
}

const MARGIN = 10;
const STORE_PREFIX = 'mascot-studio.palette.';
/** The palette last touched comes in front of the others. */
let frontZ = 20;

function readPlace(id: string): PalettePlace | null {
  try {
    const raw = window.localStorage.getItem(STORE_PREFIX + id);
    if (!raw) return null;
    const p = JSON.parse(raw) as Partial<PalettePlace>;
    if ((p.side !== 'left' && p.side !== 'right') || typeof p.dx !== 'number' || typeof p.y !== 'number') return null;
    return { side: p.side, dx: p.dx, y: p.y };
  } catch (err) {
    console.warn('[mascot-studio] palette place not read:', id, err);
    return null;
  }
}

function writePlace(id: string, place: PalettePlace): void {
  try {
    window.localStorage.setItem(STORE_PREFIX + id, JSON.stringify(place));
  } catch (err) {
    // Only a comfort: the palette goes back to its default place next time
    console.warn('[mascot-studio] palette place not saved:', id, err);
  }
}

/** Keeps a palette of size w×h inside a workspace of size W×H: one too low goes up, it does not scroll. */
export function clampPlace(place: PalettePlace, w: number, h: number, W: number, H: number): PalettePlace {
  const maxDx = Math.max(MARGIN, W - w - MARGIN);
  const maxY = Math.max(MARGIN, H - h - MARGIN);
  return { ...place, dx: Math.min(maxDx, Math.max(MARGIN, place.dx)), y: Math.min(maxY, Math.max(MARGIN, place.y)) };
}

export interface FloatingPaletteProps {
  id: string;
  title: string;
  icon: ReactNode;
  /** Where it sits the first time: next to its rail, at the height of its icon. */
  side: 'left' | 'right';
  dx: number;
  top: number;
  width: number;
  /** The workspace it floats in (its offsetParent). */
  boundsRef: React.RefObject<HTMLElement>;
  labels: { close: string; move: string };
  onClose: () => void;
  /** Told where the palette is, so the stage can leave room for one docked to a side. */
  onPlace?: (id: string, place: PalettePlace, width: number) => void;
  children: ReactNode;
}

/** Mount it only while open: closing hands the palette back to its rail icon. */
export function FloatingPalette({ id, title, icon, side, dx, top, width, boundsRef, labels, onClose, onPlace, children }: FloatingPaletteProps): JSX.Element {
  const [place, setPlace] = useState<PalettePlace>(() => readPlace(id) ?? { side, dx, y: top });
  const [z, setZ] = useState(() => ++frontZ);
  const boxRef = useRef<HTMLElement>(null);
  const drag = useRef<{ startX: number; startY: number; left: number; top: number; moved: boolean } | null>(null);

  useEffect(() => onPlace?.(id, place, width), [id, place, width, onPlace]);

  const toFront = useCallback(() => {
    if (z !== frontZ) setZ(++frontZ);
  }, [z]);

  // A workspace that shrinks never leaves a palette outside it
  useLayoutEffect(() => {
    const bounds = boundsRef.current;
    if (!bounds || typeof ResizeObserver === 'undefined') return undefined;
    const fit = () => {
      const box = boxRef.current;
      if (!box) return;
      setPlace((p) => {
        const next = clampPlace(p, box.offsetWidth, box.offsetHeight, bounds.clientWidth, bounds.clientHeight);
        return next.dx === p.dx && next.y === p.y ? p : next;
      });
    };
    // Opened at the height of its icon, a tall palette rises until it fits
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(bounds);
    if (boxRef.current) ro.observe(boxRef.current);
    return () => ro.disconnect();
  }, [boundsRef]);

  const onHeadDown = (e: ReactPointerEvent<HTMLElement>) => {
    // The header's own button clicks
    if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return;
    const box = boxRef.current;
    const bounds = boundsRef.current;
    if (!box || !bounds) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { startX: e.clientX, startY: e.clientY, left: box.offsetLeft, top: box.offsetTop, moved: false };
  };

  const onHeadMove = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    const box = boxRef.current;
    const bounds = boundsRef.current;
    if (!d || !box || !bounds) return;
    const left = d.left + e.clientX - d.startX;
    const y = d.top + e.clientY - d.startY;
    if (Math.abs(e.clientX - d.startX) + Math.abs(e.clientY - d.startY) > 3) d.moved = true;
    const W = bounds.clientWidth;
    // The nearer side holds the place
    const onRight = left + box.offsetWidth / 2 > W / 2;
    const next: PalettePlace = { side: onRight ? 'right' : 'left', dx: onRight ? W - left - box.offsetWidth : left, y };
    setPlace(clampPlace(next, box.offsetWidth, box.offsetHeight, W, bounds.clientHeight));
  };

  const onHeadUp = (e: ReactPointerEvent<HTMLElement>) => {
    const d = drag.current;
    drag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    if (d?.moved) writePlace(id, place);
  };

  const style: React.CSSProperties = {
    [place.side]: place.dx,
    top: place.y,
    width,
    zIndex: z,
  };

  return (
    <section ref={boxRef} className="ms-pal" style={style} aria-label={title} onPointerDownCapture={toFront}>
      <header className="ms-pal-head" title={labels.move} onPointerDown={onHeadDown} onPointerMove={onHeadMove} onPointerUp={onHeadUp} onPointerCancel={onHeadUp}>
        <span className="ms-pal-icon" aria-hidden="true">
          {icon}
        </span>
        <h2>{title}</h2>
        <button type="button" className="icon-btn" title={labels.close} aria-label={labels.close} onClick={onClose}>
          <IconMinimize />
        </button>
      </header>
      <div className="ms-pal-body">{children}</div>
    </section>
  );
}
