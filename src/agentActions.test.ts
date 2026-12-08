import { describe, expect, it, vi } from 'vitest';
import manifest from '../mnemo-plugin.json';
import { SCENARIO_PRESETS } from '@mascot-engine';
import { mascotStudioAgentHandlers, type StudioDoor, type StudioStateSnapshot } from './agentActions';
import { builtinChubis, createFurCharacter, type Character } from './model/characters';

interface Declared {
  id: string;
  summary: string;
  effect: string;
  params?: Record<string, { type: string; description: string }>;
  required?: string[];
}

const declared: Declared[] = (manifest as { agentActions?: Declared[] }).agentActions ?? [];
const guide: unknown = (manifest as { agentGuide?: unknown }).agentGuide;

function createDoor() {
  let cast: Character[] = builtinChubis();
  const snapshot = (): StudioStateSnapshot => ({
    view: 'deck',
    selected: cast[0].id,
    characters: cast.map((c) => ({ id: c.id, name: c.name, family: c.family, engine: c.engine, lines: c.lines.length, favMoods: c.favMoods })),
    montage: { title: 'Rocket', playing: false, time: 0, duration: 8, loadedVoices: 0, totalCaptioned: 4 },
  });
  const door: StudioDoor = {
    getState: snapshot,
    createCharacter: vi.fn((name, render, shape, color) => {
      const c = createFurCharacter(name, render, shape, color);
      cast = [...cast, c];
      return c;
    }),
    configureCharacter: vi.fn((id, patch) => {
      const c = cast.find((x) => x.id === id)!;
      return { ...c, name: patch.name ?? c.name };
    }),
    setVoice: vi.fn((id, v) => {
      const c = cast.find((x) => x.id === id)!;
      return { ...c, voice: { ...c.voice, ...v } };
    }),
    addLine: vi.fn((id, text, cat, lang) => {
      const c = cast.find((x) => x.id === id)!;
      return { ...c, lines: [...c.lines, { id: 'n', text, cat, lang }] };
    }),
    loadScenario: vi.fn((scenarioId) => ({ scenarioId, title: 'Rocket', tracks: 3, duration: 8 })),
    openView: vi.fn(),
    generateVoices: vi.fn(async () => ({ generated: 4 })),
  };
  return door;
}

describe('MascotStudio manifest and agentActions parity', () => {
  it('declares matching handlers for every action', () => {
    const handlers = mascotStudioAgentHandlers(createDoor());
    expect(declared.length).toBeGreaterThan(0);
    expect(Object.keys(handlers).sort()).toEqual(declared.map((a) => a.id).sort());
  });

  it('passes host manifest validation bounds', () => {
    expect(declared.length).toBeLessThanOrEqual(40);
    expect(new Set(declared.map((a) => a.id)).size).toBe(declared.length);
    for (const a of declared) {
      expect(a.id).toMatch(/^[a-z][a-zA-Z0-9]{0,39}$/);
      expect(['read', 'write', 'spend']).toContain(a.effect);
      expect(a.summary.trim().length).toBeGreaterThan(0);
      expect(a.summary.length).toBeLessThanOrEqual(300);
      const params = a.params ?? {};
      expect(Object.keys(params).length).toBeLessThanOrEqual(16);
      for (const [k, p] of Object.entries(params)) {
        expect(k).toMatch(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/);
        expect(['string', 'number', 'boolean', 'object', 'list']).toContain(p.type);
      }
      for (const req of a.required ?? []) expect(Object.keys(params)).toContain(req);
    }
    const guideText = Array.isArray(guide) ? guide.map((l) => `- ${String(l)}`).join('\n') : String(guide ?? '');
    expect(guideText.length).toBeGreaterThan(0);
    expect(guideText.length).toBeLessThanOrEqual(1500);
  });
});

describe('MascotStudio agent handlers', () => {
  it('rejects unknown characters and invalid ids before touching the door', async () => {
    const door = createDoor();
    const h = mascotStudioAgentHandlers(door);
    await expect(Promise.resolve(h.configureCharacter!({ id: 'nobody' }))).rejects.toThrow(/Unknown character/);
    await expect(Promise.resolve(h.configureCharacter!({ id: 'chubi', shape: 'cube' }))).rejects.toThrow(/Invalid shape/);
    await expect(Promise.resolve(h.configureCharacter!({ id: 'chubi', color: 'red' }))).rejects.toThrow(/#a1b2c3/);
    await expect(Promise.resolve(h.createCharacter!({ render: 'oil' }))).rejects.toThrow(/Invalid render/);
    await expect(Promise.resolve(h.setVoice!({ id: 'chubi', speed: 3 }))).rejects.toThrow(/speed/);
    // A cloud engine costs money: never through this write action
    await expect(Promise.resolve(h.setVoice!({ id: 'chubi', engine: 'elevenlabs' }))).rejects.toThrow(/Invalid engine/);
    expect(door.setVoice).not.toHaveBeenCalled();
    await expect(Promise.resolve(h.addLine!({ id: 'chubi', text: '' }))).rejects.toThrow(/text is required/);
    expect(door.configureCharacter).not.toHaveBeenCalled();
    expect(door.createCharacter).not.toHaveBeenCalled();
  });

  it('creates a creature and gives it a line', async () => {
    const door = createDoor();
    const h = mascotStudioAgentHandlers(door);
    const made = (await h.createCharacter!({ name: 'Pompon', render: 'argile', shape: 'oeuf', color: '#9b7bff' })) as { id: string };
    expect(door.createCharacter).toHaveBeenCalledWith('Pompon', 'argile', 'oeuf', '#9b7bff');
    const res = await h.addLine!({ id: made.id, text: 'Coucou !', category: 'hello', lang: 'fr' });
    expect(res).toEqual({ lines: 1 });
  });

  it('loads only a bundled scenario, then passes voices through to the montage screen', async () => {
    const door = createDoor();
    const h = mascotStudioAgentHandlers(door);
    await expect(Promise.resolve(h.loadScenario!({}))).rejects.toThrow(/scenarioId is required/);
    await expect(Promise.resolve(h.loadScenario!({ scenarioId: 'no-such-scenario' }))).rejects.toThrow(/Invalid scenarioId/);
    expect(door.loadScenario).not.toHaveBeenCalled();
    const id = SCENARIO_PRESETS[0]!.id;
    expect(await h.loadScenario!({ scenarioId: id })).toMatchObject({ scenarioId: id });
    expect(await h.generateVoices!({})).toEqual({ generated: 4 });
  });
});
