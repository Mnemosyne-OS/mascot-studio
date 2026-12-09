import { describe, expect, it, vi } from 'vitest';
import manifest from '../mnemo-plugin.json';
import {
  BACKGROUND_IDS,
  ENTRANCE_IDS,
  EXIT_IDS,
  FX_IDS,
  MOVE_STYLE_IDS,
  MUSIC_TRACK_IDS,
  normalizeBeat,
  normalizeTimeline,
  PROP_IDS,
  SCENARIO_PRESETS,
  serializeTimelineJson,
  STAGE_PROP_IDS,
  VIDEO_FORMAT_IDS,
  type ScenarioBeat,
} from '@mascot-engine';
import { MAX_FILM_BYTES, mascotStudioAgentHandlers, type StudioDoor, type StudioStateSnapshot } from './agentActions';
import { clonePresetTimeline } from './TimelineStudio';
import { castIdOf } from './montage/castActors';
import { FUR_GESTURES, gestureMotion, NO_GESTURE } from './montage/furGestures';
import { builtinChubis, createFurCharacter, type Character } from './model/characters';

interface Declared {
  id: string;
  summary: string;
  details?: string;
  effect: string;
  params?: Record<string, { type: string; description: string }>;
  required?: string[];
}

/** The part of listCatalog's answer a film's ids come from. */
interface Catalog {
  vector: { mascots: string[]; styles: string[]; themes: string[]; expressions: string[] };
  montage: {
    formats: string[];
    backgrounds: string[];
    fx: string[];
    musicTracks: string[];
    clipProps: string[];
    stageProps: string[];
    entrances: string[];
    exits: string[];
    moveStyles: string[];
    gestures: string[];
  };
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
    importMontage: vi.fn((film) => ({ montageId: 'm-new', title: film.title, tracks: film.tracks?.length ?? 0, duration: film.totalDuration ?? 0 })),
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
      if (a.details !== undefined) expect(a.details.length).toBeLessThanOrEqual(2000);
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

  it('takes a film the agent wrote, as an object or its text; a refused one never reaches the door', async () => {
    const door = createDoor();
    const h = mascotStudioAgentHandlers(door);
    const film = {
      version: 2,
      title: 'Agent film',
      loop: false,
      format: '9:16',
      tracks: [
        { id: 'v1', name: 'Chubi', clips: [{ id: 'a1', start: 0, duration: 2, mascot: 'cast:chubi', caption: 'Hello' }] },
        { id: 'v2', name: 'Bip', clips: [{ id: 'b1', start: 1, duration: 3, mascot: 'bip', caption: 'Hi' }] },
      ],
    };
    const refused = async (scenario: unknown, why: RegExp) =>
      expect(Promise.resolve(h.importMontage!(scenario === undefined ? {} : { scenario }))).rejects.toThrow(why);
    await refused(undefined, /scenario is required/);
    await refused([film], /must be a JSON object/);
    await refused(42, /must be a JSON object/);
    await refused('{"tracks": [', /not valid JSON/);
    await refused({}, /holds no clip/);
    // Clips without an id are numbered per track: two tracks would share their voices
    await refused({ ...film, tracks: [{ clips: [{ start: 0 }] }, { clips: [{ start: 1 }] }] }, /"beat-1" is used twice/);
    await refused({ ...film, fxClips: [{ id: 'boom' }, { id: 'boom', start: 2 }] }, /"boom" is used twice/);
    await refused({ ...film, stageClips: [{ id: 'mac' }, { id: 'mac', start: 2 }] }, /"mac" is used twice/);
    await refused({ ...film, title: 'x'.repeat(MAX_FILM_BYTES) }, /the limit is 512 KB/);
    expect(door.importMontage).not.toHaveBeenCalled();

    expect(await h.importMontage!({ scenario: film })).toEqual({ montageId: 'm-new', title: 'Agent film', tracks: 2, duration: 4 });
    await h.importMontage!({ scenario: JSON.stringify(film) });
    const [fromObject, fromText] = vi.mocked(door.importMontage).mock.calls.map(([f]) => f);
    // The door gets the timeline the montage screen's reader made: its format, both tracks
    expect(fromObject).toMatchObject({ title: 'Agent film', format: '9:16', totalDuration: 4 });
    expect(fromText).toEqual(fromObject);
    // What the studio saves is always taken: each bundled scenario's montage, as Save JSON writes it
    for (const p of SCENARIO_PRESETS) {
      const saved = JSON.parse(serializeTimelineJson(clonePresetTimeline(p))) as Record<string, unknown>;
      await expect(Promise.resolve(h.importMontage!({ scenario: saved }))).resolves.toMatchObject({ montageId: 'm-new' });
    }
  });

  it('lists in montage the ids each field of a film takes, each from its engine list', async () => {
    const h = mascotStudioAgentHandlers(createDoor());
    const { montage } = (await h.listCatalog!({})) as Catalog;
    // One list per field: the two prop lists share names, so a swap must break here
    expect(montage).toEqual({
      formats: VIDEO_FORMAT_IDS,
      backgrounds: BACKGROUND_IDS,
      fx: FX_IDS,
      musicTracks: MUSIC_TRACK_IDS,
      clipProps: PROP_IDS,
      stageProps: STAGE_PROP_IDS,
      entrances: ENTRANCE_IDS,
      exits: EXIT_IDS,
      moveStyles: MOVE_STYLE_IDS,
      gestures: FUR_GESTURES,
    });
    // Each move style listed is one the reader keeps; any other is read as smooth
    const readMove = (moveStyle: string) => normalizeBeat({ moveStyle } as Partial<ScenarioBeat>).moveStyle;
    for (const s of montage.moveStyles) expect(readMove(s)).toBe(s);
    expect(readMove('moonwalk')).toBe('smooth');
    // Each gesture listed is one the reader keeps and a fur character plays
    for (const g of montage.gestures) {
      expect(normalizeBeat({ gesture: g }).gesture).toBe(g);
      expect(gestureMotion(g, 0.5)).not.toEqual(NO_GESTURE);
    }
  });

  it('covers every id a bundled scenario uses, the defaults the reader fills in included', async () => {
    const h = mascotStudioAgentHandlers(createDoor());
    const { montage: m, vector } = (await h.listCatalog!({})) as Catalog;
    expect(SCENARIO_PRESETS.length).toBeGreaterThan(0);
    const missing: string[] = [];
    const need = (list: string[], field: string, id: string | undefined) => {
      if (!list.includes(String(id))) missing.push(`${field} ${id}`);
    };
    for (const p of SCENARIO_PRESETS) {
      const film = normalizeTimeline(clonePresetTimeline(p));
      need(m.formats, 'format', film.format);
      need(m.backgrounds, 'background', film.background);
      need(m.musicTracks, 'music', film.music.trackId);
      for (const fx of film.fxClips) need(m.fx, 'fx', fx.fx);
      for (const s of film.stageClips) {
        need(m.stageProps, 'stage prop', s.prop);
        need(m.entrances, 'entrance', s.entrance);
      }
      for (const c of film.tracks.flatMap((tr) => tr.clips)) {
        need(m.clipProps, 'prop', c.prop);
        need(m.entrances, 'entrance', c.entrance);
        need(m.exits, 'exit', c.exit);
        need(m.moveStyles, 'moveStyle', c.moveStyle);
        if (c.gesture) need(m.gestures, 'gesture', c.gesture);
        if (castIdOf(c.mascot)) continue;
        need(vector.mascots, 'mascot', c.mascot);
        need(vector.styles, 'style', c.style);
        need(vector.themes, 'theme', c.theme);
        need(vector.expressions, 'expression', c.expression);
      }
    }
    // An id the engine has no drawing for falls back to a default picture, with no error
    // anywhere: crash-to-ship showed its 'thinking' and 'celebrating' clips as happy (doc 292 §7.1)
    expect(missing).toEqual([]);
  });
});
