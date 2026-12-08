import { describe, expect, it, vi } from 'vitest';
import type { FurPuppet } from '../engines/furPuppet';
import { createFurCharacter } from '../model/characters';
import { castActorId, castIdOf, castIdsIn, castVoiceProfile, FurActorRig, furDrawBox, stepsFor } from './castActors';

function fakePuppet() {
  return {
    send: vi.fn(),
    frame: vi.fn(),
    canvas: () => null,
  } as unknown as FurPuppet & { send: ReturnType<typeof vi.fn>; frame: ReturnType<typeof vi.fn> };
}

function fakeCtx() {
  return { save: vi.fn(), restore: vi.fn(), translate: vi.fn(), scale: vi.fn(), drawImage: vi.fn() } as unknown as CanvasRenderingContext2D & {
    drawImage: ReturnType<typeof vi.fn>;
  };
}

const spec = (mascot: string, extra: Record<string, unknown> = {}) => ({ mascot, expression: 'happy', entrance: 'pop', x: 200, y: 200, size: 100, ...extra });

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
    expect(stepsFor(null, 0)).toEqual({ steps: 1, frame: 0, restart: true });
    // A paused preview redraws the same frame: no step
    expect(stepsFor(30, 1.01).steps).toBe(0);
    expect(stepsFor(30, 1.1).steps).toBe(3);
    // A long gap never steps more than a few frames in one draw
    expect(stepsFor(30, 9).steps).toBe(4);
    expect(stepsFor(90, 0.5)).toMatchObject({ steps: 1, restart: true });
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
    expect(puppet.send).toHaveBeenCalledWith({ cfg: c.fur });
    const ctx = fakeCtx();
    expect(rig.draw(ctx, spec('bip'), 0)).toBe(false);
    rig.time = 1;
    expect(rig.draw(ctx, spec(castActorId(c)), 1)).toBe(true);
    expect(ctx.drawImage).toHaveBeenCalledTimes(1);
    expect(puppet.frame).toHaveBeenCalledTimes(1);
    // The first draw of a clip plays its entrance
    expect(puppet.send).toHaveBeenLastCalledWith(expect.objectContaining({ move: 'pop', mood: 'joie' }));
    // Same frame drawn again (paused, or a second canvas): no step
    rig.draw(ctx, spec(castActorId(c)), 1);
    expect(puppet.frame).toHaveBeenCalledTimes(1);
    rig.update({ ...c });
    expect(puppet.send.mock.calls.filter((call) => 'cfg' in (call[0] as object))).toHaveLength(1);
    rig.update({ ...c, fur: { ...c.fur, fur: '#ff0000' } });
    expect(puppet.send.mock.calls.filter((call) => 'cfg' in (call[0] as object))).toHaveLength(2);
  });

  it('draws nothing for a creature whose stage is not there (starting, or deleted)', () => {
    const rig = new FurActorRig();
    const ctx = fakeCtx();
    expect(rig.draw(ctx, spec('cast:gone'), 0)).toBe(true);
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });
});
