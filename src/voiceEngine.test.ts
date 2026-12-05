import { beforeEach, describe, expect, it, vi } from 'vitest';

const invokeMock = vi.fn();
const inHostMock = vi.fn(() => true);

vi.mock('./host', () => ({
  inHost: () => inHostMock(),
  sdk: {
    invoke: (...args: unknown[]) => invokeMock(...args),
  },
}));

import {
  pickPiperFallbackVoice,
  resetGpuBusyFallback,
  synthesizeClipDialogue,
  type HostVoiceCatalog,
} from './voiceEngine';

function makeFakeAudioCtx(): AudioContext {
  return {
    createBuffer: (_channels: number, length: number, sampleRate: number) => {
      const data = new Float32Array(length);
      return {
        length,
        sampleRate,
        duration: length / sampleRate,
        getChannelData: () => data,
      } as unknown as AudioBuffer;
    },
  } as unknown as AudioContext;
}

const SAMPLE_CATALOG: HostVoiceCatalog = {
  engine: 'qwen3',
  defaultVoice: 'fr',
  speed: 1,
  engines: [
    { id: 'qwen3', label: 'Qwen3' },
    { id: 'piper', label: 'Piper' },
  ],
  piperVoices: ['fr_FR-mls-medium', 'fr_FR-siwis-medium', 'fr_FR-upmc-medium', 'en_US-amy-medium'],
  clones: [],
};

// 4 samples of 16-bit PCM silence/tone encoded in base64 (8 bytes)
const TINY_PCM_B64 = btoa(String.fromCharCode(0, 16, 0, 32, 0, 16, 0, 0));

describe('voiceEngine GPU-busy Piper fallback', () => {
  beforeEach(() => {
    invokeMock.mockReset();
    inHostMock.mockReturnValue(true);
    resetGpuBusyFallback();
  });

  it('picks distinct CPU Piper French voices per character archetype', () => {
    const voices = SAMPLE_CATALOG.piperVoices;
    expect(pickPiperFallbackVoice('maya', 'fr', voices)).toBe('fr_FR-siwis-medium');
    expect(pickPiperFallbackVoice('nova', 'fr', voices)).toBe('fr_FR-upmc-medium');
    expect(pickPiperFallbackVoice('alex', 'fr', voices)).toBe('fr_FR-mls-medium');
  });

  it('falls back automatically to CPU Piper when Qwen3 times out under GPU benchmark load and fast-paths next clip', async () => {
    invokeMock
      .mockRejectedValueOnce(new Error('Host did not reply to "reader.ttsSpeak" within 12s'))
      .mockResolvedValueOnce({ success: true, pcmBase64: TINY_PCM_B64, sampleRate: 22050 })
      .mockResolvedValueOnce({ success: true, pcmBase64: TINY_PCM_B64, sampleRate: 22050 });

    const ctx = makeFakeAudioCtx();
    const first = await synthesizeClipDialogue(ctx, {
      text: '💭 Pensée intérieure pendant un benchmark',
      mascotId: 'alex',
      engine: 'qwen3',
      voice: 'fr',
      catalog: SAMPLE_CATALOG,
    });

    expect(first.engine).toBe('piper');
    expect(first.voice).toBe('fr_FR-mls-medium');
    expect(first.fallbackFrom).toBe('qwen3');
    expect(invokeMock).toHaveBeenCalledTimes(2);
    expect(invokeMock.mock.calls[0]?.[1]).toMatchObject({
      text: 'Pensée intérieure pendant un benchmark',
      engine: 'qwen3',
    });
    expect(invokeMock.mock.calls[1]?.[1]).toMatchObject({
      text: 'Pensée intérieure pendant un benchmark',
      engine: 'piper',
      voice: 'fr_FR-mls-medium',
    });

    // Second clip during cooldown skips the 12s Qwen3 wait and calls CPU Piper directly
    const second = await synthesizeClipDialogue(ctx, {
      text: 'Deuxième réplique immédiate.',
      mascotId: 'maya',
      engine: 'qwen3',
      voice: 'fr',
      catalog: SAMPLE_CATALOG,
    });
    expect(second.engine).toBe('piper');
    expect(second.voice).toBe('fr_FR-siwis-medium');
    expect(second.fallbackFrom).toBe('qwen3');
    expect(invokeMock).toHaveBeenCalledTimes(3);
  });
});
