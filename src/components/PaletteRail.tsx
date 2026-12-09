/**
 * A column of icons along one side of the montage's stage: one per palette. A click opens the
 * palette next to it, a second click closes it. An open palette's icon shows in the accent.
 */
import type { ReactNode } from 'react';

export interface RailItem {
  id: string;
  title: string;
  icon: ReactNode;
  open: boolean;
  /** Greyed out when the selected clip has nothing for this palette. */
  disabled?: boolean;
}

export function PaletteRail({ side, label, items, onToggle }: { side: 'left' | 'right'; label: string; items: RailItem[]; onToggle: (id: string) => void }): JSX.Element {
  return (
    <nav className={`ms-rail ${side}`} aria-label={label}>
      {items.map((it) => (
        <button
          key={it.id}
          type="button"
          className={`icon-btn ms-rail-btn${it.open ? ' chosen' : ''}`}
          title={it.title}
          aria-label={it.title}
          aria-pressed={it.open}
          disabled={it.disabled}
          onClick={() => onToggle(it.id)}
        >
          {it.icon}
        </button>
      ))}
    </nav>
  );
}
