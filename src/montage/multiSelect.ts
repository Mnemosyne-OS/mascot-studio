/**
 * Several clips of the montage chosen at once (Ctrl+click), across lanes: character clips, FX and
 * stage objects. A selected clip is named by a key, `v:<id>`, `fx:<id>` or `obj:<id>`. The group
 * moves, goes, copies and pastes as one, keeping the time between its clips.
 */
import type { FxClip, NormalizedTimeline, ScenarioBeat, StageClip } from '@mascot-engine';

export type SelKey = string;
export type SelLane = 'v' | 'fx' | 'obj';

export function selKey(lane: SelLane, id: string): SelKey {
  return `${lane}:${id}`;
}

function parseKey(key: SelKey): { lane: SelLane; id: string } | null {
  const i = key.indexOf(':');
  const lane = key.slice(0, i);
  if (lane !== 'v' && lane !== 'fx' && lane !== 'obj') return null;
  return { lane, id: key.slice(i + 1) };
}

type Timeline = Pick<NormalizedTimeline, 'tracks' | 'fxClips' | 'stageClips'>;

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

/** The start of every selected clip that still exists. */
export function groupStarts(tl: Timeline, keys: Iterable<SelKey>): Map<SelKey, number> {
  const out = new Map<SelKey, number>();
  for (const key of keys) {
    const k = parseKey(key);
    if (!k) continue;
    if (k.lane === 'v') {
      for (const tr of tl.tracks) {
        const c = tr.clips.find((x) => x.id === k.id);
        if (c) out.set(key, c.start ?? 0);
      }
    } else {
      const c = (k.lane === 'fx' ? tl.fxClips : tl.stageClips).find((x) => x.id === k.id);
      if (c) out.set(key, c.start);
    }
  }
  return out;
}

/**
 * Every selected clip at its original start plus `delta` seconds. The group never goes before 0:
 * the delta is held at the earliest clip.
 */
export function moveGroup(tl: Timeline, origin: ReadonlyMap<SelKey, number>, delta: number): void {
  if (origin.size === 0) return;
  const d = round1(Math.max(delta, -Math.min(...origin.values())));
  const at = (lane: SelLane, id: string): number | undefined => {
    const s = origin.get(selKey(lane, id));
    return s === undefined ? undefined : Math.max(0, round1(s + d));
  };
  for (const tr of tl.tracks) {
    tr.clips = tr.clips.map((c) => {
      const s = at('v', c.id);
      return s === undefined ? c : { ...c, start: s };
    });
  }
  tl.fxClips = tl.fxClips.map((c) => {
    const s = at('fx', c.id);
    return s === undefined ? c : { ...c, start: s };
  });
  tl.stageClips = tl.stageClips.map((c) => {
    const s = at('obj', c.id);
    return s === undefined ? c : { ...c, start: s };
  });
}

/**
 * Removes the selected clips. A character track keeps one clip (a track is never empty): when
 * all of its clips are selected, its first one stays. Returns how many clips stayed that way.
 */
export function deleteGroup(tl: Timeline, keys: ReadonlySet<SelKey>): number {
  let kept = 0;
  for (const tr of tl.tracks) {
    const left = tr.clips.filter((c) => !keys.has(selKey('v', c.id)));
    if (left.length === 0 && tr.clips.length > 0) {
      tr.clips = [tr.clips[0]!];
      kept += 1;
    } else tr.clips = left;
  }
  tl.fxClips = tl.fxClips.filter((c) => !keys.has(selKey('fx', c.id)));
  tl.stageClips = tl.stageClips.filter((c) => !keys.has(selKey('obj', c.id)));
  return kept;
}

/** A copied group: each clip with its lane and its time after the group's first clip. */
export interface ClipGroup {
  beats: Array<{ trackIdx: number; offset: number; beat: ScenarioBeat }>;
  fx: Array<{ offset: number; fx: FxClip }>;
  stage: Array<{ offset: number; stage: StageClip }>;
  /** From the first clip's start to the last clip's end, seconds. */
  span: number;
}

export function copyGroup(tl: Timeline, keys: Iterable<SelKey>): ClipGroup | null {
  const starts = groupStarts(tl, keys);
  if (starts.size === 0) return null;
  const origin = Math.min(...starts.values());
  const group: ClipGroup = { beats: [], fx: [], stage: [], span: 0 };
  let end = origin;
  tl.tracks.forEach((tr, trackIdx) => {
    for (const c of tr.clips) {
      if (!starts.has(selKey('v', c.id))) continue;
      group.beats.push({ trackIdx, offset: round1((c.start ?? 0) - origin), beat: { ...c } });
      end = Math.max(end, (c.start ?? 0) + c.duration);
    }
  });
  for (const c of tl.fxClips) {
    if (!starts.has(selKey('fx', c.id))) continue;
    group.fx.push({ offset: round1(c.start - origin), fx: { ...c } });
    end = Math.max(end, c.start + c.duration);
  }
  for (const c of tl.stageClips) {
    if (!starts.has(selKey('obj', c.id))) continue;
    group.stage.push({ offset: round1(c.start - origin), stage: { ...c } });
    end = Math.max(end, c.start + c.duration);
  }
  group.span = round1(end - origin);
  return group;
}

/**
 * Puts a copy of the group at time `at`, each clip on its lane (a character clip on its track, or
 * the last track when that one is gone). Returns the new clips' keys and, for character clips,
 * which clip each copies (its voice goes with it).
 */
export function pasteGroup(
  tl: Timeline,
  group: ClipGroup,
  at: number,
  newId: (lane: SelLane) => string
): { keys: SelKey[]; beatCopies: Array<{ from: string; to: string }> } {
  const keys: SelKey[] = [];
  const beatCopies: Array<{ from: string; to: string }> = [];
  const base = Math.max(0, round1(at));
  for (const item of group.beats) {
    const tr = tl.tracks[Math.min(item.trackIdx, tl.tracks.length - 1)];
    if (!tr) continue;
    const id = newId('v');
    tr.clips = [...tr.clips, { ...item.beat, id, start: round1(base + item.offset) }].sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
    keys.push(selKey('v', id));
    beatCopies.push({ from: item.beat.id, to: id });
  }
  for (const item of group.fx) {
    const id = newId('fx');
    tl.fxClips = [...tl.fxClips, { ...item.fx, id, start: round1(base + item.offset) }];
    keys.push(selKey('fx', id));
  }
  for (const item of group.stage) {
    const id = newId('obj');
    tl.stageClips = [...tl.stageClips, { ...item.stage, id, start: round1(base + item.offset) }];
    keys.push(selKey('obj', id));
  }
  return { keys, beatCopies };
}

/** Every clip of the montage (Ctrl+A). */
export function allKeys(tl: Timeline): SelKey[] {
  return [
    ...tl.tracks.flatMap((tr) => tr.clips.map((c) => selKey('v', c.id))),
    ...tl.fxClips.map((c) => selKey('fx', c.id)),
    ...tl.stageClips.map((c) => selKey('obj', c.id)),
  ];
}
