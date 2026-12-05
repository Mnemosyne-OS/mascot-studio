// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { translate, WRITTEN, type Key } from './strings';

describe('MascotStudio i18n strings', () => {
  const keys = Object.keys(WRITTEN.en) as Key[];

  it('has complete key parity across en, fr, and es', () => {
    for (const lang of ['fr', 'es'] as const) {
      expect(keys.filter((k) => !(k in WRITTEN[lang])), lang).toEqual([]);
      const extra = Object.keys(WRITTEN[lang]).filter((k) => !(k in WRITTEN.en));
      expect(extra, `${lang} extra keys`).toEqual([]);
    }
  });

  it('preserves placeholders across en, fr, and es', () => {
    const vars = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const k of keys) {
      const enVars = vars(WRITTEN.en[k]);
      for (const lang of ['fr', 'es'] as const) {
        expect(vars(WRITTEN[lang][k]), `${lang}.${k}`).toBe(enVars);
      }
    }
  });

  it('falls back to English for unsupported locales', () => {
    expect(translate('de', 'tabs.studio')).toBe('Studio & Export');
  });
});
