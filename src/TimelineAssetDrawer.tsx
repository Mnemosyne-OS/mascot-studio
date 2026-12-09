/**
 * TimelineAssetDrawer.tsx — Categorized asset panel: the montage's floating "Elements" palette
 * (`embedded`), or a collapsible drawer.
 * Renders cached miniature icons with designed CSS tooltips (zero text walls), live animated
 * character movement previews with an enlarged preview + Apply button, and HTML5 drag payloads
 * for dropping characters, props, motions, FX, and music directly onto timeline tracks.
 */
import { useEffect, useMemo, useRef, useState, type DragEvent, type ReactElement } from 'react';
import {
  FX_EFFECTS,
  MASCOTS,
  MUSIC_TRACKS,
  PROPS,
  STAGE_PROPS,
  defaultStyleForMascot,
  drawMascot,
  drawStageProp,
  normalizeStageClip,
  type ScenarioBeat,
} from '@mascot-engine';
import { IconChevronDown, IconFilm, IconFolder, IconLoop, IconPlay, IconStop, IconVolume } from './Icons';
import type { Key } from './i18n/strings';
import { libName } from './i18n/libNames';

export const MIME_MASCOT_ASSET = 'application/x-mascot-asset';

export type DrawerCategory = 'cast' | 'props' | 'motion' | 'fx' | 'music';

export type MoveStyleId = 'smooth' | 'waddle' | 'hop' | 'dash';

export type DragAssetPayload =
  | { kind: 'mascot'; mascot: string }
  | { kind: 'stageProp'; prop: string }
  | { kind: 'handProp'; prop: string }
  | { kind: 'motion'; presetId: string; moveStyle?: MoveStyleId; entrance?: string; exit?: string }
  | { kind: 'fx'; fx: string }
  | { kind: 'music'; trackId: string };

export interface MotionPreset {
  id: string;
  kind: 'move' | 'entrance' | 'exit';
  labelKey: Key;
  moveStyle?: MoveStyleId;
  entrance?: string;
  exit?: string;
}

export const MOTION_PRESETS: MotionPreset[] = [
  { id: 'move:smooth', kind: 'move', labelKey: 'tl.mvSmooth', moveStyle: 'smooth' },
  { id: 'move:waddle', kind: 'move', labelKey: 'tl.mvWaddle', moveStyle: 'waddle' },
  { id: 'move:hop', kind: 'move', labelKey: 'tl.mvHop', moveStyle: 'hop' },
  { id: 'move:dash', kind: 'move', labelKey: 'tl.mvDash', moveStyle: 'dash' },
  { id: 'ent:pop', kind: 'entrance', labelKey: 'tl.entPop', entrance: 'pop' },
  { id: 'ent:slideUp', kind: 'entrance', labelKey: 'tl.entSlideUp', entrance: 'slideUp' },
  { id: 'ent:slideLeft', kind: 'entrance', labelKey: 'tl.entSlideLeft', entrance: 'slideLeft' },
  { id: 'ent:slideRight', kind: 'entrance', labelKey: 'tl.entSlideRight', entrance: 'slideRight' },
  { id: 'ent:drop', kind: 'entrance', labelKey: 'tl.entDrop', entrance: 'drop' },
  // In depth and turning: a fur creature turns its body, a flat sticker turns like a card
  { id: 'ent:fromBack', kind: 'entrance', labelKey: 'tl.entFromBack', entrance: 'fromBack' },
  { id: 'ent:spinIn', kind: 'entrance', labelKey: 'tl.entSpinIn', entrance: 'spinIn' },
  { id: 'ent:none', kind: 'entrance', labelKey: 'tl.entStatic', entrance: 'none' },
  { id: 'ex:pop', kind: 'exit', labelKey: 'tl.exPop', exit: 'pop' },
  { id: 'ex:slideDown', kind: 'exit', labelKey: 'tl.exSlideDown', exit: 'slideDown' },
  { id: 'ex:slideLeft', kind: 'exit', labelKey: 'tl.exSlideLeft', exit: 'slideLeft' },
  { id: 'ex:slideRight', kind: 'exit', labelKey: 'tl.exSlideRight', exit: 'slideRight' },
  { id: 'ex:rise', kind: 'exit', labelKey: 'tl.exRise', exit: 'rise' },
  { id: 'ex:toBack', kind: 'exit', labelKey: 'tl.exToBack', exit: 'toBack' },
  { id: 'ex:spinOut', kind: 'exit', labelKey: 'tl.exSpinOut', exit: 'spinOut' },
  { id: 'ex:none', kind: 'exit', labelKey: 'tl.exNone', exit: 'none' },
];

/** The motion preset a drag payload carries, rebuilt for applyMotionPreset. */
export function presetOfPayload(p: { presetId: string; moveStyle?: MoveStyleId; entrance?: string; exit?: string }): MotionPreset {
  return (
    MOTION_PRESETS.find((m) => m.id === p.presetId) ?? {
      id: p.presetId,
      kind: p.moveStyle ? 'move' : p.exit ? 'exit' : 'entrance',
      labelKey: 'tl.mvSmooth',
      ...(p.moveStyle ? { moveStyle: p.moveStyle } : {}),
      ...(p.entrance ? { entrance: p.entrance } : {}),
      ...(p.exit ? { exit: p.exit } : {}),
    }
  );
}

/** Whether a preset is what the beat already does. */
function presetApplied(beat: ScenarioBeat, preset: MotionPreset): boolean {
  if (preset.kind === 'move') {
    const moves = Math.abs((beat.toX ?? beat.offsetX) - beat.offsetX) > 0.005 || Math.abs((beat.toY ?? beat.offsetY) - beat.offsetY) > 0.005;
    return moves && (beat.moveStyle ?? 'smooth') === preset.moveStyle;
  }
  if (preset.kind === 'entrance') return beat.entrance === preset.entrance;
  return (beat.exit ?? 'none') === preset.exit;
}

const MOTION_GROUPS: Array<{ kind: MotionPreset['kind']; labelKey: Key }> = [
  { kind: 'move', labelKey: 'tl.pathTitle' },
  { kind: 'entrance', labelKey: 'tl.entranceTitle' },
  { kind: 'exit', labelKey: 'tl.exitTitle' },
];

const propThumbCache = new Map<string, string | null>();
const mascotThumbCache = new Map<string, string | null>();

const HAND_ONLY_IDS = new Set(['none', 'point', 'sign', 'glitch', 'moneyRain', 'mic']);

function drawHandOnlyPropThumb(ctx: CanvasRenderingContext2D, propId: string, size: number) {
  const cx = size * 0.5;
  const cy = size * 0.5;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  if (propId === 'none') {
    ctx.strokeStyle = 'rgba(200, 195, 220, 0.72)';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 13, 0, Math.PI * 2);
    ctx.moveTo(cx - 9, cy + 9);
    ctx.lineTo(cx + 9, cy - 9);
    ctx.stroke();
  } else if (propId === 'point') {
    ctx.fillStyle = '#FFE0B5';
    ctx.strokeStyle = '#221833';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.roundRect(cx - 12, cy - 5, 16, 12, 5);
    ctx.roundRect(cx + 1, cy - 7, 14, 6, 3);
    ctx.fill();
    ctx.stroke();
  } else if (propId === 'sign') {
    ctx.fillStyle = '#FDE68A';
    ctx.strokeStyle = '#221833';
    ctx.lineWidth = 2.4;
    ctx.fillRect(cx - 2, cy + 5, 4, 13);
    ctx.beginPath();
    ctx.roundRect(cx - 15, cy - 13, 30, 20, 4);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = '#92400E';
    ctx.beginPath();
    ctx.moveTo(cx - 9, cy - 5);
    ctx.lineTo(cx + 9, cy - 5);
    ctx.moveTo(cx - 7, cy);
    ctx.lineTo(cx + 7, cy);
    ctx.stroke();
  } else if (propId === 'glitch') {
    ctx.fillStyle = '#1E1B4B';
    ctx.strokeStyle = '#22D3EE';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(cx - 14, cy - 12, 28, 24, 5);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#F43F5E';
    ctx.fillRect(cx - 10, cy - 5, 12, 4);
    ctx.fillStyle = '#22D3EE';
    ctx.fillRect(cx - 2, cy + 2, 13, 4);
  } else if (propId === 'moneyRain') {
    for (const [ox, oy, rot] of [
      [-5, -4, -0.22],
      [4, 4, 0.18],
    ] as const) {
      ctx.save();
      ctx.translate(cx + ox, cy + oy);
      ctx.rotate(rot);
      ctx.fillStyle = '#34D399';
      ctx.strokeStyle = '#064E3B';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(-11, -7, 22, 14, 3);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#064E3B';
      ctx.beginPath();
      ctx.arc(0, 0, 3, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  } else if (propId === 'mic') {
    ctx.fillStyle = '#94A3B8';
    ctx.strokeStyle = '#1E293B';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.roundRect(cx - 6, cy - 14, 12, 16, 6);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cx, cy + 2);
    ctx.lineTo(cx, cy + 14);
    ctx.moveTo(cx - 8, cy + 14);
    ctx.lineTo(cx + 8, cy + 14);
    ctx.stroke();
  }
  ctx.restore();
}

/** Renders and caches a 48x48 PNG data URL for any prop or stage object miniature. */
export function renderPropMiniDataUrl(propId: string): string | null {
  if (propThumbCache.has(propId)) return propThumbCache.get(propId) ?? null;
  if (typeof document === 'undefined') return null;

  try {
    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      propThumbCache.set(propId, null);
      return null;
    }

    ctx.clearRect(0, 0, size, size);
    if (HAND_ONLY_IDS.has(propId)) {
      drawHandOnlyPropThumb(ctx, propId, size);
    } else {
      const clip = normalizeStageClip({
        id: `thumb-${propId}`,
        prop: propId,
        start: 0,
        duration: 4,
        x: 0,
        y: -0.04,
        scale: propId === 'appleWorm' || propId === 'speedBoost' || propId === 'gpuMeltdown' ? 1.5 : 1.75,
        entrance: 'none',
        shadow: false,
      });
      drawStageProp(ctx, { ...clip, localT: 0.9 }, size, size);
    }

    const url = canvas.toDataURL('image/png');
    propThumbCache.set(propId, url);
    return url;
  } catch (err) {
    console.warn('[mascot-studio] prop miniature render skipped:', err);
    propThumbCache.set(propId, null);
    return null;
  }
}

/** Renders and caches a 48x48 PNG data URL for a mascot character thumbnail. */
export function renderMascotMiniDataUrl(mascotId: string): string | null {
  if (mascotThumbCache.has(mascotId)) return mascotThumbCache.get(mascotId) ?? null;
  if (typeof document === 'undefined') return null;

  try {
    const size = 48;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      mascotThumbCache.set(mascotId, null);
      return null;
    }
    ctx.clearRect(0, 0, size, size);
    drawMascot(
      ctx,
      {
        mascot: mascotId,
        style: defaultStyleForMascot(mascotId),
        expression: 'happy',
        x: size * 0.5,
        y: size * 0.58,
        size: size * 0.86,
        shadow: false,
      },
      0.6
    );
    const url = canvas.toDataURL('image/png');
    mascotThumbCache.set(mascotId, url);
    return url;
  } catch (err) {
    console.warn('[mascot-studio] mascot miniature render skipped:', err);
    mascotThumbCache.set(mascotId, null);
    return null;
  }
}

/** Compact fallback SVG shown in environments without Canvas 2D (or while loading). */
export function PropFallbackSvg({ propId: _propId }: { propId: string }): ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
      <rect x="4" y="4" width="16" height="16" rx="4" />
      <circle cx="12" cy="12" r="3.5" />
    </svg>
  );
}

/** Mini visual button tile with designed CSS tooltip and optional drag-and-drop payload. */
export function MiniPropTile({
  propId,
  label,
  selected,
  onClick,
  dragPayload,
  onDragPayloadStart,
}: {
  propId: string;
  label: string;
  selected?: boolean;
  onClick: () => void;
  dragPayload?: DragAssetPayload;
  onDragPayloadStart?: (payload: DragAssetPayload | null) => void;
}) {
  const thumbUrl = useMemo(() => renderPropMiniDataUrl(propId), [propId]);
  const cleanTip = label.replace(/^[^\p{L}\p{N}]+/u, '').trim() || label;

  const handleDragStart = (e: DragEvent<HTMLButtonElement>) => {
    if (!dragPayload) return;
    const raw = JSON.stringify(dragPayload);
    e.dataTransfer.setData(MIME_MASCOT_ASSET, raw);
    e.dataTransfer.setData('text/plain', raw);
    e.dataTransfer.effectAllowed = 'copyMove';
    onDragPayloadStart?.(dragPayload);
  };

  return (
    <button
      type="button"
      className={`ms-mini-tile${selected ? ' chosen' : ''}`}
      aria-label={cleanTip}
      aria-pressed={Boolean(selected)}
      data-tooltip={cleanTip}
      draggable={Boolean(dragPayload)}
      onDragStart={handleDragStart}
      onDragEnd={() => onDragPayloadStart?.(null)}
      onClick={onClick}
    >
      {thumbUrl ? <img src={thumbUrl} alt="" aria-hidden="true" /> : <PropFallbackSvg propId={propId} />}
    </button>
  );
}

function drawAnimatedMotionFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  beat: ScenarioBeat,
  preset: MotionPreset,
  nowSec: number
) {
  ctx.clearRect(0, 0, w, h);
  const mascot = beat.mascot || 'bip';
  const style = beat.style || defaultStyleForMascot(mascot);
  const theme = beat.theme || 'violet';

  if (preset.kind === 'move') {
    const cycle = (nowSec % 2.4) / 2.4;
    const sweep = Math.sin(cycle * Math.PI * 2);
    const dir = Math.cos(cycle * Math.PI * 2);
    let walkBobY = 0;
    let walkRot = 0;
    let xOffset = sweep * (w * 0.24);
    const tRate = nowSec;
    if (preset.moveStyle === 'waddle') {
      walkBobY = -Math.abs(Math.sin(tRate * 11)) * (h * 0.085);
      walkRot = Math.sin(tRate * 11) * 0.13;
    } else if (preset.moveStyle === 'hop') {
      walkBobY = -Math.abs(Math.sin(tRate * 6.8)) * (h * 0.2);
      walkRot = Math.cos(tRate * 6.8) * 0.1;
    } else if (preset.moveStyle === 'dash') {
      xOffset = ((cycle < 0.5 ? cycle * 2 : 2 - cycle * 2) - 0.5) * (w * 0.5);
      walkBobY = -Math.abs(Math.sin(tRate * 16)) * (h * 0.07);
      walkRot = (cycle < 0.5 ? 1 : -1) * 0.15;
    }
    drawMascot(
      ctx,
      {
        mascot,
        style,
        theme,
        expression: preset.moveStyle === 'dash' ? 'excited' : 'happy',
        entrance: 'none',
        flipX: preset.moveStyle === 'dash' ? cycle >= 0.5 : dir < -0.05,
        walkBobY,
        walkRot,
        x: w * 0.5 + xOffset,
        y: h * 0.63,
        size: Math.min(w, h) * 0.72,
        shadow: true,
        stickerOutline: style !== 'cli-block',
      },
      nowSec
    );
    return;
  }

  const loopT = nowSec % 1.75;
  const leaving = preset.kind === 'exit';
  drawMascot(
    ctx,
    {
      mascot,
      style,
      theme,
      expression: preset.entrance === 'drop' ? 'shocked' : 'excited',
      // An exit: the character stands, leaves in the loop's end, and stays gone a moment
      entrance: leaving ? 'none' : (preset.entrance ?? 'pop'),
      ...(leaving ? { exit: preset.exit ?? 'none', exitIn: 1.45 - loopT } : {}),
      x: w * 0.5,
      y: h * 0.62,
      size: Math.min(w, h) * 0.74,
      shadow: true,
      stickerOutline: style !== 'cli-block',
    },
    loopT
  );
}

interface TimelineAssetDrawerProps {
  t: (key: Key, vars?: Record<string, string | number>) => string;
  selectedBeat: ScenarioBeat;
  /** The person's fur creatures, first in the cast strip (`id` is the clip's `cast:<id>`). */
  castChoices?: ReadonlyArray<{ id: string; name: string; thumb?: string }>;
  selectedStagePropId?: string | null;
  activeMusicId: string;
  onSelectBeatMascot: (mascotId: string) => void;
  onApplyHandProp: (propId: string) => void;
  onAddStageProp: (propId: string) => void;
  onApplyMotion: (preset: MotionPreset) => void;
  onAddFx: (fxId: string) => void;
  onSelectMusic: (trackId: string) => void;
  /** The sound loaded as music (from the disk or a MusicLoop loop), shown as its own card. */
  customMusicName?: string | null;
  /** A sound file picked from the disk, to become the music. */
  onMusicFile?: (file: File) => void;
  /** Opens the MusicLoop loops; absent outside Mnemosyne OS, where they cannot be read. */
  onOpenLoops?: () => void;
  onDragPayloadStart: (payload: DragAssetPayload | null) => void;
  /** Plays a few seconds of a music track or an FX sound, or stops it when it is the one playing. */
  onPreviewSound?: (kind: 'music' | 'fx', id: string) => void;
  /** The sound being previewed, as `music:<id>` or `fx:<id>`. */
  previewingSound?: string | null;
  /** Inside a floating palette: that one category only, always open (the palette closes itself). */
  panel?: AssetPanel;
}

/** One palette of the montage per kind of element; stage and hand props are two. */
export type AssetPanel = 'cast' | 'stage' | 'hand' | 'motion' | 'fx' | 'music';

export function TimelineAssetDrawer({
  t,
  selectedBeat,
  castChoices = [],
  selectedStagePropId,
  activeMusicId,
  onSelectBeatMascot,
  onApplyHandProp,
  onAddStageProp,
  onApplyMotion,
  onAddFx,
  onSelectMusic,
  customMusicName = null,
  onMusicFile,
  onOpenLoops,
  onDragPayloadStart,
  onPreviewSound,
  previewingSound = null,
  panel,
}: TimelineAssetDrawerProps) {
  /** The listen / stop button beside a sound's card. */
  const previewBtn = (kind: 'music' | 'fx', id: string, name: string) => {
    if (!onPreviewSound || id === 'none') return null;
    const on = previewingSound === `${kind}:${id}`;
    const label = `${on ? t('char.stop') : t('voice.listen')} · ${name}`;
    return (
      <button
        type="button"
        className="ms-drawer-play"
        title={label}
        aria-label={label}
        aria-pressed={on}
        onClick={() => onPreviewSound(kind, id)}
      >
        {on ? <IconStop /> : <IconPlay />}
      </button>
    );
  };

  const [openState, setOpen] = useState(true);
  const open = Boolean(panel) || openState;
  const [catState, setCat] = useState<DrawerCategory>('props');
  const cat: DrawerCategory = panel ? (panel === 'stage' || panel === 'hand' ? 'props' : panel) : catState;
  const [inspectedMotionId, setInspectedMotionId] = useState<string>('move:waddle');

  const miniCanvasMapRef = useRef<Map<string, HTMLCanvasElement>>(new Map());
  const bigCanvasRef = useRef<HTMLCanvasElement>(null);

  const currentAppliedId = useMemo(() => {
    if (selectedBeat.moveStyle && selectedBeat.moveStyle !== 'smooth') return `move:${selectedBeat.moveStyle}`;
    if (selectedBeat.entrance && selectedBeat.entrance !== 'none') return `ent:${selectedBeat.entrance}`;
    return `move:${selectedBeat.moveStyle ?? 'smooth'}`;
  }, [selectedBeat.entrance, selectedBeat.moveStyle]);

  const inspectedPreset = useMemo(
    () => MOTION_PRESETS.find((p) => p.id === inspectedMotionId) ?? MOTION_PRESETS[0]!,
    [inspectedMotionId]
  );

  // Sync inspected preview when selecting a beat with another motion
  useEffect(() => {
    setInspectedMotionId((prev) => (MOTION_PRESETS.some((p) => p.id === currentAppliedId) ? currentAppliedId : prev));
  }, [currentAppliedId]);

  // Single shared rAF loop rendering miniature & enlarged motion canvases ONLY when Movements tab is visible
  useEffect(() => {
    if (!open || cat !== 'motion') return;
    let rafId = 0;
    let lastDraw = 0;

    const tick = (nowMs: number) => {
      if (nowMs - lastDraw >= 32) {
        lastDraw = nowMs;
        const nowSec = nowMs * 0.001;
        for (const preset of MOTION_PRESETS) {
          const el = miniCanvasMapRef.current.get(preset.id);
          const ctx = el?.getContext('2d');
          if (el && ctx) {
            drawAnimatedMotionFrame(ctx, el.width, el.height, selectedBeat, preset, nowSec);
          }
        }
        const bigEl = bigCanvasRef.current;
        const bigCtx = bigEl?.getContext('2d');
        if (bigEl && bigCtx) {
          drawAnimatedMotionFrame(bigCtx, bigEl.width, bigEl.height, selectedBeat, inspectedPreset, nowSec);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [open, cat, selectedBeat, inspectedPreset]);

  const startDrag = (payload: DragAssetPayload) => (e: DragEvent<HTMLElement>) => {
    const raw = JSON.stringify(payload);
    e.dataTransfer.setData(MIME_MASCOT_ASSET, raw);
    e.dataTransfer.setData('text/plain', raw);
    e.dataTransfer.effectAllowed = 'copyMove';
    onDragPayloadStart(payload);
  };

  const openCategory = (next: DrawerCategory) => {
    if (cat === next && open) {
      setOpen(false);
    } else {
      setCat(next);
      setOpen(true);
    }
  };

  const tabs: Array<{ id: DrawerCategory; label: string }> = [
    { id: 'cast', label: t('tl.drawerPersos') },
    { id: 'props', label: t('tl.drawerProps') },
    { id: 'motion', label: t('tl.drawerMotions') },
    { id: 'fx', label: t('tl.drawerFx') },
    { id: 'music', label: t('tl.drawerMusic') },
  ];

  return (
    <section className={`ms-nle-drawer${panel ? ' embedded' : ' surface'}`} aria-label={t('tl.drawerTitle')}>
      {!panel && (
      <div className="ms-nle-drawer-bar">
        <div className="ms-nle-drawer-tabs" role="tablist" aria-label={t('tl.drawerTitle')}>
          {tabs.map((item) => {
            const active = open && cat === item.id;
            return (
              <button
                key={item.id}
                type="button"
                role="tab"
                aria-selected={active}
                className={`ms-nle-drawer-tab${active ? ' active' : ''}`}
                onClick={() => openCategory(item.id)}
              >
                {item.label}
              </button>
            );
          })}
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span className="ms-muted" style={{ fontSize: 11 }}>
            {t('tl.drawerDragHint')}
          </span>
          <button
            type="button"
            className="icon-btn"
            aria-label={t('tl.drawerToggle')}
            aria-expanded={open}
            title={t('tl.drawerToggle')}
            onClick={() => setOpen((v) => !v)}
          >
            <IconChevronDown up={open} />
          </button>
        </div>
      </div>
      )}

      {open && (
        <div className="ms-nle-drawer-body">
          {cat === 'cast' && (
            <div className={`ms-drawer-strip${panel ? ' icons' : ''}`}>
              {castChoices.map((c) => (
                <button
                  key={c.id}
                  type="button"
                  className={`ms-drawer-card${selectedBeat.mascot === c.id ? ' chosen' : ''}`}
                  title={panel ? c.name : undefined}
                  aria-label={panel ? c.name : undefined}
                  draggable
                  onDragStart={startDrag({ kind: 'mascot', mascot: c.id })}
                  onDragEnd={() => onDragPayloadStart(null)}
                  onClick={() => onSelectBeatMascot(c.id)}
                >
                  {c.thumb ? <img src={c.thumb} alt="" width={24} height={24} style={{ pointerEvents: 'none' }} aria-hidden="true" /> : panel && <span aria-hidden="true">{c.name.slice(0, 2)}</span>}
                  {!panel && <span>{c.name}</span>}
                </button>
              ))}
              {MASCOTS.map((m) => {
                const url = renderMascotMiniDataUrl(m.id);
                const active = selectedBeat.mascot === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`ms-drawer-card${active ? ' chosen' : ''}`}
                    title={panel ? `${m.name} · ${libName(t, 'role', m.id, m.role)}` : undefined}
                    aria-label={panel ? m.name : undefined}
                    draggable
                    data-tooltip={panel ? undefined : m.role}
                    onDragStart={startDrag({ kind: 'mascot', mascot: m.id })}
                    onDragEnd={() => onDragPayloadStart(null)}
                    onClick={() => onSelectBeatMascot(m.id)}
                  >
                    {url ? <img src={url} alt="" width={24} height={24} style={{ pointerEvents: 'none' }} aria-hidden="true" /> : panel && <span aria-hidden="true">{m.name.slice(0, 2)}</span>}
                    {!panel && <span>{m.name}</span>}
                  </button>
                );
              })}
            </div>
          )}

          {cat === 'props' && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {panel !== 'hand' && (
              <div className="ms-drawer-subrow">
                {!panel && <span className="ms-drawer-sublabel">{t('tl.stagePropsSub')}</span>}
                <div className="ms-mini-grid">
                  {STAGE_PROPS.map((sp) => (
                    <MiniPropTile
                      key={`drawer-stage-${sp.id}`}
                      propId={sp.id}
                      label={libName(t, 'stage', sp.id, sp.label)}
                      selected={selectedStagePropId === sp.id}
                      dragPayload={{ kind: 'stageProp', prop: sp.id }}
                      onDragPayloadStart={onDragPayloadStart}
                      onClick={() => onAddStageProp(sp.id)}
                    />
                  ))}
                </div>
              </div>
              )}
              {panel !== 'stage' && (
              <div className="ms-drawer-subrow">
                {!panel && <span className="ms-drawer-sublabel">{t('tl.handPropsSub')}</span>}
                <div className="ms-mini-grid">
                  {PROPS.map((pr) => (
                    <MiniPropTile
                      key={`drawer-hand-${pr.id}`}
                      propId={pr.id}
                      label={libName(t, 'prop', pr.id, pr.label)}
                      selected={selectedBeat.prop === pr.id}
                      dragPayload={{ kind: 'handProp', prop: pr.id }}
                      onDragPayloadStart={onDragPayloadStart}
                      onClick={() => onApplyHandProp(pr.id)}
                    />
                  ))}
                </div>
              </div>
              )}
            </div>
          )}

          {cat === 'motion' && (
            <div className="ms-motion-stage">
              <div className="ms-motion-groups">
              {MOTION_GROUPS.map((group) => (
              <div key={group.kind} className="ms-motion-group">
              <span className="ms-drawer-sublabel">{t(group.labelKey)}</span>
              <div className="ms-motion-minis">
                {MOTION_PRESETS.filter((preset) => preset.kind === group.kind).map((preset) => {
                  const tip = t(preset.labelKey);
                  const inspected = inspectedPreset.id === preset.id;
                  const applied = presetApplied(selectedBeat, preset);
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      className={`ms-motion-tile${inspected ? ' inspected' : ''}${applied ? ' active-applied' : ''}`}
                      aria-label={tip}
                      aria-pressed={inspected}
                      data-tooltip={tip}
                      draggable
                      onDragStart={startDrag({
                        kind: 'motion',
                        presetId: preset.id,
                        ...(preset.moveStyle ? { moveStyle: preset.moveStyle } : {}),
                        ...(preset.entrance ? { entrance: preset.entrance } : {}),
                        ...(preset.exit ? { exit: preset.exit } : {}),
                      })}
                      onDragEnd={() => onDragPayloadStart(null)}
                      onClick={() => setInspectedMotionId(preset.id)}
                    >
                      <canvas
                        ref={(el) => {
                          if (el) miniCanvasMapRef.current.set(preset.id, el);
                          else miniCanvasMapRef.current.delete(preset.id);
                        }}
                        width={54}
                        height={54}
                        aria-hidden="true"
                      />
                      {applied && <span className="ms-motion-dot" aria-hidden="true" />}
                    </button>
                  );
                })}
              </div>
              </div>
              ))}
              </div>

              <div className="ms-motion-big" aria-label={t('tl.motionPreview')}>
                <canvas ref={bigCanvasRef} width={116} height={116} aria-hidden="true" />
                <div className="ms-motion-big-meta">
                  <span className="ms-muted" style={{ fontSize: 10 }}>
                    {castChoices.find((c) => c.id === selectedBeat.mascot)?.name ?? MASCOTS.find((m) => m.id === selectedBeat.mascot)?.name ?? selectedBeat.mascot} · {t('tl.motionPreview')}
                  </span>
                  <span className="ms-motion-big-title">{t(inspectedPreset.labelKey)}</span>
                  <button
                    type="button"
                    className="primary"
                    onClick={() => onApplyMotion(inspectedPreset)}
                  >
                    {t('tl.applyMotion')}
                  </button>
                </div>
              </div>
            </div>
          )}

          {cat === 'fx' && (
            <div className="ms-drawer-strip">
              {FX_EFFECTS.map((fxMeta) => (
                <span key={fxMeta.id} className="ms-drawer-cardrow">
                  <button
                    type="button"
                    className="ms-drawer-card"
                    style={{ borderLeftColor: fxMeta.accent, borderLeftWidth: 3 }}
                    draggable
                    data-tooltip={libName(t, 'fx', fxMeta.id, fxMeta.label)}
                    onDragStart={startDrag({ kind: 'fx', fx: fxMeta.id })}
                    onDragEnd={() => onDragPayloadStart(null)}
                    onClick={() => onAddFx(fxMeta.id)}
                  >
                    <IconFilm />
                    <span>{libName(t, 'fx', fxMeta.id, fxMeta.label)}</span>
                  </button>
                  {previewBtn('fx', fxMeta.id, libName(t, 'fx', fxMeta.id, fxMeta.label))}
                </span>
              ))}
            </div>
          )}

          {cat === 'music' && (
            <div className="ms-drawer-strip">
              {MUSIC_TRACKS.map((mMeta) => {
                const active = activeMusicId === mMeta.id;
                return (
                  <span key={mMeta.id} className="ms-drawer-cardrow">
                    <button
                      type="button"
                      className={`ms-drawer-card${active ? ' chosen' : ''}`}
                      draggable
                      data-tooltip={libName(t, 'mood', mMeta.id, mMeta.mood)}
                      onDragStart={startDrag({ kind: 'music', trackId: mMeta.id })}
                      onDragEnd={() => onDragPayloadStart(null)}
                      onClick={() => onSelectMusic(mMeta.id)}
                    >
                      <IconVolume muted={mMeta.id === 'none'} />
                      <span>{libName(t, 'music', mMeta.id, mMeta.label)}</span>
                      {mMeta.bpm > 0 && <span className="ms-mono">{mMeta.bpm}</span>}
                    </button>
                    {previewBtn('music', mMeta.id, libName(t, 'music', mMeta.id, mMeta.label))}
                  </span>
                );
              })}
              {customMusicName && (
                <span className="ms-drawer-cardrow">
                  <button
                    type="button"
                    className={`ms-drawer-card${activeMusicId === '__custom__' ? ' chosen' : ''}`}
                    data-tooltip={customMusicName}
                    onClick={() => onSelectMusic('__custom__')}
                  >
                    <IconVolume />
                    <span>{customMusicName}</span>
                  </button>
                  {previewBtn('music', '__custom__', customMusicName)}
                </span>
              )}
              {(onMusicFile || onOpenLoops) && (
                <div className="ms-drawer-music-src">
                  {onMusicFile && (
                    <label className="ms-nle-file-btn ms-icon-only" title={t('tl.musicFromDisk')} aria-label={t('tl.musicFromDisk')}>
                      <IconFolder />
                      <input
                        type="file"
                        accept="audio/*"
                        hidden
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) onMusicFile(file);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  )}
                  {onOpenLoops && (
                    <button type="button" className="ms-nle-file-btn ms-icon-only" title={t('tl.musicMyLoops')} aria-label={t('tl.musicMyLoops')} onClick={onOpenLoops}>
                      <IconLoop />
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
