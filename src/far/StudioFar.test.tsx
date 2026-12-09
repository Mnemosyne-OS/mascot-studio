import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import App from '../App';
import { decideFar, farLayoutScale, FAR_MAX_SCALE } from './farModel';
import { StudioFar } from './StudioFar';
import { translate, type Key } from '../i18n/strings';
import { requestWindowMode } from '../host';

/** What the host sends when the board's zoom changes (PluginWidget). */
function hostZoom(zoom: number): void {
  act(() => {
    // jsdom leaves window.parent === window, so a message sourced from window
    // passes the SDK's "only my parent configures me" guard, like the host does.
    window.dispatchEvent(new MessageEvent('message', { data: { type: 'MNEMO_CONFIG_UPDATE', zoom }, source: window }));
  });
}

describe('farModel', () => {
  it('switches at the board thresholds, with a gap that stops a resting wheel from flickering', () => {
    expect(decideFar(0.69, false)).toBe(true);
    expect(decideFar(0.74, false)).toBe(false);
    expect(decideFar(0.74, true)).toBe(true);
    expect(decideFar(0.8, true)).toBe(false);
  });

  it('keeps the normal view when the zoom is unknown', () => {
    expect(decideFar(undefined, false)).toBe(false);
    expect(decideFar(0, true)).toBe(false);
    expect(decideFar(Number.NaN, true)).toBe(false);
  });

  it('draws at a constant apparent size, capped, and never bigger than the window', () => {
    const body = { width: 100, height: 100 };
    expect(farLayoutScale(0.5, { w: 10_000, h: 10_000 }, body)).toBe(2);
    expect(farLayoutScale(0.05, { w: 10_000, h: 10_000 }, body)).toBe(FAR_MAX_SCALE);
    expect(farLayoutScale(0.25, { w: 300, h: 1000 }, body)).toBeCloseTo(2.7);
  });
});

describe('MascotStudio from across the board', () => {
  beforeEach(() => window.localStorage.clear());

  it('shows the distance view when the board zooms out, and the studio again when it comes back', () => {
    render(<App />);
    expect(screen.queryByTestId('studio-far')).toBeNull();

    hostZoom(0.4);
    const far = screen.getByTestId('studio-far');
    expect(within(far).getByText('MascotStudio')).toBeInTheDocument();
    expect(document.querySelector('.app')).toHaveClass('is-far');

    hostZoom(1);
    expect(screen.queryByTestId('studio-far')).toBeNull();
    expect(document.querySelector('.app')).not.toHaveClass('is-far');
  });

  it('a screen chosen from far away is the one waiting up close', () => {
    render(<App />);
    hostZoom(0.4);
    fireEvent.click(within(screen.getByTestId('studio-far')).getByRole('button', { name: /Montage/ }));
    hostZoom(1);
    expect(screen.getByRole('tab', { name: /Montage/ })).toHaveAttribute('aria-selected', 'true');
  });
});

describe('StudioFar push buttons', () => {
  const t = (key: Key, vars?: Record<string, string | number>) => translate('en', key, vars);
  const mount = () => {
    const onView = vi.fn();
    const onFullscreen = vi.fn();
    render(<StudioFar zoom={0.4} cast={[]} selectedId="" onView={onView} onOpen={() => {}} onFullscreen={onFullscreen} t={t} />);
    return { onView, onFullscreen, montage: screen.getByRole('button', { name: /Montage/ }) };
  };

  it('a click picks the screen and keeps no lit state', () => {
    const { onView, onFullscreen, montage } = mount();
    fireEvent.click(montage);
    expect(onView).toHaveBeenCalledWith('montage');
    expect(onFullscreen).not.toHaveBeenCalled();
    expect(montage).not.toHaveAttribute('aria-pressed');
    expect(montage.className).toBe('');
  });

  it('a double-click opens the window fullscreen on that screen', () => {
    const { onView, onFullscreen, montage } = mount();
    fireEvent.doubleClick(montage);
    expect(onView).toHaveBeenLastCalledWith('montage');
    expect(onFullscreen).toHaveBeenCalledTimes(1);
  });
});

describe('requestWindowMode', () => {
  it('asks the parent frame, by this cartridge id, only when hosted', () => {
    const post = vi.fn();
    const parent = Object.getOwnPropertyDescriptor(window, 'parent');
    Object.defineProperty(window, 'parent', { value: { postMessage: post }, configurable: true });
    try {
      requestWindowMode('max');
    } finally {
      if (parent) Object.defineProperty(window, 'parent', parent);
    }
    expect(post).toHaveBeenCalledWith(
      { type: 'MNEMO_WINDOW_MODE', pluginId: '@mnemosyne-plugins/mascot-studio', mode: 'max' },
      expect.any(String),
    );
  });
});
