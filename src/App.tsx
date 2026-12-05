import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  drawMascot,
  ENTRANCES,
  EXPRESSIONS,
  MASCOTS,
  PRESETS,
  PROPS,
  SCENARIO_PRESETS,
  STYLES,
  THEMES,
  THEME_IDS,
  normalizeBeat,
  normalizeTimeline,
  renderMascotSvg,
  type PresetMeta,
  type ScenarioTimeline,
} from '@mascot-engine';
import manifest from '../mnemo-plugin.json';
import TimelineStudio, { clonePresetTimeline } from './TimelineStudio';
import { mascotStudioAgentHandlers, type ConfigurePayload, type StudioStateSnapshot } from './agentActions';
import {
  getCharacterVoiceProfile,
  readLocalVoiceProfiles,
  writeLocalVoiceProfiles,
  type CharacterVoiceProfile,
} from './voiceProfiles';
import {
  canvasToBase64Png,
  inHost,
  loadHostState,
  saveHostState,
  savePngInAppFolder,
  saveSvgInAppFolder,
  sdk,
  showInFolder,
  type SaveOutcome,
} from './host';
import { useI18n } from './i18n/useI18n';
import type { Key } from './i18n/strings';
import { UpdateNotice } from './UpdateNotice';
import {
  IconCode,
  IconDownload,
  IconFilm,
  IconFolder,
  IconGrid,
  IconMic,
  IconPause,
  IconPlay,
  IconPlus,
  IconRewind,
  IconStar,
  IconStudio,
  IconTimeline,
  KraboLogo,
} from './Icons';

type BgMode = 'checker' | 'dark' | 'white' | 'chroma';
type ViewTab = 'studio' | 'timeline' | 'sheet';
type SheetMode = 'cast' | 'styles' | 'expressions' | 'props';
type StatusNotice =
  | { kind: 'ok'; text: string; path?: string }
  | { kind: 'err'; text: string }
  | null;

const LOCAL_FAV_KEY = 'mascot-studio.favorites';
const LOCAL_TIMELINE_KEY = 'mascot-studio.timeline';

function readLocalTimeline(): ScenarioTimeline {
  try {
    const raw = window.localStorage.getItem(LOCAL_TIMELINE_KEY);
    if (!raw) return clonePresetTimeline(SCENARIO_PRESETS[0]!);
    const parsed = JSON.parse(raw) as unknown;
    return normalizeTimeline(parsed as ScenarioTimeline);
  } catch (err) {
    console.warn('[mascot-studio] local timeline unreadable:', err);
    return clonePresetTimeline(SCENARIO_PRESETS[0]!);
  }
}

function readLocalFavorites(): string[] {
  try {
    const raw = window.localStorage.getItem(LOCAL_FAV_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch (err) {
    console.warn('[mascot-studio] local favorites unreadable:', err);
    return [];
  }
}

function writeLocalFavorites(ids: string[]): void {
  try {
    window.localStorage.setItem(LOCAL_FAV_KEY, JSON.stringify(ids));
  } catch (err) {
    console.warn('[mascot-studio] local favorites not saved:', err);
  }
}

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

function renderThumbUrl(spec: Record<string, unknown>, size = 140): string {
  if (typeof document === 'undefined') return '';
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  drawMascot(ctx, { ...spec, x: size / 2, y: size / 2, size: size * 0.88, shadow: false }, 0.72);
  return canvas.toDataURL('image/png');
}

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Defer blob revocation so Electron / Chromium completes reading the download stream.
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

class ReportedExportError extends Error {}

export default function App() {
  const { t, lang } = useI18n();

  const [mascot, setMascot] = useState('bip');
  const [style, setStyle] = useState('cartoon');
  const [expression, setExpression] = useState('happy');
  const [prop, setProp] = useState('none');
  const [theme, setTheme] = useState('kawaii');
  const [entrance, setEntrance] = useState('pop');
  const [signText, setSignText] = useState('LOCAL');
  const [stickerOutline, setStickerOutline] = useState(true);
  const [flipX, setFlipX] = useState(false);
  const [shadow, setShadow] = useState(true);
  const [followMouse, setFollowMouse] = useState(true);
  const [autoTalk, setAutoTalk] = useState(false);

  const [bg, setBg] = useState<BgMode>('checker');
  const [tab, setTab] = useState<ViewTab>('timeline');
  const [sheetMode, setSheetMode] = useState<SheetMode>('cast');
  const [exprCategory, setExprCategory] = useState<'all' | 'emotion' | 'explain' | 'gag' | 'voice'>('all');
  const [search, setSearch] = useState('');
  const [pngSize, setPngSize] = useState(1024);

  const [playing, setPlaying] = useState(true);
  const [time, setTime] = useState(0.6);
  const [look, setLook] = useState({ x: 0, y: 0 });
  const [recording, setRecording] = useState(false);
  const [status, setStatus] = useState<StatusNotice>(null);
  const [easterEggNotice, setEasterEggNotice] = useState(false);

  const [favorites, setFavorites] = useState<string[]>(readLocalFavorites);
  const [voiceProfiles, setVoiceProfiles] = useState<Record<string, CharacterVoiceProfile>>(readLocalVoiceProfiles);
  const [scenario, setScenario] = useState<ScenarioTimeline>(readLocalTimeline);
  const [tlSelectedIdx, setTlSelectedIdx] = useState(0);
  const [tlTime, setTlTime] = useState(0);
  const [tlSessionKey, setTlSessionKey] = useState(0);
  const [audioName, setAudioName] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioPeaks, setAudioPeaks] = useState<number[]>([]);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const sourceAttachedRef = useRef(false);

  const timeRef = useRef(time);
  timeRef.current = time;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const speakAllActionRef = useRef<(() => Promise<number>) | null>(null);
  const clipAudioMapRef = useRef<Map<string, AudioBuffer>>(new Map());
  const sharedTtsCtxRef = useRef<AudioContext | null>(null);
  const tlDiagRef = useRef<{ playing: boolean; audioState: string }>({ playing: false, audioState: 'uninitialized' });
  const eggSeqRef = useRef('');

  const triggerEasterEgg = useCallback(() => {
    setEasterEggNotice(true);
    setMascot('krab');
    setStyle('cli-block');
    setExpression('excited');
    setProp('easterEgg');
    setSignText('CHUT 42');
    setStatus({ kind: 'ok', text: t('easter.found') });
  }, [t]);

  useEffect(() => {
    if (!easterEggNotice) return;
    const timer = window.setTimeout(() => setEasterEggNotice(false), 4500);
    return () => window.clearTimeout(timer);
  }, [easterEggNotice]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable || e.ctrlKey || e.metaKey || e.altKey) {
        return;
      }
      if (e.key.length === 1) {
        eggSeqRef.current = (eggSeqRef.current + e.key.toLowerCase()).slice(-6);
        if (eggSeqRef.current === 'secret') {
          eggSeqRef.current = '';
          triggerEasterEgg();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [triggerEasterEgg]);

  // Persist custom animated scenario locally across sessions
  useEffect(() => {
    try {
      window.localStorage.setItem(LOCAL_TIMELINE_KEY, JSON.stringify(scenario));
    } catch (err) {
      console.warn('[mascot-studio] local timeline not saved:', err);
    }
  }, [scenario]);

  // Load durable favourites & character voice profiles from Mnemosyne OS host
  useEffect(() => {
    let active = true;
    loadHostState()
      .then((st) => {
        if (!active || !st) return;
        const hostFavs = Array.isArray(st.favorites) ? st.favorites.filter((x): x is string => typeof x === 'string') : null;
        if (hostFavs) {
          const merged = [...new Set([...readLocalFavorites(), ...hostFavs])];
          setFavorites(merged);
          writeLocalFavorites(merged);
        }
        const hostProfiles =
          st.voiceProfiles && typeof st.voiceProfiles === 'object' && !Array.isArray(st.voiceProfiles)
            ? (st.voiceProfiles as Record<string, CharacterVoiceProfile>)
            : null;
        if (hostProfiles) {
          const mergedProfiles = { ...hostProfiles, ...readLocalVoiceProfiles() };
          setVoiceProfiles(mergedProfiles);
          writeLocalVoiceProfiles(mergedProfiles);
        }
      })
      .catch((err) => {
        if (!active) return;
        console.warn('[mascot-studio] durable state read failed:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  // Revoke audio blob URL and close AudioContext cleanly on unmount
  useEffect(() => {
    return () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    };
  }, [audioUrl]);

  useEffect(() => {
    return () => {
      audioCtxRef.current?.close().catch(() => {});
      if (sharedTtsCtxRef.current && sharedTtsCtxRef.current.state !== 'closed') {
        sharedTtsCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  const spec = useMemo(
    () => ({
      mascot,
      style,
      expression,
      prop,
      theme,
      entrance,
      signText,
      stickerOutline,
      flipX,
      shadow,
      lookX: look.x,
      lookY: look.y,
      autoTalk,
    }),
    [mascot, style, expression, prop, theme, entrance, signText, stickerOutline, flipX, shadow, look, autoTalk]
  );

  const specRef = useRef(spec);
  specRef.current = spec;

  const measureAudioRms = useCallback((): number | null => {
    const analyser = analyserRef.current;
    const freqData = freqDataRef.current;
    const audioEl = audioRef.current;
    if (!analyser || !freqData || !audioEl || audioEl.paused) return null;
    analyser.getByteTimeDomainData(freqData);
    let sum = 0;
    for (let i = 0; i < freqData.length; i++) {
      const v = (freqData[i]! - 128) / 128;
      sum += v * v;
    }
    return Math.min(1, Math.sqrt(sum / freqData.length) * 4.5);
  }, []);

  // 60fps canvas animation loop with clean cancellation
  useEffect(() => {
    let rafId = 0;
    let last = performance.now();

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      if (tabRef.current === 'studio') {
        if (playing) {
          let next = timeRef.current + dt;
          if (next > 6) next -= 6;
          timeRef.current = next;
          setTime(next);
        }

        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          const rms = measureAudioRms();
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          drawMascot(
            ctx,
            {
              ...specRef.current,
              x: canvas.width / 2,
              y: canvas.height / 2,
              size: canvas.width * 0.86,
              ...(rms !== null ? { speechRms: rms } : {}),
            },
            timeRef.current
          );
        }
      }
      rafId = requestAnimationFrame(frame);
    };

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [playing, measureAudioRms]);

  const pickMascot = useCallback(
    (nextId: string) => {
      const prevMeta = MASCOTS.find((m) => m.id === mascot);
      const nextMeta = MASCOTS.find((m) => m.id === nextId);
      setMascot(nextId);
      if (nextMeta?.family === 'cli') {
        if (prevMeta?.family !== 'cli') setStyle('cli-block');
        setStickerOutline(false);
      } else if (nextMeta?.family === 'human') {
        if (prevMeta?.family !== 'human') setStyle('cinema');
        setStickerOutline(false);
      } else if (prevMeta?.family === 'cli' || prevMeta?.family === 'human') {
        if (style === 'cli-block' || style === 'cinema') setStyle('cartoon');
        setStickerOutline(true);
      }
    },
    [mascot, style]
  );

  const loadPreset = useCallback((p: PresetMeta) => {
    const fam = MASCOTS.find((m) => m.id === p.mascot)?.family;
    setMascot(p.mascot);
    setStyle(p.style ?? (fam === 'cli' ? 'cli-block' : fam === 'human' ? 'cinema' : 'cartoon'));
    setStickerOutline(fam !== 'cli' && fam !== 'human' && p.style !== 'cinema' && p.style !== 'cli-block');
    setExpression(p.expression);
    setProp(p.prop);
    setTheme(p.theme);
    setEntrance(p.entrance);
    setSignText(p.signText);
    timeRef.current = 0;
    setTime(0);
    setPlaying(true);
  }, []);

  const toggleFavorite = useCallback(
    async (presetId: string, on: boolean): Promise<string[]> => {
      const next = on ? [...new Set([...favorites, presetId])] : favorites.filter((x) => x !== presetId);
      setFavorites(next);
      writeLocalFavorites(next);
      try {
        await saveHostState({ favorites: next, voiceProfiles });
      } catch (err) {
        console.warn('[mascot-studio] host state save refused:', err);
        setStatus({ kind: 'err', text: t('fav.syncError', { error: err instanceof Error ? err.message : String(err) }) });
      }
      return next;
    },
    [favorites, t, voiceProfiles]
  );

  const saveVoiceProfile = useCallback(
    (mascotId: string, profile: CharacterVoiceProfile) => {
      const normalized = getCharacterVoiceProfile({ [mascotId]: profile }, mascotId);
      setVoiceProfiles((prev) => {
        const next = { ...prev, [mascotId]: normalized };
        writeLocalVoiceProfiles(next);
        void saveHostState({ favorites, voiceProfiles: next }).catch((err) => {
          console.warn('[mascot-studio] voice profile sync failed:', err);
        });
        return next;
      });
    },
    [favorites]
  );

  const exportAsset = useCallback(
    async (format: 'png' | 'svg', size = pngSize): Promise<{ saved?: string; downloaded?: string }> => {
      const slug = `${specRef.current.mascot}-${specRef.current.style}-${specRef.current.expression}-${specRef.current.prop}`;
      const finishSave = (out: SaveOutcome): { saved: string } => {
        if (out.kind === 'saved') {
          setStatus({ kind: 'ok', text: t('export.saved', { path: out.path }), path: out.path });
          return { saved: out.path };
        }
        const msg = out.code.includes('dialog:open') ? t('export.denied') : t('export.failed', { error: out.code });
        setStatus({ kind: 'err', text: msg });
        throw new ReportedExportError(msg);
      };

      try {
        if (format === 'svg') {
          const svg = renderMascotSvg(specRef.current, timeRef.current, { width: 800, height: 800 });
          if (!inHost()) {
            const filename = `${slug}.svg`;
            triggerDownload(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), filename);
            setStatus({ kind: 'ok', text: t('export.downloaded', { name: filename }) });
            return { downloaded: filename };
          }
          const out = await saveSvgInAppFolder(svg, (copy) =>
            copy === 1 ? `${slug}.svg` : `${slug}-${copy}.svg`
          );
          return finishSave(out);
        }

        const off = document.createElement('canvas');
        off.width = size;
        off.height = size;
        const octx = off.getContext('2d');
        if (!octx) throw new Error('CANVAS_2D_UNAVAILABLE');
        drawMascot(octx, { ...specRef.current, x: size / 2, y: size / 2, size: size * 0.88 }, timeRef.current);

        if (!inHost()) {
          const filename = `${slug}-${size}px.png`;
          const blob = await new Promise<Blob>((resolve, reject) => {
            off.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG_ENCODE_FAILED'))), 'image/png');
          });
          triggerDownload(blob, filename);
          setStatus({ kind: 'ok', text: t('export.downloaded', { name: filename }) });
          return { downloaded: filename };
        }

        const b64 = await canvasToBase64Png(off);
        const out = await savePngInAppFolder(b64, (copy) =>
          copy === 1 ? `${slug}-${size}px.png` : `${slug}-${size}px-${copy}.png`
        );
        return finishSave(out);
      } catch (err) {
        if (!(err instanceof ReportedExportError)) {
          const message = err instanceof Error ? err.message : String(err);
          setStatus({ kind: 'err', text: t('export.failed', { error: message }) });
        }
        throw err;
      }
    },
    [pngSize, t]
  );

  const exportWebm = useCallback(async () => {
    if (typeof MediaRecorder === 'undefined') {
      setStatus({ kind: 'err', text: t('export.webmUnsupported') });
      return;
    }
    const mime = MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
      ? 'video/webm;codecs=vp9'
      : 'video/webm';
    const size = 720;
    const recCanvas = document.createElement('canvas');
    recCanvas.width = size;
    recCanvas.height = size;
    const rctx = recCanvas.getContext('2d');
    if (!rctx) return;

    const stream = recCanvas.captureStream(30);
    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_000_000 });
    const chunks: Blob[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    setRecording(true);
    try {
      const start = performance.now();
      const stopped = new Promise<void>((resolve, reject) => {
        recorder.onstop = () => resolve();
        recorder.onerror = () => reject(new Error('MEDIA_RECORDER_FAILED'));
      });
      recorder.start();

      const step = () => {
        const elapsed = (performance.now() - start) / 1000;
        rctx.clearRect(0, 0, size, size);
        drawMascot(rctx, { ...specRef.current, x: size / 2, y: size / 2, size: size * 0.88 }, elapsed);
        if (elapsed < 3.0) {
          requestAnimationFrame(step);
        } else if (recorder.state !== 'inactive') {
          recorder.stop();
        }
      };
      requestAnimationFrame(step);
      await stopped;

      const blob = new Blob(chunks, { type: 'video/webm' });
      const slug = `${specRef.current.mascot}-${specRef.current.style}-${specRef.current.expression}-${specRef.current.prop}`;
      // Host sandbox grants allow-downloads; WebM sits outside appFileBytes binary whitelist.
      triggerDownload(blob, `${slug}.webm`);
      setStatus({ kind: 'ok', text: t('export.downloaded', { name: `${slug}.webm` }) });
    } catch (err) {
      setStatus({ kind: 'err', text: t('export.failed', { error: err instanceof Error ? err.message : String(err) }) });
    } finally {
      setRecording(false);
    }
  }, [t]);

  const configureFromAgent = useCallback(
    (patch: ConfigurePayload): StudioStateSnapshot => {
      let next = {
        mascot,
        style,
        expression,
        prop,
        theme,
        entrance,
        signText,
        stickerOutline,
        flipX,
        autoTalk,
        favorites,
      };
      if (patch.preset) {
        const p = PRESETS.find((x) => x.id === patch.preset);
        if (p) {
          loadPreset(p);
          next = {
            ...next,
            mascot: p.mascot,
            style: p.style ?? 'cartoon',
            expression: p.expression,
            prop: p.prop,
            theme: p.theme,
            entrance: p.entrance,
            signText: p.signText,
          };
        }
      }
      if (patch.mascot !== undefined) {
        pickMascot(patch.mascot);
        next.mascot = patch.mascot;
        if (patch.style === undefined) {
          const isCli = MASCOTS.find((m) => m.id === patch.mascot)?.family === 'cli';
          next.style = isCli ? 'cli-block' : style === 'cli-block' ? 'cartoon' : style;
        }
      }
      if (patch.style !== undefined) {
        setStyle(patch.style);
        next.style = patch.style;
      }
      if (patch.expression !== undefined) {
        setExpression(patch.expression);
        next.expression = patch.expression;
      }
      if (patch.prop !== undefined) {
        setProp(patch.prop);
        next.prop = patch.prop;
      }
      if (patch.theme !== undefined) {
        setTheme(patch.theme);
        next.theme = patch.theme;
      }
      if (patch.entrance !== undefined) {
        setEntrance(patch.entrance);
        next.entrance = patch.entrance;
        timeRef.current = 0;
        setTime(0);
      }
      if (patch.signText !== undefined) {
        setSignText(patch.signText);
        next.signText = patch.signText;
      }
      if (patch.stickerOutline !== undefined) {
        setStickerOutline(patch.stickerOutline);
        next.stickerOutline = patch.stickerOutline;
      }
      if (patch.flipX !== undefined) {
        setFlipX(patch.flipX);
        next.flipX = patch.flipX;
      }
      if (patch.autoTalk !== undefined) {
        setAutoTalk(patch.autoTalk);
        next.autoTalk = patch.autoTalk;
      }
      return next;
    },
    [
      mascot,
      style,
      expression,
      prop,
      theme,
      entrance,
      signText,
      stickerOutline,
      flipX,
      autoTalk,
      favorites,
      loadPreset,
      pickMascot,
    ]
  );

  // Register Mnemosyne OS agent door once while cartridge is mounted
  const loadScenarioFromAgent = useCallback((scenarioId: string) => {
    const preset = SCENARIO_PRESETS.find((p) => p.id === scenarioId);
    if (!preset) throw new Error(`Unknown scenarioId "${scenarioId}"`);
    const cloned = clonePresetTimeline(preset);
    const rebuilt = normalizeTimeline(cloned);
    setScenario(cloned);
    setTlSelectedIdx(0);
    setTlTime(0);
    setTlSessionKey((k) => k + 1);
    setTab('timeline');
    return {
      scenarioId,
      title: rebuilt.title,
      tracks: rebuilt.tracks.length,
      duration: rebuilt.totalDuration,
    };
  }, []);

  const setVoiceProfileFromAgent = useCallback(
    (profile: CharacterVoiceProfile) => {
      const normalized = getCharacterVoiceProfile({ [profile.mascotId]: profile }, profile.mascotId);
      saveVoiceProfile(profile.mascotId, normalized);
      return normalized;
    },
    [saveVoiceProfile]
  );

  const generateVoicesFromAgent = useCallback(async () => {
    setTab('timeline');
    for (let i = 0; i < 30 && !speakAllActionRef.current; i++) {
      await new Promise((r) => setTimeout(r, 50));
    }
    const runner = speakAllActionRef.current;
    if (!runner) throw new Error('TIMELINE_UNAVAILABLE');
    const generated = await runner();
    return { generated };
  }, []);

  const buildStateSnapshot = useCallback((): StudioStateSnapshot => {
    const normScen = normalizeTimeline(scenario);
    const captioned = normScen.tracks.flatMap((tr) => tr.clips).filter((c) => Boolean(c.caption?.trim()));
    const loadedVoices = captioned.filter((c) => clipAudioMapRef.current.has(c.id)).length;
    return {
      mascot,
      style,
      expression,
      prop,
      theme,
      entrance,
      signText,
      stickerOutline,
      flipX,
      autoTalk,
      favorites,
      timeline: {
        tab,
        title: normScen.title,
        playing: tlDiagRef.current.playing,
        time: tlTime,
        duration: normScen.totalDuration,
        loadedVoices,
        totalCaptioned: captioned.length,
        audioState: sharedTtsCtxRef.current?.state ?? tlDiagRef.current.audioState,
      },
    };
  }, [autoTalk, entrance, expression, favorites, flipX, mascot, prop, scenario, signText, stickerOutline, style, tab, theme, tlTime]);

  const doorRef = useRef({
    getState: (): StudioStateSnapshot => buildStateSnapshot(),
    configure: configureFromAgent,
    exportAsset,
    toggleFavorite,
    loadScenario: loadScenarioFromAgent,
    setVoiceProfile: setVoiceProfileFromAgent,
    generateVoices: generateVoicesFromAgent,
  });
  doorRef.current = {
    getState: () => buildStateSnapshot(),
    configure: configureFromAgent,
    exportAsset,
    toggleFavorite,
    loadScenario: loadScenarioFromAgent,
    setVoiceProfile: setVoiceProfileFromAgent,
    generateVoices: generateVoicesFromAgent,
  };

  useEffect(() => {
    const sub = sdk.onAgentActions(
      mascotStudioAgentHandlers({
        getState: () => doorRef.current.getState(),
        configure: (p) => doorRef.current.configure(p),
        exportAsset: (f, s) => doorRef.current.exportAsset(f, s),
        toggleFavorite: (id, on) => doorRef.current.toggleFavorite(id, on),
        loadScenario: (id) => doorRef.current.loadScenario(id),
        setVoiceProfile: (p) => doorRef.current.setVoiceProfile(p),
        generateVoices: () => doorRef.current.generateVoices(),
      })
    );
    sub.ready.catch((err: unknown) => {
      console.warn('[mascot-studio] agentActions registration skipped:', err instanceof Error ? err.message : err);
    });
    return () => sub.off();
  }, []);

  const query = search.trim().toLowerCase();
  const humanCast = useMemo(
    () =>
      MASCOTS.filter(
        (m) => m.family === 'human' && (!query || m.name.toLowerCase().includes(query) || m.role.toLowerCase().includes(query))
      ),
    [query]
  );
  const cliCast = useMemo(
    () =>
      MASCOTS.filter(
        (m) => m.family === 'cli' && (!query || m.name.toLowerCase().includes(query) || m.role.toLowerCase().includes(query))
      ),
    [query]
  );
  const kawaiiCast = useMemo(
    () =>
      MASCOTS.filter(
        (m) =>
          m.family !== 'cli' &&
          m.family !== 'human' &&
          (!query || m.name.toLowerCase().includes(query) || m.role.toLowerCase().includes(query))
      ),
    [query]
  );
  const filteredExpressions = useMemo(
    () =>
      EXPRESSIONS.filter(
        (e) =>
          (exprCategory === 'all' || e.category === exprCategory) &&
          (!query || e.label.toLowerCase().includes(query) || e.id.toLowerCase().includes(query))
      ),
    [exprCategory, query]
  );
  const filteredProps = useMemo(
    () => PROPS.filter((p) => !query || p.label.toLowerCase().includes(query) || p.id.toLowerCase().includes(query)),
    [query]
  );

  const snippet = useMemo(() => {
    const call = {
      mascot,
      style,
      expression,
      prop,
      theme,
      stickerOutline,
      flipX,
      entrance,
      ...(prop === 'sign' ? { signText } : {}),
      x: 220,
      y: 1620,
      size: 320,
    };
    return `import { drawMascot } from './tools/mascot-lib/src/index.mjs';\n\ndrawMascot(ctx, ${JSON.stringify(call, null, 2)}, t);`;
  }, [mascot, style, expression, prop, theme, stickerOutline, flipX, entrance, signText]);

  const copySnippet = async () => {
    try {
      await navigator.clipboard.writeText(snippet);
      setStatus({ kind: 'ok', text: t('export.copied') });
    } catch {
      setStatus({ kind: 'ok', text: t('export.copyManual') });
    }
  };

  const loadAudioFile = useCallback(
    (file: File) => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
      const url = URL.createObjectURL(file);
      setAudioUrl(url);
      setAudioName(file.name);
      const audioEl = audioRef.current;
      if (!audioEl) return;
      audioEl.src = url;
      if (!audioCtxRef.current) {
        const actx = new AudioContext();
        const analyser = actx.createAnalyser();
        analyser.fftSize = 256;
        freqDataRef.current = new Uint8Array(new ArrayBuffer(analyser.frequencyBinCount));
        audioCtxRef.current = actx;
        analyserRef.current = analyser;
      }
      if (!sourceAttachedRef.current && audioCtxRef.current && analyserRef.current) {
        const src = audioCtxRef.current.createMediaElementSource(audioEl);
        src.connect(analyserRef.current);
        analyserRef.current.connect(audioCtxRef.current.destination);
        sourceAttachedRef.current = true;
      }
      if (audioCtxRef.current.state === 'suspended') {
        audioCtxRef.current.resume().catch(() => {});
      }
      file
        .arrayBuffer()
        .then((buf) => audioCtxRef.current!.decodeAudioData(buf.slice(0)))
        .then((decoded) => {
          const ch = decoded.getChannelData(0);
          const buckets = 96;
          const step = Math.max(1, Math.floor(ch.length / buckets));
          const peaks: number[] = [];
          for (let i = 0; i < buckets; i++) {
            let max = 0;
            const start = i * step;
            const end = Math.min(ch.length, start + step);
            for (let j = start; j < end; j++) {
              const v = Math.abs(ch[j]!);
              if (v > max) max = v;
            }
            peaks.push(max);
          }
          setAudioDuration(decoded.duration || 4);
          setAudioPeaks(peaks);
        })
        .catch((err) => {
          console.warn('[mascot-studio] waveform decode skipped:', err);
          setAudioDuration(4);
          setAudioPeaks([]);
        });

      audioEl.play().catch((err: unknown) => {
        setStatus({ kind: 'err', text: t('audio.error', { error: err instanceof Error ? err.message : String(err) }) });
      });
    },
    [audioUrl, t]
  );

  const handleAudioPick = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) loadAudioFile(file);
  };

  const currentMascotMeta = MASCOTS.find((m) => m.id === mascot);
  const currentStyleMeta = STYLES.find((s) => s.id === style);
  const currentExprMeta = EXPRESSIONS.find((e) => e.id === expression);

  const favPresets = PRESETS.filter((p) => favorites.includes(p.id));

  const sheetItems = useMemo(() => {
    if (sheetMode === 'cast') {
      return MASCOTS.map((m) => ({
        key: m.id,
        title: m.name,
        sub: m.role,
        useCanvas: m.family === 'cli' || style === 'pixel',
        spec: {
          mascot: m.id,
          style:
            m.family === 'cli'
              ? 'cli-block'
              : m.family === 'human'
                ? 'cinema'
                : style === 'cli-block' || style === 'cinema'
                  ? 'cartoon'
                  : style,
          expression,
          prop,
          theme,
          stickerOutline: m.family !== 'cli' && m.family !== 'human',
        },
        onPick: () => pickMascot(m.id),
      }));
    }
    if (sheetMode === 'styles') {
      return STYLES.map((s) => ({
        key: s.id,
        title: s.label,
        sub: s.hint,
        useCanvas: true,
        spec: { mascot, style: s.id, expression, prop, signText, theme, stickerOutline },
        onPick: () => setStyle(s.id),
      }));
    }
    if (sheetMode === 'expressions') {
      return EXPRESSIONS.map((e) => ({
        key: e.id,
        title: e.label,
        sub: e.id,
        useCanvas: style === 'pixel' || style === 'cli-block',
        spec: { mascot, style, expression: e.id, prop: 'none', theme, stickerOutline },
        onPick: () => setExpression(e.id),
      }));
    }
    return PROPS.map((p) => ({
      key: p.id,
      title: p.label,
      sub: p.id,
      useCanvas: style === 'pixel' || style === 'cli-block',
      spec: { mascot, style, expression, prop: p.id, signText, theme, stickerOutline },
      onPick: () => setProp(p.id),
    }));
  }, [sheetMode, mascot, style, expression, prop, signText, theme, stickerOutline, pickMascot]);

  return (
    <div
      className="ms-shell"
      onPointerDownCapture={() => {
        if (sharedTtsCtxRef.current && sharedTtsCtxRef.current.state === 'suspended') {
          void sharedTtsCtxRef.current.resume().catch(() => {});
        }
      }}
    >
      <header className="ms-topbar surface">
        <div className="ms-brand" onDoubleClick={triggerEasterEgg} title="MascotStudio">
          <div className="ms-brand-logo" aria-hidden="true">
            <KraboLogo size={24} />
          </div>
          <h1>{t('app.title')}</h1>
        </div>

        {easterEggNotice && (
          <div className="ms-easter-pill" role="status">
            {t('easter.found')}
          </div>
        )}

        <div className="ms-top-actions">
          <UpdateNotice sdk={sdk} bundledVersion={manifest.version} initialLang={lang} />
          <div className="segmented" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'studio'}
              className={tab === 'studio' ? 'on' : ''}
              onClick={() => setTab('studio')}
            >
              <IconStudio />
              <span>{t('tabs.studio')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'timeline'}
              className={tab === 'timeline' ? 'on' : ''}
              onClick={() => setTab('timeline')}
            >
              <IconTimeline />
              <span>{t('tabs.timeline')}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'sheet'}
              className={tab === 'sheet' ? 'on' : ''}
              onClick={() => setTab('sheet')}
            >
              <IconGrid />
              <span>{t('tabs.sheet')}</span>
            </button>
          </div>
        </div>
      </header>

      {tab === 'studio' ? (
        <main className="ms-layout">
          <aside className="ms-panel glass">
            <input
              type="search"
              className="ms-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('search.placeholder')}
              aria-label={t('search.placeholder')}
            />

            <section>
              <div className="ms-sec-head">
                <h2>{t('section.humanCast', { n: humanCast.length })}</h2>
              </div>
              <div className="ms-cast-grid">
                {humanCast.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`ms-cast-card glass${mascot === m.id ? ' chosen' : ''}`}
                    onClick={() => pickMascot(m.id)}
                  >
                    <img
                      alt={m.name}
                      src={svgDataUrl(
                        renderMascotSvg(
                          { mascot: m.id, style: 'cinema', expression: 'happy', theme, stickerOutline: false, shadow: false },
                          0.7,
                          { width: 64, height: 64 }
                        )
                      )}
                    />
                    <strong>{m.name}</strong>
                    <span>{m.role}</span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="ms-sec-head">
                <h2>{t('section.cliCast', { n: cliCast.length })}</h2>
              </div>
              <div className="ms-cast-grid">
                {cliCast.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`ms-cast-card glass${mascot === m.id ? ' chosen' : ''}`}
                    onClick={() => pickMascot(m.id)}
                  >
                    <img
                      alt={m.name}
                      src={svgDataUrl(
                        renderMascotSvg(
                          { mascot: m.id, style: 'cli-block', expression: 'happy', theme, stickerOutline: false, shadow: false },
                          0.7,
                          { width: 64, height: 64 }
                        )
                      )}
                    />
                    <strong>{m.name}</strong>
                    <span>{m.role}</span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="ms-sec-head">
                <h2>{t('section.kawaiiCast', { n: kawaiiCast.length })}</h2>
              </div>
              <div className="ms-cast-grid">
                {kawaiiCast.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`ms-cast-card glass${mascot === m.id ? ' chosen' : ''}`}
                    onClick={() => pickMascot(m.id)}
                  >
                    <img
                      alt={m.name}
                      src={svgDataUrl(
                        renderMascotSvg(
                          {
                            mascot: m.id,
                            style: style === 'cli-block' ? 'cartoon' : style === 'pixel' ? 'cartoon' : style,
                            expression: 'happy',
                            theme,
                            stickerOutline: true,
                            shadow: false,
                          },
                          0.7,
                          { width: 64, height: 64 }
                        )
                      )}
                    />
                    <strong>{m.name}</strong>
                    <span>{m.role}</span>
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="ms-sec-head">
                <h2>{t('section.favorites')}</h2>
              </div>
              {favPresets.length === 0 ? (
                <p className="ms-muted">{t('fav.empty')}</p>
              ) : (
                <div className="ms-preset-list">
                  {favPresets.map((p) => (
                    <div key={`fav-${p.id}`} className="ms-preset-row">
                      <button type="button" className="ms-preset-btn" onClick={() => loadPreset(p)}>
                        <span>{p.title}</span>
                        <small>{p.mascot}</small>
                      </button>
                      <button
                        type="button"
                        className="ms-star-btn"
                        aria-label={t('fav.remove')}
                        title={t('fav.remove')}
                        onClick={() => void toggleFavorite(p.id, false)}
                      >
                        <IconStar filled />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            <section>
              <div className="ms-sec-head">
                <h2>{t('section.presets')}</h2>
              </div>
              <div className="ms-preset-list">
                {PRESETS.map((p) => {
                  const isFav = favorites.includes(p.id);
                  return (
                    <div key={p.id} className="ms-preset-row">
                      <button type="button" className="ms-preset-btn" onClick={() => loadPreset(p)}>
                        <span>{p.title}</span>
                        <small>{p.mascot}</small>
                      </button>
                      <button
                        type="button"
                        className="ms-star-btn"
                        aria-label={t(isFav ? 'fav.remove' : 'fav.add')}
                        title={t(isFav ? 'fav.remove' : 'fav.add')}
                        onClick={() => void toggleFavorite(p.id, !isFav)}
                      >
                        <IconStar filled={isFav} />
                      </button>
                    </div>
                  );
                })}
              </div>
            </section>
          </aside>

          <section className="ms-stage-col">
            <div className="ms-toolbar">
              <div className="segmented" role="group" aria-label="Background">
                {(['checker', 'dark', 'white', 'chroma'] as const).map((b) => (
                  <button
                    key={b}
                    type="button"
                    className={bg === b ? 'on' : ''}
                    onClick={() => setBg(b)}
                  >
                    {t(`bg.${b}` as Key)}
                  </button>
                ))}
              </div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" onClick={() => setPlaying((p) => !p)}>
                  {playing ? <IconPause /> : <IconPlay />}
                  <span>{playing ? t('playback.pause') : t('playback.play')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    timeRef.current = 0;
                    setTime(0);
                    setPlaying(true);
                  }}
                >
                  <IconRewind />
                  <span>{t('playback.replay')}</span>
                </button>
              </div>
            </div>

            <div className={`ms-stage-frame bg-${bg}`}>
              <canvas
                ref={canvasRef}
                className="ms-canvas"
                width={680}
                height={680}
                onMouseMove={(e) => {
                  if (!followMouse) return;
                  const rect = e.currentTarget.getBoundingClientRect();
                  const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                  const ny = ((e.clientY - rect.top) / rect.height) * 2 - 1;
                  setLook({
                    x: Math.max(-1, Math.min(1, nx * (flipX ? -1 : 1))),
                    y: Math.max(-1, Math.min(1, ny)),
                  });
                }}
                onMouseLeave={() => {
                  if (followMouse) setLook({ x: 0, y: 0 });
                }}
              />
              <div className="ms-stage-badge">
                {currentMascotMeta?.name ?? mascot} • {currentStyleMeta?.label ?? style} • {currentExprMeta?.label ?? expression}
              </div>
              <div className="ms-stage-hint">{t('stage.hint')}</div>
            </div>

            <div className="ms-row glass">
              <span className="ms-muted">{t('playback.time')}</span>
              <input
                type="range"
                min={0}
                max={6}
                step={0.02}
                value={time}
                aria-label={t('playback.time')}
                onChange={(e) => {
                  setPlaying(false);
                  const v = parseFloat(e.target.value);
                  timeRef.current = v;
                  setTime(v);
                }}
              />
              <span className="ms-mono">{time.toFixed(2)}s</span>
            </div>

            <div className="ms-row glass ms-toggles">
              <label>
                <input type="checkbox" checked={stickerOutline} onChange={(e) => setStickerOutline(e.target.checked)} />
                {t('toggle.sticker')}
              </label>
              <label>
                <input type="checkbox" checked={flipX} onChange={(e) => setFlipX(e.target.checked)} />
                {t('toggle.flip')}
              </label>
              <label>
                <input type="checkbox" checked={shadow} onChange={(e) => setShadow(e.target.checked)} />
                {t('toggle.shadow')}
              </label>
              <label>
                <input
                  type="checkbox"
                  checked={followMouse}
                  onChange={(e) => {
                    setFollowMouse(e.target.checked);
                    if (!e.target.checked) setLook({ x: 0, y: 0 });
                  }}
                />
                {t('toggle.mouse')}
              </label>
              <label>
                <input type="checkbox" checked={autoTalk} onChange={(e) => setAutoTalk(e.target.checked)} />
                {t('toggle.talk')}
              </label>
            </div>

            <div className="ms-row surface">
              <label className="ms-nle-file-btn">
                <IconMic />
                <span>{t('audio.pick')}</span>
                <input type="file" accept="audio/*" hidden onChange={handleAudioPick} />
              </label>
              <audio ref={audioRef} controls style={{ height: 30, flex: 1, minWidth: 150, display: audioUrl ? 'block' : 'none' }} />
              <span className="ms-muted">{audioName ? t('audio.loaded', { name: audioName }) : t('audio.hint')}</span>
            </div>

            <div className="ms-export-bar">
              <button type="button" className="primary" onClick={() => void exportAsset('svg')}>
                <IconDownload />
                <span>{t('export.svg')}</span>
              </button>
              <div className="ms-png-group">
                <select value={pngSize} aria-label="PNG size" onChange={(e) => setPngSize(Number(e.target.value))}>
                  <option value={512}>512 px</option>
                  <option value={1024}>1024 px</option>
                  <option value={2048}>2048 px</option>
                </select>
                <button type="button" className="primary" onClick={() => void exportAsset('png', pngSize)}>
                  <IconDownload />
                  <span>{t('export.png')}</span>
                </button>
              </div>
              <button type="button" className="accent-btn" disabled={recording} onClick={() => void exportWebm()}>
                <IconFilm />
                <span>{recording ? t('export.recording') : t('export.webm')}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const normCur = normalizeTimeline(scenario);
                  const tracks = normCur.tracks.map((tr) => ({ ...tr, clips: [...tr.clips] }));
                  const v1 = tracks[0]!;
                  const v1End = v1.clips.reduce((mx, c) => Math.max(mx, c.end ?? (c.start ?? 0) + c.duration), 0);
                  const beat = normalizeBeat(
                    { ...specRef.current, duration: 2.2, start: v1End, id: `beat-${Date.now().toString(36)}` },
                    v1.clips.length,
                    v1End
                  );
                  v1.clips.push(beat);
                  setScenario({ ...normCur, tracks, beats: v1.clips });
                  setTlSelectedIdx(v1.clips.length - 1);
                  setTlTime(v1End);
                  setTab('timeline');
                  setStatus({ kind: 'ok', text: t('tl.addedBeat') });
                }}
              >
                <IconPlus />
                <span>{t('tl.sendTo')}</span>
              </button>
              <button type="button" onClick={() => void copySnippet()}>
                <IconCode />
                <span>{t('export.copyCode')}</span>
              </button>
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

            <pre className="ms-code glass">{snippet}</pre>
          </section>

          <aside className="ms-panel glass">
            <section>
              <div className="ms-sec-head">
                <h2>{t('section.style')}</h2>
              </div>
              <div className="ms-chip-grid">
                {STYLES.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    className={`ms-chip${style === s.id ? ' chosen' : ''}`}
                    title={s.hint}
                    onClick={() => setStyle(s.id)}
                  >
                    {s.label}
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
                    className={`ms-chip${theme === id ? ' chosen' : ''}`}
                    onClick={() => setTheme(id)}
                  >
                    {THEMES[id]?.label ?? id}
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="ms-sec-head">
                <h2>{t('section.expression')}</h2>
                <div className="ms-mini-filters">
                  {(['all', 'emotion', 'explain', 'gag', 'voice'] as const).map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`ms-mini-pill${exprCategory === cat ? ' chosen' : ''}`}
                      onClick={() => setExprCategory(cat)}
                    >
                      {t(`filter.${cat}` as Key)}
                    </button>
                  ))}
                </div>
              </div>
              <div className="ms-chip-grid">
                {filteredExpressions.map((e) => (
                  <button
                    key={e.id}
                    type="button"
                    className={`ms-chip${expression === e.id ? ' chosen' : ''}`}
                    onClick={() => setExpression(e.id)}
                  >
                    {e.label}
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="ms-sec-head">
                <h2>{t('section.prop')}</h2>
              </div>
              <div className="ms-chip-grid">
                {filteredProps.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`ms-chip${prop === p.id ? ' chosen' : ''}`}
                    onClick={() => setProp(p.id)}
                  >
                    {p.label}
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
                value={signText}
                placeholder={t('sign.placeholder')}
                onChange={(e) => {
                  setSignText(e.target.value);
                  if (prop !== 'sign') setProp('sign');
                }}
              />
              <div className="ms-chip-grid" style={{ marginTop: 6 }}>
                {['LOCAL', 'BUG!', '404', 'SHIP!', 'PROD!', '100%'].map((txt) => (
                  <button
                    key={txt}
                    type="button"
                    className="ms-mini-pill"
                    onClick={() => {
                      setSignText(txt);
                      setProp('sign');
                    }}
                  >
                    {txt}
                  </button>
                ))}
              </div>
            </section>

            <section>
              <div className="ms-sec-head">
                <h2>{t('section.entrance')}</h2>
              </div>
              <div className="ms-chip-grid">
                {ENTRANCES.map((ent) => (
                  <button
                    key={ent.id}
                    type="button"
                    className={`ms-chip${entrance === ent.id ? ' chosen' : ''}`}
                    onClick={() => {
                      setEntrance(ent.id);
                      timeRef.current = 0;
                      setTime(0);
                    }}
                  >
                    {ent.label}
                  </button>
                ))}
              </div>
            </section>
          </aside>
        </main>
      ) : tab === 'timeline' ? (
        <TimelineStudio
          key={tlSessionKey}
          bg={bg}
          setBg={setBg}
          studioSpec={spec}
          measureAudioRms={measureAudioRms}
          onAudioFile={loadAudioFile}
          audioName={audioName}
          audioDuration={audioDuration}
          audioPeaks={audioPeaks}
          triggerDownload={triggerDownload}
          scenario={scenario}
          setScenario={setScenario}
          selectedIdx={tlSelectedIdx}
          setSelectedIdx={setTlSelectedIdx}
          time={tlTime}
          setTime={setTlTime}
          voiceProfiles={voiceProfiles}
          onSaveVoiceProfile={saveVoiceProfile}
          speakAllActionRef={speakAllActionRef}
          clipAudioMapRef={clipAudioMapRef}
          sharedTtsCtxRef={sharedTtsCtxRef}
          tlDiagRef={tlDiagRef}
          t={t}
        />
      ) : (
        <main className="ms-stage-col">
          <div className="ms-toolbar glass" style={{ padding: '10px 14px' }}>
            <div className="segmented glass" role="group" aria-label="Sheet mode">
              <button type="button" className={sheetMode === 'cast' ? 'on' : ''} onClick={() => setSheetMode('cast')}>
                {t('sheet.cast', { n: MASCOTS.length })}
              </button>
              <button type="button" className={sheetMode === 'styles' ? 'on' : ''} onClick={() => setSheetMode('styles')}>
                {t('sheet.styles', { n: STYLES.length })}
              </button>
              <button
                type="button"
                className={sheetMode === 'expressions' ? 'on' : ''}
                onClick={() => setSheetMode('expressions')}
              >
                {t('sheet.expressions', { n: EXPRESSIONS.length })}
              </button>
              <button type="button" className={sheetMode === 'props' ? 'on' : ''} onClick={() => setSheetMode('props')}>
                {t('sheet.props', { n: PROPS.length })}
              </button>
            </div>
            <span className="ms-muted">{t('sheet.hint')}</span>
          </div>

          <div className="ms-sheet-grid">
            {sheetItems.map((item) => (
              <button
                key={item.key}
                type="button"
                className="ms-sheet-card glass"
                onClick={() => {
                  item.onPick();
                  setTab('studio');
                }}
              >
                {item.useCanvas ? (
                  <img alt={item.title} src={renderThumbUrl(item.spec, 180)} />
                ) : (
                  <img
                    alt={item.title}
                    src={svgDataUrl(renderMascotSvg(item.spec, 0.75, { width: 120, height: 120 }))}
                  />
                )}
                <strong>{item.title}</strong>
                <span>{item.sub}</span>
              </button>
            ))}
          </div>
        </main>
      )}
    </div>
  );
}
