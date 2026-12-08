/**
 * Screen 1, the deck: every character, Chubis first, filtered by family and style, in three
 * thumbnail sizes. Each family folds away. A "+" card after the Chubis makes a new one and opens
 * its sheet, where everything about it is set.
 */
import { useMemo, useState } from 'react';
import { STYLE_IDS } from '@mascot-engine';
import { CharacterThumb } from '../components/Stages';
import { IconChevronDown, IconChevronRight, IconGridLarge, IconGridMedium, IconGridSmall, IconPlus, IconSearch, IconStar } from '../Icons';
import type { Key } from '../i18n/strings';
import {
  createFurCharacter,
  FAMILIES,
  FUR_COLORS,
  FUR_RENDERS,
  FUR_SHAPES,
  styleOf,
  type Character,
  type Family,
} from '../model/characters';

type Size = 's' | 'm' | 'l';
const SIZE_KEY = 'mascot-studio.deckSize';
const FOLDED_KEY = 'mascot-studio.deckFolded';
const THUMB: Record<Size, number> = { s: 64, m: 104, l: 160 };

function readSize(): Size {
  try {
    const v = localStorage.getItem(SIZE_KEY);
    return v === 's' || v === 'l' ? v : 'm';
  } catch (err) {
    console.warn('[mascot-studio] deck size not read:', err);
    return 'm';
  }
}

function readFolded(): Set<Family> {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(FOLDED_KEY) ?? '[]');
    return new Set(Array.isArray(v) ? (v.filter((f) => (FAMILIES as readonly unknown[]).includes(f)) as Family[]) : []);
  } catch (err) {
    console.warn('[mascot-studio] folded families not read:', err);
    return new Set();
  }
}

const NAMES = ['Pompon', 'Grumi', 'Floc', 'Bidule', 'Plume', 'Zouzou', 'Nougat', 'Frimousse', 'Tartine', 'Mistigri'];
const hasFavs = (c: Character): boolean => c.favMoods.length + c.favScenarios.length > 0;
const pick = <T,>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)];

export function DeckView({
  cast,
  selectedId,
  onOpen,
  onCreate,
  t,
}: {
  cast: Character[];
  selectedId: string;
  onOpen: (id: string) => void;
  onCreate: (c: Character) => void;
  t: (key: Key, vars?: Record<string, string | number>) => string;
}): JSX.Element {
  const [family, setFamily] = useState<Family | 'all' | 'fav'>('all');
  const [style, setStyle] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [size, setSizeState] = useState<Size>(readSize);
  const [folded, setFolded] = useState<Set<Family>>(readFolded);

  const setSize = (s: Size) => {
    setSizeState(s);
    try {
      localStorage.setItem(SIZE_KEY, s);
    } catch (err) {
      console.warn('[mascot-studio] deck size not kept:', err);
    }
  };

  const styles = useMemo(() => [...FUR_RENDERS, ...STYLE_IDS.filter((s) => !(FUR_RENDERS as readonly string[]).includes(s))], []);
  const shown = cast.filter((c) => {
    if (family === 'fav' ? !hasFavs(c) : family !== 'all' && c.family !== family) return false;
    if (style !== 'all' && styleOf(c) !== style) return false;
    return !query.trim() || c.name.toLowerCase().includes(query.trim().toLowerCase());
  });
  // The Chubis stay listed while they can be shown, even empty: their "+" card lives there (not while searching)
  const plusShown = (family === 'all' || family === 'chubi') && !query.trim();
  const groups = FAMILIES.map((f) => ({ f, items: shown.filter((c) => c.family === f) })).filter(
    (g) => g.items.length > 0 || (g.f === 'chubi' && plusShown)
  );

  const toggleFold = (f: Family) => {
    const next = new Set(folded);
    if (next.has(f)) next.delete(f);
    else next.add(f);
    setFolded(next);
    try {
      localStorage.setItem(FOLDED_KEY, JSON.stringify([...next]));
    } catch (err) {
      console.warn('[mascot-studio] folded families not kept:', err);
    }
  };

  // A new Chubi with a free name and a random look; its sheet opens to set the rest
  const createChubi = () => {
    const taken = new Set(cast.map((c) => c.name));
    const free = NAMES.filter((n) => !taken.has(n));
    const name = free.length ? pick(free) : `${pick(NAMES)} ${cast.length + 1}`;
    onCreate(createFurCharacter(name, 'fourrure', pick(FUR_SHAPES), pick(FUR_COLORS)));
  };

  return (
    <div className="deck">
      <aside className="deck-filters" aria-label={t('deck.filters')}>
        <div className="side-title">{t('deck.families')}</div>
        {(['all', ...FAMILIES, 'fav'] as const).map((f) => {
          const count = f === 'all' ? cast.length : f === 'fav' ? cast.filter(hasFavs).length : cast.filter((c) => c.family === f).length;
          return (
            <button key={f} type="button" className={`side-row${family === f ? ' chosen' : ''}`} onClick={() => setFamily(f)}>
              <span>{f === 'fav' ? t('deck.favs') : t(`fam.${f}` as Key)}</span>
              <span className="muted">{count}</span>
            </button>
          );
        })}
        <div className="side-title">{t('deck.styles')}</div>
        <div className="chips">
          <button type="button" className={`chip-tile${style === 'all' ? ' chosen' : ''}`} onClick={() => setStyle('all')}>
            {t('fam.all')}
          </button>
          {styles.map((s) => (
            <button key={s} type="button" className={`chip-tile${style === s ? ' chosen' : ''}`} onClick={() => setStyle(s)}>
              {t(`style.${s}` as Key)}
            </button>
          ))}
        </div>
      </aside>

      <section className="deck-main">
        <div className="toolbar">
          <label className="search">
            <IconSearch />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t('deck.search')} aria-label={t('deck.search')} />
          </label>
          <div className="segmented" role="group" aria-label={t('deck.size')}>
            {(['s', 'm', 'l'] as const).map((s) => (
              <button key={s} type="button" className={`icon-btn${size === s ? ' chosen' : ''}`} title={t(`deck.size.${s}` as Key)} aria-label={t(`deck.size.${s}` as Key)} onClick={() => setSize(s)}>
                {s === 's' ? <IconGridSmall /> : s === 'm' ? <IconGridMedium /> : <IconGridLarge />}
              </button>
            ))}
          </div>
        </div>
        <div className="deck-scroll">
          {groups.length === 0 && <p className="muted empty">{t('deck.none')}</p>}
          {groups.map(({ f, items }) => (
            <section key={f} className="deck-group">
              <h2>
                <button type="button" className="group-toggle" aria-expanded={!folded.has(f)} onClick={() => toggleFold(f)}>
                  {folded.has(f) ? <IconChevronRight /> : <IconChevronDown />}
                  {t(`fam.${f}` as Key)} <span className="muted">{items.length}</span>
                </button>
              </h2>
              {!folded.has(f) && (
                <div className={`card-grid size-${size}`}>
                  {items.map((c) => {
                    const favs = c.favMoods.length + c.favScenarios.length;
                    return (
                      <button key={c.id} type="button" className={`char-card${c.id === selectedId ? ' chosen' : ''}`} onClick={() => onOpen(c.id)} title={c.name}>
                        <span className="char-card-art">
                          <CharacterThumb character={c} size={THUMB[size]} />
                        </span>
                        <span className="char-card-name">
                          <strong>{c.name}</strong>
                          {favs > 0 && size !== 's' && (
                            <span className="fav">
                              <IconStar filled /> {favs}
                            </span>
                          )}
                        </span>
                        {size !== 's' && (
                          <span className="char-card-meta">
                            <span className="tag">{t(`style.${styleOf(c)}` as Key)}</span>
                            <span className="tag info">{c.voice.clone ?? c.voice.voice.toUpperCase()}</span>
                          </span>
                        )}
                        {size === 'l' && <span className="muted small">{t('deck.stats', { lines: c.lines.length, moods: c.favMoods.length })}</span>}
                      </button>
                    );
                  })}
                  {f === 'chubi' && plusShown && (
                    <button type="button" className="char-card new-card" onClick={createChubi}>
                      <span className="new-card-art" style={{ width: THUMB[size], height: THUMB[size] }} aria-hidden="true">
                        <IconPlus />
                      </span>
                      <span className="char-card-name">
                        <strong>{t('deck.new')}</strong>
                      </span>
                    </button>
                  )}
                </div>
              )}
            </section>
          ))}
        </div>
      </section>

    </div>
  );
}
