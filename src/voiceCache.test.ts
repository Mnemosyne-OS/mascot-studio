import { describe, expect, it } from 'vitest';
import {
  decodePcm16ToAudioBuffer,
  encodeAudioBufferToPcm16,
  makeVoiceSignature,
} from './voiceCache';

describe('voiceCache helpers', () => {
  it('builds stable normalized voice signatures across engines and whitespace', () => {
    const a = makeVoiceSignature({
      caption: ' **Salut** _Krabo_ ! ',
      engine: 'Qwen3',
      voice: 'fr',
      clone: 'Irina',
      speed: 1,
    });
    const b = makeVoiceSignature({
      caption: 'Salut Krabo !',
      engine: 'qwen3',
      voice: 'fr',
      clone: 'Irina',
      speed: 1.0,
    });
    expect(a).toBe(b);

    const piper = makeVoiceSignature({
      caption: 'Salut Krabo !',
      engine: 'piper',
      voice: 'fr_FR-siwis-medium',
      clone: 'Irina',
      speed: 1,
    });
    expect(piper).not.toContain('Irina');
  });

  it('round-trips AudioBuffer through 16-bit PCM losslessly within quantization bounds', () => {
    const samples = new Float32Array([0, 0.5, -0.5, 0.99, -0.99]);
    const fakeBuf = {
      sampleRate: 22050,
      length: samples.length,
      duration: samples.length / 22050,
      getChannelData: () => samples,
    } as unknown as AudioBuffer;

    const pcm16 = encodeAudioBufferToPcm16(fakeBuf);
    const decodedOut = new Float32Array(samples.length);
    const fakeCtx = {
      createBuffer: (_ch: number, len: number, rate: number) => ({
        sampleRate: rate,
        length: len,
        getChannelData: () => decodedOut,
      }),
    } as unknown as AudioContext;

    decodePcm16ToAudioBuffer(fakeCtx, pcm16, 22050);
    for (let i = 0; i < samples.length; i++) {
      expect(Math.abs(decodedOut[i]! - samples[i]!)).toBeLessThan(0.0002);
    }
  });
});
