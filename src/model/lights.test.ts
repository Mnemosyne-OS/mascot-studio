import { describe, expect, it } from 'vitest';
import { addLight, isLightKey, lightDirection, lightKeysOf, lightPatch, readLights, removeLight } from './lights';

describe('placed lights', () => {
  it('places up to three lights, each in the next free slot, then refuses a fourth', () => {
    let cfg = {};
    for (const slot of [1, 2, 3]) {
      const added = addLight(cfg);
      expect(added?.slot).toBe(slot);
      cfg = { ...cfg, ...added!.patch };
    }
    expect(readLights(cfg)).toHaveLength(3);
    expect(addLight(cfg)).toBeNull();
    // The freed slot is the one taken next
    cfg = { ...cfg, ...removeLight(2) };
    expect(readLights(cfg).map((l) => l.slot)).toEqual([1, 3]);
    expect(addLight(cfg)?.slot).toBe(2);
  });

  it('keeps a dragged light on the disc and reads its side, colour and strength', () => {
    const patch = lightPatch(1, { x: 3, y: 4, behind: true, color: '#ff0000', power: 9 });
    expect(patch).toEqual({ l1x: 0.6, l1y: 0.8, l1b: 1, l1c: '#ff0000', l1p: 2 });
    const [light] = readLights(patch);
    expect(light).toMatchObject({ slot: 1, x: 0.6, y: 0.8, behind: true, color: '#ff0000', power: 2 });
  });

  it('points a light in front towards the camera and one behind away from it', () => {
    const front = lightDirection({ x: 0, y: 0, behind: false });
    const back = lightDirection({ x: 0.6, y: 0, behind: true });
    expect(front[2]).toBeCloseTo(1, 6);
    expect(back[2]).toBeCloseTo(-0.8, 6);
    expect(Math.hypot(...back)).toBeCloseTo(1, 6);
  });

  it('tells the light keys from the creature keys, so a new random look keeps the lights', () => {
    expect(isLightKey('l2c')).toBe(true);
    expect(isLightKey('lids')).toBe(false);
    expect(isLightKey('len')).toBe(false);
    expect(lightKeysOf({ fur: '#fff', lids: 1, l1p: 1, l1x: 0.2 })).toEqual({ l1p: 1, l1x: 0.2 });
  });
});
