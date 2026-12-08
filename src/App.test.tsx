import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from './App';

describe('MascotStudio App', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it('opens on the deck, chubi creatures first', () => {
    render(<App />);
    expect(screen.getByRole('tab', { name: /Deck/ })).toHaveAttribute('aria-selected', 'true');
    const groups = document.querySelectorAll('.deck-group h2');
    expect(groups[0]?.textContent).toMatch(/Chubis/);
    const first = document.querySelector('.deck-group .char-card strong');
    expect(first?.textContent).toBe('Chubi');
  });

  it('filters by family and by name', () => {
    render(<App />);
    const filters = within(screen.getByRole('complementary', { name: 'Filters' }));
    fireEvent.click(filters.getByRole('button', { name: /Terminal/ }));
    const deck = () => within(document.querySelector<HTMLElement>('.deck-scroll')!);
    expect(deck().getByText('Krabo')).toBeInTheDocument();
    expect(deck().queryByText('Chubi')).not.toBeInTheDocument();
    fireEvent.click(screen.getAllByRole('button', { name: /^All/ })[0]);
    fireEvent.change(screen.getByPlaceholderText('Search'), { target: { value: 'chu' } });
    expect(deck().getByText('Chuba')).toBeInTheDocument();
    expect(deck().queryByText('Krabo')).not.toBeInTheDocument();
  });

  it('makes a new Chubi from the "+" card and opens its sheet', async () => {
    render(<App />);
    const before = document.querySelectorAll('.deck-group .char-card:not(.new-card)').length;
    fireEvent.click(screen.getByRole('button', { name: 'New Chubi' }));
    // Its sheet is open: the name tab is selected and its name is in the name field
    const tab = screen.getAllByRole('tab').find((el) => el.getAttribute('aria-selected') === 'true')!;
    const name = tab.textContent!.trim();
    expect(name).not.toMatch(/Deck|Montage/);
    expect(screen.getByDisplayValue(name)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: /Deck/ }));
    expect(document.querySelectorAll('.deck-group .char-card:not(.new-card)')).toHaveLength(before + 1);
    // Saved for the next opening, once the host copy had its chance
    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem('mascot-studio.cast.v2') ?? '[]') as Array<{ name: string; family: string }>;
      expect(saved.some((c) => c.name === name && c.family === 'chubi')).toBe(true);
    });
  });

  it('folds a family away and remembers it', () => {
    const { unmount } = render(<App />);
    const toggle = screen.getByRole('button', { name: /Kawaii/, expanded: true });
    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    const deck = () => within(document.querySelector<HTMLElement>('.deck-scroll')!);
    expect(deck().queryByText('Bip-01')).not.toBeInTheDocument();
    expect(deck().getByText('Chubi')).toBeInTheDocument();
    unmount();
    render(<App />);
    expect(screen.getByRole('button', { name: /Kawaii/, expanded: false })).toBeInTheDocument();
  });

  it("opens an element's full palette over the stage and saves what it sets", async () => {
    render(<App />);
    fireEvent.click(document.querySelector('.char-card')!);
    // Each node shows its element's current setting
    expect(screen.getByRole('button', { name: /^Eyes/ })).toHaveTextContent(/Eyes\s*Realistic/);
    fireEvent.click(screen.getByRole('button', { name: /^Eyes/ }));
    const eyes = screen.getByRole('dialog', { name: 'Eyes' });
    // It floats (fixed, placed beside the stage), never inside a box that would clip it
    expect(eyes.closest('.stage-box')).toBeNull();
    expect(eyes.style.left).not.toBe('');
    fireEvent.click(within(eyes).getByRole('button', { name: 'Visor' }));
    // The visor brings its own lens and frame colours instead of the iris
    expect(within(eyes).getByText('Visor lens')).toBeInTheDocument();
    expect(within(eyes).queryByText('Iris')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Mask/ }));
    const mask = screen.getByRole('dialog', { name: 'Mask' });
    fireEvent.change(within(mask).getByRole('slider', { name: /Strength/ }), { target: { value: '0.8' } });
    fireEvent.click(within(mask).getByRole('button', { name: 'Close' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() => {
      const saved = JSON.parse(window.localStorage.getItem('mascot-studio.cast.v2') ?? '[]') as Array<{ fur?: Record<string, unknown> }>;
      expect(saved.some((c) => c.fur?.eyeStyle === 'visiere' && c.fur?.maskAmt === 0.8)).toBe(true);
    });
  });

  it('stars a key expression and adds a stock line on a character', () => {
    render(<App />);
    fireEvent.click(document.querySelector('.char-card')!);
    const before = document.querySelectorAll('.star.on').length;
    fireEvent.click(screen.getAllByRole('button', { name: 'Star' })[0]);
    expect(document.querySelectorAll('.star.on').length).toBe(before + 1);
    fireEvent.change(screen.getByPlaceholderText('A new line'), { target: { value: 'On y va !' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add the line' }));
    expect(screen.getByText('On y va !')).toBeInTheDocument();
  });

  it('mounts the multi-track montage: beats, zoom, a new beat, an actor track, an FX clip', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    expect(screen.getByRole('heading', { name: 'Montages' })).toBeInTheDocument();
    // A video is imported from the backdrop picker itself
    expect(screen.getByRole('option', { name: 'Import a video…' })).toBeInTheDocument();
    // Captioned beats stay visible as voice clips on lane A1 before any voice is made
    expect(document.querySelectorAll('.ms-nle-voice-clip.missing-audio').length).toBeGreaterThanOrEqual(4);
    expect(screen.getByText('95px/s')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByText('119px/s')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /New beat/ }));
    expect(screen.getByText('#5/5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add actor track/ }));
    expect(screen.getByText('V2')).toBeInTheDocument();
    const fxBefore = document.querySelectorAll('.ms-nle-fx-clip').length;
    fireEvent.click(screen.getByRole('button', { name: /Add FX/ }));
    expect(document.querySelectorAll('.ms-nle-fx-clip').length).toBe(fxBefore + 1);
  });

  it('switches the montage format and keeps the scenario across tabs', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    const stage = () => document.querySelector('.ms-nle-stage') as HTMLElement | null;
    expect(stage()?.className).toContain('fmt-16-9');
    fireEvent.click(screen.getByRole('button', { name: '9:16' }));
    expect(stage()?.className).toContain('fmt-9-16');
    fireEvent.click(screen.getByRole('button', { name: /New beat/ }));
    fireEvent.click(screen.getByRole('tab', { name: /Deck/ }));
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    expect(screen.getByText('#5/5')).toBeInTheDocument();
  });

  it('casts a fur creature in a beat: named on its clip, with its own voice and a hidden stage', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    const sheet = screen.getByRole('heading', { name: /Mascots/ }).closest('section')!;
    fireEvent.click(within(sheet).getByRole('button', { name: 'Chubi' }));
    expect(screen.getByText(/Character voice \(Chubi\)/)).toBeInTheDocument();
    expect(document.querySelector('.ms-nle-clip.selected')?.textContent).toMatch(/Chubi/);
    // One stage, in capture mode, for the one creature the montage uses
    expect(document.querySelectorAll('.offstage iframe.capture-stage')).toHaveLength(1);
  });

  it('deletes a montage only once it is confirmed, and for good', async () => {
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    const rows = () => [...document.querySelectorAll('.ms-montage-row .ms-preset-btn span')].map((e) => e.textContent);
    const first = rows()[0]!;
    const count = rows().length;
    // The trash only asks; Cancel keeps the montage
    fireEvent.click(screen.getByRole('button', { name: `Delete ${first}` }));
    const ask = screen.getByRole('alertdialog');
    expect(ask).toHaveTextContent(first);
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(rows()).toHaveLength(count);
    // Confirmed: gone (the last one leaves an empty montage open), and it stays gone after a reopening
    fireEvent.click(screen.getByRole('button', { name: `Delete ${first}` }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(rows()).not.toContain(first));
    expect(rows()).toEqual(['New montage']);
    expect(document.querySelector('.ms-montage-row.chosen span')?.textContent).toBe(rows()[0]);
    unmount();
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    expect(rows()).not.toContain(first);
  });

  it('keeps each montage as it was left when another one is opened', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    const title = () => document.querySelector('.ms-montage-row.chosen span')?.textContent;
    const beats = () => screen.getByRole('heading', { name: 'Scenario beats' }).parentElement!.querySelector('.ms-mono')!.textContent;
    // One scenario ships: a second montage to go back and forth with
    fireEvent.click(screen.getByRole('button', { name: 'New montage' }));
    fireEvent.click(document.querySelectorAll<HTMLElement>('.ms-montage-row .ms-preset-btn')[1]!);
    const firstTitle = title();
    const before = Number(beats());
    fireEvent.click(screen.getByRole('button', { name: /New beat/ }));
    expect(Number(beats())).toBe(before + 1);
    const montageButtons = () => document.querySelectorAll<HTMLElement>('.ms-montage-row .ms-preset-btn');
    fireEvent.click(montageButtons()[0]!);
    expect(title()).not.toBe(firstTitle);
    fireEvent.click(montageButtons()[1]!);
    // Reopened with the beat added before
    expect(title()).toBe(firstTitle);
    expect(Number(beats())).toBe(before + 1);
  });

  it('asks before deleting a Chubi', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('button', { name: 'New Chubi' }));
    const name = (screen.getAllByRole('tab').find((el) => el.getAttribute('aria-selected') === 'true')!.textContent ?? '').trim();
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
    const ask = screen.getByRole('alertdialog', { name: `Delete ${name}?` });
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(screen.getByDisplayValue(name)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^Delete$/ }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    expect(screen.getByRole('tab', { name: /Deck/ })).toHaveAttribute('aria-selected', 'true');
    expect(within(document.querySelector<HTMLElement>('.deck-scroll')!).queryByText(name)).not.toBeInTheDocument();
  });

  it("shows the voice profile of the selected beat's character", () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    expect(screen.getByText(/Character voice \(Krabo\)/)).toBeInTheDocument();
    expect(screen.getByLabelText('Engine')).toBeInTheDocument();
  });
});
