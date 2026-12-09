import { describe, expect, it } from 'vitest';
import type { FxClip, ScenarioBeat, StageClip } from '@mascot-engine';
import { allKeys, copyGroup, deleteGroup, groupStarts, moveGroup, pasteGroup, selKey } from './multiSelect';

function beat(id: string, start: number, duration: number): ScenarioBeat {
  return { id, start, duration } as ScenarioBeat;
}
function fx(id: string, start: number, duration: number): FxClip {
  return { id, fx: 'boom', start, duration };
}
function obj(id: string, start: number, duration: number): StageClip {
  return { id, prop: 'star', start, duration, x: 0, y: 0, scale: 1 } as StageClip;
}

function sample() {
  return {
    tracks: [
      { id: 't1', name: 'V1', clips: [beat('a', 0, 2), beat('b', 2, 2), beat('c', 4, 2)] },
      { id: 't2', name: 'V2', clips: [beat('d', 1, 3)] },
    ],
    fxClips: [fx('f1', 2.5, 1), fx('f2', 6, 1)],
    stageClips: [obj('o1', 3, 2)],
  };
}

describe('several clips chosen at once', () => {
  it('reads the start of each chosen clip, across lanes, and skips a clip that is gone', () => {
    const tl = sample();
    const starts = groupStarts(tl, [selKey('v', 'b'), selKey('fx', 'f1'), selKey('obj', 'o1'), selKey('v', 'gone')]);
    expect([...starts.entries()]).toEqual([
      ['v:b', 2],
      ['fx:f1', 2.5],
      ['obj:o1', 3],
    ]);
  });

  it('moves the group as one, and holds it at 0 when dragged too far left', () => {
    const tl = sample();
    const origin = groupStarts(tl, ['v:b', 'fx:f1', 'v:d']);
    moveGroup(tl, origin, 1.5);
    expect(tl.tracks[0]!.clips.map((c) => c.start)).toEqual([0, 3.5, 4]);
    expect(tl.tracks[1]!.clips[0]!.start).toBe(2.5);
    expect(tl.fxClips.map((c) => c.start)).toEqual([4, 6]);
    // From the same origin, -5 s would put d at -4: the group stops when d reaches 0
    moveGroup(tl, origin, -5);
    expect(tl.tracks[1]!.clips[0]!.start).toBe(0);
    expect(tl.tracks[0]!.clips[1]!.start).toBe(1);
    expect(tl.fxClips[0]!.start).toBe(1.5);
    // Clips outside the group never move
    expect(tl.tracks[0]!.clips[0]!.start).toBe(0);
    expect(tl.stageClips[0]!.start).toBe(3);
  });

  it('deletes the group, keeping one clip on a track that would be left empty', () => {
    const tl = sample();
    const kept = deleteGroup(tl, new Set(['v:a', 'v:c', 'v:d', 'fx:f2', 'obj:o1']));
    expect(tl.tracks[0]!.clips.map((c) => c.id)).toEqual(['b']);
    expect(tl.tracks[1]!.clips.map((c) => c.id)).toEqual(['d']);
    expect(kept).toBe(1);
    expect(tl.fxClips.map((c) => c.id)).toEqual(['f1']);
    expect(tl.stageClips).toEqual([]);
  });

  it('pastes a copy at the playhead keeping the time between the clips and their lanes', () => {
    const tl = sample();
    const group = copyGroup(tl, ['v:b', 'v:d', 'fx:f1'])!;
    // From d (1 s) to b's end (4 s)
    expect(group.span).toBe(3);
    let n = 0;
    const out = pasteGroup(tl, group, 10, (lane) => `${lane}-new${++n}`);
    expect(out.keys).toEqual(['v:v-new1', 'v:v-new2', 'fx:fx-new3']);
    expect(out.beatCopies).toEqual([
      { from: 'b', to: 'v-new1' },
      { from: 'd', to: 'v-new2' },
    ]);
    expect(tl.tracks[0]!.clips.find((c) => c.id === 'v-new1')!.start).toBe(11);
    expect(tl.tracks[1]!.clips.find((c) => c.id === 'v-new2')!.start).toBe(10);
    expect(tl.fxClips.find((c) => c.id === 'fx-new3')!.start).toBe(11.5);
    // The originals are untouched
    expect(tl.tracks[0]!.clips.find((c) => c.id === 'b')!.start).toBe(2);
  });

  it('puts a copied clip on the last track when its own track is gone', () => {
    const tl = sample();
    const group = copyGroup(tl, ['v:d'])!;
    tl.tracks.pop();
    pasteGroup(tl, group, 7, () => 'copy');
    expect(tl.tracks[0]!.clips.at(-1)).toMatchObject({ id: 'copy', start: 7 });
  });

  it('selects every clip of the montage', () => {
    expect(allKeys(sample())).toEqual(['v:a', 'v:b', 'v:c', 'v:d', 'fx:f1', 'fx:f2', 'obj:o1']);
  });
});
