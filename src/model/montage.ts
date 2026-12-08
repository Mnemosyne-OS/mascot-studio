/**
 * A montage: a social-video format, the main characters, a script written as dialogue,
 * optionally a video imported under the characters, and the lines laid out in time.
 * The script is the source; `planLines` turns it into timed lines, keeping the measured
 * length of every line whose voice was already generated.
 */
import type { Character } from './characters';
import { newId } from './characters';

export type FormatId = '9:16' | '1:1' | '4:5' | '16:9';
export interface FormatMeta {
  id: FormatId;
  width: number;
  height: number;
}
export const FORMATS: readonly FormatMeta[] = [
  { id: '9:16', width: 1080, height: 1920 },
  { id: '1:1', width: 1080, height: 1080 },
  { id: '4:5', width: 1080, height: 1350 },
  { id: '16:9', width: 1920, height: 1080 },
];
export function formatMeta(id: string): FormatMeta {
  return FORMATS.find((f) => f.id === id) ?? FORMATS[0];
}

export const MAX_CAST = 3;
/** The entrance plays before the first line; the last line is followed by the goodbye. */
export const LEAD_IN = 0.8;
export const GAP = 0.35;
export const TAIL = 1.2;

export interface MontageLine {
  id: string;
  /** Character id. */
  who: string;
  text: string;
  mood?: string;
  move?: string;
  start: number;
  dur: number;
  /** Length measured from the generated voice; absent = estimated from the words. */
  voicedDur?: number;
}

export interface ImportedVideo {
  name: string;
  /** Object URL of the file, valid for this session only. */
  url: string;
  duration: number;
}

/** A base cut proposed by an agent (IDE agent through the agent door), waiting for the person. */
export interface MontageProposal {
  from: string;
  note: string;
  script: string;
  format?: FormatId;
  cast?: string[];
  at: number;
}

export interface Montage {
  title: string;
  format: FormatId;
  cast: string[];
  script: string;
  lines: MontageLine[];
  video: ImportedVideo | null;
  decor: string;
  subtitles: boolean;
  proposal: MontageProposal | null;
}

export function emptyMontage(): Montage {
  return {
    title: '',
    format: '9:16',
    cast: ['chubi', 'one'],
    script: 'Chubi (joie): ¡Hola! ¿Cómo estás?\nOne: Bonjour ! Comment ça va ?\nChubi (surprise): Et caramelos, on dit comment ?\nOne (fier): Des bonbons !',
    lines: [],
    video: null,
    decor: 'sky',
    subtitles: true,
    proposal: null,
  };
}

export function normalizeMontage(raw: unknown): Montage {
  const base = emptyMontage();
  if (!raw || typeof raw !== 'object') return base;
  const r = raw as Partial<Montage>;
  return {
    title: typeof r.title === 'string' ? r.title : base.title,
    format: FORMATS.some((f) => f.id === r.format) ? (r.format as FormatId) : base.format,
    cast: Array.isArray(r.cast) ? r.cast.filter((c): c is string => typeof c === 'string').slice(0, MAX_CAST) : base.cast,
    script: typeof r.script === 'string' ? r.script : base.script,
    lines: Array.isArray(r.lines) ? r.lines.filter(isLine) : [],
    // The file behind an imported video is gone after a reload: keep its name so the person can bring it back
    video: r.video && typeof r.video.name === 'string' ? { name: r.video.name, url: '', duration: Number(r.video.duration) || 0 } : null,
    decor: typeof r.decor === 'string' ? r.decor : base.decor,
    subtitles: typeof r.subtitles === 'boolean' ? r.subtitles : base.subtitles,
    proposal: r.proposal && typeof r.proposal.script === 'string' ? r.proposal : null,
  };
}

function isLine(v: unknown): v is MontageLine {
  const l = v as Partial<MontageLine>;
  return !!l && typeof l.id === 'string' && typeof l.who === 'string' && typeof l.text === 'string' && Number.isFinite(l.start) && Number.isFinite(l.dur);
}

export interface ParsedLine {
  who: string;
  text: string;
  mood?: string;
  move?: string;
}

export interface ParseResult {
  lines: ParsedLine[];
  /** Speaker names written in the script that are not in the montage's cast. */
  unknown: string[];
}

const SPEAKER = /^\s*([^:()\n]{1,40}?)\s*(?:\(([^)]*)\))?\s*:\s*(.+)$/u;

/**
 * Reads a script written as dialogue: `Name: text` or `Name (mood, move): text`, one per line.
 * A line without a speaker continues the previous one's speaker. Names match the cast
 * case-insensitively; mood and move words are kept only if the engine knows them.
 */
export function parseScript(script: string, cast: Character[], moods: readonly string[], moves: readonly string[]): ParseResult {
  const lines: ParsedLine[] = [];
  const unknown = new Set<string>();
  let last = cast[0]?.id ?? '';
  for (const rawLine of script.split(/\r?\n/)) {
    const text = rawLine.trim();
    if (!text) continue;
    const m = SPEAKER.exec(text);
    if (m) {
      const name = m[1].trim();
      const who = cast.find((c) => c.name.toLowerCase() === name.toLowerCase());
      if (!who) {
        unknown.add(name);
        continue;
      }
      last = who.id;
      const tags = (m[2] ?? '').split(/[,\s]+/).map((s) => s.trim().toLowerCase()).filter(Boolean);
      const mood = tags.find((t) => moods.includes(t));
      const move = tags.find((t) => moves.includes(t));
      lines.push({ who: who.id, text: m[3].trim(), ...(mood ? { mood } : {}), ...(move ? { move } : {}) });
    } else if (last) {
      lines.push({ who: last, text });
    }
  }
  return { lines, unknown: [...unknown] };
}

/** About 2.6 words a second, never under 1.2 s: replaced by the real length once voiced. */
export function estimateDuration(text: string): number {
  const words = text.split(/\s+/).filter(Boolean).length;
  return Math.max(1.2, Math.round((words / 2.6 + 0.3) * 10) / 10);
}

/**
 * Lays the parsed lines out one after the other. A line equal to one already planned
 * (same speaker, same words) keeps its id and its voiced length, so its voice is not lost.
 */
export function planLines(parsed: ParsedLine[], previous: MontageLine[]): MontageLine[] {
  const pool = [...previous];
  let t = LEAD_IN;
  return parsed.map((p) => {
    const at = pool.findIndex((l) => l.who === p.who && l.text === p.text);
    const kept = at >= 0 ? pool.splice(at, 1)[0] : null;
    const dur = kept?.voicedDur ?? estimateDuration(p.text);
    const line: MontageLine = {
      id: kept?.id ?? newId('ml'),
      who: p.who,
      text: p.text,
      ...(p.mood ? { mood: p.mood } : {}),
      ...(p.move ? { move: p.move } : {}),
      start: Math.round(t * 100) / 100,
      dur,
      ...(kept?.voicedDur ? { voicedDur: kept.voicedDur } : {}),
    };
    t += dur + GAP;
    return line;
  });
}

/** Records a generated voice's length, then lays everything out again. */
export function setVoicedDuration(lines: MontageLine[], id: string, seconds: number): MontageLine[] {
  const marked = lines.map((l) => (l.id === id ? { ...l, voicedDur: Math.round(seconds * 100) / 100 } : l));
  return planLines(marked, marked);
}

export function montageDuration(m: Pick<Montage, 'lines' | 'video'>): number {
  const last = m.lines[m.lines.length - 1];
  const spoken = last ? last.start + last.dur + TAIL : LEAD_IN + TAIL;
  // A video whose length could not be read (Infinity, NaN) never stretches the montage
  const video = m.video?.duration ?? 0;
  return Math.max(spoken, Number.isFinite(video) ? video : 0);
}

export interface ActorState {
  /** The line this character is saying now, if any. */
  speaking: MontageLine | null;
  /** The last line said by anyone, at or before t. */
  current: MontageLine | null;
  mood: string;
}

/** Who says what at time t; a speaker keeps the mood of its last line until it speaks again. */
export function actorStateAt(lines: MontageLine[], who: string, t: number, fallbackMood: string): ActorState {
  let current: MontageLine | null = null;
  let mood = fallbackMood;
  let speaking: MontageLine | null = null;
  for (const l of lines) {
    if (l.start > t) break;
    current = l;
    if (l.who === who) {
      if (l.mood) mood = l.mood;
      if (t < l.start + l.dur) speaking = l;
    }
  }
  return { speaking, current, mood };
}

/** The line whose subtitle shows at t (held through the gap after it). */
export function subtitleAt(lines: MontageLine[], t: number): MontageLine | null {
  for (const l of lines) if (t >= l.start && t < l.start + l.dur + GAP) return l;
  return null;
}

/**
 * A base cut written from the characters' own stock lines: each says hello, then they
 * answer each other with their reactions, then each says goodbye. The person edits it after.
 */
export function draftFromLines(cast: Character[]): string {
  const pick = (c: Character, cat: string): string | undefined => c.lines.find((l) => l.cat === cat)?.text;
  const out: string[] = [];
  for (const c of cast) {
    const hello = pick(c, 'hello');
    if (hello) out.push(`${c.name} (${c.favMoods[0] ?? 'joie'}): ${hello}`);
  }
  for (const c of cast) {
    for (const l of c.lines.filter((x) => x.cat === 'react' || x.cat === 'other').slice(0, 2)) out.push(`${c.name}: ${l.text}`);
  }
  for (const c of cast) {
    const bye = pick(c, 'bye');
    if (bye) out.push(`${c.name}: ${bye}`);
  }
  return out.join('\n');
}
