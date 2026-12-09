/**
 * Closing the empty spans of a timeline lane, like a video editor's ripple delete: the clips
 * after a gap slide left by its length, so the montage plays on without a blank. A lane is any
 * list of clips placed by `start` and `duration` (a character track, the FX lane, the stage
 * objects lane). The space after the last clip is not a gap: nothing follows it.
 */
export interface Placed {
  start?: number;
  duration: number;
}

export interface Gap {
  start: number;
  end: number;
}

/** Below this, two clips touch: no gap (the lanes round times to 1/100 s). */
const TOUCH = 0.02;

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function sorted<T extends Placed>(clips: readonly T[]): T[] {
  return [...clips].sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
}

/** The gap the time `t` falls in, or null when `t` is on a clip or after the last one. */
export function gapAt(clips: readonly Placed[], t: number): Gap | null {
  let prevEnd = 0;
  for (const c of sorted(clips)) {
    const s = c.start ?? 0;
    if (t < s) return s - prevEnd > TOUCH && t >= prevEnd - 1e-6 ? { start: round2(prevEnd), end: round2(s) } : null;
    prevEnd = Math.max(prevEnd, s + c.duration);
    if (t < prevEnd) return null;
  }
  return null;
}

/** Every gap of a lane between 0 and its last clip, in time order. */
export function gapsOf(clips: readonly Placed[]): Gap[] {
  const out: Gap[] = [];
  let prevEnd = 0;
  for (const c of sorted(clips)) {
    const s = c.start ?? 0;
    if (s - prevEnd > TOUCH) out.push({ start: round2(prevEnd), end: round2(s) });
    prevEnd = Math.max(prevEnd, s + c.duration);
  }
  return out;
}

/**
 * Where a time lands once the gaps are closed: earlier by every gap that ends before it; a time
 * inside a gap goes to where that gap started (the join).
 */
export function rippleTime(gaps: readonly Gap[], t: number): number {
  let out = t;
  for (const g of gaps) {
    if (t >= g.end - 1e-6) out -= g.end - g.start;
    else if (t > g.start) out -= t - g.start;
  }
  return round2(Math.max(0, out));
}

/**
 * Clips of another lane that follow a character lane's gaps (sync, as in a video editor): each
 * start moves with rippleTime, so an FX or an object stays with the moment it was placed on.
 */
export function rippleFollowers<T extends Placed>(clips: readonly T[], gaps: readonly Gap[]): T[] {
  if (gaps.length === 0) return [...clips];
  return clips.map((c) => {
    const s = c.start ?? 0;
    const next = rippleTime(gaps, s);
    return next === s ? c : { ...c, start: next };
  });
}

/**
 * The gaps no other lane has a clip in. Closing a gap that another lane uses would pile that
 * lane's clips on the join, so such a gap stays (a video editor refuses that ripple too).
 */
export function freeGaps(gaps: readonly Gap[], others: ReadonlyArray<readonly Placed[]>): Gap[] {
  return gaps.filter(
    (g) =>
      !others.some((lane) =>
        lane.some((c) => {
          const s = c.start ?? 0;
          return s < g.end - TOUCH && s + c.duration > g.start + TOUCH;
        })
      )
  );
}
