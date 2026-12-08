/**
 * TimelineStudio.tsx — Premiere-style multi-track NLE Scenario editor inside MascotStudio.
 * Supports unlimited simultaneous actor tracks (V1, V2, V+...), dedicated FX effects track,
 * designed procedural backdrops, drag-to-move and right-edge drag-to-trim duration handles,
 * playhead razor split, Mnemosyne OS local TTS dialogue synthesis with lip-sync envelopes,
 * audio-mixed WebM scenario export, JSON save/load, and JS snippet generation.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent as ReactPointerEvent, type WheelEvent } from 'react';
import {
  BACKGROUNDS,
  ENTRANCES,
  EXPRESSIONS,
  FX_EFFECTS,
  MASCOTS,
  MUSIC_TRACKS,
  PROPS,
  STAGE_PROPS,
  STYLES,
  THEMES,
  THEME_IDS,
  VIDEO_FORMATS,
  defaultStyleForMascot,
  drawScenarioFrame,
  evaluateScene,
  extractAudioPeaks,
  getVideoFormatMeta,
  normalizeBeat,
  normalizeFxClip,
  normalizeMusicTrack,
  normalizeStageClip,
  normalizeTimeline,
  parseTimelineJson,
  preloadFxSamples,
  preloadMusicTrack,
  renderMascotSvg,
  serializeScenarioSnippet,
  serializeTimelineJson,
  splitTimelineBeatAt,
  createFxAudioPlayer,
  createMusicPlayer,
  scheduleExportFxAudio,
  scheduleExportMusicAudio,
  type FxClip,
  type MascotSpec,
  type NormalizedTimeline,
  type ScenarioBeat,
  type ScenarioTimeline,
  type StageClip,
  type TimelineEvaluation,
} from '@mascot-engine';
import {
  canvasToBase64Png,
  inHost,
  savePngInAppFolder,
  saveSvgInAppFolder,
  saveTextInAppFolder,
  showInFolder,
  type SaveOutcome,
} from './host';
import {
  extractLipSyncEnvelope,
  fetchHostVoiceCatalog,
  forgeVoiceFromPrompt,
  keepForgedVoice,
  pickPiperFallbackVoice,
  releaseVoiceDesignSession,
  synthesizeClipDialogue,
  type ForgedVoiceTake,
  type HostVoiceCatalog,
} from './voiceEngine';
import {
  VOICE_PROMPT_ARCHETYPES,
  getCharacterVoiceProfile,
  resolveSynthesisTarget,
  type CharacterVoiceProfile,
} from './voiceProfiles';
import { makeVoiceSignature, readCachedVoiceBuffer, writeCachedVoiceBuffer } from './voiceCache';
import { FurStage } from './components/Stages';
import { castActorId, castIdOf, castIdsIn, castVoiceProfile, FurActorRig } from './montage/castActors';
import { drawVideoCover, syncBackdropVideo, whenVideoReady, type BackdropVideo } from './montage/backdropVideo';
import type { MontageSummary } from './montage/useLegacyTimeline';
import { ConfirmDialog } from './components/ConfirmDialog';
import type { Character } from './model/characters';
import {
  IconCamera,
  IconChevronLeft,
  IconChevronRight,
  IconCode,
  IconCopy,
  IconDownload,
  IconFilm,
  IconFolder,
  IconLoop,
  IconMic,
  IconPause,
  IconPlay,
  IconPlus,
  IconRewind,
  IconScissors,
  IconTrash,
  IconUpload,
  IconVolume,
  IconZoomIn,
  IconZoomOut,
} from './Icons';
import {
  MIME_MASCOT_ASSET,
  MiniPropTile,
  TimelineAssetDrawer,
  type DragAssetPayload,
  type MotionPreset,
} from './TimelineAssetDrawer';
import type { Key } from './i18n/strings';

type BgMode = 'checker' | 'dark' | 'white' | 'chroma';
type StatusNotice = { kind: 'ok'; text: string; path?: string } | { kind: 'err'; text: string } | null;

type DragOp =
  | { kind: 'trimClip'; ti: number; clipId: string; startX: number; startDur: number }
  | { kind: 'moveClip'; ti: number; clipId: string; startX: number; origStart: number; moved: boolean }
  | { kind: 'trimFx'; fxId: string; startX: number; startDur: number }
  | { kind: 'moveFx'; fxId: string; startX: number; origStart: number; moved: boolean }
  | { kind: 'trimStage'; stageId: string; startX: number; startDur: number }
  | { kind: 'moveStage'; stageId: string; startX: number; origStart: number; moved: boolean }
  | {
      kind: 'canvasActor';
      ti: number;
      clipId: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origToX?: number;
      origToY?: number;
      scaleFactorX: number;
      scaleFactorY: number;
      moved: boolean;
    }
  | {
      kind: 'canvasStage';
      stageId: string;
      startX: number;
      startY: number;
      origX: number;
      origY: number;
      origToX: number;
      origToY: number;
      scaleFactorX: number;
      scaleFactorY: number;
      moved: boolean;
    }
  | { kind: 'scrub' };

interface CanvasStageItemLayout {
  clip: StageClip;
  cx: number;
  cy: number;
  radius: number;
  label: string;
}

interface CanvasActorLayout {
  trackIndex: number;
  clipIndex: number;
  clip: ScenarioBeat;
  cx: number;
  cy: number;
  baseSize: number;
  label: string;
}

function clampVal(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

type TimelineClipboard =
  | { kind: 'beat'; beat: ScenarioBeat; srcId: string }
  | { kind: 'stage'; stage: StageClip }
  | { kind: 'fx'; fx: FxClip };

function isTextEditingTarget(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

function nextPasteStartTime(
  items: ReadonlyArray<{ start?: number; duration: number }>,
  preferred: number,
  anchor?: { start?: number; duration: number }
): number {
  const overlap = items.find((item) => Math.abs((item.start ?? 0) - preferred) < 0.06);
  if (!overlap) return preferred;
  const ref = anchor ?? overlap;
  return Math.max(0, Math.round(((ref.start ?? preferred) + ref.duration) * 10) / 10);
}

/** Applies synthesized voice envelope + duration onto a beat and ripples downstream clips cleanly. */
function applyClipSpeechToDraft(
  draft: NormalizedTimeline,
  trIdx: number,
  clipId: string,
  speechDuration: number,
  envelope30fps: number[]
): void {
  const targetTrack = draft.tracks[trIdx];
  const liveClip = targetTrack?.clips.find((c) => c.id === clipId);
  if (!liveClip) return;
  const curStart = liveClip.start ?? 0;
  const curDur = liveClip.duration;
  const paddedDur = Math.max(curDur, Math.ceil(speechDuration * 10) / 10);
  const delta = Math.max(0, Math.round((paddedDur - curDur) * 100) / 100);
  const oldEnd = curStart + curDur;

  draft.tracks.forEach((tr, trackIndex) => {
    tr.clips = tr.clips.map((c, idx) => {
      if (trackIndex === trIdx && c.id === clipId) {
        return normalizeBeat(
          {
            ...c,
            autoTalk: true,
            voiceEnvelope: envelope30fps,
            voiceDuration: speechDuration,
            duration: paddedDur,
          },
          idx,
          c.start ?? 0
        );
      }
      if (delta > 0) {
        const cStart = c.start ?? 0;
        const cEnd = c.end ?? cStart + c.duration;
        if (cStart >= oldEnd - 0.05) {
          const shifted = Math.round((cStart + delta) * 100) / 100;
          return normalizeBeat({ ...c, start: shifted }, idx, shifted);
        }
        if (cStart < oldEnd - 0.05 && cEnd >= oldEnd - 0.05 && !c.caption?.trim()) {
          return normalizeBeat(
            { ...c, duration: Math.round((c.duration + delta) * 100) / 100 },
            idx,
            cStart
          );
        }
      }
      return c;
    });
  });

  if (delta > 0) {
    draft.fxClips = draft.fxClips.map((fx, idx) => {
      const fStart = fx.start ?? 0;
      const fEnd = fx.end ?? fStart + fx.duration;
      if (fStart >= oldEnd - 0.05) {
        return normalizeFxClip({ ...fx, start: Math.round((fStart + delta) * 100) / 100 }, idx);
      }
      if (fStart < oldEnd - 0.05 && fEnd >= oldEnd - 0.05) {
        return normalizeFxClip({ ...fx, duration: Math.round((fx.duration + delta) * 100) / 100 }, idx);
      }
      return fx;
    });
    draft.stageClips = draft.stageClips.map((sc, idx) => {
      const sStart = sc.start ?? 0;
      const sEnd = sc.end ?? sStart + sc.duration;
      if (sStart >= oldEnd - 0.05) {
        return normalizeStageClip({ ...sc, start: Math.round((sStart + delta) * 100) / 100 }, idx);
      }
      if (sStart < oldEnd - 0.05 && sEnd >= oldEnd - 0.05) {
        return normalizeStageClip({ ...sc, duration: Math.round((sc.duration + delta) * 100) / 100 }, idx);
      }
      return sc;
    });
  }
}

function computeStageLayout(
  norm: NormalizedTimeline,
  ev: TimelineEvaluation,
  width: number,
  height: number,
  nameOf: (mascot: string) => string
): { portrait: boolean; actors: CanvasActorLayout[]; stageItems: CanvasStageItemLayout[] } {
  const portrait = height > width * 1.15;
  const multi = ev.activeActors.length > 1;
  const hasCaptions = ev.activeActors.some((a) => Boolean(a.beat.caption));

  const actors: CanvasActorLayout[] = ev.activeActors.map((actor) => {
    const scaleFactor = portrait && multi ? 0.56 : hasCaptions ? 0.68 : 0.8;
    const baseSize = Math.min(width, height) * scaleFactor * actor.scale;
    const rawCx = width * 0.5 + actor.offsetX * width;
    const isTravelRunner =
      Math.abs((actor.clip.toX ?? actor.clip.offsetX) - actor.clip.offsetX) > 0.25 ||
      Math.abs(actor.offsetX) > 0.45;
    const cx = portrait && !isTravelRunner ? clampVal(rawCx, baseSize * 0.34, width - baseSize * 0.34) : rawCx;
    const cy = portrait
      ? height * (hasCaptions ? 0.62 : 0.56) + actor.offsetY * height * 0.65
      : height * (hasCaptions ? 0.58 : 0.52) + actor.offsetY * height;
    return {
      trackIndex: actor.trackIndex,
      clipIndex: actor.clipIndex,
      clip: actor.clip,
      cx,
      cy,
      baseSize,
      label: `V${actor.trackIndex + 1} · ${nameOf(actor.clip.mascot)}`,
    };
  });

  const t = ev.time;
  const stageItems: CanvasStageItemLayout[] = norm.stageClips
    .filter((sc) => t >= sc.start && t <= (sc.end ?? sc.start + sc.duration))
    .map((sc) => {
      const localT = clampVal(t - sc.start, 0, Math.max(0.01, sc.duration));
      const prog = sc.duration > 0 ? clampVal(localT / sc.duration, 0, 1) : 0;
      const curX = sc.x + ((sc.toX ?? sc.x) - sc.x) * prog;
      const curY = sc.y + ((sc.toY ?? sc.y) - sc.y) * prog;
      const meta = STAGE_PROPS.find((p) => p.id === sc.prop);
      return {
        clip: sc,
        cx: width * 0.5 + curX * width,
        cy: height * 0.56 + curY * height,
        radius: Math.max(26, Math.min(width, height) * 0.14 * (sc.scale || 1)),
        label: meta?.label.replace(/^[^\p{L}\p{N}]+/u, '').trim() ?? sc.prop,
      };
    });

  return { portrait, actors, stageItems };
}

interface TimelineStudioProps {
  bg: BgMode;
  setBg: (bg: BgMode) => void;
  studioSpec: MascotSpec;
  measureAudioRms: () => number | null;
  onAudioFile: (file: File) => void;
  audioName: string | null;
  audioDuration: number;
  audioPeaks: number[];
  triggerDownload: (blob: Blob, filename: string) => void;
  scenario: ScenarioTimeline;
  setScenario: React.Dispatch<React.SetStateAction<ScenarioTimeline>>;
  selectedIdx: number;
  setSelectedIdx: React.Dispatch<React.SetStateAction<number>>;
  time: number;
  setTime: React.Dispatch<React.SetStateAction<number>>;
  voiceProfiles: Record<string, CharacterVoiceProfile>;
  onSaveVoiceProfile: (mascotId: string, profile: CharacterVoiceProfile) => void;
  speakAllActionRef?: React.MutableRefObject<(() => Promise<number>) | null>;
  clipAudioMapRef?: React.MutableRefObject<Map<string, AudioBuffer>>;
  sharedTtsCtxRef?: React.MutableRefObject<AudioContext | null>;
  tlDiagRef?: React.MutableRefObject<{ playing: boolean; audioState: string }>;
  /** The person's characters: fur creatures play in the montage as `cast:<id>` clips. */
  cast?: Character[];
  /** A cast character's voice set from the montage goes back to the character. */
  onCastVoice?: (characterId: string, profile: CharacterVoiceProfile) => void;
  /** An imported video drawn in place of the designed backdrop (montage/backdropVideo.ts). */
  backdropVideo?: BackdropVideo | null;
  onBackdropVideo?: (file: File | null) => Promise<void>;
  /** The person's montages (montage/montageLibrary.ts); without them the list is not shown. */
  montages?: MontageSummary[];
  currentMontageId?: string;
  onSwitchMontage?: (id: string) => void;
  onNewMontage?: () => void;
  /** Deletes a montage and its voices; resolves with the count of voices deleted. */
  onDeleteMontage?: (id: string) => Promise<number>;
  t: (key: Key, vars?: Record<string, string | number>) => string;
}

const NO_CAST: Character[] = [];
// Backdrop picker values that are not decors
const VIDEO_BACKDROP = '__video__';
const IMPORT_VIDEO = '__import-video__';

export function clonePresetTimeline(preset: ScenarioTimeline): ScenarioTimeline {
  const norm = normalizeTimeline(preset);
  const pid = preset.id ?? 'custom';
  const tracks = norm.tracks.map((tr, ti) => ({
    ...tr,
    clips: tr.clips.map(({ end: _e, ...c }, ci) => ({
      ...c,
      id: `${pid}::${c.id || `${ti}-${ci}`}`,
    })),
  }));
  return {
    version: 2,
    title: norm.title,
    loop: norm.loop,
    format: norm.format,
    background: norm.background,
    tracks,
    fxClips: norm.fxClips.map(({ end: _e, ...f }, fi) => ({
      ...f,
      id: `fx::${pid}::${f.id || fi}`,
    })),
    stageClips: (norm.stageClips ?? []).map(({ end: _e, ...s }, si) => ({
      ...s,
      id: `st::${pid}::${s.id || si}`,
    })),
    music: { ...norm.music },
    beats: tracks[0]?.clips ?? [],
  };
}

function fmtTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  return `${String(mins).padStart(2, '0')}:${rem.toFixed(2).padStart(5, '0')}`;
}

function sampleEnvelopeBars(envelope: number[] | undefined, barCount = 24): number[] {
  if (!Array.isArray(envelope) || envelope.length === 0) {
    return Array.from({ length: barCount }, (_, i) => 22 + ((i * 19) % 45));
  }
  const bars: number[] = [];
  for (let i = 0; i < barCount; i++) {
    const start = Math.floor((i * envelope.length) / barCount);
    const end = Math.max(start + 1, Math.floor(((i + 1) * envelope.length) / barCount));
    let peak = 0;
    for (let j = start; j < end && j < envelope.length; j++) {
      const v = envelope[j] ?? 0;
      if (v > peak) peak = v;
    }
    bars.push(Math.max(15, Math.min(100, Math.round(peak * 100))));
  }
  return bars;
}

export default function TimelineStudio({
  bg,
  setBg,
  studioSpec,
  measureAudioRms,
  onAudioFile,
  audioName,
  audioDuration,
  audioPeaks,
  triggerDownload,
  scenario,
  setScenario,
  selectedIdx,
  setSelectedIdx,
  time,
  setTime,
  voiceProfiles: savedVoiceProfiles,
  onSaveVoiceProfile: saveVoiceProfile,
  speakAllActionRef,
  clipAudioMapRef,
  sharedTtsCtxRef,
  tlDiagRef,
  cast = NO_CAST,
  onCastVoice,
  backdropVideo = null,
  onBackdropVideo,
  montages,
  currentMontageId,
  onSwitchMontage,
  onNewMontage,
  onDeleteMontage,
  t,
}: TimelineStudioProps) {
  const [deleting, setDeleting] = useState<MontageSummary | null>(null);
  // A cast character's clips speak with the character's own voice, and a voice chosen here goes
  // back to the character: one voice per character, wherever it is set
  const voiceProfiles = useMemo(() => {
    const out = { ...savedVoiceProfiles };
    for (const c of cast) out[castActorId(c)] = castVoiceProfile(c);
    return out;
  }, [cast, savedVoiceProfiles]);
  const onSaveVoiceProfile = useCallback(
    (mascotId: string, profile: CharacterVoiceProfile) => {
      const id = castIdOf(mascotId);
      if (!id) saveVoiceProfile(mascotId, profile);
      else if (onCastVoice) onCastVoice(id, profile);
      else console.warn('[mascot-studio] no place to keep the voice of', mascotId);
    },
    [onCastVoice, saveVoiceProfile]
  );
  const furCast = useMemo(() => cast.filter((c) => c.engine === 'fur'), [cast]);
  const nameOf = useCallback(
    (mascot: string): string => {
      const id = castIdOf(mascot);
      if (id) return cast.find((c) => c.id === id)?.name ?? t('tl.castGone');
      return MASCOTS.find((m) => m.id === mascot)?.name ?? mascot;
    },
    [cast, t]
  );
  const nameOfRef = useRef(nameOf);
  nameOfRef.current = nameOf;
  // Fur creatures are drawn from their stages, stepped by the timeline's clock (castActors.ts)
  const rigRef = useRef<FurActorRig | null>(null);
  if (!rigRef.current) rigRef.current = new FurActorRig();
  const rig = rigRef.current;
  // The element the backdrop is drawn from: the preview's video, or the export's own while it records
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const backdropRef = useRef<HTMLVideoElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const drawBackdrop = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const v = backdropRef.current;
    return v ? drawVideoCover(ctx, v, w, h) : false;
  }, []);
  const actorsAt = useCallback(
    (time: number) => {
      rig.time = time;
      return { drawActor: rig.draw, drawBackdrop };
    },
    [rig, drawBackdrop]
  );
  useEffect(() => {
    for (const c of furCast) rig.update(c);
  }, [furCast, rig]);
  // While an export draws, the preview stays still: two drivers would step the same stage
  const recordingRef = useRef(false);
  useEffect(() => {
    if (!recordingRef.current) backdropRef.current = backdropVideo ? previewVideoRef.current : null;
  }, [backdropVideo]);
  const [playing, setPlaying] = useState(false);
  const [pxPerSec, setPxPerSec] = useState(95);
  const [selTrackIdx, setSelTrackIdx] = useState(0);
  const [selFxId, setSelFxId] = useState<string | null>(null);
  const [newFxId, setNewFxId] = useState<string>(FX_EFFECTS[0]?.id ?? 'explosion');
  const [selStageId, setSelStageId] = useState<string | null>(null);
  const [newStagePropId, setNewStagePropId] = useState<string>(STAGE_PROPS[0]?.id ?? 'mac');
  const [recording, setRecording] = useState(false);
  const [recProgress, setRecProgress] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [status, setStatus] = useState<StatusNotice>(null);
  const [voiceCatalog, setVoiceCatalog] = useState<HostVoiceCatalog | null>(null);
  const [synthBusy, setSynthBusy] = useState(false);
  const [voiceCount, setVoiceCount] = useState(0);
  const [fxMuted, setFxMuted] = useState(false);
  const [selMusic, setSelMusic] = useState(false);
  const [musicPeaks, setMusicPeaks] = useState<number[]>([]);
  const [customMusicName, setCustomMusicName] = useState<string | null>(null);
  const [showForge, setShowForge] = useState(false);
  const [forgeArchId, setForgeArchId] = useState<string>(VOICE_PROMPT_ARCHETYPES[0]!.id);
  const [forgePrompt, setForgePrompt] = useState<string>(VOICE_PROMPT_ARCHETYPES[0]!.defaultFree);
  const [forgeLang, setForgeLang] = useState<string>('fr');
  const [forgeBusy, setForgeBusy] = useState(false);
  const [forgedTake, setForgedTake] = useState<ForgedVoiceTake | null>(null);
  const [forgeSaveLabel, setForgeSaveLabel] = useState<string>('');
  const didForgeRef = useRef(false);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gridRef = useRef<HTMLDivElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const captionInputRef = useRef<HTMLInputElement>(null);
  const dragPayloadRef = useRef<DragAssetPayload | null>(null);
  const clipboardRef = useRef<TimelineClipboard | null>(null);
  const clipSeqRef = useRef(0);
  const playingRef = useRef(playing);
  playingRef.current = playing;
  const [dropHover, setDropHover] = useState<string | null>(null);
  const timeRef = useRef(time);
  timeRef.current = time;

  const dragOpRef = useRef<DragOp | null>(null);
  const localTtsCtxRef = useRef<AudioContext | null>(null);
  const ttsCtxRef = sharedTtsCtxRef ?? localTtsCtxRef;
  const localClipAudioRef = useRef<Map<string, AudioBuffer>>(new Map());
  const clipAudioRef = clipAudioMapRef ?? localClipAudioRef;
  const activeSourcesRef = useRef<Set<AudioBufferSourceNode>>(new Set());
  const triggeredIdsRef = useRef<Set<string>>(new Set());
  const prevPlayTimeRef = useRef<number>(time);
  const fxMutedRef = useRef(fxMuted);
  fxMutedRef.current = fxMuted;
  const fxPlayerRef = useRef<ReturnType<typeof createFxAudioPlayer> | null>(null);
  const musicPlayerRef = useRef<ReturnType<typeof createMusicPlayer> | null>(null);

  const ensureFxPlayer = useCallback(() => {
    if (!fxPlayerRef.current) fxPlayerRef.current = createFxAudioPlayer();
    return fxPlayerRef.current;
  }, []);

  const ensureMusicPlayer = useCallback(() => {
    if (!musicPlayerRef.current) musicPlayerRef.current = createMusicPlayer();
    return musicPlayerRef.current;
  }, []);

  const norm = useMemo(() => normalizeTimeline(scenario), [scenario]);
  const normRef = useRef(norm);
  normRef.current = norm;
  const stageChars = useMemo(() => {
    const used = new Set(castIdsIn(norm.tracks));
    return furCast.filter((c) => used.has(c.id));
  }, [furCast, norm.tracks]);
  const castChoices = useMemo(() => furCast.map((c) => ({ id: castActorId(c), name: c.name, thumb: c.thumb })), [furCast]);
  const pxRef = useRef(pxPerSec);
  pxRef.current = pxPerSec;
  const voiceProfilesRef = useRef(voiceProfiles);
  voiceProfilesRef.current = voiceProfiles;

  const safeTrackIdx = Math.max(0, Math.min(norm.tracks.length - 1, selTrackIdx));
  const activeTrack = norm.tracks[safeTrackIdx]!;
  const safeClipIdx = Math.max(0, Math.min(activeTrack.clips.length - 1, selectedIdx));
  const selectedBeat = activeTrack.clips[safeClipIdx]!;
  const selectedFx = selFxId ? norm.fxClips.find((f) => f.id === selFxId) ?? null : null;
  const selectedStage = selStageId ? norm.stageClips.find((s) => s.id === selStageId) ?? null : null;

  const currentEval = useMemo(() => evaluateScene(norm, time), [norm, time]);
  const snippet = useMemo(() => serializeScenarioSnippet(norm), [norm]);

  /** Stops every sound and the playhead before the montage changes under the screen. */
  const stopEverything = () => {
    stopVoiceSources();
    fxPlayerRef.current?.stopAll();
    musicPlayerRef.current?.stop();
    setPlaying(false);
  };
  const stopVoiceSources = useCallback(() => {
    for (const src of activeSourcesRef.current) {
      try {
        src.stop();
        src.disconnect();
      } catch (err) {
        console.warn('[mascot-studio] voice source stop ignored:', err);
      }
    }
    activeSourcesRef.current.clear();
    triggeredIdsRef.current.clear();
  }, []);

  const ensureTtsAudioCtx = useCallback((): AudioContext | null => {
    if (typeof window === 'undefined') return null;
    if (!ttsCtxRef.current || ttsCtxRef.current.state === 'closed') {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (typeof Ctx !== 'function') return null;
      ttsCtxRef.current = new Ctx();
    }
    if (ttsCtxRef.current.state === 'suspended') {
      void ttsCtxRef.current.resume().catch((err) => {
        console.warn('[mascot-studio] audio context resume failed:', err);
      });
    }
    return ttsCtxRef.current;
  }, [ttsCtxRef]);

  const playBufferNow = useCallback(
    async (buf: AudioBuffer) => {
      const actx = ensureTtsAudioCtx();
      if (!actx) return;
      if (actx.state === 'suspended') {
        try {
          await actx.resume();
        } catch (err) {
          console.warn('[mascot-studio] audio context resume failed before playback:', err);
        }
      }
      stopVoiceSources();
      const src = actx.createBufferSource();
      src.buffer = buf;
      src.connect(actx.destination);
      src.onended = () => activeSourcesRef.current.delete(src);
      activeSourcesRef.current.add(src);
      src.start(0);
    },
    [ensureTtsAudioCtx, stopVoiceSources]
  );

  // Load host TTS voices when running inside Mnemosyne OS
  useEffect(() => {
    if (!inHost()) return;
    let active = true;
    fetchHostVoiceCatalog()
      .then((cat) => {
        if (active && cat) setVoiceCatalog(cat);
      })
      .catch((err) => {
        console.warn('[mascot-studio] voice catalog load failed:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Preload decoded waveform peaks for the active M1 backing music / bass track
  useEffect(() => {
    const trackId = norm.music.trackId;
    if (!trackId || trackId === 'none') {
      setMusicPeaks([]);
      return;
    }
    const player = ensureMusicPlayer();
    if (trackId === '__custom__') {
      const customBuf = player.getCustomBuffer();
      setMusicPeaks(customBuf ? extractAudioPeaks(customBuf, 96) : []);
      return;
    }
    let active = true;
    void player
      .loadTrack(trackId)
      .then((res) => {
        if (active) setMusicPeaks(res?.peaks ?? []);
      })
      .catch((err) => {
        console.debug('[mascot-studio] music track peaks load skipped:', err);
      });
    return () => {
      active = false;
    };
  }, [ensureMusicPlayer, norm.music.trackId]);

  // Stop playing clip voices & FX sounds cleanly on pause or unmount
  useEffect(() => {
    if (tlDiagRef) {
      tlDiagRef.current = { playing, audioState: ttsCtxRef.current?.state ?? 'uninitialized' };
    }
    if (!playing) {
      stopVoiceSources();
      fxPlayerRef.current?.stopAll();
      musicPlayerRef.current?.stop();
    }
  }, [playing, stopVoiceSources, tlDiagRef, ttsCtxRef]);

  useEffect(() => {
    return () => {
      stopVoiceSources();
      if (didForgeRef.current) releaseVoiceDesignSession();
      fxPlayerRef.current?.dispose();
      fxPlayerRef.current = null;
      musicPlayerRef.current?.dispose();
      musicPlayerRef.current = null;
      if (!sharedTtsCtxRef && localTtsCtxRef.current && localTtsCtxRef.current.state !== 'closed') {
        localTtsCtxRef.current.close().catch((err) => {
          console.warn('[mascot-studio] tts audio close failed:', err);
        });
      }
    };
  }, [sharedTtsCtxRef, stopVoiceSources]);

  // 60fps Canvas playback loop for the NLE monitor + per-clip dialogue audio sync
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const cur = normRef.current;

      if (playing && !dragOpRef.current) {
        let next = timeRef.current + dt;
        if (next >= cur.totalDuration) {
          if (cur.loop) {
            next %= cur.totalDuration;
            stopVoiceSources();
          } else {
            stopVoiceSources();
            fxPlayerRef.current?.stopAll();
            musicPlayerRef.current?.stop();
            next = cur.totalDuration;
            setPlaying(false);
          }
        }
        if (next < prevPlayTimeRef.current) {
          stopVoiceSources();
        }
        prevPlayTimeRef.current = next;
        timeRef.current = next;
        setTime(next);
      }

      const pv = previewVideoRef.current;
      if (pv?.getAttribute('src')) syncBackdropVideo(pv, timeRef.current, playing && !dragOpRef.current && !recordingRef.current);

      const rms = measureAudioRms();
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext('2d');
      const ev =
        canvas && ctx && !recordingRef.current
          ? (() => {
              ctx.clearRect(0, 0, canvas.width, canvas.height);
              return drawScenarioFrame(ctx, cur, timeRef.current, {
                width: canvas.width,
                height: canvas.height,
                ...(rms !== null ? { speechRms: rms } : {}),
                ...actorsAt(timeRef.current),
              });
            })()
          : evaluateScene(cur, timeRef.current, { ...(rms !== null ? { speechRms: rms } : {}) });

      const activeIds = new Set(ev.activeActors.map((a) => a.clip.id));
      for (const prevId of triggeredIdsRef.current) {
        if (!activeIds.has(prevId)) triggeredIdsRef.current.delete(prevId);
      }

      if (playing && !dragOpRef.current && clipAudioRef.current.size > 0) {
        const actx = ensureTtsAudioCtx();
        if (actx && actx.state === 'running') {
          for (const actor of ev.activeActors) {
            const buf = clipAudioRef.current.get(actor.clip.id);
            if (!buf || triggeredIdsRef.current.has(actor.clip.id)) continue;
            const offset = Math.max(0, actor.localT);
            const playDur = Math.min(buf.duration - offset, Math.max(0.08, actor.clip.duration - offset + 0.06));
            if (offset < buf.duration - 0.02 && playDur > 0.04) {
              try {
                const src = actx.createBufferSource();
                src.buffer = buf;
                src.connect(actx.destination);
                src.onended = () => {
                  activeSourcesRef.current.delete(src);
                };
                activeSourcesRef.current.add(src);
                src.start(0, offset, playDur);
                triggeredIdsRef.current.add(actor.clip.id);
              } catch (err) {
                console.warn('[mascot-studio] voice playback start failed:', err);
              }
            }
          }
        }
      }

      fxPlayerRef.current?.sync(ev.activeFx, playing && !dragOpRef.current, ev.time, fxMutedRef.current);
      const isSpeakingNow = ev.activeActors.some(
        (a) => Boolean(a.clip.caption.trim()) && (clipAudioRef.current.has(a.clip.id) || (playing && !dragOpRef.current))
      );
      musicPlayerRef.current?.sync(cur.music, playing && !dragOpRef.current, ev.time, isSpeakingNow);

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [ensureTtsAudioCtx, playing, measureAudioRms, setTime, stopVoiceSources]);

  const scrubAtClientX = useCallback(
    (clientX: number) => {
      const grid = gridRef.current;
      if (!grid) return;
      const rect = grid.getBoundingClientRect();
      const x = Math.max(0, clientX - rect.left);
      const nextT = Math.min(normRef.current.totalDuration, x / pxRef.current);
      stopVoiceSources();
      timeRef.current = nextT;
      prevPlayTimeRef.current = nextT;
      setTime(nextT);
      const ev = evaluateScene(normRef.current, nextT, { loop: false });
      const active = ev.activeActors.find((a) => a.trackIndex === safeTrackIdx) ?? ev.activeActors[0];
      if (active) setSelectedIdx(active.clipIndex);
    },
    [safeTrackIdx, setSelectedIdx, setTime, stopVoiceSources]
  );

  // Helper to commit normalized multi-track mutations cleanly
  const updateTimeline = useCallback(
    (mutator: (draft: ReturnType<typeof normalizeTimeline>) => void) => {
      setScenario((prev) => {
        const draft = normalizeTimeline(prev);
        mutator(draft);
        const rebuilt = normalizeTimeline(draft);
        return {
          version: 2,
          title: rebuilt.title,
          loop: rebuilt.loop,
          format: rebuilt.format,
          background: rebuilt.background,
          tracks: rebuilt.tracks,
          fxClips: rebuilt.fxClips,
          stageClips: rebuilt.stageClips,
          music: rebuilt.music,
          beats: rebuilt.tracks[0]?.clips ?? [],
        };
      });
    },
    [setScenario]
  );

  // Re-hydrate previously synthesized TTS buffers from IndexedDB across reloads & preset switches
  useEffect(() => {
    const actx = ensureTtsAudioCtx();
    if (!actx) return;
    let active = true;
    const missing: Array<{ ti: number; id: string; sig: string; fallbackSig: string | null; needsMeta: boolean }> = [];
    norm.tracks.forEach((tr, ti) => {
      tr.clips.forEach((clip) => {
        if (!clip.caption.trim() || clipAudioRef.current.has(clip.id)) return;
        const prof = getCharacterVoiceProfile(voiceProfilesRef.current, clip.mascot);
        const target = resolveSynthesisTarget(prof, tr.voiceId, voiceCatalog);
        const sig = makeVoiceSignature({ caption: clip.caption, ...target });
        const fallbackSig =
          target.engine !== 'piper'
            ? makeVoiceSignature({
                caption: clip.caption,
                engine: 'piper',
                voice: pickPiperFallbackVoice(clip.mascot, target.voice, voiceCatalog?.piperVoices ?? []),
                speed: target.speed,
              })
            : null;
        missing.push({
          ti,
          id: clip.id,
          sig,
          fallbackSig,
          needsMeta: !clip.voiceEnvelope?.length || !clip.voiceDuration,
        });
      });
    });
    if (missing.length === 0) return;

    void (async () => {
      const restoredList: Array<{ ti: number; id: string; buf: AudioBuffer; env: number[] }> = [];
      for (const item of missing) {
        if (!active) return;
        if (clipAudioRef.current.has(item.id)) continue;
        let buf = await readCachedVoiceBuffer(actx, item.sig);
        if (!buf && item.fallbackSig) {
          buf = await readCachedVoiceBuffer(actx, item.fallbackSig);
        }
        if (buf && active) {
          clipAudioRef.current.set(item.id, buf);
          const env = item.needsMeta ? extractLipSyncEnvelope(buf.getChannelData(0), buf.sampleRate) : [];
          restoredList.push({ ti: item.ti, id: item.id, buf, env });
        }
      }
      if (restoredList.length > 0 && active) {
        const needsSync = restoredList.filter((r) => r.env.length > 0);
        if (needsSync.length > 0) {
          updateTimeline((draft) => {
            for (const item of needsSync) {
              applyClipSpeechToDraft(draft, item.ti, item.id, item.buf.duration, item.env);
            }
          });
        }
        setVoiceCount((v) => v + restoredList.length);
      }
    })();

    return () => {
      active = false;
    };
  }, [clipAudioRef, ensureTtsAudioCtx, norm.tracks, updateTimeline, voiceCatalog, voiceProfiles]);

  // Global pointer drag listeners for move, right-edge trim, FX move/trim, and ruler scrub
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const op = dragOpRef.current;
      if (!op) return;
      if (op.kind === 'trimClip') {
        if (playingRef.current) stopVoiceSources();
        const deltaSec = (e.clientX - op.startX) / pxRef.current;
        const nextDur = Math.max(0.3, Math.min(30, Math.round((op.startDur + deltaSec) * 10) / 10));
        updateTimeline((draft) => {
          const tr = draft.tracks[op.ti];
          if (!tr) return;
          tr.clips = tr.clips.map((c, idx) =>
            c.id === op.clipId ? normalizeBeat({ ...c, duration: nextDur }, idx, c.start) : c
          );
        });
      } else if (op.kind === 'moveClip') {
        if (playingRef.current) stopVoiceSources();
        const dx = e.clientX - op.startX;
        if (Math.abs(dx) > 3) op.moved = true;
        const nextStart = Math.max(0, Math.round((op.origStart + dx / pxRef.current) * 10) / 10);
        updateTimeline((draft) => {
          const tr = draft.tracks[op.ti];
          if (!tr) return;
          tr.clips = tr.clips.map((c, idx) =>
            c.id === op.clipId ? normalizeBeat({ ...c, start: nextStart }, idx, nextStart) : c
          );
        });
      } else if (op.kind === 'trimFx') {
        const deltaSec = (e.clientX - op.startX) / pxRef.current;
        const nextDur = Math.max(0.4, Math.min(30, Math.round((op.startDur + deltaSec) * 10) / 10));
        updateTimeline((draft) => {
          draft.fxClips = draft.fxClips.map((f, idx) =>
            f.id === op.fxId ? normalizeFxClip({ ...f, duration: nextDur }, idx) : f
          );
        });
      } else if (op.kind === 'moveFx') {
        const dx = e.clientX - op.startX;
        if (Math.abs(dx) > 3) op.moved = true;
        const nextStart = Math.max(0, Math.round((op.origStart + dx / pxRef.current) * 10) / 10);
        updateTimeline((draft) => {
          draft.fxClips = draft.fxClips.map((f, idx) =>
            f.id === op.fxId ? normalizeFxClip({ ...f, start: nextStart }, idx) : f
          );
        });
      } else if (op.kind === 'trimStage') {
        const deltaSec = (e.clientX - op.startX) / pxRef.current;
        const nextDur = Math.max(0.4, Math.min(45, Math.round((op.startDur + deltaSec) * 10) / 10));
        updateTimeline((draft) => {
          draft.stageClips = draft.stageClips.map((s, idx) =>
            s.id === op.stageId ? normalizeStageClip({ ...s, duration: nextDur }, idx) : s
          );
        });
      } else if (op.kind === 'moveStage') {
        const dx = e.clientX - op.startX;
        if (Math.abs(dx) > 3) op.moved = true;
        const nextStart = Math.max(0, Math.round((op.origStart + dx / pxRef.current) * 10) / 10);
        updateTimeline((draft) => {
          draft.stageClips = draft.stageClips.map((s, idx) =>
            s.id === op.stageId ? normalizeStageClip({ ...s, start: nextStart }, idx) : s
          );
        });
      } else if (op.kind === 'canvasActor') {
        const dxPx = e.clientX - op.startX;
        const dyPx = e.clientY - op.startY;
        if (Math.abs(dxPx) > 2 || Math.abs(dyPx) > 2) op.moved = true;
        const clampX = (v: number) => Math.max(-0.75, Math.min(0.75, Math.round(v * 100) / 100));
        const clampY = (v: number) => Math.max(-0.38, Math.min(0.46, Math.round(v * 100) / 100));
        const nextX = clampX(op.origX + dxPx * op.scaleFactorX);
        const nextY = clampY(op.origY + dyPx * op.scaleFactorY);
        const ddx = nextX - op.origX;
        const ddy = nextY - op.origY;
        updateTimeline((draft) => {
          const tr = draft.tracks[op.ti];
          if (!tr) return;
          tr.clips = tr.clips.map((c, idx) =>
            c.id === op.clipId
              ? normalizeBeat(
                  {
                    ...c,
                    offsetX: nextX,
                    offsetY: nextY,
                    ...(op.origToX !== undefined ? { toX: clampX(op.origToX + ddx) } : {}),
                    ...(op.origToY !== undefined ? { toY: clampY(op.origToY + ddy) } : {}),
                  },
                  idx,
                  c.start
                )
              : c
          );
        });
      } else if (op.kind === 'canvasStage') {
        const dxPx = e.clientX - op.startX;
        const dyPx = e.clientY - op.startY;
        if (Math.abs(dxPx) > 2 || Math.abs(dyPx) > 2) op.moved = true;
        const clampX = (v: number) => Math.max(-0.75, Math.min(0.75, Math.round(v * 100) / 100));
        const clampY = (v: number) => Math.max(-0.42, Math.min(0.46, Math.round(v * 100) / 100));
        const nextX = clampX(op.origX + dxPx * op.scaleFactorX);
        const nextY = clampY(op.origY + dyPx * op.scaleFactorY);
        const ddx = nextX - op.origX;
        const ddy = nextY - op.origY;
        updateTimeline((draft) => {
          draft.stageClips = draft.stageClips.map((s, idx) =>
            s.id === op.stageId
              ? normalizeStageClip(
                  {
                    ...s,
                    x: nextX,
                    y: nextY,
                    toX: clampX(op.origToX + ddx),
                    toY: clampY(op.origToY + ddy),
                  },
                  idx
                )
              : s
          );
        });
      } else if (op.kind === 'scrub') {
        scrubAtClientX(e.clientX);
      }
    };

    const onUp = () => {
      dragOpRef.current = null;
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [scrubAtClientX, updateTimeline]);

  const seekBeat = useCallback(
    (trIdx: number, clipIdx: number, previewPose = !playing) => {
      stopVoiceSources();
      const clampedTrack = Math.max(0, Math.min(norm.tracks.length - 1, trIdx));
      const track = norm.tracks[clampedTrack]!;
      const clampedClip = Math.max(0, Math.min(track.clips.length - 1, clipIdx));
      const targetBeat = track.clips[clampedClip];
      const baseStart = targetBeat?.start ?? 0;
      const offset = previewPose && targetBeat ? Math.min(0.55, targetBeat.duration * 0.35) : 0;
      setSelTrackIdx(clampedTrack);
      setSelectedIdx(clampedClip);
      setSelFxId(null);
      setSelStageId(null);
      setSelMusic(false);
      const nextT = baseStart + offset;
      timeRef.current = nextT;
      prevPlayTimeRef.current = nextT;
      setTime(nextT);
    },
    [norm.tracks, playing, setSelectedIdx, setTime, stopVoiceSources]
  );

  const patchBeat = useCallback(
    (patch: Partial<ScenarioBeat>) => {
      const targetId = selectedBeat.id;
      if (patch.caption !== undefined && patch.caption !== selectedBeat.caption) {
        clipAudioRef.current.delete(targetId);
      }
      updateTimeline((draft) => {
        const tr = draft.tracks[safeTrackIdx];
        if (!tr) return;
        tr.clips = tr.clips.map((c, idx) =>
          c.id === targetId ? normalizeBeat({ ...c, ...patch }, idx, patch.start ?? c.start) : c
        );
      });
    },
    [clipAudioRef, safeTrackIdx, selectedBeat.caption, selectedBeat.id, updateTimeline]
  );

  const patchSelectedFx = useCallback(
    (patch: Partial<FxClip>) => {
      if (!selectedFx) return;
      const targetId = selectedFx.id;
      updateTimeline((draft) => {
        draft.fxClips = draft.fxClips.map((f, idx) =>
          f.id === targetId ? normalizeFxClip({ ...f, ...patch }, idx) : f
        );
      });
    },
    [selectedFx, updateTimeline]
  );

  const patchSelectedStage = useCallback(
    (patch: Partial<StageClip>) => {
      if (!selectedStage) return;
      const targetId = selectedStage.id;
      updateTimeline((draft) => {
        draft.stageClips = draft.stageClips.map((s, idx) =>
          s.id === targetId ? normalizeStageClip({ ...s, ...patch }, idx) : s
        );
      });
    },
    [selectedStage, updateTimeline]
  );

  const patchMusic = useCallback(
    (patch: Partial<typeof norm.music>) => {
      updateTimeline((draft) => {
        draft.music = normalizeMusicTrack({ ...draft.music, ...patch });
      });
    },
    [updateTimeline]
  );

  const loadCustomMusicFile = useCallback(
    async (file: File) => {
      try {
        const actx = ensureTtsAudioCtx() ?? ensureMusicPlayer().unlock();
        if (!actx) throw new Error('AUDIO_CONTEXT_UNAVAILABLE');
        const arr = await file.arrayBuffer();
        const decoded = await actx.decodeAudioData(arr);
        const player = ensureMusicPlayer();
        player.setCustomBuffer(decoded);
        setCustomMusicName(file.name);
        setMusicPeaks(extractAudioPeaks(decoded, 96));
        setSelFxId(null);
        setSelMusic(true);
        updateTimeline((draft) => {
          draft.music = normalizeMusicTrack({ ...draft.music, trackId: '__custom__', muted: false });
        });
      } catch (err) {
        setStatus({
          kind: 'err',
          text: t('tl.importBad', { error: err instanceof Error ? err.message : String(err) }),
        });
      }
    },
    [ensureMusicPlayer, ensureTtsAudioCtx, t, updateTimeline]
  );

  const pickBeatMascot = useCallback(
    (nextId: string) => {
      const prevCli = MASCOTS.find((m) => m.id === selectedBeat.mascot)?.family === 'cli';
      const nextCli = MASCOTS.find((m) => m.id === nextId)?.family === 'cli';
      const nextStyle =
        nextCli && !prevCli
          ? 'cli-block'
          : !nextCli && prevCli && selectedBeat.style === 'cli-block'
            ? defaultStyleForMascot(nextId)
            : selectedBeat.style;
      const nextSticker = nextCli && !prevCli ? false : !nextCli && prevCli ? true : selectedBeat.stickerOutline;
      patchBeat({ mascot: nextId, style: nextStyle, stickerOutline: nextSticker });
    },
    [patchBeat, selectedBeat.mascot, selectedBeat.stickerOutline, selectedBeat.style]
  );

  const appendBeatFrom = useCallback(
    (source: Partial<ScenarioBeat>, targetTrackIdx = safeTrackIdx) => {
      const targetTrack = norm.tracks[targetTrackIdx] ?? norm.tracks[0]!;
      const trackEnd = targetTrack.clips.reduce(
        (mx, c) => Math.max(mx, (c.start ?? 0) + c.duration),
        0
      );
      const created = normalizeBeat(
        {
          ...source,
          id: `beat-${Date.now().toString(36)}`,
          start: trackEnd,
          duration: source.duration ?? 2.2,
          caption: source.caption ?? '',
        },
        targetTrack.clips.length,
        trackEnd
      );
      const nextIdx = targetTrack.clips.length;
      updateTimeline((draft) => {
        const tr = draft.tracks[targetTrackIdx];
        if (tr) tr.clips = [...tr.clips, created];
      });
      setSelTrackIdx(targetTrackIdx);
      setSelectedIdx(nextIdx);
      setSelFxId(null);
      setSelMusic(false);
      stopVoiceSources();
      const previewT = trackEnd + Math.min(0.55, created.duration * 0.35);
      timeRef.current = previewT;
      prevPlayTimeRef.current = previewT;
      setTime(previewT);
    },
    [norm.tracks, safeTrackIdx, setSelectedIdx, setTime, stopVoiceSources, updateTimeline]
  );

  const addActorTrack = useCallback(() => {
    const newIndex = norm.tracks.length;
    const castCandidate = MASCOTS.find((m) => m.id !== selectedBeat.mascot) ?? MASCOTS[0]!;
    const styleId = defaultStyleForMascot(castCandidate.id);
    const clipStart = Math.max(0, Math.round(timeRef.current * 10) / 10);
    const firstClip = normalizeBeat(
      {
        id: `clip-${Date.now().toString(36)}`,
        start: clipStart,
        duration: 2.6,
        mascot: castCandidate.id,
        style: styleId,
        expression: 'excited',
        prop: 'none',
        entrance: 'slideRight',
        stickerOutline: styleId !== 'cli-block',
        offsetX: newIndex % 2 === 1 ? 0.24 : -0.24,
        offsetY: 0.04,
        scale: 0.88,
        caption: '',
      },
      0,
      clipStart
    );
    updateTimeline((draft) => {
      draft.tracks.push({
        id: `v${draft.tracks.length + 1}`,
        name: `V${draft.tracks.length + 1} · ${castCandidate.name.split(' ')[0]}`,
        clips: [firstClip],
      });
    });
    setSelTrackIdx(newIndex);
    setSelectedIdx(0);
    setSelFxId(null);
  }, [norm.tracks.length, selectedBeat.mascot, setSelectedIdx, updateTimeline]);

  const removeTrack = useCallback(
    (trIdx: number) => {
      if (norm.tracks.length <= 1) return;
      updateTimeline((draft) => {
        draft.tracks = draft.tracks.filter((_, idx) => idx !== trIdx);
      });
      setSelTrackIdx(Math.max(0, trIdx - 1));
      setSelectedIdx(0);
      setSelFxId(null);
    },
    [norm.tracks.length, setSelectedIdx, updateTimeline]
  );

  const createFxClip = useCallback(
    (fxId: string, startSec: number) => {
      const meta = FX_EFFECTS.find((f) => f.id === fxId) ?? FX_EFFECTS[0]!;
      const created = normalizeFxClip(
        {
          id: `fx-${Date.now().toString(36)}`,
          fx: meta.id,
          start: Math.max(0, Math.round(startSec * 10) / 10),
          duration: meta.defaultDuration,
        },
        norm.fxClips.length
      );
      updateTimeline((draft) => {
        draft.fxClips = [...draft.fxClips, created];
      });
      setSelFxId(created.id);
      setSelStageId(null);
      setSelMusic(false);
      setPlaying(false);
      if (!fxMutedRef.current) {
        ensureFxPlayer().preview(created.fx, created.duration, created.volume ?? 0.85);
      }
      const previewT = created.start + Math.min(0.6, created.duration * 0.45);
      timeRef.current = previewT;
      prevPlayTimeRef.current = previewT;
      setTime(previewT);
    },
    [ensureFxPlayer, norm.fxClips.length, setTime, updateTimeline]
  );

  const addFxAtPlayhead = useCallback(() => {
    createFxClip(newFxId, timeRef.current);
  }, [createFxClip, newFxId]);

  const createStagePropClip = useCallback(
    (propId: string, startSec: number) => {
      const meta = STAGE_PROPS.find((p) => p.id === propId) ?? STAGE_PROPS[0]!;
      const start = Math.max(0, Math.round(startSec * 10) / 10);
      const created = normalizeStageClip(
        {
          id: `stage-${Date.now().toString(36)}`,
          prop: meta.id,
          start,
          duration: meta.defaultDuration,
          x: meta.defaultX,
          y: meta.defaultY,
        },
        norm.stageClips.length
      );
      updateTimeline((draft) => {
        draft.stageClips = [...draft.stageClips, created];
      });
      setSelFxId(null);
      setSelMusic(false);
      setSelStageId(created.id);
      setPlaying(false);
      const previewT = created.start + Math.min(0.6, created.duration * 0.45);
      timeRef.current = previewT;
      prevPlayTimeRef.current = previewT;
      setTime(previewT);
    },
    [norm.stageClips.length, setTime, updateTimeline]
  );

  const addStagePropAtPlayhead = useCallback(() => {
    createStagePropClip(newStagePropId, timeRef.current);
  }, [createStagePropClip, newStagePropId]);

  const applyMotionPresetToClip = useCallback(
    (preset: MotionPreset, trackIdx = safeTrackIdx, clipId = selectedBeat.id) => {
      updateTimeline((draft) => {
        const tr = draft.tracks[trackIdx];
        if (!tr) return;
        tr.clips = tr.clips.map((c, idx) => {
          if (c.id !== clipId) return c;
          const patch: Partial<ScenarioBeat> = {};
          if (preset.moveStyle) {
            patch.moveStyle = preset.moveStyle;
            const noPath =
              Math.abs((c.toX ?? c.offsetX) - c.offsetX) < 0.01 &&
              Math.abs((c.toY ?? c.offsetY) - c.offsetY) < 0.01;
            if (noPath && preset.moveStyle !== 'smooth') {
              // Seed a visible travel path when applying animated locomotion to a stationary clip
              patch.toX = c.offsetX >= 0 ? Math.max(-0.55, c.offsetX - 0.36) : Math.min(0.55, c.offsetX + 0.36);
            }
          }
          if (preset.entrance) {
            patch.entrance = preset.entrance;
          }
          return normalizeBeat({ ...c, ...patch }, idx, c.start);
        });
      });
      const tr = norm.tracks[trackIdx];
      const ci = tr ? Math.max(0, tr.clips.findIndex((c) => c.id === clipId)) : 0;
      const target = tr?.clips[ci];
      setSelTrackIdx(trackIdx);
      setSelectedIdx(ci);
      setSelFxId(null);
      setSelStageId(null);
      setSelMusic(false);
      if (target) {
        stopVoiceSources();
        const startT = target.start ?? 0;
        timeRef.current = startT;
        prevPlayTimeRef.current = startT;
        setTime(startT);
        setPlaying(true);
      }
    },
    [norm.tracks, safeTrackIdx, selectedBeat.id, setSelectedIdx, setTime, stopVoiceSources, updateTimeline]
  );

  const insertMascotBeatAtTime = useCallback(
    (mascotId: string, targetTrackIdx: number, startSec: number) => {
      const styleId = defaultStyleForMascot(mascotId);
      const start = Math.max(0, Math.round(startSec * 10) / 10);
      const tr = norm.tracks[targetTrackIdx] ?? norm.tracks[0]!;
      const created = normalizeBeat(
        {
          id: `beat-${Date.now().toString(36)}`,
          start,
          duration: 2.4,
          mascot: mascotId,
          style: styleId,
          expression: 'happy',
          prop: 'none',
          entrance: 'pop',
          stickerOutline: styleId !== 'cli-block',
          offsetX: targetTrackIdx % 2 === 1 ? 0.22 : 0,
          offsetY: 0.04,
          scale: 0.92,
          caption: '',
        },
        tr.clips.length,
        start
      );
      const nextIdx = tr.clips.length;
      updateTimeline((draft) => {
        const targetTrack = draft.tracks[targetTrackIdx];
        if (targetTrack) targetTrack.clips = [...targetTrack.clips, created];
      });
      setSelTrackIdx(targetTrackIdx);
      setSelectedIdx(nextIdx);
      setSelFxId(null);
      setSelStageId(null);
      setSelMusic(false);
      const previewT = start + 0.4;
      timeRef.current = previewT;
      prevPlayTimeRef.current = previewT;
      setTime(previewT);
    },
    [norm.tracks, setSelectedIdx, setTime, updateTimeline]
  );

  const patchBeatById = useCallback(
    (trackIdx: number, clipId: string, patch: Partial<ScenarioBeat>) => {
      updateTimeline((draft) => {
        const tr = draft.tracks[trackIdx];
        if (!tr) return;
        tr.clips = tr.clips.map((c, idx) =>
          c.id === clipId ? normalizeBeat({ ...c, ...patch }, idx, patch.start ?? c.start) : c
        );
      });
    },
    [updateTimeline]
  );

  const splitAtPlayhead = useCallback(() => {
    const res = splitTimelineBeatAt(norm, timeRef.current, safeTrackIdx);
    if (!res) {
      setStatus({ kind: 'err', text: t('tl.splitHint') });
      return;
    }
    setScenario(res.timeline);
    setSelectedIdx(res.splitBeatIndex);
    setSelFxId(null);
    setSelMusic(false);
    setStatus({ kind: 'ok', text: t('tl.splitDone') });
  }, [norm, safeTrackIdx, setScenario, setSelectedIdx, t]);

  const moveBeat = useCallback(
    (delta: -1 | 1) => {
      const target = safeClipIdx + delta;
      if (target < 0 || target >= activeTrack.clips.length) return;
      updateTimeline((draft) => {
        const tr = draft.tracks[safeTrackIdx];
        if (!tr) return;
        const a = tr.clips[safeClipIdx]!;
        const b = tr.clips[target]!;
        const aStart = a.start ?? 0;
        const bStart = b.start ?? 0;
        if (delta < 0) {
          tr.clips[target] = normalizeBeat({ ...a, start: bStart }, target, bStart);
          tr.clips[safeClipIdx] = normalizeBeat({ ...b, start: bStart + a.duration }, safeClipIdx, bStart + a.duration);
        } else {
          tr.clips[safeClipIdx] = normalizeBeat({ ...b, start: aStart }, safeClipIdx, aStart);
          tr.clips[target] = normalizeBeat({ ...a, start: aStart + b.duration }, target, aStart + b.duration);
        }
      });
      setSelectedIdx(target);
    },
    [activeTrack.clips.length, safeClipIdx, safeTrackIdx, setSelectedIdx, updateTimeline]
  );

  const duplicateBeat = useCallback(() => {
    const startAfter = (selectedBeat.start ?? 0) + selectedBeat.duration;
    const copy = normalizeBeat(
      { ...selectedBeat, id: `beat-${Date.now().toString(36)}`, start: startAfter },
      safeClipIdx + 1,
      startAfter
    );
    updateTimeline((draft) => {
      const tr = draft.tracks[safeTrackIdx];
      if (!tr) return;
      tr.clips.splice(safeClipIdx + 1, 0, copy);
    });
    setSelectedIdx(safeClipIdx + 1);
    setSelFxId(null);
    setSelMusic(false);
  }, [safeClipIdx, safeTrackIdx, selectedBeat, setSelectedIdx, updateTimeline]);

  const deleteSelection = useCallback(() => {
    if (selectedFx) {
      updateTimeline((draft) => {
        draft.fxClips = draft.fxClips.filter((f) => f.id !== selectedFx.id);
      });
      setSelFxId(null);
      return;
    }
    if (selectedStage) {
      updateTimeline((draft) => {
        draft.stageClips = draft.stageClips.filter((s) => s.id !== selectedStage.id);
      });
      setSelStageId(null);
      return;
    }
    if (activeTrack.clips.length <= 1) return;
    const targetId = selectedBeat.id;
    const nextIdx = Math.max(0, safeClipIdx - 1);
    updateTimeline((draft) => {
      const tr = draft.tracks[safeTrackIdx];
      if (tr) tr.clips = tr.clips.filter((c) => c.id !== targetId);
    });
    setSelectedIdx(nextIdx);
  }, [activeTrack.clips.length, safeClipIdx, safeTrackIdx, selectedBeat.id, selectedFx, selectedStage, setSelectedIdx, updateTimeline]);

  const togglePlayback = useCallback(() => {
    ensureTtsAudioCtx();
    ensureFxPlayer().unlock();
    ensureMusicPlayer().unlock();
    if (!playingRef.current) {
      stopVoiceSources();
      if (!normRef.current.loop && timeRef.current >= normRef.current.totalDuration - 0.02) {
        fxPlayerRef.current?.stopAll();
        musicPlayerRef.current?.stop();
        timeRef.current = 0;
        prevPlayTimeRef.current = 0;
        setTime(0);
      }
      if (inHost()) {
        const clips = normRef.current.tracks.flatMap((tr) => tr.clips).filter((c) => Boolean(c.caption.trim()));
        const missingVoices = clips.filter((c) => !clipAudioRef.current.has(c.id)).length;
        if (missingVoices > 0) {
          setStatus({ kind: 'err', text: t('tl.voicesMissingNotice', { n: missingVoices }) });
        }
      }
    }
    setPlaying((p) => !p);
  }, [clipAudioRef, ensureFxPlayer, ensureMusicPlayer, ensureTtsAudioCtx, setTime, stopVoiceSources, t]);

  const copySelection = useCallback((): boolean => {
    if (selectedFx) {
      clipboardRef.current = { kind: 'fx', fx: { ...selectedFx } };
      setStatus({ kind: 'ok', text: t('tl.copiedClip') });
      return true;
    }
    if (selectedStage) {
      clipboardRef.current = { kind: 'stage', stage: { ...selectedStage } };
      setStatus({ kind: 'ok', text: t('tl.copiedClip') });
      return true;
    }
    if (!selMusic) {
      clipboardRef.current = { kind: 'beat', beat: { ...selectedBeat }, srcId: selectedBeat.id };
      setStatus({ kind: 'ok', text: t('tl.copiedClip') });
      return true;
    }
    return false;
  }, [selMusic, selectedBeat, selectedFx, selectedStage, t]);

  const cutSelection = useCallback(() => {
    if (!copySelection()) return;
    if (!selectedFx && !selectedStage && activeTrack.clips.length <= 1) {
      setStatus({ kind: 'err', text: t('tl.cutLastBlocked') });
      return;
    }
    deleteSelection();
    setStatus({ kind: 'ok', text: t('tl.cutClip') });
  }, [activeTrack.clips.length, copySelection, deleteSelection, selectedFx, selectedStage, t]);

  const pasteSelection = useCallback(() => {
    const clip = clipboardRef.current;
    if (!clip) return;
    const seq = ++clipSeqRef.current;
    const suffix = `${Date.now().toString(36)}-${seq}`;
    const preferredStart = Math.max(0, Math.round(timeRef.current * 10) / 10);

    if (clip.kind === 'beat') {
      const targetTr = norm.tracks[safeTrackIdx] ?? norm.tracks[0]!;
      const pasteStart = nextPasteStartTime(targetTr.clips, preferredStart, selectedBeat);
      const newId = `beat-${suffix}`;
      const existingBuf = clipAudioRef.current.get(clip.srcId);
      if (existingBuf) clipAudioRef.current.set(newId, existingBuf);

      const pasted = normalizeBeat(
        {
          ...clip.beat,
          id: newId,
          start: pasteStart,
        },
        targetTr.clips.length,
        pasteStart
      );

      let pastedIndex = targetTr.clips.length;
      updateTimeline((draft) => {
        const tr = draft.tracks[safeTrackIdx];
        if (!tr) return;
        tr.clips = [...tr.clips, pasted].sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
        pastedIndex = Math.max(0, tr.clips.findIndex((c) => c.id === newId));
      });
      setSelTrackIdx(safeTrackIdx);
      setSelectedIdx(pastedIndex);
      setSelFxId(null);
      setSelStageId(null);
      setSelMusic(false);
      const focusT = pasteStart + Math.min(0.15, pasted.duration * 0.2);
      timeRef.current = focusT;
      prevPlayTimeRef.current = focusT;
      setTime(focusT);
      setStatus({ kind: 'ok', text: t('tl.pastedClip') });
      return;
    }

    if (clip.kind === 'stage') {
      const pasteStart = nextPasteStartTime(norm.stageClips, preferredStart, selectedStage ?? undefined);
      const newId = `stage-${suffix}`;
      const pasted = normalizeStageClip({ ...clip.stage, id: newId, start: pasteStart }, norm.stageClips.length);
      updateTimeline((draft) => {
        draft.stageClips = [...draft.stageClips, pasted];
      });
      setSelFxId(null);
      setSelMusic(false);
      setSelStageId(newId);
      const focusT = pasteStart + Math.min(0.15, pasted.duration * 0.2);
      timeRef.current = focusT;
      prevPlayTimeRef.current = focusT;
      setTime(focusT);
      setStatus({ kind: 'ok', text: t('tl.pastedClip') });
      return;
    }

    if (clip.kind === 'fx') {
      const pasteStart = nextPasteStartTime(norm.fxClips, preferredStart, selectedFx ?? undefined);
      const newId = `fx-${suffix}`;
      const pasted = normalizeFxClip({ ...clip.fx, id: newId, start: pasteStart }, norm.fxClips.length);
      updateTimeline((draft) => {
        draft.fxClips = [...draft.fxClips, pasted];
      });
      setSelStageId(null);
      setSelMusic(false);
      setSelFxId(newId);
      const focusT = pasteStart + Math.min(0.15, pasted.duration * 0.2);
      timeRef.current = focusT;
      prevPlayTimeRef.current = focusT;
      setTime(focusT);
      setStatus({ kind: 'ok', text: t('tl.pastedClip') });
    }
  }, [clipAudioRef, norm.fxClips, norm.stageClips, norm.tracks, safeTrackIdx, selectedBeat, selectedFx, selectedStage, setSelectedIdx, setTime, t, updateTimeline]);

  // Keyboard shortcuts: Space to Play/Pause, Ctrl/Cmd + C / X / V for clip copy/cut/paste
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextEditingTarget(e.target)) return;

      if (e.code === 'Space' || e.key === ' ') {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        if (!e.repeat) togglePlayback();
        return;
      }

      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const k = e.key.toLowerCase();
      const selectedText = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
      if ((k === 'c' || k === 'x') && selectedText) return;

      if (k === 'c') {
        if (copySelection()) e.preventDefault();
      } else if (k === 'x') {
        e.preventDefault();
        cutSelection();
      } else if (k === 'v' && clipboardRef.current) {
        e.preventDefault();
        pasteSelection();
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copySelection, cutSelection, pasteSelection, togglePlayback]);

  const synthesizeClip = useCallback(
    async (clip: ScenarioBeat, trIdx: number) => {
      const line = clip.caption.trim();
      if (!line) {
        setStatus({ kind: 'err', text: t('tl.voiceEmpty') });
        return null;
      }
      const charProfile = getCharacterVoiceProfile(voiceProfilesRef.current, clip.mascot);
      if (!inHost()) {
        if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
          try {
            window.speechSynthesis.cancel();
            const utter = new SpeechSynthesisUtterance(line.replace(/^💭\s*/u, ''));
            utter.lang = charProfile.voice.startsWith('en') ? 'en-US' : charProfile.voice.startsWith('es') ? 'es-ES' : 'fr-FR';
            if (charProfile.browserRate) utter.rate = charProfile.browserRate;
            if (charProfile.browserPitch) utter.pitch = charProfile.browserPitch;
            window.speechSynthesis.speak(utter);
          } catch (err) {
            console.warn('[mascot-studio] Web Speech preview failed:', err);
          }
        }
        setStatus({ kind: 'ok', text: t('tl.voiceHostOnly') });
        return null;
      }

      const trackVoice = normRef.current.tracks[trIdx]?.voiceId;
      const target = resolveSynthesisTarget(charProfile, trackVoice, voiceCatalog);
      const actx = ensureTtsAudioCtx();
      if (!actx) throw new Error('AUDIO_CONTEXT_UNAVAILABLE');
      const synth = await synthesizeClipDialogue(actx, {
        text: line,
        mascotId: clip.mascot,
        engine: target.engine,
        voice: target.voice,
        ...(target.clone ? { clone: target.clone } : {}),
        speed: target.speed,
        catalog: voiceCatalog,
      });
      const sig = makeVoiceSignature({
        caption: line,
        engine: synth.engine,
        voice: synth.voice,
        ...(synth.clone ? { clone: synth.clone } : {}),
        speed: target.speed,
      });
      clipAudioRef.current.set(clip.id, synth.buffer);
      setVoiceCount((v) => v + 1);
      void writeCachedVoiceBuffer(sig, synth.buffer);

      updateTimeline((draft) => {
        applyClipSpeechToDraft(draft, trIdx, clip.id, synth.duration, synth.envelope30fps);
      });
      return synth;
    },
    [ensureTtsAudioCtx, t, updateTimeline, voiceCatalog, voiceProfiles]
  );

  const speakSelectedClip = useCallback(async () => {
    setPlaying(false);
    stopVoiceSources();
    fxPlayerRef.current?.stopAll();
    setSynthBusy(true);
    try {
      const synth = await synthesizeClip(selectedBeat, safeTrackIdx);
      if (synth) {
        await playBufferNow(synth.buffer);
        setStatus({
          kind: 'ok',
          text: t(synth.fallbackFrom ? 'tl.voiceReadyCpu' : 'tl.voiceReady', { s: synth.duration.toFixed(1) }),
        });
      }
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setSynthBusy(false);
    }
  }, [playBufferNow, safeTrackIdx, selectedBeat, stopVoiceSources, synthesizeClip, t]);

  const speakAndPlayClip = useCallback(
    async (clip: ScenarioBeat, trIdx: number) => {
      const cached = clipAudioRef.current.get(clip.id);
      if (cached) {
        await playBufferNow(cached);
        return;
      }
      setPlaying(false);
      stopVoiceSources();
      fxPlayerRef.current?.stopAll();
      setSynthBusy(true);
      try {
        const synth = await synthesizeClip(clip, trIdx);
        if (synth) {
          await playBufferNow(synth.buffer);
          setStatus({
            kind: 'ok',
            text: t(synth.fallbackFrom ? 'tl.voiceReadyCpu' : 'tl.voiceReady', { s: synth.duration.toFixed(1) }),
          });
        }
      } catch (err) {
        setStatus({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
      } finally {
        setSynthBusy(false);
      }
    },
    [clipAudioRef, playBufferNow, stopVoiceSources, synthesizeClip, t]
  );

  const runSpeakAll = useCallback(
    async (throwOnError = false, onlyMissing = false): Promise<number> => {
      const targets: Array<{ clip: ScenarioBeat; ti: number }> = [];
      normRef.current.tracks.forEach((tr, ti) => {
        tr.clips.forEach((clip) => {
          if (!clip.caption.trim()) return;
          if (onlyMissing && clipAudioRef.current.has(clip.id)) return;
          targets.push({ clip, ti });
        });
      });
      if (targets.length === 0) {
        setStatus({ kind: 'err', text: t('tl.voiceEmpty') });
        return 0;
      }
      if (!inHost()) {
        setStatus({ kind: 'ok', text: t('tl.voiceHostOnly') });
        return 0;
      }
      // Pause playback & silence active channels so synthesis never overlaps live audio.
      setPlaying(false);
      stopVoiceSources();
      fxPlayerRef.current?.stopAll();
      timeRef.current = 0;
      prevPlayTimeRef.current = 0;
      setTime(0);
      setSynthBusy(true);
      let doneCount = 0;
      let usedCpuFallback = false;
      let firstError: string | null = null;
      try {
        for (const item of targets) {
          try {
            const ok = await synthesizeClip(item.clip, item.ti);
            if (ok) {
              doneCount += 1;
              if (ok.fallbackFrom) usedCpuFallback = true;
            }
          } catch (err) {
            const msg = err instanceof Error ? err.message : String(err);
            console.warn('[mascot-studio] clip TTS synthesis failed:', item.clip.id, msg);
            if (!firstError) firstError = msg;
            if (throwOnError) throw err;
          }
        }
        if (firstError) {
          setStatus({
            kind: doneCount > 0 ? 'ok' : 'err',
            text: t('tl.voicePartialError', { ok: doneCount, total: targets.length, error: firstError }),
          });
        } else {
          setStatus({
            kind: 'ok',
            text: t(usedCpuFallback ? 'tl.voiceAllReadyCpu' : 'tl.voiceAllReady', { n: doneCount }),
          });
        }
        return doneCount;
      } finally {
        setSynthBusy(false);
      }
    },
    [clipAudioRef, setTime, stopVoiceSources, synthesizeClip, t]
  );

  const speakAllClips = useCallback(() => runSpeakAll(false, false), [runSpeakAll]);
  const speakMissingClips = useCallback(() => runSpeakAll(false, true), [runSpeakAll]);

  useEffect(() => {
    if (!speakAllActionRef) return;
    speakAllActionRef.current = () => runSpeakAll(true);
    return () => {
      speakAllActionRef.current = null;
    };
  }, [runSpeakAll, speakAllActionRef]);

  const handleOutcome = useCallback(
    (out: SaveOutcome) => {
      if (out.kind === 'saved') {
        setStatus({ kind: 'ok', text: t('export.saved', { path: out.path }), path: out.path });
        return;
      }
      setStatus({
        kind: 'err',
        text: out.code.includes('dialog:open') ? t('export.denied') : t('export.failed', { error: out.code }),
      });
    },
    [t]
  );

  const exportBeatPng = async () => {
    const off = document.createElement('canvas');
    off.width = formatMeta.exportW;
    off.height = formatMeta.exportH;
    const octx = off.getContext('2d');
    if (!octx) return;
    drawScenarioFrame(octx, norm, timeRef.current, { width: formatMeta.exportW, height: formatMeta.exportH, ...actorsAt(timeRef.current) });
    const slug = `scenario-plan-${currentEval.beatIndex + 1}-${selectedBeat.mascot}`;

    if (!inHost()) {
      const blob = await new Promise<Blob>((resolve, reject) => {
        off.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG_ENCODE_FAILED'))), 'image/png');
      });
      triggerDownload(blob, `${slug}.png`);
      setStatus({ kind: 'ok', text: t('export.downloaded', { name: `${slug}.png` }) });
      return;
    }
    const b64 = await canvasToBase64Png(off);
    const out = await savePngInAppFolder(b64, (c) => (c === 1 ? `${slug}.png` : `${slug}-${c}.png`));
    handleOutcome(out);
  };

  const exportBeatSvg = async () => {
    const ev = evaluateScene(norm, timeRef.current);
    if (castIdOf(ev.beat.mascot)) {
      setStatus({ kind: 'err', text: t('export.svgCast') });
      return;
    }
    const svg = renderMascotSvg(ev.spec, ev.localT, { width: 800, height: 800 });
    const slug = `scenario-plan-${ev.beatIndex + 1}-${ev.beat.mascot}`;
    if (!inHost()) {
      triggerDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${slug}.svg`);
      setStatus({ kind: 'ok', text: t('export.downloaded', { name: `${slug}.svg` }) });
      return;
    }
    const out = await saveSvgInAppFolder(svg, (c) => (c === 1 ? `${slug}.svg` : `${slug}-${c}.svg`));
    handleOutcome(out);
  };

  const exportJson = async () => {
    const json = serializeTimelineJson(norm);
    if (!inHost()) {
      triggerDownload(new Blob([json], { type: 'application/json' }), 'mascot-scenario.json');
      setStatus({ kind: 'ok', text: t('export.downloaded', { name: 'mascot-scenario.json' }) });
      return;
    }
    const out = await saveTextInAppFolder(json, (c) =>
      c === 1 ? 'mascot-scenario.json' : `mascot-scenario-${c}.json`
    );
    handleOutcome(out);
  };

  const importJson = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      stopVoiceSources();
      const loaded = parseTimelineJson(await file.text());
      setScenario(loaded);
      setSelTrackIdx(0);
      setSelectedIdx(0);
      setSelFxId(null);
      setSelStageId(null);
      setSelMusic(false);
      timeRef.current = 0;
      prevPlayTimeRef.current = 0;
      setTime(0);
      setStatus({ kind: 'ok', text: t('tl.importDone', { n: loaded.beats.length }) });
    } catch (err) {
      setStatus({ kind: 'err', text: t('tl.importBad', { error: err instanceof Error ? err.message : String(err) }) });
    } finally {
      e.target.value = '';
    }
  };

  const exportScenarioWebm = async () => {
    if (typeof MediaRecorder === 'undefined') {
      setStatus({ kind: 'err', text: t('export.webmUnsupported') });
      return;
    }
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9') ? 'video/webm;codecs=vp9' : 'video/webm';
    const width = formatMeta.exportW;
    const height = formatMeta.exportH;
    const recCanvas = document.createElement('canvas');
    recCanvas.width = width;
    recCanvas.height = height;
    const rctx = recCanvas.getContext('2d');
    if (!rctx) return;

    const total = norm.totalDuration;

    // Everything the first frame shows is ready before any sound is scheduled: every creature
    // on its stage, and the backdrop video in an element of the export's own
    const castUsed = castIdsIn(norm.tracks).filter((id) => furCast.some((c) => c.id === id));
    if (castUsed.length > 0 && !(await rig.whenReady(castUsed))) {
      console.warn('[mascot-studio] a creature stage did not start; it will be missing from the export');
    }
    let exportVideo: HTMLVideoElement | null = null;
    if (backdropVideo) {
      const v = document.createElement('video');
      v.playsInline = true;
      v.preload = 'auto';
      v.src = backdropVideo.url;
      if (await whenVideoReady(v)) exportVideo = v;
      else {
        console.warn('[mascot-studio] backdrop video not ready; the export shows the decor instead');
        v.removeAttribute('src');
        v.load();
      }
    }

    const videoStream = recCanvas.captureStream(30);
    let exportAudioCtx: AudioContext | null = null;
    const combinedTracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];

    // Mix generated TTS dialogue clips, real CC0 FX sound effects, and M1 backing bass/music into WebM export
    const voicedClips: Array<{ clip: ScenarioBeat; buf: AudioBuffer }> = [];
    for (const tr of norm.tracks) {
      for (const c of tr.clips) {
        const buf = clipAudioRef.current.get(c.id);
        if (buf) voicedClips.push({ clip: c, buf });
      }
    }
    const hasFxAudio = !fxMuted && norm.fxClips.some((f) => !f.muted && (f.volume ?? 0.85) > 0);
    const hasMusicAudio = !norm.music.muted && norm.music.trackId !== 'none' && norm.music.volume > 0.005;
    if ((voicedClips.length > 0 || hasFxAudio || hasMusicAudio || exportVideo) && typeof AudioContext !== 'undefined') {
      try {
        exportAudioCtx = new AudioContext();
        if (hasFxAudio) await preloadFxSamples(exportAudioCtx);
        let exportMusicBuf: AudioBuffer | null = null;
        if (hasMusicAudio) {
          if (norm.music.trackId === '__custom__') {
            exportMusicBuf = musicPlayerRef.current?.getCustomBuffer() ?? null;
          } else {
            const loadedMusic = await preloadMusicTrack(exportAudioCtx, norm.music.trackId);
            exportMusicBuf = loadedMusic?.buffer ?? null;
          }
        }
        const dest = exportAudioCtx.createMediaStreamDestination();
        // The video's own sound goes through the mix: the recorder keeps a single audio track
        if (exportVideo) exportAudioCtx.createMediaElementSource(exportVideo).connect(dest);
        const t0 = exportAudioCtx.currentTime;
        for (const item of voicedClips) {
          const src = exportAudioCtx.createBufferSource();
          src.buffer = item.buf;
          src.connect(dest);
          src.start(t0 + (item.clip.start ?? 0), 0, item.clip.duration);
        }
        scheduleExportFxAudio(exportAudioCtx, dest, norm.fxClips, fxMuted);
        if (exportMusicBuf) {
          scheduleExportMusicAudio(exportAudioCtx, dest, norm, exportMusicBuf);
        }
        combinedTracks.push(...dest.stream.getAudioTracks());
      } catch (err) {
        console.warn('[mascot-studio] WebM audio mux unavailable:', err);
      }
    }

    const stream = new MediaStream(combinedTracks);
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_500_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    setRecording(true);
    recordingRef.current = true;
    try {
      const start = performance.now();
      const stopped = new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () => reject(new Error('MEDIA_RECORDER_FAILED'));
      });
      recorder.start();
      if (exportVideo) {
        backdropRef.current = exportVideo;
        syncBackdropVideo(exportVideo, 0, true);
      }

      const step = () => {
        const elapsed = (performance.now() - start) / 1000;
        if (exportVideo) syncBackdropVideo(exportVideo, elapsed, elapsed < total);
        rctx.clearRect(0, 0, width, height);
        drawScenarioFrame(rctx, norm, elapsed, { width, height, loop: false, ...actorsAt(elapsed) });
        setRecProgress(`${Math.min(elapsed, total).toFixed(1)}s / ${total.toFixed(1)}s`);
        if (elapsed < total) {
          requestAnimationFrame(step);
        } else if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      };
      requestAnimationFrame(step);
      await stopped;

      const blob = new Blob(chunks, { type: 'video/webm' });
      triggerDownload(blob, 'mascot-scenario.webm');
      setStatus({ kind: 'ok', text: t('export.downloaded', { name: 'mascot-scenario.webm' }) });
    } catch (err) {
      setStatus({ kind: 'err', text: t('export.failed', { error: err instanceof Error ? err.message : String(err) }) });
    } finally {
      if (exportAudioCtx && exportAudioCtx.state !== 'closed') {
        exportAudioCtx.close().catch((err) => {
          console.warn('[mascot-studio] export audio context close failed:', err);
        });
      }
      if (exportVideo) {
        exportVideo.pause();
        exportVideo.removeAttribute('src');
        exportVideo.load();
      }
      backdropRef.current = backdropVideo ? previewVideoRef.current : null;
      recordingRef.current = false;
      setRecording(false);
      setRecProgress(null);
    }
  };

  const copySnippet = async () => {
    setShowCode(true);
    try {
      await navigator.clipboard.writeText(snippet);
      setStatus({ kind: 'ok', text: t('export.copied') });
    } catch {
      setStatus({ kind: 'ok', text: t('export.copyManual') });
    }
  };

  const formatMeta = getVideoFormatMeta(norm.format);
  const trackWidthPx = Math.max(600, Math.ceil(norm.totalDuration * pxPerSec + 48));
  const tickCount = Math.ceil(norm.totalDuration + 1);
  const playheadX = currentEval.time * pxPerSec;

  const zoomStep = useCallback((factor: number) => {
    setPxPerSec((z) => Math.max(25, Math.min(240, Math.round(z * factor))));
  }, []);

  const fitTimelineZoom = useCallback(() => {
    const avail = scrollRef.current?.clientWidth || 720;
    const target = Math.floor((avail - 32) / Math.max(2, norm.totalDuration));
    setPxPerSec(Math.max(25, Math.min(240, target)));
  }, [norm.totalDuration]);

  const handleTimelineWheel = useCallback((e: WheelEvent<HTMLDivElement>) => {
    if (!e.ctrlKey && !e.metaKey) return;
    e.preventDefault();
    const factor = e.deltaY < 0 ? 1.15 : 1 / 1.15;
    setPxPerSec((z) => Math.max(25, Math.min(240, Math.round(z * factor))));
  }, []);

  const stageLayout = useMemo(
    () => computeStageLayout(norm, currentEval, formatMeta.previewW, formatMeta.previewH, nameOf),
    [currentEval, formatMeta.previewH, formatMeta.previewW, norm]
  );

  const selectedCanvasBox = useMemo(() => {
    if (playing) return null;
    if (selectedStage) {
      const hit = stageLayout.stageItems.find((s) => s.clip.id === selectedStage.id);
      if (!hit) return null;
      return {
        leftPct: (hit.cx / formatMeta.previewW) * 100,
        topPct: (hit.cy / formatMeta.previewH) * 100,
        widthPct: ((hit.radius * 2) / formatMeta.previewW) * 100,
        heightPct: ((hit.radius * 2) / formatMeta.previewH) * 100,
        label: hit.label,
      };
    }
    if (!selectedFx && !selMusic) {
      const hit = stageLayout.actors.find((a) => a.trackIndex === safeTrackIdx && a.clip.id === selectedBeat.id);
      if (!hit) return null;
      return {
        leftPct: (hit.cx / formatMeta.previewW) * 100,
        topPct: ((hit.cy - hit.baseSize * 0.14) / formatMeta.previewH) * 100,
        widthPct: ((hit.baseSize * 0.84) / formatMeta.previewW) * 100,
        heightPct: ((hit.baseSize * 0.94) / formatMeta.previewH) * 100,
        label: hit.label,
      };
    }
    return null;
  }, [
    formatMeta.previewH,
    formatMeta.previewW,
    playing,
    safeTrackIdx,
    selMusic,
    selectedBeat.id,
    selectedFx,
    selectedStage,
    stageLayout,
  ]);

  const handleCanvasPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const scaleX = rect.width > 0 ? canvas.width / rect.width : 1;
      const scaleY = rect.height > 0 ? canvas.height / rect.height : 1;
      const px = (e.clientX - rect.left) * scaleX;
      const py = (e.clientY - rect.top) * scaleY;

      const curNorm = normRef.current;
      const curEval = evaluateScene(curNorm, timeRef.current, { loop: false });
      const layout = computeStageLayout(curNorm, curEval, canvas.width, canvas.height, nameOfRef.current);

      // Hit-test front stage objects -> actors (front-most cy first) -> behind-actor stage objects
      const frontStage = [...layout.stageItems].filter((s) => !s.clip.behindActors).reverse();
      const backStage = [...layout.stageItems].filter((s) => Boolean(s.clip.behindActors)).reverse();
      const hitFront = frontStage.find((s) => Math.hypot(px - s.cx, py - s.cy) <= s.radius);
      const hitActor = !hitFront
        ? [...layout.actors]
            .sort((a, b) => b.cy - a.cy)
            .find(
              (a) =>
                Math.abs(px - a.cx) <= a.baseSize * 0.42 &&
                Math.abs(py - (a.cy - a.baseSize * 0.14)) <= a.baseSize * 0.48
            )
        : undefined;
      const hitStage = hitFront ?? (!hitActor ? backStage.find((s) => Math.hypot(px - s.cx, py - s.cy) <= s.radius) : undefined);

      if (hitStage) {
        setPlaying(false);
        setSelFxId(null);
        setSelMusic(false);
        setSelStageId(hitStage.clip.id);
        dragOpRef.current = {
          kind: 'canvasStage',
          stageId: hitStage.clip.id,
          startX: e.clientX,
          startY: e.clientY,
          origX: hitStage.clip.x,
          origY: hitStage.clip.y,
          origToX: hitStage.clip.toX ?? hitStage.clip.x,
          origToY: hitStage.clip.toY ?? hitStage.clip.y,
          scaleFactorX: scaleX / canvas.width,
          scaleFactorY: scaleY / canvas.height,
          moved: false,
        };
        return;
      }

      if (hitActor) {
        setPlaying(false);
        setSelTrackIdx(hitActor.trackIndex);
        setSelectedIdx(hitActor.clipIndex);
        setSelFxId(null);
        setSelStageId(null);
        setSelMusic(false);
        dragOpRef.current = {
          kind: 'canvasActor',
          ti: hitActor.trackIndex,
          clipId: hitActor.clip.id,
          startX: e.clientX,
          startY: e.clientY,
          origX: hitActor.clip.offsetX,
          origY: hitActor.clip.offsetY,
          ...(hitActor.clip.toX !== undefined ? { origToX: hitActor.clip.toX } : {}),
          ...(hitActor.clip.toY !== undefined ? { origToY: hitActor.clip.toY } : {}),
          scaleFactorX: scaleX / canvas.width,
          scaleFactorY: scaleY / (layout.portrait ? canvas.height * 0.65 : canvas.height),
          moved: false,
        };
      }
    },
    [setSelectedIdx]
  );

  const extractDragPayload = useCallback((e: DragEvent): DragAssetPayload | null => {
    const raw = e.dataTransfer?.getData(MIME_MASCOT_ASSET) || e.dataTransfer?.getData('text/plain');
    if (raw) {
      try {
        const parsed = JSON.parse(raw) as DragAssetPayload;
        if (parsed && typeof parsed.kind === 'string') return parsed;
      } catch (err) {
        console.warn('[mascot-studio] ignored non-JSON drag payload:', err);
      }
    }
    return dragPayloadRef.current;
  }, []);

  const computeDropTimeSec = useCallback((clientX: number): number => {
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0) return Math.max(0, Math.round(timeRef.current * 10) / 10);
    return Math.max(0, Math.round(((clientX - rect.left) / pxRef.current) * 10) / 10);
  }, []);

  const handleLaneDrop = useCallback(
    (laneType: 'v' | 'fx' | 'obj' | 'm1', trackIdx: number, e: DragEvent) => {
      e.preventDefault();
      setDropHover(null);
      const payload = extractDragPayload(e);
      dragPayloadRef.current = null;
      if (!payload) return;
      const dropT = computeDropTimeSec(e.clientX);

      if (laneType === 'obj' && payload.kind === 'stageProp') {
        createStagePropClip(payload.prop, dropT);
        return;
      }
      if (laneType === 'fx' && payload.kind === 'fx') {
        createFxClip(payload.fx, dropT);
        return;
      }
      if (laneType === 'm1' && payload.kind === 'music') {
        patchMusic({ trackId: payload.trackId, muted: false });
        if (payload.trackId !== 'none') ensureMusicPlayer().unlock();
        return;
      }
      if (laneType === 'v') {
        if (payload.kind === 'mascot') {
          insertMascotBeatAtTime(payload.mascot, trackIdx, dropT);
        } else if (payload.kind === 'handProp' || payload.kind === 'motion') {
          const tr = norm.tracks[trackIdx];
          if (!tr || tr.clips.length === 0) return;
          const targetClip =
            tr.clips.find((c) => dropT >= (c.start ?? 0) && dropT <= (c.end ?? (c.start ?? 0) + c.duration)) ??
            tr.clips[Math.min(safeClipIdx, tr.clips.length - 1)]!;
          if (payload.kind === 'handProp') {
            patchBeatById(trackIdx, targetClip.id, { prop: payload.prop });
          } else {
            applyMotionPresetToClip(
              {
                id: payload.presetId,
                kind: payload.moveStyle ? 'move' : 'entrance',
                labelKey: 'tl.mvSmooth',
                ...(payload.moveStyle ? { moveStyle: payload.moveStyle } : {}),
                ...(payload.entrance ? { entrance: payload.entrance } : {}),
              },
              trackIdx,
              targetClip.id
            );
          }
        }
      }
    },
    [
      applyMotionPresetToClip,
      computeDropTimeSec,
      createFxClip,
      createStagePropClip,
      ensureMusicPlayer,
      extractDragPayload,
      insertMascotBeatAtTime,
      norm.tracks,
      patchBeatById,
      patchMusic,
      safeClipIdx,
    ]
  );

  const laneDragProps = (laneType: 'v' | 'fx' | 'obj' | 'm1', trackIdx: number, laneKey: string) => ({
    onDragOver: (e: DragEvent<HTMLDivElement>) => {
      const k = dragPayloadRef.current?.kind;
      const accepts =
        (laneType === 'obj' && k === 'stageProp') ||
        (laneType === 'fx' && k === 'fx') ||
        (laneType === 'm1' && k === 'music') ||
        (laneType === 'v' && (k === 'mascot' || k === 'handProp' || k === 'motion')) ||
        !k;
      if (!accepts) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = 'copy';
      if (dropHover !== laneKey) setDropHover(laneKey);
    },
    onDragLeave: (e: DragEvent<HTMLDivElement>) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null) && dropHover === laneKey) {
        setDropHover(null);
      }
    },
    onDrop: (e: DragEvent<HTMLDivElement>) => handleLaneDrop(laneType, trackIdx, e),
  });
  const activeMascotName = nameOf(currentEval.beat.mascot);
  const selectedCharName = nameOf(selectedBeat.mascot);
  const selectedCharProfile = getCharacterVoiceProfile(voiceProfiles, selectedBeat.mascot);
  const allPiperVoices = voiceCatalog?.piperVoices ?? [];
  const allClones = voiceCatalog?.clones ?? [];
  const availableEngines = voiceCatalog?.engines?.length
    ? voiceCatalog.engines
    : [
        { id: 'qwen3', name: 'Qwen3-TTS' },
        { id: 'chatterbox', name: 'Chatterbox' },
        { id: 'piper', name: 'Piper' },
      ];
  const captionedCount = norm.tracks.reduce(
    (sum, tr) => sum + tr.clips.filter((c) => Boolean(c.caption.trim())).length,
    0
  );
  const voicedReadyCount = norm.tracks.reduce(
    (sum, tr) => sum + tr.clips.filter((c) => Boolean(c.caption.trim()) && clipAudioRef.current.has(c.id)).length,
    0
  );
  const dialogueLaneClips = useMemo(() => {
    const spoken: Array<{ ti: number; ci: number; clip: ScenarioBeat }> = [];
    norm.tracks.forEach((tr, ti) => {
      tr.clips.forEach((c, ci) => {
        if (c.caption.trim()) spoken.push({ ti, ci, clip: c });
      });
    });
    if (spoken.length > 0) return spoken.sort((a, b) => (a.clip.start ?? 0) - (b.clip.start ?? 0));
    return activeTrack.clips.map((c, ci) => ({ ti: safeTrackIdx, ci, clip: c }));
  }, [activeTrack.clips, norm.tracks, safeTrackIdx]);

  const voiceLaneClips = useMemo(() => {
    const items: Array<{ ti: number; ci: number; clip: ScenarioBeat; dur: number }> = [];
    norm.tracks.forEach((tr, ti) => {
      tr.clips.forEach((c, ci) => {
        const liveBuf = clipAudioRef.current.get(c.id);
        if (liveBuf || (c.voiceEnvelope && c.voiceEnvelope.length > 0) || Boolean(c.caption?.trim())) {
          items.push({
            ti,
            ci,
            clip: c,
            dur: liveBuf?.duration ?? c.voiceDuration ?? c.duration,
          });
        }
      });
    });
    return items.sort((a, b) => (a.clip.start ?? 0) - (b.clip.start ?? 0));
  }, [clipAudioRef, norm.tracks, voiceCount]);

  void voiceCount;

  const handleForgeVoice = async () => {
    const arch = VOICE_PROMPT_ARCHETYPES.find((a) => a.id === forgeArchId) ?? VOICE_PROMPT_ARCHETYPES[0]!;
    if (!inHost()) {
      setStatus({ kind: 'ok', text: t('tl.forgeHostOnly') });
      return;
    }
    setForgeBusy(true);
    try {
      didForgeRef.current = true;
      const actx = ensureTtsAudioCtx();
      if (!actx) throw new Error('AUDIO_CONTEXT_UNAVAILABLE');
      const take = await forgeVoiceFromPrompt(actx, {
        traits: arch.traits,
        free: forgePrompt.trim(),
        lang: forgeLang,
      });
      setForgedTake(take);
      setForgeSaveLabel((prev) => prev.trim() || `${(selectedCharName).replace(/\s+/g, '-')}`);
      await playBufferNow(take.buffer);
      setStatus({ kind: 'ok', text: t('tl.forgeReady', { s: take.duration.toFixed(1) }) });
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setForgeBusy(false);
    }
  };

  const handleSaveForgedVoice = async () => {
    if (!forgedTake) return;
    const rawName = forgeSaveLabel.trim() || selectedCharName;
    setForgeBusy(true);
    try {
      const saved = await keepForgedVoice(forgedTake.id, rawName);
      onSaveVoiceProfile(selectedBeat.mascot, {
        ...selectedCharProfile,
        engine: 'qwen3',
        voice: forgeLang,
        clone: saved.name,
      });
      setForgedTake(null);
      const fresh = await fetchHostVoiceCatalog();
      if (fresh) setVoiceCatalog(fresh);
      setStatus({
        kind: 'ok',
        text: t('tl.forgeSaved', { voice: saved.name, name: selectedCharName }),
      });
    } catch (err) {
      setStatus({ kind: 'err', text: err instanceof Error ? err.message : String(err) });
    } finally {
      setForgeBusy(false);
    }
  };

  return (
    <main
      className="ms-nle-shell"
      onPointerDownCapture={() => {
        ensureTtsAudioCtx();
        ensureFxPlayer().unlock();
        ensureMusicPlayer().unlock();
      }}
    >
      {/* One hidden stage per creature the montage uses (WebGL contexts are few), in capture mode */}
      {(stageChars.length > 0 || backdropVideo) && (
        <div className="offstage" aria-hidden="true">
          {stageChars.map((c) => (
            <FurStage key={c.id} capture className="capture-stage" title={c.name} onPuppet={(p) => (p ? rig.attach(c, p) : rig.detach(c.id))} />
          ))}
          {backdropVideo && <video ref={previewVideoRef} className="capture-stage" src={backdropVideo.url} playsInline preload="auto" />}
        </div>
      )}
      <div className="ms-nle-top">
        <aside className="ms-panel glass ms-nle-sidebar">
          {montages && (
            <section>
              <div className="ms-sec-head">
                <h2>{t('tl.montages')}</h2>
                <button type="button" className="icon-btn" title={t('tl.newMontage')} aria-label={t('tl.newMontage')} onClick={() => {
                  stopEverything();
                  onNewMontage?.();
                }}>
                  <IconPlus />
                </button>
              </div>
              <div className="ms-preset-list">
                {montages.map((m) => (
                  <div key={m.id} className={`ms-montage-row${m.id === currentMontageId ? ' chosen' : ''}`}>
                    <button
                      type="button"
                      className={`ms-preset-btn${m.id === currentMontageId ? ' chosen' : ''}`}
                      aria-current={m.id === currentMontageId ? 'true' : undefined}
                      onClick={() => {
                        if (m.id === currentMontageId) return;
                        stopEverything();
                        onSwitchMontage?.(m.id);
                      }}
                    >
                      <span>{m.title}</span>
                      <small>
                        {m.tracks}v · {m.duration.toFixed(1)}s
                      </small>
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      title={t('tl.deleteMontage', { name: m.title })}
                      aria-label={t('tl.deleteMontage', { name: m.title })}
                      disabled={synthBusy || recording}
                      onClick={() => setDeleting(m)}
                    >
                      <IconTrash />
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}
          {deleting && onDeleteMontage && (
            <ConfirmDialog
              title={t('tl.deleteMontageQ', { name: deleting.title })}
              confirmLabel={t('char.delete')}
              cancelLabel={t('montage.cancel')}
              onCancel={() => setDeleting(null)}
              onConfirm={async () => {
                const target = deleting;
                stopEverything();
                const voices = await onDeleteMontage(target.id);
                setDeleting(null);
                setStatus({ kind: 'ok', text: t('tl.montageDeleted', { name: target.title, voices }) });
              }}
            />
          )}

          <section>
            <div className="ms-sec-head">
              <h2>{t('tl.beats')}</h2>
              <span className="ms-mono">{norm.tracks.reduce((sum, tr) => sum + tr.clips.length, 0)}</span>
            </div>
            <div className="ms-nle-json-row">
              <button type="button" onClick={() => void exportJson()}>
                <IconDownload />
                {t('tl.exportJson')}
              </button>
              <label className="ms-nle-file-btn">
                <IconUpload />
                <span>{t('tl.importJson')}</span>
                <input type="file" accept=".json,application/json" hidden onChange={(e) => void importJson(e)} />
              </label>
            </div>
            <div className="ms-preset-list" style={{ marginTop: 6 }}>
              {norm.tracks.map((tr, ti) =>
                tr.clips.map((b, ci) => (
                  <button
                    key={b.id}
                    type="button"
                    className={`ms-preset-btn${!selFxId && !selMusic && ti === safeTrackIdx && ci === safeClipIdx ? ' chosen' : ''}`}
                    onClick={() => {
                      setPlaying(false);
                      seekBeat(ti, ci, true);
                    }}
                  >
                    <span>
                      V{ti + 1} · {nameOf(b.mascot)}
                    </span>
                    <small>{b.duration.toFixed(1)}s</small>
                  </button>
                ))
              )}
            </div>
          </section>
        </aside>

        <section className="ms-stage-col">
          <div className="ms-toolbar">
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
              <div className="segmented" role="group" aria-label="Background">
                {(['checker', 'dark', 'white', 'chroma'] as const).map((b) => (
                  <button key={b} type="button" className={bg === b ? 'on' : ''} onClick={() => setBg(b)}>
                    {t(`bg.${b}` as Key)}
                  </button>
                ))}
              </div>
              <div className="segmented" role="group" aria-label={t('tl.format')}>
                {VIDEO_FORMATS.map((fmt) => (
                  <button
                    key={fmt.id}
                    type="button"
                    className={norm.format === fmt.id ? 'on' : ''}
                    title={fmt.label}
                    aria-pressed={norm.format === fmt.id}
                    onClick={() =>
                      updateTimeline((draft) => {
                        draft.format = fmt.id;
                      })
                    }
                  >
                    {fmt.id}
                  </button>
                ))}
              </div>
              <label style={{ display: 'flex', gap: 4, alignItems: 'center', fontSize: 11.5 }}>
                <span className="ms-muted">{t('tl.backdrop')}</span>
                <select
                  className="ms-tl-select"
                  aria-label={t('tl.backdrop')}
                  value={backdropVideo ? VIDEO_BACKDROP : norm.background}
                  onChange={(e) => {
                    const nextBg = e.target.value;
                    if (nextBg === IMPORT_VIDEO) {
                      videoInputRef.current?.click();
                      return;
                    }
                    if (nextBg === VIDEO_BACKDROP) return;
                    // A decor chosen replaces the video
                    if (backdropVideo) void onBackdropVideo?.(null);
                    updateTimeline((draft) => {
                      draft.background = nextBg;
                    });
                  }}
                >
                  {backdropVideo && <option value={VIDEO_BACKDROP}>{`${t('montage.track.video')} · ${backdropVideo.name}`}</option>}
                  {BACKGROUNDS.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.label}
                    </option>
                  ))}
                  {onBackdropVideo && <option value={IMPORT_VIDEO}>{`${t('montage.importVideo')}…`}</option>}
                </select>
              </label>
              {onBackdropVideo && (
                <input
                  ref={videoInputRef}
                  type="file"
                  accept="video/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (!file) return;
                    onBackdropVideo(file).catch((err) => {
                      console.warn('[mascot-studio] video not readable:', file.name, err);
                      setStatus({ kind: 'err', text: t('montage.videoBad', { name: file.name }) });
                    });
                  }}
                />
              )}
            </div>

            <div style={{ display: 'flex', gap: 5, alignItems: 'center' }}>
              <button
                type="button"
                className="icon-btn"
                title={t('tl.rewind')}
                aria-label={t('tl.rewind')}
                onClick={() => {
                  ensureTtsAudioCtx();
                  ensureFxPlayer().unlock();
                  ensureMusicPlayer().unlock();
                  fxPlayerRef.current?.stopAll();
                  musicPlayerRef.current?.stop();
                  stopVoiceSources();
                  timeRef.current = 0;
                  prevPlayTimeRef.current = 0;
                  setTime(0);
                  setPlaying(true);
                }}
              >
                <IconRewind />
              </button>
              <button
                type="button"
                className="primary"
                aria-label={playing ? t('playback.pause') : t('playback.play')}
                onClick={togglePlayback}
              >
                {playing ? <IconPause /> : <IconPlay />}
                <span>{playing ? t('playback.pause') : t('playback.play')}</span>
              </button>
              <button
                type="button"
                className={`icon-btn${scenario.loop ? ' chosen' : ''}`}
                title={t('tl.loop')}
                aria-label={t('tl.loop')}
                aria-pressed={scenario.loop}
                onClick={() => setScenario((prev) => ({ ...prev, loop: !prev.loop }))}
              >
                <IconLoop />
              </button>
            </div>
          </div>

          <div className={`ms-stage-frame ms-nle-stage fmt-${formatMeta.id.replace(':', '-')} bg-${bg}`}>
            <canvas
              ref={canvasRef}
              className="ms-canvas interactive"
              width={formatMeta.previewW}
              height={formatMeta.previewH}
              title={t('tl.stageSelectHint')}
              onPointerDown={handleCanvasPointerDown}
            />
            {selectedCanvasBox && (
              <div
                className="ms-stage-sel-box"
                aria-hidden="true"
                style={{
                  left: `${selectedCanvasBox.leftPct}%`,
                  top: `${selectedCanvasBox.topPct}%`,
                  width: `${selectedCanvasBox.widthPct}%`,
                  height: `${selectedCanvasBox.heightPct}%`,
                }}
              >
                <span className="ms-stage-sel-tag">{selectedCanvasBox.label}</span>
              </div>
            )}
            <div className="ms-stage-badge">
              {t('tl.badge', {
                i: currentEval.beatIndex + 1,
                n: activeTrack.clips.length,
                name: activeMascotName,
                time: currentEval.localT.toFixed(1),
                dur: currentEval.beat.duration.toFixed(1),
              })}
              {currentEval.activeActors.length > 1 ? ` · +${currentEval.activeActors.length - 1}` : ''}
            </div>
          </div>

          <div className="ms-nle-monitor-footer">
            <span className="ms-nle-timecode">
              {fmtTimecode(currentEval.time)} / {fmtTimecode(norm.totalDuration)}
            </span>
            {captionedCount > 0 && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <span className="ms-mono" style={{ opacity: voicedReadyCount > 0 ? 1 : 0.78 }}>
                  {t('tl.voicesStatus', { r: voicedReadyCount, n: captionedCount })}
                </span>
                {inHost() && voicedReadyCount < captionedCount && (
                  <button type="button" disabled={synthBusy} onClick={() => void speakMissingClips()}>
                    <IconMic />
                    <span>{synthBusy ? t('tl.generatingVoice') : t('tl.genMissingVoices')}</span>
                  </button>
                )}
              </div>
            )}
            <div className="ms-export-bar">
              <button type="button" className="primary" disabled={recording} onClick={() => void exportScenarioWebm()}>
                <IconFilm />
                <span>{recording && recProgress ? recProgress : t('tl.exportWebm')}</span>
              </button>
              <button type="button" onClick={() => void exportBeatPng()}>
                <IconDownload />
                <span>{t('tl.exportPng')}</span>
              </button>
              <button type="button" onClick={() => void exportBeatSvg()}>
                <IconDownload />
                <span>{t('tl.exportSvg')}</span>
              </button>
              <button type="button" onClick={() => void copySnippet()}>
                <IconCode />
                <span>{t('tl.copySnippet')}</span>
              </button>
            </div>
          </div>

          {status && (
            <div className={`ms-status surface ${status.kind}`} role={status.kind === 'err' ? 'alert' : 'status'}>
              <span>{status.text}</span>
              {status.kind === 'ok' && status.path && (
                <button
                  type="button"
                  onClick={() =>
                    void showInFolder(status.path!).catch((err: unknown) => {
                      setStatus({ kind: 'err', text: t('export.failed', { error: err instanceof Error ? err.message : String(err) }) });
                    })
                  }
                >
                  <IconFolder />
                  <span>{t('export.reveal')}</span>
                </button>
              )}
            </div>
          )}

          {showCode && <pre className="ms-code surface">{snippet}</pre>}
        </section>

        <aside className="ms-panel glass ms-nle-inspector">
          {selectedFx ? (
            <section>
              <div className="ms-sec-head">
                <h2>{t('tl.fxTrack')}</h2>
                <span className="ms-mono">{selectedFx.fx}</span>
              </div>

              <label className="ms-tl-field">
                {t('tl.startTime', { s: selectedFx.start.toFixed(1) })}
                <input
                  type="range"
                  min={0}
                  max={Math.max(15, Math.ceil(norm.totalDuration + 4))}
                  step={0.1}
                  value={selectedFx.start}
                  style={{ width: '100%' }}
                  onChange={(e) => patchSelectedFx({ start: Math.max(0, parseFloat(e.target.value) || 0) })}
                />
              </label>

              <label className="ms-tl-field">
                {t('tl.duration', { s: selectedFx.duration.toFixed(1) })} · {t('tl.trimHint')}
                <input
                  type="range"
                  min={0.4}
                  max={20}
                  step={0.1}
                  value={selectedFx.duration}
                  style={{ width: '100%' }}
                  onChange={(e) => patchSelectedFx({ duration: Math.max(0.4, parseFloat(e.target.value) || 2) })}
                />
              </label>

              <div className="ms-chip-grid" style={{ marginTop: 8 }}>
                {FX_EFFECTS.map((fxMeta) => (
                  <button
                    key={fxMeta.id}
                    type="button"
                    className={`ms-chip${selectedFx.fx === fxMeta.id ? ' chosen' : ''}`}
                    onClick={() => {
                      patchSelectedFx({ fx: fxMeta.id });
                      if (!fxMutedRef.current && !selectedFx.muted) {
                        ensureFxPlayer().preview(fxMeta.id, selectedFx.duration, selectedFx.volume ?? 0.85);
                      }
                    }}
                  >
                    {fxMeta.label}
                  </button>
                ))}
              </div>

              <label className="ms-tl-field" style={{ marginTop: 8 }}>
                {t('tl.fxVolume', { p: Math.round((selectedFx.volume ?? 0.85) * 100) })}
                <input
                  type="range"
                  min={0}
                  max={1.5}
                  step={0.05}
                  value={selectedFx.volume ?? 0.85}
                  style={{ width: '100%' }}
                  onChange={(e) => patchSelectedFx({ volume: parseFloat(e.target.value) || 0 })}
                />
              </label>

              <div className="ms-tl-voice-actions">
                <button
                  type="button"
                  onClick={() => ensureFxPlayer().preview(selectedFx.fx, selectedFx.duration, selectedFx.volume ?? 0.85)}
                >
                  <IconVolume muted={false} />
                  <span>{t('tl.fxTestSound')}</span>
                </button>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedFx.muted)}
                    onChange={(e) => patchSelectedFx({ muted: e.target.checked })}
                  />
                  {t('tl.fxMuteClip')}
                </label>
              </div>
            </section>
          ) : selectedStage ? (
            <section>
              <div className="ms-sec-head">
                <h2>{t('tl.stageTrack')}</h2>
                <span className="ms-mono">{selectedStage.prop}</span>
              </div>

              <label className="ms-tl-field">
                {t('tl.startTime', { s: selectedStage.start.toFixed(1) })}
                <input
                  type="range"
                  min={0}
                  max={Math.max(15, Math.ceil(norm.totalDuration + 4))}
                  step={0.1}
                  value={selectedStage.start}
                  style={{ width: '100%' }}
                  onChange={(e) => patchSelectedStage({ start: Math.max(0, parseFloat(e.target.value) || 0) })}
                />
              </label>

              <label className="ms-tl-field">
                {t('tl.duration', { s: selectedStage.duration.toFixed(1) })} · {t('tl.trimHint')}
                <input
                  type="range"
                  min={0.4}
                  max={30}
                  step={0.1}
                  value={selectedStage.duration}
                  style={{ width: '100%' }}
                  onChange={(e) => patchSelectedStage({ duration: Math.max(0.4, parseFloat(e.target.value) || 3) })}
                />
              </label>

              <div className="ms-mini-grid" style={{ marginTop: 8 }}>
                {STAGE_PROPS.map((spMeta) => (
                  <MiniPropTile
                    key={spMeta.id}
                    propId={spMeta.id}
                    label={spMeta.label}
                    selected={selectedStage.prop === spMeta.id}
                    onClick={() => patchSelectedStage({ prop: spMeta.id })}
                  />
                ))}
              </div>

              <div className="ms-tl-placement" style={{ marginTop: 8 }}>
                <label className="ms-tl-field">
                  {t('tl.posX')} ({selectedStage.x.toFixed(2)})
                  <input
                    type="range"
                    min={-0.75}
                    max={0.75}
                    step={0.02}
                    value={selectedStage.x}
                    onChange={(e) => patchSelectedStage({ x: parseFloat(e.target.value) || 0, toX: parseFloat(e.target.value) || 0 })}
                  />
                </label>
                <label className="ms-tl-field">
                  {t('tl.posY')} ({selectedStage.y.toFixed(2)})
                  <input
                    type="range"
                    min={-0.42}
                    max={0.46}
                    step={0.02}
                    value={selectedStage.y}
                    onChange={(e) => patchSelectedStage({ y: parseFloat(e.target.value) || 0, toY: parseFloat(e.target.value) || 0 })}
                  />
                </label>
                <label className="ms-tl-field">
                  {t('tl.scale')} ({selectedStage.scale.toFixed(2)}×)
                  <input
                    type="range"
                    min={0.35}
                    max={3.5}
                    step={0.05}
                    value={selectedStage.scale}
                    onChange={(e) => patchSelectedStage({ scale: parseFloat(e.target.value) || 1 })}
                  />
                </label>
              </div>

              <div className="ms-tl-placement" style={{ marginTop: 4 }}>
                <label className="ms-tl-field">
                  {t('tl.stageEndX')} ({(selectedStage.toX ?? selectedStage.x).toFixed(2)})
                  <input
                    type="range"
                    min={-0.75}
                    max={0.75}
                    step={0.02}
                    value={selectedStage.toX ?? selectedStage.x}
                    onChange={(e) => patchSelectedStage({ toX: parseFloat(e.target.value) || 0 })}
                  />
                </label>
                <label className="ms-tl-field">
                  {t('tl.stageEndY')} ({(selectedStage.toY ?? selectedStage.y).toFixed(2)})
                  <input
                    type="range"
                    min={-0.42}
                    max={0.46}
                    step={0.02}
                    value={selectedStage.toY ?? selectedStage.y}
                    onChange={(e) => patchSelectedStage({ toY: parseFloat(e.target.value) || 0 })}
                  />
                </label>
              </div>

              <div className="ms-toggles" style={{ marginTop: 6 }}>
                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedStage.flipX)}
                    onChange={(e) => patchSelectedStage({ flipX: e.target.checked })}
                  />
                  {t('toggle.flip')}
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={Boolean(selectedStage.behindActors)}
                    onChange={(e) => patchSelectedStage({ behindActors: e.target.checked })}
                  />
                  {t('tl.stageBehind')}
                </label>
              </div>
            </section>
          ) : selMusic ? (
            <section>
              <div className="ms-sec-head">
                <h2>{t('tl.musicTrack')}</h2>
                <span className="ms-mono">M1</span>
              </div>

              <div className="ms-chip-grid" style={{ marginTop: 6 }}>
                {MUSIC_TRACKS.map((mMeta) => (
                  <button
                    key={mMeta.id}
                    type="button"
                    className={`ms-chip${norm.music.trackId === mMeta.id ? ' chosen' : ''}`}
                    title={mMeta.mood}
                    onClick={() => {
                      patchMusic({ trackId: mMeta.id, muted: false });
                      if (mMeta.id === 'none') {
                        musicPlayerRef.current?.stop();
                      } else {
                        void ensureMusicPlayer().preview(mMeta.id, norm.music.volume);
                      }
                    }}
                  >
                    {mMeta.label}
                  </button>
                ))}
                {customMusicName && (
                  <button
                    type="button"
                    className={`ms-chip${norm.music.trackId === '__custom__' ? ' chosen' : ''}`}
                    onClick={() => {
                      patchMusic({ trackId: '__custom__', muted: false });
                      void ensureMusicPlayer().preview('__custom__', norm.music.volume);
                    }}
                  >
                    {customMusicName}
                  </button>
                )}
              </div>

              <label className="ms-tl-field" style={{ marginTop: 8 }}>
                {t('tl.musicVolume', { p: Math.round(norm.music.volume * 100) })}
                <input
                  type="range"
                  min={0}
                  max={1.2}
                  step={0.05}
                  value={norm.music.volume}
                  style={{ width: '100%' }}
                  onChange={(e) => patchMusic({ volume: parseFloat(e.target.value) || 0 })}
                />
              </label>

              <div className="ms-tl-voice-actions" style={{ marginTop: 6 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    checked={norm.music.duckUnderVoice}
                    onChange={(e) => patchMusic({ duckUnderVoice: e.target.checked })}
                  />
                  {t('tl.musicDuck')}
                </label>
                <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11.5 }}>
                  <input
                    type="checkbox"
                    checked={norm.music.muted}
                    onChange={(e) => {
                      patchMusic({ muted: e.target.checked });
                      if (e.target.checked) musicPlayerRef.current?.stop();
                    }}
                  />
                  {t('tl.musicMuteTrack')}
                </label>
              </div>

              <div className="ms-tl-voice-actions" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  disabled={norm.music.trackId === 'none'}
                  onClick={() => void ensureMusicPlayer().preview(norm.music.trackId, norm.music.volume)}
                >
                  <IconVolume muted={norm.music.muted || norm.music.trackId === 'none'} />
                  <span>{t('tl.musicTestSound')}</span>
                </button>
                <label className="ms-nle-file-btn">
                  <IconUpload />
                  <span>{t('tl.musicLoadCustom')}</span>
                  <input
                    type="file"
                    accept="audio/*"
                    hidden
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void loadCustomMusicFile(file);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </section>
          ) : (
            <>
              <section>
                <div className="ms-sec-head">
                  <h2>{t('tl.selectedBeat')}</h2>
                  <span className="ms-mono">
                    #{safeClipIdx + 1}/{activeTrack.clips.length}
                  </span>
                </div>

                <label className="ms-tl-field">
                  {t('tl.startTime', { s: (selectedBeat.start ?? 0).toFixed(1) })}
                  <input
                    type="range"
                    min={0}
                    max={Math.max(15, Math.ceil(norm.totalDuration + 3))}
                    step={0.1}
                    value={selectedBeat.start ?? 0}
                    style={{ width: '100%' }}
                    onChange={(e) => patchBeat({ start: Math.max(0, parseFloat(e.target.value) || 0) })}
                  />
                </label>

                <label className="ms-tl-field">
                  {t('tl.duration', { s: selectedBeat.duration.toFixed(1) })} · {t('tl.trimHint')}
                  <input
                    type="range"
                    min={0.3}
                    max={15}
                    step={0.1}
                    value={selectedBeat.duration}
                    style={{ width: '100%' }}
                    onChange={(e) => patchBeat({ duration: parseFloat(e.target.value) || 2.5 })}
                  />
                </label>

                <label className="ms-tl-field">
                  {t('tl.caption')}
                  <div className="ms-tl-voice-row">
                    <input
                      ref={captionInputRef}
                      type="text"
                      maxLength={120}
                      value={selectedBeat.caption}
                      placeholder={t('tl.captionPlaceholder')}
                      onChange={(e) => patchBeat({ caption: e.target.value })}
                    />
                    <button
                      type="button"
                      disabled={synthBusy}
                      title={t('tl.genVoice')}
                      onClick={() => void speakSelectedClip()}
                    >
                      <IconMic />
                      <span>{synthBusy ? t('tl.generatingVoice') : t('tl.genVoice')}</span>
                    </button>
                  </div>
                </label>

                <div className="ms-tl-voice-actions">
                  <button type="button" disabled={synthBusy} onClick={() => void speakAllClips()}>
                    <IconMic />
                    <span>{t('tl.genAllVoices')}</span>
                  </button>
                  <button type="button" onClick={() => setShowForge((v) => !v)}>
                    <span>{t('tl.forgeToggle')}</span>
                  </button>
                  {(allClones.length > 0 || allPiperVoices.length > 0) && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 11 }}>
                      <span className="ms-muted">{t('tl.trackVoice')}</span>
                      <select
                        className="ms-tl-select"
                        value={activeTrack.voiceId ?? ''}
                        onChange={(e) => {
                          const v = e.target.value;
                          updateTimeline((draft) => {
                            const tr = draft.tracks[safeTrackIdx];
                            if (tr) tr.voiceId = v || undefined;
                          });
                        }}
                      >
                        <option value="">{t('tl.voiceAuto')}</option>
                        {allClones.map((c) => (
                          <option key={`clone:${c.name}`} value={`clone:${c.name}`}>
                            Clone · {c.name}
                          </option>
                        ))}
                        {allPiperVoices.map((v) => (
                          <option key={v} value={v}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                </div>

                {/* Persistent per-character voice profile assignment */}
                <div className="ms-voice-card">
                  <div className="ms-sec-head" style={{ marginBottom: 2 }}>
                    <h2>{t('tl.charProfile', { name: selectedCharName })}</h2>
                    {selectedCharProfile.clone && <span className="ms-mono">{selectedCharProfile.clone}</span>}
                  </div>
                  <div className="ms-voice-grid">
                    <label className="ms-tl-field" style={{ margin: 0 }}>
                      {t('tl.voiceEngine')}
                      <select
                        className="ms-tl-select"
                        aria-label={t('tl.voiceEngine')}
                        value={selectedCharProfile.engine}
                        onChange={(e) => {
                          onSaveVoiceProfile(selectedBeat.mascot, {
                            ...selectedCharProfile,
                            engine: e.target.value,
                          });
                          setStatus({ kind: 'ok', text: t('tl.voiceProfileSaved', { name: selectedCharName }) });
                        }}
                      >
                        {availableEngines.map((eng) => (
                          <option key={eng.id} value={eng.id}>
                            {eng.name ?? eng.label ?? eng.id}
                          </option>
                        ))}
                      </select>
                    </label>

                    {selectedCharProfile.engine === 'piper' ? (
                      <label className="ms-tl-field" style={{ margin: 0 }}>
                        {t('tl.voiceClone')}
                        <select
                          className="ms-tl-select"
                          aria-label={t('tl.voiceClone')}
                          value={selectedCharProfile.voice}
                          onChange={(e) => {
                            onSaveVoiceProfile(selectedBeat.mascot, {
                              ...selectedCharProfile,
                              voice: e.target.value,
                            });
                            setStatus({ kind: 'ok', text: t('tl.voiceProfileSaved', { name: selectedCharName }) });
                          }}
                        >
                          <option value="">{t('tl.voiceAuto')}</option>
                          {allPiperVoices.map((v) => (
                            <option key={v} value={v}>
                              {v}
                            </option>
                          ))}
                        </select>
                      </label>
                    ) : (
                      <label className="ms-tl-field" style={{ margin: 0 }}>
                        {t('tl.voiceClone')}
                        <select
                          className="ms-tl-select"
                          aria-label={t('tl.voiceClone')}
                          value={selectedCharProfile.clone ?? ''}
                          onChange={(e) => {
                            onSaveVoiceProfile(selectedBeat.mascot, {
                              ...selectedCharProfile,
                              clone: e.target.value || undefined,
                            });
                            setStatus({ kind: 'ok', text: t('tl.voiceProfileSaved', { name: selectedCharName }) });
                          }}
                        >
                          <option value="">{t('tl.voiceAuto')}</option>
                          {allClones.map((c) => (
                            <option key={c.name} value={c.name}>
                              {c.name}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}
                  </div>
                </div>

                {/* Prompt-based Qwen3 VoiceDesign creator */}
                {showForge && (
                  <div className="ms-forge-box">
                    <div className="ms-sec-head" style={{ marginBottom: 2 }}>
                      <h2>{t('tl.forgeToggle')}</h2>
                    </div>
                    <div className="ms-chip-grid">
                      {VOICE_PROMPT_ARCHETYPES.map((arch) => (
                        <button
                          key={arch.id}
                          type="button"
                          className={`ms-chip${forgeArchId === arch.id ? ' chosen' : ''}`}
                          onClick={() => {
                            setForgeArchId(arch.id);
                            setForgePrompt(arch.defaultFree);
                          }}
                        >
                          {t(arch.labelKey)}
                        </button>
                      ))}
                    </div>
                    <textarea
                      maxLength={300}
                      value={forgePrompt}
                      placeholder={t('tl.forgePromptPlaceholder')}
                      onChange={(e) => setForgePrompt(e.target.value)}
                    />
                    <div className="ms-forge-row">
                      <select
                        className="ms-tl-select"
                        aria-label={t('tl.voiceLang')}
                        value={forgeLang}
                        onChange={(e) => setForgeLang(e.target.value)}
                      >
                        <option value="fr">FR</option>
                        <option value="en">EN</option>
                        <option value="es">ES</option>
                      </select>
                      <button type="button" className="primary" disabled={forgeBusy} onClick={() => void handleForgeVoice()}>
                        <IconMic />
                        <span>{forgeBusy ? t('tl.forging') : t('tl.forgeGenerate')}</span>
                      </button>
                    </div>
                    {forgedTake && (
                      <div className="ms-forge-row">
                        <input
                          type="text"
                          maxLength={48}
                          value={forgeSaveLabel}
                          aria-label={t('tl.forgeSaveName')}
                          placeholder={t('tl.forgeSaveName')}
                          onChange={(e) => setForgeSaveLabel(e.target.value)}
                        />
                        <button type="button" className="primary" disabled={forgeBusy} onClick={() => void handleSaveForgedVoice()}>
                          <span>{t('tl.forgeSaveAssign', { name: selectedCharName })}</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="ms-tl-placement">
                  <label className="ms-tl-field">
                    {t('tl.posX')} ({selectedBeat.offsetX.toFixed(2)})
                    <input
                      type="range"
                      min={-0.75}
                      max={0.75}
                      step={0.01}
                      value={selectedBeat.offsetX}
                      onChange={(e) => patchBeat({ offsetX: parseFloat(e.target.value) || 0 })}
                    />
                  </label>
                  <label className="ms-tl-field">
                    {t('tl.posY')} ({selectedBeat.offsetY.toFixed(2)})
                    <input
                      type="range"
                      min={-0.38}
                      max={0.46}
                      step={0.01}
                      value={selectedBeat.offsetY}
                      onChange={(e) => patchBeat({ offsetY: parseFloat(e.target.value) || 0 })}
                    />
                  </label>
                  <label className="ms-tl-field">
                    {t('tl.scale')} ({selectedBeat.scale.toFixed(2)}×)
                    <input
                      type="range"
                      min={0.45}
                      max={1.65}
                      step={0.02}
                      value={selectedBeat.scale}
                      onChange={(e) => patchBeat({ scale: parseFloat(e.target.value) || 1 })}
                    />
                  </label>
                </div>

                <div className="ms-tl-placement">
                  <label className="ms-tl-field">
                    {t('tl.endX')} ({(selectedBeat.toX ?? selectedBeat.offsetX).toFixed(2)})
                    <input
                      type="range"
                      min={-0.75}
                      max={0.75}
                      step={0.01}
                      value={selectedBeat.toX ?? selectedBeat.offsetX}
                      onChange={(e) => patchBeat({ toX: parseFloat(e.target.value) || 0 })}
                    />
                  </label>
                  <label className="ms-tl-field">
                    {t('tl.endY')} ({(selectedBeat.toY ?? selectedBeat.offsetY).toFixed(2)})
                    <input
                      type="range"
                      min={-0.38}
                      max={0.46}
                      step={0.01}
                      value={selectedBeat.toY ?? selectedBeat.offsetY}
                      onChange={(e) => patchBeat({ toY: parseFloat(e.target.value) || 0 })}
                    />
                  </label>
                  <label className="ms-tl-field">
                    {t('tl.moveStyle')}
                    <select
                      className="ms-tl-select"
                      aria-label={t('tl.moveStyle')}
                      value={selectedBeat.moveStyle ?? 'smooth'}
                      style={{ width: '100%' }}
                      onChange={(e) =>
                        patchBeat({ moveStyle: e.target.value as 'smooth' | 'waddle' | 'hop' | 'dash' })
                      }
                    >
                      <option value="smooth">{t('tl.mvSmooth')}</option>
                      <option value="waddle">{t('tl.mvWaddle')}</option>
                      <option value="hop">{t('tl.mvHop')}</option>
                      <option value="dash">{t('tl.mvDash')}</option>
                    </select>
                  </label>
                </div>

                <div className="ms-toggles" style={{ marginTop: 6 }}>
                  <label>
                    <input
                      type="checkbox"
                      checked={selectedBeat.autoTalk}
                      onChange={(e) => patchBeat({ autoTalk: e.target.checked })}
                    />
                    {t('toggle.talk')}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={selectedBeat.flipX}
                      onChange={(e) => patchBeat({ flipX: e.target.checked })}
                    />
                    {t('toggle.flip')}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={selectedBeat.stickerOutline}
                      onChange={(e) => patchBeat({ stickerOutline: e.target.checked })}
                    />
                    {t('toggle.sticker')}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={selectedBeat.shadow}
                      onChange={(e) => patchBeat({ shadow: e.target.checked })}
                    />
                    {t('toggle.shadow')}
                  </label>
                </div>
              </section>

              <section>
                <div className="ms-sec-head">
                  <h2>{t('sheet.cast', { n: MASCOTS.length })}</h2>
                </div>
                <div className="ms-chip-grid">
                  {furCast.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      className={`ms-chip${selectedBeat.mascot === castActorId(c) ? ' chosen' : ''}`}
                      onClick={() => pickBeatMascot(castActorId(c))}
                    >
                      {c.name}
                    </button>
                  ))}
                  {MASCOTS.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className={`ms-chip${selectedBeat.mascot === m.id ? ' chosen' : ''}`}
                      onClick={() => pickBeatMascot(m.id)}
                    >
                      {m.name}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <div className="ms-sec-head">
                  <h2>{t('section.style')}</h2>
                </div>
                <div className="ms-chip-grid">
                  {STYLES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className={`ms-chip${selectedBeat.style === s.id ? ' chosen' : ''}`}
                      onClick={() => patchBeat({ style: s.id })}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <div className="ms-sec-head">
                  <h2>{t('section.expression')}</h2>
                </div>
                <div className="ms-chip-grid">
                  {EXPRESSIONS.map((ex) => (
                    <button
                      key={ex.id}
                      type="button"
                      className={`ms-chip${selectedBeat.expression === ex.id ? ' chosen' : ''}`}
                      onClick={() => patchBeat({ expression: ex.id })}
                    >
                      {ex.label}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <div className="ms-sec-head">
                  <h2>{t('section.prop')}</h2>
                </div>
                <div className="ms-mini-grid">
                  {PROPS.map((pr) => (
                    <MiniPropTile
                      key={pr.id}
                      propId={pr.id}
                      label={pr.label}
                      selected={selectedBeat.prop === pr.id}
                      onClick={() => patchBeat({ prop: pr.id })}
                    />
                  ))}
                </div>
              </section>

              <section>
                <div className="ms-sec-head">
                  <h2>{t('section.entrance')}</h2>
                </div>
                <select
                  className="ms-tl-select"
                  aria-label={t('section.entrance')}
                  value={selectedBeat.entrance}
                  style={{ width: '100%' }}
                  onChange={(e) => {
                    patchBeat({ entrance: e.target.value });
                    setPlaying(true);
                    seekBeat(safeTrackIdx, safeClipIdx, false);
                  }}
                >
                  {ENTRANCES.map((ent) => (
                    <option key={ent.id} value={ent.id}>
                      {ent.label}
                    </option>
                  ))}
                </select>
              </section>

              <section>
                <div className="ms-sec-head">
                  <h2>{t('section.theme')}</h2>
                </div>
                <div className="ms-chip-grid">
                  {THEME_IDS.map((id) => (
                    <button
                      key={id}
                      type="button"
                      className={`ms-chip${selectedBeat.theme === id ? ' chosen' : ''}`}
                      onClick={() => patchBeat({ theme: id })}
                    >
                      {THEMES[id]?.label ?? id}
                    </button>
                  ))}
                </div>
              </section>

              <section>
                <div className="ms-sec-head">
                  <h2>{t('section.signText')}</h2>
                </div>
                <input
                  type="text"
                  maxLength={14}
                  value={selectedBeat.signText}
                  placeholder={t('sign.placeholder')}
                  onChange={(e) => patchBeat({ signText: e.target.value, prop: 'sign' })}
                />
              </section>
            </>
          )}
        </aside>
      </div>

      <TimelineAssetDrawer
        t={t}
        selectedBeat={selectedBeat}
        castChoices={castChoices}
        selectedStagePropId={selectedStage?.prop ?? null}
        activeMusicId={norm.music.trackId}
        onSelectBeatMascot={(id) => pickBeatMascot(id)}
        onApplyHandProp={(propId) => patchBeat({ prop: propId })}
        onAddStageProp={(propId) => createStagePropClip(propId, timeRef.current)}
        onApplyMotion={(preset) => applyMotionPresetToClip(preset)}
        onAddFx={(fxId) => createFxClip(fxId, timeRef.current)}
        onSelectMusic={(trackId) => {
          patchMusic({ trackId, muted: false });
          if (trackId !== 'none') ensureMusicPlayer().unlock();
        }}
        onDragPayloadStart={(p) => {
          dragPayloadRef.current = p;
          if (!p) setDropHover(null);
        }}
      />

      {/* Premiere-style Full-Width NLE Multi-Track Dock */}
      <section className="ms-nle-dock surface" aria-label={t('tabs.timeline')}>
        <div className="ms-nle-toolbar">
          <div className="ms-nle-tools-left">
            <button type="button" className="primary" onClick={() => appendBeatFrom(selectedBeat, safeTrackIdx)}>
              <IconPlus />
              <span>{t('tl.addBeat')}</span>
            </button>
            <button
              type="button"
              onClick={() => {
                appendBeatFrom(studioSpec, safeTrackIdx);
                setStatus({ kind: 'ok', text: t('tl.addedBeat') });
              }}
            >
              <IconCamera />
              <span>{t('tl.captureStudio')}</span>
            </button>
            <button type="button" onClick={addActorTrack}>
              <IconPlus />
              <span>{t('tl.addTrack')}</span>
            </button>
            <span className="ms-nle-sep" />
            <select
              className="ms-tl-select"
              aria-label={t('tl.fxTrack')}
              value={newFxId}
              onChange={(e) => setNewFxId(e.target.value)}
            >
              {FX_EFFECTS.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.label}
                </option>
              ))}
            </select>
            <button type="button" onClick={addFxAtPlayhead}>
              <IconPlus />
              <span>{t('tl.addFx')}</span>
            </button>
            <select
              className="ms-tl-select"
              aria-label={t('tl.stageTrack')}
              value={newStagePropId}
              onChange={(e) => setNewStagePropId(e.target.value)}
            >
              {STAGE_PROPS.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {sp.label}
                </option>
              ))}
            </select>
            <button type="button" onClick={addStagePropAtPlayhead}>
              <IconPlus />
              <span>{t('tl.addStageProp')}</span>
            </button>
            <span className="ms-nle-sep" />
            <button type="button" title={t('tl.split')} onClick={splitAtPlayhead}>
              <IconScissors />
              <span>{t('tl.split')}</span>
            </button>
            <button type="button" title={t('tl.duplicate')} onClick={duplicateBeat}>
              <IconCopy />
              <span>{t('tl.duplicate')}</span>
            </button>
            <button
              type="button"
              className="icon-btn"
              title={t('tl.moveLeft')}
              aria-label={t('tl.moveLeft')}
              disabled={Boolean(selectedFx || selectedStage) || safeClipIdx <= 0}
              onClick={() => moveBeat(-1)}
            >
              <IconChevronLeft />
            </button>
            <button
              type="button"
              className="icon-btn"
              title={t('tl.moveRight')}
              aria-label={t('tl.moveRight')}
              disabled={Boolean(selectedFx || selectedStage) || safeClipIdx >= activeTrack.clips.length - 1}
              onClick={() => moveBeat(1)}
            >
              <IconChevronRight />
            </button>
            <button
              type="button"
              className="icon-btn"
              title={t('tl.delete')}
              aria-label={t('tl.delete')}
              disabled={!selectedFx && !selectedStage && activeTrack.clips.length <= 1}
              onClick={deleteSelection}
            >
              <IconTrash />
            </button>
          </div>

          <div className="ms-nle-tools-right">
            <button
              type="button"
              className="icon-btn"
              title={t('tl.zoomOut')}
              aria-label={t('tl.zoomOut')}
              onClick={() => zoomStep(1 / 1.25)}
            >
              <IconZoomOut />
            </button>
            <input
              type="range"
              min={25}
              max={240}
              step={5}
              value={pxPerSec}
              aria-label={t('tl.zoom')}
              onChange={(e) => setPxPerSec(parseInt(e.target.value, 10) || 95)}
              style={{ width: 92, padding: 0, border: 'none', background: 'transparent' }}
            />
            <button
              type="button"
              className="icon-btn"
              title={t('tl.zoomIn')}
              aria-label={t('tl.zoomIn')}
              onClick={() => zoomStep(1.25)}
            >
              <IconZoomIn />
            </button>
            <button
              type="button"
              title={t('tl.zoomFit')}
              aria-label={t('tl.zoomFit')}
              onClick={fitTimelineZoom}
            >
              {t('tl.zoomFit')}
            </button>
            <span className="ms-mono">{pxPerSec}px/s</span>
          </div>
        </div>

        <div className="ms-nle-tracks">
          <div className="ms-nle-headers">
            <div className="ms-nle-corner ms-mono">{currentEval.time.toFixed(1)}s</div>
            {norm.tracks.map((tr, ti) => (
              <div
                key={tr.id}
                className={`ms-nle-head v1${ti === safeTrackIdx && !selectedFx ? ' active-track' : ''}`}
              >
                <div style={{ minWidth: 0, overflow: 'hidden' }}>
                  <strong>V{ti + 1}</strong>{' '}
                  <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {ti === 0 ? t('tl.v1Label') : tr.name.replace(/^V\d+\s*·?\s*/, '') || tr.id.toUpperCase()}
                  </span>
                </div>
                {norm.tracks.length > 1 && (
                  <button
                    type="button"
                    className="ms-nle-head-btn"
                    title={t('tl.delete')}
                    aria-label={`${t('tl.delete')} V${ti + 1}`}
                    onClick={() => removeTrack(ti)}
                  >
                    <IconTrash />
                  </button>
                )}
              </div>
            ))}
            <div className={`ms-nle-head fx${selectedFx ? ' active-track' : ''}`}>
              <div>
                <strong>FX</strong> <span>{t('tl.fxTrack')}</span>
              </div>
              <button
                type="button"
                className="ms-nle-head-btn"
                title={t('tl.fxMuteAll')}
                aria-label={t('tl.fxMuteAll')}
                aria-pressed={fxMuted}
                onClick={() => {
                  const next = !fxMuted;
                  setFxMuted(next);
                  if (next) fxPlayerRef.current?.stopAll();
                  else ensureFxPlayer().unlock();
                }}
              >
                <IconVolume muted={fxMuted} />
              </button>
            </div>
            <div className={`ms-nle-head obj${selectedStage ? ' active-track' : ''}`}>
              <strong>O1</strong>
              <span>{t('tl.stageTrack')}</span>
            </div>
            <div className="ms-nle-head t1">
              <strong>T1</strong>
              <span>{t('tl.t1Label')}</span>
            </div>
            <div className="ms-nle-head a1">
              <strong>A1</strong>
              <label className="ms-nle-audio-add">
                <span>{t('tl.addAudio')}</span>
                <input
                  type="file"
                  accept="audio/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) onAudioFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
            <div className={`ms-nle-head m1${selMusic && !selectedFx ? ' active-track' : ''}`}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                <strong>M1</strong>
                <button
                  type="button"
                  className="ms-nle-head-btn"
                  title={t('tl.musicMuteTrack')}
                  aria-label={t('tl.musicMuteTrack')}
                  aria-pressed={norm.music.muted}
                  onClick={() => {
                    const nextMuted = !norm.music.muted;
                    patchMusic({ muted: nextMuted });
                    if (nextMuted) musicPlayerRef.current?.stop();
                    else ensureMusicPlayer().unlock();
                  }}
                >
                  <IconVolume muted={norm.music.muted || norm.music.trackId === 'none'} />
                </button>
              </div>
              <label className="ms-nle-audio-add" title={t('tl.musicTrack')}>
                <span>{t('tl.musicLoadCustom')}</span>
                <input
                  type="file"
                  accept="audio/*"
                  hidden
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void loadCustomMusicFile(file);
                    e.target.value = '';
                  }}
                />
              </label>
            </div>
          </div>

          <div ref={scrollRef} className="ms-nle-scroll" onWheel={handleTimelineWheel}>
            <div ref={gridRef} className="ms-nle-grid" style={{ width: trackWidthPx }}>
              <div
                className="ms-nle-ruler"
                onPointerDown={(e) => {
                  e.preventDefault();
                  setPlaying(false);
                  dragOpRef.current = { kind: 'scrub' };
                  scrubAtClientX(e.clientX);
                }}
              >
                {Array.from({ length: tickCount }, (_, s) => (
                  <span key={s} className="ms-nle-tick" style={{ left: s * pxPerSec }}>
                    {s}s
                  </span>
                ))}
              </div>

              {norm.tracks.map((tr, ti) => {
                const trackColorClass = ti > 0 ? ` track-alt-${((ti - 1) % 3) + 1}` : '';
                const laneKey = `v-${tr.id}`;
                return (
                  <div
                    key={tr.id}
                    className={`ms-nle-lane v1${dropHover === laneKey ? ' drag-over' : ''}`}
                    {...laneDragProps('v', ti, laneKey)}
                  >
                    {tr.clips.map((b, ci) => {
                      const left = (b.start ?? 0) * pxPerSec;
                      const width = Math.max(24, b.duration * pxPerSec - 2);
                      const clipName = nameOf(b.mascot);
                      const isSel = !selFxId && !selStageId && !selMusic && ti === safeTrackIdx && ci === safeClipIdx;
                      const hasVoice = Boolean(b.voiceEnvelope?.length || clipAudioRef.current.has(b.id));
                      return (
                        <div
                          key={b.id}
                          role="button"
                          tabIndex={0}
                          className={`ms-nle-clip${trackColorClass}${isSel ? ' selected' : ''}${dropHover === b.id ? ' drag-over' : ''}`}
                          style={{ left, width }}
                          onDragOver={(e) => {
                            const k = dragPayloadRef.current?.kind;
                            if (k === 'handProp' || k === 'motion') {
                              e.preventDefault();
                              e.stopPropagation();
                              e.dataTransfer.dropEffect = 'copy';
                              if (dropHover !== b.id) setDropHover(b.id);
                            }
                          }}
                          onDragLeave={(e) => {
                            if (!e.currentTarget.contains(e.relatedTarget as Node | null) && dropHover === b.id) {
                              setDropHover(null);
                            }
                          }}
                          onDrop={(e) => {
                            const payload = extractDragPayload(e);
                            if (payload?.kind === 'handProp' || payload?.kind === 'motion') {
                              e.preventDefault();
                              e.stopPropagation();
                              setDropHover(null);
                              dragPayloadRef.current = null;
                              if (payload.kind === 'handProp') {
                                patchBeatById(ti, b.id, { prop: payload.prop });
                                seekBeat(ti, ci, true);
                              } else {
                                applyMotionPresetToClip(
                                  {
                                    id: payload.presetId,
                                    kind: payload.moveStyle ? 'move' : 'entrance',
                                    labelKey: 'tl.mvSmooth',
                                    ...(payload.moveStyle ? { moveStyle: payload.moveStyle } : {}),
                                    ...(payload.entrance ? { entrance: payload.entrance } : {}),
                                  },
                                  ti,
                                  b.id
                                );
                              }
                            }
                          }}
                          onPointerDown={(e) => {
                            if ((e.target as HTMLElement).classList.contains('ms-nle-trim')) return;
                            setSelTrackIdx(ti);
                            setSelectedIdx(ci);
                            setSelFxId(null);
                            setSelStageId(null);
                            setSelMusic(false);
                            dragOpRef.current = {
                              kind: 'moveClip',
                              ti,
                              clipId: b.id,
                              startX: e.clientX,
                              origStart: b.start ?? 0,
                              moved: false,
                            };
                          }}
                          onClick={() => {
                            setPlaying(false);
                            seekBeat(ti, ci, true);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              setPlaying(false);
                              seekBeat(ti, ci, true);
                            }
                          }}
                        >
                          <div className="ms-nle-clip-name">
                            #{ci + 1} {clipName}
                          </div>
                          <div className="ms-nle-clip-meta">
                            {hasVoice ? 'TTS · ' : ''}
                            {b.expression} · {b.duration.toFixed(1)}s
                          </div>
                          <span
                            className="ms-nle-trim"
                            title={t('tl.trimHint')}
                            onPointerDown={(e) => {
                              e.stopPropagation();
                              e.preventDefault();
                              setPlaying(false);
                              setSelTrackIdx(ti);
                              setSelectedIdx(ci);
                              setSelFxId(null);
                              setSelStageId(null);
                              setSelMusic(false);
                              dragOpRef.current = {
                                kind: 'trimClip',
                                ti,
                                clipId: b.id,
                                startX: e.clientX,
                                startDur: b.duration,
                              };
                            }}
                          />
                        </div>
                      );
                    })}
                  </div>
                );
              })}

              <div
                className={`ms-nle-lane fx${dropHover === 'fx' ? ' drag-over' : ''}`}
                {...laneDragProps('fx', 0, 'fx')}
              >
                {norm.fxClips.map((fx) => {
                  const meta = FX_EFFECTS.find((x) => x.id === fx.fx);
                  const isSel = selFxId === fx.id;
                  return (
                    <div
                      key={fx.id}
                      role="button"
                      tabIndex={0}
                      className={`ms-nle-fx-clip${isSel ? ' selected' : ''}${fx.muted || fxMuted ? ' muted' : ''}`}
                      style={{ left: fx.start * pxPerSec, width: Math.max(36, fx.duration * pxPerSec - 2) }}
                      onPointerDown={(e) => {
                        if ((e.target as HTMLElement).classList.contains('ms-nle-fx-trim')) return;
                        setSelFxId(fx.id);
                        setSelStageId(null);
                        setSelMusic(false);
                        dragOpRef.current = {
                          kind: 'moveFx',
                          fxId: fx.id,
                          startX: e.clientX,
                          origStart: fx.start,
                          moved: false,
                        };
                      }}
                      onClick={() => {
                        setPlaying(false);
                        setSelFxId(fx.id);
                        setSelStageId(null);
                        setSelMusic(false);
                        const previewT = fx.start + Math.min(0.6, fx.duration * 0.45);
                        timeRef.current = previewT;
                        prevPlayTimeRef.current = previewT;
                        setTime(previewT);
                        if (!fxMuted && !fx.muted) {
                          ensureFxPlayer().preview(fx.fx, fx.duration, fx.volume ?? 0.85);
                        }
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          setPlaying(false);
                          setSelFxId(fx.id);
                        }
                      }}
                    >
                      <span>
                        {meta?.label ?? fx.fx} · {fx.duration.toFixed(1)}s
                      </span>
                      <span
                        className="ms-nle-fx-trim"
                        title={t('tl.trimHint')}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setPlaying(false);
                          setSelFxId(fx.id);
                          setSelStageId(null);
                          setSelMusic(false);
                          dragOpRef.current = {
                            kind: 'trimFx',
                            fxId: fx.id,
                            startX: e.clientX,
                            startDur: fx.duration,
                          };
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              <div
                className={`ms-nle-lane obj${dropHover === 'obj' ? ' drag-over' : ''}`}
                {...laneDragProps('obj', 0, 'obj')}
              >
                {norm.stageClips.map((sc) => {
                  const meta = STAGE_PROPS.find((p) => p.id === sc.prop);
                  const isSel = selStageId === sc.id;
                  return (
                    <div
                      key={sc.id}
                      role="button"
                      tabIndex={0}
                      className={`ms-nle-obj-clip${isSel ? ' selected' : ''}`}
                      style={{ left: sc.start * pxPerSec, width: Math.max(36, sc.duration * pxPerSec - 2) }}
                      onPointerDown={(e) => {
                        if ((e.target as HTMLElement).classList.contains('ms-nle-obj-trim')) return;
                        setSelStageId(sc.id);
                        setSelFxId(null);
                        setSelMusic(false);
                        dragOpRef.current = {
                          kind: 'moveStage',
                          stageId: sc.id,
                          startX: e.clientX,
                          origStart: sc.start,
                          moved: false,
                        };
                      }}
                      onClick={() => {
                        setPlaying(false);
                        setSelStageId(sc.id);
                        setSelFxId(null);
                        setSelMusic(false);
                        const previewT = sc.start + Math.min(0.6, sc.duration * 0.45);
                        timeRef.current = previewT;
                        prevPlayTimeRef.current = previewT;
                        setTime(previewT);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') {
                          e.preventDefault();
                          setPlaying(false);
                          setSelStageId(sc.id);
                          setSelFxId(null);
                          setSelMusic(false);
                        }
                      }}
                    >
                      <span>
                        {meta?.label ?? sc.prop} · {sc.duration.toFixed(1)}s
                      </span>
                      <span
                        className="ms-nle-obj-trim"
                        title={t('tl.trimHint')}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setPlaying(false);
                          setSelStageId(sc.id);
                          setSelFxId(null);
                          setSelMusic(false);
                          dragOpRef.current = {
                            kind: 'trimStage',
                            stageId: sc.id,
                            startX: e.clientX,
                            startDur: sc.duration,
                          };
                        }}
                      />
                    </div>
                  );
                })}
              </div>

              <div className="ms-nle-lane t1">
                {dialogueLaneClips.map(({ ti, ci, clip: b }) => (
                  <button
                    key={`t1-${b.id}`}
                    type="button"
                    className={`ms-nle-text-clip${b.caption ? '' : ' empty'}`}
                    style={{ left: (b.start ?? 0) * pxPerSec, width: Math.max(24, b.duration * pxPerSec - 2) }}
                    onClick={() => {
                      setPlaying(false);
                      seekBeat(ti, ci, true);
                      captionInputRef.current?.focus();
                    }}
                  >
                    {b.caption || t('tl.addBubble')}
                  </button>
                ))}
              </div>

              <div className="ms-nle-lane a1">
                {audioName && audioPeaks.length > 0 && (
                  <div
                    className="ms-nle-wave"
                    title={audioName}
                    style={{ width: Math.max(80, audioDuration * pxPerSec), paddingLeft: 8 }}
                  >
                    {audioPeaks.map((pk, idx) => (
                      <span key={idx} className="ms-nle-wave-bar" style={{ height: `${Math.max(12, Math.round(pk * 100))}%` }} />
                    ))}
                  </div>
                )}
                {voiceLaneClips.length > 0 ? (
                  voiceLaneClips.map(({ ti, ci, clip: b, dur }) => {
                    const clipName = nameOf(b.mascot);
                    const trackColorClass = ti > 0 ? ` track-alt-${((ti - 1) % 3) + 1}` : '';
                    const isSel = !selFxId && !selStageId && !selMusic && ti === safeTrackIdx && ci === safeClipIdx;
                    const audioLoaded = clipAudioRef.current.has(b.id);
                    const barCount = Math.max(8, Math.min(36, Math.round((dur * pxPerSec) / 6)));
                    const bars = sampleEnvelopeBars(b.voiceEnvelope, barCount);
                    return (
                      <div
                        key={`a1-${b.id}`}
                        role="button"
                        tabIndex={0}
                        title={
                          audioLoaded
                            ? `${clipName} · ${b.caption} (${dur.toFixed(1)}s)`
                            : `${t('tl.voiceClickToGen')} · ${b.caption}`
                        }
                        className={`ms-nle-voice-clip${trackColorClass}${isSel ? ' selected' : ''}${audioLoaded ? '' : ' missing-audio'}`}
                        style={{ left: (b.start ?? 0) * pxPerSec, width: Math.max(30, dur * pxPerSec - 2) }}
                        onPointerDown={(e) => {
                          setSelTrackIdx(ti);
                          setSelectedIdx(ci);
                          setSelFxId(null);
                          setSelStageId(null);
                          setSelMusic(false);
                          dragOpRef.current = {
                            kind: 'moveClip',
                            ti,
                            clipId: b.id,
                            startX: e.clientX,
                            origStart: b.start ?? 0,
                            moved: false,
                          };
                        }}
                        onClick={() => {
                          setPlaying(false);
                          fxPlayerRef.current?.stopAll();
                          seekBeat(ti, ci, true);
                          void speakAndPlayClip(b, ti);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            setPlaying(false);
                            seekBeat(ti, ci, true);
                            void speakAndPlayClip(b, ti);
                          }
                        }}
                      >
                        <div className="ms-nle-voice-head">
                          <IconMic />
                          <span>
                            {!audioLoaded ? '↻ ' : ''}
                            {clipName} · {dur.toFixed(1)}s
                          </span>
                        </div>
                        <div className="ms-nle-voice-wave" aria-hidden="true">
                          {bars.map((pct, bi) => (
                            <span key={bi} className="ms-nle-voice-bar" style={{ height: `${pct}%` }} />
                          ))}
                        </div>
                      </div>
                    );
                  })
                ) : (
                  !audioName && (
                    <span className="ms-muted" style={{ paddingLeft: 8 }}>
                      {t('tl.noAudio')}
                    </span>
                  )
                )}
              </div>

              <div
                className={`ms-nle-lane m1${dropHover === 'm1' ? ' drag-over' : ''}`}
                {...laneDragProps('m1', 0, 'm1')}
              >
                {(() => {
                  const m = norm.music;
                  const meta = MUSIC_TRACKS.find((x) => x.id === m.trackId);
                  const active = m.trackId !== 'none';
                  const widthPx = Math.max(180, norm.totalDuration * pxPerSec);
                  const barCount = Math.max(48, Math.min(180, Math.round(widthPx / 14)));
                  const bars = sampleEnvelopeBars(musicPeaks.length ? musicPeaks : undefined, barCount);
                  const labelText =
                    m.trackId === '__custom__'
                      ? `${t('tl.musicCustom')}${customMusicName ? ` · ${customMusicName}` : ''}`
                      : active
                        ? `${meta?.label ?? m.trackId}${meta?.bpm ? ` · ${t('tl.musicBpm', { bpm: meta.bpm })}` : ''}`
                        : t('tl.musicNone');
                  return (
                    <button
                      type="button"
                      className={`ms-nle-music-clip${active ? '' : ' empty'}${selMusic && !selectedFx && !selectedStage ? ' selected' : ''}${m.muted ? ' muted' : ''}`}
                      style={{ width: widthPx }}
                      onClick={() => {
                        setSelFxId(null);
                        setSelStageId(null);
                        setSelMusic(true);
                        ensureMusicPlayer().unlock();
                      }}
                    >
                      <div className="ms-nle-music-head">
                        <span>♪ {labelText}</span>
                        {active && (
                          <span className="ms-mono" style={{ opacity: 0.78 }}>
                            {Math.round(m.volume * 100)}%{m.duckUnderVoice ? ' · Duck' : ''}
                          </span>
                        )}
                      </div>
                      {active && (
                        <div className="ms-nle-music-wave" aria-hidden="true">
                          {bars.map((pct, bi) => (
                            <span key={bi} className="ms-nle-music-bar" style={{ height: `${pct}%` }} />
                          ))}
                        </div>
                      )}
                    </button>
                  );
                })()}
              </div>

              <div className="ms-nle-playhead" style={{ left: playheadX }}>
                <span className="ms-nle-playhead-cap" />
              </div>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
