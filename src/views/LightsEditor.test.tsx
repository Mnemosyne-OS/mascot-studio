import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { FurConfig } from '../model/characters';
import { ElementPalette, elementSummary } from './ElementPalette';

const t = (key: string, vars?: Record<string, string | number>) => (vars?.n !== undefined ? `${key} ${vars.n}` : key);

describe('the lights palette', () => {
  it('places a first light, then edits the chosen one: side, colour, strength', () => {
    const onChange = vi.fn();
    const { rerender } = render(<ElementPalette element="lights" cfg={{}} onChange={onChange} onClose={vi.fn()} t={t} />);
    expect(screen.queryByRole('img', { name: 'lights.pad' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'lights.add' }));
    const placed: FurConfig = onChange.mock.calls[0]![0];
    expect(placed.l1p).toBeGreaterThan(0);

    onChange.mockClear();
    rerender(<ElementPalette element="lights" cfg={placed} onChange={onChange} onClose={vi.fn()} t={t} />);
    expect(screen.getByRole('img', { name: 'lights.pad' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'lights.behind' }));
    expect(onChange.mock.lastCall?.[0]).toEqual({ l1b: 1 });
    fireEvent.click(screen.getByRole('button', { name: '#ff5a5a' }));
    expect(onChange.mock.lastCall?.[0]).toEqual({ l1c: '#ff5a5a' });
    fireEvent.change(screen.getByRole('slider', { name: 'lights.power' }), { target: { value: '1.5' } });
    expect(onChange.mock.lastCall).toEqual([{ l1p: 1.5 }, true]);
    fireEvent.click(screen.getByRole('button', { name: 'lights.remove' }));
    expect(onChange.mock.lastCall?.[0]).toEqual({ l1p: 0 });
  });

  it('shows on its node how many lights are placed', () => {
    expect(elementSummary('lights', {}, t).value).toBe('lights.none');
    expect(elementSummary('lights', { l1p: 1, l3p: 0.5 }, t).value).toBe('2');
  });
});
