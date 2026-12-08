/**
 * The person's own characters inside the multi-track montage (TimelineStudio).
 * A clip names one with `mascot: "cast:<character id>"`; mascot-lib keeps the id as it is and
 * hands the actor back to the app (`drawActor`), which draws it:
 * - a fur creature from its stage in capture mode, stepped by the timeline's own clock;
 * - anything else falls back to the library (a vector character is a plain mascot clip).
 */
import type { MascotSpec } from '@mascot-engine';
import type { FurPuppet } from '../engines/furPuppet';
import { moodFor } from '../engines/moods';
import type { Character } from '../model/characters';
import type { CharacterVoiceProfile } from '../voiceProfiles';

export const CAST_PREFIX = 'cast:';

export function castActorId(c: Pick<Character, 'id'>): string {
  return `${CAST_PREFIX}${c.id}`;
}

/** The character id a clip names, or null for a library mascot. */
export function castIdOf(mascot: string | undefined | null): string | null {
  return typeof mascot === 'string' && mascot.startsWith(CAST_PREFIX) ? mascot.slice(CAST_PREFIX.length) : null;
}

/** The ids of the cast characters a timeline uses, each once. */
export function castIdsIn(tracks: ReadonlyArray<{ clips: ReadonlyArray<{ mascot?: string }> }>): string[] {
  const ids = new Set<string>();
  for (const tr of tracks) for (const c of tr.clips) {
    const id = castIdOf(c.mascot);
    if (id) ids.add(id);
  }
  return [...ids];
}

/** A cast character's voice, seen as the montage's voice profile of its clips. */
export function castVoiceProfile(c: Character): CharacterVoiceProfile {
  return {
    mascotId: castActorId(c),
    engine: c.voice.engine,
    voice: c.voice.voice,
    ...(c.voice.clone ? { clone: c.voice.clone } : {}),
    browserRate: 1,
    browserPitch: 1,
  };
}

/** The stage runs at 30 frames a second of TIMELINE time, never one step per redraw. */
export const STAGE_FPS = 30;
const MAX_STEPS_PER_DRAW = 4;

/**
 * How many 1/30 s steps the stage needs to reach time `t`, given the last frame it reached.
 * A jump back (a seek, a loop, an export starting at 0) restarts the clock with one step.
 */
export function stepsFor(last: number | null, t: number): { steps: number; frame: number; restart: boolean } {
  const frame = Math.floor(t * STAGE_FPS + 1e-6);
  if (last === null || frame < last) return { steps: 1, frame, restart: true };
  return { steps: Math.min(frame - last, MAX_STEPS_PER_DRAW), frame, restart: false };
}

interface Entry {
  character: Character;
  puppet: FurPuppet;
  /** What the stage showed at its last step: every draw of the frame copies from here. */
  cache: HTMLCanvasElement;
  lastFrame: number | null;
  cfgKey: string;
  mood?: string;
  talk?: boolean;
  lastLocal?: number;
}

// Measured on the capture stage (540 px, 2026-12-08), creature at rest after 2 s (neutral and
// joy alike): the body spans 73 % of the stage's height and its feet sit at 98 % of it. The stage
// frames every creature alike (fit() steps back for long fur and big shapes). A library mascot of
// size S is about 0.8 S tall and stands at y + 0.4 S (mascot-lib's bubble starts at y - 0.4 S).
const FUR_HEIGHT_IN_STAGE = 0.73;
const FUR_FEET_IN_STAGE = 0.98;

/** Where a fur stage's picture goes for an actor a library mascot would draw at (x, y, size). */
export function furDrawBox(spec: { x: number; y: number; size: number }): { left: number; top: number; side: number } {
  const side = (spec.size * 0.8) / FUR_HEIGHT_IN_STAGE;
  const ground = spec.y + spec.size * 0.4;
  return { left: spec.x - side / 2, top: ground - side * FUR_FEET_IN_STAGE, side };
}

export class FurActorRig {
  private readonly entries = new Map<string, Entry>();
  /** The timeline time of the frame being drawn; set by the owner before each draw. */
  time = 0;

  attach(character: Character, puppet: FurPuppet): void {
    const cache = document.createElement('canvas');
    cache.width = 540;
    cache.height = 540;
    const entry: Entry = { character, puppet, cache, lastFrame: null, cfgKey: '' };
    this.entries.set(character.id, entry);
    this.sendCfg(entry, character);
  }

  detach(characterId: string): void {
    this.entries.delete(characterId);
  }

  /** A character changed in its sheet: the stage takes its new look. */
  update(character: Character): void {
    const entry = this.entries.get(character.id);
    if (!entry) return;
    entry.character = character;
    this.sendCfg(entry, character);
  }

  has(characterId: string): boolean {
    return this.entries.has(characterId);
  }

  /** Waits until every listed character's stage answered, or the time runs out (false). */
  async whenReady(ids: readonly string[], timeoutMs = 15_000): Promise<boolean> {
    const until = Date.now() + timeoutMs;
    while (!ids.every((id) => this.entries.has(id))) {
      if (Date.now() > until) return false;
      await new Promise((r) => setTimeout(r, 100));
    }
    return true;
  }

  /** mascot-lib's `drawActor`: true when the actor is a cast character (drawn, or not ready yet). */
  readonly draw = (ctx: CanvasRenderingContext2D, spec: MascotSpec, localT: number): boolean => {
    const id = castIdOf(spec.mascot);
    if (!id) return false;
    const entry = this.entries.get(id);
    // A stage still starting, or a character deleted since: nothing drawn, never a stand-in mascot
    if (!entry) return true;
    this.pump(entry, spec, localT);
    const s = spec as MascotSpec & { x: number; y: number; size: number };
    const box = furDrawBox(s);
    ctx.save();
    if (spec.flipX) {
      ctx.translate(s.x * 2, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(entry.cache, box.left, box.top, box.side, box.side);
    ctx.restore();
    return true;
  };

  private sendCfg(entry: Entry, c: Character): void {
    const key = JSON.stringify(c.fur ?? {});
    if (key === entry.cfgKey) return;
    entry.cfgKey = key;
    entry.puppet.send({ cfg: c.fur ?? {} });
  }

  private pump(entry: Entry, spec: MascotSpec, localT: number): void {
    const gate = stepsFor(entry.lastFrame, this.time);
    if (gate.steps === 0) return;
    const c = entry.character;
    const order: Parameters<FurPuppet['send']>[0] = {};
    const mood = moodFor(c, String(spec.expression ?? 'happy'));
    if (mood !== entry.mood) order.mood = mood;
    const rms = typeof spec.speechRms === 'number' ? spec.speechRms : 0;
    const talk = rms > 0.03 || !!spec.autoTalk || spec.expression === 'talking';
    if (talk !== entry.talk) order.talk = talk;
    order.amp = talk && rms > 0 ? Math.min(1, rms * 1.6) : -1;
    // A clip starting (its local time went back) plays the creature's entrance
    const newClip = gate.restart || entry.lastLocal === undefined || localT < entry.lastLocal - 0.05;
    if (newClip && spec.entrance && spec.entrance !== 'none') order.move = 'pop';
    entry.puppet.send(order);
    entry.mood = mood;
    entry.talk = talk;
    entry.lastLocal = localT;
    // Orders apply from the next step; the WebGL picture is read in the same task as the step
    for (let i = 0; i < gate.steps; i++) entry.puppet.frame();
    const src = entry.puppet.canvas();
    const cctx = entry.cache.getContext('2d');
    if (src && cctx) {
      cctx.clearRect(0, 0, entry.cache.width, entry.cache.height);
      cctx.drawImage(src, 0, 0, entry.cache.width, entry.cache.height);
    }
    entry.lastFrame = gate.frame;
  }
}
