/**
 * The bundled scenarios in the person's language. mascot-lib writes them in French; the studio
 * shows their title and lines in the interface's written language (English for a language it does
 * not write), and its characters speak that language. An untouched bundled scenario is read through
 * this each time, so it follows a change of language; one the person edited keeps its own copy.
 * The studio adds its own film, "MascotStudio in 30 seconds", written once per language (films/),
 * after the library's scenarios: the interface's language first, then the two others.
 * Last comes its Christmas story, "The Night Without Snow", played by the Christmas pack and
 * written in English only: it is listed in English whatever the interface's language.
 */
import { SCENARIO_PRESETS, type ScenarioTimeline } from '@mascot-engine';
import { translate, type Key, type Lang } from '../i18n/strings';
import filmEn from './films/mascotstudio-30s.en.json';
import filmEs from './films/mascotstudio-30s.es.json';
import filmFr from './films/mascotstudio-30s.fr.json';
import christmasStory from './films/noel-story.en.json';

export const STUDIO_FILM_ID = 'mascotstudio-30s';
/** The studio's Christmas story, written in English only. */
export const CHRISTMAS_STORY_ID = 'noel-story';
const CHRISTMAS_STORY = christmasStory as unknown as ScenarioTimeline;
const FILMS: Record<'en' | 'fr' | 'es', ScenarioTimeline> = {
  en: filmEn as unknown as ScenarioTimeline,
  fr: filmFr as unknown as ScenarioTimeline,
  es: filmEs as unknown as ScenarioTimeline,
};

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
  const translated = presets.map((p) => {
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
  const others = (['en', 'fr', 'es'] as const).filter((l) => l !== written);
  return [
    ...translated,
    { ...FILMS[written], id: STUDIO_FILM_ID },
    ...others.map((l) => ({ ...FILMS[l], id: `${STUDIO_FILM_ID}-${l}` })),
    { ...CHRISTMAS_STORY, id: CHRISTMAS_STORY_ID },
  ];
}
