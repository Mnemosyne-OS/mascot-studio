/**
 * Expressions of both engines under one roof. A fur creature knows 10 moods, a vector mascot
 * 16 expressions; a montage line may name either, and each engine draws the closest one it has.
 */
import { EXPRESSION_IDS } from '@mascot-engine';
import { FUR_MOODS, FUR_MOVES, type Character } from '../model/characters';

const FUR_TO_VECTOR: Record<string, string> = {
  neutre: 'deadpan',
  joie: 'happy',
  rire: 'excited',
  surprise: 'shocked',
  amour: 'love',
  mefiance: 'smug',
  colere: 'angry',
  peur: 'panicked',
  tristesse: 'crying',
  sommeil: 'sleepy',
};

const VECTOR_TO_FUR: Record<string, string> = {
  happy: 'joie',
  excited: 'rire',
  shocked: 'surprise',
  panicked: 'peur',
  confused: 'mefiance',
  smug: 'mefiance',
  deadpan: 'neutre',
  crying: 'tristesse',
  eureka: 'surprise',
  sleepy: 'sommeil',
  angry: 'colere',
  love: 'amour',
  dizzy: 'surprise',
  facepalm: 'tristesse',
  talking: 'joie',
  proud: 'joie',
};

/** Every mood or expression word a script may use. */
export const ALL_MOODS: readonly string[] = [...FUR_MOODS, ...EXPRESSION_IDS];
export const ALL_MOVES: readonly string[] = FUR_MOVES;

export function moodsOf(c: Character): readonly string[] {
  return c.engine === 'fur' ? FUR_MOODS : EXPRESSION_IDS;
}

export function defaultMood(c: Character): string {
  return c.favMoods[0] ?? (c.engine === 'fur' ? 'joie' : 'happy');
}

/** The mood this character's engine can draw for a word of either engine. */
export function moodFor(c: Character, mood: string): string {
  if (c.engine === 'fur') return (FUR_MOODS as readonly string[]).includes(mood) ? mood : VECTOR_TO_FUR[mood] ?? 'joie';
  return EXPRESSION_IDS.includes(mood) ? mood : FUR_TO_VECTOR[mood] ?? 'happy';
}
