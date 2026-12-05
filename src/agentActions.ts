/**
 * agentActions.ts — Exposes MascotStudio controls to Mnemosyne OS agents and voice assistant (doc 149).
 */
import {
  ENTRANCE_IDS,
  EXPRESSION_IDS,
  MASCOT_IDS,
  PRESETS,
  PROP_IDS,
  SCENARIO_PRESETS,
  STYLE_IDS,
  THEME_IDS,
} from '@mascot-engine';
import type { MnemoAgentHandlers } from './sdk/mnemo-sdk';
import type { CharacterVoiceProfile } from './voiceProfiles';

export interface TimelineDiagSnapshot {
  tab: string;
  title: string;
  playing: boolean;
  time: number;
  duration: number;
  loadedVoices: number;
  totalCaptioned: number;
  audioState: string;
}

export interface StudioStateSnapshot {
  mascot: string;
  style: string;
  expression: string;
  prop: string;
  theme: string;
  entrance: string;
  signText: string;
  stickerOutline: boolean;
  flipX: boolean;
  autoTalk: boolean;
  favorites: string[];
  timeline?: TimelineDiagSnapshot;
}

export interface ConfigurePayload {
  preset?: string;
  mascot?: string;
  style?: string;
  expression?: string;
  prop?: string;
  theme?: string;
  entrance?: string;
  signText?: string;
  stickerOutline?: boolean;
  flipX?: boolean;
  autoTalk?: boolean;
}

export interface StudioDoor {
  getState: () => StudioStateSnapshot;
  configure: (patch: ConfigurePayload) => StudioStateSnapshot;
  exportAsset: (format: 'png' | 'svg', size?: number) => Promise<{ saved?: string; downloaded?: string }>;
  toggleFavorite: (presetId: string, favorite: boolean) => Promise<string[]>;
  loadScenario?: (scenarioId: string) => { scenarioId: string; title: string; tracks: number; duration: number };
  setVoiceProfile?: (profile: CharacterVoiceProfile) => CharacterVoiceProfile;
  generateVoices?: () => Promise<{ generated: number }>;
}

function assertValid(name: string, val: unknown, allowed: readonly string[]): void {
  if (val === undefined) return;
  if (typeof val !== 'string' || !allowed.includes(val)) {
    throw new Error(`Invalid ${name} "${String(val)}". Valid values: ${allowed.join(', ')}`);
  }
}

export function mascotStudioAgentHandlers(door: StudioDoor): MnemoAgentHandlers {
  return {
    // agent-actions:begin
    getState: async () => door.getState(),
    listCatalog: async () => ({
      mascots: MASCOT_IDS,
      styles: STYLE_IDS,
      expressions: EXPRESSION_IDS,
      props: PROP_IDS,
      themes: THEME_IDS,
      entrances: ENTRANCE_IDS,
      presets: PRESETS.map((p) => ({ id: p.id, title: p.title, mascot: p.mascot, style: p.style ?? 'cartoon' })),
      scenarios: SCENARIO_PRESETS.map((s) => ({ id: s.id ?? s.title, title: s.title })),
    }),
    configure: async (raw) => {
      const args = (raw ?? {}) as ConfigurePayload;
      if (args.preset !== undefined) {
        const found = PRESETS.find((p) => p.id === args.preset);
        if (!found) {
          throw new Error(`Unknown preset "${String(args.preset)}". Call listCatalog first.`);
        }
      }
      assertValid('mascot', args.mascot, MASCOT_IDS);
      assertValid('style', args.style, STYLE_IDS);
      assertValid('expression', args.expression, EXPRESSION_IDS);
      assertValid('prop', args.prop, PROP_IDS);
      assertValid('theme', args.theme, THEME_IDS);
      assertValid('entrance', args.entrance, ENTRANCE_IDS);
      const next = door.configure(args);
      return { state: next, say: `${next.mascot} (${next.style}, ${next.expression})` };
    },
    exportAsset: async (raw) => {
      const format = raw?.format === 'svg' ? 'svg' : raw?.format === 'png' ? 'png' : null;
      if (!format) throw new Error('exportAsset requires format "png" or "svg"');
      const size = typeof raw?.size === 'number' ? raw.size : 1024;
      return door.exportAsset(format, size);
    },
    toggleFavorite: async (raw) => {
      const presetId = typeof raw?.presetId === 'string' ? raw.presetId.trim() : '';
      if (!presetId || !PRESETS.some((p) => p.id === presetId)) {
        throw new Error(`Unknown presetId "${presetId}". Call listCatalog first.`);
      }
      const favorite = Boolean(raw?.favorite);
      const favorites = await door.toggleFavorite(presetId, favorite);
      return { favorites };
    },
    loadScenario: async (raw) => {
      const scenarioId = typeof raw?.scenarioId === 'string' ? raw.scenarioId.trim() : '';
      if (!scenarioId || !SCENARIO_PRESETS.some((s) => s.id === scenarioId)) {
        throw new Error(`Unknown scenarioId "${scenarioId}". Call listCatalog first.`);
      }
      if (!door.loadScenario) throw new Error('SCENARIO_DOOR_UNAVAILABLE');
      return door.loadScenario(scenarioId);
    },
    setVoiceProfile: async (raw) => {
      const mascot = typeof raw?.mascot === 'string' ? raw.mascot.trim() : '';
      if (!mascot || !MASCOT_IDS.includes(mascot)) {
        throw new Error(`Invalid mascot "${mascot}". Valid values: ${MASCOT_IDS.join(', ')}`);
      }
      if (!door.setVoiceProfile) throw new Error('VOICE_PROFILE_DOOR_UNAVAILABLE');
      const engine = typeof raw?.engine === 'string' && raw.engine.trim() ? raw.engine.trim() : 'qwen3';
      const voice = typeof raw?.voice === 'string' && raw.voice.trim() ? raw.voice.trim() : 'fr';
      const clone = typeof raw?.clone === 'string' && raw.clone.trim() ? raw.clone.trim() : undefined;
      const saved = door.setVoiceProfile({ mascotId: mascot, engine, voice, ...(clone ? { clone } : {}) });
      return { profile: saved };
    },
    generateVoices: async () => {
      if (!door.generateVoices) throw new Error('VOICE_GENERATE_DOOR_UNAVAILABLE');
      return door.generateVoices();
    },
    // agent-actions:end
  };
}
