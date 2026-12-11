// @vitest-environment node
import { BACKGROUNDS, EXPRESSION_IDS, STYLE_IDS } from '@mascot-engine';
import { describe, expect, it } from 'vitest';
import { ALL_MOODS, moodFor } from '../engines/moods';
import { WRITTEN, type Key } from '../i18n/strings';
import {
  builtinChubis,
  createFurCharacter,
  duplicateCharacter,
  FUR_ACCS,
  FUR_COSTUMES,
  FUR_EARS,
  FUR_EYES,
  FUR_MOODS,
  FUR_MOUTHS,
  FUR_RENDERS,
  FUR_SCENARIOS,
  FUR_SHAPES,
  localizeNames,
  mergeCast,
  randomFur,
  SEASONAL_ACCS,
  styleOf,
  toggleIn,
  updateCharacter,
  type Character,
} from './characters';

describe('the deck', () => {
  it('puts the chubi creatures first, then the vector families, then the person’s own', () => {
    const own = { ...createFurCharacter('Pompon', 'argile', 'oeuf', '#9b7bff'), family: 'kawaii' as const };
    const cast = mergeCast([own]);
    expect(cast.slice(0, 3).map((c) => c.id)).toEqual(['chubi', 'one', 'chuba']);
    expect(cast[cast.length - 1].id).toBe(own.id);
    expect(cast.filter((c) => c.id === 'chubi')).toHaveLength(1);
  });

  it('keeps the person’s edits to a builtin and drops what is not a character', () => {
    const edited = updateCharacter(builtinChubis(), 'chubi', { name: 'Chubichou', favMoods: ['rire'] });
    const cast = mergeCast([...edited, { id: 'broken' } as never]);
    const chubi = cast.find((c) => c.id === 'chubi')!;
    expect(chubi.name).toBe('Chubichou');
    expect(chubi.favMoods).toEqual(['rire']);
    expect(chubi.builtin).toBe(true);
    expect(cast.some((c) => c.id === 'broken')).toBe(false);
  });

  it('a duplicate is the person’s own, with new line ids', () => {
    const chubi = builtinChubis()[0];
    const copy = duplicateCharacter(chubi);
    expect(copy.builtin).toBe(false);
    expect(copy.id).not.toBe(chubi.id);
    expect(copy.lines.map((l) => l.id)).not.toEqual(chubi.lines.map((l) => l.id));
    expect(copy.lines.map((l) => l.text)).toEqual(chubi.lines.map((l) => l.text));
  });

  it('filters by the fur render or the vector style', () => {
    expect(styleOf(createFurCharacter('A', 'holo', 'boule', '#000000'))).toBe('holo');
    expect(styleOf(mergeCast(null).find((c) => c.id === 'v-krab')!)).toBe('cli-block');
  });

  it('toggles a favourite without duplicates', () => {
    expect(toggleIn(['a'], 'a', true)).toEqual(['a']);
    expect(toggleIn(['a'], 'b', true)).toEqual(['a', 'b']);
    expect(toggleIn(['a', 'b'], 'a', false)).toEqual(['b']);
  });
});

describe('moods across the two engines', () => {
  it('draws the closest mood each engine has', () => {
    const fur = builtinChubis()[0];
    const vec = mergeCast(null).find((c) => c.engine === 'vector')!;
    expect(moodFor(fur, 'shocked')).toBe('surprise');
    expect(moodFor(fur, 'colere')).toBe('colere');
    expect(moodFor(vec, 'tristesse')).toBe('crying');
    expect(moodFor(vec, 'proud')).toBe('proud');
    for (const m of ALL_MOODS) {
      expect(FUR_MOODS as readonly string[]).toContain(moodFor(fur, m));
      expect(EXPRESSION_IDS).toContain(moodFor(vec, m));
    }
  });
});

describe('every id shown on screen has a label', () => {
  it('in en, fr and es', () => {
    const ids: string[] = [
      ...FUR_RENDERS.map((x) => `style.${x}`),
      ...STYLE_IDS.map((x) => `style.${x}`),
      ...FUR_SHAPES.map((x) => `shape.${x}`),
      ...FUR_EYES.map((x) => `eyes.${x}`),
      ...FUR_MOUTHS.map((x) => `mouth.${x}`),
      ...FUR_EARS.map((x) => `ears.${x}`),
      ...FUR_ACCS.map((x) => `acc.${x}`),
      ...FUR_COSTUMES.map((x) => `costume.${x}`),
      ...ALL_MOODS.map((x) => `mood.${x}`),
      ...FUR_SCENARIOS.map((x) => `scen.${x}`),
      ...BACKGROUNDS.filter((b) => b.id !== 'transparent').map((b) => `decor.${b.id}`),
      ...['chubi', 'kawaii', 'cli', 'human', 'all'].map((x) => `fam.${x}`),
    ];
    for (const lang of ['en', 'fr', 'es'] as const) {
      expect(ids.filter((k) => !(k in WRITTEN[lang])), lang).toEqual([]);
      expect(ids.every((k) => WRITTEN[lang][k as Key].trim().length > 0)).toBe(true);
    }
  });
});

describe('randomFur', () => {
  it('draws a whole look from the stage choices and keeps the render and the light', () => {
    let seed = 7;
    const rand = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
    const a = randomFur(rand, { render: 'cartoon', night: 2 });
    const b = randomFur(rand, { render: 'cartoon', night: 2 });
    expect(a).not.toEqual(b);
    for (const look of [a, b]) {
      expect(look.render).toBe('cartoon');
      expect(look.night).toBe(2);
      expect(look.costume).toBe('aucun');
      expect(FUR_SHAPES).toContain(look.shape);
      expect(FUR_EYES).toContain(look.eyeStyle);
      expect(FUR_EARS).toContain(look.ears);
      expect(look.mouth).not.toBe('aucune');
      expect(Number(look.earX)).toBeGreaterThanOrEqual(0.4);
      expect(Number(look.earX)).toBeLessThanOrEqual(0.7);
    }
  });

  it('never reads past a list, even when the dice gives its highest value', () => {
    const look = randomFur(() => 0.9999999);
    expect(FUR_SHAPES).toContain(look.shape);
    expect(look.render).toBe('fourrure');
  });
});

describe('the Christmas pack', () => {
  it('ships five fur creatures in their own family, after the chubis and before the vectors', () => {
    const cast = mergeCast(null);
    const noel = cast.filter((c) => c.family === 'noel');
    expect(noel.map((c) => c.id)).toEqual(['noel-santa', 'noel-renne', 'noel-pimpin', 'noel-praline', 'noel-reine']);
    expect(noel.every((c) => c.engine === 'fur' && c.builtin && FUR_ACCS.includes(String(c.fur?.acc) as never))).toBe(true);
    const at = (id: string) => cast.findIndex((c) => c.id === id);
    expect(at('noel-santa')).toBeGreaterThan(at('chubi'));
    expect(at('noel-reine')).toBeLessThan(cast.findIndex((c) => c.engine === 'vector'));
  });

  it('never puts a Christmas hat on a random look', () => {
    for (let i = 0; i < 400; i++) expect(SEASONAL_ACCS).not.toContain(randomFur().acc);
  });

  it('names the builtins in the interface language, and keeps a name the person wrote', () => {
    const cast = mergeCast(null);
    const en = localizeNames(cast, 'en');
    expect(en.find((c) => c.id === 'noel-santa')?.name).toBe('Santa');
    expect(localizeNames(en, 'es').find((c) => c.id === 'noel-reine')?.name).toBe('Reina Copo');
    // A language without its own name takes the English one
    expect(localizeNames(cast, 'de').find((c) => c.id === 'noel-santa')?.name).toBe('Santa');
    const renamed = cast.map((c) => (c.id === 'noel-santa' ? { ...c, name: 'Papy' } : c));
    expect(localizeNames(renamed, 'en').find((c) => c.id === 'noel-santa')?.name).toBe('Papy');
    // Nothing to change: the same array, so the app does not save again
    expect(localizeNames(en, 'en')).toBe(en);
  });

  it('keeps the shipped names on a copy saved before they existed', () => {
    const saved = mergeCast(null).map(({ names: _n, ...c }) => c as Character);
    const santa = mergeCast(saved).find((c) => c.id === 'noel-santa');
    expect(santa?.names?.en).toBe('Santa');
  });
});
