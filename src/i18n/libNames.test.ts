import { describe, expect, it } from 'vitest';
import { BACKGROUNDS, EXPRESSIONS, FX_EFFECTS, MASCOTS, MUSIC_TRACKS, PROPS, STAGE_PROPS, STYLES, THEME_IDS } from '@mascot-engine';
import { libName, type LibKind } from './libNames';
import { translate, type Key } from './strings';

const tOf = (lang: 'en' | 'fr' | 'es') => (key: Key) => translate(lang, key);

/** Every id of mascot-lib the studio shows by name, with the library's own (French) label. */
const SHOWN: Array<[LibKind, Array<{ id: string; label?: string }>]> = [
  ['bg', BACKGROUNDS],
  ['fx', FX_EFFECTS],
  ['style', STYLES],
  ['exp', EXPRESSIONS],
  ['prop', PROPS],
  ['stage', STAGE_PROPS],
  ['theme', THEME_IDS.map((id) => ({ id }))],
  ['role', MASCOTS.map((m) => ({ id: m.id }))],
  ['mood', MUSIC_TRACKS],
];

describe('mascot-lib names in the person language', () => {
  it('has an English and a Spanish name for every name the studio shows', () => {
    const missing: string[] = [];
    for (const [kind, rows] of SHOWN) {
      for (const row of rows) {
        for (const lang of ['en', 'es'] as const) {
          const name = libName(tOf(lang), kind, row.id, '\u0000');
          if (name === '\u0000') missing.push(`${lang} ${kind}.${row.id}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it('translates what mascot-lib writes in French', () => {
    expect(libName(tOf('en'), 'fx', 'fire', 'Prod en Feu')).toBe('Fire');
    expect(libName(tOf('es'), 'exp', 'angry', 'Vénère')).toBe('Furioso');
    expect(libName(tOf('en'), 'bg', 'sky', 'Ciel & Collines')).toBe('Sky and hills');
    expect(libName(tOf('en'), 'music', 'none', 'Aucune musique')).toBe('No music');
    // Under a clip: a fur creature's mood and a vector expression alike
    expect(libName(tOf('en'), 'face', 'colere')).toBe('Anger');
    expect(libName(tOf('es'), 'face', 'panicked')).not.toBe('panicked');
  });

  it('keeps the library label for a name it does not translate (a music track title)', () => {
    expect(libName(tOf('es'), 'music', 'arcade-loop', 'Arcade Cartoon')).toBe('Arcade Cartoon');
  });
});
