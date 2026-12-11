import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { sdk } from './host';
import type { MnemoAgentHandlers } from './sdk/mnemo-sdk';

/** Opens the Montage tab, then the montage at `index` on its dashboard (the bundled scenario first). */
function openMontage(index = 0): void {
  fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
  fireEvent.click(screen.getAllByRole('button', { name: /^Open / })[index]!);
}
const clipCount = () => document.querySelectorAll('.ms-nle-lane .ms-nle-clip').length;
/** The icon of a palette on its rail ('Element palettes' on the left, 'Property palettes' on the right). */
const railButton = (name: string) => {
  const rails = screen.getAllByRole('navigation').filter((n) => /palettes/.test(n.getAttribute('aria-label') ?? ''));
  return rails.flatMap((r) => within(r).queryAllByRole('button', { name })).at(0)!;
};

/** jsdom's window is 1024 px wide; the montage's palettes start minimized below 1100. */
function setWindowWidth(px: number): void {
  Object.defineProperty(window, 'innerWidth', { value: px, configurable: true, writable: true });
}

/** Renders the studio, then opens `film` in it the way an agent does: through the door's importMontage. */
async function renderWithFilm(film: Record<string, unknown>): Promise<void> {
  let door: MnemoAgentHandlers | undefined;
  const spy = vi.spyOn(sdk, 'onAgentActions').mockImplementation((handlers) => {
    door = handlers;
    return { ready: Promise.resolve(), off: () => undefined } as unknown as ReturnType<typeof sdk.onAgentActions>;
  });
  try {
    render(<App />);
    await act(async () => {
      await door!.importMontage!({ scenario: film });
    });
  } finally {
    spy.mockRestore();
  }
}

const laneClips = () => [...document.querySelectorAll<HTMLElement>('.ms-nle-lane .ms-nle-clip')];

/** Selects a timeline clip the way a click does (the timeline acts on pointerdown). */
function selectClip(el: Element): void {
  fireEvent(el, new MouseEvent('pointerdown', { bubbles: true, cancelable: true }));
  fireEvent.pointerUp(window);
}

/** A montage palette, opened from its rail icon when it is not open yet. */
function palette(name: string) {
  if (!screen.queryByRole('region', { name })) fireEvent.click(railButton(name));
  return within(screen.getByRole('region', { name }));
}

/** The clips of a montage as the library keeps them, by id. */
function storedClips(title: string): Map<string, Record<string, unknown>> {
  const lib = JSON.parse(window.localStorage.getItem('mascot-studio.montages.v1') ?? '{"items":[]}') as {
    items: Array<{ scenario?: { title: string; tracks: Array<{ clips: Array<Record<string, unknown>> }> } }>;
  };
  const film = lib.items.find((m) => m.scenario?.title === title)?.scenario;
  return new Map((film?.tracks ?? []).flatMap((tr) => tr.clips).map((c) => [String(c.id), c]));
}

describe('MascotStudio App', () => {
  const jsdomWidth = window.innerWidth;
  beforeEach(() => {
    window.localStorage.clear();
    setWindowWidth(1600);
  });
  afterEach(() => setWindowWidth(jsdomWidth));

  it('opens no palette by itself in a narrow window; its rail icon opens one', () => {
    setWindowWidth(800);
    render(<App />);
    openMontage();
    expect(document.querySelectorAll('.ms-pal')).toHaveLength(0);
    fireEvent.click(railButton('Clip'));
    expect(screen.getByRole('region', { name: 'Clip' })).toBeInTheDocument();
    expect(railButton('Clip')).toHaveAttribute('aria-pressed', 'true');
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

  it('opens the Montage tab on a dashboard of montages, and a card opens its editor', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    expect(screen.getByRole('heading', { name: 'Montages' })).toBeInTheDocument();
    expect(document.querySelector('.ms-nle-shell')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: /^Open / })[0]!);
    expect(document.querySelector('.ms-nle-shell')).not.toBeNull();
    // Back to every montage, from the editor's bar
    fireEvent.click(screen.getByRole('button', { name: 'All montages' }));
    expect(screen.getByRole('heading', { name: 'Montages' })).toBeInTheDocument();
  });

  it('asks for the format of a new montage, then opens it empty in that format', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    const before = screen.getAllByRole('button', { name: /^Open / }).length;
    fireEvent.click(screen.getByRole('button', { name: 'New montage' }));
    const formats = screen.getByRole('group', { name: 'Video format' });
    // Cancel keeps the dashboard as it was
    fireEvent.click(within(formats).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('group', { name: 'Video format' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'New montage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Vertical 9:16' }));
    expect(document.querySelector('.ms-nle-stage')?.className).toContain('fmt-9-16');
    expect(screen.getByRole('textbox', { name: 'Montage title' })).toHaveValue('New montage');
    fireEvent.click(screen.getByRole('button', { name: 'All montages' }));
    expect(screen.getAllByRole('button', { name: /^Open / })).toHaveLength(before + 1);
  });

  it('renames a montage from its title field, and the dashboard shows the new name', () => {
    render(<App />);
    openMontage();
    fireEvent.change(screen.getByRole('textbox', { name: 'Montage title' }), { target: { value: 'Mon film' } });
    fireEvent.click(screen.getByRole('button', { name: 'All montages' }));
    expect(screen.getByRole('button', { name: 'Open Mon film' })).toBeInTheDocument();
  });

  it('lets the timeline be lowered and raised from its line, and keeps the height', () => {
    const { unmount } = render(<App />);
    openMontage();
    const line = () => screen.getByRole('separator', { name: 'Timeline height' });
    const height = () => Number(line().getAttribute('aria-valuenow'));
    const start = height();
    fireEvent.keyDown(line(), { key: 'ArrowDown' });
    expect(height()).toBe(start - 16);
    // A double click folds it down to its toolbar, a second one brings it back
    fireEvent.doubleClick(line());
    expect(height()).toBe(76);
    fireEvent.doubleClick(line());
    expect(height()).toBe(start - 16);
    unmount();
    render(<App />);
    openMontage();
    expect(height()).toBe(start - 16);
  });

  it('opens each small palette on its own from its rail, and remembers which are open', () => {
    const { unmount } = render(<App />);
    openMontage();
    // A wide window opens the characters and the clip
    expect(screen.getByRole('region', { name: 'Characters' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Clip' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Minimize Clip' }));
    expect(screen.queryByRole('region', { name: 'Clip' })).not.toBeInTheDocument();
    fireEvent.click(railButton('Set'));
    fireEvent.click(railButton('Position'));
    expect(screen.getByRole('region', { name: 'Set' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Position' })).toBeInTheDocument();
    // A second click on the icon closes it
    fireEvent.click(railButton('Set'));
    expect(screen.queryByRole('region', { name: 'Set' })).not.toBeInTheDocument();
    unmount();
    render(<App />);
    openMontage();
    expect(screen.queryByRole('region', { name: 'Clip' })).not.toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Position' })).toBeInTheDocument();
  });

  it("greys out a character's palettes while an FX clip is selected", () => {
    render(<App />);
    openMontage();
    fireEvent.click(railButton('Voice'));
    expect(screen.getByRole('region', { name: 'Voice' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add an FX sound/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Explosion' }));
    expect(railButton('Voice')).toBeDisabled();
    expect(screen.queryByRole('region', { name: 'Voice' })).not.toBeInTheDocument();
    // The clip palette shows the FX instead
    expect(within(screen.getByRole('region', { name: 'Clip' })).getByRole('heading', { name: /FX/ })).toBeInTheDocument();
  });

  it('makes a still character travel when a move style is picked, and sets its entrance and exit', () => {
    render(<App />);
    openMontage();
    fireEvent.click(railButton('Position'));
    const pos = within(screen.getByRole('region', { name: 'Position' }));
    const slider = (name: RegExp) => Number((pos.getByRole('slider', { name }) as HTMLInputElement).value);
    // Stay put: the end is the start, the engine never moves the character
    fireEvent.click(pos.getByRole('button', { name: 'Stay put' }));
    expect(slider(/End X/)).toBe(slider(/Pos X/));
    expect(pos.getByRole('button', { name: 'Stay put' })).toHaveAttribute('aria-pressed', 'true');
    // Hop on a still clip gives it a path, so it really moves
    fireEvent.click(pos.getByRole('button', { name: 'Hop' }));
    expect(Math.abs(slider(/End X/) - slider(/Pos X/))).toBeGreaterThan(0.2);
    expect(pos.getByRole('button', { name: 'Hop' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(pos.getByRole('button', { name: 'Out right' }));
    expect(pos.getByRole('button', { name: 'Out right' })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(pos.getByRole('button', { name: 'Drop' }));
    expect(pos.getByRole('button', { name: 'Drop' })).toHaveAttribute('aria-pressed', 'true');
  });

  it("draws the selected clip's path on the stage, and its end handle moves the end", () => {
    render(<App />);
    openMontage();
    fireEvent.click(railButton('Position'));
    const pos = within(screen.getByRole('region', { name: 'Position' }));
    fireEvent.click(pos.getByRole('button', { name: 'Stay put' }));
    const start = document.querySelector('[data-handle="start"]');
    const end = document.querySelector('[data-handle="end"]');
    expect(start).not.toBeNull();
    // A still clip shows its end as a ghost; dragging it gives the clip a path
    expect(end?.getAttribute('class')).toContain('ghost');
    const before = Number((pos.getByRole('slider', { name: /End X/ }) as HTMLInputElement).value);
    fireEvent.pointerDown(end!, { button: 0, pointerId: 1, clientX: 100, clientY: 100 });
    fireEvent.pointerMove(end!, { pointerId: 1, clientX: 180, clientY: 100 });
    fireEvent.pointerUp(end!, { pointerId: 1, clientX: 180, clientY: 100 });
    expect(Number((pos.getByRole('slider', { name: /End X/ }) as HTMLInputElement).value)).not.toBe(before);
    expect(document.querySelector('[data-handle="end"]')?.getAttribute('class')).not.toContain('ghost');
  });

  it('closes a gap of a lane from its right-click menu, and undo brings it back', () => {
    render(<App />);
    openMontage();
    fireEvent.click(screen.getByRole('button', { name: /Add an FX sound/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Explosion' }));
    const clip = within(screen.getByRole('region', { name: 'Clip' }));
    const start = () => Number((clip.getByRole('slider', { name: /^Start/ }) as HTMLInputElement).value);
    const fxLanes = document.querySelectorAll('.ms-nle-lane.fx');
    const lane = fxLanes[0]!;
    // Move every FX far right: a blank opens before them
    const fxCount = lane.querySelectorAll('.ms-nle-fx, [role="button"]').length;
    fireEvent.change(clip.getByRole('slider', { name: /^Start/ }), { target: { value: '12' } });
    expect(start()).toBe(12);
    // The grid starts at x 0 in the test DOM: a pixel no clip covers, before the last clip
    const spans = [...lane.children].map((el) => {
      const left = parseFloat((el as HTMLElement).style.left) || 0;
      return [left, left + (parseFloat((el as HTMLElement).style.width) || 0)] as const;
    });
    const lastStart = Math.max(...spans.map(([l]) => l));
    let blankX = 0;
    while (blankX < lastStart && spans.some(([l, r]) => blankX >= l && blankX <= r + 4)) blankX += 5;
    expect(blankX).toBeLessThan(lastStart);
    fireEvent.contextMenu(lane, { clientX: blankX + 1, clientY: 300 });
    const menu = screen.getByRole('menu', { name: 'Gaps' });
    const item = within(menu).getAllByRole('menuitem')[0]!;
    expect(item).toBeEnabled();
    expect(item.textContent).toMatch(/Close gap \(\d+\.\d s\)/);
    fireEvent.click(item);
    expect(screen.queryByRole('menu', { name: 'Gaps' })).not.toBeInTheDocument();
    expect(start()).toBeLessThan(12);
    expect(lane.querySelectorAll('.ms-nle-fx, [role="button"]').length).toBe(fxCount);
    fireEvent.keyDown(document.body, { key: 'z', ctrlKey: true });
    expect(start()).toBe(12);
    // On a clip, or after the last one, there is no blank to close
    fireEvent.contextMenu(lane, { clientX: 95 * 40, clientY: 300 });
    expect(within(screen.getByRole('menu', { name: 'Gaps' })).getAllByRole('menuitem')[0]).toBeDisabled();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('menu', { name: 'Gaps' })).not.toBeInTheDocument();
  });

  it('edits the timeline from the keyboard: Del, Ctrl+C/X/V/D, undo and redo', () => {
    render(<App />);
    openMontage();
    const key = (k: string, opts: Partial<KeyboardEventInit> = {}) => fireEvent.keyDown(document.body, { key: k, ...opts });
    const start = clipCount();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeDisabled();
    key('Delete');
    expect(clipCount()).toBe(start - 1);
    key('z', { ctrlKey: true });
    expect(clipCount()).toBe(start);
    key('y', { ctrlKey: true });
    expect(clipCount()).toBe(start - 1);
    key('z', { ctrlKey: true });
    key('Backspace');
    expect(clipCount()).toBe(start - 1);
    key('z', { ctrlKey: true });
    expect(clipCount()).toBe(start);
    key('d', { ctrlKey: true });
    expect(clipCount()).toBe(start + 1);
    key('c', { ctrlKey: true });
    key('v', { ctrlKey: true });
    expect(clipCount()).toBe(start + 2);
    key('x', { metaKey: true });
    expect(clipCount()).toBe(start + 1);
    // Three steps back: the cut, the paste, the duplicate
    key('z', { ctrlKey: true });
    key('z', { ctrlKey: true });
    key('z', { ctrlKey: true });
    expect(clipCount()).toBe(start);
    // A text field keeps its own keys
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Montage title' }), { key: 'Delete' });
    expect(clipCount()).toBe(start);
  });

  it('plays and pauses with Space, even after a click on the position slider, never while typing', () => {
    render(<App />);
    openMontage();
    const space = (target: Element) => fireEvent.keyDown(target, { key: ' ', code: 'Space' });
    space(screen.getByRole('slider', { name: 'Position' }));
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    space(document.body);
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    space(screen.getByRole('textbox', { name: 'Montage title' }));
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
  });

  it('chooses several clips with Ctrl+click, across lanes, then drags, deletes and pastes them together', () => {
    render(<App />);
    openMontage();
    // A MouseEvent named like a pointer event: it carries ctrlKey and clientX in every jsdom
    const press = (el: Element, init: MouseEventInit = {}) =>
      fireEvent(el, new MouseEvent('pointerdown', { bubbles: true, cancelable: true, ...init }));
    const beats = () => [...document.querySelectorAll<HTMLElement>('.ms-nle-lane .ms-nle-clip')];
    const fxs = () => [...document.querySelectorAll<HTMLElement>('.ms-nle-fx-clip')];
    const chosen = () => document.querySelectorAll('.ms-nle-clip.selected, .ms-nle-fx-clip.selected').length;
    const start = clipCount();
    const fxStart = fxs().length;
    expect(fxStart).toBeGreaterThan(0);

    // The last clips of their lanes stay last when dragged right, so the DOM order holds
    const lastBeat = () => [...document.querySelectorAll('.ms-nle-lane.v1')[0]!.querySelectorAll<HTMLElement>('.ms-nle-clip')].at(-1)!;
    const lastFx = () => fxs().at(-1)!;

    // The clip already chosen joins the group with the first Ctrl+click
    press(lastBeat());
    fireEvent.pointerUp(window);
    press(beats()[0]!, { ctrlKey: true });
    press(lastFx(), { ctrlKey: true });
    expect(chosen()).toBe(3);
    expect(screen.getByText(/3 clips selected/)).toBeInTheDocument();
    // A second Ctrl+click takes a clip out
    press(beats()[0]!, { ctrlKey: true });
    expect(chosen()).toBe(2);

    // A plain press on one of them drags both: 95 px = 1 s at the default zoom
    const lefts = () => [lastBeat().style.left, lastFx().style.left].map(parseFloat);
    const before = lefts();
    press(lastBeat(), { clientX: 300 });
    fireEvent(window, new MouseEvent('pointermove', { clientX: 395 }));
    fireEvent.pointerUp(window);
    expect(lefts()).toEqual(before.map((x) => x + 95));
    expect(chosen()).toBe(2);

    // Ctrl+C then Ctrl+V pastes a copy of both; Delete removes a group at once
    fireEvent.keyDown(document.body, { key: 'c', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'v', ctrlKey: true });
    expect(clipCount()).toBe(start + 1);
    expect(fxs().length).toBe(fxStart + 1);
    expect(chosen()).toBe(2);
    fireEvent.keyDown(document.body, { key: 'Delete' });
    expect(clipCount()).toBe(start);
    expect(fxs().length).toBe(fxStart);

    // A plain press elsewhere leaves the group
    press(beats()[0]!, { ctrlKey: true });
    press(beats()[2]!, { ctrlKey: true });
    expect(chosen()).toBeGreaterThan(1);
    press(beats()[3]!);
    fireEvent.pointerUp(window);
    expect(chosen()).toBe(1);
  });

  it('asks the format, the size and the weight before exporting, and remembers them', () => {
    // A recorder that knows MP4 with AAC and plain WebM
    vi.stubGlobal('MediaRecorder', { isTypeSupported: (m: string) => m === 'video/mp4;codecs=avc1.640028,mp4a.40.2' || m === 'video/webm' });
    try {
      render(<App />);
      openMontage();
      const openExport = () => fireEvent.click(screen.getByRole('button', { name: 'Export the video (MP4 or WebM)' }));
      openExport();
      let dlg = screen.getByRole('dialog', { name: 'Export the video' });
      expect(within(dlg).getByRole('button', { name: 'MP4' })).toHaveAttribute('aria-pressed', 'true');
      expect(within(dlg).getByText(/^1920 × 1080 · ≈ /)).toBeInTheDocument();
      fireEvent.click(within(dlg).getByRole('button', { name: '720p' }));
      fireEvent.click(within(dlg).getByRole('button', { name: '8 MB' }));
      expect(within(dlg).getByText(/^1280 × 720 · ≈ /)).toBeInTheDocument();
      // Escape cancels and keeps nothing
      fireEvent.keyDown(document.body, { key: 'Escape' });
      expect(screen.queryByRole('dialog', { name: 'Export the video' })).toBeNull();
      openExport();
      dlg = screen.getByRole('dialog', { name: 'Export the video' });
      expect(within(dlg).getByRole('button', { name: '1080p' })).toHaveAttribute('aria-pressed', 'true');
      // Export keeps the choice for next time
      fireEvent.click(within(dlg).getByRole('button', { name: '720p' }));
      fireEvent.change(within(dlg).getByRole('spinbutton', { name: 'Max weight in MB' }), { target: { value: '12' } });
      fireEvent.click(within(dlg).getByRole('button', { name: 'WebM (transparent)' }));
      fireEvent.click(within(dlg).getByRole('button', { name: 'Export' }));
      expect(screen.queryByRole('dialog', { name: 'Export the video' })).toBeNull();
      openExport();
      dlg = screen.getByRole('dialog', { name: 'Export the video' });
      expect(within(dlg).getByRole('button', { name: 'WebM (transparent)' })).toHaveAttribute('aria-pressed', 'true');
      expect(within(dlg).getByRole('button', { name: '720p' })).toHaveAttribute('aria-pressed', 'true');
      expect(within(dlg).getByRole('spinbutton', { name: 'Max weight in MB' })).toHaveValue(12);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('greys out MP4 where the recorder cannot make it', () => {
    vi.stubGlobal('MediaRecorder', { isTypeSupported: (m: string) => m.startsWith('video/webm') });
    try {
      render(<App />);
      openMontage();
      fireEvent.click(screen.getByRole('button', { name: 'Export the video (MP4 or WebM)' }));
      const dlg = screen.getByRole('dialog', { name: 'Export the video' });
      expect(within(dlg).getByRole('button', { name: 'MP4' })).toBeDisabled();
      expect(within(dlg).getByRole('button', { name: 'WebM (transparent)' })).toHaveAttribute('aria-pressed', 'true');
      expect(within(dlg).getByRole('button', { name: 'Export' })).toBeEnabled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it('deletes a selected FX clip with the Delete key', () => {
    render(<App />);
    openMontage();
    const fx = () => document.querySelectorAll('.ms-nle-fx-clip').length;
    fireEvent.click(screen.getByRole('button', { name: /Add an FX sound/ }));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Explosion' }));
    const before = fx();
    fireEvent.keyDown(document.body, { key: 'Delete' });
    expect(fx()).toBe(before - 1);
  });

  it('mounts the multi-track montage: beats, zoom, a new beat, an actor track, an FX clip', () => {
    render(<App />);
    openMontage();
    // A video is imported from the backdrop picker itself
    expect(screen.getByRole('option', { name: 'Import a video…' })).toBeInTheDocument();
    // Captioned beats stay visible as voice clips on lane A1 before any voice is made
    expect(document.querySelectorAll('.ms-nle-voice-clip.missing-audio').length).toBeGreaterThanOrEqual(4);
    const zoom = screen.getByRole('slider', { name: 'Zoom' });
    expect(zoom).toHaveValue('95');
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(zoom).toHaveValue('119');
    fireEvent.click(screen.getByRole('button', { name: /New beat/ }));
    expect(screen.getByText('#5/5')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Add actor track/ }));
    expect(screen.getByText('V2')).toBeInTheDocument();
    const fxBefore = document.querySelectorAll('.ms-nle-fx-clip').length;
    // The button opens the list of sounds: nothing is added until one is picked
    fireEvent.click(screen.getByRole('button', { name: /Add an FX sound/ }));
    expect(document.querySelectorAll('.ms-nle-fx-clip').length).toBe(fxBefore);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Snow' }));
    expect(document.querySelectorAll('.ms-nle-fx-clip').length).toBe(fxBefore + 1);
    expect(screen.queryByRole('menu')).not.toBeInTheDocument();
  });

  it('switches the montage format and keeps the scenario across tabs', () => {
    render(<App />);
    openMontage();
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
    openMontage();
    fireEvent.click(railButton('Voice'));
    fireEvent.click(within(screen.getByRole('region', { name: 'Characters' })).getByRole('button', { name: 'Chubi' }));
    expect(screen.getByText(/Character voice \(Chubi\)/)).toBeInTheDocument();
    expect(document.querySelector('.ms-nle-clip.selected')?.textContent).toMatch(/Chubi/);
    // One stage, in capture mode, for the one creature the montage uses
    expect(document.querySelectorAll('.offstage iframe.capture-stage')).toHaveLength(1);
  });

  it('deletes a montage only once it is confirmed, and for good', async () => {
    const { unmount } = render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    const rows = () => [...document.querySelectorAll('.ms-dash-card .ms-dash-title')].map((e) => e.textContent);
    const first = rows()[0]!;
    const count = rows().length;
    // The trash only asks; Cancel keeps the montage
    fireEvent.click(screen.getByRole('button', { name: `Delete ${first}` }));
    const ask = screen.getByRole('alertdialog');
    expect(ask).toHaveTextContent(first);
    fireEvent.click(within(ask).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(rows()).toHaveLength(count);
    // Confirmed: gone (the studio's film stays, and opens), and it stays gone after a reopening
    fireEvent.click(screen.getByRole('button', { name: `Delete ${first}` }));
    fireEvent.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(rows()).not.toContain(first));
    expect(rows()).toEqual(['⚡ MascotStudio in 30 seconds', '⚡ MascotStudio en 30 secondes', '⚡ MascotStudio en 30 segundos', '🎄 The Night Without Snow']);
    expect(document.querySelector('.ms-dash-card.chosen .ms-dash-title')?.textContent).toBe(rows()[0]);
    unmount();
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    expect(rows()).not.toContain(first);
  });

  it('previews a music track from its listen button, without choosing it, and stops it on a second click', () => {
    render(<App />);
    openMontage();
    if (!screen.queryByRole('button', { name: /^Listen · Funk Bass/ })) fireEvent.click(railButton('Music'));
    const listen = screen.getByRole('button', { name: /^Listen · Funk Bass/ });
    fireEvent.click(listen);
    const stop = screen.getByRole('button', { name: /^Stop · Funk Bass/ });
    expect(stop).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Funk Bass/ })).not.toHaveClass('chosen');
    fireEvent.click(stop);
    expect(screen.getByRole('button', { name: /^Listen · Funk Bass/ })).toHaveAttribute('aria-pressed', 'false');
  });

  it('keeps each montage as it was left when another one is opened', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Montage/ }));
    const title = () => (screen.getByRole('textbox', { name: 'Montage title' }) as HTMLInputElement).value;
    // One scenario ships: a second montage to go back and forth with
    fireEvent.click(screen.getByRole('button', { name: 'New montage' }));
    fireEvent.click(screen.getByRole('button', { name: 'Landscape 16:9' }));
    fireEvent.click(screen.getByRole('button', { name: 'All montages' }));
    // The new one is first: the bundled scenario is the second card
    fireEvent.click(screen.getAllByRole('button', { name: /^Open / })[1]!);
    const firstTitle = title();
    const before = clipCount();
    fireEvent.click(screen.getByRole('button', { name: /New beat/ }));
    expect(clipCount()).toBe(before + 1);
    fireEvent.click(screen.getByRole('button', { name: 'All montages' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Open / })[0]!);
    expect(title()).not.toBe(firstTitle);
    fireEvent.click(screen.getByRole('button', { name: 'All montages' }));
    fireEvent.click(screen.getAllByRole('button', { name: /^Open / })[1]!);
    // Reopened with the beat added before
    expect(title()).toBe(firstTitle);
    expect(clipCount()).toBe(before + 1);
  });

  it("opens an agent's film through the door as a new montage, in the editor, and keeps the one being edited", async () => {
    let door: MnemoAgentHandlers | undefined;
    const spy = vi.spyOn(sdk, 'onAgentActions').mockImplementation((handlers) => {
      door = handlers;
      return { ready: Promise.resolve(), off: () => undefined } as unknown as ReturnType<typeof sdk.onAgentActions>;
    });
    try {
      render(<App />);
      // The person renames the montage they edit, leaves the editor, then goes back to the deck
      openMontage();
      fireEvent.change(screen.getByRole('textbox', { name: 'Montage title' }), { target: { value: 'Mon film' } });
      fireEvent.click(screen.getByRole('button', { name: 'All montages' }));
      fireEvent.click(screen.getByRole('tab', { name: /Deck/ }));
      const film = { version: 2, title: 'Agent film', loop: false, tracks: [{ id: 'v1', clips: [{ id: 'a1', start: 0, duration: 2, mascot: 'bip', caption: 'Hello' }] }] };
      let answer: unknown;
      await act(async () => {
        answer = await door!.importMontage!({ scenario: film });
      });
      expect(answer).toMatchObject({ title: 'Agent film', tracks: 1, duration: 2 });
      // The Montage tab opens on the film, in the editor
      expect(screen.getByRole('tab', { name: /Montage/ })).toHaveAttribute('aria-selected', 'true');
      expect(screen.getByRole('textbox', { name: 'Montage title' })).toHaveValue('Agent film');
      // The film is the first card; the montage edited before is still there, under its name
      fireEvent.click(screen.getByRole('button', { name: 'All montages' }));
      const titles = [...document.querySelectorAll('.ms-dash-card .ms-dash-title')].map((e) => e.textContent);
      expect(titles[0]).toBe('Agent film');
      expect(titles).toContain('Mon film');
    } finally {
      spy.mockRestore();
    }
  });

  it("keeps an imported film's word on the human cursor, and lets the person change it in the Clip palette", async () => {
    await renderWithFilm({
      version: 2,
      title: 'En espanol',
      loop: false,
      tracks: [{ id: 'v1', clips: [{ id: 'a1', start: 0, duration: 4, mascot: 'bip' }] }],
      stageClips: [
        { id: 'cursor', prop: 'humanCursor', start: 0, duration: 2, word: 'HUMANO' },
        { id: 'laptop', prop: 'mac', start: 2, duration: 2 },
      ],
    });
    const stored = () => {
      const lib = JSON.parse(window.localStorage.getItem('mascot-studio.montages.v1') ?? '{"items":[]}') as {
        items: Array<{ scenario?: { title: string; stageClips?: Array<Record<string, unknown>> } }>;
      };
      return new Map((lib.items.find((m) => m.scenario?.title === 'En espanol')?.scenario?.stageClips ?? []).map((c) => [c.id, c]));
    };
    await waitFor(() => expect(stored().get('cursor')).toMatchObject({ prop: 'humanCursor', word: 'HUMANO' }));
    const objects = () => [...document.querySelectorAll<HTMLElement>('.ms-nle-obj-clip')];
    const clip = palette('Clip');
    // An object without a word has no field
    selectClip(objects()[1]!);
    expect(clip.queryByRole('textbox', { name: 'Word on the object' })).not.toBeInTheDocument();
    selectClip(objects()[0]!);
    const field = clip.getByRole('textbox', { name: 'Word on the object' });
    expect(field).toHaveValue('HUMANO');
    expect(field).toHaveAttribute('placeholder', 'HUMAIN');
    fireEvent.change(field, { target: { value: 'HUMAN' } });
    await waitFor(() => expect(stored().get('cursor')).toMatchObject({ word: 'HUMAN' }));
    // An empty field gives the object its default word back
    fireEvent.change(field, { target: { value: '' } });
    await waitFor(() => expect(stored().get('cursor')).not.toHaveProperty('word'));
  });

  it('writes on a fur clip, from the Position palette, the gesture, entrance and exit an imported film carries', async () => {
    // The first clip comes with the fields, the person makes the second by hand, the third is a flat mascot
    await renderWithFilm({
      version: 2,
      title: 'Chubi 3D',
      loop: false,
      tracks: [
        {
          id: 'v1',
          clips: [
            { id: 'imported', start: 0, duration: 3, mascot: 'cast:chubi', entrance: 'fromBack', exit: 'spinOut', gesture: 'salto', gestureAt: 1 },
            { id: 'picked', start: 3, duration: 3, mascot: 'cast:chubi' },
            { id: 'flat', start: 6, duration: 2, mascot: 'bip' },
          ],
        },
      ],
    });
    const pos = palette('Position');
    // A flat mascot has no body to move: no gesture row
    selectClip(laneClips()[2]!);
    expect(pos.queryByRole('group', { name: 'Gesture' })).not.toBeInTheDocument();
    selectClip(laneClips()[1]!);
    fireEvent.click(pos.getByRole('button', { name: 'From the back' }));
    fireEvent.click(pos.getByRole('button', { name: 'Spin out' }));
    const gesture = within(pos.getByRole('group', { name: 'Gesture' }));
    fireEvent.click(gesture.getByRole('button', { name: 'Flip' }));
    fireEvent.change(gesture.getByRole('slider', { name: /^Gesture start/ }), { target: { value: '1' } });
    // Apart from its id and its place, the clip made by hand is the imported one
    const placeless = (c: Record<string, unknown> | undefined) =>
      Object.fromEntries(Object.entries(c ?? {}).filter(([k]) => k !== 'id' && k !== 'start' && k !== 'end'));
    await waitFor(() => {
      const clips = storedClips('Chubi 3D');
      expect(clips.get('picked')).toMatchObject({ entrance: 'fromBack', exit: 'spinOut', gesture: 'salto', gestureAt: 1 });
      expect(placeless(clips.get('picked'))).toEqual(placeless(clips.get('imported')));
    });
  });

  it("moves a fur clip's gesture back inside when the clip gets shorter, and says when its line blocks it", async () => {
    await renderWithFilm({
      version: 2,
      title: 'Chubi 3D',
      loop: false,
      tracks: [{ id: 'v1', clips: [{ id: 'c1', start: 0, duration: 3, mascot: 'cast:chubi', entrance: 'fromBack', exit: 'spinOut', gesture: 'salto', gestureAt: 1 }] }],
    });
    selectClip(laneClips()[0]!);
    const gesture = within(palette('Position').getByRole('group', { name: 'Gesture' }));
    const clip = palette('Clip');
    expect(gesture.getByRole('slider', { name: /^Gesture start \(1\.00 s\)/ })).toBeInTheDocument();
    // 2.7 s leave the flip one start, 0.8 s, between the entrance and the exit: it moves there
    fireEvent.change(clip.getByRole('slider', { name: /^Duration/ }), { target: { value: '2.7' } });
    expect(gesture.getByRole('slider', { name: /^Gesture start \(0\.80 s\)/ })).toBeInTheDocument();
    // A line typed: the flip would lift the creature into its bubble, said under the line, and kept
    fireEvent.change(clip.getByRole('textbox', { name: /^Speech bubble/ }), { target: { value: 'Coucou' } });
    expect(clip.getByText('Flip lifts it into its own bubble')).toBeInTheDocument();
    expect(gesture.getByRole('button', { name: 'Flip' })).toHaveAttribute('aria-pressed', 'true');
  });

  it("leaves the flip of a cut's first half where it is, however that half changes, the next clip going on with it", async () => {
    // A flip from 3.5 s, cut at 4 s: the second clip goes on with it (it started 0.5 s before it)
    await renderWithFilm({
      version: 2,
      title: 'Coupe',
      loop: false,
      tracks: [
        {
          id: 'v1',
          clips: [
            { id: 'c1', start: 0, duration: 4, mascot: 'cast:chubi', entrance: 'none', exit: 'none', gesture: 'salto', gestureAt: 3.5 },
            { id: 'c2', start: 4, duration: 2, mascot: 'cast:chubi', entrance: 'none', exit: 'none', gesture: 'salto', gestureAt: -0.5 },
          ],
        },
      ],
    });
    selectClip(laneClips()[0]!);
    const gesture = within(palette('Position').getByRole('group', { name: 'Gesture' }));
    const clip = palette('Clip');
    const said = () => screen.queryAllByText('Flip overlaps the entrance or the exit').length;
    const startsAt = (s: string) => gesture.getByRole('slider', { name: new RegExp(`^Gesture start \\(${s} s\\)`) });
    // The second clip moved from its Start slider, then the first one selected again
    const moveSecond = (to: string) => {
      selectClip(laneClips()[1]!);
      fireEvent.change(clip.getByRole('slider', { name: /^Start/ }), { target: { value: to } });
      selectClip(laneClips()[0]!);
    };
    // Running past the end of its clip is no issue: the next clip plays the rest
    expect(said()).toBe(0);
    // The second clip moved later, a gap between them: it still goes on with the flip
    moveSecond('4.5');
    expect(said()).toBe(0);
    // Shorter from the Clip palette: the flip stays (alone it would move to 2.6 s)
    fireEvent.change(clip.getByRole('slider', { name: /^Duration/ }), { target: { value: '3.8' } });
    expect(startsAt('3.50')).toBeInTheDocument();
    // Trimmed by its edge, 20 px at 100 px a second: 3.6 s, the flip still at 3.5 s
    fireEvent.change(screen.getByRole('slider', { name: 'Zoom' }), { target: { value: '100' } });
    fireEvent.pointerDown(laneClips()[0]!.querySelector('.ms-nle-trim')!, { clientX: 500 });
    fireEvent.pointerMove(window, { clientX: 480 });
    fireEvent.pointerUp(window);
    expect(startsAt('3.50')).toBeInTheDocument();
    expect(said()).toBe(0);
    // The gap closed, the second clip against the first again: nothing to say either
    moveSecond('3.6');
    expect(said()).toBe(0);
    expect(startsAt('3.50')).toBeInTheDocument();
    // An exit from the Motions drawer: the flip plays through it, said, and stays
    fireEvent.click(railButton('Motions'));
    fireEvent.click(document.querySelector<HTMLElement>('.ms-motion-tile[aria-label="Spin out"]')!);
    fireEvent.click(screen.getByRole('button', { name: 'Apply motion' }));
    expect(palette('Position').getByText('Flip overlaps the entrance or the exit')).toBeInTheDocument();
    await waitFor(() => {
      expect(storedClips('Coupe').get('c1')).toMatchObject({ duration: 3.6, exit: 'spinOut', gestureAt: 3.5 });
      expect(storedClips('Coupe').get('c2')).toMatchObject({ start: 3.6, gestureAt: -0.5 });
    });
  });

  it('cuts a jump already over off the second half, and says on both halves when part of a flip plays again', async () => {
    // `old` was cut before this rule: it keeps its finished jump, whatever is cut elsewhere
    const fur = { mascot: 'cast:chubi', entrance: 'none', exit: 'none' };
    await renderWithFilm({
      version: 2,
      title: 'Coupes',
      loop: false,
      tracks: [
        {
          id: 'v1',
          clips: [
            { ...fur, id: 'old', start: 0, duration: 2, gesture: 'saut', gestureAt: -1.8 },
            { ...fur, id: 'jump', start: 2, duration: 4, gesture: 'saut', gestureAt: 0.2 },
            { ...fur, id: 'flip', start: 6, duration: 4, gesture: 'salto', gestureAt: 0.5 },
            { ...fur, id: 'proud', start: 10, duration: 3, gesture: 'fier', gestureAt: 0.2 },
          ],
        },
      ],
    });
    // Cut with the Split button, the playhead set: the jump (0.9 s) 2 s in, over by then; the flip
    // (1.2 s) 1 s in, still playing; the proud stance 1.5 s in, held to the end of its clip
    for (const at of ['4', '7', '11.5']) {
      fireEvent.change(screen.getByRole('slider', { name: 'Position' }), { target: { value: at } });
      fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    }
    const half = (id: string) => [...storedClips('Coupes').entries()].find(([k]) => k.startsWith(`${id}-cut-`))?.[1];
    await waitFor(() => {
      expect(half('jump')).toMatchObject({ start: 4, duration: 2 });
      expect(half('jump')).not.toHaveProperty('gesture');
      expect(half('jump')).not.toHaveProperty('gestureAt');
      expect(storedClips('Coupes').get('jump')).toMatchObject({ duration: 2, gesture: 'saut', gestureAt: 0.2 });
      expect(half('flip')).toMatchObject({ gesture: 'salto', gestureAt: -0.5 });
      expect(half('proud')).toMatchObject({ gesture: 'fier', gestureAt: -1.3 });
      expect(storedClips('Coupes').get('old')).toMatchObject({ gesture: 'saut', gestureAt: -1.8 });
    });
    // The clips by start: old, jump and its half, flip and its half, proud and its half
    const note = 'Flip partly plays again after the split';
    selectClip(laneClips()[4]!);
    expect(screen.queryByText(note)).not.toBeInTheDocument();
    // The second flip started 0.3 s later: 0.3 s of it play on both sides of the cut
    const gesture = within(palette('Position').getByRole('group', { name: 'Gesture' }));
    fireEvent.change(gesture.getByRole('slider', { name: /^Gesture start/ }), { target: { value: '-0.2' } });
    expect(palette('Position').queryByText(note), 'second half, Position palette').toBeInTheDocument();
    expect(palette('Clip').queryByText(note), 'second half, Clip palette').toBeInTheDocument();
    selectClip(laneClips()[3]!);
    expect(palette('Position').queryByText(note), 'first half, Position palette').toBeInTheDocument();
    expect(palette('Clip').queryByText(note), 'first half, Clip palette').toBeInTheDocument();
    await waitFor(() => expect(half('flip')).toMatchObject({ gestureAt: -0.2 }));
  });

  it('selects the second half after a cut, past a clip that starts under the first', async () => {
    // `under` starts inside `long`, which hides it: by start it comes between the two halves
    const fur = { mascot: 'cast:chubi', entrance: 'none', exit: 'none' };
    await renderWithFilm({
      version: 2,
      title: 'Dessous',
      loop: false,
      tracks: [
        {
          id: 'v1',
          clips: [
            { ...fur, id: 'long', start: 0, duration: 4 },
            { ...fur, id: 'under', start: 1, duration: 2.5 },
          ],
        },
      ],
    });
    fireEvent.change(screen.getByRole('slider', { name: 'Position' }), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    // The Clip palette shows the selected clip: the second half starts at the cut, `under` at 1 s
    const start = palette('Clip').getByRole('slider', { name: /^Start/ }) as HTMLInputElement;
    expect(Number(start.value), 'start of the clip selected after the cut').toBe(2);
    await waitFor(() => {
      const half = [...storedClips('Dessous').entries()].find(([k]) => k.startsWith('long-cut-'))?.[1];
      expect(half).toMatchObject({ start: 2, duration: 2 });
      expect(storedClips('Dessous').get('under')).toMatchObject({ start: 1, duration: 2.5 });
    });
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
    openMontage();
    fireEvent.click(railButton('Voice'));
    expect(screen.getByText(/Character voice \(Krabo\)/)).toBeInTheDocument();
    expect(screen.getByLabelText('Engine')).toBeInTheDocument();
  });
});
