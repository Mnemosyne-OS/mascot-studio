import { describe, expect, it } from 'vitest';
import { SCENARIO_PRESETS } from '@mascot-engine';
import { localizedPresets } from './presetText';
import { renderHook } from '@testing-library/react';
import { useLegacyTimeline } from './useLegacyTimeline';

const crash = (lang: Parameters<typeof localizedPresets>[0]) => localizedPresets(lang).find((p) => p.id === 'crash-to-ship')!;
const lines = (lang: Parameters<typeof localizedPresets>[0]) => crash(lang).tracks!.flatMap((tr) => tr.clips.map((c) => c.caption));

describe('bundled scenarios in the person language', () => {
  it('writes the title and every line in English, French or Spanish', () => {
    expect(crash('en').title).toBe('🐛 Bug in Prod → Ship!');
    expect(lines('en')).toEqual(['npm run prod… OOPS!', 'Breathe. Read the stack trace.', 'Found it! A missing comma.', 'SHIPPED! Zero bugs in prod!']);
    expect(lines('es')[2]).toBe('¡Lo encontré! Faltaba una coma.');
    // French is the scenario as mascot-lib wrote it
    const source = SCENARIO_PRESETS.find((p) => p.id === 'crash-to-ship')!;
    expect(crash('fr').title).toBe(source.title);
    expect(lines('fr')).toEqual(source.tracks!.flatMap((tr) => tr.clips.map((c) => c.caption)));
  });

  it('makes its characters speak the language of the lines, and leaves French voices alone', () => {
    expect(crash('en').tracks!.every((tr) => tr.voiceId === 'en')).toBe(true);
    expect(crash('es').tracks!.every((tr) => tr.voiceId === 'es')).toBe(true);
    // A character's own voice (its clone, its engine) still speaks the French lines
    expect(crash('fr').tracks!.every((tr) => tr.voiceId === undefined)).toBe(true);
  });

  it('shows English for a language the studio does not write', () => {
    expect(crash('de').title).toBe(crash('en').title);
    expect(crash('zh').tracks![0]!.voiceId).toBe('en');
  });

  it('follows the interface on the montage list, an untouched scenario included', () => {
    window.localStorage.clear();
    const { result, rerender } = renderHook(({ lang }) => useLegacyTimeline('New montage', lang), { initialProps: { lang: 'en' as const } as { lang: 'en' | 'es' } });
    const title = () => result.current.dashboard.montages.find((m) => m.title.startsWith('🐛'))?.title;
    expect(title()).toBe('🐛 Bug in Prod → Ship!');
    rerender({ lang: 'es' });
    expect(title()).toBe('🐛 Bug en Prod → ¡Ship!');
  });
});
