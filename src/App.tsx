/**
 * MascotStudio: the deck of characters (chubi creatures first), each character's dashboard,
 * and the multi-track montage (TimelineStudio, restored from 0.1). Fur creatures come from
 * the fur stage (fur/stage.html), the others from mascot-lib's vector engine.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import manifest from '../mnemo-plugin.json';
import { mascotStudioAgentHandlers, type LookPatch, type StudioDoor, type StudioStateSnapshot, type ViewId } from './agentActions';
import { FurStage } from './components/Stages';
import { shrinkImage } from './components/shrinkImage';
import type { FurPuppet } from './engines/furPuppet';
import { requestWindowMode, sdk } from './host';
import { useI18n } from './i18n/useI18n';
import { ConfirmDialog } from './components/ConfirmDialog';
import { IconFilm, IconGrid, IconStudio, KraboLogo } from './Icons';
import { allowHostWrites, defaultCast, hasLocalCopy, hostWritesAllowed, localCastUnconfirmed, readHostCopy, readLocalCast, saveCast, watchHostSaves } from './model/castStore';
import { createFurCharacter, duplicateCharacter, localizeNames, newId, shapePatch, updateCharacter, type Character, type FurConfig } from './model/characters';
import type { CharacterVoiceProfile } from './voiceProfiles';
import { MontageDashboard } from './montage/MontageDashboard';
import { studioSpecOf, useLegacyTimeline } from './montage/useLegacyTimeline';
import TimelineStudio from './TimelineStudio';
import { UpdateNotice } from './UpdateNotice';
import { StudioFar } from './far/StudioFar';
import { decideFar } from './far/farModel';
import { onHostConfig } from './sdk/mnemo-sdk';
import { CharacterView } from './views/CharacterView';
import { DeckView } from './views/DeckView';
import { fetchHostVoiceCatalog, type HostVoiceCatalog } from './voiceEngine';

const FUR_KEYS: Partial<Record<keyof LookPatch, string>> = {
  render: 'render',
  shape: 'shape',
  color: 'fur',
  eyes: 'eyeStyle',
  mouth: 'mouth',
  ears: 'ears',
  accessory: 'acc',
  costume: 'costume',
};
/** Delays between two tries to read the app's copy after a failure. */
const HOST_RETRY_MS = [5_000, 15_000, 30_000, 60_000];

/** Same characters, deck photos and dates aside (those change by themselves). */
function sameCast(a: Character[], b: Character[]): boolean {
  const key = (cs: Character[]) => JSON.stringify(cs.map(({ thumb: _t, updatedAt: _u, ...rest }) => rest));
  return a === b || key(a) === key(b);
}

/** How long the door waits for the montage screen to mount its speak-all runner. */
const MONTAGE_WAIT_MS = 6000;

/** Takes the deck photo of every fur creature that has none, one after the other, off screen. */
function ThumbMaker({ pending, onThumb }: { pending: Character[]; onThumb: (id: string, thumb: string) => void }): JSX.Element | null {
  const [puppet, setPuppet] = useState<FurPuppet | null>(null);
  const next = pending[0];
  useEffect(() => {
    if (!puppet || !next?.fur) return undefined;
    let alive = true;
    puppet.send({ cfg: next.fur });
    const timer = setTimeout(() => {
      puppet
        .snapshot(next.favMoods[0] ?? 'joie')
        .then((png) => shrinkImage(png))
        .then((thumb) => alive && onThumb(next.id, thumb))
        .catch((err) => {
          console.warn('[mascot-studio] deck photo not taken for', next.id, err);
          // A placeholder keeps the queue moving; opening the character retakes it
          if (alive) onThumb(next.id, '');
        });
    }, 600);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [puppet, next, onThumb]);
  if (!next) return null;
  return (
    <div className="offstage" aria-hidden="true">
      <FurStage className="capture-stage" title={next.name} onPuppet={setPuppet} />
    </div>
  );
}

export default function App(): JSX.Element {
  const { t, lang } = useI18n();
  // Distance view (far/farModel): the zoom can only be learned from the host,
  // and an unknown zoom keeps the normal view.
  const [zoom, setZoom] = useState<number | undefined>(undefined);
  const [far, setFar] = useState(false);
  useEffect(
    () =>
      onHostConfig(
        (cfg) => {
          const z = cfg.zoom;
          if (typeof z !== 'number') return;
          setZoom(z);
          setFar((wasFar) => decideFar(z, wasFar));
        },
        { apply: false }
      ),
    []
  );
  const [cast, setCast] = useState<Character[]>(readLocalCast);
  const [view, setView] = useState<ViewId>('deck');
  const [selectedId, setSelectedId] = useState<string>(() => readLocalCast()[0]?.id ?? 'chubi');
  const [catalog, setCatalog] = useState<HostVoiceCatalog | null>(null);
  const [ready, setReady] = useState(() => {
    const local = hasLocalCopy();
    // A local cast saved while the app's copy was unreadable may be the defaults: read the copy again
    if (local && !localCastUnconfirmed()) allowHostWrites();
    return local;
  });
  const [saveFailed, setSaveFailed] = useState(false);
  const [hostUnread, setHostUnread] = useState(false);
  const [hostRefused, setHostRefused] = useState<string | null>(null);
  const [thumbTried, setThumbTried] = useState<Set<string>>(() => new Set());
  const audioRef = useRef<AudioContext | null>(null);
  const timeline = useLegacyTimeline(t('tl.newMontage'), lang);

  const selected = cast.find((c) => c.id === selectedId) ?? cast[0];

  // Builtins with a name per language (the Christmas pack) follow the interface language
  useEffect(() => {
    setCast((c) => localizeNames(c, lang));
  }, [lang, cast]);

  // localStorage came back empty (new origin, wiped profile): bring back the host copy first.
  // A failed read is tried again; until one succeeds the cast is saved in this window only.
  const castNow = useRef(cast);
  castNow.current = cast;
  useEffect(() => {
    // Already read in this page (the studio was mounted again): nothing to wait for
    if (hostWritesAllowed()) {
      setReady(true);
      return undefined;
    }
    let alive = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const start = defaultCast();
    const attempt = (n: number) => {
      readHostCopy()
        .then((copy) => {
          if (!alive) return;
          setHostUnread(false);
          // The copy replaces only the defaults, never a cast the person changed meanwhile
          if (copy?.cast && sameCast(castNow.current, start)) setCast(copy.cast);
        })
        .catch((err) => {
          console.warn('[mascot-studio] host copy not read:', err);
          if (!alive) return;
          setHostUnread(true);
          if (n < HOST_RETRY_MS.length) timer = setTimeout(() => attempt(n + 1), HOST_RETRY_MS[n]);
        })
        .finally(() => alive && setReady(true));
    };
    attempt(0);
    return () => {
      alive = false;
      if (timer) clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => watchHostSaves(setHostRefused), []);

  // Nothing is written before the host copy had its chance, or the defaults would replace it
  useEffect(() => {
    if (ready) setSaveFailed(!saveCast(cast));
  }, [ready, cast]);

  useEffect(() => {
    let alive = true;
    fetchHostVoiceCatalog()
      .then((c) => alive && setCatalog(c))
      .catch((err) => console.warn('[mascot-studio] voice catalog not read:', err));
    return () => {
      alive = false;
    };
  }, []);

  useEffect(
    () => () => {
      audioRef.current?.close().catch((err) => console.warn('[mascot-studio] audio context not closed:', err));
    },
    []
  );
  const audio = useCallback(() => (audioRef.current ??= new AudioContext()), []);

  const patchCharacter = useCallback((id: string, patch: Partial<Character>) => setCast((cs) => updateCharacter(cs, id, patch)), []);
  // A voice chosen for a creature in the montage is the creature's voice
  const onCastVoice = useCallback(
    (id: string, profile: CharacterVoiceProfile) =>
      setCast((cs) => {
        const c = cs.find((x) => x.id === id);
        if (!c) return cs;
        const { clone: _old, ...rest } = c.voice;
        const voice = { ...rest, engine: profile.engine, voice: profile.voice, ...(profile.engine === 'qwen3' && profile.clone ? { clone: profile.clone } : {}) } as Character['voice'];
        return updateCharacter(cs, id, { voice });
      }),
    []
  );
  const onThumb = useCallback((id: string, thumb: string) => {
    // Only a failed photo is not retried: a look changed later (by the agent too) needs a new one
    if (thumb) setCast((cs) => updateCharacter(cs, id, { thumb }));
    else setThumbTried((s) => new Set(s).add(id));
  }, []);

  const open = (id: string) => {
    setSelectedId(id);
    setView('character');
  };
  const create = (c: Character) => {
    setCast((cs) => [...cs, c]);
    open(c.id);
  };
  const duplicate = () => {
    if (!selected) return;
    const copy = duplicateCharacter(selected);
    setCast((cs) => [...cs, copy]);
    setSelectedId(copy.id);
  };
  // A deletion is asked first (ConfirmDialog), then done
  const [askDelete, setAskDelete] = useState(false);
  const remove = () => {
    if (!selected || selected.builtin) return;
    setAskDelete(false);
    setCast((cs) => cs.filter((c) => c.id !== selected.id));
    setView('deck');
  };
  const toMontage = () => setView('montage');

  // The agent door reads and writes the latest state through refs
  const live = useRef({ cast, view, selectedId, catalog, snapshot: timeline.snapshot, loadScenario: timeline.loadScenario, importMontage: timeline.importMontage, openEditor: timeline.openEditor });
  live.current = { cast, view, selectedId, catalog, snapshot: timeline.snapshot, loadScenario: timeline.loadScenario, importMontage: timeline.importMontage, openEditor: timeline.openEditor };

  const doorRef = useRef<StudioDoor | null>(null);
  doorRef.current = {
    getState: (): StudioStateSnapshot => {
      const s = live.current;
      return {
        view: s.view,
        selected: s.selectedId,
        characters: s.cast.map((c) => ({ id: c.id, name: c.name, family: c.family, engine: c.engine, lines: c.lines.length, favMoods: c.favMoods })),
        montage: s.snapshot(),
      };
    },
    createCharacter: (name, render, shape, color) => {
      const c = createFurCharacter(name, render, shape, color);
      live.current.cast = [...live.current.cast, c];
      setCast((cs) => [...cs, c]);
      return c;
    },
    configureCharacter: (id, p) => {
      const c = live.current.cast.find((x) => x.id === id)!;
      const patch: Partial<Character> = {};
      if (p.name) patch.name = p.name;
      if (c.engine === 'fur') {
        const fur: FurConfig = { ...(c.fur ?? {}) };
        for (const [k, key] of Object.entries(FUR_KEYS)) {
          const v = p[k as keyof LookPatch];
          if (typeof v === 'string' && key) fur[key] = v;
        }
        if (typeof p.night === 'boolean') fur.night = p.night ? 1 : 0;
        // A preset replaces the body numbers too, or a hand-drawn silhouette would stay
        if (p.shape) Object.assign(fur, shapePatch(p.shape));
        patch.fur = fur;
        patch.thumb = undefined;
      } else if (c.vector) {
        patch.vector = { ...c.vector, ...(p.style ? { style: p.style } : {}), ...(p.theme ? { theme: p.theme } : {}) };
      }
      const next = { ...c, ...patch };
      live.current.cast = live.current.cast.map((x) => (x.id === id ? next : x));
      setCast((cs) => updateCharacter(cs, id, patch));
      return next;
    },
    setVoice: (id, v) => {
      const c = live.current.cast.find((x) => x.id === id)!;
      // A clone that does not exist is refused, never replaced by another voice
      const clones = live.current.catalog?.clones.map((cl) => cl.name);
      if (v.clone && clones && !clones.includes(v.clone)) throw new Error(`Unknown clone "${v.clone}". Known clones: ${clones.join(', ') || 'none'}`);
      const voice = { ...c.voice, ...Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined && x !== '')) };
      // Same rule as the sheet: a clone belongs to qwen3; an empty clone clears it
      if (v.clone === '' || voice.engine !== 'qwen3') delete voice.clone;
      const next = { ...c, voice };
      live.current.cast = live.current.cast.map((x) => (x.id === id ? next : x));
      setCast((cs) => updateCharacter(cs, id, { voice }));
      return next;
    },
    addLine: (id, text, cat, lineLang) => {
      const c = live.current.cast.find((x) => x.id === id)!;
      const lines = [...c.lines, { id: newId('l'), text, cat, lang: lineLang }];
      const next = { ...c, lines };
      live.current.cast = live.current.cast.map((x) => (x.id === id ? next : x));
      setCast((cs) => updateCharacter(cs, id, { lines }));
      return next;
    },
    loadScenario: (scenarioId) => {
      const out = live.current.loadScenario(scenarioId);
      setView('montage');
      return out;
    },
    importMontage: (film) => {
      const out = live.current.importMontage(film);
      setView('montage');
      return out;
    },
    openView: (v, id) => {
      if (id) setSelectedId(id);
      // The agent's montage is the editor of the current montage, never the dashboard
      if (v === 'montage') live.current.openEditor();
      setView(v);
    },
    generateVoices: async () => {
      live.current.openEditor();
      setView('montage');
      const until = Date.now() + MONTAGE_WAIT_MS;
      while (!timeline.speakAllActionRef.current && Date.now() < until) await new Promise((r) => setTimeout(r, 100));
      const runner = timeline.speakAllActionRef.current;
      if (!runner) throw new Error('MONTAGE_NOT_READY');
      return { generated: await runner() };
    },
  };

  useEffect(() => {
    const door = (): StudioDoor => doorRef.current!;
    const sub = sdk.onAgentActions(
      mascotStudioAgentHandlers({
        getState: () => door().getState(),
        createCharacter: (...a) => door().createCharacter(...a),
        configureCharacter: (...a) => door().configureCharacter(...a),
        setVoice: (...a) => door().setVoice(...a),
        addLine: (...a) => door().addLine(...a),
        loadScenario: (id) => door().loadScenario(id),
        importMontage: (film) => door().importMontage(film),
        openView: (v, id) => door().openView(v, id),
        generateVoices: () => door().generateVoices(),
      })
    );
    sub.ready.catch((err: unknown) => console.warn('[mascot-studio] agent actions not registered:', err instanceof Error ? err.message : err));
    return () => sub.off();
  }, []);

  const pendingThumbs = cast.filter((c) => c.engine === 'fur' && !c.thumb && !thumbTried.has(c.id) && !(view === 'character' && c.id === selected?.id));

  const tabs: { id: ViewId; label: string; icon: JSX.Element }[] = [
    { id: 'deck', label: t('tab.deck'), icon: <IconGrid /> },
    { id: 'character', label: selected ? t('tab.character', { name: selected.name }) : t('tab.characterNone'), icon: <IconStudio /> },
    { id: 'montage', label: t('tab.montage'), icon: <IconFilm /> },
  ];

  return (
    <div className={far ? 'app is-far' : 'app'}>
      <header className="topbar">
        <span className="brand">
          <KraboLogo size={22} />
          <strong>MascotStudio</strong>
        </span>
        <nav className="tabs" role="tablist" aria-label={t('tab.list')}>
          {tabs.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={view === x.id} className={view === x.id ? 'chosen' : ''} onClick={() => setView(x.id)}>
              {x.icon}
              <span>{x.label}</span>
            </button>
          ))}
        </nav>
        <div className="spacer" />
      </header>
      <UpdateNotice sdk={sdk} bundledVersion={manifest.version} initialLang={lang} />
      {saveFailed && <p className="status err banner">{t('app.saveFailed')}</p>}
      {hostUnread && <p className="status err banner">{t('app.hostUnread')}</p>}
      {hostRefused && <p className="status err banner">{t(/TOO_LARGE/.test(hostRefused) ? 'app.hostTooLarge' : 'app.hostRefused', { code: hostRefused })}</p>}
      <main className="body">
        {view === 'deck' && <DeckView cast={cast} selectedId={selected?.id ?? ''} onOpen={open} onCreate={create} t={t} />}
        {view === 'character' && selected && (
          <CharacterView
            character={selected}
            catalog={catalog}
            audio={audio}
            onChange={(patch) => patchCharacter(selected.id, patch)}
            onDuplicate={duplicate}
            onDelete={() => setAskDelete(true)}
            onToMontage={toMontage}
            t={t}
          />
        )}
        {view === 'montage' &&
          (timeline.editing ? (
            <TimelineStudio key={timeline.sessionKey} {...timeline.props} studioSpec={studioSpecOf(selected?.vector)} cast={cast} onCastVoice={onCastVoice} t={t} />
          ) : (
            <MontageDashboard {...timeline.dashboard} t={t} />
          ))}
      </main>
      {askDelete && selected && (
        <ConfirmDialog
          title={t('char.deleteQ', { name: selected.name })}
          confirmLabel={t('char.delete')}
          cancelLabel={t('montage.cancel')}
          onCancel={() => setAskDelete(false)}
          onConfirm={remove}
        />
      )}
      {view === 'deck' && <ThumbMaker pending={pendingThumbs} onThumb={onThumb} />}
      {/* The montage's audio file plays here, so it keeps playing across tabs */}
      <audio ref={timeline.audioRef} hidden />
      {far && typeof zoom === 'number' && (
        <StudioFar zoom={zoom} cast={cast} selectedId={selected?.id ?? ''} onView={setView} onOpen={open} onFullscreen={() => requestWindowMode('max')} t={t} />
      )}
    </div>
  );
}
