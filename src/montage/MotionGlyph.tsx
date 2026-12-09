/**
 * Small drawings of how a character moves: its path across the clip (stay, smooth, waddle, hop,
 * dash), how it comes in (the engine's ENTRANCES), how it leaves (EXITS), and the gesture a fur
 * creature plays in place (montage/furGestures.ts). A dot is the character, the line is where it
 * goes; two converging lines are the depth of the stage. Used by the Position palette's tiles
 * and on the stage.
 */
export type MotionGlyphKind = 'path' | 'entrance' | 'exit' | 'gesture';

const STROKE = { fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
const THIN = { ...STROKE, strokeWidth: 1.2 } as const;

function Dot({ x, y, r = 2.6 }: { x: number; y: number; r?: number }): JSX.Element {
  return <circle cx={x} cy={y} r={r} fill="currentColor" />;
}

/** Where the character was, or where it is gone: an outline. */
function Ghost({ x, y, r }: { x: number; y: number; r: number }): JSX.Element {
  return <circle cx={x} cy={y} r={r} {...THIN} opacity={0.5} />;
}

function Arrow({ d, head }: { d: string; head: string }): JSX.Element {
  return (
    <>
      <path d={d} {...STROKE} />
      <path d={head} {...STROKE} />
    </>
  );
}

const ground = <path d="M3 18h22" {...STROKE} strokeWidth={1} opacity={0.5} />;
/** The stage's depth: two lines that meet far behind the character. */
const depth = <path d="M4 19L11.5 3M24 19L16.5 3" {...STROKE} strokeWidth={1} opacity={0.4} />;
/** A turn about the body's own axis: most of a flat ring around it, and the way it turns. */
const turnRing = (
  <>
    <path d="M21.5 11.2A8 3.4 0 1 1 18 7.1" {...STROKE} />
    <path d="M16 4.8l2 2.3-2.8 1.1" {...STROKE} />
  </>
);

function pathGlyph(id: string): JSX.Element {
  if (id === 'stay') return <Dot x={14} y={12} />;
  if (id === 'waddle') return <Arrow d="M3 13l3-3 3 3 3-3 3 3 3-3 3 3" head="M21 10l3 3-3 3" />;
  if (id === 'hop') return <Arrow d="M3 15q4-11 8 0q4-11 8 0" head="M19 12l3 3-3 1" />;
  if (id === 'dash')
    return (
      <>
        <Arrow d="M8 11h15" head="M20 8l3 3-3 3" />
        <path d="M2 8h4M3 11h3M2 14h4" {...THIN} />
      </>
    );
  return <Arrow d="M3 14q11-8 21-3" head="M21 8l3 3-3 3" />;
}

function entranceGlyph(id: string): JSX.Element {
  if (id === 'pop')
    return (
      <>
        <circle cx={14} cy={10} r={3} fill="currentColor" />
        <path d="M14 2.5v2M14 15.5v2M6.5 10h2M19.5 10h2M8.7 4.7l1.4 1.4M17.9 13.9l1.4 1.4M19.3 4.7l-1.4 1.4M10.1 13.9l-1.4 1.4" {...THIN} />
      </>
    );
  if (id === 'slideUp') return <>{ground}<Arrow d="M14 19V6" head="M11 9l3-3 3 3" /></>;
  if (id === 'slideLeft') return <><path d="M2 3v14" {...STROKE} strokeWidth={1} opacity={0.5} /><Arrow d="M3 10h18" head="M18 7l3 3-3 3" /></>;
  if (id === 'slideRight') return <><path d="M26 3v14" {...STROKE} strokeWidth={1} opacity={0.5} /><Arrow d="M25 10H7" head="M10 7l-3 3 3 3" /></>;
  if (id === 'drop') return <>{ground}<Arrow d="M14 1v13" head="M11 11l3 3 3-3" /></>;
  // From far behind to the front: small and high, then big and low
  if (id === 'fromBack')
    return (
      <>
        {depth}
        <Dot x={14} y={4} r={1.3} />
        <Arrow d="M14 6.6v4.2" head="M12.2 9l1.8 1.8 1.8-1.8" />
        <Dot x={14} y={15} r={3.2} />
      </>
    );
  if (id === 'spinIn') return <>{turnRing}<Dot x={14} y={10} /></>;
  return <Dot x={14} y={11} />;
}

function exitGlyph(id: string): JSX.Element {
  if (id === 'pop')
    return (
      <>
        <circle cx={14} cy={10} r={6} {...STROKE} strokeWidth={1} opacity={0.45} />
        <circle cx={14} cy={10} r={3.5} {...THIN} opacity={0.75} />
        <circle cx={14} cy={10} r={1.4} fill="currentColor" />
      </>
    );
  if (id === 'slideDown') return <>{ground}<Arrow d="M14 3v15" head="M11 15l3 3 3-3" /></>;
  if (id === 'slideLeft') return <><path d="M2 3v14" {...STROKE} strokeWidth={1} opacity={0.5} /><Arrow d="M24 10H3" head="M6 7l-3 3 3 3" /></>;
  if (id === 'slideRight') return <><path d="M26 3v14" {...STROKE} strokeWidth={1} opacity={0.5} /><Arrow d="M4 10h21" head="M22 7l3 3-3 3" /></>;
  if (id === 'rise') return <>{ground}<Arrow d="M14 16V2" head="M11 5l3-3 3 3" /></>;
  // From the front to far behind: big and low, then small and high
  if (id === 'toBack')
    return (
      <>
        {depth}
        <Ghost x={14} y={15} r={3.2} />
        <Arrow d="M14 10.8V6.6" head="M12.2 8.4l1.8-1.8 1.8 1.8" />
        <Dot x={14} y={4} r={1.5} />
      </>
    );
  // Turns away and is gone
  if (id === 'spinOut') return <>{turnRing}<Ghost x={14} y={10} r={2.6} /></>;
  return <Dot x={14} y={11} />;
}

function gestureGlyph(id: string): JSX.Element {
  switch (id) {
    case 'saut':
      // Off the ground
      return <>{ground}<Dot x={14} y={5} /><path d="M11.5 10.5h5M12.5 13.5h3" {...THIN} /></>;
    case 'tourne':
      return <>{ground}{turnRing}<Dot x={14} y={10} /></>;
    case 'salto':
      // A loop over the top, back on its feet
      return (
        <>
          {ground}
          <path d="M10 14.5A6 6 0 1 1 18 14.5" {...STROKE} />
          <path d="M18.6 12L18 14.5L20.6 14.2" {...STROKE} />
          <Dot x={14} y={9} r={2.2} />
        </>
      );
    case 'danse':
      return (
        <>
          <path d="M7.5 4q-3 4 0 8M20.5 4q3 4 0 8" {...THIN} />
          <Dot x={14} y={8} />
          <path d="M8 17l2-2 2 2 2-2 2 2 2-2 2 2" {...THIN} />
        </>
      );
    case 'hoche':
      // Yes: up and down
      return <><Dot x={11} y={11} /><Arrow d="M20 4.5v11" head="M18 6.5l2-2 2 2M18 13.5l2 2 2-2" /></>;
    case 'non':
      // No: side to side
      return <><Dot x={14} y={13} /><Arrow d="M7.5 5h13" head="M9.5 3l-2 2 2 2M18.5 3l2 2-2 2" /></>;
    case 'trepigne':
      // Stamps its feet
      return <>{ground}<Dot x={14} y={6} /><path d="M10.5 13.5v3M14 12.5v4M17.5 13.5v3" {...THIN} /></>;
    case 'fier':
      // Chest out, held
      return <>{ground}<Dot x={14} y={12} r={3} /><path d="M14 3v3M8.5 5l2 2M19.5 5l-2 2" {...THIN} /></>;
    case 'tremble':
      return (
        <>
          <Dot x={14} y={10} />
          <path d="M7 5l-1.5 2.5 1.5 2.5-1.5 2.5 1.5 2.5M21 5l1.5 2.5-1.5 2.5 1.5 2.5-1.5 2.5" {...THIN} />
        </>
      );
    case 'toupie':
      // Two fast turns
      return (
        <>
          <path d="M20.3 8.1A6.5 2.4 0 1 1 17.25 5.4" {...THIN} />
          <path d="M20.3 14.1A6.5 2.4 0 1 1 17.25 11.4" {...THIN} />
          <path d="M15.75 3.8L17.25 5.4L15.25 6.3M15.75 9.8L17.25 11.4L15.25 12.3" {...THIN} />
          <Dot x={14} y={10.5} r={2.2} />
        </>
      );
    case 'vrille':
      // Jumps while turning once
      return (
        <>
          {ground}
          <path d="M8 12.5A6 2 0 1 0 20 12.5" {...THIN} />
          <Arrow d="M14 16.5V8.5" head="M12.2 10.3l1.8-1.8 1.8 1.8" />
          <Dot x={14} y={4.2} r={2.2} />
        </>
      );
    case 'regarde':
      // Looks one way, then the other
      return <><Dot x={14} y={11} /><path d="M7.5 8l-3 3 3 3M20.5 8l3 3-3 3" {...STROKE} /></>;
    case 'avance':
      // One step toward the camera: bigger and lower, then back
      return <><Ghost x={14} y={6} r={2} /><Arrow d="M14 9v3" head="M12.2 10.4l1.8 1.8 1.8-1.8" /><Dot x={14} y={15.2} r={3.2} /></>;
    case 'recule':
      // A start backward: smaller and higher, then back
      return <><Ghost x={14} y={14.6} r={3.2} /><Arrow d="M14 10.2V7.4" head="M12.2 9.2l1.8-1.8 1.8 1.8" /><Dot x={14} y={4.4} r={1.6} /></>;
    case 'rebond':
      // Bounces lower each time
      return <>{ground}<path d="M3 17.5q2.5-14 5 0q2.5-9 5 0q2-5.5 4 0q1.5-3 3 0q1-1.6 2 0" {...THIN} /><Dot x={5.5} y={6.5} r={2.2} /></>;
    default:
      return <Dot x={14} y={11} />;
  }
}

/** The drawing for one path style, entrance, exit or gesture, in a 28×20 box. */
function glyphBody(kind: MotionGlyphKind, id: string): JSX.Element {
  if (kind === 'path') return pathGlyph(id);
  if (kind === 'entrance') return entranceGlyph(id);
  if (kind === 'exit') return exitGlyph(id);
  return gestureGlyph(id);
}

export function MotionGlyph({ kind, id, x, y, size = 28 }: { kind: MotionGlyphKind; id: string; x?: number; y?: number; size?: number }): JSX.Element {
  return (
    <svg x={x} y={y} width={size} height={(size * 20) / 28} viewBox="0 0 28 20" aria-hidden="true" focusable="false">
      {glyphBody(kind, id)}
    </svg>
  );
}
