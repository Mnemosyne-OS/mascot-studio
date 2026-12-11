/**
 * The cast: every character of the deck, fur creatures (the chubi family, drawn by the fur
 * stage) and vector mascots (drawn by mascot-lib), with what makes each one a character:
 * a voice, key expressions, favourite scenarios and stock lines.
 * Pure data and pure functions; persistence lives in `castStore.ts`.
 */
import { MASCOTS, defaultStyleForMascot } from '@mascot-engine';

export type Family = 'chubi' | 'noel' | 'kawaii' | 'cli' | 'human';
export const FAMILIES: readonly Family[] = ['chubi', 'noel', 'kawaii', 'cli', 'human'];

export type LineCategory = 'hello' | 'react' | 'bye' | 'other';
export const LINE_CATEGORIES: readonly LineCategory[] = ['hello', 'react', 'bye', 'other'];

export interface CharacterLine {
  id: string;
  text: string;
  lang: string;
  cat: LineCategory;
}

export interface CharacterVoice {
  /** Host TTS engine id (qwen3, piper, chatterbox). */
  engine: string;
  /** Language code for qwen3, voice id for piper. */
  voice: string;
  /** Named clone of the host voice library (qwen3 only). */
  clone?: string;
  /** The words used to design the voice, kept so the person can make it again. */
  desc?: string;
  speed?: number;
}

/** Settings sent as-is to the fur stage (`cfg` message); unknown keys are ignored there. */
export type FurConfig = Record<string, string | number>;

export interface VectorLook {
  mascot: string;
  style: string;
  theme: string;
}

export interface Character {
  id: string;
  name: string;
  family: Family;
  engine: 'fur' | 'vector';
  fur?: FurConfig;
  vector?: VectorLook;
  traits: string[];
  /** Fur moods or vector expressions starred as key expressions. */
  favMoods: string[];
  /** Fur scenarios starred as favourites. */
  favScenarios: string[];
  lines: CharacterLine[];
  voice: CharacterVoice;
  /** Transparent PNG data URL taken by the fur stage; vector thumbnails are drawn live. */
  thumb?: string;
  /** Shipped with the app: can be edited, not deleted. */
  builtin?: boolean;
  /** A builtin's name in each language; shown in the person's language until they rename it. */
  names?: Partial<Record<string, string>>;
  updatedAt: number;
}

export const FUR_RENDERS = ['fourrure', 'cartoon', 'argile', 'holo', 'croquis', 'pixel'] as const;
export const FUR_SHAPES = ['boule', 'oeuf', 'poire', 'haricot', 'mochi', 'carre', 'triangle', 'goutte'] as const;
/** Body numbers of each shape preset, as the fur stage defines them: width, height, depth, squareness, flare, tip. */
export const FUR_SHAPE_PARAMS: Record<string, readonly [number, number, number, number, number, number]> = {
  boule: [1.06, 0.95, 1.02, 0, 0, 0],
  oeuf: [0.9, 1.15, 0.95, 0, 0.15, 0.1],
  poire: [1.0, 1.05, 1.0, 0, 0.55, 0],
  haricot: [1.32, 0.84, 1.0, 0.1, 0, 0],
  mochi: [1.28, 0.7, 1.12, 0.25, 0.25, 0],
  carre: [1.05, 1.0, 1.0, 0.85, 0, 0],
  triangle: [1.15, 1.05, 1.0, 0.3, 0.6, 0.75],
  goutte: [0.95, 1.15, 0.95, 0, 0.3, 0.6],
};

/** The settings a shape preset writes: its name and all its body numbers, so a custom shape never lingers. */
export function shapePatch(shape: string): FurConfig {
  const [w, h, d, sq, tp, pt] = FUR_SHAPE_PARAMS[shape] ?? FUR_SHAPE_PARAMS.boule!;
  return { shape, w, h, d, sq, tp, pt };
}

/** Iris, ski-mask lens and frame, and mask colours the fur stage offers. */
export const FUR_IRIS = ['#6b8f3a', '#4f7fb8', '#8a5a2b', '#c9902f', '#3f8a7a', '#7a4fb8', '#b83a3a', '#2c2c2c'];
export const FUR_LENSES = ['#ff7a1a', '#2f8cff', '#b04cff', '#22d3a6', '#ffcf3a', '#3a3a3a'];
export const FUR_FRAMES = ['#f2f2f2', '#111111', '#e63946', '#2f8cff', '#ffcf3a', '#22d3a6'];
export const FUR_MASKS = ['#111111', '#2a1a12', '#ffffff', '#f1e3c8', '#7a1f2b', '#1f3a7a', '#2f6b3a', '#6a3fa0'];

/** The fur stage's own defaults, read when a setting was never written. */
export const FUR_DEFAULTS: FurConfig = {
  shape: 'boule', fur: '#8a5a3c', len: 0.3, shag: 0.6, eye: 1, gap: 0.36, eyeY: 0.1, iris: '#6b8f3a', slit: 0, ears: 'aucune', acc: 'aucun',
  render: 'fourrure', costume: 'aucun', eyeStyle: 'realiste', mouth: 'humaine', lens: '#ff7a1a', frame: '#f2f2f2', mask: '#2a1a12', maskAmt: 0.45, maskSize: 1, night: 0,
  lids: 1, earX: 0.55, earY: 0.78, earTilt: 0, earCol: '',
  ...shapePatch('boule'),
};

/**
 * A creature's settings as the fur stage reads them: its defaults, then its shape preset's body
 * numbers, then what was saved. A creature saved before the numbers were written gets its preset's.
 */
export function effectiveFur(cfg: FurConfig | undefined): FurConfig {
  const shape = String(cfg?.shape ?? 'boule');
  return { ...FUR_DEFAULTS, ...(FUR_SHAPE_PARAMS[shape] ? shapePatch(shape) : {}), ...(cfg ?? {}) };
}

export const FUR_COLORS = ['#8a5a3c', '#c9a27a', '#e8e2d6', '#3a3644', '#d46a2a', '#e58fb0', '#9b7bff', '#5aa9e6', '#3fb8a8', '#7fae4a', '#d9c34a', '#c0392b'];
export const FUR_EYES = ['realiste', 'lumineux', 'cartoon', 'visiere'] as const;
export const FUR_MOUTHS = ['humaine', 'chat', 'croc', 'monstre', 'zip', 'led', 'aucune'] as const;
export const FUR_EARS = ['aucune', 'rondes', 'pointues', 'lapin'] as const;
export const FUR_ACCS = ['aucun', 'noeud', 'antenne', 'couronne', 'chapeau', 'pere-noel', 'lutin', 'bois', 'diademe'] as const;
/** Christmas accessories: chosen on purpose, never drawn by a random look. */
export const SEASONAL_ACCS: readonly string[] = ['pere-noel', 'lutin', 'bois'];
export const FUR_COSTUMES = ['aucun', 'citrouille', 'crane', 'momie', 'luchador', 'fantome', 'diable'] as const;
export const FUR_MOODS = ['neutre', 'joie', 'rire', 'surprise', 'amour', 'mefiance', 'colere', 'peur', 'tristesse', 'sommeil'] as const;
export const FUR_SCENARIOS = ['brillant', 'cafe', 'hyperfocus', 'trampoline', 'zigzag', 'idee', 'gateau'] as const;
export const FUR_SCENARIO_LEN: Record<string, number> = { brillant: 8, cafe: 6, hyperfocus: 9, trampoline: 4, zigzag: 6, idee: 8, gateau: 26 };
/** One-shot moves the fur puppet plays when told (`move` message). */
export const FUR_MOVES = ['pop', 'saut', 'tourne', 'hoche', 'non', 'trepigne', 'danse', 'fier', 'salto', 'tremble', 'popout'] as const;

/**
 * A whole new look in one click: shape, fur, eyes, mask, mouth, ears and accessory drawn at
 * random from the stage's own choices. The render and the day/night light are kept (`keep`),
 * the person chose them on purpose; a costume is never drawn, it would hide the face.
 */
export function randomFur(rand: () => number = Math.random, keep: FurConfig = {}): FurConfig {
  const pick = <V,>(list: readonly V[]): V => list[Math.min(list.length - 1, Math.floor(rand() * list.length))]!;
  const between = (lo: number, hi: number) => Math.round((lo + rand() * (hi - lo)) * 100) / 100;
  return {
    ...shapePatch(pick(FUR_SHAPES)),
    fur: pick(FUR_COLORS),
    len: between(0.12, 0.7),
    shag: between(0.2, 1),
    eyeStyle: pick(FUR_EYES),
    eye: between(0.8, 1.35),
    gap: between(0.28, 0.44),
    eyeY: between(0, 0.25),
    iris: pick(FUR_IRIS),
    slit: rand() < 0.25 ? 1 : 0,
    lids: rand() < 0.8 ? 1 : 0,
    lens: pick(FUR_LENSES),
    frame: pick(FUR_FRAMES),
    mask: pick(FUR_MASKS),
    maskAmt: between(0, 0.7),
    maskSize: between(0.8, 1.6),
    mouth: pick(FUR_MOUTHS.filter((m) => m !== 'aucune')),
    ears: pick(FUR_EARS),
    earX: between(0.4, 0.7),
    earY: between(0.6, 0.9),
    earTilt: between(-0.4, 0.4),
    earCol: rand() < 0.3 ? pick(FUR_COLORS) : '',
    acc: rand() < 0.6 ? 'aucun' : pick(FUR_ACCS.filter((a) => !SEASONAL_ACCS.includes(a))),
    costume: 'aucun',
    render: keep.render ?? FUR_DEFAULTS.render!,
    night: keep.night ?? FUR_DEFAULTS.night!,
  };
}

let seq = 0;
/** A short unique id; the time part keeps ids from two sessions apart. */
export function newId(prefix: string): string {
  seq = (seq + 1) % 1e6;
  return `${prefix}-${Date.now().toString(36)}-${seq.toString(36)}-${Math.floor(Math.random() * 1296).toString(36)}`;
}

function line(text: string, lang: string, cat: LineCategory): CharacterLine {
  return { id: newId('l'), text, lang, cat };
}

/** The chubi family shipped with the app: the original creatures of the Mascottes cartridge. */
export function builtinChubis(): Character[] {
  const base = { engine: 'fur' as const, family: 'chubi' as const, builtin: true, favScenarios: [], traits: [], updatedAt: 0 };
  return [
    {
      ...base,
      id: 'chubi',
      name: 'Chubi',
      fur: { shape: 'boule', fur: '#c9a27a', len: 0.42, shag: 0.6, eyeStyle: 'realiste', iris: '#8a5a2b', ears: 'rondes', mouth: 'humaine', night: 1 },
      favMoods: ['joie', 'surprise', 'amour'],
      favScenarios: ['brillant', 'trampoline'],
      lines: [line('Coucou, c’est moi, Chubi !', 'fr', 'hello'), line('Ooooh, c’est quoi ce truc ?', 'fr', 'react'), line('Au revoir les amis !', 'fr', 'bye')],
      voice: { engine: 'qwen3', voice: 'fr', desc: 'petite voix aiguë et rieuse' },
    },
    {
      ...base,
      id: 'one',
      name: 'One',
      fur: { shape: 'boule', fur: '#3a3644', len: 0.3, shag: 0.5, eyeStyle: 'visiere', lens: '#3a3a3a', frame: '#111111', ears: 'rondes', mouth: 'aucune', night: 1 },
      favMoods: ['joie', 'mefiance'],
      favScenarios: ['hyperfocus'],
      lines: [line('Salut, moi c’est One.', 'fr', 'hello'), line('Hmm… intéressant.', 'fr', 'react')],
      voice: { engine: 'qwen3', voice: 'fr', desc: 'voix grave et calme' },
    },
    {
      ...base,
      id: 'chuba',
      name: 'Chuba',
      fur: { shape: 'oeuf', fur: '#8a5a3c', len: 0.55, shag: 0.8, eyeStyle: 'realiste', iris: '#6b8f3a', ears: 'aucune', mouth: 'humaine', night: 1 },
      favMoods: ['joie', 'rire'],
      favScenarios: ['cafe'],
      lines: [line('Bonjour, je suis Chuba !', 'fr', 'hello')],
      voice: { engine: 'qwen3', voice: 'fr', desc: 'voix chaleureuse' },
    },
    // The cast of the bundled film "MascotStudio in 30 seconds" (montage/films): their ids are the
    // ones its tracks name, so a person who made them in the app keeps a single copy
    {
      ...base,
      id: 'c-mxeb8251-p-6a',
      name: 'Zouzou',
      fur: {"shape": "triangle", "fur": "#d46a2a", "render": "fourrure", "len": 0.35, "night": 1},
      favMoods: ['joie'],
      lines: [],
      voice: { engine: 'qwen3', voice: 'fr' },
    },
    {
      ...base,
      id: 'c-mxebeksl-1h-z4',
      name: 'Grumi',
      fur: {"shape": "poire", "fur": "#9b7bff", "render": "fourrure", "len": 0.35, "night": 1, "w": 1, "h": 1.05, "d": 1, "sq": 0, "tp": 0.55, "pt": 0, "eyeStyle": "visiere", "iris": "#2c2c2c", "eye": 0.71, "gap": 0.29, "eyeY": 0.33, "lens": "#3a3a3a", "frame": "#000000", "mouth": "monstre", "ears": "pointues"},
      favMoods: ['joie'],
      lines: [],
      voice: { engine: 'qwen3', voice: 'fr' },
    },
    {
      ...base,
      id: 'c-mxebffhd-1i-r0',
      name: 'Mistigri',
      fur: {"shape": "", "fur": "#5aa9e6", "render": "croquis", "len": 0.35, "night": 1, "eyeStyle": "cartoon", "iris": "#2c2c2c", "w": 0.8163670015864624, "h": 0.9485866439714435, "d": 1, "sq": 0.85, "tp": 0, "pt": 0},
      favMoods: ['joie'],
      lines: [],
      voice: { engine: 'qwen3', voice: 'fr' },
    },
  ];
}

/** The Christmas pack: fur creatures in 3D like the chubis, with their seasonal accessories. */
export function builtinNoel(): Character[] {
  const base = { engine: 'fur' as const, family: 'noel' as const, builtin: true, traits: [], updatedAt: 0 };
  return [
    {
      ...base,
      id: 'noel-santa',
      name: 'Père Noël',
      names: { en: 'Santa', fr: 'Père Noël', es: 'Papá Noel' },
      fur: { ...shapePatch('poire'), fur: '#c8102e', len: 0.3, shag: 0.5, eyeStyle: 'realiste', iris: '#4f7fb8', mouth: 'humaine', ears: 'aucune', acc: 'pere-noel', night: 1 },
      favMoods: ['joie', 'rire', 'amour'],
      favScenarios: ['gateau'],
      lines: [
        line('Ho ho ho ! Joyeux Noël !', 'fr', 'hello'),
        line('Ho ho ho! Merry Christmas!', 'en', 'hello'),
        line('¡Jo, jo, jo! ¡Feliz Navidad!', 'es', 'hello'),
        line('Tu as été sage cette année ?', 'fr', 'react'),
        line('À l’année prochaine !', 'fr', 'bye'),
      ],
      voice: { engine: 'qwen3', voice: 'fr', desc: 'voix grave, chaleureuse et joviale' },
    },
    {
      ...base,
      id: 'noel-renne',
      name: 'Comète',
      names: { en: 'Comet', fr: 'Comète', es: 'Cometa' },
      fur: { ...shapePatch('oeuf'), fur: '#8a5a3c', len: 0.32, shag: 0.6, eyeStyle: 'cartoon', iris: '#2c2c2c', mask: '#f1e3c8', maskAmt: 0.5, mouth: 'humaine', ears: 'pointues', acc: 'bois', night: 1 },
      favMoods: ['joie', 'surprise'],
      favScenarios: ['trampoline', 'zigzag'],
      lines: [line('Prêts pour la tournée ?', 'fr', 'hello'), line('Ready for the big night?', 'en', 'hello'), line('¿Listos para el gran viaje?', 'es', 'hello')],
      voice: { engine: 'qwen3', voice: 'fr', desc: 'voix jeune et pleine d’énergie' },
    },
    {
      ...base,
      id: 'noel-pimpin',
      name: 'Pimpin',
      fur: { ...shapePatch('goutte'), fur: '#7fae4a', len: 0.22, shag: 0.4, eyeStyle: 'lumineux', iris: '#6b8f3a', mouth: 'chat', ears: 'pointues', earTilt: -0.2, acc: 'lutin', night: 1 },
      favMoods: ['joie', 'rire'],
      favScenarios: ['idee', 'hyperfocus'],
      lines: [line('Les cadeaux sont presque prêts !', 'fr', 'hello'), line('The presents are almost ready!', 'en', 'hello'), line('¡Los regalos ya casi están!', 'es', 'hello')],
      voice: { engine: 'qwen3', voice: 'fr', desc: 'petite voix rapide et malicieuse' },
    },
    {
      ...base,
      id: 'noel-praline',
      name: 'Praline',
      fur: { ...shapePatch('mochi'), fur: '#3fb8a8', len: 0.28, shag: 0.5, eyeStyle: 'cartoon', iris: '#8a5a2b', mouth: 'humaine', ears: 'pointues', earCol: '#e58fb0', acc: 'lutin', night: 1 },
      favMoods: ['joie', 'amour'],
      favScenarios: ['gateau', 'brillant'],
      lines: [line('Un paquet de plus, et on a fini !', 'fr', 'hello'), line('One more parcel and we’re done!', 'en', 'hello'), line('¡Un paquete más y terminamos!', 'es', 'hello')],
      voice: { engine: 'qwen3', voice: 'fr', desc: 'voix douce et enjouée' },
    },
    {
      ...base,
      id: 'noel-reine',
      name: 'Reine Flocon',
      names: { en: 'Queen Snowflake', fr: 'Reine Flocon', es: 'Reina Copo' },
      fur: { ...shapePatch('oeuf'), fur: '#bfe0f7', len: 0.4, shag: 0.7, eyeStyle: 'lumineux', iris: '#4f7fb8', mouth: 'humaine', ears: 'aucune', acc: 'diademe', night: 1 },
      favMoods: ['amour', 'mefiance'],
      favScenarios: ['brillant'],
      lines: [line('Que la neige tombe !', 'fr', 'hello'), line('Let it snow!', 'en', 'hello'), line('¡Que caiga la nieve!', 'es', 'hello')],
      voice: { engine: 'qwen3', voice: 'fr', desc: 'voix claire, posée et royale' },
    },
  ];
}

/**
 * Builtins shown in the person's language: a builtin whose name is still one of its shipped names
 * takes the one of this language. A name the person wrote stays as written.
 */
export function localizeNames(cast: Character[], lang: string): Character[] {
  let changed = false;
  const out = cast.map((c) => {
    if (!c.builtin || !c.names) return c;
    const wanted = c.names[lang] ?? c.names.en;
    if (!wanted || c.name === wanted || !Object.values(c.names).includes(c.name)) return c;
    changed = true;
    return { ...c, name: wanted };
  });
  return changed ? out : cast;
}

/** The vector mascots of mascot-lib, one character each. */
export function builtinVectors(): Character[] {
  return MASCOTS.map((m) => ({
    id: `v-${m.id}`,
    name: m.name,
    family: m.family === 'cli' ? 'cli' : m.family === 'human' ? 'human' : 'kawaii',
    engine: 'vector' as const,
    vector: { mascot: m.id, style: defaultStyleForMascot(m.id), theme: 'kawaii' },
    traits: [],
    favMoods: [],
    favScenarios: [],
    lines: [],
    voice: { engine: 'qwen3', voice: 'fr' },
    builtin: true,
    updatedAt: 0,
  }));
}

/** A new fur creature from the "new character" panel. */
export function createFurCharacter(name: string, render: string, shape: string, color: string): Character {
  return {
    id: newId('c'),
    name: name.trim() || 'Pompon',
    family: 'chubi',
    engine: 'fur',
    fur: { shape, fur: color, render, len: render === 'fourrure' ? 0.35 : 0.2, night: 1 },
    traits: [],
    favMoods: ['joie'],
    favScenarios: [],
    lines: [],
    voice: { engine: 'qwen3', voice: 'fr' },
    updatedAt: Date.now(),
  };
}

/**
 * Merges what was saved with what the app ships: every builtin is present once,
 * a saved builtin keeps the person's edits, and saved creations follow in their order.
 * Chubis come first in the deck.
 */
export function mergeCast(saved: Character[] | null | undefined): Character[] {
  const byId = new Map((saved ?? []).filter(isCharacter).map((c) => [c.id, c]));
  const builtins = [...builtinChubis(), ...builtinNoel(), ...builtinVectors()].map((b) => {
    const s = byId.get(b.id);
    byId.delete(b.id);
    // The shipped names follow the app, even for a copy saved before they existed
    return s ? { ...b, ...s, names: b.names, builtin: true } : b;
  });
  const own = [...byId.values()];
  const chubis = [...builtins.filter((c) => c.family === 'chubi'), ...own.filter((c) => c.family === 'chubi')];
  return [...chubis, ...builtins.filter((c) => c.family !== 'chubi'), ...own.filter((c) => c.family !== 'chubi')];
}

export function isCharacter(v: unknown): v is Character {
  if (!v || typeof v !== 'object') return false;
  const c = v as Partial<Character>;
  return (
    typeof c.id === 'string' &&
    typeof c.name === 'string' &&
    (c.engine === 'fur' || c.engine === 'vector') &&
    Array.isArray(c.lines) &&
    !!c.voice &&
    typeof c.voice === 'object'
  );
}

/** The style a deck filter matches: the fur render, or the vector style. */
export function styleOf(c: Character): string {
  return c.engine === 'fur' ? String(c.fur?.render ?? 'fourrure') : c.vector?.style ?? 'cartoon';
}

export function updateCharacter(cast: Character[], id: string, patch: Partial<Character>): Character[] {
  return cast.map((c) => (c.id === id ? { ...c, ...patch, id: c.id, updatedAt: Date.now() } : c));
}

/** A copy that is the person's own (not builtin), named "<name> 2". */
export function duplicateCharacter(c: Character): Character {
  return {
    ...structuredClone(c),
    id: newId('c'),
    name: `${c.name} 2`,
    builtin: false,
    lines: c.lines.map((l) => ({ ...l, id: newId('l') })),
    updatedAt: Date.now(),
  };
}

export function toggleIn(list: string[], value: string, on: boolean): string[] {
  const has = list.includes(value);
  if (on && !has) return [...list, value];
  if (!on && has) return list.filter((v) => v !== value);
  return list;
}
