/**
 * The person's montages: one list, each one kept as it was left, each one deletable.
 * The bundled scenarios are montages of this list too, untouched until the person edits one
 * (`presetId` without `scenario`); a deleted one stays deleted (its id is in `seeded`), and a
 * scenario shipped later joins the list once. Kept in localStorage `mascot-studio.montages.v1`.
 * Before this list, the studio held ONE montage (`mascot-studio.timeline`) that a click on a
 * bundled scenario overwrote; that montage becomes the list's current entry on the first read.
 */
import { normalizeTimeline, SCENARIO_PRESETS, type ScenarioTimeline, type VideoFormatId } from '@mascot-engine';
import { clonePresetTimeline } from '../TimelineStudio';
import { voiceText } from '../voiceCache';

export interface MontageEntry {
  id: string;
  /** The bundled scenario it started from, if any. */
  presetId?: string;
  /** Absent while a bundled scenario is untouched. */
  scenario?: ScenarioTimeline;
  updatedAt: number;
}

export interface MontageLibrary {
  items: MontageEntry[];
  currentId: string;
  /** Bundled scenarios already offered once: a deleted one does not come back. */
  seeded: string[];
}

export const LIBRARY_KEY = 'mascot-studio.montages.v1';
export const LEGACY_TIMELINE_KEY = 'mascot-studio.timeline';

type Preset = ScenarioTimeline;
const presetKey = (p: Preset): string => p.id ?? p.title;

/** An empty timeline; `format` is the video format picked on the dashboard (16:9 when absent). */
export function blankScenario(title: string, format?: VideoFormatId): ScenarioTimeline {
  return { version: 2, title, loop: false, tracks: [], ...(format ? { format } : {}) };
}

function newMontageId(): string {
  return `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

/** The montage's timeline; an untouched bundled scenario is cloned from the library. */
export function scenarioOf(entry: MontageEntry | undefined, presets: readonly Preset[] = SCENARIO_PRESETS): ScenarioTimeline {
  if (entry?.scenario) return entry.scenario;
  const preset = entry?.presetId ? presets.find((p) => presetKey(p) === entry.presetId) : undefined;
  return preset ? clonePresetTimeline(preset) : blankScenario(entry?.presetId ?? '');
}

/**
 * Completes a library: offers each bundled scenario not seen yet, drops an untouched one the
 * studio no longer ships (an edited one keeps its own copy), brings in the montage of the
 * one-montage era on the first read, and always leaves a valid current entry.
 */
export function seedLibrary(stored: MontageLibrary | null, legacy: ScenarioTimeline | null, presets: readonly Preset[], blankTitle: string): MontageLibrary {
  const lib: MontageLibrary = stored ? { items: [...stored.items], currentId: stored.currentId, seeded: [...stored.seeded] } : { items: [], currentId: '', seeded: [] };
  for (const p of presets) {
    const key = presetKey(p);
    if (lib.seeded.includes(key)) continue;
    lib.seeded.push(key);
    lib.items.push({ id: `preset:${key}`, presetId: key, updatedAt: 0 });
  }
  const shipped = new Set(presets.map(presetKey));
  lib.items = lib.items.filter((m) => m.scenario || !m.presetId || shipped.has(m.presetId));
  if (!stored && legacy) {
    // A montage cloned from a bundled scenario carries its id as the prefix of every clip id
    const firstClip = normalizeTimeline(legacy).tracks[0]?.clips[0]?.id ?? '';
    const from = firstClip.includes('::') ? firstClip.split('::')[0] : '';
    const own = from ? lib.items.find((m) => m.presetId === from) : undefined;
    if (own) {
      own.scenario = legacy;
      own.updatedAt = Date.now();
      lib.currentId = own.id;
    } else {
      const id = newMontageId();
      lib.items.unshift({ id, scenario: legacy, updatedAt: Date.now() });
      lib.currentId = id;
    }
  }
  if (lib.items.length === 0) lib.items.push({ id: newMontageId(), scenario: blankScenario(blankTitle), updatedAt: Date.now() });
  if (!lib.items.some((m) => m.id === lib.currentId)) lib.currentId = lib.items[0]!.id;
  return lib;
}

function isLibrary(v: unknown): v is MontageLibrary {
  const o = v as MontageLibrary | null;
  return !!o && Array.isArray(o.items) && typeof o.currentId === 'string' && Array.isArray(o.seeded);
}

export function readLibrary(blankTitle: string, presets: readonly Preset[] = SCENARIO_PRESETS): MontageLibrary {
  let stored: MontageLibrary | null = null;
  let legacy: ScenarioTimeline | null = null;
  try {
    const raw = window.localStorage.getItem(LIBRARY_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : null;
    stored = isLibrary(parsed) ? parsed : null;
    if (raw && !stored) console.warn('[mascot-studio] montage list unreadable, rebuilt from the bundled scenarios');
  } catch (err) {
    console.warn('[mascot-studio] montage list unreadable:', err);
  }
  if (!stored) {
    try {
      const raw = window.localStorage.getItem(LEGACY_TIMELINE_KEY);
      legacy = raw ? normalizeTimeline(JSON.parse(raw) as ScenarioTimeline) : null;
    } catch (err) {
      console.warn('[mascot-studio] previous montage unreadable:', err);
    }
  }
  return seedLibrary(stored, legacy, presets, blankTitle);
}

/** False when the browser refused (storage full): the change lives in this window only. */
export function writeLibrary(lib: MontageLibrary): boolean {
  try {
    window.localStorage.setItem(LIBRARY_KEY, JSON.stringify(lib));
    return true;
  } catch (err) {
    console.warn('[mascot-studio] montage list not saved:', err);
    return false;
  }
}

/** The spoken texts of a montage, as the voice cache names them. */
export function voiceTextsOf(s: ScenarioTimeline): Set<string> {
  const out = new Set<string>();
  for (const tr of normalizeTimeline(s).tracks) for (const c of tr.clips) {
    const text = voiceText(c.caption ?? '');
    if (text) out.add(text);
  }
  return out;
}

export interface Removal {
  lib: MontageLibrary;
  removed: MontageEntry | null;
  /** Texts only the removed montage spoke: their cached voices can go. */
  orphanTexts: Set<string>;
  wasCurrent: boolean;
}

/** Takes a montage out; the current one passes to its neighbour, or to a blank one when none is left. */
export function removeMontage(lib: MontageLibrary, id: string, blankTitle: string, presets: readonly Preset[] = SCENARIO_PRESETS): Removal {
  const at = lib.items.findIndex((m) => m.id === id);
  if (at < 0) return { lib, removed: null, orphanTexts: new Set(), wasCurrent: false };
  const removed = lib.items[at]!;
  const items = lib.items.filter((m) => m.id !== id);
  const kept = new Set<string>();
  for (const m of items) for (const text of voiceTextsOf(scenarioOf(m, presets))) kept.add(text);
  const orphanTexts = new Set([...voiceTextsOf(scenarioOf(removed, presets))].filter((text) => !kept.has(text)));
  const wasCurrent = lib.currentId === id;
  let currentId = lib.currentId;
  if (items.length === 0) {
    const blank: MontageEntry = { id: newMontageId(), scenario: blankScenario(blankTitle), updatedAt: Date.now() };
    items.push(blank);
    currentId = blank.id;
  } else if (wasCurrent) {
    currentId = items[Math.min(at, items.length - 1)]!.id;
  }
  return { lib: { ...lib, items, currentId }, removed, orphanTexts, wasCurrent };
}

/** A montage of its own for `scenario`: a blank one, or a film written elsewhere (an agent's). */
export function newMontageEntry(scenario: ScenarioTimeline): MontageEntry {
  return { id: newMontageId(), scenario, updatedAt: Date.now() };
}

/** `entry` goes first and becomes current; every other montage is kept as it was. */
export function withNewMontage(lib: MontageLibrary, entry: MontageEntry): MontageLibrary {
  return { ...lib, items: [entry, ...lib.items], currentId: entry.id };
}

/** A new empty montage in the given format, made current. */
export function addBlankMontage(lib: MontageLibrary, title: string, format?: VideoFormatId): MontageLibrary {
  return withNewMontage(lib, newMontageEntry(blankScenario(title, format)));
}

/** The current montage takes a new timeline. */
export function withCurrentScenario(lib: MontageLibrary, next: ScenarioTimeline): MontageLibrary {
  const at = lib.items.findIndex((m) => m.id === lib.currentId);
  if (at < 0) return lib;
  const items = lib.items.slice();
  items[at] = { ...items[at]!, scenario: next, updatedAt: Date.now() };
  return { ...lib, items };
}
