import { describe, expect, it, vi } from 'vitest';
import { computeExit, evaluateScene, THEMES, type ScenarioBeat } from '@mascot-engine';
import type { FurPuppet } from '../engines/furPuppet';
import { createFurCharacter } from '../model/characters';
import {
  castActorId,
  castIdOf,
  castIdsIn,
  castVoiceProfile,
  facingYaw,
  FurActorRig,
  furBody,
  furDrawBox,
  furMotion,
  furSign,
  FUR_SIGN_SCALE,
  stepsFor,
} from './castActors';

function fakePuppet() {
  return {
    send: vi.fn(),
    setLook: vi.fn(),
    rig: vi.fn(),
    frame: vi.fn(),
    redraw: vi.fn(),
    canvas: () => null,
  } as unknown as FurPuppet & {
    send: ReturnType<typeof vi.fn>;
    setLook: ReturnType<typeof vi.fn>;
    rig: ReturnType<typeof vi.fn>;
    frame: ReturnType<typeof vi.fn>;
    redraw: ReturnType<typeof vi.fn>;
  };
}

function fakeCtx() {
  return { save: vi.fn(), restore: vi.fn(), translate: vi.fn(), rotate: vi.fn(), scale: vi.fn(), drawImage: vi.fn(), globalAlpha: 1 } as unknown as CanvasRenderingContext2D & {
    drawImage: ReturnType<typeof vi.fn>;
    translate: ReturnType<typeof vi.fn>;
  };
}

/**
 * A context that only follows whether the drawing is mirrored (the sign of its x scale, through
 * save/restore), and records each text drawn with it. Every other call does nothing.
 */
function recordingCtx() {
  const stack: boolean[] = [];
  let mirrored = false;
  const pictures: boolean[] = [];
  const texts: Array<{ text: string; mirrored: boolean }> = [];
  const target: Record<string, unknown> = {
    globalAlpha: 1,
    save: () => stack.push(mirrored),
    restore: () => {
      mirrored = stack.pop() ?? false;
    },
    scale: (sx: number) => {
      if (sx < 0) mirrored = !mirrored;
    },
    fillText: (text: string) => texts.push({ text, mirrored }),
    measureText: () => ({ width: 10 }),
    drawImage: () => {
      pictures.push(mirrored);
    },
  };
  const ctx = new Proxy(target, {
    get: (t, key: string) => (key in t ? t[key] : () => undefined),
    set: (t, key: string, value) => {
      t[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  /** Whether each picture drawn was mirrored. */
  return { ctx, texts, pictures };
}

type Matrix = [number, number, number, number, number, number];

/**
 * A context that follows the whole transform (moves, turns and scales, through save/restore) and
 * records where each text lands on the canvas, in pixels, with the colour it is filled with.
 * Every other call does nothing.
 */
function placingCtx() {
  let m: Matrix = [1, 0, 0, 1, 0, 0];
  const stack: Matrix[] = [];
  const times = (n: Matrix) => {
    const [a, b, c, d, e, f] = m;
    m = [a * n[0] + c * n[1], b * n[0] + d * n[1], a * n[2] + c * n[3], b * n[2] + d * n[3], a * n[4] + c * n[5] + e, b * n[4] + d * n[5] + f];
  };
  const texts: Array<{ text: string; x: number; y: number; fill: unknown }> = [];
  const target: Record<string, unknown> = {
    globalAlpha: 1,
    save: () => stack.push([...m]),
    restore: () => {
      m = stack.pop() ?? [1, 0, 0, 1, 0, 0];
    },
    translate: (x: number, y: number) => times([1, 0, 0, 1, x, y]),
    rotate: (r: number) => times([Math.cos(r), Math.sin(r), -Math.sin(r), Math.cos(r), 0, 0]),
    scale: (sx: number, sy: number) => times([sx, 0, 0, sy, 0, 0]),
    fillText: (text: string, x: number, y: number) =>
      texts.push({ text, x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5], fill: target.fillStyle }),
    measureText: () => ({ width: 10 }),
  };
  const ctx = new Proxy(target, {
    get: (t, key: string) => (key in t ? t[key] : () => undefined),
    set: (t, key: string, value) => {
      t[key] = value;
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
  return { ctx, texts };
}

/** A one-clip timeline's actor at time `t`, as the montage hands it to `drawActor`. */
const actorAt = (clip: Partial<ScenarioBeat>, t: number) => evaluateScene([{ id: 'c', mascot: 'cast:x', duration: 3, entrance: 'none', ...clip }], t, { loop: false }).activeActors[0].spec;

const spec =(mascot: string, extra: Record<string, unknown> = {}) => ({ mascot, expression: 'happy', entrance: 'pop', x: 200, y: 200, size: 100, ...extra });

describe('cast characters in the montage', () => {
  it('names a cast character by a prefixed id, and lists each one a timeline uses once', () => {
    const c = createFurCharacter('Nougat', 'fourrure', 'boule', '#a07050');
    expect(castIdOf(castActorId(c))).toBe(c.id);
    expect(castIdOf('bip')).toBeNull();
    const tracks = [{ clips: [{ mascot: castActorId(c) }, { mascot: 'bip' }] }, { clips: [{ mascot: castActorId(c) }] }];
    expect(castIdsIn(tracks)).toEqual([c.id]);
  });

  it("speaks with the character's own voice", () => {
    const c = createFurCharacter('Nougat', 'fourrure', 'boule', '#a07050');
    c.voice = { engine: 'qwen3', voice: 'fr', clone: 'Alex' };
    expect(castVoiceProfile(c)).toMatchObject({ mascotId: castActorId(c), engine: 'qwen3', voice: 'fr', clone: 'Alex' });
  });

  it('steps the stage by timeline time, never once per redraw; a jump back restarts it', () => {
    expect(stepsFor(null, 0)).toEqual({ steps: 1, frame: 0 });
    // A paused preview redraws the same frame: no step
    expect(stepsFor(30, 1.01).steps).toBe(0);
    expect(stepsFor(30, 1.1).steps).toBe(3);
    // A long gap never steps more than a few frames in one draw
    expect(stepsFor(30, 9).steps).toBe(4);
    expect(stepsFor(90, 0.5)).toEqual({ steps: 1, frame: 15 });
  });

  it('stands on the ground line a vector mascot of the same size stands on', () => {
    const box = furDrawBox({ x: 200, y: 200, size: 100 });
    expect(box.left + box.side / 2).toBe(200);
    // Feet on y + 0.4 size, and the creature (73 % of its stage) as tall as a vector mascot
    expect(box.top + box.side * 0.98).toBeCloseTo(240, 6);
    expect(box.side * 0.73).toBeCloseTo(80, 6);
  });

  it('draws only cast creatures, steps once per frame, and resends the look only when it changes', () => {
    const rig = new FurActorRig();
    const c = createFurCharacter('Nougat', 'fourrure', 'boule', '#a07050');
    const puppet = fakePuppet();
    rig.attach(c, puppet);
    expect(puppet.setLook).toHaveBeenCalledWith(c.fur);
    const ctx = fakeCtx();
    expect(rig.draw(ctx, spec('bip'), 0)).toBe(false);
    rig.time = 1;
    expect(rig.draw(ctx, spec(castActorId(c)), 1)).toBe(true);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(puppet.frame).toHaveBeenCalledTimes(1);
    expect(puppet.send).toHaveBeenLastCalledWith(expect.objectContaining({ mood: 'joie' }));
    // The montage plays the entrance on the picture: the stage is never told to pop by itself
    expect(puppet.send.mock.calls.some((call) => 'move' in (call[0] as object))).toBe(false);
    // The body's turn is set before the frame steps, so this frame shows it
    expect(puppet.rig).toHaveBeenCalledWith({ rx: 0, ry: 0, rz: 0, s: 1 });
    expect(puppet.rig.mock.invocationCallOrder[0]).toBeLessThan(puppet.frame.mock.invocationCallOrder[0]);
    // Same frame drawn again (paused, or a second canvas): no step
    rig.draw(ctx, spec(castActorId(c)), 1);
    expect(puppet.frame).toHaveBeenCalledTimes(1);
    expect(puppet.rig).toHaveBeenCalledTimes(1);
    rig.update({ ...c });
    expect(puppet.setLook).toHaveBeenCalledTimes(1);
    rig.update({ ...c, fur: { ...c.fur, fur: '#ff0000' } });
    expect(puppet.setLook).toHaveBeenCalledTimes(2);
  });

  it("plays a clip's own lights in place of the sheet's, and the sheet's again after it", () => {
    const rig = new FurActorRig();
    const base = createFurCharacter('Nougat', 'fourrure', 'boule', '#a07050');
    const c = { ...base, fur: { ...base.fur, l1x: -0.6, l1p: 1, l2p: 0.8 } };
    const puppet = fakePuppet();
    rig.attach(c, puppet);
    const lastCfg = () => puppet.setLook.mock.lastCall?.[0] as Record<string, unknown>;
    rig.time = 1;
    rig.draw(fakeCtx(), spec(castActorId(c), { lights: { l1x: 0.7, l1c: '#ff5a5a', l1p: 2 } }), 1);
    // The clip's set replaces the sheet's: its light 2 is not there, the fur stays the sheet's
    expect(lastCfg()).toMatchObject({ fur: '#a07050', l1x: 0.7, l1c: '#ff5a5a', l1p: 2 });
    expect(lastCfg()).not.toHaveProperty('l2p');
    // Paused, the clip's lights changed: the same instant is drawn again with them
    const redraws = puppet.redraw.mock.calls.length;
    rig.draw(fakeCtx(), spec(castActorId(c), { lights: { l1x: 0.7, l1c: '#5eff9a', l1p: 2 } }), 1);
    expect(lastCfg()).toMatchObject({ l1c: '#5eff9a' });
    expect(puppet.redraw.mock.calls.length).toBe(redraws + 1);
    rig.time = 2;
    rig.draw(fakeCtx(), spec(castActorId(c)), 2);
    expect(lastCfg()).toEqual(c.fur);
  });

  it('hops, slides in and leaves like a library mascot (path, entrance, exit)', () => {
    // The hop of a path lifts it, as it lifts a vector mascot
    expect(furMotion({ walkBobY: -28, walkRot: 0.1 }, 1)).toMatchObject({ dy: -28, rot: 0.1 });
    // A slide-in starts off to the left and ends in place
    expect(furMotion({ entrance: 'slideLeft' }, 0).dx).toBeLessThan(-100);
    expect(furMotion({ entrance: 'slideLeft' }, 2)).toMatchObject({ dx: 0, alpha: 1 });
    // The pop grows the picture (and the sign with it) from nothing
    expect(furMotion({ entrance: 'pop' }, 0).sx).toBeLessThan(0.1);
    expect(furMotion({ entrance: 'pop' }, 1)).toMatchObject({ sx: 1, sy: 1, alpha: 1 });
    // The exit plays in the clip's last moments only
    expect(furMotion({ exit: 'slideRight', exitIn: 0.2 }, 3).dx).toBeGreaterThan(10);
    expect(furMotion({ exit: 'slideRight', exitIn: 2 }, 1).dx).toBe(0);
  });

  it('draws the creature where its move puts it, and not at all once it has left', () => {
    const rig = new FurActorRig();
    const c = createFurCharacter('Nougat', 'fourrure', 'boule', '#a07050');
    rig.attach(c, fakePuppet());
    rig.time = 1;
    const ctx = fakeCtx();
    // size 100: 400 units are 100 px, a 40-unit hop lifts it 10 px above its feet (y + 40)
    rig.draw(ctx, spec(castActorId(c), { entrance: 'none', walkBobY: -40 }), 1);
    expect(ctx.translate).toHaveBeenLastCalledWith(200, 230);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    rig.draw(ctx, spec(castActorId(c), { entrance: 'none', exit: 'pop', exitIn: 0 }), 1);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
  });

  it('holds a sign at the side it faces, and nothing for another prop', () => {
    const sign = furSign({ mascot: 'cast:x', prop: 'sign', signText: 'CRÉE', size: 400 });
    expect(sign).toMatchObject({ text: 'CRÉE', unit: 1, mirrored: false });
    // Beside the body (its feet are at 0, its head about 320 units up), under the bubble's room
    expect(sign!.x).toBeGreaterThan(100);
    expect(sign!.y).toBeLessThan(0);
    expect(sign!.y).toBeGreaterThan(-320);
    // It scales with the creature
    expect(furSign({ prop: 'sign', size: 200 })!.x).toBeCloseTo(sign!.x / 2, 6);
    // Facing left, it changes side
    const left = furSign({ prop: 'sign', signText: 'CRÉE', size: 400, flipX: true });
    expect(left).toMatchObject({ x: -sign!.x, y: sign!.y, mirrored: true });
    expect(furSign({ prop: 'wand', size: 400 })).toBeNull();
    expect(furSign({ size: 400 })).toBeNull();
  });

  it('draws the sign with the creature; facing left turns its body, never mirrors the picture or the text', () => {
    const rig = new FurActorRig();
    const c = createFurCharacter('Nougat', 'fourrure', 'boule', '#a07050');
    const puppet = fakePuppet();
    rig.attach(c, puppet);
    for (const [i, flipX] of [false, true].entries()) {
      rig.time = 1 + i;
      const { ctx, texts, pictures } = recordingCtx();
      rig.draw(ctx, spec(castActorId(c), { entrance: 'none', prop: 'sign', signText: 'ANIME', flipX }), 1);
      expect(pictures).toEqual([false]);
      expect(texts).toEqual([{ text: 'ANIME', mirrored: false }]);
      expect(puppet.rig).toHaveBeenLastCalledWith(expect.objectContaining({ ry: flipX ? -0.5 : 0 }));
    }
    const { ctx, texts } = recordingCtx();
    rig.draw(ctx, spec(castActorId(c), { entrance: 'none', prop: 'wand', signText: 'ANIME' }), 1);
    expect(texts).toEqual([]);
  });

  it('holds its sign by the stick, the board beside its head, and the sign rides its hops', () => {
    const rig = new FurActorRig();
    const c = createFurCharacter('Nougat', 'fourrure', 'boule', '#a07050');
    rig.attach(c, fakePuppet());
    rig.time = 1;
    const signText = (extra: Record<string, unknown>) => {
      const { ctx, texts } = placingCtx();
      rig.draw(ctx, spec(castActorId(c), { entrance: 'none', prop: 'sign', signText: 'GO', size: 400, ...extra }), 1);
      expect(texts).toHaveLength(1);
      return texts[0];
    };
    // Size 400, one pixel a unit: the feet at (200, 360), the hand 150 units up at its side. The
    // board stands on the stick the hand holds: its text 60 to 75 board units above the hand
    const still = signText({});
    expect(still.x - 200).toBeCloseTo(150, -1);
    const aboveHand = (360 - 150 - still.y) / FUR_SIGN_SCALE;
    expect(aboveHand).toBeGreaterThan(60);
    expect(aboveHand).toBeLessThan(75);
    // A hop lifts the sign with the creature: 40 units, 40 px
    expect(signText({ walkBobY: -40 }).y - still.y).toBeCloseTo(-40, 6);
  });

  it("paints its sign in the clip's theme, like a sticker's sign", () => {
    expect(furSign({ prop: 'sign', size: 400, theme: 'neon' })).toMatchObject({ themeId: 'neon' });
    expect(THEMES.neon.signText).not.toBe(THEMES.kawaii.signText);
    const rig = new FurActorRig();
    const c = createFurCharacter('Nougat', 'fourrure', 'boule', '#a07050');
    rig.attach(c, fakePuppet());
    rig.time = 1;
    for (const theme of ['kawaii', 'neon']) {
      const { ctx, texts } = placingCtx();
      rig.draw(ctx, spec(castActorId(c), { entrance: 'none', prop: 'sign', signText: 'GO', theme }), 1);
      expect(texts[0].fill, theme).toBe(THEMES[theme].signText);
    }
  });

  it('after any walk (glide, waddle, hop, sprint), faces the way its clip stands again, its sign on that side all along', () => {
    for (const moveStyle of ['smooth', 'waddle', 'hop', 'dash'] as const) {
      for (const dir of [1, -1]) {
        for (const flipX of [false, true]) {
          const clip = { prop: 'sign', signText: 'GO', offsetX: -0.3 * dir, toX: 0.3 * dir, moveStyle, flipX };
          const rest = flipX ? -0.5 : 0;
          const label = `${moveStyle}, walking ${dir > 0 ? 'right' : 'left'}, set to face ${flipX ? 'left' : 'the camera'}`;
          expect(facingYaw(actorAt(clip, 0)), label).toBeCloseTo(rest, 2);
          expect(facingYaw(actorAt(clip, 1)), label).toBeCloseTo(dir * 1.1, 2);
          expect(facingYaw(actorAt(clip, 2.999)), label).toBeCloseTo(rest, 2);
          for (const t of [0, 1, 2.999]) expect(furSign({ ...actorAt(clip, t), size: 400 })?.mirrored, `${label}, sign at ${t} s`).toBe(flipX);
        }
      }
    }
  });

  it('turns only for a sideways walk: a climb, a zoom or a small drift keep the way it stands', () => {
    for (const move of [{ toY: -0.2 }, { toScale: 1.4 }, { toX: 0.1 }]) {
      const s = actorAt({ offsetX: 0, moveStyle: 'hop', flipX: true, ...move }, 1);
      expect(s.travelDir, JSON.stringify(move)).toBeUndefined();
      expect(facingYaw(s), JSON.stringify(move)).toBe(-0.5);
    }
  });

  it('turned while the timeline stands still, its body turns with its sign; a redraw while playing waits for the next frame', () => {
    const rig = new FurActorRig();
    const c = createFurCharacter('Nougat', 'fourrure', 'boule', '#a07050');
    const puppet = fakePuppet();
    rig.attach(c, puppet);
    const { ctx } = recordingCtx();
    const draw = (t: number, extra: Record<string, unknown> = {}) => {
      rig.time = t;
      rig.draw(ctx, spec(castActorId(c), { entrance: 'none', prop: 'sign', ...extra }), t);
    };
    draw(1);
    expect(puppet.frame).toHaveBeenCalledTimes(1);
    // Standing still, drawn again as it was: nothing to redo
    draw(1);
    expect(puppet.redraw).not.toHaveBeenCalled();
    // Standing still, set to face left: the stage draws the same instant again, body turned, no step
    draw(1, { flipX: true });
    expect(puppet.rig).toHaveBeenLastCalledWith(expect.objectContaining({ ry: -0.5 }));
    expect(puppet.redraw).toHaveBeenCalledTimes(1);
    expect(puppet.rig.mock.invocationCallOrder.at(-1)!).toBeLessThan(puppet.redraw.mock.invocationCallOrder[0]);
    draw(1, { flipX: true });
    expect(puppet.redraw).toHaveBeenCalledTimes(1);
    // Playing, a redraw between two stage frames (a 60 Hz screen): the next frame takes the pose
    draw(1.01, { flipX: true, gesture: 'salto' });
    expect(puppet.redraw).toHaveBeenCalledTimes(1);
    expect(puppet.frame).toHaveBeenCalledTimes(1);
  });

  it('draws nothing for a creature whose stage is not there (starting, or deleted)', () => {
    const rig = new FurActorRig();
    const ctx = fakeCtx();
    expect(rig.draw(ctx, spec('cast:gone'), 0)).toBe(true);
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });

  it('puts every stage in light mode, the ones attached later too, and back to full', () => {
    const rig = new FurActorRig();
    const a = fakePuppet();
    rig.attach(createFurCharacter('A', 'fourrure', 'boule', '#a07050'), a);
    rig.setEco(true);
    expect(a.send).toHaveBeenLastCalledWith({ eco: true });
    const b = fakePuppet();
    rig.attach(createFurCharacter('B', 'fourrure', 'boule', '#a07050'), b);
    expect(b.send).toHaveBeenCalledWith({ eco: true });
    rig.setEco(false);
    expect(a.send).toHaveBeenLastCalledWith({ eco: false });
    expect(b.send).toHaveBeenLastCalledWith({ eco: false });
  });

  it('turns toward where it walks, then back the way it stands as its path ends', () => {
    expect(facingYaw({})).toBe(0);
    expect(facingYaw({ flipX: true })).toBe(-0.5);
    // Walking right, mid-path: near profile toward the right, even when set to face left
    expect(facingYaw({ travelDir: 1, travelU: 0.5 })).toBeCloseTo(1.1, 6);
    expect(facingYaw({ travelDir: 1, travelU: 0.5, flipX: true })).toBeCloseTo(1.1, 6);
    expect(facingYaw({ travelDir: -1, travelU: 0.5, flipX: true })).toBeCloseTo(-1.1, 6);
    // Starting and arriving: the way it stands, the camera or three-quarters left
    expect(facingYaw({ travelDir: 1, travelU: 0 })).toBe(0);
    expect(facingYaw({ travelDir: 1, travelU: 1 })).toBeCloseTo(0, 6);
    expect(facingYaw({ travelDir: 1, travelU: 1, flipX: true })).toBeCloseTo(-0.5, 6);
    expect(facingYaw({ travelDir: -1, travelU: 0, flipX: true })).toBeCloseTo(-0.5, 6);
  });

  it('a turning entrance turns the body on the stage, never the picture like a flat card', () => {
    const early = { entrance: 'spinIn' };
    const m = furMotion(early, 0.2);
    // Growing in, but as wide as it is tall: no card flip
    expect(m.sx).toBeCloseTo(m.sy, 6);
    expect(m.sy).toBeLessThan(1);
    // The turn still to come is on the body, and it ends facing the camera
    expect(furBody(early, 0.2).ry).toBeGreaterThan(1);
    expect(furBody(early, 2).ry).toBe(0);
    expect(furBody({ exit: 'spinOut', exitIn: 0.2 }, 3).ry).toBeGreaterThan(1);
    // Leaving in a spin, the same: a flat card would be narrower than tall, the creature is not
    const card = computeExit('spinOut', 0.2);
    expect(card.yaw).toBeGreaterThan(1);
    expect(Math.abs(card.sx - card.sy)).toBeGreaterThan(0.05);
    const leaving = furMotion({ exit: 'spinOut', exitIn: 0.2 }, 3);
    expect(leaving.sx).toBeCloseTo(leaving.sy, 6);
    // Arriving from the back: small and high, then in place
    expect(furMotion({ entrance: 'fromBack' }, 0.05).sy).toBeLessThan(0.4);
    expect(furMotion({ entrance: 'fromBack' }, 0.05).dy).toBeLessThan(-50);
    expect(furMotion({ entrance: 'fromBack' }, 2)).toMatchObject({ dx: 0, dy: 0, sx: 1, sy: 1, alpha: 1 });
  });

  it('plays its gesture: the stage turns the body, the montage moves the picture (and the sign)', () => {
    // A salto: the body flips on the stage, the picture goes up in the montage
    const salto = { gesture: 'salto', gestureAt: 1 };
    expect(furBody(salto, 1.5).rx).toBeLessThan(-1);
    expect(furMotion(salto, 1.55).dy).toBeLessThan(-100);
    // Before its start and once it is over: nothing
    expect(furMotion(salto, 0.9)).toMatchObject({ dx: 0, dy: 0, sx: 1, sy: 1 });
    expect(furBody(salto, 2.3)).toEqual({ rx: 0, ry: 0, rz: 0, s: 1 });
    // A step toward the camera makes the picture bigger
    expect(furMotion({ gesture: 'avance' }, 0.7).sy).toBeGreaterThan(1.2);
    // The gesture's turn adds to the way it faces
    expect(furBody({ gesture: 'regarde', flipX: true }, 0.45).ry).toBeGreaterThan(0);
    // A dance sways the picture sideways and rolls the body; a proud creature swells
    expect(Math.abs(furMotion({ gesture: 'danse' }, 0.3).dx)).toBeGreaterThan(30);
    expect(Math.abs(furBody({ gesture: 'danse' }, 0.5).rz)).toBeGreaterThan(0.2);
    expect(furBody({ gesture: 'fier' }, 1).s).toBeCloseTo(1.08, 6);
  });
});
