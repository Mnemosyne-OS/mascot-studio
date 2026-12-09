/**
 * agentActions.ts — What an agent (the IDE's, the voice assistant) can do in MascotStudio
 * through the agent door (doc 149): read the deck, make and dress characters, give them
 * lines and a voice, load a bundled scenario or a film the agent wrote in the montage and
 * generate its voices with the montage screen's own code. Exporting the video stays the
 * person's click.
 */
import {
  BACKGROUND_IDS,
  ENTRANCE_IDS,
  EXIT_IDS,
  EXPRESSION_IDS,
  FX_IDS,
  MASCOT_IDS,
  MOVE_STYLE_IDS,
  MUSIC_TRACK_IDS,
  parseTimelineJson,
  PROP_IDS,
  STAGE_PROP_IDS,
  STYLE_IDS,
  THEME_IDS,
  VIDEO_FORMAT_IDS,
  type NormalizedTimeline,
  type ScenarioTimeline,
} from '@mascot-engine';
import type { MnemoAgentHandlers } from './sdk/mnemo-sdk';
import {
  FAMILIES,
  FUR_ACCS,
  FUR_COSTUMES,
  FUR_EARS,
  FUR_EYES,
  FUR_MOODS,
  FUR_MOUTHS,
  FUR_MOVES,
  FUR_RENDERS,
  FUR_SCENARIOS,
  FUR_SHAPES,
  LINE_CATEGORIES,
  type Character,
  type LineCategory,
} from './model/characters';
import { FUR_GESTURES } from './montage/furGestures';
import { localizedPresets } from './montage/presetText';
import type { TimelineSnapshot } from './montage/useLegacyTimeline';

export type ViewId = 'deck' | 'character' | 'montage';

export interface StudioStateSnapshot {
  view: ViewId;
  selected: string;
  characters: Array<{ id: string; name: string; family: string; engine: string; lines: number; favMoods: string[] }>;
  montage: TimelineSnapshot;
}

export interface LookPatch {
  name?: string;
  render?: string;
  shape?: string;
  color?: string;
  eyes?: string;
  mouth?: string;
  ears?: string;
  accessory?: string;
  costume?: string;
  night?: boolean;
  style?: string;
  theme?: string;
}

export interface StudioDoor {
  getState: () => StudioStateSnapshot;
  createCharacter: (name: string, render: string, shape: string, color: string) => Character;
  configureCharacter: (id: string, patch: LookPatch) => Character;
  setVoice: (id: string, voice: { engine?: string; voice?: string; clone?: string; speed?: number }) => Character;
  addLine: (id: string, text: string, cat: LineCategory, lang: string) => Character;
  loadScenario: (scenarioId: string) => { scenarioId: string; title: string; tracks: number; duration: number };
  /** A film the agent wrote, already checked: a NEW montage of the list, opened in the editor. */
  importMontage: (film: ScenarioTimeline) => { montageId: string; title: string; tracks: number; duration: number };
  openView: (view: ViewId, id?: string) => void;
  generateVoices: () => Promise<{ generated: number }>;
}

function str(raw: Record<string, unknown> | undefined, key: string, max = 200): string | undefined {
  const v = raw?.[key];
  if (v === undefined) return undefined;
  if (typeof v !== 'string') throw new Error(`${key} must be a string`);
  const s = v.trim();
  if (s.length > max) throw new Error(`${key} is longer than ${max} characters`);
  return s;
}

function oneOf(name: string, val: string | undefined, allowed: readonly string[]): void {
  if (val !== undefined && !allowed.includes(val)) throw new Error(`Invalid ${name} "${val}". Valid values: ${allowed.join(', ')}`);
}

function characterId(door: StudioDoor, raw: Record<string, unknown> | undefined): string {
  const id = str(raw, 'id', 80);
  if (!id) throw new Error('id is required. Call getState for the characters.');
  if (!door.getState().characters.some((c) => c.id === id)) throw new Error(`Unknown character "${id}". Call getState first.`);
  return id;
}

const COLOR = /^#[0-9a-f]{6}$/i;
/** The engines that run on this machine. A cloud engine costs money: the door never sets one (effect `write`). */
export const LOCAL_TTS_ENGINES = ['qwen3', 'chatterbox', 'piper'] as const;

/** The largest film the door takes, as JSON text: the montage list lives in localStorage. */
export const MAX_FILM_BYTES = 512 * 1024;

/**
 * The film's JSON text. The host hands over an object: the manifest declares one, and the host
 * refuses a string for it. The JSON text is taken too, for a caller that skips that check.
 */
function filmText(raw: Record<string, unknown> | undefined): string {
  const v = raw?.scenario;
  if (v === undefined || v === null || v === '') throw new Error('scenario is required: the montage as a JSON object, as Save JSON writes it');
  if (typeof v === 'string') return v;
  if (typeof v !== 'object' || Array.isArray(v)) throw new Error('scenario must be a JSON object, as Save JSON writes it');
  return JSON.stringify(v);
}

/** A clip id used twice: voices and selections are kept by clip id, so two clips would share one. */
function repeatedClipId(film: NormalizedTimeline): string | null {
  const lists = [film.tracks.flatMap((tr) => tr.clips.map((c) => c.id)), film.fxClips.map((f) => f.id), film.stageClips.map((s) => s.id)];
  for (const ids of lists) {
    const seen = new Set<string>();
    for (const id of ids) {
      if (seen.has(id)) return id;
      seen.add(id);
    }
  }
  return null;
}

/** Checks a film the agent wrote with the montage screen's own reader (Import JSON); refusals say what to fix. */
function checkFilm(raw: Record<string, unknown> | undefined): NormalizedTimeline {
  const text = filmText(raw);
  const bytes = new TextEncoder().encode(text).byteLength;
  if (bytes > MAX_FILM_BYTES) throw new Error(`scenario is ${Math.ceil(bytes / 1024)} KB; the limit is ${MAX_FILM_BYTES / 1024} KB`);
  let film: NormalizedTimeline;
  try {
    film = parseTimelineJson(text);
  } catch (err) {
    const code = err instanceof Error ? err.message : String(err);
    if (code === 'INVALID_TIMELINE_JSON') throw new Error('scenario is not valid JSON');
    if (code === 'TIMELINE_EMPTY_BEATS') throw new Error('scenario holds no clip: give it tracks, each with its clips');
    throw new Error(`scenario was refused: ${code}`);
  }
  const twice = repeatedClipId(film);
  if (twice) throw new Error(`clip id "${twice}" is used twice: give every clip its own id`);
  return film;
}

export function mascotStudioAgentHandlers(door: StudioDoor): MnemoAgentHandlers {
  return {
    // agent-actions:begin
    getState: async () => door.getState(),
    listCatalog: async () => ({
      families: FAMILIES,
      fur: { renders: FUR_RENDERS, shapes: FUR_SHAPES, eyes: FUR_EYES, mouths: FUR_MOUTHS, ears: FUR_EARS, accessories: FUR_ACCS, costumes: FUR_COSTUMES, moods: FUR_MOODS, scenarios: FUR_SCENARIOS, moves: FUR_MOVES },
      vector: { mascots: MASCOT_IDS, styles: STYLE_IDS, themes: THEME_IDS, expressions: EXPRESSION_IDS },
      lineCategories: LINE_CATEGORIES,
      scenarios: localizedPresets('en').map((p) => ({ id: p.id, title: p.title })),
      // What each field of a film takes (importMontage). The reader keeps an unknown background, fx,
      // prop, entrance, exit, gesture or music id as written, so this is an agent's only way to know
      // one. A clip's prop is what its character holds, a stage clip's prop an object of the set:
      // the two lists share names, never a field. A gesture is a move of a fur character's body.
      montage: {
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
      },
    }),
    createCharacter: async (raw) => {
      const render = str(raw, 'render', 40) ?? 'fourrure';
      const shape = str(raw, 'shape', 40) ?? 'boule';
      const color = str(raw, 'color', 7) ?? '#c9a27a';
      oneOf('render', render, FUR_RENDERS);
      oneOf('shape', shape, FUR_SHAPES);
      if (!COLOR.test(color)) throw new Error('color must look like #a1b2c3');
      const c = door.createCharacter(str(raw, 'name', 40) || 'Pompon', render, shape, color);
      return { id: c.id, say: c.name };
    },
    configureCharacter: async (raw) => {
      const id = characterId(door, raw);
      const patch: LookPatch = {
        name: str(raw, 'name', 40),
        render: str(raw, 'render', 40),
        shape: str(raw, 'shape', 40),
        color: str(raw, 'color', 7),
        eyes: str(raw, 'eyes', 40),
        mouth: str(raw, 'mouth', 40),
        ears: str(raw, 'ears', 40),
        accessory: str(raw, 'accessory', 40),
        costume: str(raw, 'costume', 40),
        style: str(raw, 'style', 40),
        theme: str(raw, 'theme', 40),
        ...(typeof raw?.night === 'boolean' ? { night: raw.night } : {}),
      };
      oneOf('render', patch.render, FUR_RENDERS);
      oneOf('shape', patch.shape, FUR_SHAPES);
      oneOf('eyes', patch.eyes, FUR_EYES);
      oneOf('mouth', patch.mouth, FUR_MOUTHS);
      oneOf('ears', patch.ears, FUR_EARS);
      oneOf('accessory', patch.accessory, FUR_ACCS);
      oneOf('costume', patch.costume, FUR_COSTUMES);
      oneOf('style', patch.style, STYLE_IDS);
      oneOf('theme', patch.theme, THEME_IDS);
      if (patch.color !== undefined && !COLOR.test(patch.color)) throw new Error('color must look like #a1b2c3');
      const c = door.configureCharacter(id, patch);
      return { id: c.id, say: c.name };
    },
    setVoice: async (raw) => {
      const id = characterId(door, raw);
      const speed = raw?.speed;
      if (speed !== undefined && (typeof speed !== 'number' || speed < 0.7 || speed > 1.4)) throw new Error('speed must be a number from 0.7 to 1.4');
      const engine = str(raw, 'engine', 30);
      oneOf('engine', engine, LOCAL_TTS_ENGINES);
      const c = door.setVoice(id, { engine, voice: str(raw, 'voice', 60), clone: str(raw, 'clone', 80), ...(typeof speed === 'number' ? { speed } : {}) });
      return { voice: c.voice };
    },
    addLine: async (raw) => {
      const id = characterId(door, raw);
      const text = str(raw, 'text', 280);
      if (!text) throw new Error('text is required');
      const cat = (str(raw, 'category', 20) ?? 'other') as LineCategory;
      oneOf('category', cat, LINE_CATEGORIES);
      const c = door.addLine(id, text, cat, str(raw, 'lang', 8) || 'fr');
      return { lines: c.lines.length };
    },
    loadScenario: async (raw) => {
      const scenarioId = str(raw, 'scenarioId', 80);
      if (!scenarioId) throw new Error('scenarioId is required. Call listCatalog for the scenarios.');
      oneOf('scenarioId', scenarioId, localizedPresets('en').map((p) => String(p.id)));
      return door.loadScenario(scenarioId);
    },
    importMontage: async (raw) => door.importMontage(checkFilm(raw)),
    openView: async (raw) => {
      const view = str(raw, 'view', 20) as ViewId | undefined;
      oneOf('view', view, ['deck', 'character', 'montage']);
      if (!view) throw new Error('view is required');
      const id = raw?.id === undefined ? undefined : characterId(door, raw);
      door.openView(view, id);
      return { view };
    },
    generateVoices: async () => door.generateVoices(),
    // agent-actions:end
  };
}
