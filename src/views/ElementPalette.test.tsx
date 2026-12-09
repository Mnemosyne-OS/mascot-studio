import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { effectiveFur, shapePatch, type FurConfig } from '../model/characters';
import { dragShape, ElementPalette, placePalette, silhouettePoint } from './ElementPalette';

const t = (key: string) => key;

describe('the shape palette', () => {
  it('reads a creature saved without body numbers with its preset numbers', () => {
    const egg = effectiveFur({ shape: 'oeuf' });
    expect(egg.w).toBe(0.9);
    expect(egg.h).toBe(1.15);
    // What was saved wins over the preset
    expect(effectiveFur({ shape: 'oeuf', w: 1.4 }).w).toBe(1.4);
  });

  it('draws the outline the stage builds: the top handle sits at the height, the side one at the width', () => {
    const ball = effectiveFur({ shape: 'boule' });
    expect(silhouettePoint(ball, Math.PI / 2)[1]).toBeCloseTo(Number(ball.h), 6);
    const plain = effectiveFur({ ...shapePatch('boule'), tp: 0, pt: 0 });
    expect(silhouettePoint(plain, 0)[0]).toBeCloseTo(Number(plain.w), 6);
  });

  it('reads a dragged handle back into the body numbers, within the stage bounds', () => {
    const ball = effectiveFur({ shape: 'boule' });
    const wide = dragShape(ball, 'w', 123 + 62 * 1.5, 99);
    expect(wide.shape).toBe('');
    expect(Number(wide.w)).toBeGreaterThan(1.4);
    expect(Number(dragShape(ball, 'h', 123, -500).h)).toBe(1.6);
    const sq = Number(dragShape(ball, 'sq', 123 + 62 * 0.95, 99 - 62 * 0.95).sq);
    expect(sq).toBeGreaterThan(0.5);
    expect(sq).toBeLessThanOrEqual(1);
  });

  it('writes every body number with a custom change, so the stage never falls back to the ball', () => {
    const onChange = vi.fn();
    render(<ElementPalette element="shape" cfg={{ shape: 'oeuf' }} onChange={onChange} onClose={() => undefined} t={t as never} />);
    fireEvent.change(screen.getByRole('slider', { name: /shape.tip/ }), { target: { value: '0.5' } });
    const patch = onChange.mock.calls[0]![0] as FurConfig;
    expect(onChange.mock.calls[0]![1]).toBe(true);
    expect(patch).toMatchObject({ shape: '', pt: 0.5, w: 0.9, h: 1.15, d: 0.95 });
  });

  it("opens on the stage's right side, and never leaves the window", () => {
    const stage = { left: 100, top: 80, right: 900, bottom: 600 };
    const size = { w: 264, h: 300 };
    const view = { w: 1400, h: 900 };
    expect(placePalette(stage, size, { right: 8, top: 8 }, view)).toEqual({ x: 900 - 264 - 8, y: 88 });
    // A place kept from a drag far outside comes back inside the window
    expect(placePalette(stage, size, { right: -2000, top: 5000 }, view)).toEqual({ x: 1400 - 264 - 4, y: 900 - 300 - 4 });
    // A window smaller than the palette keeps its title bar reachable
    expect(placePalette(stage, size, { right: 8, top: 8 }, { w: 200, h: 200 })).toEqual({ x: 4, y: 4 });
  });

  it('closes on Escape', () => {
    const onClose = vi.fn();
    render(<ElementPalette element="mask" cfg={{}} onChange={() => undefined} onClose={onClose} t={t as never} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('a preset tile writes its own numbers over a hand-drawn shape', () => {
    const onChange = vi.fn();
    render(<ElementPalette element="shape" cfg={{ shape: '', w: 1.6, h: 0.6 }} onChange={onChange} onClose={() => undefined} t={t as never} />);
    expect(screen.getByText('shape.custom')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'shape.goutte' }));
    expect(onChange.mock.calls[0]![0]).toEqual(shapePatch('goutte'));
    // A tile is a single change: never grouped with a gesture
    expect(onChange.mock.calls[0]![1]).toBeFalsy();
  });

  it('takes the lids away, and moves, tilts and colours the ears apart from the fur', () => {
    const onChange = vi.fn();
    const { unmount } = render(<ElementPalette element="eyes" cfg={{ eyeStyle: 'lumineux' }} onChange={onChange} onClose={() => undefined} t={t as never} />);
    fireEvent.click(screen.getByRole('button', { name: 'eyes.lidsOff' }));
    expect(onChange).toHaveBeenLastCalledWith({ lids: 0 }, undefined);
    unmount();
    render(<ElementPalette element="ears" cfg={{ ears: 'pointues', earCol: '#c0392b' }} onChange={onChange} onClose={() => undefined} t={t as never} />);
    fireEvent.change(screen.getByRole('slider', { name: /ears.spread/ }), { target: { value: '0.7' } });
    expect(onChange).toHaveBeenLastCalledWith({ earX: 0.7 }, true);
    fireEvent.change(screen.getByRole('slider', { name: /ears.tilt/ }), { target: { value: '-0.5' } });
    expect(onChange).toHaveBeenLastCalledWith({ earTilt: -0.5 }, true);
    expect(screen.getByRole('slider', { name: /ears.height/ })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'ears.colorSame' }));
    expect(onChange).toHaveBeenLastCalledWith({ earCol: '' }, undefined);
  });
});
