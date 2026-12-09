import { describe, expect, it } from 'vitest';
import { freeGaps, gapAt, gapsOf, rippleFollowers, rippleTime } from './rippleGaps';

// The lane of the screenshot: One 0-2, Kero 3.4-5.8, One 5.8-9.3
const lane = [
  { id: 'a', start: 0, duration: 2 },
  { id: 'b', start: 3.4, duration: 2.4 },
  { id: 'c', start: 5.8, duration: 3.5 },
];

describe('closing the gaps of a lane', () => {
  it('finds the gap under a time, and none on a clip or after the last one', () => {
    expect(gapAt(lane, 2.7)).toEqual({ start: 2, end: 3.4 });
    expect(gapAt(lane, 1)).toBeNull();
    expect(gapAt(lane, 4)).toBeNull();
    // Two clips that touch leave no gap between them
    expect(gapAt(lane, 5.8)).toBeNull();
    expect(gapAt(lane, 12)).toBeNull();
    // A lane that starts late has a gap from 0
    expect(gapAt([{ start: 1.5, duration: 1 }], 0.4)).toEqual({ start: 0, end: 1.5 });
  });

  it('slides every clip after the gap left by its length, and leaves the ones before', () => {
    const out = rippleFollowers(lane, [{ start: 2, end: 3.4 }]);
    expect(out.map((c) => c.start)).toEqual([0, 2, 4.4]);
    expect(out[0]).toBe(lane[0]);
  });

  it('moves the FX and objects of a closed character gap with the clips they were placed on', () => {
    const gaps = gapsOf(lane);
    expect(gaps).toEqual([{ start: 2, end: 3.4 }]);
    // On the clip after the gap: moves with it; before the gap: stays; inside the gap: to the join
    expect(rippleTime(gaps, 4)).toBe(2.6);
    expect(rippleTime(gaps, 1)).toBe(1);
    expect(rippleTime(gaps, 2.9)).toBe(2);
    const fx = [
      { id: 'boom', start: 6, duration: 1 },
      { id: 'early', start: 0.5, duration: 1 },
    ];
    const out = rippleFollowers(fx, gaps);
    expect(out.map((c) => c.start)).toEqual([4.6, 0.5]);
    expect(out[1]).toBe(fx[1]);
    // Two gaps closed at once add up
    expect(rippleTime([{ start: 0, end: 1 }, { start: 2, end: 4 }], 5)).toBe(2);
  });

  it('keeps a gap another lane has a clip in: closing it would pile that clip on the join', () => {
    const gaps = [
      { start: 2, end: 3.4 },
      { start: 6, end: 8 },
    ];
    const fx = [{ start: 7, duration: 0.5 }];
    // An FX just touching a gap's edge does not block it
    const objects = [{ start: 1, duration: 1 }];
    expect(freeGaps(gaps, [fx, objects])).toEqual([{ start: 2, end: 3.4 }]);
    expect(freeGaps(gaps, [])).toEqual(gaps);
  });

  it('packs a whole lane from 0, keeping its order and its overlaps', () => {
    const spread = [
      { id: 'x', start: 1, duration: 1 },
      { id: 'y', start: 4, duration: 2 },
      { id: 'z', start: 5, duration: 2 },
    ];
    expect(gapsOf(spread)).toEqual([
      { start: 0, end: 1 },
      { start: 2, end: 4 },
    ]);
    const out = rippleFollowers(spread, gapsOf(spread));
    expect(out.map((c) => [c.id, c.start])).toEqual([
      ['x', 0],
      ['y', 1],
      ['z', 2],
    ]);
    expect(gapsOf(out)).toEqual([]);
  });
});
