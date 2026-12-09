import { describe, expect, it } from 'vitest';
import { FUR_MOVES } from '../model/characters';
import { FUR_GESTURES, GESTURE_SECONDS, gestureMotion, isFurGesture, NO_GESTURE, STAGE_UNIT } from './furGestures';

const TAU = Math.PI * 2;

/** An angle brought back to (-π, π]: a full turn ends where it started. */
function wrap(a: number): number {
  const r = ((((a + Math.PI) % TAU) + TAU) % TAU) - Math.PI;
  return Math.abs(r + Math.PI) < 1e-9 ? Math.PI : r;
}

describe('the gestures of a 3D actor in the montage', () => {
  it('recycles every one-shot move of the fur stage, entrances aside', () => {
    for (const move of FUR_MOVES) {
      if (move === 'pop' || move === 'popout') continue;
      expect(isFurGesture(move), move).toBe(true);
    }
    expect(isFurGesture('pop')).toBe(false);
    expect(isFurGesture('moonwalk')).toBe(false);
  });

  it('does nothing before it starts, nor for a name it does not know', () => {
    for (const name of FUR_GESTURES) expect(gestureMotion(name, -0.01), name).toEqual(NO_GESTURE);
    expect(gestureMotion('moonwalk', 0.5)).toEqual(NO_GESTURE);
    expect(gestureMotion(undefined, 0.5)).toEqual(NO_GESTURE);
  });

  it('ends where it started: no jump when it stops, a full turn ends facing the same way', () => {
    for (const name of FUR_GESTURES) {
      const len = GESTURE_SECONDS[name];
      if (!Number.isFinite(len)) continue;
      const last = gestureMotion(name, len - 1e-4);
      expect(Math.abs(last.dx), `${name} dx`).toBeLessThan(1.5);
      expect(Math.abs(last.dy), `${name} dy`).toBeLessThan(1.5);
      expect(last.scale, `${name} scale`).toBeCloseTo(1, 2);
      expect(last.squash, `${name} squash`).toBeCloseTo(1, 1);
      for (const axis of ['rx', 'ry', 'rz'] as const) expect(Math.abs(wrap(last[axis])), `${name} ${axis}`).toBeLessThan(0.02);
      expect(gestureMotion(name, len)).toEqual(NO_GESTURE);
    }
  });

  it('moves the way its name says', () => {
    // A salto flips the body and lifts the creature most of its height
    expect(gestureMotion('salto', 0.5).rx).toBeLessThan(-2);
    expect(gestureMotion('salto', 0.55).dy).toBeLessThan(-0.8 * STAGE_UNIT);
    // A spin turns it once, a spinning top twice
    expect(gestureMotion('tourne', 0.45).ry).toBeCloseTo(Math.PI, 1);
    expect(gestureMotion('toupie', 0.55).ry).toBeCloseTo(TAU, 1);
    // A dance sways it sideways; shaking its head turns it both ways
    const sway = [0.3, 0.8].map((p) => gestureMotion('danse', p).dx);
    expect(Math.max(...sway)).toBeGreaterThan(20);
    expect(Math.min(...sway)).toBeLessThan(-20);
    // A step toward the camera: bigger and lower; a step back: smaller and higher
    expect(gestureMotion('avance', 0.7)).toMatchObject({ scale: expect.closeTo(1.28, 2) });
    expect(gestureMotion('avance', 0.7).dy).toBeGreaterThan(0);
    expect(gestureMotion('recule', 0.6).scale).toBeLessThan(0.85);
    expect(gestureMotion('recule', 0.6).dy).toBeLessThan(0);
  });

  it('holds a state (proud, trembling) until its clip ends', () => {
    expect(gestureMotion('fier', 5)).toMatchObject({ squash: expect.closeTo(1.08, 6), rx: expect.closeTo(-0.12, 6) });
    expect(gestureMotion('tremble', 5).dx).not.toBe(0);
  });
});
