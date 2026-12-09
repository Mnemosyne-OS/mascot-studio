import { fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { normalizeBeat, type ScenarioBeat } from '@mascot-engine';
import { translate, type Key } from '../i18n/strings';
import { FUR_GESTURES } from './furGestures';
import { GestureIssueNotes, GesturePicker } from './GesturePicker';

const t = (key: Key, vars?: Record<string, string | number>) => translate('en', key, vars);

function clip(raw: Partial<ScenarioBeat> & { duration: number }): ScenarioBeat {
  return normalizeBeat({ mascot: 'cast:chubi', entrance: 'none', exit: 'none', ...raw }, 0, 0);
}

/**
 * The row with the clip it edits, patched the way the montage patches a clip (normalizeBeat).
 * `goesOn`: a later clip goes on with the clip's gesture, as after a cut.
 */
function mount(start: ScenarioBeat, goesOn = false) {
  const state = { clip: start, writes: [] as Array<{ patch: Partial<ScenarioBeat>; step: boolean }> };
  function Harness() {
    const [c, setC] = useState(start);
    return (
      <GesturePicker
        clip={c}
        goesOn={goesOn}
        t={t}
        onPatch={(patch, step) => {
          state.writes.push({ patch, step });
          state.clip = normalizeBeat({ ...state.clip, ...patch }, 0, state.clip.start);
          setC(state.clip);
        }}
      />
    );
  }
  const { unmount } = render(<Harness />);
  const row = within(screen.getByRole('group', { name: 'Gesture' }));
  return { state, row, unmount };
}

describe('the Gesture row of the Position palette', () => {
  it('offers none and the 15 gestures on a clip that neither speaks nor holds a sign', () => {
    const { row } = mount(clip({ duration: 3 }));
    expect(row.getAllByRole('button')).toHaveLength(1 + FUR_GESTURES.length);
    expect(row.getByRole('button', { name: 'No gesture' })).toHaveAttribute('aria-pressed', 'true');
    for (const b of row.getAllByRole('button')) expect(b).toBeEnabled();
    // No gesture, no start to set
    expect(row.queryByRole('slider')).not.toBeInTheDocument();
  });

  it('writes the gesture and its start right after the entrance, as one undo step', () => {
    const { row, state } = mount(clip({ duration: 3, entrance: 'fromBack' }));
    fireEvent.click(row.getByRole('button', { name: 'Flip' }));
    expect(state.writes).toEqual([{ patch: { gesture: 'salto', gestureAt: 0.8 }, step: true }]);
    expect(state.clip).toMatchObject({ gesture: 'salto', gestureAt: 0.8 });
    expect(row.getByRole('button', { name: 'Flip' })).toHaveAttribute('aria-pressed', 'true');
    // The start slides between the end of the entrance and the last start that ends in the clip
    const start = row.getByRole('slider', { name: /^Gesture start \(0\.80 s\)/ });
    expect(start).toHaveAttribute('min', '0.8');
    expect(start).toHaveAttribute('max', '1.8');
    fireEvent.change(start, { target: { value: '1.25' } });
    expect(state.clip.gestureAt).toBe(1.25);
    expect(state.writes.at(-1)).toEqual({ patch: { gestureAt: 1.25 }, step: false });
  });

  it('takes the gesture off with none, its start with it', () => {
    const { row, state } = mount(clip({ duration: 3, gesture: 'hoche', gestureAt: 0.5 }));
    fireEvent.click(row.getByRole('button', { name: 'No gesture' }));
    expect('gesture' in state.clip).toBe(false);
    expect('gestureAt' in state.clip).toBe(false);
    expect(row.getByRole('button', { name: 'No gesture' })).toHaveAttribute('aria-pressed', 'true');
  });

  it('greys out what would lift a creature that speaks into its bubble, the reason in the tooltip', () => {
    const { row } = mount(clip({ duration: 3, caption: 'Salut !' }));
    const jump = row.getByRole('button', { name: 'Jump' });
    expect(jump).toBeDisabled();
    expect(jump).toHaveAttribute('title', 'Jump lifts it into its own bubble');
    expect(row.getByRole('button', { name: 'Nod' })).toBeEnabled();
    expect(row.getByRole('button', { name: 'Turn around' })).toBeEnabled();
  });

  it('greys out what would turn a creature under its sign', () => {
    const { row } = mount(clip({ duration: 3, prop: 'sign', signText: 'CRÉE' }));
    expect(row.getByRole('button', { name: 'Flip' })).toHaveAttribute('title', 'Flip turns it under its sign');
    expect(row.getByRole('button', { name: 'Flip' })).toBeDisabled();
    expect(row.getByRole('button', { name: 'Jump' })).toBeEnabled();
  });

  it('greys out a gesture longer than what the entrance leaves', () => {
    const { row } = mount(clip({ duration: 1.5, entrance: 'fromBack' }));
    expect(row.getByRole('button', { name: 'Dance' })).toBeDisabled();
    expect(row.getByRole('button', { name: 'Dance' })).toHaveAttribute('title', 'Dance does not fit between the entrance and the exit');
    expect(row.getByRole('button', { name: 'Nod' })).toBeDisabled();
    // 0.7 s left: only what is short enough
    expect(row.getByRole('button', { name: 'Proud' })).toBeEnabled();
  });

  it("says what went wrong with the clip's gesture, and picking it again brings it back inside", () => {
    const { row, state } = mount(clip({ duration: 3, entrance: 'fromBack', gesture: 'saut', gestureAt: 0.2 }));
    expect(row.getByText('Jump overlaps the entrance or the exit')).toBeInTheDocument();
    const jump = row.getByRole('button', { name: 'Jump' });
    expect(jump).toBeEnabled();
    fireEvent.click(jump);
    expect(state.clip.gestureAt).toBe(0.8);
    expect(row.queryByText('Jump overlaps the entrance or the exit')).not.toBeInTheDocument();
  });

  it('says nothing about the first half of a cut through its gesture, whose start stays reachable', () => {
    // A flip from 1.5 s on a 2 s clip: alone it runs past the end, said, its start out of reach
    const alone = mount(clip({ duration: 2, gesture: 'salto', gestureAt: 1.5 }));
    expect(alone.row.getByText('Flip overlaps the entrance or the exit')).toBeInTheDocument();
    expect(alone.row.getByRole('slider', { name: /^Gesture start/ })).toHaveAttribute('max', '0.8');
    alone.unmount();
    // The next clip goes on with it: nothing to say, and the slider reaches where it starts
    const { row } = mount(clip({ duration: 2, gesture: 'salto', gestureAt: 1.5 }), true);
    expect(row.queryByText('Flip overlaps the entrance or the exit')).not.toBeInTheDocument();
    expect(row.getByRole('slider', { name: /^Gesture start \(1\.50 s\)/ })).toHaveAttribute('max', '1.5');
  });

  it('leaves a gesture that fits where it is when its tile is picked again, one cut in two included', () => {
    // The second half of a cut through a flip, started 0.5 s before the clip: it would replay
    const second = mount(clip({ duration: 3, gesture: 'salto', gestureAt: -0.5 }));
    fireEvent.click(second.row.getByRole('button', { name: 'Flip' }));
    expect(second.state.writes).toEqual([]);
    second.unmount();
    // The first half, the next clip going on with it: its end would play twice
    const first = mount(clip({ duration: 2, gesture: 'salto', gestureAt: 1.5 }), true);
    fireEvent.click(first.row.getByRole('button', { name: 'Flip' }));
    expect(first.state.writes).toEqual([]);
    first.unmount();
    // The same clip alone runs past its end: picking it again is what brings it back inside
    const alone = mount(clip({ duration: 2, gesture: 'salto', gestureAt: 1.5 }));
    fireEvent.click(alone.row.getByRole('button', { name: 'Flip' }));
    expect(alone.state.writes).toEqual([{ patch: { gesture: 'salto', gestureAt: 0.8 }, step: true }]);
  });

  it('keeps the clip’s own gesture chosen and pickable once a rule blocks it, and says why', () => {
    const { row } = mount(clip({ duration: 3, caption: 'Coucou', gesture: 'saut', gestureAt: 0.5 }));
    const jump = row.getByRole('button', { name: 'Jump' });
    expect(jump).toHaveAttribute('aria-pressed', 'true');
    expect(jump).toBeEnabled();
    expect(row.getByText('Jump lifts it into its own bubble')).toBeInTheDocument();
  });
});

describe('the notes under the line of the Clip palette', () => {
  it('say what is wrong with the gesture, and nothing when all is well', () => {
    const { container, rerender } = render(<GestureIssueNotes clip={clip({ duration: 3, caption: 'Coucou', gesture: 'danse', gestureAt: 0 })} t={t} />);
    expect(screen.getByText('Dance lifts it into its own bubble')).toBeInTheDocument();
    rerender(<GestureIssueNotes clip={clip({ duration: 3, caption: 'Coucou', gesture: 'hoche', gestureAt: 0 })} t={t} />);
    expect(container).toBeEmptyDOMElement();
    // The first half of a cut through a flip: said alone, not once the next clip goes on with it
    const firstHalf = clip({ duration: 2, gesture: 'salto', gestureAt: 1.5 });
    rerender(<GestureIssueNotes clip={firstHalf} t={t} />);
    expect(screen.getByText('Flip overlaps the entrance or the exit')).toBeInTheDocument();
    rerender(<GestureIssueNotes clip={firstHalf} goesOn t={t} />);
    expect(container).toBeEmptyDOMElement();
  });
});
