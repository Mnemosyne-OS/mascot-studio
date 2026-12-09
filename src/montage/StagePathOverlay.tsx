/**
 * The selected clip's travel, drawn over the stage while the montage is stopped: a dashed path
 * from where the character starts (A) to where it ends (B), shaped like its move style (hops arc,
 * a waddle zigzags, a dash trails speed lines), the entrance drawn at A and the exit at B. A and B
 * are handles: dragging A moves the clip's start, dragging B its end. A clip that does not travel
 * shows B as a faint ghost next to A; dragging it gives the clip a path.
 *
 * The points follow computeStageLayout in TimelineStudio (same stage mapping as the engine), and
 * the SVG scales like the canvas under it (object-fit: contain = preserveAspectRatio meet).
 */
import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import type { ScenarioBeat } from '@mascot-engine';
import { MotionGlyph } from './MotionGlyph';

const X_RANGE: [number, number] = [-0.75, 0.75];
const Y_RANGE: [number, number] = [-0.38, 0.46];
/** Below this, start and end are the same place: the clip does not travel. */
const STILL = 0.01;

function clamp(v: number, [lo, hi]: [number, number]): number {
  return Math.min(hi, Math.max(lo, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

/** Where a stage offset lands on a W×H preview (the engine's mapping, see computeStageLayout). */
function stagePoint(x: number, y: number, W: number, H: number, hasCaptions: boolean): { cx: number; cy: number } {
  const portrait = H > W * 1.15;
  return {
    cx: W * (0.5 + x),
    cy: portrait ? H * (hasCaptions ? 0.62 : 0.56) + y * H * 0.65 : H * (hasCaptions ? 0.58 : 0.52) + y * H,
  };
}

interface Pt {
  x: number;
  y: number;
}

/** The SVG path of a move style from a to b, in preview pixels. */
function travelPath(style: string, a: Pt, b: Pt, W: number, H: number): string {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy);
  if (len < 1) return '';
  if (style === 'hop') {
    const n = Math.max(2, Math.round(len / (W * 0.09)));
    const lift = Math.min((len / n) * 0.7, H * 0.12);
    let d = `M${a.x} ${a.y}`;
    for (let i = 1; i <= n; i += 1) {
      const px = a.x + (dx * i) / n;
      const py = a.y + (dy * i) / n;
      const mx = a.x + (dx * (i - 0.5)) / n;
      const my = a.y + (dy * (i - 0.5)) / n - lift * 2;
      d += ` Q${mx} ${my} ${px} ${py}`;
    }
    return d;
  }
  if (style === 'waddle') {
    const n = Math.max(4, Math.round(len / (W * 0.03)));
    const amp = H * 0.018;
    const nx = -dy / len;
    const ny = dx / len;
    let d = `M${a.x} ${a.y}`;
    for (let i = 1; i < n; i += 1) {
      const side = i % 2 === 0 ? -1 : 1;
      d += ` L${a.x + (dx * i) / n + nx * amp * side} ${a.y + (dy * i) / n + ny * amp * side}`;
    }
    return `${d} L${b.x} ${b.y}`;
  }
  return `M${a.x} ${a.y} L${b.x} ${b.y}`;
}

/** Three short lines behind a, for a dash. */
function speedLines(a: Pt, b: Pt, W: number): string {
  const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const s = W * 0.04;
  return [-1, 0, 1]
    .map((k) => {
      const ox = a.x - ux * s * 0.6 - uy * k * s * 0.35;
      const oy = a.y - uy * s * 0.6 + ux * k * s * 0.35;
      return `M${ox} ${oy} L${ox - ux * s} ${oy - uy * s}`;
    })
    .join(' ');
}

function arrowHead(a: Pt, b: Pt, size: number): string {
  const ang = Math.atan2(b.y - a.y, b.x - a.x);
  const p = (da: number) => `${b.x - Math.cos(ang + da) * size} ${b.y - Math.sin(ang + da) * size}`;
  return `M${p(0.5)} L${b.x} ${b.y} L${p(-0.5)}`;
}

export interface StagePathOverlayProps {
  beat: ScenarioBeat;
  width: number;
  height: number;
  hasCaptions: boolean;
  labels: { start: string; end: string };
  /** Called once when a handle is grabbed, so the whole drag is one undo step. */
  onDragStart: () => void;
  onPatch: (patch: Partial<ScenarioBeat>) => void;
}

export function StagePathOverlay({ beat, width: W, height: H, hasCaptions, labels, onDragStart, onPatch }: StagePathOverlayProps): JSX.Element {
  const svgRef = useRef<SVGSVGElement>(null);
  const drag = useRef<{ which: 'a' | 'b'; sx: number; sy: number; x0: number; y0: number; still: boolean } | null>(null);

  const toX = beat.toX ?? beat.offsetX;
  const toY = beat.toY ?? beat.offsetY;
  const still = Math.abs(toX - beat.offsetX) < STILL && Math.abs(toY - beat.offsetY) < STILL;
  // A clip that stays put shows where an end would go, on the stage's middle side
  const ghostX = clamp(beat.offsetX + (beat.offsetX >= 0 ? -0.15 : 0.15), X_RANGE);
  const endX = still ? ghostX : toX;
  const endY = still ? beat.offsetY : toY;

  const A = stagePoint(beat.offsetX, beat.offsetY, W, H, hasCaptions);
  const B = stagePoint(endX, endY, W, H, hasCaptions);
  const a = { x: A.cx, y: A.cy };
  const b = { x: B.cx, y: B.cy };
  const style = beat.moveStyle ?? 'smooth';
  const r = Math.max(7, W * 0.016);
  const glyph = Math.max(34, W * 0.06);
  const portrait = H > W * 1.15;

  const onDown = (which: 'a' | 'b') => (e: ReactPointerEvent<SVGElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    onDragStart();
    drag.current = {
      which,
      sx: e.clientX,
      sy: e.clientY,
      x0: which === 'a' ? beat.offsetX : endX,
      y0: which === 'a' ? beat.offsetY : endY,
      still,
    };
  };

  const onMove = (e: ReactPointerEvent<SVGElement>) => {
    const d = drag.current;
    const svg = svgRef.current;
    if (!d || !svg) return;
    const rect = svg.getBoundingClientRect();
    // The drawing is scaled to fit (meet): one preview pixel is `scale` screen pixels
    const scale = Math.min(rect.width / W, rect.height / H) || 1;
    const nx = round2(clamp(d.x0 + (e.clientX - d.sx) / (scale * W), X_RANGE));
    const ny = round2(clamp(d.y0 + (e.clientY - d.sy) / (scale * H * (portrait ? 0.65 : 1)), Y_RANGE));
    if (d.which === 'b') onPatch({ toX: nx, toY: ny });
    // A clip that stays put moves whole: its end follows its start
    else onPatch(d.still ? { offsetX: nx, offsetY: ny, toX: nx, toY: ny } : { offsetX: nx, offsetY: ny });
  };

  const onUp = (e: ReactPointerEvent<SVGElement>) => {
    drag.current = null;
    if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };

  const path = still ? `M${a.x} ${a.y} L${b.x} ${b.y}` : travelPath(style, a, b, W, H);

  return (
    <svg ref={svgRef} className="ms-stage-path" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="xMidYMid meet">
      <path className={`ms-stage-path-line${still ? ' ghost' : ''}`} d={path} />
      {!still && style === 'dash' && <path className="ms-stage-path-line speed" d={speedLines(a, b, W)} />}
      {!still && <path className="ms-stage-path-line head" d={arrowHead(a, b, r * 1.6)} />}

      <g className="ms-stage-path-tag" transform={`translate(${a.x - glyph / 2} ${a.y + r + 4})`}>
        <rect width={glyph} height={(glyph * 20) / 28} rx={6} />
        <MotionGlyph kind="entrance" id={beat.entrance} size={glyph} />
      </g>
      {!still && (
        <g className="ms-stage-path-tag" transform={`translate(${b.x - glyph / 2} ${b.y + r + 4})`}>
          <rect width={glyph} height={(glyph * 20) / 28} rx={6} />
          <MotionGlyph kind="exit" id={beat.exit ?? 'none'} size={glyph} />
        </g>
      )}

      <circle
        className={`ms-stage-path-handle end${still ? ' ghost' : ''}`}
        data-handle="end"
        cx={b.x}
        cy={b.y}
        r={r}
        aria-label={labels.end}
        onPointerDown={onDown('b')}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <title>{labels.end}</title>
      </circle>
      <circle
        className="ms-stage-path-handle start"
        data-handle="start"
        cx={a.x}
        cy={a.y}
        r={r}
        aria-label={labels.start}
        onPointerDown={onDown('a')}
        onPointerMove={onMove}
        onPointerUp={onUp}
        onPointerCancel={onUp}
      >
        <title>{labels.start}</title>
      </circle>
    </svg>
  );
}
