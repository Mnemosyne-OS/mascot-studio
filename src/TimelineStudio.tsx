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
  EXPRESSIONS,
  FX_EFFECTS,
  MASCOTS,
  MUSIC_TRACKS,
  STAGE_PROPS,
  STAGE_WORD_MAX,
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
  createSpeakerGuard,
  normalizeMix,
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
import { AudioMixer } from './montage/AudioMixer';
import { FxPicker } from './montage/FxPicker';
import {
  canvasToBase64Png,
  hostInvoke,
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
import { castActorId, castIdOf, castIdsIn, castVoiceProfile, clipFur, FurActorRig } from './montage/castActors';
import { lightKeysOf } from './model/lights';
import { LightsEditor } from './views/LightsEditor';
import { drawVideoCover, syncBackdropVideo, whenVideoReady, type BackdropVideo } from './montage/backdropVideo';
import { FloatingPalette, type PalettePlace } from './components/FloatingPalette';
import { PaletteRail, type RailItem } from './components/PaletteRail';
import { usePaletteSet } from './components/paletteSet';
import type { Character } from './model/characters';
import {
  FormatGlyph,
  IconBack,
  IconBeatAdd,
  IconBox,
  IconCamera,
  IconChevronLeft,
  IconChevronRight,
  IconClose,
  IconCode,
  IconCopy,
  IconFilm,
  IconFit,
  IconFolder,
  IconFullscreen,
  IconFullscreenExit,
  IconPip,
  IconLeaf,
  IconHand,
  IconImage,
  IconLook,
  IconLoop,
  IconMic,
  IconMore,
  IconMotion,
  IconMusic,
  IconPause,
  IconPlay,
  IconPosition,
  IconRedo,
  IconRewind,
  IconSave,
  IconScissors,
  IconSliders,
  IconPixelSprite,
  IconSparkle,
  IconTrackAdd,
  IconTrash,
  IconUndo,
  IconUpload,
  IconUsers,
  IconVector,
  IconVolume,
  IconZoomIn,
  IconZoomOut,
  IconCloseGap,
} from './Icons';
import {
  MIME_MASCOT_ASSET,
  MiniPropTile,
  TimelineAssetDrawer,
  type AssetPanel,
  type DragAssetPayload,
  type MotionPreset,
  type MoveStyleId,
  presetOfPayload,
} from './TimelineAssetDrawer';
import type { Key } from './i18n/strings';
import { libName } from './i18n/libNames';
import { MotionGlyph, type MotionGlyphKind } from './montage/MotionGlyph';
import { GestureIssueNotes, GesturePicker } from './montage/GesturePicker';
import { gestureGoesOn, gestureOverBeforeClip, gesturePlaysTwice, withGestureFitted } from './montage/gestureRules';
import { StagePathOverlay } from './montage/StagePathOverlay';
import { freeGaps, gapAt, gapsOf, rippleFollowers, type Gap, type Placed } from './montage/rippleGaps';
import { createPortal } from 'react-dom';
import {
  allKeys,
  copyGroup,
  deleteGroup,
  groupStarts,
  moveGroup as moveClipGroup,
  pasteGroup,
  selKey,
  type ClipGroup,
  type SelKey,
  type SelLane,
} from './montage/multiSelect';
import { ExportDialog } from './montage/ExportDialog';
import { LoopPicker } from './montage/LoopPicker';
import { SheetPalette, type SheetSourcesState } from './montage/SheetPalette';
import { isSheetProp, listSheetSources, sheetClipSeconds, sheetLabel, sheetMetaOfProp } from './montage/sheetLibrary';
import { SheetStore, drawSheetStageProp } from './montage/sheetStage';
import {
  AUDIO_BPS,
  DEFAULT_EXPORT,
  exportFileName,
  exportSize,
  parseExportSettings,
  pickMime,
  videoBitrate,
  type ExportContainer,
  type ExportSettings,
} from './montage/exportOptions';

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
  | { kind: 'moveGroup'; startX: number; origin: Map<SelKey, number>; moved: boolean }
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
  | { kind: 'fx'; fx: FxClip }
  | { kind: 'group'; group: ClipGroup; count: number };

/** A copy of the three clip lanes whose arrays can be replaced without touching the montage. */
function laneCopy(tl: Pick<NormalizedTimeline, 'tracks' | 'fxClips' | 'stageClips'>): Pick<NormalizedTimeline, 'tracks' | 'fxClips' | 'stageClips'> {
  return { tracks: tl.tracks.map((tr) => ({ ...tr })), fxClips: tl.fxClips, stageClips: tl.stageClips };
}

function isTextEditingTarget(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  if (el.isContentEditable) return true;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}

/** Inputs where Space types a character; on any other control (a slider, a box, a button) Space is play/pause. */
const TYPING_INPUTS = new Set(['text', 'search', 'email', 'url', 'tel', 'password', 'number']);

function isTypingTarget(target: EventTarget | null): boolean {
  const el = target instanceof HTMLElement ? target : null;
  if (!el) return false;
  if (el.isContentEditable || el.tagName === 'TEXTAREA') return true;
  return el instanceof HTMLInputElement && TYPING_INPUTS.has(el.type);
}

/** "Ctrl+X" with the platform's own modifier (⌘ on a Mac). */
function kbd(combo: string): string {
  const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
  return mac ? combo.replace('Ctrl+', '⌘') : combo;
}

/** A button's tooltip with its key: "Delete (Del)". */
function withKey(label: string, key: string): string {
  return `${label} (${key})`;
}

/** Changes closer than this (typing, a slider being dragged) make one undo step. */
const UNDO_GROUP_MS = 700;
const UNDO_LIMIT = 100;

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

/** Whether a clip ends where it starts (the engine then never moves it). */
function beatStaysPut(c: ScenarioBeat): boolean {
  return Math.abs((c.toX ?? c.offsetX) - c.offsetX) < 0.01 && Math.abs((c.toY ?? c.offsetY) - c.offsetY) < 0.01;
}

/**
 * A move style for a clip. The engine moves a character only along a path (toX/toY away from
 * offsetX/offsetY), so a clip that stays put also gets one, toward the stage's middle.
 */
function travelPatch(c: ScenarioBeat, style: MoveStyleId): Partial<ScenarioBeat> {
  if (!beatStaysPut(c)) return { moveStyle: style };
  return {
    moveStyle: style,
    toX: c.offsetX >= 0 ? Math.max(-0.55, c.offsetX - 0.36) : Math.min(0.55, c.offsetX + 0.36),
    toY: c.offsetY,
  };
}

const PATH_TILES: Array<{ id: 'stay' | MoveStyleId; labelKey: Key }> = [
  { id: 'stay', labelKey: 'tl.mvStay' },
  { id: 'smooth', labelKey: 'tl.mvSmooth' },
  { id: 'waddle', labelKey: 'tl.mvWaddle' },
  { id: 'hop', labelKey: 'tl.mvHop' },
  { id: 'dash', labelKey: 'tl.mvDash' },
];
const ENTRANCE_TILES: Array<{ id: string; labelKey: Key }> = [
  { id: 'none', labelKey: 'tl.entStatic' },
  { id: 'pop', labelKey: 'tl.entPop' },
  { id: 'slideUp', labelKey: 'tl.entSlideUp' },
  { id: 'slideLeft', labelKey: 'tl.entSlideLeft' },
  { id: 'slideRight', labelKey: 'tl.entSlideRight' },
  { id: 'drop', labelKey: 'tl.entDrop' },
  { id: 'fromBack', labelKey: 'tl.entFromBack' },
  { id: 'spinIn', labelKey: 'tl.entSpinIn' },
];
const EXIT_TILES: Array<{ id: string; labelKey: Key }> = [
  { id: 'none', labelKey: 'tl.exNone' },
  { id: 'pop', labelKey: 'tl.exPop' },
  { id: 'slideDown', labelKey: 'tl.exSlideDown' },
  { id: 'slideLeft', labelKey: 'tl.exSlideLeft' },
  { id: 'slideRight', labelKey: 'tl.exSlideRight' },
  { id: 'rise', labelKey: 'tl.exRise' },
  { id: 'toBack', labelKey: 'tl.exToBack' },
  { id: 'spinOut', labelKey: 'tl.exSpinOut' },
];

/** A stage object's name for people: a drawn object's label (in their language with `t`), or a sprite sheet's. */
function stagePropLabel(prop: string, t?: (key: Key) => string): string {
  if (isSheetProp(prop)) {
    const meta = sheetMetaOfProp(prop);
    return meta ? sheetLabel(meta) : prop;
  }
  const label = STAGE_PROPS.find((p) => p.id === prop)?.label ?? prop;
  return t ? libName(t, 'stage', prop, label) : label;
}

function computeStageLayout(
  norm: NormalizedTimeline,
  ev: TimelineEvaluation,
  width: number,
  height: number,
  nameOf: (mascot: string) => string,
  propLabel: (prop: string) => string = stagePropLabel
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
      return {
        clip: sc,
        cx: width * 0.5 + curX * width,
        cy: height * 0.56 + curY * height,
        radius: Math.max(26, Math.min(width, height) * 0.14 * (sc.scale || 1)),
        label: propLabel(sc.prop).replace(/^[^\p{L}\p{N}]+/u, '').trim(),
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
  /** Back to the montage dashboard (montage/MontageDashboard.tsx). */
  onOpenDashboard?: () => void;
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

/** The timeline's lowest height: its toolbar and ruler stay in sight. */
const DOCK_MIN = 76;
/** Fits the toolbar, the ruler and the lanes of a one-track montage. */
const DOCK_DEFAULT = 340;
/** The rails of palette icons (.ms-rail): their left/right inset plus their width. */
const RAIL_ROOM = 52;
/** A palette opens at the height of its icon on the rail. */
const RAIL_TOP = 10;
const RAIL_STEP = 36;

/** The element palettes, on the left rail: what is put into the montage. */
/** `sheets`: the animated visuals other cartridges saved, shown only when there is a source. */
type ElementPanel = AssetPanel | 'sheets';
const ELEMENT_PANELS: Array<{ id: ElementPanel; key: Key; icon: JSX.Element; width: number }> = [
  { id: 'cast', key: 'tl.drawerPersos', icon: <IconUsers />, width: 300 },
  { id: 'stage', key: 'tl.palette.stage', icon: <IconImage />, width: 300 },
  { id: 'hand', key: 'tl.palette.hand', icon: <IconHand />, width: 360 },
  { id: 'motion', key: 'tl.drawerMotions', icon: <IconMotion />, width: 380 },
  { id: 'fx', key: 'tl.drawerFx', icon: <IconSparkle />, width: 280 },
  { id: 'sheets', key: 'tl.palette.sheets', icon: <IconPixelSprite />, width: 300 },
  { id: 'music', key: 'tl.drawerMusic', icon: <IconMusic />, width: 280 },
];

/** The property palettes, on the right rail: the selected clip. `beatOnly` ones need a character clip. */
const PROPERTY_PANELS: Array<{ id: string; key: Key; icon: JSX.Element; width: number; beatOnly: boolean }> = [
  { id: 'clip', key: 'tl.palette.clip', icon: <IconSliders />, width: 280, beatOnly: false },
  { id: 'voice', key: 'tl.palette.voice', icon: <IconMic />, width: 280, beatOnly: true },
  { id: 'position', key: 'tl.palette.position', icon: <IconPosition />, width: 280, beatOnly: true },
  { id: 'look', key: 'tl.palette.look', icon: <IconLook />, width: 380, beatOnly: true },
];
/** The resize line's own height (.ms-nle-shell's third row). */
const SPLIT_PX = 10;
/** The stage keeps at least this much height above the timeline. */
const WORK_MIN = 200;
const DOCK_KEY = 'mascot-studio.dockHeight';

function readDockHeight(): number {
  try {
    const v = Number(window.localStorage.getItem(DOCK_KEY));
    return Number.isFinite(v) && v >= DOCK_MIN ? v : DOCK_DEFAULT;
  } catch (err) {
    console.warn('[mascot-studio] timeline height not read:', err);
    return DOCK_DEFAULT;
  }
}

function writeDockHeight(h: number): void {
  try {
    window.localStorage.setItem(DOCK_KEY, String(Math.round(h)));
  } catch (err) {
    // Only a comfort: the timeline opens at its default height next time
    console.warn('[mascot-studio] timeline height not saved:', err);
  }
}

const FUR_ECO_KEY = 'mascot-studio.furEco';

/** The light mode of the fur creatures in the montage, as left last time (off by default). */
function readFurEco(): boolean {
  try {
    return window.localStorage.getItem(FUR_ECO_KEY) === '1';
  } catch (err) {
    console.warn('[mascot-studio] light mode not read:', err);
    return false;
  }
}

function writeFurEco(on: boolean): void {
  try {
    window.localStorage.setItem(FUR_ECO_KEY, on ? '1' : '0');
  } catch (err) {
    console.warn('[mascot-studio] light mode not saved:', err);
  }
}

const EXPORT_KEY = 'mascot-studio.export';

/** The export settings chosen last time (a comfort: the default when none are stored). */
function readExportSettings(): ExportSettings {
  try {
    const raw = window.localStorage.getItem(EXPORT_KEY);
    return parseExportSettings(raw ? JSON.parse(raw) : null);
  } catch (err) {
    console.warn('[mascot-studio] export settings not read:', err);
    return DEFAULT_EXPORT;
  }
}

function writeExportSettings(s: ExportSettings): void {
  try {
    window.localStorage.setItem(EXPORT_KEY, JSON.stringify(s));
  } catch (err) {
    console.warn('[mascot-studio] export settings not saved:', err);
  }
}

/** Which containers this window's recorder can make. */
function recorderSupport(): Record<ExportContainer, boolean> {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') return { mp4: false, webm: false };
  const known = (m: string) => MediaRecorder.isTypeSupported(m);
  return { mp4: pickMime('mp4', known) !== null, webm: pickMime('webm', known) !== null };
}

/** The labels of a floating palette named `name`. */
function paletteLabelsOf(t: (key: Key, vars?: Record<string, string | number>) => string, name: string) {
  return { close: t('tl.palette.collapse', { name }), move: t('tl.palette.move', { name }) };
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
  onOpenDashboard,
  t,
}: TimelineStudioProps) {
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const shellRef = useRef<HTMLElement>(null);
  const barRef = useRef<HTMLElement>(null);
  const workRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<HTMLDivElement>(null);
  const [fullView, setFullView] = useState(false);
  const [pipActive, setPipActive] = useState(false);
  const pipVideoRef = useRef<HTMLVideoElement | null>(null);
  const pipStreamRef = useRef<MediaStream | null>(null);
  const [dockH, setDockH] = useState(readDockHeight);
  // The height the person chose: a smaller window lowers the timeline, a taller one gives it back
  const dockWanted = useRef(dockH);
  const dockUnfolded = useRef(DOCK_DEFAULT);
  const splitDrag = useRef<{ y: number; h: number } | null>(null);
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
  const [furEco, setFurEco] = useState(() => readFurEco());
  // The element the backdrop is drawn from: the preview's video, or the export's own while it records
  const previewVideoRef = useRef<HTMLVideoElement>(null);
  const backdropRef = useRef<HTMLVideoElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const drawBackdrop = useCallback((ctx: CanvasRenderingContext2D, w: number, h: number) => {
    const v = backdropRef.current;
    return v ? drawVideoCover(ctx, v, w, h) : false;
  }, []);
  // Sprite sheets of other cartridges (Pixel FX): read once, drawn by the preview and the export
  const [sheetVersion, setSheetVersion] = useState(0);
  const sheetStore = useMemo(() => new SheetStore(hostInvoke, () => setSheetVersion((v) => v + 1)), []);
  const drawStageSheet = useCallback(
    (ctx: CanvasRenderingContext2D, clip: StageClip & { localT: number }, w: number, h: number) =>
      drawSheetStageProp(ctx, clip, w, h, sheetStore),
    [sheetStore]
  );
  const [sheetSources, setSheetSources] = useState<SheetSourcesState>({ kind: 'loading' });
  const readSheetSources = useCallback(() => {
    sheetStore.retryFailed();
    if (!inHost()) {
      setSheetSources({ kind: 'ready', listing: { root: '', sources: [] } });
      return;
    }
    listSheetSources(hostInvoke)
      .then((listing) => setSheetSources({ kind: 'ready', listing }))
      .catch((err: unknown) => {
        console.error('[mascot-studio] animated visuals not listed', err);
        // A failed re-read keeps what was listed: the palette does not vanish on a hiccup
        const code = err instanceof Error ? err.message : String(err);
        setSheetSources((prev) => (prev.kind === 'ready' ? prev : { kind: 'error', code }));
      });
  }, [sheetStore]);
  // Read at start and when the window comes back: a sheet exported from Pixel FX meanwhile shows up
  useEffect(() => {
    readSheetSources();
    const onFocus = () => readSheetSources();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [readSheetSources]);
  const hasSheetSources = sheetSources.kind === 'ready' && sheetSources.listing.sources.length > 0;
  const actorsAt = useCallback(
    (time: number) => {
      rig.time = time;
      return { drawActor: rig.draw, drawBackdrop, drawStageProp: drawStageSheet };
    },
    [rig, drawBackdrop, drawStageSheet]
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
  // The toolbar's FX and object buttons add these; the inspector then changes them
  const [selStageId, setSelStageId] = useState<string | null>(null);
  const newStagePropId = STAGE_PROPS[0]?.id ?? 'mac';
  const [recording, setRecording] = useState(false);
  // The preview may be light; a recording always gets the full fur
  useEffect(() => {
    rig.setEco(furEco && !recording);
  }, [rig, furEco, recording]);
  // The export dialog, open with this window's recorder support read when it opened
  const [exportAsk, setExportAsk] = useState<{ supported: Record<ExportContainer, boolean>; hasAudio: boolean } | null>(null);
  const [recProgress, setRecProgress] = useState<string | null>(null);
  const [showCode, setShowCode] = useState(false);
  const [status, setStatus] = useState<StatusNotice>(null);
  const [voiceCatalog, setVoiceCatalog] = useState<HostVoiceCatalog | null>(null);
  const [synthBusy, setSynthBusy] = useState(false);
  const [voiceCount, setVoiceCount] = useState(0);
  const [fxMuted, setFxMuted] = useState(false);
  const [selMusic, setSelMusic] = useState(false);
  // Clips chosen together with Ctrl+click (keys of montage/multiSelect). Empty = one clip chosen
  // the usual way; otherwise the clicked clip is also the primary selection, so the inspector shows it.
  const [multiSel, setMultiSel] = useState<ReadonlySet<SelKey>>(() => new Set());
  const multiSelRef = useRef(multiSel);
  multiSelRef.current = multiSel;
  const [musicPeaks, setMusicPeaks] = useState<number[]>([]);
  const [customMusicName, setCustomMusicName] = useState<string | null>(null);
  const [loopsOpen, setLoopsOpen] = useState(false);
  // The sound a palette is previewing (`music:<id>` / `fx:<id>`), cleared when its few seconds end
  const [soundPreview, setSoundPreview] = useState<string | null>(null);
  const soundPreviewRef = useRef(soundPreview);
  soundPreviewRef.current = soundPreview;
  const previewTimerRef = useRef(0);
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
  // The voices' level bus and limiter, one per audio context (the context is recreated when closed)
  const voiceGuardRef = useRef<{ ctx: BaseAudioContext; guard: ReturnType<typeof createSpeakerGuard> } | null>(null);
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
  /** The fur character the selected clip plays, if any: its clip can have its own lights. */
  const selectedFurCast = useMemo(() => {
    const id = castIdOf(selectedBeat.mascot);
    return id ? furCast.find((c) => c.id === id) ?? null : null;
  }, [furCast, selectedBeat.mascot]);
  // Only a fur creature plays a gesture (its stage turns the body): the Gesture row is for it alone
  const selectedIsFur = castChoices.some((c) => c.id === selectedBeat.mascot);
  // A later clip goes on with its gesture (a cut): the gesture may run past this clip's end
  const selectedGoesOn = gestureGoesOn(selectedBeat, activeTrack.clips);
  // Part of its gesture shows twice, on it and on the clip that goes on with it (a cut half moved)
  const selectedPlaysTwice = gesturePlaysTwice(selectedBeat, activeTrack.clips);
  const selectedFx = selFxId ? norm.fxClips.find((f) => f.id === selFxId) ?? null : null;
  const selectedStage = selStageId ? norm.stageClips.find((s) => s.id === selStageId) ?? null : null;
  const primaryKey: SelKey | null = selMusic
    ? null
    : selectedFx
      ? selKey('fx', selectedFx.id)
      : selectedStage
        ? selKey('obj', selectedStage.id)
        : selKey('v', selectedBeat.id);
  const primaryKeyRef = useRef(primaryKey);
  primaryKeyRef.current = primaryKey;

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

  /** Where a voice connects: the voices' level bus, then a limiter, then the speakers. */
  const voiceOut = useCallback((actx: AudioContext): AudioNode => {
    if (voiceGuardRef.current?.ctx !== actx) voiceGuardRef.current = { ctx: actx, guard: createSpeakerGuard(actx) };
    const guard = voiceGuardRef.current.guard;
    guard?.setLevel(normRef.current.mix.voice);
    return guard?.input ?? actx.destination;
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
      src.connect(voiceOut(actx));
      src.onended = () => activeSourcesRef.current.delete(src);
      activeSourcesRef.current.add(src);
      src.start(0);
    },
    [ensureTtsAudioCtx, stopVoiceSources, voiceOut]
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
                src.connect(voiceOut(actx));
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

      voiceGuardRef.current?.guard?.setLevel(cur.mix.voice);
      fxPlayerRef.current?.setLevel(cur.mix.fx);
      fxPlayerRef.current?.sync(ev.activeFx, playing && !dragOpRef.current, ev.time, fxMutedRef.current);
      const isSpeakingNow = ev.activeActors.some(
        (a) => Boolean(a.clip.caption.trim()) && (clipAudioRef.current.has(a.clip.id) || (playing && !dragOpRef.current))
      );
      musicPlayerRef.current?.sync(cur.music, playing && !dragOpRef.current, ev.time, isSpeakingNow);

      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [ensureTtsAudioCtx, playing, measureAudioRms, setTime, stopVoiceSources, voiceOut]);

  /** Moves the playhead to `at` seconds (the ruler, the scrub bar under the stage). */
  const seekTime = useCallback(
    (at: number) => {
      const nextT = Math.max(0, Math.min(normRef.current.totalDuration, at));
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

  const scrubAtClientX = useCallback(
    (clientX: number) => {
      const grid = gridRef.current;
      if (!grid) return;
      const rect = grid.getBoundingClientRect();
      seekTime(Math.max(0, clientX - rect.left) / pxRef.current);
    },
    [seekTime]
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
          mix: rebuilt.mix,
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
          // A shorter clip brings its gesture's start back before the exit, unless a later clip
          // goes on with the gesture (a cut): moved, it would play twice
          tr.clips = tr.clips.map((c, idx) => {
            if (c.id !== op.clipId) return c;
            const next = { ...c, duration: nextDur };
            return normalizeBeat(withGestureFitted(next, gestureGoesOn(next, tr.clips)), idx, c.start);
          });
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
      } else if (op.kind === 'moveGroup') {
        if (playingRef.current) stopVoiceSources();
        const dx = e.clientX - op.startX;
        if (Math.abs(dx) > 3) op.moved = true;
        updateTimeline((draft) => moveClipGroup(draft, op.origin, dx / pxRef.current));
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
      // A new length, entrance or exit moves the gesture's start back inside the clip's room;
      // any other change leaves it where the person put it
      const retimes = 'duration' in patch || 'entrance' in patch || 'exit' in patch;
      updateTimeline((draft) => {
        const tr = draft.tracks[safeTrackIdx];
        if (!tr) return;
        tr.clips = tr.clips.map((c, idx) => {
          if (c.id !== targetId) return c;
          const next = { ...c, ...patch };
          return normalizeBeat(retimes ? withGestureFitted(next, gestureGoesOn(next, tr.clips)) : next, idx, patch.start ?? c.start);
        });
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

  /** Plays a few seconds of a palette's sound, or stops it when it is the one playing. */
  const togglePreviewSound = useCallback(
    (kind: 'music' | 'fx', id: string) => {
      const key = `${kind}:${id}`;
      window.clearTimeout(previewTimerRef.current);
      musicPlayerRef.current?.stop();
      fxPlayerRef.current?.stopAll();
      if (soundPreviewRef.current === key) {
        setSoundPreview(null);
        return;
      }
      const start = () => {
        if (kind === 'music') {
          void ensureMusicPlayer().preview(id, normRef.current.music.volume);
        } else {
          const meta = FX_EFFECTS.find((f) => f.id === id);
          ensureFxPlayer().preview(id, meta?.defaultDuration ?? 2, 0.85);
        }
      };
      // Playback stops every sound once paused: the preview starts after that pause has run
      if (playingRef.current) {
        setPlaying(false);
        window.setTimeout(start, 60);
      } else {
        start();
      }
      setSoundPreview(key);
      previewTimerRef.current = window.setTimeout(() => setSoundPreview(null), kind === 'music' ? 4500 : 3700);
    },
    [ensureFxPlayer, ensureMusicPlayer]
  );
  useEffect(() => () => window.clearTimeout(previewTimerRef.current), []);

  /** Sets one fader of the mixer: a track level, or the music's own volume. */
  const setMixLevel = useCallback(
    (id: 'voice' | 'fx' | 'music', value: number) => {
      if (id === 'voice') voiceGuardRef.current?.guard?.setLevel(value);
      if (id === 'fx') fxPlayerRef.current?.setLevel(value);
      updateTimeline((draft) => {
        if (id === 'music') draft.music = normalizeMusicTrack({ ...draft.music, volume: value });
        else draft.mix = normalizeMix({ ...draft.mix, [id]: value });
      });
    },
    [updateTimeline]
  );

  /** Decodes a sound and makes it the montage's music, without playing it. Throws when it does not decode. */
  const applyMusicBytes = useCallback(
    async (name: string, arr: ArrayBuffer) => {
      const actx = ensureTtsAudioCtx() ?? ensureMusicPlayer().unlock();
      if (!actx) throw new Error('AUDIO_CONTEXT_UNAVAILABLE');
      const decoded = await actx.decodeAudioData(arr);
      const player = ensureMusicPlayer();
      player.setCustomBuffer(decoded);
      setCustomMusicName(name);
      setMusicPeaks(extractAudioPeaks(decoded, 96));
      setSelFxId(null);
      setSelMusic(true);
      updateTimeline((draft) => {
        draft.music = normalizeMusicTrack({ ...draft.music, trackId: '__custom__', muted: false });
      });
    },
    [ensureMusicPlayer, ensureTtsAudioCtx, updateTimeline]
  );

  const loadCustomMusicFile = useCallback(
    async (file: File) => {
      try {
        await applyMusicBytes(file.name, await file.arrayBuffer());
      } catch (err) {
        setStatus({
          kind: 'err',
          text: t('tl.importBad', { error: err instanceof Error ? err.message : String(err) }),
        });
      }
    },
    [t, applyMusicBytes]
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

  const createStagePropClip = useCallback(
    (propId: string, startSec: number) => {
      const start = Math.max(0, Math.round(startSec * 10) / 10);
      const id = `stage-${Date.now().toString(36)}`;
      const sheet = isSheetProp(propId) ? sheetMetaOfProp(propId) : null;
      const meta = STAGE_PROPS.find((p) => p.id === propId) ?? STAGE_PROPS[0]!;
      // A sprite sheet plays its own entrance: it appears as it is, without a shadow, for one play
      const created = normalizeStageClip(
        sheet
          ? { id, prop: propId, start, duration: sheetClipSeconds(sheet), x: 0, y: 0, entrance: 'none', shadow: false }
          : { id, prop: meta.id, start, duration: meta.defaultDuration, x: meta.defaultX, y: meta.defaultY },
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
          const patch: Partial<ScenarioBeat> = preset.moveStyle ? travelPatch(c, preset.moveStyle) : {};
          if (preset.entrance) {
            patch.entrance = preset.entrance;
          }
          if (preset.exit) {
            patch.exit = preset.exit;
          }
          // A longer entrance or exit moves the gesture's start out of its way
          const next = { ...c, ...patch };
          return normalizeBeat(withGestureFitted(next, gestureGoesOn(next, tr.clips)), idx, c.start);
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
    // The second half is the clip its track did not hold before (the track is sorted by start
    // again). A one-shot over before the cut plays nothing in it: the cut leaves it off that half.
    // It is the clip selected after the cut, found by its id: a clip that starts under the first
    // half comes before it by start, so it does not always follow the first half
    const held = new Set(norm.tracks[safeTrackIdx]?.clips.map((c) => c.id));
    const secondIdx = res.timeline.tracks[safeTrackIdx]?.clips.findIndex((c) => !held.has(c.id)) ?? -1;
    setScenario({
      ...res.timeline,
      tracks: res.timeline.tracks.map((tr, ti) =>
        ti !== safeTrackIdx
          ? tr
          : {
              ...tr,
              clips: tr.clips.map((c) => {
                if (held.has(c.id) || !gestureOverBeforeClip(c)) return c;
                const { gesture: _g, gestureAt: _a, ...rest } = c;
                return rest;
              }),
            }
      ),
    });
    setSelectedIdx(secondIdx >= 0 ? secondIdx : res.splitBeatIndex);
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

  /** Makes the clip of a key the primary selection (the one the inspector shows). */
  const selectByKey = useCallback(
    (key: SelKey, tl: Pick<NormalizedTimeline, 'tracks'> = normRef.current) => {
      const i = key.indexOf(':');
      const lane = key.slice(0, i) as SelLane;
      const id = key.slice(i + 1);
      setSelMusic(false);
      if (lane === 'fx' || lane === 'obj') {
        setSelFxId(lane === 'fx' ? id : null);
        setSelStageId(lane === 'obj' ? id : null);
        return;
      }
      const tracks = tl.tracks;
      for (let ti = 0; ti < tracks.length; ti++) {
        const ci = tracks[ti]!.clips.findIndex((c) => c.id === id);
        if (ci < 0) continue;
        setSelTrackIdx(ti);
        setSelectedIdx(ci);
        setSelFxId(null);
        setSelStageId(null);
        return;
      }
    },
    [setSelectedIdx]
  );

  /**
   * A press on a timeline clip. Ctrl+click (⌘ on a Mac) adds the clip to the clips chosen together,
   * or takes it out; a plain press on one of them drags them all; any other press leaves the group.
   * Returns true when the press was handled here, so the lane starts no single-clip drag.
   */
  const pickClip = useCallback(
    (e: ReactPointerEvent, key: SelKey): boolean => {
      const cur = multiSelRef.current;
      if (e.ctrlKey || e.metaKey) {
        e.preventDefault();
        const next = new Set(cur);
        const pk = primaryKeyRef.current;
        if (next.size === 0 && pk) next.add(pk);
        if (next.has(key)) next.delete(key);
        else next.add(key);
        if (next.size <= 1) {
          setMultiSel(new Set());
          selectByKey([...next][0] ?? key);
          return true;
        }
        setMultiSel(next);
        // The primary clip always belongs to the group, so Delete or the inspector never act on a clip taken out of it
        selectByKey(next.has(key) ? key : [...next].at(-1)!);
        setStatus({ kind: 'ok', text: t('tl.multiSelected', { n: next.size }) });
        return true;
      }
      if (cur.size > 1 && cur.has(key)) {
        selectByKey(key);
        dragOpRef.current = { kind: 'moveGroup', startX: e.clientX, origin: groupStarts(normRef.current, cur), moved: false };
        return true;
      }
      if (cur.size > 0) setMultiSel(new Set());
      return false;
    },
    [selectByKey, t]
  );

  // Choosing a clip any other way (the stage, the music lane, the inspector) leaves the group.
  // Not during a group drag: the lanes re-sort by start and the primary index may point elsewhere for a moment.
  useEffect(() => {
    if (multiSelRef.current.size === 0 || dragOpRef.current?.kind === 'moveGroup') return;
    if (!primaryKey || !multiSelRef.current.has(primaryKey)) setMultiSel(new Set());
  }, [primaryKey]);

  /** True while a click lands on a clip of the group (the click then neither seeks nor previews a sound). */
  const inGroup = (key: SelKey) => multiSelRef.current.size > 1 && multiSelRef.current.has(key);

  const deleteGroupSel = useCallback(() => {
    const keys = multiSelRef.current;
    // React may run the updater later: the count comes from a throwaway copy of the montage
    const kept = deleteGroup(laneCopy(normRef.current), keys);
    updateTimeline((draft) => {
      deleteGroup(draft, keys);
    });
    setMultiSel(new Set());
    setSelFxId(null);
    setSelStageId(null);
    setSelectedIdx(0);
    const n = keys.size - kept;
    setStatus({ kind: 'ok', text: t(kept > 0 ? 'tl.deletedClipsKept' : 'tl.deletedClips', { n }) });
  }, [setSelectedIdx, t, updateTimeline]);

  const copyGroupSel = useCallback(() => {
    const group = copyGroup(normRef.current, multiSelRef.current);
    if (!group) return;
    const count = group.beats.length + group.fx.length + group.stage.length;
    clipboardRef.current = { kind: 'group', group, count };
    setStatus({ kind: 'ok', text: t('tl.copiedClips', { n: count }) });
  }, [t]);

  /** Pastes a copied group at the playhead; the pasted clips become the new group. */
  const pasteGroupAt = useCallback(
    (group: ClipGroup, at: number) => {
      const suffix = `${Date.now().toString(36)}-${++clipSeqRef.current}`;
      // The id counter restarts on each run: the throwaway run below and the updater (which React
      // may call later, or twice) make the same ids
      const idMaker = () => {
        let n = 0;
        return (lane: SelLane) => `${lane === 'v' ? 'beat' : lane === 'fx' ? 'fx' : 'stage'}-${suffix}-${++n}`;
      };
      const scratch = laneCopy(normRef.current);
      const result = pasteGroup(scratch, group, at, idMaker());
      updateTimeline((draft) => {
        pasteGroup(draft, group, at, idMaker());
      });
      for (const { from, to } of result.beatCopies) {
        const buf = clipAudioRef.current.get(from);
        if (buf) clipAudioRef.current.set(to, buf);
      }
      const keys = new Set(result.keys);
      setMultiSel(keys.size > 1 ? keys : new Set());
      // The pasted clips are not in the montage yet: their place is read in the throwaway copy
      if (result.keys[0]) selectByKey(result.keys[0], scratch);
      setStatus({ kind: 'ok', text: t('tl.pastedClips', { n: result.keys.length }) });
    },
    [clipAudioRef, selectByKey, t, updateTimeline]
  );

  const deleteSelection = useCallback(() => {
    if (multiSelRef.current.size > 1) {
      deleteGroupSel();
      return;
    }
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
  }, [activeTrack.clips.length, deleteGroupSel, safeClipIdx, safeTrackIdx, selectedBeat.id, selectedFx, selectedStage, setSelectedIdx, updateTimeline]);

  /** Generates the lines that have no voice yet, then plays (set once runSpeakAll exists). */
  const speakMissingThenPlayRef = useRef<(() => Promise<void>) | null>(null);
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
        // A line without its voice is spoken first, so Play never runs silent
        if (missingVoices > 0 && speakMissingThenPlayRef.current) {
          setStatus({ kind: 'ok', text: t('tl.voicesMissingNotice', { n: missingVoices }) });
          void speakMissingThenPlayRef.current();
          return;
        }
      }
    }
    setPlaying((p) => !p);
  }, [clipAudioRef, ensureFxPlayer, ensureMusicPlayer, ensureTtsAudioCtx, setTime, stopVoiceSources, t]);

  const copySelection = useCallback((): boolean => {
    if (multiSelRef.current.size > 1) {
      copyGroupSel();
      return true;
    }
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
  }, [copyGroupSel, selMusic, selectedBeat, selectedFx, selectedStage, t]);

  const cutSelection = useCallback(() => {
    if (multiSelRef.current.size > 1) {
      const n = multiSelRef.current.size;
      copyGroupSel();
      deleteGroupSel();
      setStatus({ kind: 'ok', text: t('tl.cutClips', { n }) });
      return;
    }
    if (!copySelection()) return;
    if (!selectedFx && !selectedStage && activeTrack.clips.length <= 1) {
      setStatus({ kind: 'err', text: t('tl.cutLastBlocked') });
      return;
    }
    deleteSelection();
    setStatus({ kind: 'ok', text: t('tl.cutClip') });
  }, [activeTrack.clips.length, copyGroupSel, copySelection, deleteGroupSel, deleteSelection, selectedFx, selectedStage, t]);

  const pasteSelection = useCallback(() => {
    const clip = clipboardRef.current;
    if (!clip) return;
    if (clip.kind === 'group') {
      pasteGroupAt(clip.group, Math.max(0, Math.round(timeRef.current * 10) / 10));
      return;
    }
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
  }, [clipAudioRef, norm.fxClips, norm.stageClips, norm.tracks, pasteGroupAt, safeTrackIdx, selectedBeat, selectedFx, selectedStage, setSelectedIdx, setTime, t, updateTimeline]);

  // Undo history of the montage. Every change is recorded; changes that follow each other within
  // UNDO_GROUP_MS (a caption being typed, a slider being dragged) make one step, and a new click
  // or shortcut always starts a new one (markUndoStep). The editor is mounted per montage, so the
  // history never crosses from one montage to another.
  const undoRef = useRef<{ past: ScenarioTimeline[]; future: ScenarioTimeline[]; last: ScenarioTimeline; at: number; applying: boolean }>({
    past: [],
    future: [],
    last: scenario,
    at: 0,
    applying: false,
  });
  useEffect(() => {
    const h = undoRef.current;
    if (scenario === h.last) return;
    if (h.applying) {
      h.applying = false;
      h.last = scenario;
      return;
    }
    const now = Date.now();
    if (now - h.at > UNDO_GROUP_MS) {
      h.past.push(h.last);
      if (h.past.length > UNDO_LIMIT) h.past.shift();
    }
    h.at = now;
    h.last = scenario;
    h.future = [];
  }, [scenario]);
  const markUndoStep = useCallback(() => {
    undoRef.current.at = 0;
  }, []);
  const [undoCounts, setUndoCounts] = useState({ past: 0, future: 0 });
  useEffect(() => {
    const h = undoRef.current;
    setUndoCounts((c) => (c.past === h.past.length && c.future === h.future.length ? c : { past: h.past.length, future: h.future.length }));
  });
  const undo = useCallback(() => {
    const h = undoRef.current;
    const prev = h.past.pop();
    if (!prev) {
      setStatus({ kind: 'ok', text: t('tl.nothingToUndo') });
      return;
    }
    h.future.push(h.last);
    h.applying = true;
    h.at = 0;
    setScenario(prev);
    setStatus({ kind: 'ok', text: t('tl.undone') });
  }, [setScenario, t]);
  const redo = useCallback(() => {
    const h = undoRef.current;
    const next = h.future.pop();
    if (!next) {
      setStatus({ kind: 'ok', text: t('tl.nothingToRedo') });
      return;
    }
    h.past.push(h.last);
    h.applying = true;
    h.at = 0;
    setScenario(next);
    setStatus({ kind: 'ok', text: t('tl.redone') });
  }, [setScenario, t]);

  /** Ctrl+D: a copy of the selected clip right after it, on the same lane. */
  const duplicateSelection = useCallback(() => {
    if (multiSelRef.current.size > 1) {
      // The copy of the group goes right after the group's last clip ends
      const group = copyGroup(normRef.current, multiSelRef.current);
      if (group) {
        const first = Math.min(...groupStarts(normRef.current, multiSelRef.current).values());
        pasteGroupAt(group, first + group.span);
      }
      return;
    }
    if (selMusic) return;
    if (!selectedFx && !selectedStage) {
      duplicateBeat();
      return;
    }
    const newId = `${selectedFx ? 'fx' : 'stage'}-${Date.now().toString(36)}-${++clipSeqRef.current}`;
    if (selectedFx) {
      const start = selectedFx.start + selectedFx.duration;
      const copy = normalizeFxClip({ ...selectedFx, id: newId, start }, norm.fxClips.length);
      updateTimeline((draft) => {
        draft.fxClips = [...draft.fxClips, copy];
      });
      setSelFxId(newId);
    } else if (selectedStage) {
      const start = selectedStage.start + selectedStage.duration;
      const copy = normalizeStageClip({ ...selectedStage, id: newId, start }, norm.stageClips.length);
      updateTimeline((draft) => {
        draft.stageClips = [...draft.stageClips, copy];
      });
      setSelStageId(newId);
    }
  }, [duplicateBeat, norm.fxClips.length, norm.stageClips.length, pasteGroupAt, selMusic, selectedFx, selectedStage, updateTimeline]);

  /** The Delete key: the clip goes, or the status says why it stays (the last one of a lane). */
  const deleteByKey = useCallback(() => {
    if (multiSelRef.current.size > 1) {
      deleteGroupSel();
      return;
    }
    if (selMusic) return;
    if (!selectedFx && !selectedStage && activeTrack.clips.length <= 1) {
      setStatus({ kind: 'err', text: t('tl.cutLastBlocked') });
      return;
    }
    deleteSelection();
  }, [activeTrack.clips.length, deleteGroupSel, deleteSelection, selMusic, selectedFx, selectedStage, t]);

  // Keyboard shortcuts of the montage (none while a text field, a list or a slider has the keys):
  // Space play/pause · Del/Backspace delete · Ctrl+C/X/V copy, cut, paste · Ctrl+D duplicate ·
  // Ctrl+A every clip · Esc leaves the clips chosen together ·
  // Ctrl+Z undo · Ctrl+Shift+Z or Ctrl+Y redo · S split at the playhead ·
  // ←/→ playhead by 0.1 s (Shift: 1 s) · Home/End start and end
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      // A dialog over the montage keeps its keys
      if (e.target instanceof HTMLElement && e.target.closest('[role="alertdialog"], [role="dialog"], [role="separator"]')) return;
      const mod = e.ctrlKey || e.metaKey;

      // Space plays and pauses unless a text is being typed: a slider, a box or a button just
      // clicked keeps it working (it used to stop after a click on the position or the volume)
      if ((e.code === 'Space' || e.key === ' ') && !isTypingTarget(e.target)) {
        if (mod || e.altKey) return;
        e.preventDefault();
        if (!e.repeat) togglePlayback();
        return;
      }
      if (isTextEditingTarget(e.target)) return;

      if (!mod && !e.altKey) {
        if (e.key === 'Delete' || e.key === 'Backspace') {
          e.preventDefault();
          markUndoStep();
          deleteByKey();
        } else if (e.key.toLowerCase() === 's' && !e.shiftKey) {
          e.preventDefault();
          markUndoStep();
          splitAtPlayhead();
        } else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const step = (e.shiftKey ? 1 : 0.1) * (e.key === 'ArrowLeft' ? -1 : 1);
          seekTime(Math.round((timeRef.current + step) * 10) / 10);
        } else if (e.key === 'Home') {
          e.preventDefault();
          seekTime(0);
        } else if (e.key === 'End') {
          e.preventDefault();
          seekTime(normRef.current.totalDuration);
        } else if (e.key === 'Escape' && multiSelRef.current.size > 0) {
          setMultiSel(new Set());
        }
        return;
      }

      if (!mod || e.altKey) return;
      const k = e.key.toLowerCase();
      const selectedText = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
      if ((k === 'c' || k === 'x') && selectedText) return;

      if (k === 'c') {
        if (copySelection()) e.preventDefault();
      } else if (k === 'x') {
        e.preventDefault();
        markUndoStep();
        cutSelection();
      } else if (k === 'v' && clipboardRef.current) {
        e.preventDefault();
        markUndoStep();
        pasteSelection();
      } else if (k === 'd') {
        e.preventDefault();
        markUndoStep();
        duplicateSelection();
      } else if ((k === 'z' && e.shiftKey) || k === 'y') {
        e.preventDefault();
        redo();
      } else if (k === 'z') {
        e.preventDefault();
        undo();
      } else if (k === 'a') {
        e.preventDefault();
        const keys = allKeys(normRef.current);
        if (keys.length > 1) {
          setMultiSel(new Set(keys));
          if (!keys.includes(primaryKeyRef.current ?? '')) selectByKey(keys[0]!);
          setStatus({ kind: 'ok', text: t('tl.multiSelected', { n: keys.length }) });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [copySelection, cutSelection, deleteByKey, duplicateSelection, markUndoStep, pasteSelection, redo, seekTime, selectByKey, splitAtPlayhead, t, togglePlayback, undo]);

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
  speakMissingThenPlayRef.current = async () => {
    if (synthBusy) return;
    await runSpeakAll(false, true);
    // A first line can time out while the voice itself downloads: one more pass picks it up
    const voiced = normRef.current.tracks.flatMap((tr) => tr.clips).filter((c) => c.caption.trim());
    if (voiced.some((c) => !clipAudioRef.current.has(c.id))) await runSpeakAll(false, true);
    setPlaying(true);
  };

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
    await sheetStore.whenReady(norm.stageClips.map((sc) => sc.prop));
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

  /** Whether the export will carry a sound track (voices, FX, music or the backdrop video's own). */
  const montageHasAudio = (): boolean =>
    norm.tracks.some((tr) => tr.clips.some((c) => clipAudioRef.current.has(c.id))) ||
    (!fxMuted && norm.fxClips.some((f) => !f.muted && (f.volume ?? 0.85) > 0)) ||
    (!norm.music.muted && norm.music.trackId !== 'none' && norm.music.volume > 0.005) ||
    Boolean(backdropVideo);

  const exportScenario = async (settings: ExportSettings) => {
    const mime =
      typeof MediaRecorder === 'undefined' ? null : pickMime(settings.container, (m) => MediaRecorder.isTypeSupported(m));
    if (!mime) {
      setStatus({ kind: 'err', text: t(settings.container === 'mp4' ? 'exp.mp4Unsupported' : 'exp.webmUnsupported') });
      return;
    }
    const { width, height } = exportSize(formatMeta.exportW, formatMeta.exportH, settings.short);
    // H.264 has no alpha: an MP4 gets a black ground where the montage is transparent
    const opaque = settings.container === 'mp4';
    const fileName = exportFileName(norm.title, settings.container);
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
    // Every sprite sheet the montage shows is read before the first frame is drawn
    const sheetsMissing = await sheetStore.whenReady(norm.stageClips.map((sc) => sc.prop));
    if (sheetsMissing.length > 0) setStatus({ kind: 'err', text: t('tl.sheets.missing', { count: sheetsMissing.length }) });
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

    const videoStream = recCanvas.captureStream(settings.fps);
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
        // Same mixer and limiter as the preview, so the file sounds like what was heard
        const voiceBus = createSpeakerGuard(exportAudioCtx, dest);
        voiceBus?.setLevel(norm.mix.voice);
        const fxBus = createSpeakerGuard(exportAudioCtx, dest);
        fxBus?.setLevel(norm.mix.fx);
        const musicBus = createSpeakerGuard(exportAudioCtx, dest);
        for (const item of voicedClips) {
          const src = exportAudioCtx.createBufferSource();
          src.buffer = item.buf;
          src.connect(voiceBus?.input ?? dest);
          src.start(t0 + (item.clip.start ?? 0), 0, item.clip.duration);
        }
        scheduleExportFxAudio(exportAudioCtx, fxBus?.input ?? dest, norm.fxClips, fxMuted);
        if (exportMusicBuf) {
          scheduleExportMusicAudio(exportAudioCtx, musicBus?.input ?? dest, norm, exportMusicBuf);
        }
        combinedTracks.push(...dest.stream.getAudioTracks());
      } catch (err) {
        console.warn('[mascot-studio] WebM audio mux unavailable:', err);
      }
    }

    const stream = new MediaStream(combinedTracks);
    const hasAudioTrack = combinedTracks.some((tr) => tr.kind === 'audio');
    const { bps } = videoBitrate(settings, total, hasAudioTrack);
    let recorder: MediaRecorder;
    try {
      recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: bps, audioBitsPerSecond: AUDIO_BPS });
    } catch (err) {
      if (exportAudioCtx && exportAudioCtx.state !== 'closed') {
        exportAudioCtx.close().catch((closeErr) => console.warn('[mascot-studio] export audio context close failed:', closeErr));
      }
      if (exportVideo) {
        exportVideo.removeAttribute('src');
        exportVideo.load();
      }
      setStatus({ kind: 'err', text: t('export.failed', { error: err instanceof Error ? err.message : String(err) }) });
      return;
    }
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    rig.setEco(false);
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
        if (opaque) {
          rctx.fillStyle = '#000';
          rctx.fillRect(0, 0, width, height);
        } else rctx.clearRect(0, 0, width, height);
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

      const blob = new Blob(chunks, { type: mime.split(';')[0] });
      triggerDownload(blob, fileName);
      setStatus({ kind: 'ok', text: t('export.downloaded', { name: fileName }) });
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
    () => computeStageLayout(norm, currentEval, formatMeta.previewW, formatMeta.previewH, nameOf, (prop) => stagePropLabel(prop, t)),
    [currentEval, formatMeta.previewH, formatMeta.previewW, norm, t]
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

  // The selected clip's travel, drawn on the stage while the montage is stopped
  const showPath = !playing && !selectedFx && !selectedStage && !selMusic && activeTrack.clips.length > 0;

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

  // Right click on a lane: close the gap under the pointer, or every gap of the lane (ripple)
  type GapLane = 'v' | 'fx' | 'obj';
  type LaneMenu = { x: number; y: number; lane: GapLane; trackIdx: number; gap: Gap | null; blocked: boolean; free: Gap[] };
  const [laneMenu, setLaneMenu] = useState<LaneMenu | null>(null);
  const laneMenuRef = useRef<HTMLDivElement>(null);
  const laneClips = useCallback(
    (lane: GapLane, trackIdx: number): Placed[] =>
      lane === 'v' ? (normRef.current.tracks[trackIdx]?.clips ?? []) : lane === 'fx' ? normRef.current.fxClips : normRef.current.stageClips,
    []
  );
  const openLaneMenu = (lane: GapLane, trackIdx: number) => (e: React.MouseEvent<HTMLDivElement>) => {
    e.preventDefault();
    const rect = gridRef.current?.getBoundingClientRect();
    if (!rect) return;
    const at = Math.max(0, (e.clientX - rect.left) / pxRef.current);
    const clips = laneClips(lane, trackIdx);
    const gap = gapAt(clips, at);
    // A character lane moves the others with it: a gap one of them uses cannot close
    const others: Placed[][] =
      lane === 'v'
        ? [...normRef.current.tracks.filter((_, i) => i !== trackIdx).map((tr) => tr.clips), normRef.current.fxClips, normRef.current.stageClips]
        : [];
    setLaneMenu({
      x: e.clientX,
      y: e.clientY,
      lane,
      trackIdx,
      gap,
      blocked: Boolean(gap) && freeGaps([gap!], others).length === 0,
      free: freeGaps(gapsOf(clips), others),
    });
  };
  const closeLaneGaps = useCallback(
    (menu: LaneMenu, all: boolean) => {
      setLaneMenu(null);
      const gaps = all ? menu.free : menu.gap && !menu.blocked ? [menu.gap] : [];
      if (gaps.length === 0) return;
      markUndoStep();
      updateTimeline((draft) => {
        if (menu.lane === 'v') {
          // Everything else follows the character lane (FX, stage objects, the other character
          // tracks), so each keeps its moment against the clips it was placed with
          draft.tracks.forEach((tr) => {
            tr.clips = rippleFollowers(tr.clips, gaps);
          });
          draft.fxClips = rippleFollowers(draft.fxClips, gaps);
          draft.stageClips = rippleFollowers(draft.stageClips, gaps);
        } else if (menu.lane === 'fx') draft.fxClips = rippleFollowers(draft.fxClips, gaps);
        else draft.stageClips = rippleFollowers(draft.stageClips, gaps);
      });
      const len = gaps.reduce((sum, g) => sum + g.end - g.start, 0);
      setStatus({ kind: 'ok', text: t(menu.lane === 'v' ? 'tl.gapClosedSync' : 'tl.gapClosed', { s: len.toFixed(1) }) });
    },
    [markUndoStep, t, updateTimeline]
  );
  useEffect(() => {
    if (!laneMenu) return undefined;
    laneMenuRef.current?.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus();
    const close = () => setLaneMenu(null);
    const onDown = (e: PointerEvent) => {
      if (!laneMenuRef.current?.contains(e.target as Node)) close();
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close();
    };
    window.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('resize', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('resize', close);
      window.removeEventListener('blur', close);
    };
  }, [laneMenu]);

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
            applyMotionPresetToClip(presetOfPayload(payload), trackIdx, targetClip.id);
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
    const items: Array<{ ti: number; ci: number; clip: ScenarioBeat }> = [];
    const seenIds = new Set<string>();
    norm.tracks.forEach((tr, ti) => {
      tr.clips.forEach((c, ci) => {
        if (c.caption.trim()) {
          items.push({ ti, ci, clip: c });
          seenIds.add(c.id);
        }
      });
    });
    activeTrack.clips.forEach((c, ci) => {
      if (!seenIds.has(c.id)) items.push({ ti: safeTrackIdx, ci, clip: c });
    });
    return items.sort((a, b) => (a.clip.start ?? 0) - (b.clip.start ?? 0));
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

  const paletteLabels = (name: string) => paletteLabelsOf(t, name);

  // Small palettes, each opened from its icon on a rail; the set that is open is remembered
  const palettes = usePaletteSet(['cast', 'clip']);
  const beatSelected = !selectedFx && !selectedStage && !selMusic;
  const elementPanels = ELEMENT_PANELS.filter((p) => p.id !== 'sheets' || hasSheetSources);
  const elementRail: RailItem[] = elementPanels.map((p) => ({ id: p.id, title: t(p.key), icon: p.icon, open: palettes.isOpen(p.id) }));
  const propertyRail: RailItem[] = PROPERTY_PANELS.map((p) => ({
    id: p.id,
    title: t(p.key),
    icon: p.icon,
    open: palettes.isOpen(p.id) && (beatSelected || !p.beatOnly),
    disabled: p.beatOnly && !beatSelected,
  }));

  // An open palette docked next to its rail takes that side's room: the stage centres in what is left
  const [palRoom, setPalRoom] = useState<Record<string, PalettePlace & { width: number }>>({});
  const onPalettePlace = useCallback((id: string, p: PalettePlace, width: number) => setPalRoom((r) => ({ ...r, [id]: { ...p, width } })), []);
  const viewerRoom = { left: RAIL_ROOM, right: RAIL_ROOM };
  for (const [id, p] of Object.entries(palRoom)) {
    const panel = PROPERTY_PANELS.find((x) => x.id === id);
    if (!palettes.isOpen(id) || (panel?.beatOnly && !beatSelected)) continue;
    // A palette moved out into the stage floats over it, as the person placed it
    if (p.dx > RAIL_ROOM + 40) continue;
    viewerRoom[p.side] = Math.max(viewerRoom[p.side], p.dx + p.width + 8);
  }

  // The "more" menu closes on a click elsewhere and on Escape
  useEffect(() => {
    if (!moreOpen) return undefined;
    const onDown = (e: PointerEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false);
    };
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('keydown', onKey);
    };
  }, [moreOpen]);

  /**
   * The stage and its controls in full screen. The view first fills the cartridge's window (it
   * always can), then asks for the real full screen, which the host's frame allows
   * (`allow="fullscreen"`); Escape leaves both.
   */
  const toggleFullView = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen().catch((err: unknown) => console.warn('[mascot-studio] full screen not left:', err));
      setFullView(false);
      return;
    }
    if (fullView) {
      setFullView(false);
      return;
    }
    setFullView(true);
    const el = viewerRef.current;
    if (el?.requestFullscreen) el.requestFullscreen().catch((err: unknown) => console.warn('[mascot-studio] full screen refused, the view fills the window:', err));
  }, [fullView]);

  useEffect(() => {
    const onChange = () => {
      if (!document.fullscreenElement) setFullView(false);
    };
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) document.exitFullscreen().catch((err: unknown) => console.warn('[mascot-studio] full screen not left:', err));
    };
  }, []);

  useEffect(() => {
    if (!fullView) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement) setFullView(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fullView]);

  const stopPipStream = useCallback(() => {
    if (pipStreamRef.current) {
      for (const track of pipStreamRef.current.getTracks()) track.stop();
      pipStreamRef.current = null;
    }
    const vid = pipVideoRef.current;
    if (vid) {
      vid.srcObject = null;
      vid.remove();
      pipVideoRef.current = null;
    }
    setPipActive(false);
  }, []);

  const togglePip = useCallback(async () => {
    if (document.pictureInPictureElement) {
      try {
        await document.exitPictureInPicture();
      } catch (err) {
        console.warn('[mascot-studio] PiP exit failed:', err);
      }
      stopPipStream();
      return;
    }
    const canvas = canvasRef.current as (HTMLCanvasElement & { captureStream?: (fps?: number) => MediaStream }) | null;
    if (!canvas || !document.pictureInPictureEnabled || typeof canvas.captureStream !== 'function') {
      setStatus({ kind: 'err', text: t('tl.pipUnsupported') });
      return;
    }
    stopPipStream();
    try {
      const stream = canvas.captureStream(30);
      pipStreamRef.current = stream;
      const vid = document.createElement('video');
      vid.muted = true;
      vid.playsInline = true;
      vid.autoplay = true;
      vid.style.position = 'fixed';
      vid.style.width = '1px';
      vid.style.height = '1px';
      vid.style.opacity = '0';
      vid.style.pointerEvents = 'none';
      vid.srcObject = stream;
      vid.addEventListener('leavepictureinpicture', stopPipStream, { once: true });
      document.body.appendChild(vid);
      pipVideoRef.current = vid;
      await vid.play();
      await vid.requestPictureInPicture();
      setPipActive(true);
    } catch (err) {
      console.warn('[mascot-studio] PiP open failed:', err);
      stopPipStream();
      setStatus({ kind: 'err', text: t('tl.pipFailed') });
    }
  }, [stopPipStream, t]);

  useEffect(() => {
    return () => {
      if (document.pictureInPictureElement && document.pictureInPictureElement === pipVideoRef.current) {
        document.exitPictureInPicture().catch((err: unknown) => console.warn('[mascot-studio] PiP exit on unmount failed:', err));
      }
      stopPipStream();
    };
  }, [stopPipStream]);

  /**
   * The highest the timeline goes: the stage keeps WORK_MIN above it. Read from the shell, which
   * is 0 only without any layout (jsdom); the stage area itself is 0 whenever a saved height
   * is too tall for the window, the very case this clamp is for.
   */
  const dockMax = useCallback(() => {
    const shell = shellRef.current;
    if (!shell || shell.clientHeight === 0) return Number.POSITIVE_INFINITY;
    return Math.max(DOCK_MIN, shell.clientHeight - (barRef.current?.offsetHeight ?? 0) - SPLIT_PX - WORK_MIN);
  }, []);

  const setDock = useCallback(
    (h: number, save: boolean) => {
      const next = Math.round(Math.min(dockMax(), Math.max(DOCK_MIN, h)));
      dockWanted.current = next;
      setDockH(next);
      if (save) writeDockHeight(next);
    },
    [dockMax]
  );

  const onSplitDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    splitDrag.current = { y: e.clientY, h: dockH };
  };
  const onSplitMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = splitDrag.current;
    // Dragging the line down lowers the timeline
    if (d) setDock(d.h - (e.clientY - d.y), false);
  };
  const onSplitUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!splitDrag.current) return;
    splitDrag.current = null;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
    writeDockHeight(dockH);
  };
  const onSplitKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = e.shiftKey ? 64 : 16;
    if (e.key === 'ArrowUp') setDock(dockH + step, true);
    else if (e.key === 'ArrowDown') setDock(dockH - step, true);
    else if (e.key === 'Home') setDock(DOCK_MIN, true);
    else if (e.key === 'End') setDock(dockMax(), true);
    else return;
    e.preventDefault();
  };
  /** A double click folds the timeline down to its toolbar, and a second one brings it back. */
  const toggleDockFold = () => {
    if (dockH > DOCK_MIN + 4) {
      dockUnfolded.current = dockH;
      setDock(DOCK_MIN, true);
    } else {
      setDock(dockUnfolded.current, true);
    }
  };

  // A smaller window, or a height saved in a taller one, never pushes the stage under
  // WORK_MIN (the observer also reports the first size, so the opening is clamped too). A taller
  // window gives the timeline back the height the person chose, up to what fits
  useEffect(() => {
    const shell = shellRef.current;
    if (!shell || typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(() => {
      const max = dockMax();
      setDockH(Math.min(dockWanted.current, max));
    });
    ro.observe(shell);
    return () => ro.disconnect();
  }, [dockMax]);

  return (
    <main
      ref={shellRef}
      className="ms-nle-shell"
      style={{ '--dock-h': `${dockH}px` } as React.CSSProperties}
      onPointerDownCapture={() => {
        // A click starts a new undo step (a drag that follows belongs to it)
        markUndoStep();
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
      <header ref={barRef} className="ms-ws-bar">
        <div className="ms-ws-group ms-ws-left">
          <button
            type="button"
            className="icon-btn"
            title={t('tl.backToDashboard')}
            aria-label={t('tl.backToDashboard')}
            onClick={() => {
              stopEverything();
              onOpenDashboard?.();
            }}
          >
            <IconBack />
          </button>
          <input
            className="ms-ws-title"
            aria-label={t('tl.title')}
            title={t('tl.title')}
            maxLength={80}
            value={scenario.title ?? ''}
            onChange={(e) => {
              const title = e.target.value;
              setScenario((prev) => ({ ...prev, title }));
            }}
          />
        </div>
        <div className="ms-ws-group">
          <div className="segmented" role="group" aria-label={t('tl.format')}>
            {VIDEO_FORMATS.map((fmt) => (
              <button
                key={fmt.id}
                type="button"
                className={`icon-btn${norm.format === fmt.id ? ' on' : ''}`}
                title={fmt.id}
                aria-label={fmt.id}
                aria-pressed={norm.format === fmt.id}
                onClick={() =>
                  updateTimeline((draft) => {
                    draft.format = fmt.id;
                  })
                }
              >
                <FormatGlyph format={fmt.id} />
              </button>
            ))}
          </div>
          <div className="segmented" role="group" aria-label={t('tl.preview')}>
            {(['checker', 'dark', 'white', 'chroma'] as const).map((b) => (
              <button
                key={b}
                type="button"
                className={`icon-btn${bg === b ? ' on' : ''}`}
                title={t(`bg.${b}` as Key)}
                aria-label={t(`bg.${b}` as Key)}
                aria-pressed={bg === b}
                onClick={() => setBg(b)}
              >
                <span className={`ms-swatch bg-${b}`} aria-hidden="true" />
              </button>
            ))}
          </div>
          <select
            className="ms-tl-select ms-ws-backdrop"
            aria-label={t('tl.backdrop')}
            title={t('tl.backdrop')}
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
                {libName(t, 'bg', b.id, b.label)}
              </option>
            ))}
            {onBackdropVideo && <option value={IMPORT_VIDEO}>{`${t('montage.importVideo')}…`}</option>}
          </select>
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
        <div className="ms-ws-group ms-ws-right">
          {captionedCount > 0 && (
            <span className="ms-ws-voices ms-mono" title={t('tl.voicesStatus', { r: voicedReadyCount, n: captionedCount })}>
              <IconMic />
              {voicedReadyCount}/{captionedCount}
            </span>
          )}
          {inHost() && captionedCount > 0 && voicedReadyCount < captionedCount && (
            <button
              type="button"
              className="icon-btn"
              disabled={synthBusy}
              title={synthBusy ? t('tl.generatingVoice') : t('tl.genMissingVoices')}
              aria-label={t('tl.genMissingVoices')}
              onClick={() => void speakMissingClips()}
            >
              <IconSparkle />
            </button>
          )}
          <button type="button" className="primary" disabled={recording} title={t('tl.exportWebm')} aria-label={t('tl.exportWebm')} onClick={() => setExportAsk({ supported: recorderSupport(), hasAudio: montageHasAudio() })}>
            <IconFilm />
            <span>{recording && recProgress ? recProgress : t('tl.exportShort')}</span>
          </button>
          {exportAsk && (
            <ExportDialog
              initial={readExportSettings()}
              aspectW={formatMeta.exportW}
              aspectH={formatMeta.exportH}
              durationSec={norm.totalDuration}
              hasAudio={exportAsk.hasAudio}
              transparent={norm.background === 'transparent' && !backdropVideo}
              supported={exportAsk.supported}
              t={t}
              onCancel={() => setExportAsk(null)}
              onExport={(s) => {
                writeExportSettings(s);
                setExportAsk(null);
                void exportScenario(s);
              }}
            />
          )}
          {loopsOpen && <LoopPicker invoke={hostInvoke} t={t} onPick={applyMusicBytes} onClose={() => setLoopsOpen(false)} />}
          <div className="ms-menu-wrap" ref={moreRef}>
            <button
              type="button"
              className="icon-btn"
              title={t('tl.more')}
              aria-label={t('tl.more')}
              aria-haspopup="menu"
              aria-expanded={moreOpen}
              onClick={() => setMoreOpen((v) => !v)}
            >
              <IconMore />
            </button>
            {moreOpen && (
              <div className="ms-menu" role="menu" onClick={() => setMoreOpen(false)}>
                <button type="button" role="menuitem" onClick={() => void exportBeatPng()}>
                  <IconImage />
                  <span>{t('tl.exportPng')}</span>
                </button>
                <button type="button" role="menuitem" onClick={() => void exportBeatSvg()}>
                  <IconVector />
                  <span>{t('tl.exportSvg')}</span>
                </button>
                <button type="button" role="menuitem" onClick={() => void copySnippet()}>
                  <IconCode />
                  <span>{t('tl.copySnippet')}</span>
                </button>
                <button type="button" role="menuitem" onClick={() => void exportJson()}>
                  <IconSave />
                  <span>{t('tl.exportJson')}</span>
                </button>
                <button type="button" role="menuitem" onClick={() => jsonInputRef.current?.click()}>
                  <IconUpload />
                  <span>{t('tl.importJson')}</span>
                </button>
              </div>
            )}
            <input ref={jsonInputRef} type="file" accept=".json,application/json" hidden onChange={(e) => void importJson(e)} />
          </div>
        </div>
      </header>

      <div className="ms-ws" ref={workRef}>
        <div
          ref={viewerRef}
          className={`ms-viewer fmt-${formatMeta.id.replace(':', '-')}${fullView ? ' full' : ''}`}
          style={{ '--room-l': `${viewerRoom.left}px`, '--room-r': `${viewerRoom.right}px` } as React.CSSProperties}
        >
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
            {showPath && (
              <StagePathOverlay
                beat={selectedBeat}
                width={formatMeta.previewW}
                height={formatMeta.previewH}
                hasCaptions={currentEval.activeActors.some((a) => Boolean(a.beat.caption))}
                labels={{ start: t('tl.pathStart'), end: t('tl.pathEnd') }}
                onDragStart={markUndoStep}
                onPatch={patchBeat}
              />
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

          <div className="ms-transport">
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
              className="icon-btn primary ms-play"
              title={playing ? t('playback.pause') : t('playback.play')}
              aria-label={playing ? t('playback.pause') : t('playback.play')}
              onClick={togglePlayback}
            >
              {playing ? <IconPause /> : <IconPlay />}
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
            <input
              type="range"
              className="ms-scrub"
              min={0}
              max={Math.max(0.1, norm.totalDuration)}
              step={0.01}
              value={Math.min(currentEval.time, norm.totalDuration)}
              aria-label={t('tl.scrub')}
              aria-valuetext={`${fmtTimecode(currentEval.time)} / ${fmtTimecode(norm.totalDuration)}`}
              onChange={(e) => {
                setPlaying(false);
                seekTime(parseFloat(e.target.value) || 0);
              }}
            />
            <span className="ms-nle-timecode">
              {fmtTimecode(currentEval.time)} / {fmtTimecode(norm.totalDuration)}
            </span>
            <button
              type="button"
              className="icon-btn"
              title={fullView ? t('tl.fullscreenExit') : t('tl.fullscreen')}
              aria-label={fullView ? t('tl.fullscreenExit') : t('tl.fullscreen')}
              aria-pressed={fullView}
              onClick={toggleFullView}
            >
              {fullView ? <IconFullscreenExit /> : <IconFullscreen />}
            </button>
            <button
              type="button"
              className={`icon-btn${pipActive ? ' chosen' : ''}`}
              title={pipActive ? t('tl.pipExit') : t('tl.pip')}
              aria-label={pipActive ? t('tl.pipExit') : t('tl.pip')}
              aria-pressed={pipActive}
              onClick={() => void togglePip()}
            >
              <IconPip />
            </button>
            <button
              type="button"
              className="icon-btn"
              title={t('char.eco')}
              aria-label={t('char.eco')}
              aria-pressed={furEco}
              onClick={() => {
                writeFurEco(!furEco);
                setFurEco(!furEco);
              }}
            >
              <IconLeaf />
            </button>
            <AudioMixer
              t={t}
              onChange={setMixLevel}
              tracks={[
                { id: 'voice', label: 'mix.voice', value: norm.mix.voice, max: 1.5 },
                { id: 'fx', label: 'mix.fx', value: norm.mix.fx, max: 1.5 },
                { id: 'music', label: 'mix.music', value: norm.music.volume, max: 1.2 },
              ]}
            />
          </div>
        </div>

        {status && (
          <div className={`ms-status surface ms-ws-toast ${status.kind}`} role={status.kind === 'err' ? 'alert' : 'status'}>
            <span>{status.text}</span>
            {status.kind === 'ok' && status.path && (
              <button
                type="button"
                className="icon-btn"
                title={t('export.reveal')}
                aria-label={t('export.reveal')}
                onClick={() =>
                  void showInFolder(status.path!).catch((err: unknown) => {
                    setStatus({ kind: 'err', text: t('export.failed', { error: err instanceof Error ? err.message : String(err) }) });
                  })
                }
              >
                <IconFolder />
              </button>
            )}
            <button type="button" className="icon-btn" title={t('montage.cancel')} aria-label={t('montage.cancel')} onClick={() => setStatus(null)}>
              <IconClose />
            </button>
          </div>
        )}

        {showCode && (
          <div className="ms-ws-code surface">
            <button type="button" className="icon-btn" title={t('montage.cancel')} aria-label={t('montage.cancel')} onClick={() => setShowCode(false)}>
              <IconClose />
            </button>
            <pre className="ms-code">{snippet}</pre>
          </div>
        )}

        <PaletteRail side="left" label={t('tl.palette.elementsRail')} items={elementRail} onToggle={palettes.toggle} />
        <PaletteRail side="right" label={t('tl.palette.propertiesRail')} items={propertyRail} onToggle={palettes.toggle} />

        {elementPanels.map((panel, index) =>
          palettes.isOpen(panel.id) ? (
            <FloatingPalette
              key={panel.id}
              id={panel.id}
              title={t(panel.key)}
              icon={panel.icon}
              side="left"
              dx={RAIL_ROOM}
              top={RAIL_TOP + index * RAIL_STEP}
              width={panel.width}
              boundsRef={workRef}
              labels={paletteLabels(t(panel.key))}
              onClose={() => palettes.close(panel.id)}
              onPlace={onPalettePlace}
            >
              {panel.id === 'sheets' ? (
                <SheetPalette
                  t={t}
                  state={sheetSources}
                  store={sheetStore}
                  version={sheetVersion}
                  selectedProp={selectedStage?.prop ?? null}
                  onAdd={(prop) => createStagePropClip(prop, timeRef.current)}
                  onRefresh={readSheetSources}
                  onDragPayloadStart={(p) => {
                    dragPayloadRef.current = p;
                    if (!p) setDropHover(null);
                  }}
                />
              ) : (
              <TimelineAssetDrawer
                panel={panel.id}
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
                customMusicName={customMusicName}
                onPreviewSound={togglePreviewSound}
                previewingSound={soundPreview}
                onMusicFile={(file) => void loadCustomMusicFile(file)}
                onOpenLoops={inHost() ? () => setLoopsOpen(true) : undefined}
                onDragPayloadStart={(p) => {
                  dragPayloadRef.current = p;
                  if (!p) setDropHover(null);
                }}
              />
              )}
              {panel.id === 'hand' && (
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
              )}
            </FloatingPalette>
          ) : null
        )}

        {PROPERTY_PANELS.map((panel, index) =>
          palettes.isOpen(panel.id) && (beatSelected || !panel.beatOnly) ? (
            <FloatingPalette
              key={panel.id}
              id={panel.id}
              title={t(panel.key)}
              icon={panel.icon}
              side="right"
              dx={RAIL_ROOM}
              top={RAIL_TOP + index * RAIL_STEP}
              width={panel.width}
              boundsRef={workRef}
              labels={paletteLabels(t(panel.key))}
              onClose={() => palettes.close(panel.id)}
              onPlace={onPalettePlace}
            >
              {panel.id === 'clip' &&
                (selectedFx ? (
            <section>
              <div className="ms-sec-head">
                <h2>{t('tl.fxTrack')}</h2>
                <span className="ms-mono">{libName(t, 'fx', selectedFx.fx)}</span>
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
                    {libName(t, 'fx', fxMeta.id, fxMeta.label)}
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
                <span className="ms-mono">{stagePropLabel(selectedStage.prop, t)}</span>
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
                    label={libName(t, 'stage', spMeta.id, spMeta.label)}
                    selected={selectedStage.prop === spMeta.id}
                    onClick={() => patchSelectedStage({ prop: spMeta.id })}
                  />
                ))}
              </div>

              {(() => {
                // An object that shows a word (the human cursor's badge) takes the montage's own
                const defaultWord = STAGE_PROPS.find((p) => p.id === selectedStage.prop)?.word;
                if (!defaultWord) return null;
                return (
                  <label className="ms-tl-field" style={{ marginTop: 8 }}>
                    {t('tl.stageWord')}
                    <input
                      type="text"
                      maxLength={STAGE_WORD_MAX}
                      value={selectedStage.word ?? ''}
                      placeholder={defaultWord}
                      onChange={(e) => patchSelectedStage({ word: e.target.value })}
                    />
                  </label>
                );
              })()}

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
                    title={libName(t, 'mood', mMeta.id, mMeta.mood)}
                    onClick={() => {
                      patchMusic({ trackId: mMeta.id, muted: false });
                      if (mMeta.id === 'none') {
                        musicPlayerRef.current?.stop();
                      } else {
                        void ensureMusicPlayer().preview(mMeta.id, norm.music.volume);
                      }
                    }}
                  >
                    {libName(t, 'music', mMeta.id, mMeta.label)}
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
                <label className="ms-nle-file-btn ms-icon-only" title={t('tl.musicFromDisk')} aria-label={t('tl.musicFromDisk')}>
                  <IconFolder />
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
                {inHost() && (
                  <button
                    type="button"
                    className="ms-nle-file-btn ms-icon-only"
                    title={t('tl.musicMyLoops')}
                    aria-label={t('tl.musicMyLoops')}
                    onClick={() => setLoopsOpen(true)}
                  >
                    <IconLoop />
                  </button>
                )}
              </div>
            </section>
                ) : (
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
                      className="icon-btn"
                      disabled={synthBusy}
                      title={synthBusy ? t('tl.generatingVoice') : t('tl.genVoice')}
                      aria-label={t('tl.genVoice')}
                      onClick={() => void speakSelectedClip()}
                    >
                      <IconMic />
                    </button>
                  </div>
                </label>
                {/* A line typed or a trim can break the clip's gesture: said where it happens */}
                {selectedIsFur && <GestureIssueNotes clip={selectedBeat} goesOn={selectedGoesOn} twice={selectedPlaysTwice} t={t} />}

              </section>
                ))}
              {panel.id === 'voice' && (
                <section>
                <label className="ms-tl-field">
                  {t('tl.voiceText', { name: selectedCharName })}
                  <div className="ms-tl-voice-row">
                    <input
                      type="text"
                      maxLength={120}
                      value={selectedBeat.caption}
                      placeholder={t('tl.captionPlaceholder')}
                      onChange={(e) => patchBeat({ caption: e.target.value })}
                    />
                    <button
                      type="button"
                      className="icon-btn"
                      disabled={synthBusy}
                      title={synthBusy ? t('tl.generatingVoice') : t('tl.genVoice')}
                      aria-label={t('tl.genVoice')}
                      onClick={() => void speakSelectedClip()}
                    >
                      <IconMic />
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

                </section>
              )}
              {panel.id === 'position' && (
                <>
                <section className="ms-move-rows">
                  {(
                    [
                      {
                        kind: 'path',
                        title: t('tl.pathTitle'),
                        tiles: PATH_TILES,
                        current: beatStaysPut(selectedBeat) ? 'stay' : (selectedBeat.moveStyle ?? 'smooth'),
                        pick: (id: string) =>
                          patchBeat(
                            id === 'stay'
                              ? { toX: selectedBeat.offsetX, toY: selectedBeat.offsetY }
                              : travelPatch(selectedBeat, id as MoveStyleId)
                          ),
                      },
                      {
                        kind: 'entrance',
                        title: t('tl.entranceTitle'),
                        tiles: ENTRANCE_TILES,
                        current: selectedBeat.entrance,
                        pick: (id: string) => patchBeat({ entrance: id }),
                      },
                      {
                        kind: 'exit',
                        title: t('tl.exitTitle'),
                        tiles: EXIT_TILES,
                        current: selectedBeat.exit ?? 'none',
                        pick: (id: string) => patchBeat({ exit: id }),
                      },
                    ] as Array<{ kind: MotionGlyphKind; title: string; tiles: Array<{ id: string; labelKey: Key }>; current: string; pick: (id: string) => void }>
                  ).map((row) => (
                    <div key={row.kind} className="ms-move-row" role="group" aria-label={row.title}>
                      <span className="ms-drawer-sublabel">{row.title}</span>
                      <div className="ms-move-tiles">
                        {row.tiles.map((tile) => (
                          <button
                            key={tile.id}
                            type="button"
                            className={`ms-move-tile${row.current === tile.id ? ' chosen' : ''}`}
                            aria-pressed={row.current === tile.id}
                            aria-label={t(tile.labelKey)}
                            title={t(tile.labelKey)}
                            onClick={() => {
                              markUndoStep();
                              row.pick(tile.id);
                            }}
                          >
                            <MotionGlyph kind={row.kind} id={tile.id} size={30} />
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  {selectedIsFur && (
                    <GesturePicker
                      clip={selectedBeat}
                      goesOn={selectedGoesOn}
                      twice={selectedPlaysTwice}
                      t={t}
                      onPatch={(patch, step) => {
                        if (step) markUndoStep();
                        patchBeat(patch);
                      }}
                    />
                  )}
                </section>
                <section>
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
                </div>

                </section>
                  <section>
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
                </>
              )}
              {panel.id === 'look' && (
                <>
              {selectedFurCast && (
              <section>
                <div className="ms-sec-head">
                  <h2>{t('node.lights')}</h2>
                  {selectedBeat.lights && (
                    <button
                      type="button"
                      className="icon-btn"
                      title={t('lights.fromSheet')}
                      aria-label={t('lights.fromSheet')}
                      onClick={() => patchBeat({ lights: undefined })}
                    >
                      <IconUndo />
                    </button>
                  )}
                </div>
                <LightsEditor
                  cfg={clipFur(selectedFurCast, selectedBeat.lights)}
                  onChange={(patch) =>
                    patchBeat({ lights: { ...lightKeysOf(clipFur(selectedFurCast, selectedBeat.lights)), ...patch } })
                  }
                  t={t}
                />
              </section>
              )}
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
                      {libName(t, 'style', s.id, s.label)}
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
                      {libName(t, 'exp', ex.id, ex.label)}
                    </button>
                  ))}
                </div>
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
                      {libName(t, 'theme', id, THEMES[id]?.label)}
                    </button>
                  ))}
                </div>
              </section>
                </>
              )}
            </FloatingPalette>
          ) : null
        )}
      </div>

      <div
        className="ms-splitter"
        role="separator"
        aria-orientation="horizontal"
        aria-label={t('tl.resizeTimeline')}
        title={t('tl.resizeTimeline')}
        aria-valuemin={DOCK_MIN}
        aria-valuenow={Math.round(dockH)}
        tabIndex={0}
        onPointerDown={onSplitDown}
        onPointerMove={onSplitMove}
        onPointerUp={onSplitUp}
        onPointerCancel={onSplitUp}
        onKeyDown={onSplitKey}
        onDoubleClick={toggleDockFold}
      >
        <span aria-hidden="true" />
      </div>

      <section className="ms-nle-dock surface" aria-label={t('tabs.timeline')}>
        <div className="ms-nle-toolbar">
          <div className="ms-nle-tools-left">
            <button type="button" className="icon-btn primary" title={t('tl.addBeat')} aria-label={t('tl.addBeat')} onClick={() => appendBeatFrom(selectedBeat, safeTrackIdx)}>
              <IconBeatAdd />
            </button>
            <button
              type="button"
              className="icon-btn"
              title={t('tl.captureStudio')}
              aria-label={t('tl.captureStudio')}
              onClick={() => {
                appendBeatFrom(studioSpec, safeTrackIdx);
                setStatus({ kind: 'ok', text: t('tl.addedBeat') });
              }}
            >
              <IconCamera />
            </button>
            <button type="button" className="icon-btn" title={t('tl.addTrack')} aria-label={t('tl.addTrack')} onClick={addActorTrack}>
              <IconTrackAdd />
            </button>
            <span className="ms-nle-sep" />
            <FxPicker effects={FX_EFFECTS} t={t} onPick={(fxId) => createFxClip(fxId, timeRef.current)} />
            <button type="button" className="icon-btn" title={t('tl.addStageProp')} aria-label={t('tl.addStageProp')} onClick={addStagePropAtPlayhead}>
              <IconBox />
            </button>
            <span className="ms-nle-sep" />
            <button type="button" className="icon-btn" title={withKey(t('tl.split'), 'S')} aria-label={t('tl.split')} onClick={splitAtPlayhead}>
              <IconScissors />
            </button>
            <button type="button" className="icon-btn" title={withKey(t('tl.duplicate'), kbd('Ctrl+D'))} aria-label={t('tl.duplicate')} onClick={duplicateSelection}>
              <IconCopy />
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
              title={withKey(t('tl.delete'), t('key.del'))}
              aria-label={t('tl.delete')}
              disabled={multiSel.size <= 1 && !selectedFx && !selectedStage && activeTrack.clips.length <= 1}
              onClick={deleteSelection}
            >
              <IconTrash />
            </button>
            <span className="ms-nle-sep" />
            <button type="button" className="icon-btn" title={withKey(t('tl.undo'), kbd('Ctrl+Z'))} aria-label={t('tl.undo')} disabled={undoCounts.past === 0} onClick={undo}>
              <IconUndo />
            </button>
            <button type="button" className="icon-btn" title={withKey(t('tl.redo'), kbd('Ctrl+Y'))} aria-label={t('tl.redo')} disabled={undoCounts.future === 0} onClick={redo}>
              <IconRedo />
            </button>
          </div>

          <div className="ms-nle-tools-right">
            <button type="button" className="icon-btn" title={t('tl.zoomOut')} aria-label={t('tl.zoomOut')} onClick={() => zoomStep(1 / 1.25)}>
              <IconZoomOut />
            </button>
            <input
              type="range"
              className="ms-zoom"
              min={25}
              max={240}
              step={5}
              value={pxPerSec}
              aria-label={t('tl.zoom')}
              aria-valuetext={`${pxPerSec}px/s`}
              title={`${pxPerSec}px/s`}
              onChange={(e) => setPxPerSec(parseInt(e.target.value, 10) || 95)}
            />
            <button type="button" className="icon-btn" title={t('tl.zoomIn')} aria-label={t('tl.zoomIn')} onClick={() => zoomStep(1.25)}>
              <IconZoomIn />
            </button>
            <button type="button" className="icon-btn" title={t('tl.zoomFit')} aria-label={t('tl.zoomFit')} onClick={fitTimelineZoom}>
              <IconFit />
            </button>
          </div>
        </div>

        <div
          className="ms-nle-tracks"
          // The ruler and its corner follow the lanes scrolled down: they stay on top, still draggable
          onScroll={(e) => e.currentTarget.style.setProperty('--nle-sy', `${e.currentTarget.scrollTop}px`)}
        >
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
              <label className="ms-nle-head-btn ms-nle-music-src" title={t('tl.musicFromDisk')} aria-label={t('tl.musicFromDisk')}>
                <IconFolder />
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
              {inHost() && (
                <button
                  type="button"
                  className="ms-nle-head-btn ms-nle-music-src"
                  title={t('tl.musicMyLoops')}
                  aria-label={t('tl.musicMyLoops')}
                  onClick={() => setLoopsOpen(true)}
                >
                  <IconLoop />
                </button>
              )}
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
                    onContextMenu={openLaneMenu('v', ti)}
                  >
                    {tr.clips.map((b, ci) => {
                      const left = (b.start ?? 0) * pxPerSec;
                      const width = Math.max(24, b.duration * pxPerSec - 2);
                      const clipName = nameOf(b.mascot);
                      const isSel =
                        multiSel.size > 0
                          ? multiSel.has(selKey('v', b.id))
                          : !selFxId && !selStageId && !selMusic && ti === safeTrackIdx && ci === safeClipIdx;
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
                                applyMotionPresetToClip(presetOfPayload(payload), ti, b.id);
                              }
                            }
                          }}
                          onPointerDown={(e) => {
                            if ((e.target as HTMLElement).classList.contains('ms-nle-trim')) return;
                            if (pickClip(e, selKey('v', b.id))) return;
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
                          onClick={(e) => {
                            if (e.ctrlKey || e.metaKey || inGroup(selKey('v', b.id))) return;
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
                            {libName(t, 'face', b.expression)} · {b.duration.toFixed(1)}s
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
                onContextMenu={openLaneMenu('fx', 0)}
              >
                {norm.fxClips.map((fx) => {
                  const meta = FX_EFFECTS.find((x) => x.id === fx.fx);
                  const isSel = multiSel.size > 0 ? multiSel.has(selKey('fx', fx.id)) : selFxId === fx.id;
                  return (
                    <div
                      key={fx.id}
                      role="button"
                      tabIndex={0}
                      className={`ms-nle-fx-clip${isSel ? ' selected' : ''}${fx.muted || fxMuted ? ' muted' : ''}`}
                      style={{ left: fx.start * pxPerSec, width: Math.max(36, fx.duration * pxPerSec - 2) }}
                      onPointerDown={(e) => {
                        if ((e.target as HTMLElement).classList.contains('ms-nle-fx-trim')) return;
                        if (pickClip(e, selKey('fx', fx.id))) return;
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
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey || inGroup(selKey('fx', fx.id))) return;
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
                        {libName(t, 'fx', fx.fx, meta?.label)} · {fx.duration.toFixed(1)}s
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
                onContextMenu={openLaneMenu('obj', 0)}
              >
                {norm.stageClips.map((sc) => {
                  const isSel = multiSel.size > 0 ? multiSel.has(selKey('obj', sc.id)) : selStageId === sc.id;
                  return (
                    <div
                      key={sc.id}
                      role="button"
                      tabIndex={0}
                      className={`ms-nle-obj-clip${isSel ? ' selected' : ''}`}
                      style={{ left: sc.start * pxPerSec, width: Math.max(36, sc.duration * pxPerSec - 2) }}
                      onPointerDown={(e) => {
                        if ((e.target as HTMLElement).classList.contains('ms-nle-obj-trim')) return;
                        if (pickClip(e, selKey('obj', sc.id))) return;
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
                      onClick={(e) => {
                        if (e.ctrlKey || e.metaKey || inGroup(selKey('obj', sc.id))) return;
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
                        {stagePropLabel(sc.prop, t)} · {sc.duration.toFixed(1)}s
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
                      palettes.open('clip');
                      requestAnimationFrame(() => {
                        captionInputRef.current?.focus();
                        captionInputRef.current?.select();
                      });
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
                        ? `${libName(t, 'music', m.trackId, meta?.label)}${meta?.bpm ? ` · ${t('tl.musicBpm', { bpm: meta.bpm })}` : ''}`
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
      {laneMenu &&
        createPortal(
          <div
            ref={laneMenuRef}
            className="ms-menu ms-lane-menu"
            role="menu"
            aria-label={t('tl.gapMenu')}
            style={{ left: Math.min(laneMenu.x, window.innerWidth - 260), top: Math.min(laneMenu.y, window.innerHeight - 90) }}
          >
            <button type="button" role="menuitem" disabled={!laneMenu.gap || laneMenu.blocked} onClick={() => closeLaneGaps(laneMenu, false)}>
              <IconCloseGap />
              <span>
                {laneMenu.blocked
                  ? t('tl.closeGapBlocked')
                  : laneMenu.gap
                    ? t('tl.closeGapLen', { s: (laneMenu.gap.end - laneMenu.gap.start).toFixed(1) })
                    : t('tl.closeGap')}
              </span>
            </button>
            <button type="button" role="menuitem" disabled={laneMenu.free.length === 0} onClick={() => closeLaneGaps(laneMenu, true)}>
              <IconCloseGap />
              <span>{t('tl.closeAllGaps')}</span>
            </button>
          </div>,
          document.body
        )}
    </main>
  );
}
