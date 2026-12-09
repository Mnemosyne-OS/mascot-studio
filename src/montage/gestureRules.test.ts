// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { computeEntrance, computeExit, ENTRANCE_IDS, EXIT_IDS, evaluateScene, normalizeBeat, splitTimelineBeatAt, type ScenarioBeat } from '@mascot-engine';
import { FUR_GESTURES, GESTURE_SECONDS, gestureMotion, isFurGesture, type FurGesture } from './furGestures';
import {
  GESTURE_SLACK,
  gestureBlockers,
  gestureGoesOn,
  gestureIssues,
  gestureOverBeforeClip,
  gesturePlaysTwice,
  gestureWindow,
  LIFTING_GESTURES,
  placeGesture,
  refitGesture,
  TURNING_GESTURES,
  withGestureFitted,
} from './gestureRules';

/** A fur creature's clip as the editor holds it (normalized like an import). */
function clip(raw: Partial<ScenarioBeat> & { duration: number }): ScenarioBeat {
  return normalizeBeat({ mascot: 'cast:chubi', entrance: 'none', exit: 'none', ...raw }, 0, 0);
}

/** The step the oracle plays a montage at, in seconds. */
const DT = 0.01;

/** How long a gesture keeps changing: a one-shot all its length, proud while it swells (0.4 s). */
const changing = (g: FurGesture): number => (Number.isFinite(GESTURE_SECONDS[g]) ? GESTURE_SECONDS[g] : g === 'fier' ? 0.4 : 0);

/**
 * The oracle for a gesture played twice: the track played frame by frame through the engine
 * (`evaluateScene`), the moments of its gesture each clip shows recorded (seconds since the gesture
 * started). The pieces of one gesture are clips of a creature in a row, each later one going on
 * with it (the same gesture, a start below 0); two pieces play part of it twice when they show
 * common moments beyond the slack. The ids of both are returned.
 */
function playedTwice(track: ScenarioBeat[]): Set<string> {
  const film = { loop: false, tracks: [{ id: 'v1', name: 'V1', clips: track }] };
  const total = Math.max(...track.map((c) => (c.start ?? 0) + c.duration));
  const shown = new Map<string, Set<number>>();
  for (let i = 0; i * DT <= total + 1e-9; i++) {
    const actor = evaluateScene(film, i * DT, { loop: false }).activeActors[0];
    const g = actor?.spec.gesture;
    if (!actor || !isFurGesture(g)) continue;
    const p = actor.localT - (Number(actor.spec.gestureAt) || 0);
    if (p < -1e-9 || p >= changing(g) - 1e-9) continue;
    const mine = shown.get(actor.clip.id) ?? new Set<number>();
    shown.set(actor.clip.id, mine.add(Math.round(p / DT)));
  }
  const sorted = [...track].sort((x, y) => (x.start ?? 0) - (y.start ?? 0));
  const chains: ScenarioBeat[][] = [];
  sorted.forEach((c, i) => {
    const prev = sorted.slice(0, i).reverse().find((o) => o.mascot === c.mascot);
    const chain = chains.find((ch) => ch[ch.length - 1] === prev);
    if (prev && chain && prev.gesture === c.gesture && (Number(c.gestureAt) || 0) < 0) chain.push(c);
    else chains.push([c]);
  });
  const out = new Set<string>();
  for (const chain of chains) {
    chain.forEach((c, i) => {
      const mine = shown.get(c.id) ?? new Set<number>();
      for (const o of chain.slice(i + 1)) {
        const common = [...(shown.get(o.id) ?? [])].filter((m) => mine.has(m)).length;
        if (common * DT > GESTURE_SLACK) out.add(c.id).add(o.id);
      }
    });
  }
  return out;
}

/** Past the float noise of a sum of tenths (1.7 + 1.6 is 3.3000000000000003). */
const EPS = 1e-9;

const atRest = (m: { dx: number; dy: number; sx: number; sy: number; alpha: number; rot: number }) =>
  m.dx === 0 && m.dy === 0 && m.sx === 1 && m.sy === 1 && m.alpha === 1 && m.rot === 0;

describe('where a gesture goes in a fur clip', () => {
  it('names the gestures that lift the body and the ones that turn it', () => {
    expect([...LIFTING_GESTURES].sort()).toEqual(['avance', 'danse', 'fier', 'rebond', 'recule', 'salto', 'saut', 'toupie', 'trepigne', 'vrille']);
    expect([...TURNING_GESTURES].sort()).toEqual(['danse', 'salto', 'toupie', 'tourne', 'vrille']);
  });

  it('plays after the entrance and ends before the exit, at the spans the engine draws', () => {
    expect(gestureWindow(clip({ duration: 2.5 }), 'saut')).toEqual({ from: 0, to: 1.6 });
    expect(gestureWindow(clip({ duration: 3, entrance: 'fromBack', exit: 'toBack' }), 'saut')).toEqual({ from: 0.8, to: 1.3 });
    expect(gestureWindow(clip({ duration: 3, entrance: 'spinIn', exit: 'spinOut' }), 'saut')).toEqual({ from: 0.7, to: 1.4 });
    // A clip with no entrance named pops in, like every clip the editor makes
    expect(normalizeBeat({ duration: 2 }).entrance).toBe('pop');
    expect(gestureWindow(normalizeBeat({ duration: 2 }), 'saut')?.from).toBe(0.45);
    // Each entrance is still moving just before the window opens, and done when it opens; each
    // exit has not started when the gesture that starts last ends
    for (const entrance of ENTRANCE_IDS.filter((id) => id !== 'none')) {
      const from = gestureWindow(clip({ duration: 4, entrance }), 'hoche')!.from;
      expect(atRest(computeEntrance(entrance, from + EPS)), entrance).toBe(true);
      expect(atRest(computeEntrance(entrance, from - 0.03)), entrance).toBe(false);
    }
    for (const exit of EXIT_IDS.filter((id) => id !== 'none')) {
      const end = gestureWindow(clip({ duration: 4, exit }), 'hoche')!.to + GESTURE_SECONDS.hoche;
      expect(atRest(computeExit(exit, 4 - end + EPS)), exit).toBe(true);
      expect(atRest(computeExit(exit, 4 - end - 0.03)), exit).toBe(false);
    }
  });

  it('places only the start of a held gesture, which lasts until the clip ends', () => {
    expect(gestureWindow(clip({ duration: 2 }), 'fier')).toEqual({ from: 0, to: 1.6 });
    expect(gestureWindow(clip({ duration: 2.4, entrance: 'fromBack', exit: 'toBack' }), 'tremble')).toEqual({ from: 0.8, to: 1.2 });
  });

  it('finds no room when the gesture is longer than what the entrance and the exit leave', () => {
    expect(gestureWindow(clip({ duration: 2.5, entrance: 'fromBack' }), 'danse')).toBeNull();
    expect(gestureBlockers(clip({ duration: 2.5, entrance: 'fromBack' }), 'danse')).toEqual(['room']);
    // Exactly the room it needs is enough, a tenth less is not
    expect(gestureWindow(clip({ duration: 2.3, entrance: 'spinIn', exit: 'spinOut' }), 'saut')).toEqual({ from: 0.7, to: 0.7 });
    expect(gestureWindow(clip({ duration: 2.2, entrance: 'spinIn', exit: 'spinOut' }), 'saut')).toBeNull();
  });

  it('keeps a gesture that lifts the body off a clip that speaks, and a turning one from under a sign', () => {
    const speaks = clip({ duration: 3, caption: 'Salut !' });
    for (const g of FUR_GESTURES) {
      expect(gestureBlockers(speaks, g).includes('bubble'), g).toBe(LIFTING_GESTURES.has(g));
    }
    const holdsSign = clip({ duration: 3, prop: 'sign', signText: 'ANIME' });
    for (const g of FUR_GESTURES) {
      expect(gestureBlockers(holdsSign, g).includes('sign'), g).toBe(TURNING_GESTURES.has(g));
    }
    // A sign is the prop, not its text: every clip has a text ready, LOCAL by default
    expect(clip({ duration: 3 }).signText).toBe('LOCAL');
    expect(gestureBlockers(clip({ duration: 3 }), 'salto')).toEqual([]);
    // A line of spaces says nothing
    expect(gestureBlockers(clip({ duration: 3, caption: '   ' }), 'saut')).toEqual([]);
  });

  it("says what went wrong with a clip's gesture once the clip changed around it", () => {
    const base = clip({ duration: 2.5, gesture: 'saut', gestureAt: 0.5 });
    expect(gestureIssues(base)).toEqual([]);
    expect(gestureIssues({ ...base, caption: 'Coucou' })).toEqual(['bubble']);
    expect(gestureIssues({ ...base, gesture: 'salto', prop: 'sign' })).toEqual(['sign']);
    // A new entrance covers its start; a trim leaves it no room
    expect(gestureIssues({ ...base, entrance: 'fromBack' })).toEqual(['outside']);
    expect(gestureIssues({ ...base, duration: 1.2, entrance: 'fromBack' })).toEqual(['room']);
    // Running past the end of the clip, with no exit
    expect(gestureIssues({ ...base, gestureAt: 1.7 })).toEqual(['outside']);
    // Nothing to say about a clip without a gesture, or with one the montage does not play
    expect(gestureIssues(clip({ duration: 2.5, caption: 'Coucou' }))).toEqual([]);
    expect(gestureIssues(clip({ duration: 2.5, gesture: 'moonwalk' }))).toEqual([]);
  });

  it('passes every gesture of the 3D demo film, checked by the generator it was made with', () => {
    // From mascotstudio-en-3d.json (34.2 s, 25 clips with a gesture): duration, entrance, exit,
    // speaks, holds a sign, gesture, start
    const film: Array<[number, string, string, 0 | 1, 0 | 1, FurGesture, number]> = [
      [2.2, 'none', 'none', 1, 0, 'tourne', 0.1],
      [2, 'none', 'toBack', 0, 0, 'salto', 0],
      [2, 'fromBack', 'none', 0, 0, 'salto', 0.8],
      [2.7, 'fromBack', 'none', 1, 1, 'regarde', 0.8],
      [2.6, 'none', 'toBack', 1, 1, 'hoche', 0.2],
      [3.6, 'fromBack', 'toBack', 0, 1, 'fier', 1.1],
      [1.8, 'spinIn', 'none', 0, 0, 'saut', 0.8],
      [1.9, 'none', 'spinOut', 0, 0, 'toupie', 0.1],
      [2.6, 'fromBack', 'none', 1, 1, 'regarde', 0.8],
      [2.9, 'none', 'toBack', 1, 1, 'hoche', 0.2],
      [3.6, 'spinIn', 'spinOut', 0, 0, 'danse', 0.75],
      [4, 'fromBack', 'toBack', 0, 1, 'rebond', 1],
      [2, 'spinIn', 'none', 0, 0, 'trepigne', 0.75],
      [1.9, 'none', 'toBack', 0, 0, 'vrille', 0],
      [1.9, 'fromBack', 'none', 1, 0, 'tourne', 0.85],
      [2.4, 'spinIn', 'none', 0, 0, 'avance', 0.8],
      [2, 'none', 'spinOut', 0, 0, 'recule', 0],
      [2.4, 'fromBack', 'none', 1, 1, 'hoche', 0.8],
      [2.3, 'none', 'none', 1, 1, 'hoche', 0.6],
      [3.8, 'fromBack', 'toBack', 0, 1, 'saut', 1.2],
      [1.9, 'spinIn', 'none', 0, 0, 'toupie', 0.75],
      [2.6, 'fromBack', 'none', 1, 1, 'hoche', 0.8],
      [1.8, 'none', 'none', 1, 1, 'regarde', 0],
      [3.4, 'none', 'toBack', 1, 1, 'hoche', 0.9],
      [2, 'fromBack', 'none', 0, 0, 'vrille', 0.85],
    ];
    for (const [duration, entrance, exit, speaks, sign, gesture, gestureAt] of film) {
      const c = clip({ duration, entrance, exit, caption: speaks ? 'Une réplique' : '', ...(sign ? { prop: 'sign', signText: 'CRÉE' } : {}), gesture, gestureAt });
      expect(gestureIssues(c), `${gesture} at ${gestureAt} on ${duration} s`).toEqual([]);
    }
    // Played as one creature's clips in a row, two nods in a row included: none plays twice
    let start = 0;
    const track = film.map(([duration, entrance, exit, , , gesture, gestureAt], i) => {
      const c = { ...clip({ duration, entrance, exit, gesture, gestureAt }), id: `f${i}`, start };
      start += duration;
      return c;
    });
    expect(track.filter((c) => gesturePlaysTwice(c, track)).map((c) => c.id)).toEqual([]);
    expect([...playedTwice(track)]).toEqual([]);
  });
});

describe('picking a gesture in the editor', () => {
  it('starts a first gesture right after the entrance', () => {
    expect(placeGesture(clip({ duration: 3, entrance: 'fromBack' }), 'saut')).toEqual({ gesture: 'saut', gestureAt: 0.8 });
    expect(placeGesture(clip({ duration: 3 }), 'tourne')).toEqual({ gesture: 'tourne', gestureAt: 0 });
  });

  it('keeps the start of the gesture it replaces when it still fits, and brings it inside otherwise', () => {
    const c = clip({ duration: 3, gesture: 'hoche', gestureAt: 1.2 });
    expect(placeGesture(c, 'saut')).toEqual({ gesture: 'saut', gestureAt: 1.2 });
    // A dance of 2.1 s fits only up to 0.9 s on a 3 s clip
    expect(placeGesture(c, 'danse')).toEqual({ gesture: 'danse', gestureAt: 0.9 });
  });

  it('refuses a gesture a rule keeps off', () => {
    expect(placeGesture(clip({ duration: 3, caption: 'Salut' }), 'saut')).toBeNull();
    expect(placeGesture(clip({ duration: 3, prop: 'sign' }), 'toupie')).toBeNull();
    expect(placeGesture(clip({ duration: 1.5, entrance: 'fromBack' }), 'danse')).toBeNull();
    // What the rules allow on a clip that speaks and holds a sign: in place, without turning
    const both = clip({ duration: 3, caption: 'Salut', prop: 'sign' });
    expect(FUR_GESTURES.filter((g) => placeGesture(both, g))).toEqual(['hoche', 'non', 'tremble', 'regarde']);
  });
});

describe('a new entrance or exit around a gesture', () => {
  it('moves the gesture out of the new entrance or exit when there is room', () => {
    const c = clip({ duration: 3, gesture: 'saut', gestureAt: 0.2 });
    expect(refitGesture({ ...c, entrance: 'fromBack' })).toEqual({ gestureAt: 0.8 });
    expect(refitGesture({ ...c, gestureAt: 1.9, exit: 'spinOut' })).toEqual({ gestureAt: 1.4 });
  });

  it('leaves a gesture that still fits where it is, slack included', () => {
    const c = clip({ duration: 3, entrance: 'spinIn', gesture: 'saut', gestureAt: 0.67 });
    expect(gestureIssues(c)).toEqual([]);
    expect(refitGesture(c)).toEqual({});
    expect(refitGesture(clip({ duration: 3 }))).toEqual({});
  });

  it('keeps a gesture with no room left where it is, its issue showing', () => {
    const c = clip({ duration: 1.5, entrance: 'fromBack', gesture: 'danse', gestureAt: 0.2 });
    expect(refitGesture(c)).toEqual({});
    expect(gestureIssues(c)).toEqual(['room']);
    expect(withGestureFitted(c)).toBe(c);
  });

  it('gives the clip back with its gesture moved, its other fields untouched', () => {
    const c = clip({ duration: 3, caption: 'Coucou', gesture: 'hoche', gestureAt: 1.2 });
    const trimmed = withGestureFitted({ ...c, duration: 2.4 });
    expect(trimmed).toEqual({ ...c, duration: 2.4, gestureAt: 0.8 });
    expect(withGestureFitted(c)).toBe(c);
  });
});

describe('a gesture that goes on across a cut', () => {
  /** The two halves of a fur creature's clip cut `at` seconds in, as the editor's cut makes them. */
  function cut(raw: Partial<ScenarioBeat> & { duration: number }, at: number): [ScenarioBeat, ScenarioBeat] {
    const res = splitTimelineBeatAt([{ mascot: 'cast:chubi', entrance: 'none', exit: 'none', ...raw }], at);
    if (!res) throw new Error(`no cut at ${at} s`);
    const [first, second] = res.timeline.tracks[0].clips;
    return [first, second];
  }

  it('leaves the second half nothing to say, also when it is shorter than a whole gesture', () => {
    // A salto (1.2 s) from 0.5 s, cut at 1 s: the second half goes on with its last 0.7 s
    const [, second] = cut({ duration: 3, gesture: 'salto', gestureAt: 0.5 }, 1);
    expect(second.gestureAt).toBe(-0.5);
    expect(gestureIssues(second)).toEqual([]);
    // From 0.3 s on a 2 s clip cut at 1 s: a second half of 1 s, where a whole salto has no room
    const [, short] = cut({ duration: 2, gesture: 'salto', gestureAt: 0.3 }, 1);
    expect(short.duration).toBe(1);
    expect(gestureWindow(short, 'salto')).toBeNull();
    expect(gestureIssues(short)).toEqual([]);
    // Cut at the playhead, between two tenths (the cut lands on 1.3 s): a salto that ended flush
    // with the clip ends flush with the second half, float noise and all
    const [, flush] = cut({ duration: 2.3, gesture: 'salto', gestureAt: 1.1 }, 1.2655);
    expect([flush.duration, flush.gestureAt]).toEqual([1, -0.2]);
    expect(gestureIssues(flush)).toEqual([]);
  });

  it('keeps it where it is when the second half is trimmed or given an entrance, its issue showing', () => {
    const [, second] = cut({ duration: 3, gesture: 'salto', gestureAt: 0.5 }, 1);
    // Trimmed to 1.2 s, what is left of it still fits: nothing moves, nothing to say
    const trimmed = withGestureFitted({ ...second, duration: 1.2 });
    expect(trimmed.gestureAt).toBe(-0.5);
    expect(gestureIssues(trimmed)).toEqual([]);
    // Trimmed shorter than what is left of it, or given an entrance it still plays into: the issue
    // shows and the gesture stays, never played again from its start
    const cutShort: ScenarioBeat = { ...second, duration: 0.5 };
    expect(gestureIssues(cutShort)).toEqual(['outside']);
    expect(withGestureFitted(cutShort)).toBe(cutShort);
    const entered: ScenarioBeat = { ...second, entrance: 'fromBack' };
    expect(gestureIssues(entered)).toEqual(['outside']);
    expect(withGestureFitted(entered)).toBe(entered);
  });

  it('still keeps it off the bubble and the sign while it plays, and says nothing once it is over', () => {
    const [, second] = cut({ duration: 3, gesture: 'salto', gestureAt: 0.5 }, 1);
    expect(gestureIssues({ ...second, caption: 'Coucou' })).toEqual(['bubble']);
    expect(gestureIssues({ ...second, prop: 'sign' })).toEqual(['sign']);
    // A jump (0.9 s) from 0.2 s, cut at 2 s: over before the second half starts, it plays nothing there
    const [, after] = cut({ duration: 3, gesture: 'saut', gestureAt: 0.2 }, 2);
    expect(after.gestureAt).toBe(-1.8);
    expect(gestureIssues({ ...after, caption: 'Coucou', entrance: 'fromBack' })).toEqual([]);
  });

  it('goes on with a held stance to the end of the second half, its exit included', () => {
    const [, proud] = cut({ duration: 3, gesture: 'fier', gestureAt: 0 }, 2);
    expect(proud.gestureAt).toBe(-2);
    expect(gestureIssues(proud)).toEqual([]);
    expect(gestureIssues({ ...proud, exit: 'toBack' })).toEqual([]);
    expect(gestureIssues({ ...proud, caption: 'Coucou' })).toEqual(['bubble']);
    expect(gestureIssues({ ...proud, entrance: 'pop' })).toEqual(['outside']);
  });

  it('lets the first half end while its gesture still plays, the next clip going on with it', () => {
    // A flip (1.2 s) from 1.5 s on a 4 s clip, cut at 2 s: judged alone it runs past its end
    const [first, second] = cut({ duration: 4, gesture: 'salto', gestureAt: 1.5 }, 2);
    expect(gestureGoesOn(first, [first, second])).toBe(true);
    expect(gestureIssues(first)).toEqual(['outside']);
    expect(gestureIssues(first, true)).toEqual([]);
    // Cut before a whole flip fits after the entrance: no room alone, none needed
    const [early, rest] = cut({ duration: 3, entrance: 'pop', gesture: 'salto', gestureAt: 0.5 }, 1);
    expect(gestureIssues(early)).toEqual(['room']);
    expect(gestureIssues(early, gestureGoesOn(early, [early, rest]))).toEqual([]);
    // A held stance cut 0.3 s in: the next clip shows the rest of it
    const [proudStart, proudRest] = cut({ duration: 3, gesture: 'fier', gestureAt: 0 }, 0.3);
    expect(gestureIssues(proudStart)).toEqual(['room']);
    expect(gestureIssues(proudStart, gestureGoesOn(proudStart, [proudStart, proudRest]))).toEqual([]);
    // A piece cut on both sides carries the flip on to the last one
    const [middle, last] = cut(second, 2.5);
    expect(gestureIssues(middle)).toEqual(['outside']);
    expect(gestureIssues(middle, gestureGoesOn(middle, [first, middle, last]))).toEqual([]);
  });

  it("keeps the first half's gesture where it is when that half is trimmed or given an exit", () => {
    const [first, second] = cut({ duration: 4, gesture: 'salto', gestureAt: 1.5 }, 2);
    // Trimmed to 1.8 s, a gap opening before the second half: the same flip, nothing moves. Alone,
    // it would move inside to play whole, and its end would play again in the second half
    const trimmed = { ...first, duration: 1.8 };
    expect(gestureGoesOn(trimmed, [trimmed, second])).toBe(true);
    expect(withGestureFitted(trimmed, true)).toBe(trimmed);
    expect(withGestureFitted(trimmed).gestureAt).toBe(0.6);
    // Given an exit, it plays through it: the issue shows, the flip stays
    const leaving: ScenarioBeat = { ...first, exit: 'toBack' };
    expect(gestureIssues(leaving, true)).toEqual(['outside']);
    expect(withGestureFitted(leaving, true)).toBe(leaving);
    // A flip over before the cut still moves out of an exit, the second half playing none of it
    const [done] = cut({ duration: 4, gesture: 'salto', gestureAt: 0.3 }, 2);
    expect(withGestureFitted({ ...done, exit: 'toBack' }, true).gestureAt).toBe(0);
  });

  it('goes on with the next clip of the creature, wherever either half was moved on the track', () => {
    const [first, second] = cut({ duration: 4, gesture: 'salto', gestureAt: 1.5 }, 2);
    // The second half moved later, or back against the first half once that one was trimmed
    expect(gestureGoesOn(first, [first, { ...second, start: 2.5 }])).toBe(true);
    const trimmed = { ...first, duration: 1.8 };
    expect(gestureGoesOn(trimmed, [trimmed, { ...second, start: 1.8 }])).toBe(true);
    // Another creature's clip between them changes nothing; one of the same creature ends it
    const other = { ...clip({ duration: 0.5 }), id: 'other', mascot: 'cast:one', start: 2.2 };
    expect(gestureGoesOn(first, [first, other, { ...second, start: 2.7 }])).toBe(true);
    const same = { ...clip({ duration: 0.5 }), id: 'same', start: 2.2 };
    expect(gestureGoesOn(first, [first, same, { ...second, start: 2.7 }])).toBe(false);
    // Swapped, the second half plays before the first: nothing goes on
    const last = { ...first, start: 5 };
    expect(gestureGoesOn(last, [last, second])).toBe(false);
  });

  it('goes on only while the next clip still plays the same gesture of the same creature', () => {
    const [first, second] = cut({ duration: 4, gesture: 'salto', gestureAt: 1.5 }, 2);
    // The second half given another gesture or creature, or a flip of its own
    expect(gestureGoesOn(first, [first, { ...second, gesture: 'vrille' }])).toBe(false);
    expect(gestureGoesOn(first, [first, { ...second, mascot: 'cast:one' }])).toBe(false);
    expect(gestureGoesOn(first, [first, { ...second, gestureAt: 0 }])).toBe(false);
    // A flip over before the cut, the first half then trimmed into it: the second half plays none
    // of it, so the first half is judged alone and its flip moves inside
    const [done, rest] = cut({ duration: 4, gesture: 'salto', gestureAt: 0.3 }, 2);
    const short = { ...done, duration: 1.2 };
    expect(gestureGoesOn(short, [short, rest])).toBe(false);
    expect(withGestureFitted(short, gestureGoesOn(short, [short, rest])).gestureAt).toBe(0);
    // A clip before it never goes on with it, nor does a clip without a gesture, nor the clip
    // itself moved earlier while the track still holds it where it was
    expect(gestureGoesOn(second, [first, second])).toBe(false);
    expect(gestureGoesOn(clip({ duration: 2 }), [first, second])).toBe(false);
    expect(gestureGoesOn({ ...second, start: 1 }, [first, second])).toBe(false);
  });

  it('tells a one-shot over before the second half starts, which the cut leaves off that half', () => {
    // A jump (0.9 s) from 0.2 s, cut at 2 s: over 0.9 s before the second half starts
    const [, after] = cut({ duration: 3, gesture: 'saut', gestureAt: 0.2 }, 2);
    expect(gestureOverBeforeClip(after)).toBe(true);
    // A flip ending flush with the cut is over too; one still playing, or a held stance, is not
    const [, flush] = cut({ duration: 3, gesture: 'salto', gestureAt: 0.8 }, 2);
    expect(flush.gestureAt).toBe(-1.2);
    expect(gestureOverBeforeClip(flush)).toBe(true);
    const [, under] = cut({ duration: 3, gesture: 'salto', gestureAt: 0.9 }, 2);
    expect(gestureOverBeforeClip(under)).toBe(false);
    const [, proud] = cut({ duration: 3, gesture: 'fier', gestureAt: 0 }, 2);
    expect(gestureOverBeforeClip(proud)).toBe(false);
    expect(gestureOverBeforeClip(clip({ duration: 2 }))).toBe(false);
    expect(gestureOverBeforeClip(clip({ duration: 2, gesture: 'saut', gestureAt: 0 }))).toBe(false);
  });
});

describe('part of a gesture played twice across a cut', () => {
  /** The two halves of a fur creature's clip cut `at` seconds in, named `a` and `b`. */
  function halves(raw: Partial<ScenarioBeat> & { duration: number }, at: number): [ScenarioBeat, ScenarioBeat] {
    const res = splitTimelineBeatAt([{ mascot: 'cast:chubi', entrance: 'none', exit: 'none', ...raw }], at);
    if (!res) throw new Error(`no cut at ${at} s`);
    const [a, b] = res.timeline.tracks[0].clips;
    return [
      { ...a, id: 'a' },
      { ...b, id: 'b' },
    ];
  }

  /** The three pieces of a fur creature's clip cut `at`, then `then` seconds in, named `a`, `b`, `c`. */
  function thirds(raw: Partial<ScenarioBeat> & { duration: number }, at: number, then: number): [ScenarioBeat, ScenarioBeat, ScenarioBeat] {
    const once = splitTimelineBeatAt([{ mascot: 'cast:chubi', entrance: 'none', exit: 'none', ...raw }], at);
    const again = once && splitTimelineBeatAt(once.timeline, then);
    if (!again) throw new Error(`no cuts at ${at} and ${then} s`);
    const [a, b, c] = again.timeline.tracks[0].clips;
    return [
      { ...a, id: 'a' },
      { ...b, id: 'b' },
      { ...c, id: 'c' },
    ];
  }

  it('reads the proud swell and the trembling from the moves the stage draws', () => {
    // Proud swells for 0.4 s, then holds still; trembling shakes the same way from its first frame
    expect(gestureMotion('fier', 0.2)).not.toEqual(gestureMotion('fier', 0.4));
    expect(gestureMotion('fier', 0.4)).toEqual(gestureMotion('fier', 3));
    const period = (Math.PI * 2) / 50;
    expect(gestureMotion('tremble', 0.1 + period).dx).toBeCloseTo(gestureMotion('tremble', 0.1).dx, 9);
  });

  it('agrees with the engine on every way the pieces of a cut flip can be moved', () => {
    // A flip (1.2 s) from 1.5 s on a 4 s clip, cut at 2 s: 0.5 s of it on each side of the cut
    const [a, b] = halves({ duration: 4, gesture: 'salto', gestureAt: 1.5 }, 2);
    const other = { ...clip({ duration: 0.5 }), id: 'z', mascot: 'cast:one', start: 2 };
    const [pa, pb] = halves({ duration: 3, gesture: 'fier', gestureAt: 0 }, 2);
    const [ta, tb] = halves({ duration: 3, gesture: 'tremble', gestureAt: 0 }, 2);
    // The same flip on a 6 s clip cut again at 2.5 s: 0.5 s of it in the middle piece
    const [x, y, z] = thirds({ duration: 6, gesture: 'salto', gestureAt: 1.5 }, 2, 2.5);
    // Each case: the track, then the clips that play part of the flip twice
    const scenarios: Array<[string, ScenarioBeat[], string[]]> = [
      ['just cut', [a, b], []],
      ['the first half lengthened over the second', [{ ...a, duration: 2.6 }, b], []],
      ['the first half trimmed, a gap before the second', [{ ...a, duration: 1.8 }, b], []],
      ['the gap closed', [{ ...a, duration: 1.8 }, { ...b, start: 1.8 }], []],
      ['the second half later, another creature between', [a, other, { ...b, start: 2.5 }], []],
      ['the second half given a flip of its own', [a, { ...b, gestureAt: 0 }], []],
      ['the second half given another gesture', [a, { ...b, gesture: 'vrille', gestureAt: -0.2 }], []],
      ['the first half lengthened until its flip fits, the second pushed after it', [{ ...a, duration: 2.7 }, { ...b, start: 2.7 }], ['a', 'b']],
      ['the start of the second flip slid later', [a, { ...b, gestureAt: -0.2 }], ['a', 'b']],
      ['the start of the first flip slid earlier', [{ ...a, gestureAt: 1.2 }, b], ['a', 'b']],
      ['slid later, another creature between', [a, other, { ...b, start: 2.5, gestureAt: -0.2 }], ['a', 'b']],
      ['slid later, but hidden under a longer first half', [{ ...a, duration: 3.5 }, { ...b, gestureAt: -0.2 }], []],
      ['a proud stance just cut', [pa, pb], []],
      ['a proud stance slid back into its swell', [pa, { ...pb, gestureAt: -0.1 }], ['a', 'b']],
      ['a trembling slid the same way: the same shake', [ta, { ...tb, gestureAt: -0.1 }], []],
      ['cut in three', [x, y, z], []],
      // The first flip whole: the third piece shows again its last 0.2 s, the middle one none of them
      ['cut in three, the start of the first flip slid earlier', [{ ...x, gestureAt: 0.8 }, y, z], ['a', 'b', 'c']],
      // The middle piece hidden under the first: the first and the third show the end of the flip
      ['cut in three, the first piece lengthened until its flip fits, the third pushed after it', [{ ...x, duration: 2.7 }, y, { ...z, start: 2.7 }], ['a', 'c']],
      // A flip of its own in the middle piece starts the gesture anew: the third goes on with that one
      ['cut in three, the middle piece given a flip of its own, the third slid', [x, { ...y, gestureAt: 0 }, { ...z, gestureAt: -0.2 }], ['b', 'c']],
      // The third piece goes on with the middle one's flip and shows none of it again; read as going
      // on with the first flip, it would show 0.4 s of that one again
      ['cut in three, the first flip slid, the middle piece given a flip of its own, the third slid after it', [{ ...x, gestureAt: 1 }, { ...y, gestureAt: 0 }, { ...z, gestureAt: -0.6 }], []],
      ['cut in three, the middle piece given another gesture, the third slid', [x, { ...y, gesture: 'vrille' }, { ...z, gestureAt: -0.2 }], []],
    ];
    // Every disagreement listed at once, the engine's and the rule's, so one run shows them all
    const wrong: string[] = [];
    for (const [name, track, twice] of scenarios) {
      const engine = playedTwice(track);
      for (const c of track) {
        const expected = twice.includes(c.id);
        if (engine.has(c.id) !== expected) wrong.push(`${name}: the engine, on ${c.id}`);
        if (gesturePlaysTwice(c, track) !== expected) wrong.push(`${name}: the rule, on ${c.id}`);
      }
    }
    expect(wrong).toEqual([]);
  });
});
