/**
 * Where a fur creature's gesture may play in its montage clip, and what keeps one off. The
 * montage editor offers a gesture through these rules and says why a clip's gesture breaks one:
 * - a gesture that lifts or grows the body runs into the creature's own speech bubble, which
 *   stays where the creature stands: never on a clip that speaks (a `caption`);
 * - a gesture that turns or sways the body turns under the sign the creature holds, which stays
 *   upright: never on a clip that holds one (`prop: "sign"`);
 * - a gesture plays inside its clip, after the entrance and before the exit. Their spans are the
 *   engine's (`motionSpan`): 0.8 s from or to the back, 0.7 s spinning, 0.45 s for the others.
 * A held gesture (proud, trembling) lasts until its clip ends: only its start is placed.
 * A gesture cut in two goes on across the cut: the first half's runs past its end, the second
 * half's started before its clip (a start below 0). Neither needs room for its whole length, and
 * neither is ever moved, which would play it twice. A one-shot already over at the cut plays
 * nothing in the second half: the cut leaves it off that half (`gestureOverBeforeClip`). Once
 * a piece moved, or its start was set, part of the gesture may show twice, on two of its pieces
 * (the two halves, or any two pieces of a clip cut again): both say so (`gesturePlaysTwice`).
 */
import { motionSpan, type ScenarioBeat } from '@mascot-engine';
import { GESTURE_SECONDS, isFurGesture, type FurGesture } from './furGestures';

/** Gestures that lift or grow the body, into the bubble above it. */
export const LIFTING_GESTURES: ReadonlySet<FurGesture> = new Set<FurGesture>([
  'saut',
  'salto',
  'danse',
  'vrille',
  'avance',
  'recule',
  'rebond',
  'toupie',
  'trepigne',
  'fier',
]);

/** Gestures that turn or sway the body, under an upright sign. */
export const TURNING_GESTURES: ReadonlySet<FurGesture> = new Set<FurGesture>(['salto', 'toupie', 'vrille', 'tourne', 'danse']);

/** How much of a held gesture shows before the exit starts (proud swells in 0.4 s). */
export const HELD_SHOWN_SECONDS = 0.4;

/**
 * How far a clip's gesture may run into its entrance or its exit and still pass: the slack of
 * the generator the 3D demo film was checked with. A start the editor places never needs it.
 */
export const GESTURE_SLACK = 0.05;

/** The fields of a clip the rules read (a normalized beat has them all). */
export type GestureClip = Pick<ScenarioBeat, 'duration' | 'entrance' | 'exit' | 'caption' | 'prop' | 'gesture' | 'gestureAt'>;

/** Why a gesture cannot go on a clip: it lifts into the bubble, turns under the sign, or has no room. */
export type GestureBlocker = 'bubble' | 'sign' | 'room';

/** What is wrong with a clip's own gesture: a blocker, or a start off its window (`outside`). */
export type GestureIssue = GestureBlocker | 'outside';

export interface GestureWindow {
  /** The earliest and the latest start, in seconds into the clip. */
  from: number;
  to: number;
}

const r2 = (v: number): number => Math.round(v * 100) / 100;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Seconds an entrance or an exit takes at the clip's edge; `none` takes none. */
function edgeSpan(id: string | undefined): number {
  return !id || id === 'none' ? 0 : motionSpan(id);
}

/** Seconds a gesture needs once started: its length, or the part of a held one that must show. */
function neededSeconds(g: FurGesture): number {
  const len = GESTURE_SECONDS[g];
  return Number.isFinite(len) ? len : HELD_SHOWN_SECONDS;
}

/**
 * The starts at which the gesture plays after the clip's entrance and ends before its exit, or
 * null when the clip has no room for it.
 */
export function gestureWindow(clip: GestureClip, g: FurGesture): GestureWindow | null {
  const from = edgeSpan(clip.entrance);
  const to = clip.duration - edgeSpan(clip.exit) - neededSeconds(g);
  if (to < from - 1e-6) return null;
  return { from: r2(from), to: r2(Math.max(from, to)) };
}

/** Why the gesture cannot be picked for this clip, the most telling first; empty when it can. */
export function gestureBlockers(clip: GestureClip, g: FurGesture): GestureBlocker[] {
  const out: GestureBlocker[] = [];
  if (LIFTING_GESTURES.has(g) && clip.caption.trim()) out.push('bubble');
  if (TURNING_GESTURES.has(g) && clip.prop === 'sign') out.push('sign');
  if (!gestureWindow(clip, g)) out.push('room');
  return out;
}

/**
 * Whether the clip's gesture ended before the clip starts: a one-shot started earlier (a start
 * below 0, the second half of a cut) and over by then. It plays nothing in the clip. A held
 * gesture lasts as long as its clip, so it never is.
 */
export function gestureOverBeforeClip(clip: Pick<GestureClip, 'gesture' | 'gestureAt'>): boolean {
  const g = clip.gesture;
  if (!isFurGesture(g)) return false;
  const len = GESTURE_SECONDS[g];
  return Number.isFinite(len) && (Number(clip.gestureAt) || 0) + len <= 0.001;
}

/** The fields of a clip of the track read to tell whether it goes on with another clip's gesture. */
export type TrackClip = GestureClip & Pick<ScenarioBeat, 'id' | 'start' | 'mascot'>;

const startOf = (c: TrackClip): number => Number(c.start) || 0;

/**
 * The clip of the same creature right after (`side` 1) or right before (-1) this one on the
 * track, by start. The clip itself is told apart by its id: the track may still hold it elsewhere.
 */
function creatureNeighbour(clip: TrackClip, track: readonly TrackClip[], side: 1 | -1): TrackClip | undefined {
  const from = startOf(clip);
  let best: TrackClip | undefined;
  for (const o of track) {
    if (o.id === clip.id || o.mascot !== clip.mascot || (startOf(o) - from) * side <= 0) continue;
    if (!best || (startOf(o) - startOf(best)) * side < 0) best = o;
  }
  return best;
}

/**
 * Whether the next clip of the same creature on the track goes on with this clip's gesture: it
 * plays the same gesture, started before it (a start below 0) and still playing when it starts,
 * as the second half of a cut does. Moving either half keeps it so (dragged, its start set, a
 * gap opened by a trim or closed), as long as they stay in order with no clip of the creature
 * between them.
 */
export function gestureGoesOn(clip: TrackClip, track: readonly TrackClip[]): boolean {
  const g = clip.gesture;
  if (!isFurGesture(g)) return false;
  const next = creatureNeighbour(clip, track, 1);
  if (!next || next.gesture !== g) return false;
  return (Number(next.gestureAt) || 0) < 0 && !gestureOverBeforeClip(next);
}

/**
 * How long a gesture keeps changing once started, the part that shows twice when played again:
 * a one-shot all its length, proud while it swells (`HELD_SHOWN_SECONDS`). Trembling shakes the
 * same way from its first frame on.
 */
function changingSeconds(g: FurGesture): number {
  const len = GESTURE_SECONDS[g];
  if (Number.isFinite(len)) return len;
  return g === 'fier' ? HELD_SHOWN_SECONDS : 0;
}

/**
 * When the clip first shows, in seconds into the montage. The engine shows, on each track, the
 * clip that starts first among those under the playhead: one that starts earlier and is still on
 * hides this one until it ends.
 */
function shownFrom(clip: TrackClip, track: readonly TrackClip[]): number {
  const from = startOf(clip);
  let shown = from;
  for (const o of track) {
    if (o.id !== clip.id && startOf(o) < from) shown = Math.max(shown, startOf(o) + o.duration);
  }
  return shown;
}

/**
 * Whether two pieces of one gesture (`gesturePieces`) show common moments of it, beyond the
 * slack: the second shows again part of what the first showed, whichever comes first. Each moment
 * is in seconds since the gesture started.
 */
function showsAgain(clip: TrackClip, other: TrackClip, track: readonly TrackClip[]): boolean {
  const g = clip.gesture;
  if (!isFurGesture(g)) return false;
  const span = changingSeconds(g);
  // The moments of the gesture a piece shows, from when it first shows to when it or the change ends
  const shown = (c: TrackClip): [number, number] => {
    const at = Number(c.gestureAt) || 0;
    return [Math.max(0, shownFrom(c, track) - startOf(c) - at), Math.min(span, c.duration - at)];
  };
  const [begin, end] = shown(clip);
  const [otherBegin, otherEnd] = shown(other);
  return Math.min(end, otherEnd) - Math.max(begin, otherBegin) > GESTURE_SLACK;
}

/** Whether `next`, the clip of the creature right after `clip`, goes on with its gesture: the same one, started before it (a start below 0). */
function goesOnFrom(clip: TrackClip, next: TrackClip): boolean {
  return next.gesture === clip.gesture && (Number(next.gestureAt) || 0) < 0;
}

/**
 * The pieces of the gesture the clip plays, in order: the clip, and the clips of the creature
 * around it that go on with it one after the other (`goesOnFrom`), as a clip cut several times
 * leaves them. The chain ends at a clip of another gesture or of none, and at one whose gesture
 * starts at 0 or later: that one plays it anew.
 */
function gesturePieces(clip: TrackClip, track: readonly TrackClip[]): TrackClip[] {
  const pieces = [clip];
  for (let o = creatureNeighbour(clip, track, -1); o && goesOnFrom(o, pieces[0]!); o = creatureNeighbour(o, track, -1)) {
    pieces.unshift(o);
  }
  for (let o = creatureNeighbour(clip, track, 1); o && goesOnFrom(pieces[pieces.length - 1]!, o); o = creatureNeighbour(o, track, 1)) {
    pieces.push(o);
  }
  return pieces;
}

/**
 * Whether part of the clip's gesture plays twice: on this clip and again on another piece of the
 * same gesture (`gesturePieces`), before or after it, next to it or not. A cut never does it;
 * moving a piece against another, or setting the start of one gesture, can. A piece whose
 * gesture starts at 0 or later plays it anew, as the person placed it.
 */
export function gesturePlaysTwice(clip: TrackClip, track: readonly TrackClip[]): boolean {
  return gesturePieces(clip, track).some((o) => o !== clip && showsAgain(clip, o, track));
}

/** Whether the gesture still plays when its clip ends and a later clip goes on with it. */
function runsOn(clip: GestureClip, g: FurGesture, at: number, goesOn: boolean): boolean {
  const len = GESTURE_SECONDS[g];
  return goesOn && (!Number.isFinite(len) || at + len > clip.duration + 0.001);
}

/**
 * What is wrong with the clip's own gesture, once the clip changed around it (a line typed, a
 * sign given, a new entrance, a trim). Empty for a clip without a gesture, or with a name the
 * montage does not play. `goesOn` says a later clip goes on with it (`gestureGoesOn`): a gesture
 * cut at the end of its clip then needs no room for its whole length and runs past the clip's
 * end, through an exit only if the clip was given one. A gesture that started before its clip (a
 * start below 0) goes on from the cut the same way. While either plays, it still keeps off the
 * bubble and the sign; a one-shot already over when the clip starts plays nothing in it.
 */
export function gestureIssues(clip: GestureClip, goesOn = false): GestureIssue[] {
  const g = clip.gesture;
  if (!isFurGesture(g) || gestureOverBeforeClip(clip)) return [];
  const at = Number(clip.gestureAt) || 0;
  const len = GESTURE_SECONDS[g];
  const held = !Number.isFinite(len);
  // When it stops, in seconds into the clip: a held one lasts as long as the clip
  const stop = held ? clip.duration : at + len;
  const carried = at < 0;
  const runs = runsOn(clip, g, at, goesOn);
  const out: GestureIssue[] = gestureBlockers(clip, g).filter((b) => b !== 'room');
  // Only a gesture that starts and ends in this clip needs all of its room in it
  if (!carried && !runs && !gestureWindow(clip, g)) return [...out, 'room'];
  const inEnd = edgeSpan(clip.entrance);
  const exitSpan = edgeSpan(clip.exit);
  const outStart = clip.duration - exitSpan;
  const intoEntrance = carried ? Math.min(stop, inEnd) > GESTURE_SLACK : at < inEnd - GESTURE_SLACK;
  let intoExit: boolean;
  if (held) {
    // 0.4 s of it shows before the exit, if it started in the clip and the clip has an exit to reach
    intoExit = !carried && (!runs || exitSpan > 0) && at + HELD_SHOWN_SECONDS > outStart + GESTURE_SLACK;
  } else if (runs) {
    // Still playing when the clip ends: it plays through the whole exit
    intoExit = exitSpan > GESTURE_SLACK;
  } else {
    // A one-shot ends before the exit, and inside the clip itself without slack
    intoExit = stop > outStart + GESTURE_SLACK || stop > clip.duration + 0.001;
  }
  if (intoEntrance || intoExit) out.push('outside');
  return out;
}

/**
 * The fields that put the gesture on the clip, as an import writes them: the start of the
 * gesture it replaces when that still fits, the nearest start that fits otherwise, right after
 * the entrance for a first gesture. Null when a rule keeps it off.
 */
export function placeGesture(clip: GestureClip, g: FurGesture): { gesture: FurGesture; gestureAt: number } | null {
  const win = gestureWindow(clip, g);
  if (!win || gestureBlockers(clip, g).length > 0) return null;
  const at = isFurGesture(clip.gesture) ? clamp(Number(clip.gestureAt) || 0, win.from, win.to) : win.from;
  return { gesture: g, gestureAt: r2(at) };
}

/**
 * After the clip's entrance, exit or length changed: the start of its gesture brought back
 * inside the window when it left it. Empty when nothing has to move. A gesture with no room left
 * stays as it is and its issue shows: a gesture is never dropped behind the person's back. Nor is
 * one going on across a cut, on either side of it (`goesOn`, a start below 0): moved, it would
 * play twice.
 */
export function refitGesture(clip: GestureClip, goesOn = false): Pick<ScenarioBeat, 'gestureAt'> {
  const g = clip.gesture;
  if (!isFurGesture(g)) return {};
  const at = Number(clip.gestureAt) || 0;
  if (at < 0 || runsOn(clip, g, at, goesOn) || !gestureIssues(clip, goesOn).includes('outside')) return {};
  const win = gestureWindow(clip, g);
  return win ? { gestureAt: r2(clamp(at, win.from, win.to)) } : {};
}

/**
 * The clip with refitGesture applied: what the editor writes when a clip's timing changes.
 * `goesOn`: a later clip of the track goes on with its gesture (`gestureGoesOn`).
 */
export function withGestureFitted<C extends GestureClip>(clip: C, goesOn = false): C {
  const fix = refitGesture(clip, goesOn);
  return fix.gestureAt === undefined ? clip : { ...clip, ...fix };
}
