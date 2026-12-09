/**
 * The bundled scenarios in the person's language. mascot-lib writes them in French; the studio
 * shows their title and lines in the interface's written language (English for a language it does
 * not write), and its characters speak that language. An untouched bundled scenario is read through
 * this each time, so it follows a change of language; one the person edited keeps its own copy.
 */
import { SCENARIO_PRESETS, type ScenarioTimeline } from '@mascot-engine';
import { translate, type Key, type Lang } from '../i18n/strings';

/** The language a scenario is written in, before translation. */
const SOURCE_LANG = 'fr';

const TEXT: Record<string, { title: Key; lines: Record<string, Key> }> = {
  'crash-to-ship': {
    title: 'preset.crash.title',
    lines: { b1: 'preset.crash.b1', b2: 'preset.crash.b2', b3: 'preset.crash.b3', b4: 'preset.crash.b4' },
  },
};

/** The language the studio writes for `lang`: its own, or English. */
export function writtenLang(lang: Lang): 'en' | 'fr' | 'es' {
  return lang === 'fr' || lang === 'es' ? lang : 'en';
}

export function localizedPresets(lang: Lang, presets: readonly ScenarioTimeline[] = SCENARIO_PRESETS): ScenarioTimeline[] {
  const written = writtenLang(lang);
  return presets.map((p) => {
    const text = p.id ? TEXT[p.id] : undefined;
    if (!text) return p;
    return {
      ...p,
      title: translate(written, text.title),
      tracks: p.tracks?.map((tr) => ({
        ...tr,
        // A character's own voice speaks French by default: in another language the track says which
        ...(written !== SOURCE_LANG && !tr.voiceId ? { voiceId: written } : {}),
        clips: tr.clips.map((c) => {
          const key = c.id ? text.lines[c.id] : undefined;
          return key ? { ...c, caption: translate(written, key) } : c;
        }),
      })),
    };
  });
}
