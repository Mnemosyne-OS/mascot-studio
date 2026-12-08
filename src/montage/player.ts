/**
 * Plays a montage on a canvas in real time, with the voices and the imported video's sound,
 * and records it. Preview and export are the same loop: what is seen is what is exported.
 * Fur stages are stepped once per drawn frame, so the loop is held at 30 frames a second.
 */
import { montageDuration } from '../model/montage';
import { drawMontageFrame, newPuppetMemory, type FrameInput, type PuppetMemory } from './compositor';

export interface PlayerVoice {
  buffer: AudioBuffer;
  envelope30fps: number[];
}

export interface PlayerSource extends Omit<FrameInput, 'voices'> {
  voices: Map<string, PlayerVoice>;
}

const FRAME_MS = 1000 / 30;

/** The containers this browser can record, best first (MP4 for the social networks, else WebM). */
export const RECORD_MIMES = ['video/mp4;codecs=avc1.640028,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4', 'video/webm;codecs=vp9,opus', 'video/webm'];

export function pickRecordMime(isSupported: (m: string) => boolean = (m) => MediaRecorder.isTypeSupported(m)): string | null {
  return RECORD_MIMES.find((m) => isSupported(m)) ?? null;
}

/** How long a suspended audio clock gets to resume. */
const WAKE_MS = 4000;

export class MontagePlayer {
  private readonly canvas: HTMLCanvasElement;
  private readonly source: () => PlayerSource;
  private readonly onTime: (t: number) => void;
  private onEnd: () => void;
  private ctx: AudioContext | null = null;
  private mediaNode: MediaElementAudioSourceNode | null = null;
  private mediaFor: HTMLVideoElement | null = null;
  private sources: AudioBufferSourceNode[] = [];
  private timer: ReturnType<typeof setTimeout> | null = null;
  private memory: PuppetMemory = newPuppetMemory();
  private startedAt = 0;
  private startT = 0;
  private stopAt = Infinity;
  playing = false;

  constructor(opts: { canvas: HTMLCanvasElement; source: () => PlayerSource; onTime: (t: number) => void; onEnd: () => void }) {
    this.canvas = opts.canvas;
    this.source = opts.source;
    this.onTime = opts.onTime;
    this.onEnd = opts.onEnd;
  }

  audio(): AudioContext {
    if (!this.ctx) this.ctx = new AudioContext();
    return this.ctx;
  }

  /**
   * Resumes the audio clock. A window that never got a click keeps it suspended and resume()
   * never settles, so give up after WAKE_MS with AUDIO_BLOCKED (an agent call has no gesture).
   */
  async wake(): Promise<AudioContext> {
    const actx = this.audio();
    if (actx.state !== 'suspended') return actx;
    let timer: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([actx.resume(), new Promise<void>((resolve) => { timer = setTimeout(resolve, WAKE_MS); })]);
    clearTimeout(timer);
    if (actx.state === 'suspended') throw new Error('AUDIO_BLOCKED');
    return actx;
  }

  /** Draws the still frame at t (scrubbing, a change while paused). */
  drawAt(t: number): void {
    const g = this.canvas.getContext('2d');
    if (!g) return;
    const src = this.source();
    if (src.video) {
      // Compare with the clamped target: past the video's end, a seek to the same spot would fire
      // seeked again, and the view redraws on seeked
      const d = src.video.duration;
      const target = Number.isFinite(d) && d > 0 ? Math.min(t, d) : t;
      if (Math.abs(src.video.currentTime - target) > 0.05) src.video.currentTime = target;
    }
    drawMontageFrame(g, this.canvas.width, this.canvas.height, src, t, this.memory);
  }

  /** Plays from t; `out` adds a recording destination for the sound. */
  async play(from: number, out?: MediaStreamAudioDestinationNode): Promise<void> {
    this.stop();
    const actx = await this.wake();
    const src = this.source();
    const duration = montageDuration(src.montage);
    this.stopAt = duration;
    this.memory = newPuppetMemory();
    const when = actx.currentTime + 0.12;

    for (const line of src.montage.lines) {
      const v = src.voices.get(line.id);
      if (!v || line.start + v.buffer.duration <= from) continue;
      const node = actx.createBufferSource();
      node.buffer = v.buffer;
      node.connect(actx.destination);
      if (out) node.connect(out);
      const offset = Math.max(0, from - line.start);
      node.start(when + Math.max(0, line.start - from), offset);
      this.sources.push(node);
    }

    if (src.video) {
      // A media element can be wired into the graph only once; keep the node for its life
      if (this.mediaFor !== src.video) {
        this.mediaNode?.disconnect();
        this.mediaNode = actx.createMediaElementSource(src.video);
        this.mediaFor = src.video;
      }
      this.mediaNode!.disconnect();
      this.mediaNode!.connect(actx.destination);
      if (out) this.mediaNode!.connect(out);
      const d = src.video.duration;
      src.video.currentTime = Number.isFinite(d) && d > 0 ? Math.min(from, d) : from;
      await src.video.play().catch((err) => console.warn('[mascot-studio] video did not start:', err));
    }

    this.startT = from;
    this.startedAt = performance.now() + 120;
    this.playing = true;
    const tick = () => {
      if (!this.playing) return;
      const t = this.startT + Math.max(0, performance.now() - this.startedAt) / 1000;
      if (t >= this.stopAt) {
        this.drawAt(this.stopAt);
        this.stop();
        this.onTime(this.stopAt);
        this.onEnd();
        return;
      }
      const g = this.canvas.getContext('2d');
      if (g) drawMontageFrame(g, this.canvas.width, this.canvas.height, this.source(), t, this.memory);
      this.onTime(t);
      this.timer = setTimeout(tick, FRAME_MS);
    };
    tick();
  }

  stop(): void {
    this.playing = false;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const s of this.sources) {
      try {
        s.stop();
      } catch (err) {
        // A source that never started throws InvalidStateError on stop(): nothing to undo
        console.debug('[mascot-studio] voice source already stopped:', err);
      }
      s.disconnect();
    }
    this.sources = [];
    const v = this.source().video;
    if (v && !v.paused) v.pause();
  }

  /**
   * Records the whole montage from 0 in real time. Resolves with the file; `signal` aborts.
   * `onProgress` gets 0..1.
   */
  async record(onProgress: (p: number) => void, signal: AbortSignal): Promise<{ blob: Blob; mime: string }> {
    const mime = pickRecordMime();
    if (!mime) throw new Error('RECORDER_UNSUPPORTED');
    const actx = await this.wake();
    const dest = actx.createMediaStreamDestination();
    // Measured in Chromium: an audio track with nothing playing into it yields no samples, and the
    // recorder then writes nothing (WebM 0 bytes, MP4 cut after a second). Constant silence keeps it fed.
    const silence = actx.createConstantSource();
    silence.offset.value = 0;
    silence.connect(dest);
    silence.start();
    const stream = new MediaStream([...this.canvas.captureStream(30).getVideoTracks(), ...dest.stream.getAudioTracks()]);
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 8_000_000 });
    const chunks: Blob[] = [];
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    const stopped = new Promise<void>((resolve) => {
      rec.onstop = () => resolve();
    });
    const duration = montageDuration(this.source().montage);
    const keepEnd = this.onEnd;
    let ended = false;
    const finished = new Promise<void>((resolve) => {
      this.onEnd = () => {
        ended = true;
        resolve();
      };
    });
    const onAbort = () => {
      this.stop();
      this.onEnd();
    };
    signal.addEventListener('abort', onAbort, { once: true });
    const watch = setInterval(() => onProgress(Math.min(1, (performance.now() - this.startedAt) / 1000 / duration)), 250);
    try {
      rec.start(500);
      await this.play(0, dest);
      await finished;
    } finally {
      clearInterval(watch);
      signal.removeEventListener('abort', onAbort);
      this.onEnd = keepEnd;
      if (rec.state !== 'inactive') rec.stop();
    }
    await stopped;
    // Tracks are released once the recorder has flushed its last chunk
    silence.stop();
    silence.disconnect();
    for (const tr of stream.getTracks()) tr.stop();
    if (!ended || signal.aborted) throw new Error('EXPORT_ABORTED');
    onProgress(1);
    return { blob: new Blob(chunks, { type: mime.split(';')[0] }), mime };
  }

  dispose(): void {
    this.stop();
    this.mediaNode?.disconnect();
    this.ctx?.close().catch((err) => console.warn('[mascot-studio] audio context not closed:', err));
    this.ctx = null;
  }
}
