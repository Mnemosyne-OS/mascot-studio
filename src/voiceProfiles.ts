/**
 * voiceProfiles.ts — Persistent character-to-voice profile mapping for MascotStudio.
 * Each mascot can hold its own preferred host TTS engine, language/Piper voice, named clone,
 * and browser fallback pitch/rate so multi-character cartoons keep consistent voices.
 */

import type { HostVoiceCatalog } from './voiceEngine';

export interface CharacterVoiceProfile {
  mascotId: string;
  engine: string;
  voice: string;
  clone?: string;
  browserRate?: number;
  browserPitch?: number;
}

const LOCAL_PROFILES_KEY = 'mascot-studio.voiceProfiles';

export const DEFAULT_CHAR_VOICE_PROFILES: Record<string, Partial<CharacterVoiceProfile>> = {
  krab: { engine: 'qwen3', voice: 'fr', browserRate: 1.08, browserPitch: 1.15 },
  neko: { engine: 'qwen3', voice: 'fr', browserRate: 1.06, browserPitch: 1.32 },
  bip: { engine: 'qwen3', voice: 'fr', browserRate: 1.1, browserPitch: 1.25 },
  nemo: { engine: 'qwen3', voice: 'fr', browserRate: 1.02, browserPitch: 1.1 },
  glitch: { engine: 'qwen3', voice: 'fr', browserRate: 1.16, browserPitch: 1.2 },
  postit: { engine: 'qwen3', voice: 'fr', browserRate: 1.04, browserPitch: 1.08 },
  cloud: { engine: 'qwen3', voice: 'fr', browserRate: 0.94, browserPitch: 0.96 },
  mochi: { engine: 'qwen3', voice: 'fr', browserRate: 1.0, browserPitch: 1.35 },
  ghost: { engine: 'qwen3', voice: 'fr', browserRate: 0.92, browserPitch: 0.88 },
  rex: { engine: 'qwen3', voice: 'fr', browserRate: 1.02, browserPitch: 0.82 },
  kero: { engine: 'qwen3', voice: 'fr', browserRate: 0.96, browserPitch: 1.18 },
  octo: { engine: 'qwen3', voice: 'fr', browserRate: 0.98, browserPitch: 0.85 },
  daemon: { engine: 'qwen3', voice: 'fr', browserRate: 0.92, browserPitch: 0.78 },
  bitbot: { engine: 'qwen3', voice: 'fr', browserRate: 1.08, browserPitch: 1.28 },
  wizard: { engine: 'qwen3', voice: 'fr', browserRate: 0.94, browserPitch: 0.84 },
  dragon: { engine: 'qwen3', voice: 'fr', browserRate: 1.06, browserPitch: 1.12 },
  princess: { engine: 'qwen3', voice: 'fr', browserRate: 1.04, browserPitch: 1.32 },
  nova: { engine: 'qwen3', voice: 'fr', browserRate: 0.98, browserPitch: 1.02 },
  alex: { engine: 'qwen3', voice: 'fr', browserRate: 1.0, browserPitch: 0.92 },
  maya: { engine: 'qwen3', voice: 'fr', browserRate: 0.98, browserPitch: 1.12 },
  marcus: { engine: 'qwen3', voice: 'fr', browserRate: 0.95, browserPitch: 0.86 },
};

export interface VoicePromptArchetype {
  id: string;
  labelKey: 'tl.archRobot' | 'tl.archKawaii' | 'tl.archNarrator' | 'tl.archKid' | 'tl.archHero';
  traits: string[];
  defaultFree: string;
}

export const VOICE_PROMPT_ARCHETYPES: VoicePromptArchetype[] = [
  {
    id: 'robot',
    labelKey: 'tl.archRobot',
    traits: ['machine.retro', 'pitch.mid', 'tone.playful', 'tone.precise'],
    defaultFree: 'cheerful 8-bit developer mascot companion, energetic delivery',
  },
  {
    id: 'kawaii',
    labelKey: 'tl.archKawaii',
    traits: ['creature.cat', 'gender.female', 'age.young', 'pitch.high', 'tone.cute', 'tone.bright'],
    defaultFree: 'cute expressive animated mascot, upbeat and friendly',
  },
  {
    id: 'kid',
    labelKey: 'tl.archKid',
    traits: ['age.young', 'size.small', 'pitch.high', 'pace.fast', 'tone.playful', 'tone.friendly'],
    defaultFree: 'curious cheerful cartoon child voice, warm and clear',
  },
  {
    id: 'hero',
    labelKey: 'tl.archHero',
    traits: ['gender.male', 'age.young', 'pitch.mid', 'pace.fast', 'tone.energetic', 'tone.bright'],
    defaultFree: 'enthusiastic tech host voice, dynamic and punchy',
  },
  {
    id: 'narrator',
    labelKey: 'tl.archNarrator',
    traits: ['gender.male', 'age.adult', 'pitch.low', 'pace.steady', 'tone.warm', 'tone.narrator'],
    defaultFree: 'clear storytelling cartoon narrator, calm warmth',
  },
];

export function readLocalVoiceProfiles(): Record<string, CharacterVoiceProfile> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(LOCAL_PROFILES_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, CharacterVoiceProfile> = {};
    for (const [k, v] of Object.entries(parsed)) {
      if (!v || typeof v !== 'object') continue;
      const item = v as Partial<CharacterVoiceProfile>;
      if (typeof item.engine !== 'string' && typeof item.clone !== 'string' && typeof item.voice !== 'string') continue;
      out[k] = {
        mascotId: k,
        engine: typeof item.engine === 'string' && item.engine ? item.engine : 'qwen3',
        voice: typeof item.voice === 'string' ? item.voice : 'fr',
        ...(typeof item.clone === 'string' && item.clone ? { clone: item.clone } : {}),
        ...(typeof item.browserRate === 'number' ? { browserRate: item.browserRate } : {}),
        ...(typeof item.browserPitch === 'number' ? { browserPitch: item.browserPitch } : {}),
      };
    }
    return out;
  } catch (err) {
    console.warn('[mascot-studio] local voice profiles unreadable:', err);
    return {};
  }
}

export function writeLocalVoiceProfiles(profiles: Record<string, CharacterVoiceProfile>): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LOCAL_PROFILES_KEY, JSON.stringify(profiles));
  } catch (err) {
    console.warn('[mascot-studio] local voice profiles not saved:', err);
  }
}

export function getCharacterVoiceProfile(
  profiles: Record<string, CharacterVoiceProfile>,
  mascotId: string
): CharacterVoiceProfile {
  const custom = profiles[mascotId];
  const preset = DEFAULT_CHAR_VOICE_PROFILES[mascotId] ?? {};
  return {
    mascotId,
    engine: custom?.engine ?? preset.engine ?? 'qwen3',
    voice: custom?.voice ?? preset.voice ?? 'fr',
    ...(custom?.clone ? { clone: custom.clone } : {}),
    browserRate: custom?.browserRate ?? preset.browserRate ?? 1.0,
    browserPitch: custom?.browserPitch ?? preset.browserPitch ?? 1.0,
  };
}

export function resolveSynthesisTarget(
  profile: CharacterVoiceProfile,
  trackOverrideVoice: string | undefined,
  catalog: HostVoiceCatalog | null
): { engine: string; voice: string; clone?: string; speed: number } {
  if (trackOverrideVoice) {
    if (trackOverrideVoice.startsWith('clone:')) {
      return {
        engine: 'qwen3',
        voice: profile.voice || 'fr',
        clone: trackOverrideVoice.slice(6),
        speed: catalog?.speed ?? 1,
      };
    }
    return {
      engine: trackOverrideVoice.includes('_') ? 'piper' : (profile.engine || catalog?.engine || 'qwen3'),
      voice: trackOverrideVoice,
      speed: catalog?.speed ?? 1,
    };
  }

  let engine = profile.engine || catalog?.engine || 'qwen3';
  if (engine === 'browser') engine = catalog?.engines[0]?.id ?? 'piper';
  const clone = engine === 'qwen3' ? profile.clone : undefined;

  let voice = profile.voice || '';
  if (engine === 'piper') {
    if (!voice || !voice.includes('_')) {
      voice = catalog?.piperVoices[0] || catalog?.defaultVoice || 'fr_FR-siwis-medium';
    }
  } else if (!voice || voice.includes('_')) {
    voice = 'fr';
  }

  return {
    engine,
    voice,
    ...(clone ? { clone } : {}),
    speed: catalog?.speed ?? 1,
  };
}
