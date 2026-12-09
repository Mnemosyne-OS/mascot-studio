/**
 * The person's own characters inside the multi-track montage (TimelineStudio).
 * A clip names one with `mascot: "cast:<character id>"`; mascot-lib keeps the id as it is and
 * hands the actor back to the app (`drawActor`), which draws it:
 * - a fur creature from its stage in capture mode, stepped by the timeline's own clock;
 * - anything else falls back to the library (a vector character is a plain mascot clip).
 */
import { computeEntrance, computeExit, drawSignboard, type MascotSpec } from '@mascot-engine';
import type { FurPuppet, FurRig } from '../engines/furPuppet';
import { moodFor } from '../engines/moods';
import { gestureMotion } from './furGestures';
import type { Character, FurConfig } from '../model/characters';
import { isLightKey } from '../model/lights';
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
export function stepsFor(last: number | null, t: number): { steps: number; frame: number } {
  const frame = Math.floor(t * STAGE_FPS + 1e-6);
  if (last === null || frame < last) return { steps: 1, frame };
  return { steps: Math.min(frame - last, MAX_STEPS_PER_DRAW), frame };
}

interface Entry {
  character: Character;
  puppet: FurPuppet;
  /** What the stage showed at its last step: every draw of the frame copies from here. */
  cache: HTMLCanvasElement;
  lastFrame: number | null;
  /** The timeline time and the body's turn (furBody) of the last picture the stage drew. */
  poseTime?: number;
  poseKey?: string;
  cfgKey: string;
  /** The lights of the clip being drawn, laid over the sheet's; null when the clip has none. */
  clipLights?: Record<string, string | number> | null;
  mood?: string;
  talk?: boolean;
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

/**
 * What moves a fur creature's PICTURE, on top of its place, in the mascot's 400-unit space: the
 * entrance and the exit (its pop included, so the sign it holds pops with it), the hop or waddle
 * of a path (walkBobY, walkRot), and the part of its gesture that moves or scales it. A turning
 * entrance or exit turns the body (furBody), never the picture like a flat card. The stage plays
 * the creature's idle breathing.
 */
export function furMotion(spec: MascotSpec, localT: number): { dx: number; dy: number; rot: number; sx: number; sy: number; alpha: number } {
  const ent = computeEntrance(spec.entrance ?? 'none', localT, spec.entranceDuration);
  const out = computeExit(spec.exit ?? 'none', Number(spec.exitIn), spec.exitDuration);
  const g = gestureMotion(spec.gesture, localT - (Number(spec.gestureAt) || 0));
  return {
    dx: ent.dx + out.dx + g.dx,
    dy: ent.dy + out.dy + (Number(spec.walkBobY) || 0) + g.dy,
    rot: ent.rot + out.rot + (Number(spec.walkRot) || 0),
    sx: (ent.yaw === undefined ? ent.sx : ent.sy) * (out.yaw === undefined ? out.sx : out.sy) * g.scale,
    sy: ent.sy * out.sy * g.scale,
    alpha: ent.alpha * out.alpha,
  };
}

// How far a creature turns: three-quarters toward the side it faces, near profile while it walks
const FACE_YAW = 0.5;
const TRAVEL_YAW = 1.1;

function smoothstep(a: number, b: number, v: number): number {
  const x = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return x * x * (3 - 2 * x);
}

/**
 * Whether the clip sets the creature to face left. A waddle, a hop or a sprint hands over `flipX`
 * as the way its path goes (a flat mascot is mirrored toward it): the clip's own is `restFlipX`.
 */
function facesLeft(spec: Pick<MascotSpec, 'flipX' | 'restFlipX'>): boolean {
  return Boolean(spec.restFlipX ?? spec.flipX);
}

/**
 * Which way a creature's body points, in radians about the vertical axis: 0 faces the camera,
 * above 0 turns toward the right of the stage. A flat mascot is mirrored to face left; a 3D one
 * turns three-quarters. Walking sideways, it turns toward where it goes, then back the way its
 * clip stands as the path ends (a creature set to face left faces left again on arrival), with
 * every walking style.
 */
export function facingYaw(spec: Pick<MascotSpec, 'flipX' | 'restFlipX' | 'travelDir' | 'travelU'>): number {
  const rest = facesLeft(spec) ? -FACE_YAW : 0;
  const dir = Math.sign(Number(spec.travelDir) || 0);
  if (!dir) return rest;
  const u = Number(spec.travelU) || 0;
  const walking = smoothstep(0, 0.1, u) * (1 - smoothstep(0.85, 1, u));
  return rest + (dir * TRAVEL_YAW - rest) * walking;
}

/** How the stage turns and squashes the creature's body (see FurRig). */
export function furBody(spec: MascotSpec, localT: number): FurRig {
  const ent = computeEntrance(spec.entrance ?? 'none', localT, spec.entranceDuration);
  const out = computeExit(spec.exit ?? 'none', Number(spec.exitIn), spec.exitDuration);
  const g = gestureMotion(spec.gesture, localT - (Number(spec.gestureAt) || 0));
  return { rx: g.rx, ry: facingYaw(spec) + (ent.yaw ?? 0) + (out.yaw ?? 0) + g.ry, rz: g.rz, s: g.squash };
}

// Where a creature holds its sign, in its own units (400 per `size`, feet at 0, the body about
// 320 tall): at the side it faces, under mid-height, so the board stands beside the head and the
// speech bubble's room above it stays free. The board is the vector mascots' one, made bigger: a
// creature has no arm to hold it close, and a sign is read from across the stage.
const FUR_SIGN_HAND_X = 150;
const FUR_SIGN_HAND_Y = -150;
export const FUR_SIGN_SCALE = 1.6;

/**
 * Where and how `drawSignboard` draws a creature's sign: the hand at (x, y) in pixels from its
 * feet, `unit` pixels per mascot unit, the board's size against a sticker's, its text, the side
 * (mirrored = held at its left) and the clip's palette.
 */
export interface FurSign {
  x: number;
  y: number;
  unit: number;
  scale: number;
  text: string;
  mirrored: boolean;
  themeId?: string;
}

/**
 * The sign a cast actor holds (`prop: "sign"`, the Hand palette's sign and its text), placed
 * around its feet in pixels; null for any other prop. It is held at the side the clip faces, all
 * along the clip: a walk turns the body, never moves the sign. Its colours follow the clip's
 * theme, like a sticker's sign.
 */
export function furSign(spec: MascotSpec & { size: number }): FurSign | null {
  if (spec.prop !== 'sign') return null;
  const unit = spec.size / 400;
  const mirrored = facesLeft(spec);
  return {
    x: (mirrored ? -1 : 1) * FUR_SIGN_HAND_X * unit,
    y: FUR_SIGN_HAND_Y * unit,
    unit,
    scale: FUR_SIGN_SCALE,
    text: String(spec.signText ?? ''),
    mirrored,
    ...(spec.theme ? { themeId: spec.theme } : {}),
  };
}

/** The look a clip plays: the sheet's, with the clip's own lights over its lights when it has some. */
export function clipFur(c: Character, clipLights?: Record<string, string | number> | null): FurConfig {
  const fur = c.fur ?? {};
  if (!clipLights) return fur;
  const own = Object.fromEntries(Object.entries(fur).filter(([k]) => !isLightKey(k)));
  return { ...own, ...clipLights };
}

export class FurActorRig {
  private readonly entries = new Map<string, Entry>();
  /** The timeline time of the frame being drawn; set by the owner before each draw. */
  time = 0;
  private eco = false;

  /** Light mode for every stage, and for the ones attached later; an export turns it off. */
  setEco(on: boolean): void {
    if (on === this.eco) return;
    this.eco = on;
    for (const entry of this.entries.values()) entry.puppet.send({ eco: on });
  }

  attach(character: Character, puppet: FurPuppet): void {
    const cache = document.createElement('canvas');
    cache.width = 540;
    cache.height = 540;
    const entry: Entry = { character, puppet, cache, lastFrame: null, cfgKey: '' };
    this.entries.set(character.id, entry);
    if (this.eco) puppet.send({ eco: true });
    this.sendCfg(entry);
  }

  detach(characterId: string): void {
    this.entries.delete(characterId);
  }

  /** A character changed in its sheet: the stage takes its new look. */
  update(character: Character): void {
    const entry = this.entries.get(character.id);
    if (!entry) return;
    entry.character = character;
    this.sendCfg(entry);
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
    entry.clipLights = spec.lights ?? null;
    this.sendCfg(entry);
    this.pump(entry, spec, localT);
    const s = spec as MascotSpec & { x: number; y: number; size: number };
    const box = furDrawBox(s);
    const m = furMotion(spec, localT);
    // Gone (an exit finished, an entrance not started): the stage keeps stepping, nothing drawn
    if (m.alpha <= 0.01 || m.sx <= 0.01 || m.sy <= 0.01) return true;
    const k = s.size / 400;
    const feetX = s.x;
    const feetY = box.top + box.side * FUR_FEET_IN_STAGE;
    ctx.save();
    ctx.globalAlpha *= m.alpha;
    // Moved and squashed around its feet, like a library mascot. Never mirrored: facing left is
    // a turn of its body on the stage (furBody), and the text of its sign stays readable
    ctx.translate(feetX + m.dx * k, feetY + m.dy * k);
    if (m.rot) ctx.rotate(m.rot);
    ctx.scale(m.sx, m.sy);
    ctx.drawImage(entry.cache, box.left - feetX, box.top - feetY, box.side, box.side);
    const sign = furSign(s);
    if (sign) drawSignboard(ctx, sign);
    ctx.restore();
    return true;
  };

  private sendCfg(entry: Entry): void {
    const cfg = clipFur(entry.character, entry.clipLights);
    const key = JSON.stringify(cfg);
    if (key === entry.cfgKey) return;
    entry.cfgKey = key;
    entry.puppet.setLook(cfg);
  }

  private pump(entry: Entry, spec: MascotSpec, localT: number): void {
    const gate = stepsFor(entry.lastFrame, this.time);
    if (gate.steps === 0) {
      this.repose(entry, spec, localT);
      return;
    }
    const c = entry.character;
    const order: Parameters<FurPuppet['send']>[0] = {};
    const mood = moodFor(c, String(spec.expression ?? 'happy'));
    if (mood !== entry.mood) order.mood = mood;
    const rms = typeof spec.speechRms === 'number' ? spec.speechRms : 0;
    const talk = rms > 0.03 || !!spec.autoTalk || spec.expression === 'talking';
    if (talk !== entry.talk) order.talk = talk;
    order.amp = talk && rms > 0 ? Math.min(1, rms * 1.6) : -1;
    entry.puppet.send(order);
    entry.mood = mood;
    entry.talk = talk;
    // Mood and talk apply from the next step (a message). The body's turn is set right away, so
    // the frame drawn now shows the pose of this time, played, scrubbed or exported alike
    const body = furBody(spec, localT);
    entry.puppet.rig(body);
    for (let i = 0; i < gate.steps; i++) entry.puppet.frame();
    this.keepPicture(entry);
    entry.lastFrame = gate.frame;
    entry.poseTime = this.time;
    entry.poseKey = `${poseKeyOf(body)}|${entry.cfgKey}`;
  }

  /**
   * The timeline stands still and the clip changed under it (turned to face the other way, a
   * gesture moved): the stage draws the same instant again with the new turn, so the body agrees
   * with its sign. A redraw between two stage frames while playing (a 60 Hz screen) is not one:
   * the time moved on, and the next frame takes the pose.
   */
  private repose(entry: Entry, spec: MascotSpec, localT: number): void {
    if (this.time !== entry.poseTime) return;
    const body = furBody(spec, localT);
    // A new look (a clip's lights changed) is drawn again too
    const key = `${poseKeyOf(body)}|${entry.cfgKey}`;
    if (key === entry.poseKey) return;
    entry.puppet.rig(body);
    entry.puppet.redraw();
    this.keepPicture(entry);
    entry.poseKey = key;
  }

  /** Copies what the stage shows into the entry's picture, which every draw of the frame uses. */
  private keepPicture(entry: Entry): void {
    const src = entry.puppet.canvas();
    const cctx = entry.cache.getContext('2d');
    if (src && cctx) {
      cctx.clearRect(0, 0, entry.cache.width, entry.cache.height);
      cctx.drawImage(src, 0, 0, entry.cache.width, entry.cache.height);
    }
  }
}

/** A body's turn as a key: the same clip at the same time always gives the same one. */
function poseKeyOf(r: FurRig): string {
  return `${r.rx}|${r.ry}|${r.rz}|${r.s}`;
}
