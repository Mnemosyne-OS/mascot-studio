import { beforeEach, describe, expect, it } from 'vitest';
import {
  getCharacterVoiceProfile,
  readLocalVoiceProfiles,
  resolveSynthesisTarget,
  writeLocalVoiceProfiles,
} from './voiceProfiles';

describe('character voice profiles', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('persists per-mascot voice assignments cleanly in localStorage', () => {
    writeLocalVoiceProfiles({
      krab: { mascotId: 'krab', engine: 'qwen3', voice: 'fr', clone: 'Chaleureux-Homme-Posé-3' },
      neko: { mascotId: 'neko', engine: 'piper', voice: 'fr_FR-siwis-medium' },
    });
    const loaded = readLocalVoiceProfiles();
    expect(loaded.krab?.clone).toBe('Chaleureux-Homme-Posé-3');
    expect(loaded.neko?.engine).toBe('piper');
    expect(loaded.neko?.voice).toBe('fr_FR-siwis-medium');
  });

  it('resolves clone vs piper target respecting track overrides and character profile defaults', () => {
    const profile = getCharacterVoiceProfile(
      { krab: { mascotId: 'krab', engine: 'qwen3', voice: 'fr', clone: 'Irina-ES-FR' } },
      'krab'
    );
    const cat = {
      engine: 'qwen3',
      defaultVoice: 'fr',
      speed: 1,
      engines: [{ id: 'qwen3' }, { id: 'piper' }],
      piperVoices: ['fr_FR-siwis-medium'],
      clones: [{ name: 'Irina-ES-FR', seconds: 8.9, isDefault: false, warning: null }],
    };

    expect(resolveSynthesisTarget(profile, undefined, cat)).toEqual({
      engine: 'qwen3',
      voice: 'fr',
      clone: 'Irina-ES-FR',
      speed: 1,
    });

    expect(resolveSynthesisTarget(profile, 'clone:Desiree', cat)).toEqual({
      engine: 'qwen3',
      voice: 'fr',
      clone: 'Desiree',
      speed: 1,
    });

    expect(resolveSynthesisTarget(profile, 'fr_FR-siwis-medium', cat)).toEqual({
      engine: 'piper',
      voice: 'fr_FR-siwis-medium',
      speed: 1,
    });
  });
});
