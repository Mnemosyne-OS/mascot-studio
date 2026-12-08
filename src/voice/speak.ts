/**
 * A character's voice: synthesize a line with the character's engine, language and clone
 * through the host TTS (voiceEngine.ts), and play a buffer once.
 */
import type { CharacterVoice } from '../model/characters';
import { synthesizeClipDialogue, type HostVoiceCatalog, type SynthesizedClipAudio } from '../voiceEngine';

export function voiceSignature(v: CharacterVoice): string {
  return `${v.engine}|${v.voice}|${v.clone ?? ''}|${v.speed ?? 1}`;
}

export async function synthesizeFor(
  actx: AudioContext,
  voice: CharacterVoice,
  text: string,
  catalog: HostVoiceCatalog | null,
  hint?: string
): Promise<SynthesizedClipAudio> {
  return synthesizeClipDialogue(actx, {
    text,
    ...(hint ? { mascotId: hint } : {}),
    engine: voice.engine,
    voice: voice.voice,
    ...(voice.clone ? { clone: voice.clone } : {}),
    ...(voice.speed ? { speed: voice.speed } : {}),
    catalog,
  });
}

/** Plays a buffer; resolves when it ends. Returns a stop function through `onStart`. */
export function playBuffer(actx: AudioContext, buffer: AudioBuffer, onStart?: (stop: () => void) => void): Promise<void> {
  return new Promise<void>((resolve) => {
    const node = actx.createBufferSource();
    node.buffer = buffer;
    node.connect(actx.destination);
    node.onended = () => {
      node.disconnect();
      resolve();
    };
    onStart?.(() => {
      try {
        node.stop();
      } catch (err) {
        console.debug('[mascot-studio] buffer already stopped:', err);
      }
    });
    node.start();
  });
}

/** Host error codes the person can act on; anything else is shown as a generic failure. */
export function voiceErrorKey(err: unknown): 'voice.err.host' | 'voice.err.empty' | 'voice.err.failed' {
  const msg = err instanceof Error ? err.message : String(err);
  if (msg.includes('VOICE_HOST_REQUIRED')) return 'voice.err.host';
  if (msg.includes('EMPTY_DIALOGUE')) return 'voice.err.empty';
  return 'voice.err.failed';
}
