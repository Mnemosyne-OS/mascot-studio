/**
 * Screen 2, a character's dashboard: the creature in the middle, its elements around it
 * (a click on one opens its full palette over the stage, one at a time), its voice on the left, and on the right its key
 * expressions, favourite scenarios and stock lines.
 */
import { useEffect, useRef, useState } from 'react';
import { STYLE_IDS, THEME_IDS } from '@mascot-engine';
import { FurStage, VectorStage } from '../components/Stages';
import { shrinkImage } from '../components/shrinkImage';
import type { FurPuppet } from '../engines/furPuppet';
import { defaultMood, moodsOf } from '../engines/moods';
import { ElementPalette, elementSummary, FUR_ELEMENTS, type FurElement } from './ElementPalette';
import { lightKeysOf } from '../model/lights';
import { IconCopy, IconDice, IconPlay, IconPlus, IconStar, IconStop, IconTrash, IconFilm } from '../Icons';
import type { Key } from '../i18n/strings';
import {
  FUR_RENDERS,
  FUR_SCENARIOS,
  FUR_SCENARIO_LEN,
  LINE_CATEGORIES,
  newId,
  randomFur,
  toggleIn,
  type Character,
  type CharacterLine,
  type LineCategory,
} from '../model/characters';
import { playBuffer, synthesizeFor, voiceErrorKey } from '../voice/speak';
import { forgeVoiceFromPrompt, keepForgedVoice, releaseVoiceDesignSession, type ForgedVoiceTake, type HostVoiceCatalog } from '../voiceEngine';

type T = (key: Key, vars?: Record<string, string | number>) => string;
type Panel = FurElement | 'style' | 'theme' | null;

const LANGS = ['fr', 'en', 'es', 'de', 'pt', 'it', 'zh', 'ja'];

export function CharacterView({
  character: c,
  catalog,
  audio,
  onChange,
  onDuplicate,
  onDelete,
  onToMontage,
  t,
}: {
  character: Character;
  catalog: HostVoiceCatalog | null;
  audio: () => AudioContext;
  onChange: (patch: Partial<Character>) => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onToMontage: () => void;
  t: T;
}): JSX.Element {
  const [puppet, setPuppet] = useState<FurPuppet | null>(null);
  const [mood, setMood] = useState(defaultMood(c));
  const [scenario, setScenario] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [status, setStatus] = useState<{ kind: 'ok' | 'err' | 'busy'; text: string } | null>(null);
  const [speaking, setSpeaking] = useState<string | null>(null);
  const stopRef = useRef<(() => void) | null>(null);
  const [traitDraft, setTraitDraft] = useState('');
  const [lineDraft, setLineDraft] = useState('');
  const [lineCat, setLineCat] = useState<LineCategory>('hello');
  const [lineLang, setLineLang] = useState(c.voice.voice.length === 2 ? c.voice.voice : 'fr');
  const [catFilter, setCatFilter] = useState<LineCategory | 'all'>('all');
  const [voiceDesc, setVoiceDesc] = useState(c.voice.desc ?? '');
  const [take, setTake] = useState<ForgedVoiceTake | null>(null);
  const fur = c.fur ?? {};

  // A new character on screen: reset what belongs to the previous one
  useEffect(() => {
    setMood(defaultMood(c));
    setScenario(null);
    setPanel(null);
    setStatus(null);
    setTake(null);
    setVoiceDesc(c.voice.desc ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [c.id]);

  // The fur stage follows the settings, the mood and the scenario
  useEffect(() => {
    if (!puppet || c.engine !== 'fur') return;
    puppet.send({ cfg: c.fur ?? {}, mood: scenario ? undefined : mood, scenario });
  }, [puppet, c.fur, c.engine, mood, scenario]);

  // A changed look gets a new deck photo, taken a moment after the last change
  useEffect(() => {
    if (!puppet || c.engine !== 'fur' || c.thumb) return undefined;
    const timer = setTimeout(() => {
      puppet
        .snapshot(c.favMoods[0] ?? 'joie')
        .then((png) => shrinkImage(png))
        .then((thumb) => onChange({ thumb }))
        .catch((err) => console.warn('[mascot-studio] deck photo not taken:', err));
    }, 1200);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [puppet, c.fur, c.thumb]);

  // A voice described in words holds a model in the app: it is handed back when the sheet closes
  const designed = useRef(false);
  useEffect(
    () => () => {
      stopRef.current?.();
      if (designed.current) releaseVoiceDesignSession();
    },
    []
  );

  const setFur = (key: string, value: string | number) => onChange({ fur: { ...fur, [key]: value }, thumb: undefined });
  // A slider or a dragged handle sends a change per pointer move; the creature is rebuilt and the
  // cast saved at most once per frame, like the stage's own editor did
  const liveFur = useRef(fur);
  liveFur.current = fur;
  const pendingFur = useRef<Record<string, string | number> | null>(null);
  const furFrame = useRef(0);
  const flushFur = () => {
    furFrame.current = 0;
    const p = pendingFur.current;
    pendingFur.current = null;
    if (p) onChange({ fur: { ...liveFur.current, ...p }, thumb: undefined });
  };
  const patchFur = (patch: Record<string, string | number>, live?: boolean) => {
    pendingFur.current = { ...pendingFur.current, ...patch };
    if (!live) {
      if (furFrame.current) cancelAnimationFrame(furFrame.current);
      flushFur();
    } else if (!furFrame.current) furFrame.current = requestAnimationFrame(flushFur);
  };
  useEffect(() => () => cancelAnimationFrame(furFrame.current), []);

  const speak = async (id: string, text: string) => {
    stopRef.current?.();
    setSpeaking(id);
    setStatus({ kind: 'busy', text: t('voice.generating') });
    try {
      const actx = audio();
      if (actx.state === 'suspended') await actx.resume();
      const res = await synthesizeFor(actx, c.voice, text, catalog, c.vector?.mascot);
      setStatus(res.fallbackFrom ? { kind: 'ok', text: t('voice.fallback', { engine: res.engine }) } : null);
      if (puppet) puppet.send({ talk: true });
      await playBuffer(actx, res.buffer, (stop) => {
        stopRef.current = stop;
      });
    } catch (err) {
      console.error('[mascot-studio] line not spoken:', err);
      setStatus({ kind: 'err', text: t(voiceErrorKey(err)) });
    } finally {
      if (puppet) puppet.send({ talk: false });
      setSpeaking(null);
      stopRef.current = null;
    }
  };

  const designVoice = async () => {
    if (!voiceDesc.trim()) return;
    setStatus({ kind: 'busy', text: t('voice.designing') });
    try {
      const actx = audio();
      if (actx.state === 'suspended') await actx.resume();
      designed.current = true;
      const res = await forgeVoiceFromPrompt(actx, { traits: [], free: voiceDesc.trim(), lang: c.voice.voice.length === 2 ? c.voice.voice : 'fr' });
      setTake(res);
      setStatus(null);
      await playBuffer(actx, res.buffer);
    } catch (err) {
      console.error('[mascot-studio] voice not designed:', err);
      setStatus({ kind: 'err', text: t(voiceErrorKey(err)) });
    }
  };

  const keepVoice = async () => {
    if (!take) return;
    try {
      const kept = await keepForgedVoice(take.id, c.name);
      onChange({ voice: { ...c.voice, engine: 'qwen3', clone: kept.name, desc: voiceDesc.trim() } });
      setTake(null);
      setStatus({ kind: 'ok', text: t('voice.kept', { name: kept.label }) });
    } catch (err) {
      console.error('[mascot-studio] voice not kept:', err);
      setStatus({ kind: 'err', text: t('voice.err.failed') });
    }
  };

  const addLine = () => {
    const text = lineDraft.trim();
    if (!text) return;
    const l: CharacterLine = { id: newId('l'), text, lang: lineLang, cat: lineCat };
    onChange({ lines: [...c.lines, l] });
    setLineDraft('');
  };

  const addTrait = () => {
    const v = traitDraft.trim();
    if (v && !c.traits.includes(v)) onChange({ traits: [...c.traits, v] });
    setTraitDraft('');
  };

  const nodes: { id: Exclude<Panel, null>; value?: string; swatch?: string }[] =
    c.engine === 'fur'
      ? FUR_ELEMENTS.map((id) => ({ id, ...elementSummary(id, c.fur, t) }))
      : [
          { id: 'style', value: t(`style.${c.vector?.style ?? 'cartoon'}` as Key) },
          { id: 'theme', value: c.vector?.theme ?? 'kawaii' },
        ];

  const tiles = (key: string, values: readonly string[], prefix: string, current: unknown, apply: (v: string) => void) => (
    <div className="chips" key={key}>
      {values.map((v) => (
        <button key={v} type="button" className={`chip-tile${current === v ? ' chosen' : ''}`} onClick={() => apply(v)}>
          {t(`${prefix}.${v}` as Key)}
        </button>
      ))}
    </div>
  );

  const lines = c.lines.filter((l) => catFilter === 'all' || l.cat === catFilter);

  return (
    <div className="char">
      <div className="char-col">
        <section className="card">
          <input className="name-input" value={c.name} onChange={(e) => onChange({ name: e.target.value })} aria-label={t('char.name')} />
          <div className="muted">
            {t(`fam.${c.family}` as Key)} · {t(c.engine === 'fur' ? 'char.engine.fur' : 'char.engine.vector')}
          </div>
          <div className="stats">
            <div>
              <strong>{moodsOf(c).length}</strong>
              <span className="muted small">{t('char.stat.moods')}</span>
            </div>
            <div>
              <strong>{c.favMoods.length}</strong>
              <span className="muted small">{t('char.stat.keys')}</span>
            </div>
            <div>
              <strong>{c.favScenarios.length}</strong>
              <span className="muted small">{t('char.stat.scenarios')}</span>
            </div>
            <div>
              <strong>{c.lines.length}</strong>
              <span className="muted small">{t('char.stat.lines')}</span>
            </div>
          </div>
          <div className="chips">
            {c.traits.map((tr) => (
              <button key={tr} type="button" className="tag removable" title={t('char.traitRemove')} onClick={() => onChange({ traits: c.traits.filter((x) => x !== tr) })}>
                {tr} ✕
              </button>
            ))}
            <input
              className="trait-input"
              value={traitDraft}
              onChange={(e) => setTraitDraft(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addTrait()}
              placeholder={t('char.traitAdd')}
              aria-label={t('char.traitAdd')}
            />
          </div>
          <div className="row">
            <button type="button" onClick={onDuplicate}>
              <IconCopy /> {t('char.duplicate')}
            </button>
            {!c.builtin && (
              <button type="button" className="danger" onClick={onDelete}>
                <IconTrash /> {t('char.delete')}
              </button>
            )}
          </div>
        </section>

        <section className="card">
          <h3>{t('voice.title')}</h3>
          <div className="voice-now">
            <button type="button" className="icon-btn round primary" aria-label={t('voice.listen')} onClick={() => speak('sample', c.lines[0]?.text ?? t('voice.sample', { name: c.name }))}>
              {speaking === 'sample' ? <IconStop /> : <IconPlay />}
            </button>
            <div>
              <strong>{c.voice.clone ?? t('voice.noClone')}</strong>
              <div className="muted small">
                {c.voice.engine} · {c.voice.voice.toUpperCase()}
              </div>
            </div>
          </div>
          <div className="form-grid">
            <label>
              <span>{t('voice.engine')}</span>
              <select value={c.voice.engine} onChange={(e) => onChange({ voice: { ...c.voice, engine: e.target.value, ...(e.target.value === 'qwen3' ? {} : { clone: undefined }) } })}>
                {(catalog?.engines.length ? catalog.engines.map((e) => e.id) : ['qwen3', 'piper']).map((id) => (
                  <option key={id} value={id}>
                    {id}
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>{t('voice.language')}</span>
              <select value={c.voice.voice} onChange={(e) => onChange({ voice: { ...c.voice, voice: e.target.value } })}>
                {(c.voice.engine === 'piper' && catalog?.piperVoices.length ? catalog.piperVoices : LANGS).map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            {c.voice.engine === 'qwen3' && (
              <label>
                <span>{t('voice.clone')}</span>
                <select value={c.voice.clone ?? ''} onChange={(e) => onChange({ voice: { ...c.voice, clone: e.target.value || undefined } })}>
                  <option value="">{t('voice.noClone')}</option>
                  {(catalog?.clones ?? []).map((cl) => (
                    <option key={cl.name} value={cl.name}>
                      {cl.name}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <label>
              <span>{t('voice.speed', { n: (c.voice.speed ?? 1).toFixed(2) })}</span>
              <input type="range" min={0.7} max={1.4} step={0.05} value={c.voice.speed ?? 1} onChange={(e) => onChange({ voice: { ...c.voice, speed: Number(e.target.value) } })} />
            </label>
          </div>
          <label className="stack">
            <span className="muted small">{t('voice.describe')}</span>
            <textarea rows={2} value={voiceDesc} onChange={(e) => setVoiceDesc(e.target.value)} />
          </label>
          <div className="row">
            {take ? (
              <>
                <button type="button" onClick={designVoice}>
                  {t('voice.again')}
                </button>
                <button type="button" className="primary" onClick={keepVoice}>
                  {t('voice.keep')}
                </button>
              </>
            ) : (
              <button type="button" className="primary" disabled={!voiceDesc.trim() || status?.kind === 'busy'} onClick={designVoice}>
                {t('voice.design')}
              </button>
            )}
          </div>
          {status && <p className={`status ${status.kind}`}>{status.text}</p>}
        </section>
      </div>

      <section className="char-stage card">
        <div className="toolbar">
          {c.engine === 'fur' ? (
            <>
              <div className="chips" role="group" aria-label={t('char.render')}>
                {FUR_RENDERS.map((r) => (
                  <button key={r} type="button" className={`chip-tile${(fur.render ?? 'fourrure') === r ? ' chosen' : ''}`} onClick={() => setFur('render', r)}>
                    {t(`style.${r}` as Key)}
                  </button>
                ))}
              </div>
              <div className="spacer" />
              <button
                type="button"
                className="icon-btn"
                title={t('char.random')}
                aria-label={t('char.random')}
                onClick={() => onChange({ fur: { ...randomFur(Math.random, { render: fur.render ?? 'fourrure', night: fur.night ?? 0 }), ...lightKeysOf(fur) }, thumb: undefined })}
              >
                <IconDice />
              </button>
              <div className="segmented" role="group" aria-label={t('char.light')}>
                <button type="button" className={Number(fur.night ?? 0) === 0 ? 'chosen' : ''} onClick={() => setFur('night', 0)}>
                  {t('char.day')}
                </button>
                <button type="button" className={Number(fur.night ?? 0) === 1 ? 'chosen' : ''} onClick={() => setFur('night', 1)}>
                  {t('char.night')}
                </button>
                <button type="button" className={Number(fur.night ?? 0) === 2 ? 'chosen' : ''} onClick={() => setFur('night', 2)}>
                  {t('char.spot')}
                </button>
              </div>
            </>
          ) : (
            <span className="muted">{t('char.vectorHint')}</span>
          )}
        </div>
        <div className="stage-box">
          {c.engine === 'fur' ? <FurStage className="stage-frame" title={c.name} onPuppet={setPuppet} /> : <VectorStage className="stage-canvas" character={c} expression={mood} talk={speaking !== null} />}
          {c.engine === 'fur' && !puppet && <span className="stage-loading" role="status" aria-label={t('stage.loading')} title={t('stage.loading')} />}
          <span className="stage-badge">{scenario ? t(`scen.${scenario}` as Key) : t(`mood.${mood}` as Key)}</span>
          {c.engine === 'fur' && panel && panel !== 'style' && panel !== 'theme' && <ElementPalette element={panel} cfg={fur} onChange={patchFur} onClose={() => setPanel(null)} t={t} />}
        </div>
        <div className="nodes">
          {nodes.map((n) => (
            <button key={n.id} type="button" className={`node${panel === n.id ? ' chosen' : ''}`} onClick={() => setPanel(panel === n.id ? null : n.id)}>
              <span className="muted small">{t(`node.${n.id}` as Key)}</span>
              {n.swatch ? <span className="swatch small" style={{ background: n.swatch }} aria-hidden="true" /> : <span>{n.value}</span>}
            </button>
          ))}
        </div>
        {(panel === 'style' || panel === 'theme') && (
          <div className="panel">
            {panel === 'style' && c.vector && tiles('style', STYLE_IDS, 'style', c.vector.style, (v) => onChange({ vector: { ...c.vector!, style: v } }))}
            {panel === 'theme' && c.vector && (
              <div className="chips">
                {THEME_IDS.map((v) => (
                  <button key={v} type="button" className={`chip-tile${c.vector!.theme === v ? ' chosen' : ''}`} onClick={() => onChange({ vector: { ...c.vector!, theme: v } })}>
                    {v}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
        <div className="row end">
          <button type="button" className="primary" onClick={onToMontage}>
            <IconFilm /> {t('char.toMontage')}
          </button>
        </div>
      </section>

      <div className="char-col wide">
        <section className="card">
          <div className="card-head">
            <h3>{t('char.keyMoods')}</h3>
            <span className="muted small">{t('char.keyCount', { n: c.favMoods.length })}</span>
          </div>
          <div className="mood-grid">
            {moodsOf(c).map((m) => {
              const fav = c.favMoods.includes(m);
              return (
                <div key={m} className={`mood-tile${mood === m && !scenario ? ' chosen' : ''}`}>
                  <button
                    type="button"
                    className="mood-main"
                    onClick={() => {
                      setScenario(null);
                      setMood(m);
                    }}
                  >
                    {t(`mood.${m}` as Key)}
                  </button>
                  <button type="button" className={`star${fav ? ' on' : ''}`} aria-label={t(fav ? 'char.unstar' : 'char.star')} aria-pressed={fav} onClick={() => onChange({ favMoods: toggleIn(c.favMoods, m, !fav) })}>
                    <IconStar filled={fav} />
                  </button>
                </div>
              );
            })}
          </div>
        </section>

        {c.engine === 'fur' && (
          <section className="card">
            <h3>{t('char.scenarios')}</h3>
            {FUR_SCENARIOS.map((s) => {
              const fav = c.favScenarios.includes(s);
              const on = scenario === s;
              return (
                <div key={s} className={`list-row${on ? ' chosen' : ''}`}>
                  <button type="button" className="icon-btn round" aria-label={t(on ? 'char.stop' : 'char.play')} onClick={() => setScenario(on ? null : s)}>
                    {on ? <IconStop /> : <IconPlay />}
                  </button>
                  <span className="grow">{t(`scen.${s}` as Key)}</span>
                  <span className="muted small">{FUR_SCENARIO_LEN[s]} s</span>
                  <button type="button" className={`star${fav ? ' on' : ''}`} aria-label={t(fav ? 'char.unstar' : 'char.star')} aria-pressed={fav} onClick={() => onChange({ favScenarios: toggleIn(c.favScenarios, s, !fav) })}>
                    <IconStar filled={fav} />
                  </button>
                </div>
              );
            })}
          </section>
        )}

        <section className="card">
          <div className="card-head">
            <h3>{t('char.lines')}</h3>
            <div className="chips">
              {(['all', ...LINE_CATEGORIES] as const).map((k) => (
                <button key={k} type="button" className={`chip-tile${catFilter === k ? ' chosen' : ''}`} onClick={() => setCatFilter(k)}>
                  {t(`cat.${k}` as Key)}
                </button>
              ))}
            </div>
          </div>
          {lines.length === 0 && <p className="muted small">{t('char.noLines')}</p>}
          {lines.map((l) => (
            <div key={l.id} className="list-row">
              <button type="button" className="icon-btn round info" aria-label={t('voice.listen')} onClick={() => (speaking === l.id ? stopRef.current?.() : speak(l.id, l.text))}>
                {speaking === l.id ? <IconStop /> : <IconPlay />}
              </button>
              <span className="grow">{l.text}</span>
              <span className="muted small">{l.lang.toUpperCase()}</span>
              <button type="button" className="icon-btn" aria-label={t('char.lineDelete')} onClick={() => onChange({ lines: c.lines.filter((x) => x.id !== l.id) })}>
                <IconTrash />
              </button>
            </div>
          ))}
          <div className="add-line">
            <input value={lineDraft} onChange={(e) => setLineDraft(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addLine()} placeholder={t('char.linePlaceholder')} aria-label={t('char.linePlaceholder')} />
            <select value={lineCat} onChange={(e) => setLineCat(e.target.value as LineCategory)} aria-label={t('char.lineCat')}>
              {LINE_CATEGORIES.map((k) => (
                <option key={k} value={k}>
                  {t(`cat.${k}` as Key)}
                </option>
              ))}
            </select>
            <select value={lineLang} onChange={(e) => setLineLang(e.target.value)} aria-label={t('voice.language')}>
              {LANGS.map((v) => (
                <option key={v} value={v}>
                  {v.toUpperCase()}
                </option>
              ))}
            </select>
            <button type="button" className="icon-btn" aria-label={t('char.lineAdd')} onClick={addLine}>
              <IconPlus />
            </button>
          </div>
        </section>
      </div>
    </div>
  );
}
