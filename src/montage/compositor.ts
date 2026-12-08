/**
 * Draws one frame of a montage on a 2D canvas: the imported video (or a decor), the main
 * characters standing in a row, and the subtitle of the line being said.
 * Fur creatures are told what to do by message, stepped one frame, then their WebGL canvas
 * is copied in the same task (see furPuppet.ts). Vector mascots are drawn by mascot-lib.
 */
import { drawMascot, drawSceneBackgroundCropped } from '@mascot-engine';
import type { FurPuppet } from '../engines/furPuppet';
import { defaultMood, moodFor } from '../engines/moods';
import type { Character } from '../model/characters';
import { actorStateAt, subtitleAt, type Montage, type MontageLine } from '../model/montage';

export interface StageActor {
  character: Character;
  /** Present for fur creatures once their stage answered. */
  puppet: FurPuppet | null;
}

export interface VoiceClip {
  envelope30fps: number[];
}

export interface FrameInput {
  montage: Montage;
  actors: StageActor[];
  /** Lip-sync envelopes of the generated voices, by line id. */
  voices: Map<string, VoiceClip>;
  video: HTMLVideoElement | null;
}

interface PuppetMemo {
  mood?: string;
  talk?: boolean;
  listen?: boolean;
  lastLine?: string;
  facing?: number;
  t?: number;
}

/** What each fur puppet was last told, so a frame sends only what changed. */
export type PuppetMemory = WeakMap<FurPuppet, PuppetMemo>;
export function newPuppetMemory(): PuppetMemory {
  return new WeakMap();
}

export interface Slot {
  x: number;
  ground: number;
  size: number;
}

/** Characters stand in a row on a ground line at 80 % of the height. */
export function slotsFor(count: number, width: number, height: number): Slot[] {
  const n = Math.max(1, count);
  const size = Math.min(width / (n + 0.35), height * (width < height ? 0.34 : 0.55));
  return Array.from({ length: count }, (_, i) => ({ x: (width * (i + 1)) / (n + 1), ground: height * 0.8, size }));
}

function amplitudeAt(voices: Map<string, VoiceClip>, line: MontageLine, t: number): number {
  const env = voices.get(line.id)?.envelope30fps;
  if (!env || !env.length) return -1;
  const i = Math.floor((t - line.start) * 30);
  return i >= 0 && i < env.length ? Math.min(1, env[i] * 1.6) : 0;
}

function drawCover(ctx: CanvasRenderingContext2D, video: HTMLVideoElement, width: number, height: number): void {
  const vw = video.videoWidth || width;
  const vh = video.videoHeight || height;
  const k = Math.max(width / vw, height / vh);
  const w = vw * k;
  const h = vh * k;
  ctx.drawImage(video, (width - w) / 2, (height - h) / 2, w, h);
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const out: string[] = [];
  let cur = '';
  for (const word of text.split(/\s+/)) {
    const next = cur ? `${cur} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && cur) {
      out.push(cur);
      cur = word;
    } else cur = next;
  }
  if (cur) out.push(cur);
  return out.slice(0, 3);
}

function drawSubtitle(ctx: CanvasRenderingContext2D, text: string, width: number, height: number): void {
  const fs = Math.round(Math.min(width, height) * 0.052);
  ctx.save();
  ctx.font = `700 ${fs}px system-ui, -apple-system, 'Segoe UI', sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const lines = wrap(ctx, text, width * 0.84);
  const lh = fs * 1.25;
  const boxH = lines.length * lh + fs * 0.7;
  const boxW = Math.min(width * 0.92, Math.max(...lines.map((l) => ctx.measureText(l).width)) + fs * 1.2);
  const y = height * 0.9 - boxH / 2;
  // Video pixels, not interface: a dark plate under white text reads on any picture
  ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
  ctx.beginPath();
  ctx.roundRect((width - boxW) / 2, y, boxW, boxH, fs * 0.4);
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  lines.forEach((l, i) => ctx.fillText(l, width / 2, y + fs * 0.35 + lh * (i + 0.5)));
  ctx.restore();
}

/**
 * Draws the frame at time t. `memory` carries what was sent to each puppet between frames.
 * Fur orders sent now apply from the next frame: a lag of 1/30 s nobody sees.
 */
export function drawMontageFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  input: FrameInput,
  t: number,
  memory: PuppetMemory
): void {
  const { montage, actors, voices, video } = input;
  ctx.clearRect(0, 0, width, height);
  if (video && video.readyState >= 2) drawCover(ctx, video, width, height);
  else drawSceneBackgroundCropped(ctx, montage.decor, t, width, height);

  const slots = slotsFor(actors.length, width, height);
  actors.forEach((actor, i) => {
    const c = actor.character;
    const slot = slots[i];
    const state = actorStateAt(montage.lines, c.id, t, defaultMood(c));
    const mood = moodFor(c, state.mood);
    const amp = state.speaking ? amplitudeAt(voices, state.speaking, t) : 0;

    if (c.engine === 'fur') {
      const puppet = actor.puppet;
      const canvas = puppet?.canvas();
      if (!puppet || !canvas) return;
      const memo = memory.get(puppet) ?? {};
      // Going back in time (a seek) replays the entrance and the moves
      if (memo.t !== undefined && t < memo.t - 0.05) memo.lastLine = undefined;
      const order: Parameters<FurPuppet['send']>[0] = {};
      const facing = actors.length > 1 ? (i < (actors.length - 1) / 2 ? 0.35 : i > (actors.length - 1) / 2 ? -0.35 : 0) : 0;
      if (memo.facing !== facing) order.pose = { ry: facing };
      if (memo.mood !== mood) order.mood = mood;
      const talk = !!state.speaking;
      if (memo.talk !== talk) order.talk = talk;
      const listen = !talk && !!state.current && state.current.who !== c.id && t < state.current.start + state.current.dur;
      if (memo.listen !== listen) order.listen = listen;
      order.amp = talk ? amp : -1;
      const lineKey = state.speaking?.id ?? (t < 0.5 ? 'intro' : memo.lastLine);
      if (lineKey !== memo.lastLine) {
        if (lineKey === 'intro') order.move = 'pop';
        else if (state.speaking?.move) order.move = state.speaking.move;
      }
      puppet.send(order);
      memory.set(puppet, { mood, talk, listen, lastLine: lineKey, facing, t });
      puppet.frame();
      // The creature fills about half of its stage: draw the stage larger so both engines match in size
      const side = slot.size * 1.9;
      ctx.drawImage(canvas, slot.x - side / 2, slot.ground - side * 0.72, side, side);
    } else if (c.vector) {
      drawMascot(
        ctx,
        {
          mascot: c.vector.mascot,
          style: c.vector.style,
          theme: c.vector.theme,
          expression: state.speaking ? (amp > 0.05 ? 'talking' : mood) : mood,
          speechRms: amp > 0 ? amp : 0,
          autoTalk: !!state.speaking && amp < 0,
          entrance: 'pop',
          shadow: true,
          flipX: slots.length > 1 && i > (slots.length - 1) / 2,
          x: slot.x,
          y: slot.ground - slot.size / 2,
          size: slot.size,
        },
        t
      );
    }
  });

  if (montage.subtitles) {
    const sub = subtitleAt(montage.lines, t);
    if (sub) drawSubtitle(ctx, sub.text, width, height);
  }
}
