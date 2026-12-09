/**
 * The state of the multi-track montage screen (TimelineStudio), held by App as it was in 0.1:
 * the montage list (montageLibrary.ts) and its current montage, the playhead, a loaded audio file with
 * its analyser and waveform, the voice profiles per character, and the refs the screen shares
 * with the agent door (speak-all runner, generated clip audio, TTS audio context).
 * Restored on 2026-12-07 after the script montage of 0.2 replaced it (doc 292 §7).
 */
import { useCallback, useEffect, useMemo, useRef, useState, type SetStateAction } from 'react';
import { normalizeTimeline, type MascotSpec, type NormalizedTimeline, type ScenarioTimeline, type VideoFormatId } from '@mascot-engine';
import { mergeHostState, loadHostState } from '../host';
import { deleteCachedVoicesByText } from '../voiceCache';
import {
  addBlankMontage,
  newMontageEntry,
  readLibrary,
  removeMontage,
  scenarioOf,
  withCurrentScenario,
  withNewMontage,
  writeLibrary,
  type MontageLibrary,
} from './montageLibrary';
import {
  getCharacterVoiceProfile,
  readLocalVoiceProfiles,
  writeLocalVoiceProfiles,
  type CharacterVoiceProfile,
} from '../voiceProfiles';
import type { BackdropVideo } from './backdropVideo';
import { probeVideoDuration } from './videoProbe';
import { localizedPresets } from './presetText';
import type { Lang } from '../i18n/strings';

export type BgMode = 'checker' | 'dark' | 'white' | 'chroma';

/** One card of the montage dashboard. */
export interface MontageSummary {
  id: string;
  title: string;
  tracks: number;
  duration: number;
  format: string;
  updatedAt: number;
  /** The whole timeline, for the card's still frame. */
  timeline: NormalizedTimeline;
}

/** Downloads a blob; the URL is released later so Chromium finishes reading the stream. */
export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** What the agent door reads of the montage. */
export interface TimelineSnapshot {
  title: string;
  playing: boolean;
  time: number;
  duration: number;
  loadedVoices: number;
  totalCaptioned: number;
}

/** `blankTitle` names a new empty montage, and `lang` writes the bundled scenarios (the person's language). */
export function useLegacyTimeline(blankTitle: string, lang: Lang) {
  const [bg, setBg] = useState<BgMode>('checker');
  const presets = useMemo(() => localizedPresets(lang), [lang]);
  const presetsNow = useRef(presets);
  presetsNow.current = presets;
  const [library, setLibrary] = useState<MontageLibrary>(() => readLibrary(blankTitle, presets));
  const libraryNow = useRef(library);
  libraryNow.current = library;
  const current = library.items.find((m) => m.id === library.currentId);
  const scenario = useMemo(() => scenarioOf(current, presets), [current, presets]);
  /** What the screen writes lands in the current montage, kept as it was left. */
  const setScenario = useCallback((next: SetStateAction<ScenarioTimeline>) => {
    setLibrary((lib) => {
      const cur = scenarioOf(lib.items.find((m) => m.id === lib.currentId), presetsNow.current);
      const value = typeof next === 'function' ? next(cur) : next;
      return withCurrentScenario(lib, value);
    });
  }, []);
  const montages = useMemo<MontageSummary[]>(
    () =>
      library.items.map((m) => {
        const n = normalizeTimeline(scenarioOf(m, presets));
        return { id: m.id, title: n.title, tracks: n.tracks.length, duration: n.totalDuration, format: n.format, updatedAt: m.updatedAt, timeline: n };
      }),
    [library.items, presets]
  );
  const [selectedIdx, setSelectedIdx] = useState(0);
  /** The Montage tab opens on the dashboard; a montage opened from it shows the editor. */
  const [editing, setEditing] = useState(false);
  const [time, setTime] = useState(0);
  const [sessionKey, setSessionKey] = useState(0);
  const [voiceProfiles, setVoiceProfiles] = useState<Record<string, CharacterVoiceProfile>>(readLocalVoiceProfiles);
  const [audioName, setAudioName] = useState<string | null>(null);
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [audioDuration, setAudioDuration] = useState(0);
  const [audioPeaks, setAudioPeaks] = useState<number[]>([]);
  // The backdrop video lives here so a tab change keeps it. Its URL is released on a replacement
  // or a removal only: this hook lives as long as the page, and a release on unmount (a Fast
  // Refresh remounts it) left the state holding a dead URL (seen 2026-12-08)
  const [backdropVideo, setBackdropVideo] = useState<BackdropVideo | null>(null);
  const backdropVideoNow = useRef<BackdropVideo | null>(null);

  const audioRef = useRef<HTMLAudioElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqDataRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const sourceAttachedRef = useRef(false);
  const speakAllActionRef = useRef<(() => Promise<number>) | null>(null);
  const clipAudioMapRef = useRef<Map<string, AudioBuffer>>(new Map());
  const sharedTtsCtxRef = useRef<AudioContext | null>(null);
  const tlDiagRef = useRef<{ playing: boolean; audioState: string }>({ playing: false, audioState: 'uninitialized' });

  // The montages are kept across sessions
  useEffect(() => {
    writeLibrary(library);
  }, [library]);

  // Voice profiles saved in the app win over nothing, lose to what this window already holds
  useEffect(() => {
    let active = true;
    loadHostState()
      .then((st) => {
        if (!active || !st) return;
        const host = st.voiceProfiles && typeof st.voiceProfiles === 'object' && !Array.isArray(st.voiceProfiles) ? (st.voiceProfiles as Record<string, CharacterVoiceProfile>) : null;
        if (!host) return;
        const merged = { ...host, ...readLocalVoiceProfiles() };
        setVoiceProfiles(merged);
        writeLocalVoiceProfiles(merged);
      })
      .catch((err) => {
        if (active) console.warn('[mascot-studio] voice profiles not read from the app:', err);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () => () => {
      if (audioUrl) URL.revokeObjectURL(audioUrl);
    },
    [audioUrl]
  );


  /** Imports a video as the montage's backdrop (null removes it); rejects with VIDEO_UNREADABLE. */
  const onBackdropVideo = useCallback(async (file: File | null): Promise<void> => {
    const replace = (next: BackdropVideo | null) => {
      const old = backdropVideoNow.current;
      if (old) URL.revokeObjectURL(old.url);
      backdropVideoNow.current = next;
      setBackdropVideo(next);
    };
    if (!file) return replace(null);
    const url = URL.createObjectURL(file);
    try {
      const duration = await probeVideoDuration(url);
      replace({ name: file.name, url, duration });
    } catch (err) {
      URL.revokeObjectURL(url);
      throw err;
    }
  }, []);

  /** Unloads the audio file of the montage being left. */
  const clearAudioFile = useCallback(() => {
    const el = audioRef.current;
    if (el) {
      el.pause();
      el.removeAttribute('src');
      el.load();
    }
    setAudioUrl(null);
    setAudioName(null);
    setAudioDuration(0);
    setAudioPeaks([]);
  }, []);

  /** A fresh screen for another montage: its own voices, playhead, audio file and video. */
  const freshSession = useCallback(() => {
    clipAudioMapRef.current.clear();
    clearAudioFile();
    void onBackdropVideo(null);
    setSelectedIdx(0);
    setTime(0);
    setSessionKey((k) => k + 1);
  }, [clearAudioFile, onBackdropVideo]);

  const switchMontage = useCallback(
    (id: string) => {
      if (!libraryNow.current.items.some((m) => m.id === id)) return;
      setEditing(true);
      if (id === libraryNow.current.currentId) return;
      setLibrary((lib) => ({ ...lib, currentId: id }));
      freshSession();
    },
    [freshSession]
  );

  /** A new empty montage in the format picked on the dashboard, opened in the editor. */
  const newMontage = useCallback(
    (format?: VideoFormatId) => {
      setLibrary((lib) => addBlankMontage(lib, blankTitle, format));
      freshSession();
      setEditing(true);
    },
    [blankTitle, freshSession]
  );

  const openDashboard = useCallback(() => setEditing(false), []);
  const openEditor = useCallback(() => setEditing(true), []);

  /**
   * Deletes a montage and the voices only it spoke (every engine and voice they were made in).
   * The caller stops what plays first; the cache is emptied BEFORE the screen remounts, or the
   * new screen would read those voices back. Resolves with the count of voices deleted.
   */
  const deleteMontage = useCallback(
    async (id: string): Promise<number> => {
      const plan = removeMontage(libraryNow.current, id, blankTitle, presetsNow.current);
      if (!plan.removed) return 0;
      const voices = await deleteCachedVoicesByText(plan.orphanTexts);
      setLibrary((lib) => removeMontage(lib, id, blankTitle, presetsNow.current).lib);
      if (plan.wasCurrent) freshSession();
      return voices;
    },
    [blankTitle, freshSession]
  );

  useEffect(
    () => () => {
      audioCtxRef.current?.close().catch((err) => console.warn('[mascot-studio] audio context not closed:', err));
      const tts = sharedTtsCtxRef.current;
      if (tts && tts.state !== 'closed') tts.close().catch((err) => console.warn('[mascot-studio] TTS audio context not closed:', err));
    },
    []
  );

  /** Loudness of the loaded audio file right now (0..1), or null when nothing plays. */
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

  const onAudioFile = useCallback(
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
        audioCtxRef.current.resume().catch((err) => console.warn('[mascot-studio] audio did not resume:', err));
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
      audioEl.play().catch((err: unknown) => console.warn('[mascot-studio] audio file did not play:', err));
    },
    [audioUrl]
  );

  const onSaveVoiceProfile = useCallback((mascotId: string, profile: CharacterVoiceProfile) => {
    const normalized = getCharacterVoiceProfile({ [mascotId]: profile }, mascotId);
    setVoiceProfiles((prev) => {
      const next = { ...prev, [mascotId]: normalized };
      writeLocalVoiceProfiles(next);
      mergeHostState({ voiceProfiles: next }).catch((err) => console.warn('[mascot-studio] voice profile not saved in the app:', err));
      return next;
    });
  }, []);

  /** Opens a bundled scenario's montage by id (brought back if it was deleted); throws on an unknown id. */
  const loadScenario = useCallback(
    (scenarioId: string) => {
      const preset = presetsNow.current.find((p) => p.id === scenarioId);
      if (!preset) throw new Error(`Unknown scenarioId "${scenarioId}"`);
      const key = preset.id ?? preset.title;
      let entry = libraryNow.current.items.find((m) => m.presetId === key);
      if (!entry) {
        entry = { id: `preset:${key}:${Date.now().toString(36)}`, presetId: key, updatedAt: 0 };
        const added = entry;
        setLibrary((lib) => ({ ...lib, items: [added, ...lib.items] }));
      }
      const id = entry.id;
      setLibrary((lib) => ({ ...lib, currentId: id }));
      freshSession();
      setEditing(true);
      const rebuilt = normalizeTimeline(scenarioOf(entry, presetsNow.current));
      return { scenarioId, title: rebuilt.title, tracks: rebuilt.tracks.length, duration: rebuilt.totalDuration };
    },
    [freshSession]
  );

  /**
   * A film written elsewhere (an agent's, already checked by `parseTimelineJson`) joins the list
   * as a NEW montage, first and current, opened in the editor. The montage open before is kept
   * as it was: this never goes through `setScenario`, which writes into the current montage.
   */
  const importMontage = useCallback(
    (film: ScenarioTimeline) => {
      // Built outside the updater: its id is the answer, and an updater may run twice
      const entry = newMontageEntry(film);
      setLibrary((lib) => withNewMontage(lib, entry));
      freshSession();
      setEditing(true);
      const norm = normalizeTimeline(film);
      return { montageId: entry.id, title: norm.title, tracks: norm.tracks.length, duration: norm.totalDuration };
    },
    [freshSession]
  );

  const snapshot = useCallback((): TimelineSnapshot => {
    const norm = normalizeTimeline(scenario);
    const captioned = norm.tracks.flatMap((tr) => tr.clips).filter((c) => Boolean(c.caption?.trim()));
    return {
      title: norm.title,
      playing: tlDiagRef.current.playing,
      time,
      duration: norm.totalDuration,
      loadedVoices: captioned.filter((c) => clipAudioMapRef.current.has(c.id)).length,
      totalCaptioned: captioned.length,
    };
  }, [scenario, time]);

  return {
    audioRef,
    sessionKey,
    loadScenario,
    importMontage,
    editing,
    openEditor,
    openDashboard,
    /** What the dashboard shows and does. */
    dashboard: {
      montages,
      currentMontageId: library.currentId,
      onOpen: switchMontage,
      onNew: newMontage,
      onDelete: deleteMontage,
    },
    snapshot,
    speakAllActionRef,
    /** Props of TimelineStudio, except `studioSpec` and `t`. */
    props: {
      bg,
      setBg,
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
      voiceProfiles,
      onSaveVoiceProfile,
      speakAllActionRef,
      clipAudioMapRef,
      sharedTtsCtxRef,
      tlDiagRef,
      backdropVideo,
      onBackdropVideo,
      onOpenDashboard: openDashboard,
    },
  };
}

/** The mascot the screen's « capture studio » button adds: the selected vector character, or Bip. */
export function studioSpecOf(vector: object | undefined): MascotSpec {
  return { mascot: 'bip', style: 'cartoon', expression: 'happy', ...(vector ?? {}) } as MascotSpec;
}
