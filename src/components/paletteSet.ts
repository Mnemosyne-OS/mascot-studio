/**
 * Which of the montage's palettes are open, kept between sessions
 * (localStorage `mascot-studio.palettes.open`). A first visit opens a few in a wide window, none
 * in a narrow one: there the stage needs the room.
 */
import { useCallback, useState } from 'react';

const STORE_KEY = 'mascot-studio.palettes.open';
/** Below this window width nothing opens by itself. */
export const NARROW_PX = 1100;

function readOpen(): string[] | null {
  try {
    const raw = window.localStorage.getItem(STORE_KEY);
    if (!raw) return null;
    const list = JSON.parse(raw) as unknown;
    return Array.isArray(list) ? list.filter((x): x is string => typeof x === 'string') : null;
  } catch (err) {
    console.warn('[mascot-studio] open palettes not read:', err);
    return null;
  }
}

function writeOpen(list: string[]): void {
  try {
    window.localStorage.setItem(STORE_KEY, JSON.stringify(list));
  } catch (err) {
    // Only a comfort: the default palettes open next time
    console.warn('[mascot-studio] open palettes not saved:', err);
  }
}

export interface PaletteSet {
  isOpen: (id: string) => boolean;
  open: (id: string) => void;
  toggle: (id: string) => void;
  close: (id: string) => void;
}

export function usePaletteSet(wideDefaults: string[]): PaletteSet {
  const [openIds, setOpenIds] = useState<string[]>(() => readOpen() ?? (window.innerWidth >= NARROW_PX ? wideDefaults : []));
  const update = useCallback((next: (prev: string[]) => string[]) => {
    setOpenIds((prev) => {
      const list = next(prev);
      writeOpen(list);
      return list;
    });
  }, []);
  const isOpen = useCallback((id: string) => openIds.includes(id), [openIds]);
  const open = useCallback((id: string) => update((prev) => (prev.includes(id) ? prev : [...prev, id])), [update]);
  const toggle = useCallback((id: string) => update((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id])), [update]);
  const close = useCallback((id: string) => update((prev) => prev.filter((x) => x !== id)), [update]);
  return { isOpen, open, toggle, close };
}
