/**
 * The palette of one element of a fur creature (shape, fur, eyes, mask…), opened in the middle
 * of the character sheet when its node is clicked. It carries every setting the fur stage's own
 * configurator had, element by element, so nothing of the old configurator is lost.
 */
import { useEffect, useLayoutEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import type { Key } from '../i18n/strings';
import {
  FUR_ACCS,
  FUR_COLORS,
  FUR_COSTUMES,
  FUR_DEFAULTS,
  FUR_EARS,
  FUR_EYES,
  FUR_FRAMES,
  FUR_IRIS,
  FUR_LENSES,
  FUR_MASKS,
  FUR_MOUTHS,
  FUR_SHAPES,
  effectiveFur,
  shapePatch,
  type FurConfig,
} from '../model/characters';
import { readLights } from '../model/lights';
import { LightsEditor } from './LightsEditor';

type T = (key: Key, vars?: Record<string, string | number>) => string;

/** The elements of a fur creature that open a palette. */
export const FUR_ELEMENTS = ['shape', 'fur', 'eyes', 'mask', 'mouth', 'ears', 'acc', 'costume', 'lights'] as const;
export type FurElement = (typeof FUR_ELEMENTS)[number];

// Both read a full config (effectiveFur), so the defaults are only a last resort
const num = (cfg: FurConfig, key: string): number => Number(cfg[key] ?? FUR_DEFAULTS[key] ?? 0);
const str = (cfg: FurConfig, key: string): string => String(cfg[key] ?? FUR_DEFAULTS[key] ?? '');
const BODY_KEYS = ['w', 'h', 'd', 'sq', 'tp', 'pt'] as const;

// ---------- silhouette: the stage's body deform, seen from the front ----------

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const smoothstep = (x: number, a: number, b: number) => {
  const u = clamp((x - a) / (b - a), 0, 1);
  return u * u * (3 - 2 * u);
};

/** A point of the outline at angle `a`, in body units (same formula as `deform` in fur/stage.html, z = 0). */
export function silhouettePoint(cfg: FurConfig, a: number): [number, number] {
  const cx = Math.cos(a);
  const cy = Math.sin(a);
  const p = 2 + num(cfg, 'sq') * 8;
  const r = Math.pow(Math.abs(cx) ** p + Math.abs(cy) ** p, -1 / p);
  const y = cy * r;
  const k = (1 + num(cfg, 'tp') * -y * 0.3) * (1 - num(cfg, 'pt') * smoothstep(y, -0.2, 1) * 0.85);
  return [cx * r * k * num(cfg, 'w'), y * num(cfg, 'h')];
}

const ED_W = 246;
const ED_H = 190;
const ED_S = 62;
const ED_C: [number, number] = [ED_W / 2, ED_H / 2 + 4];
type Handle = 'w' | 'h' | 'sq';
const HANDLE_ANGLE: Record<Handle, number> = { w: 0, h: Math.PI / 2, sq: Math.PI / 4 };
const HANDLE_MARK: Record<Handle, string> = { w: '↔', h: '↕', sq: '◢' };

/** Reads the dragged handle back into body numbers (the stage's own inverse). */
export function dragShape(cfg: FurConfig, handle: Handle, x: number, y: number): FurConfig {
  const [cx, cy] = ED_C;
  if (handle === 'w') {
    const unit = silhouettePoint({ ...cfg, w: 1 }, 0)[0];
    return { w: clamp((x - cx) / ED_S / unit, 0.55, 1.7), shape: '' };
  }
  if (handle === 'h') return { h: clamp((cy - y) / ED_S, 0.5, 1.6), shape: '' };
  // On a superellipse of exponent p the 45° point sits at 2^(-1/p): read p back from the handle
  const u = clamp(((x - cx) / ED_S / num(cfg, 'w') + (cy - y) / ED_S / num(cfg, 'h')) / 2, 0.71, 0.95);
  return { sq: clamp((-Math.LN2 / Math.log(u) - 2) / 8, 0, 1), shape: '' };
}

function SilhouetteEditor({ cfg, onChange, t }: { cfg: FurConfig; onChange: (patch: FurConfig, live?: boolean) => void; t: T }): JSX.Element {
  const svg = useRef<SVGSVGElement>(null);
  const [drag, setDrag] = useState<Handle | null>(null);
  // The drawing keeps its proportions inside a wider box (centred), so the pointer goes through
  // the SVG's own matrix, never a plain ratio of the box
  const toSvg = (e: ReactPointerEvent) => {
    const el = svg.current!;
    const m = el.getScreenCTM();
    if (!m) return [ED_C[0], ED_C[1]] as const;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    return [p.x, p.y] as const;
  };
  const at = (a: number): [number, number] => {
    const [x, y] = silhouettePoint(cfg, a);
    return [ED_C[0] + x * ED_S, ED_C[1] - y * ED_S];
  };
  const outline = Array.from({ length: 121 }, (_, i) => at((i / 120) * Math.PI * 2))
    .map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`)
    .join(' ');
  return (
    <svg
      ref={svg}
      className="silhouette"
      viewBox={`0 0 ${ED_W} ${ED_H}`}
      role="img"
      aria-label={t('shape.silhouette')}
      onPointerMove={(e) => {
        if (!drag) return;
        const [x, y] = toSvg(e);
        onChange(dragShape(cfg, drag, x, y), true);
      }}
      onPointerUp={() => setDrag(null)}
      onPointerCancel={() => setDrag(null)}
    >
      <line className="axis" x1={ED_C[0]} y1={0} x2={ED_C[0]} y2={ED_H} />
      <line className="axis" x1={0} y1={ED_C[1]} x2={ED_W} y2={ED_C[1]} />
      {/* The creature's own fur colour: data, not a theme colour */}
      <path className="body" d={`${outline} Z`} style={{ fill: str(cfg, 'fur') }} />
      {(Object.keys(HANDLE_ANGLE) as Handle[]).map((h) => {
        const [x, y] = at(HANDLE_ANGLE[h]);
        return (
          <g
            key={h}
            className={`handle${drag === h ? ' active' : ''}`}
            onPointerDown={(e) => {
              e.currentTarget.ownerSVGElement?.setPointerCapture(e.pointerId);
              setDrag(h);
            }}
          >
            <circle cx={x} cy={y} r={14} />
            <text x={x} y={y + 0.5}>
              {HANDLE_MARK[h]}
            </text>
          </g>
        );
      })}
    </svg>
  );
}

// ---------- the palette ----------

// One line per setting: label, control, value. The whole palette fits without a scroll.
function Slider({ label, cfg, k, min, max, onChange }: { label: string; cfg: FurConfig; k: string; min: number; max: number; onChange: (patch: FurConfig, live?: boolean) => void }) {
  return (
    <div className="pal-row">
      <span>{label}</span>
      <input type="range" aria-label={label} min={min} max={max} step={0.01} value={num(cfg, k)} onChange={(e) => onChange({ [k]: Number(e.target.value) }, true)} />
      <output>{num(cfg, k).toFixed(2)}</output>
    </div>
  );
}

function Swatches({ label, cfg, k, colors, onChange }: { label: string; cfg: FurConfig; k: string; colors: readonly string[]; onChange: (patch: FurConfig) => void }) {
  const now = str(cfg, k);
  return (
    <div className="pal-row swatch-row">
      <span>{label}</span>
      <div className="swatches">
        {colors.map((col) => (
          <button key={col} type="button" className={`swatch${now === col ? ' chosen' : ''}`} style={{ background: col }} aria-label={col} onClick={() => onChange({ [k]: col })} />
        ))}
        <input type="color" value={now} onChange={(e) => onChange({ [k]: e.target.value })} aria-label={label} />
      </div>
    </div>
  );
}

// ---------- where the palette floats ----------

/** Where the palette sits, counted from the stage's top-right corner (it follows the stage). */
export type PaletteOffset = { right: number; top: number };
type Box = { left: number; top: number; right: number; bottom: number };
const OFFSET_KEY = 'mascot-studio.paletteOffset';
const DEFAULT_OFFSET: PaletteOffset = { right: 8, top: 8 };
const EDGE = 4;

/** The palette's place on screen: on the stage's right side, kept whole inside the window. */
export function placePalette(stage: Box, size: { w: number; h: number }, offset: PaletteOffset, view: { w: number; h: number }): { x: number; y: number } {
  const x = stage.right - size.w - offset.right;
  const y = stage.top + offset.top;
  return {
    x: clamp(x, EDGE, Math.max(EDGE, view.w - size.w - EDGE)),
    y: clamp(y, EDGE, Math.max(EDGE, view.h - size.h - EDGE)),
  };
}

function readOffset(): PaletteOffset {
  try {
    const raw = window.localStorage.getItem(OFFSET_KEY);
    if (!raw) return DEFAULT_OFFSET;
    const o = JSON.parse(raw) as Partial<PaletteOffset>;
    return typeof o.right === 'number' && typeof o.top === 'number' ? { right: o.right, top: o.top } : DEFAULT_OFFSET;
  } catch (err) {
    console.warn('[mascot-studio] palette offset unreadable, back to the side', err);
    return DEFAULT_OFFSET;
  }
}

function saveOffset(o: PaletteOffset): void {
  try {
    window.localStorage.setItem(OFFSET_KEY, JSON.stringify(o));
  } catch (err) {
    // Only a comfort: the palette opens on the side next time
    console.warn('[mascot-studio] palette offset not saved', err);
  }
}

/**
 * `onChange(patch, live)`: `live` is true for a gesture still going on (a slider, a dragged
 * handle), which the sheet may group to one change per frame.
 *
 * The palette floats over the window (a portal, fixed), on the stage's right side by default,
 * and moves by its title bar; where it was left is kept for the next opening.
 */
export function ElementPalette({ element, cfg: saved, onChange: save, onClose, t }: { element: FurElement; cfg: FurConfig; onChange: (patch: FurConfig, live?: boolean) => void; onClose: () => void; t: T }): JSX.Element {
  const cfg = effectiveFur(saved);
  // A custom shape writes every body number: the stage falls back to the ball for an unnamed shape
  const onChange = (patch: FurConfig, live?: boolean) => save(patch.shape === '' ? { ...Object.fromEntries(BODY_KEYS.map((k) => [k, cfg[k]!])), ...patch } : patch, live);
  const tiles = (values: readonly string[], prefix: string, k: string, apply?: (v: string) => FurConfig) => (
    <div className="chips">
      {values.map((v) => (
        <button key={v} type="button" className={`chip-tile${str(cfg, k) === v ? ' chosen' : ''}`} onClick={() => onChange(apply ? apply(v) : { [k]: v })}>
          {t(`${prefix}.${v}` as Key)}
        </button>
      ))}
    </div>
  );
  const anchor = useRef<HTMLSpanElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ x: number; y: number } | null>(null);
  const grab = useRef<{ dx: number; dy: number } | null>(null);
  const stageRect = (): Box | null => {
    const stage = anchor.current?.closest('.stage-box') ?? anchor.current?.parentElement;
    return stage ? stage.getBoundingClientRect() : null;
  };
  const size = () => ({ w: box.current?.offsetWidth ?? 0, h: box.current?.offsetHeight ?? 0 });
  const view = () => ({ w: window.innerWidth, h: window.innerHeight });

  // Placed before the first paint (no jump), again when the element changes (another height)
  // and when the window is resized, always from the offset kept against the stage
  useLayoutEffect(() => {
    const place = () => {
      const stage = stageRect();
      if (stage) setPos(placePalette(stage, size(), readOffset(), view()));
    };
    place();
    window.addEventListener('resize', place);
    return () => window.removeEventListener('resize', place);
  }, [element]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const head = {
    onPointerDown: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!pos || (e.target as HTMLElement).closest('button')) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      grab.current = { dx: e.clientX - pos.x, dy: e.clientY - pos.y };
    },
    onPointerMove: (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!grab.current) return;
      const { w, h } = size();
      const v = view();
      setPos({ x: clamp(e.clientX - grab.current.dx, EDGE, Math.max(EDGE, v.w - w - EDGE)), y: clamp(e.clientY - grab.current.dy, EDGE, Math.max(EDGE, v.h - h - EDGE)) });
    },
    onPointerUp: () => {
      if (!grab.current) return;
      grab.current = null;
      const stage = stageRect();
      if (stage && pos) saveOffset({ right: stage.right - (pos.x + size().w), top: pos.y - stage.top });
    },
  };

  const palette = (
    <div ref={box} className="palette" role="dialog" aria-label={t(`node.${element}` as Key)} style={pos ? { left: pos.x, top: pos.y } : { visibility: 'hidden' }}>
      <div className="palette-head" title={t('palette.move')} {...head} onPointerCancel={head.onPointerUp}>
        <span className="grip" aria-hidden="true">
          ⠿
        </span>
        <strong>{t(`node.${element}` as Key)}</strong>
        {element === 'shape' && !str(cfg, 'shape') && <span className="tag">{t('shape.custom')}</span>}
        <button type="button" className="icon-btn" aria-label={t('palette.close')} onClick={onClose}>
          ✕
        </button>
      </div>
      <div className="palette-body">
        {element === 'shape' && (
          <>
            {tiles(FUR_SHAPES, 'shape', 'shape', shapePatch)}
            <SilhouetteEditor cfg={cfg} onChange={onChange} t={t} />
            <Slider label={t('shape.depth')} cfg={cfg} k="d" min={0.6} max={1.5} onChange={(p, live) => onChange({ ...p, shape: '' }, live)} />
            <Slider label={t('shape.flare')} cfg={cfg} k="tp" min={-0.8} max={1} onChange={(p, live) => onChange({ ...p, shape: '' }, live)} />
            <Slider label={t('shape.tip')} cfg={cfg} k="pt" min={0} max={1} onChange={(p, live) => onChange({ ...p, shape: '' }, live)} />
          </>
        )}
        {element === 'fur' && (
          <>
            <Swatches label={t('node.fur')} cfg={cfg} k="fur" colors={FUR_COLORS} onChange={onChange} />
            <Slider label={t('fur.length')} cfg={cfg} k="len" min={0.05} max={0.9} onChange={onChange} />
            <Slider label={t('fur.shag')} cfg={cfg} k="shag" min={0} max={1} onChange={onChange} />
          </>
        )}
        {element === 'eyes' && (
          <>
            {tiles(FUR_EYES, 'eyes', 'eyeStyle')}
            <Slider label={t('eyes.size')} cfg={cfg} k="eye" min={0.6} max={1.6} onChange={onChange} />
            <Slider label={t('eyes.gap')} cfg={cfg} k="gap" min={0.2} max={0.5} onChange={onChange} />
            <Slider label={t('eyes.height')} cfg={cfg} k="eyeY" min={-0.15} max={0.4} onChange={onChange} />
            {str(cfg, 'eyeStyle') === 'visiere' ? (
              <>
                <Swatches label={t('eyes.lens')} cfg={cfg} k="lens" colors={FUR_LENSES} onChange={onChange} />
                <Swatches label={t('eyes.frame')} cfg={cfg} k="frame" colors={FUR_FRAMES} onChange={onChange} />
              </>
            ) : (
              <>
                <Swatches label={t('eyes.iris')} cfg={cfg} k="iris" colors={FUR_IRIS} onChange={onChange} />
                <div className="pal-row">
                  <span>{t('eyes.lids')}</span>
                  <div className="segmented" role="group" aria-label={t('eyes.lids')}>
                    <button type="button" className={num(cfg, 'lids') === 0 ? '' : 'chosen'} onClick={() => onChange({ lids: 1 })}>
                      {t('eyes.lidsOn')}
                    </button>
                    <button type="button" className={num(cfg, 'lids') === 0 ? 'chosen' : ''} onClick={() => onChange({ lids: 0 })}>
                      {t('eyes.lidsOff')}
                    </button>
                  </div>
                </div>
                <div className="pal-row">
                  <span>{t('eyes.pupil')}</span>
                  <div className="segmented" role="group" aria-label={t('eyes.pupil')}>
                    <button type="button" className={num(cfg, 'slit') > 0.5 ? '' : 'chosen'} onClick={() => onChange({ slit: 0 })}>
                      {t('eyes.pupilRound')}
                    </button>
                    <button type="button" className={num(cfg, 'slit') > 0.5 ? 'chosen' : ''} onClick={() => onChange({ slit: 1 })}>
                      {t('eyes.pupilCat')}
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        )}
        {element === 'mask' && (
          <>
            <Swatches label={t('node.mask')} cfg={cfg} k="mask" colors={FUR_MASKS} onChange={onChange} />
            <Slider label={t('mask.amount')} cfg={cfg} k="maskAmt" min={0} max={1} onChange={onChange} />
            <Slider label={t('mask.size')} cfg={cfg} k="maskSize" min={0.6} max={2} onChange={onChange} />
          </>
        )}
        {element === 'mouth' && tiles(FUR_MOUTHS, 'mouth', 'mouth')}
        {element === 'ears' && (
          <>
            {tiles(FUR_EARS, 'ears', 'ears')}
            {str(cfg, 'ears') !== 'aucune' && (
              <>
                <Slider label={t('ears.spread')} cfg={cfg} k="earX" min={0.25} max={0.85} onChange={onChange} />
                <Slider label={t('ears.height')} cfg={cfg} k="earY" min={0.45} max={0.95} onChange={onChange} />
                <Slider label={t('ears.tilt')} cfg={cfg} k="earTilt" min={-0.8} max={0.8} onChange={onChange} />
                <Swatches label={t('ears.color')} cfg={{ ...cfg, earCol: str(cfg, 'earCol') || str(cfg, 'fur') }} k="earCol" colors={FUR_COLORS} onChange={onChange} />
                <div className="chips">
                  <button type="button" className={`chip-tile${str(cfg, 'earCol') ? '' : ' chosen'}`} onClick={() => onChange({ earCol: '' })}>
                    {t('ears.colorSame')}
                  </button>
                </div>
              </>
            )}
          </>
        )}
        {element === 'acc' && tiles(FUR_ACCS, 'acc', 'acc')}
        {element === 'costume' && tiles(FUR_COSTUMES, 'costume', 'costume')}
        {element === 'lights' && <LightsEditor cfg={cfg} onChange={onChange} t={t} />}
      </div>
    </div>
  );
  // The anchor stays in the stage, so the palette knows which stage it sits beside
  return (
    <>
      <span ref={anchor} hidden />
      {createPortal(palette, document.body)}
    </>
  );
}

/** What a node shows of its element's current setting. */
export function elementSummary(element: FurElement, saved: FurConfig | undefined, t: T): { value?: string; swatch?: string } {
  const cfg = effectiveFur(saved);
  switch (element) {
    case 'shape':
      return { value: str(cfg, 'shape') ? t(`shape.${str(cfg, 'shape')}` as Key) : t('shape.custom') };
    case 'fur':
      return { swatch: str(cfg, 'fur') };
    case 'eyes':
      return { value: t(`eyes.${str(cfg, 'eyeStyle')}` as Key) };
    case 'mask':
      return { swatch: str(cfg, 'mask') };
    case 'mouth':
      return { value: t(`mouth.${str(cfg, 'mouth')}` as Key) };
    case 'ears':
      return { value: t(`ears.${str(cfg, 'ears')}` as Key) };
    case 'acc':
      return { value: t(`acc.${str(cfg, 'acc')}` as Key) };
    case 'costume':
      return { value: t(`costume.${str(cfg, 'costume')}` as Key) };
    case 'lights': {
      const n = readLights(saved).length;
      return { value: n ? String(n) : t('lights.none') };
    }
  }
}
