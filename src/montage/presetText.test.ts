import { describe, expect, it } from 'vitest';
import { BACKGROUND_IDS, ENTRANCE_IDS, EXIT_IDS, FX_IDS, MOVE_STYLE_IDS, MUSIC_TRACK_IDS, normalizeTimeline, SCENARIO_PRESETS, STAGE_PROP_IDS } from '@mascot-engine';
import { CHRISTMAS_STORY_ID, localizedPresets, STUDIO_FILM_ID } from './presetText';
import { builtinChubis, builtinNoel, FUR_MOODS } from '../model/characters';
import { gestureBlockers, gestureIssues } from './gestureRules';
import { isFurGesture } from './furGestures';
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

  it('ships the studio film, written in the person language, its whole cast shipped', () => {
    const film = (lang: 'en' | 'fr' | 'es' | 'de') => localizedPresets(lang).find((p) => p.id === STUDIO_FILM_ID)!;
    expect(film('en').id).toBe(STUDIO_FILM_ID);
    expect(film('en').title).toBe('⚡ MascotStudio in 30 seconds');
    expect(film('fr').title).toBe('⚡ MascotStudio en 30 secondes');
    expect(film('es').title).toBe('⚡ MascotStudio en 30 segundos');
    expect(film('de').title).toBe(film('en').title);
    // Each language says its own word on the human cursor
    const word = (lang: 'en' | 'fr' | 'es') => film(lang).stageClips!.find((s) => s.prop === 'humanCursor')!.word;
    expect([word('en'), word('fr'), word('es')]).toEqual(['HUMAN', 'HUMAIN', 'HUMANO']);
    // Every character it casts is one the app ships, so it plays for someone who made none
    const shipped = new Set(builtinChubis().map((c) => c.id));
    for (const lang of ['en', 'fr', 'es'] as const) {
      for (const tr of film(lang).tracks!) for (const c of tr.clips) expect(shipped.has(c.mascot.replace(/^cast:/, ''))).toBe(true);
    }
  });
  it('lists the film in all three languages, the interface one first', () => {
    const titles = (lang: 'en' | 'fr' | 'es') =>
      localizedPresets(lang).filter((p) => p.id?.startsWith(STUDIO_FILM_ID)).map((p) => p.title);
    expect(titles('fr')).toEqual(['⚡ MascotStudio en 30 secondes', '⚡ MascotStudio in 30 seconds', '⚡ MascotStudio en 30 segundos']);
    expect(new Set(localizedPresets('es').map((p) => p.id)).size).toBe(localizedPresets('es').length);
  });
});

describe('the Christmas story', () => {
  const story = (lang: Parameters<typeof localizedPresets>[0] = 'en') => localizedPresets(lang).find((p) => p.id === CHRISTMAS_STORY_ID)!;
  const clips = () => story().tracks!.flatMap((tr) => tr.clips);

  it('comes last on the list, in English whatever the interface language', () => {
    for (const lang of ['en', 'fr', 'es', 'de'] as const) {
      const list = localizedPresets(lang);
      expect(list.at(-1)!.id).toBe(CHRISTMAS_STORY_ID);
      expect(list.at(-1)!.title).toBe('🎄 The Night Without Snow');
    }
    expect(story().tracks!.every((tr) => tr.voiceId === 'en')).toBe(true);
  });

  it('casts the five creatures of the Christmas pack, each a mood it plays', () => {
    const cast = new Set(clips().map((c) => c.mascot.replace(/^cast:/, '')));
    expect([...cast].sort()).toEqual(builtinNoel().map((c) => c.id).sort());
    for (const c of clips()) expect(FUR_MOODS).toContain(c.expression);
  });

  it('uses only what the library has, so nothing falls back in silence', () => {
    const s = story();
    expect(BACKGROUND_IDS).toContain(s.background);
    expect(MUSIC_TRACK_IDS).toContain(s.music!.trackId);
    for (const fx of s.fxClips!) expect(FX_IDS).toContain(fx.fx);
    for (const st of s.stageClips!) expect(STAGE_PROP_IDS).toContain(st.prop);
    for (const c of clips()) {
      expect(ENTRANCE_IDS).toContain(c.entrance);
      expect(EXIT_IDS).toContain(c.exit);
      expect(MOVE_STYLE_IDS).toContain(c.moveStyle);
    }
  });

  it('lasts 45 to 60 seconds, one voice at a time, no two clips of a track overlapping', () => {
    const total = normalizeTimeline(story()).totalDuration;
    expect(total).toBeGreaterThanOrEqual(45);
    expect(total).toBeLessThanOrEqual(60);
    const ids = clips().map((c) => c.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const tr of story().tracks!) {
      const sorted = [...tr.clips].sort((a, b) => a.start! - b.start!);
      for (let i = 1; i < sorted.length; i++) expect(sorted[i]!.start!).toBeGreaterThanOrEqual(sorted[i - 1]!.start! + sorted[i - 1]!.duration - 1e-6);
    }
    const spoken = clips().filter((c) => c.caption.trim()).sort((a, b) => a.start! - b.start!);
    for (let i = 1; i < spoken.length; i++) expect(spoken[i]!.start!).toBeGreaterThanOrEqual(spoken[i - 1]!.start! + spoken[i - 1]!.duration - 1e-6);
  });

  it('plays every gesture where the montage editor allows it', () => {
    const moving = clips().filter((c) => c.gesture);
    expect(moving.length).toBeGreaterThan(0);
    for (const c of moving) {
      if (!isFurGesture(c.gesture)) throw new Error(`${c.id}: ${c.gesture} is not a gesture`);
      expect(gestureBlockers(c, c.gesture)).toEqual([]);
      expect(gestureIssues(c)).toEqual([]);
    }
  });
});
