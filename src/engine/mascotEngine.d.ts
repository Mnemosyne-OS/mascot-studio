declare module '@mascot-engine' {
  export interface MascotMeta {
    id: string;
    name: string;
    role: string;
    tagline: string;
    badge: string;
    family?: 'kawaii' | 'cli' | 'human';
  }

  export interface StyleMeta {
    id: string;
    label: string;
    hint: string;
  }

  export interface ExpressionMeta {
    id: string;
    label: string;
    category: 'emotion' | 'explain' | 'gag' | 'voice';
    hint: string;
  }

  export interface PropMeta {
    id: string;
    label: string;
    category: string;
  }

  export interface StagePropMeta {
    id: string;
    label: string;
    defaultDuration: number;
    defaultX: number;
    defaultY: number;
    /** The word the object shows when its clip names none (only objects that show one). */
    word?: string;
  }

  export interface StageClip {
    id: string;
    prop: string;
    start: number;
    duration: number;
    end?: number;
    x: number;
    y: number;
    toX?: number;
    toY?: number;
    scale: number;
    entrance?: string;
    flipX?: boolean;
    behindActors?: boolean;
    shadow?: boolean;
    /** The word written on the object (the human cursor's badge), at most STAGE_WORD_MAX characters. */
    word?: string;
  }

  export interface EntranceMeta {
    id: string;
    label: string;
  }

  export interface PresetMeta {
    id: string;
    title: string;
    mascot: string;
    style?: string;
    expression: string;
    prop: string;
    theme: string;
    entrance: string;
    signText: string;
  }

  export interface MascotSpec {
    mascot?: string;
    style?: string;
    expression?: string;
    prop?: string;
    theme?: string;
    entrance?: string;
    entranceDuration?: number;
    /** How it leaves at the end of its clip (EXITS), and the seconds left in the clip. */
    exit?: string;
    exitIn?: number;
    exitDuration?: number;
    signText?: string;
    stickerOutline?: boolean;
    flipX?: boolean;
    /** The clip's own facing, when a walk mirrored the mascot toward its path (flipX then gives the path's way). */
    restFlipX?: boolean;
    shadow?: boolean;
    lookX?: number;
    lookY?: number;
    speechRms?: number;
    autoTalk?: boolean;
    walkBobY?: number;
    walkRot?: number;
    /** Sideways path: -1 left, 1 right, and how much of the path is done (0 -> 1). */
    travelDir?: number;
    travelU?: number;
    /** The clip's one-shot body move and when it starts, in seconds into the clip. */
    gesture?: string;
    gestureAt?: number;
    /** The clip's own lights for a fur character (`l<n>x/y/b/c/p`), laid over its sheet's. */
    lights?: Record<string, string | number>;
    x?: number;
    y?: number;
    size?: number;
  }

  export interface ComputedPose {
    mascot: string;
    style: string;
    expression: string;
    prop: string;
    time: number;
    talk: number;
    blink: number;
    bobY: number;
    squashX: number;
    squashY: number;
    dx: number;
    dy: number;
    rot: number;
    alpha: number;
    puff: number;
    lookX: number;
    lookY: number;
    flipX: boolean;
    signText: string;
    stickerOutline: boolean;
    theme: string;
  }

  export interface ThemeEntry {
    id: string;
    label: string;
    ink: string;
    blush: string;
    stickerBorder: string;
    signBg: string;
    signBorder: string;
    signText: string;
  }

  export const MASCOTS: MascotMeta[];
  export const STYLES: StyleMeta[];
  export const EXPRESSIONS: ExpressionMeta[];
  export const PROPS: PropMeta[];
  export const STAGE_PROPS: StagePropMeta[];
  export const STAGE_WORD_MAX: number;
  export const STAGE_PROP_IDS: string[];
  export const ENTRANCES: EntranceMeta[];
  /** How a character leaves at the end of its clip. */
  export const EXITS: EntranceMeta[];
  export const PRESETS: PresetMeta[];
  export const MASCOT_IDS: string[];
  export const STYLE_IDS: string[];
  export const EXPRESSION_IDS: string[];
  export const PROP_IDS: string[];
  export const ENTRANCE_IDS: string[];
  export const EXIT_IDS: string[];
  export const THEME_IDS: string[];
  export const THEMES: Record<string, ThemeEntry>;

  export interface BackgroundMeta {
    id: string;
    label: string;
  }

  export interface FxMeta {
    id: string;
    label: string;
    accent: string;
    defaultDuration: number;
  }

  export interface ScenarioBeat {
    id: string;
    duration: number;
    mascot: string;
    style: string;
    expression: string;
    prop: string;
    theme: string;
    entrance: string;
    /** How the character leaves in the clip's last moment ('none' by default). */
    exit?: string;
    signText: string;
    caption: string;
    stickerOutline: boolean;
    flipX: boolean;
    shadow: boolean;
    autoTalk: boolean;
    scale: number;
    offsetX: number;
    offsetY: number;
    toX?: number;
    toY?: number;
    toScale?: number;
    moveStyle?: 'smooth' | 'waddle' | 'hop' | 'dash';
    /** A one-shot move of the character's own body (a 3D actor's jump, spin, dance…). */
    gesture?: string;
    /** When the gesture starts, in seconds into the clip; below 0 it started before (the second half of a cut). */
    gestureAt?: number;
    /** The clip's own lights for a fur character (`l<n>x/y/b/c/p`), laid over its sheet's. */
    lights?: Record<string, string | number>;
    start?: number;
    end?: number;
    voiceAudioUrl?: string;
    voiceEnvelope?: number[];
    voiceDuration?: number;
  }

  export interface ActorTrack {
    id: string;
    name: string;
    voiceEngine?: string;
    voiceId?: string;
    clips: ScenarioBeat[];
  }

  export interface FxClip {
    id: string;
    fx: string;
    start: number;
    duration: number;
    end?: number;
    muted?: boolean;
    volume?: number;
  }

  export interface MusicTrackConfig {
    trackId?: string;
    volume?: number;
    duckUnderVoice?: boolean;
    muted?: boolean;
  }

  export interface MusicTrackMeta {
    id: string;
    label: string;
    bpm: number;
    mood: string;
    url: string;
  }

  export type VideoFormatId = '16:9' | '9:16' | '1:1';

  export interface VideoFormatMeta {
    id: VideoFormatId;
    label: string;
    previewW: number;
    previewH: number;
    exportW: number;
    exportH: number;
  }

  export interface ScenarioTimeline {
    version?: number;
    id?: string;
    title: string;
    loop: boolean;
    format?: VideoFormatId;
    background?: string;
    tracks?: ActorTrack[];
    fxClips?: FxClip[];
    stageClips?: StageClip[];
    music?: MusicTrackConfig;
    mix?: Partial<MontageMix>;
    beats?: ScenarioBeat[];
    totalDuration?: number;
  }

  export interface ActiveActorEval {
    trackIndex: number;
    trackId: string;
    clipIndex: number;
    beatIndex: number;
    beat: ScenarioBeat;
    clip: ScenarioBeat;
    localT: number;
    progress: number;
    offsetX: number;
    offsetY: number;
    scale: number;
    bubbleScale: number;
    spec: MascotSpec;
  }

  export interface ActiveFxEval extends FxClip {
    localT: number;
  }

  export interface NormalizedTimeline {
    version: number;
    title: string;
    loop: boolean;
    format: VideoFormatId;
    background: string;
    tracks: ActorTrack[];
    fxClips: FxClip[];
    stageClips: StageClip[];
    music: Required<MusicTrackConfig>;
    mix: MontageMix;
    beats: Array<ScenarioBeat & { start: number; end: number }>;
    totalDuration: number;
  }

  export interface TimelineEvaluation {
    timeline: NormalizedTimeline;
    time: number;
    totalDuration: number;
    activeActors: ActiveActorEval[];
    activeFx: ActiveFxEval[];
    beatIndex: number;
    beat: ScenarioBeat;
    localT: number;
    progress: number;
    offsetX: number;
    offsetY: number;
    scale: number;
    bubbleScale: number;
    spec: MascotSpec;
  }

  export function drawSceneBackground(
    ctx: CanvasRenderingContext2D,
    backgroundId?: string,
    t?: number,
    width?: number,
    height?: number
  ): void;
  /** Draws the backdrop cropped to the frame (16:9 cover box, centred), never stretched. */
  export function drawSceneBackgroundCropped(
    ctx: CanvasRenderingContext2D,
    backgroundId?: string,
    t?: number,
    width?: number,
    height?: number
  ): void;
  export function decorCoverBox(width: number, height: number, aspect?: number): { x: number; y: number; w: number; h: number };
  export const DECOR_ASPECT: number;
  export const BACKGROUNDS: BackgroundMeta[];
  export const BACKGROUND_IDS: string[];
  export const FX_EFFECTS: FxMeta[];
  export const FX_IDS: string[];
  export const VIDEO_FORMATS: VideoFormatMeta[];
  export const VIDEO_FORMAT_IDS: VideoFormatId[];
  export function getVideoFormatMeta(formatId?: string): VideoFormatMeta;
  export const SCENARIO_PRESETS: ScenarioTimeline[];
  /** How a clip's character travels to (toX, toY); anything else is read as 'smooth'. */
  export const MOVE_STYLE_IDS: Array<NonNullable<ScenarioBeat['moveStyle']>>;

  export function defaultStyleForMascot(mascotId: string): string;
  export function normalizeBeat(raw?: Partial<ScenarioBeat>, idx?: number, fallbackStart?: number): ScenarioBeat;
  export function normalizeFxClip(raw?: Partial<FxClip>, idx?: number): FxClip;
  export function normalizeStageClip(raw?: Partial<StageClip>, idx?: number): StageClip;
  export function drawStageProp(ctx: CanvasRenderingContext2D, stageClip: StageClip & { localT?: number }, width?: number, height?: number): void;
  /** Where a stage object stands at its `localT`; `unit` is the px of one unit of its drawing space. */
  export interface StagePropPose {
    localT: number;
    cx: number;
    cy: number;
    unit: number;
    flip: boolean;
    rot: number;
    sx: number;
    sy: number;
    alpha: number;
  }
  export function stagePropPose(stageClip: StageClip & { localT?: number }, width?: number, height?: number): StagePropPose;
  /** The vector mascots' signboard on its own: `(x, y)` holds the stick, `unit` = size / 400 px. */
  export function drawSignboard(
    ctx: CanvasRenderingContext2D,
    opts?: { x?: number; y?: number; unit?: number; scale?: number; text?: string; mirrored?: boolean; themeId?: string }
  ): void;
  export function normalizeTimeline(
    input?: Partial<ScenarioTimeline> | Partial<ScenarioBeat>[]
  ): NormalizedTimeline;
  export function splitTimelineBeatAt(
    input: Partial<ScenarioTimeline> | Partial<ScenarioBeat>[],
    t?: number,
    trackIdx?: number
  ): { timeline: NormalizedTimeline; splitBeatIndex: number } | null;
  export function evaluateScene(
    timeline: Partial<ScenarioTimeline> | Partial<ScenarioBeat>[],
    t?: number,
    opts?: { loop?: boolean; lookX?: number; lookY?: number; speechRms?: number | null }
  ): TimelineEvaluation;
  export const evaluateTimeline: typeof evaluateScene;
  export function drawScenarioFrame(
    ctx: CanvasRenderingContext2D,
    timeline: Partial<ScenarioTimeline> | Partial<ScenarioBeat>[],
    t?: number,
    opts?: {
      width?: number;
      height?: number;
      loop?: boolean;
      lookX?: number;
      lookY?: number;
      speechRms?: number | null;
      /** Draws an actor itself; true when drawn, false to let the library draw it. */
      drawActor?: (ctx: CanvasRenderingContext2D, spec: MascotSpec, localT: number) => boolean;
      /** Draws the backdrop itself (an imported video); true when drawn. */
      drawBackdrop?: (ctx: CanvasRenderingContext2D, width: number, height: number, t: number) => boolean;
      /** Draws a stage object itself (a sprite sheet); true when drawn, false to let the library draw it. */
      drawStageProp?: (ctx: CanvasRenderingContext2D, stageClip: StageClip & { localT: number }, width: number, height: number) => boolean;
    }
  ): TimelineEvaluation;
  export function serializeTimelineJson(timeline: Partial<ScenarioTimeline> | Partial<ScenarioBeat>[]): string;
  export function parseTimelineJson(rawText: string): ReturnType<typeof normalizeTimeline>;
  export function serializeScenarioSnippet(timeline: Partial<ScenarioTimeline> | Partial<ScenarioBeat>[]): string;

  export function computePose(spec?: MascotSpec, t?: number): ComputedPose;
  /** An entrance or exit as an offset, in the mascot's 400-unit space. */
  export interface MotionOffset {
    dx: number;
    dy: number;
    sx: number;
    sy: number;
    alpha: number;
    rot: number;
    puff: number;
    /** A turning entrance or exit: the turn about the vertical axis (radians) a 3D actor plays. */
    yaw?: number;
  }
  export function computeEntrance(entrance?: string, t?: number, duration?: number): MotionOffset;
  export function computeExit(exit?: string, remaining?: number, duration?: number): MotionOffset;
  /**
   * How long an entrance or an exit plays when its clip gives no duration (a clip never does):
   * 0.8 s for fromBack and toBack, 0.7 s for spinIn and spinOut, 0.45 s for the others, `none` included.
   */
  export function motionSpan(id?: string, duration?: number): number;
  export function drawMascot(ctx: CanvasRenderingContext2D, spec?: MascotSpec, t?: number): ComputedPose;
  export function renderMascotSvg(
    spec?: MascotSpec,
    t?: number,
    opts?: { width?: number; height?: number; background?: string }
  ): string;

  export const SFX_ASSET_IDS: string[];
  export const MUSIC_TRACKS: MusicTrackMeta[];
  export const MUSIC_TRACK_IDS: string[];
  export function normalizeMusicTrack(raw?: Partial<MusicTrackConfig>): Required<MusicTrackConfig>;
  /** Track levels of a montage, before each clip's own volume: 0 to 1.5, 1 = as recorded. */
  export interface MontageMix {
    voice: number;
    fx: number;
  }
  export const DEFAULT_MIX: Readonly<MontageMix>;
  export function normalizeMix(raw?: Partial<MontageMix>): MontageMix;
  /** A level bus ending in a limiter, so nothing reaches the speakers at full scale. */
  export function createSpeakerGuard(
    audioCtx: BaseAudioContext,
    destination?: AudioNode
  ): { input: GainNode; setLevel: (level: number) => void } | null;
  export function extractAudioPeaks(audioBuffer: AudioBuffer, buckets?: number): number[];
  export function preloadMusicTrack(
    audioCtx: AudioContext,
    trackId: string,
    basePath?: string
  ): Promise<{ buffer: AudioBuffer; peaks: number[] } | null>;
  export function scheduleExportMusicAudio(
    exportAudioCtx: AudioContext,
    destination: AudioNode,
    timeline: Partial<ScenarioTimeline>,
    musicBuffer: AudioBuffer | null
  ): boolean;
  export function createMusicPlayer(): {
    unlock: () => AudioContext | null;
    stop: () => void;
    loadTrack: (trackId: string) => Promise<{ buffer: AudioBuffer; peaks: number[] } | null>;
    setCustomBuffer: (buf: AudioBuffer | null) => void;
    getCustomBuffer: () => AudioBuffer | null;
    sync: (
      rawMusic: Partial<MusicTrackConfig> | undefined,
      playing: boolean,
      currentT: number,
      isDialogueActive?: boolean
    ) => void;
    preview: (trackId: string, volume?: number) => Promise<void>;
    dispose: () => void;
  };
  export function preloadFxSamples(audioCtx: AudioContext, basePath?: string): Promise<number>;
  export function synthesizeFxPcm(
    fxId?: string,
    duration?: number,
    sampleRate?: number,
    volume?: number
  ): { sampleRate: number; samples: Float32Array; peak: number };
  export function getFxAudioBuffer(
    audioCtx: AudioContext,
    fxId?: string,
    duration?: number,
    basePath?: string
  ): AudioBuffer | null;
  export function scheduleExportFxAudio(
    exportAudioCtx: AudioContext,
    destination: AudioNode,
    fxClips?: FxClip[],
    globalMuted?: boolean
  ): number;
  export function createFxAudioPlayer(): {
    unlock: () => void;
    stopAll: () => void;
    /** The FX track's level (the mixer), on top of each clip's own volume. */
    setLevel: (level: number) => void;
    sync: (activeFx: ActiveFxEval[], playing: boolean, currentT: number, globalMuted?: boolean) => void;
    preview: (fxId: string, duration?: number, volume?: number) => void;
    dispose: () => void;
  };
}
