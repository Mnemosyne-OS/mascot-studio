import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import App from './App';

describe('MascotStudio App', () => {
  beforeEach(() => {
    window.localStorage.clear();
  });
  it('opens directly on Scenario Timeline, and switches cleanly to Studio & Export and Contact Sheet', () => {
    render(<App />);
    expect(screen.getByText('MascotStudio')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: /Scenario Timeline/ })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByText('Ready scenarios')).toBeInTheDocument();
    // Captioned beats remain visible as voice clips on lane A1 even before TTS synthesis
    expect(document.querySelectorAll('.ms-nle-voice-clip.missing-audio').length).toBeGreaterThanOrEqual(4);

    // Switch to Studio & Export and select Krabo
    fireEvent.click(screen.getByRole('tab', { name: 'Studio & Export' }));
    expect(screen.getByText('Krabo')).toBeInTheDocument();
    expect(screen.getByText('Bip-01')).toBeInTheDocument();

    // Selecting Krabo switches style to CLI Block automatically
    fireEvent.click(screen.getByText('Krabo'));
    expect(screen.getByText(/Krabo • CLI Block/)).toBeInTheDocument();

    // Switch to Contact Sheet tab
    fireEvent.click(screen.getByRole('tab', { name: 'Contact Sheet' }));
    expect(screen.getByText('21 Mascots')).toBeInTheDocument();
    expect(screen.getByText('8 Visual Styles')).toBeInTheDocument();
  });

  it('filters mascots by search query cleanly', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Studio & Export' }));
    const input = screen.getByPlaceholderText(/Search mascots/);
    fireEvent.change(input, { target: { value: 'Kero' } });
    expect(screen.getByText('Kero')).toBeInTheDocument();
    expect(screen.queryByText('Bip-01')).not.toBeInTheDocument();
  });

  it('manages timeline beats, zoom in/out controls, and captures Studio pose', () => {
    render(<App />);
    expect(screen.getByText('Scenario beats')).toBeInTheDocument();

    // Zoom In / Zoom Out buttons adjust timeline scale
    expect(screen.getByText('95px/s')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom in' }));
    expect(screen.getByText('119px/s')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Zoom out' }));
    expect(screen.getByText('95px/s')).toBeInTheDocument();

    // Reset back cleanly & test beats
    // Add a new beat cleanly
    fireEvent.click(screen.getByRole('button', { name: /New beat/ }));
    expect(screen.getByText('#5/5')).toBeInTheDocument();

    // Right-edge trim handle drag shrinks active beat duration cleanly
    const trimHandles = document.querySelectorAll('.ms-nle-trim');
    expect(trimHandles.length).toBe(5);
    fireEvent.pointerDown(trimHandles[4]!, { clientX: 500 });
    fireEvent.pointerMove(window, { clientX: 405 }); // -95px at 95px/s => -1.0s
    fireEvent.pointerUp(window);
    expect(screen.getByText(/Duration \(1\.4s\)/)).toBeInTheDocument();

    // Switch to studio and capture into timeline
    fireEvent.click(screen.getByRole('tab', { name: 'Studio & Export' }));
    fireEvent.click(screen.getByRole('button', { name: /Add to scenario/ }));
    expect(screen.getByText('#6/6')).toBeInTheDocument();
  });

  it('supports adding simultaneous actor tracks, scene backdrops, and FX clips', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Scenario Timeline/ }));

    // Add a parallel actor track V2
    fireEvent.click(screen.getByRole('button', { name: /Add actor track/ }));
    expect(screen.getByText('V1')).toBeInTheDocument();
    expect(screen.getByText('V2')).toBeInTheDocument();

    // Change backdrop cleanly
    const backdropSelect = screen.getByLabelText('Backdrop') as HTMLSelectElement;
    fireEvent.change(backdropSelect, { target: { value: 'sky' } });
    expect(backdropSelect.value).toBe('sky');

    // Add an FX effect clip at playhead and verify FX audio controls in Inspector
    const fxBefore = document.querySelectorAll('.ms-nle-fx-clip').length;
    fireEvent.click(screen.getByRole('button', { name: /Add FX/ }));
    const fxAfter = document.querySelectorAll('.ms-nle-fx-clip').length;
    expect(fxAfter).toBe(fxBefore + 1);
    expect(screen.getByRole('button', { name: /Test sound/ })).toBeInTheDocument();
    expect(screen.getByLabelText(/Mute FX SFX/)).toBeInTheDocument();
  });

  it('shows per-character voice profile selector and opens prompt voice forge', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Scenario Timeline/ }));
    expect(screen.getByText(/Character voice \(Krabo\)/)).toBeInTheDocument();
    expect(screen.getByLabelText('Engine')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Prompt voice creator/ }));
    expect(screen.getByRole('button', { name: /Generate voice \(Qwen3\)/ })).toBeInTheDocument();
  });

  it('allows configuring the M1 bass/music backing track, ducking, and mute state', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Scenario Timeline/ }));

    expect(screen.getByText('M1')).toBeInTheDocument();
    const musicBtn = document.querySelector('.ms-nle-music-clip') as HTMLButtonElement | null;
    expect(musicBtn).not.toBeNull();
    fireEvent.click(musicBtn!);

    expect(screen.getByText('Music / Bass')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Slap Bass Cartoon' }));
    expect(screen.getByText(/Slap Bass Cartoon · 118 BPM/)).toBeInTheDocument();

    const duckBox = screen.getByLabelText('Auto-duck under voices') as HTMLInputElement;
    expect(duckBox.checked).toBe(true);
    fireEvent.click(duckBox);
    expect(duckBox.checked).toBe(false);

    const muteBox = screen.getByRole('checkbox', { name: 'Mute M1 music' }) as HTMLInputElement;
    expect(muteBox.checked).toBe(false);
    fireEvent.click(muteBox);
    expect(muteBox.checked).toBe(true);
  });

  it('switches video format between 16:9, 9:16 Short, and 1:1 Square', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Scenario Timeline/ }));

    const stage = document.querySelector('.ms-nle-stage') as HTMLElement | null;
    expect(stage?.className).toContain('fmt-16-9');

    fireEvent.click(screen.getByRole('button', { name: '9:16' }));
    expect(stage?.className).toContain('fmt-9-16');

    fireEvent.click(screen.getByRole('button', { name: '1:1' }));
    expect(stage?.className).toContain('fmt-1-1');

    fireEvent.click(screen.getByRole('button', { name: '16:9' }));
    expect(stage?.className).toContain('fmt-16-9');
  });

  it('adds independent O1 stage objects (Mac, dog, pillbox) and edits Minion motion path', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: /Scenario Timeline/ }));

    expect(screen.getByText('O1')).toBeInTheDocument();
    const beforeObjs = document.querySelectorAll('.ms-nle-obj-clip').length;
    fireEvent.click(screen.getByRole('button', { name: /Add object/ }));
    expect(document.querySelectorAll('.ms-nle-obj-clip').length).toBe(beforeObjs + 1);
    expect(screen.getByLabelText('Behind actors')).toBeInTheDocument();

    // Return to clip inspector & verify Minion motion selector exists
    fireEvent.click(document.querySelector('.ms-nle-clip') as HTMLElement);
    const mvSel = screen.getByLabelText('Motion') as HTMLSelectElement;
    fireEvent.change(mvSel, { target: { value: 'waddle' } });
    expect(mvSel.value).toBe('waddle');
  });

  it('provides categorized asset drawer with mini tooltip icons, animated motion apply, O1 drop, and canvas click selection', () => {
    render(<App />);

    // Props category uses icon-only mini tiles with designed CSS tooltips (no verbose visible label inside button)
    const drawer = screen.getByRole('region', { name: 'Assets' });
    expect(drawer).toBeInTheDocument();
    const macTile = drawer.querySelector('.ms-mini-tile[data-tooltip="Mac"]');
    expect(macTile).not.toBeNull();
    expect(macTile!.textContent).toBe('');

    // Drag-and-drop stage object from drawer onto O1 lane creates a new O1 clip
    const objLane = document.querySelector('.ms-nle-lane.obj') as HTMLElement;
    const beforeObjs = document.querySelectorAll('.ms-nle-obj-clip').length;
    const dropData = new Map<string, string>();
    const payloadStr = JSON.stringify({ kind: 'stageProp', prop: 'mac' });
    dropData.set('application/x-mascot-asset', payloadStr);
    fireEvent.drop(objLane, {
      clientX: 240,
      dataTransfer: {
        getData: (k: string) => dropData.get(k) ?? '',
        dropEffect: 'copy',
      },
    });
    expect(document.querySelectorAll('.ms-nle-obj-clip').length).toBe(beforeObjs + 1);
    expect(screen.getByLabelText('Behind actors')).toBeInTheDocument();

    // Clicking object on canvas selects O1; clicking below it on the character selects its beat on timeline
    const canvas = document.querySelector('.ms-canvas.interactive') as HTMLCanvasElement;
    expect(canvas).not.toBeNull();
    fireEvent.pointerDown(canvas, { clientX: canvas.width * 0.5, clientY: canvas.height * 0.42 });
    expect(screen.getByLabelText('Behind actors')).toBeInTheDocument();
    fireEvent.pointerDown(canvas, { clientX: canvas.width * 0.5, clientY: canvas.height * 0.64 });
    expect(screen.getByText('Selected beat')).toBeInTheDocument();

    // Switch drawer to Motions category, preview Hop, and click Apply motion
    fireEvent.click(screen.getByRole('tab', { name: 'Motions' }));
    expect(screen.getByLabelText('Motion preview')).toBeInTheDocument();
    fireEvent.click(document.querySelector('.ms-nle-clip') as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: 'Hop' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply motion' }));
    expect((screen.getByLabelText('Motion') as HTMLSelectElement).value).toBe('hop');
  });

  it('toggles playback with Space and supports Ctrl+C / Ctrl+V / Ctrl+X on clips', () => {
    render(<App />);

    // Initially paused -> Space starts playing (button swaps to Pause), Space again pauses (button swaps to Play)
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    fireEvent.keyDown(window, { key: ' ', code: 'Space' });
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();

    // Typing Space inside caption input does NOT toggle playback
    const captionInput = screen.getByPlaceholderText(/Production crashed/);
    fireEvent.keyDown(captionInput, { key: ' ', code: 'Space' });
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();

    // Pressing Space while focused directly on a timeline clip still toggles playback
    const firstClip = document.querySelector('.ms-nle-clip') as HTMLElement;
    firstClip.focus();
    fireEvent.keyDown(firstClip, { key: ' ', code: 'Space' });
    expect(screen.getByRole('button', { name: 'Pause' })).toBeInTheDocument();
    fireEvent.keyDown(firstClip, { key: ' ', code: 'Space' });
    expect(screen.getByRole('button', { name: 'Play' })).toBeInTheDocument();

    // Ctrl+C then Ctrl+V duplicates selected beat on timeline
    const initialBeats = document.querySelectorAll('.ms-nle-clip').length;
    fireEvent.keyDown(window, { key: 'c', ctrlKey: true });
    expect(screen.getByText('Copied to clipboard')).toBeInTheDocument();
    fireEvent.keyDown(window, { key: 'v', ctrlKey: true });
    expect(document.querySelectorAll('.ms-nle-clip').length).toBe(initialBeats + 1);
    expect(screen.getByText('Pasted on timeline')).toBeInTheDocument();

    // Ctrl+X cuts the newly pasted beat back off the timeline
    fireEvent.keyDown(window, { key: 'x', ctrlKey: true });
    expect(document.querySelectorAll('.ms-nle-clip').length).toBe(initialBeats);
    expect(screen.getByText('Cut to clipboard')).toBeInTheDocument();

    // Also works on O1 stage object clips
    fireEvent.click(screen.getByRole('button', { name: /Add object/ }));
    const stageCount = document.querySelectorAll('.ms-nle-obj-clip').length;
    fireEvent.keyDown(window, { key: 'c', ctrlKey: true });
    fireEvent.keyDown(window, { key: 'v', ctrlKey: true });
    expect(document.querySelectorAll('.ms-nle-obj-clip').length).toBe(stageCount + 1);
    fireEvent.keyDown(window, { key: 'x', ctrlKey: true });
    expect(document.querySelectorAll('.ms-nle-obj-clip').length).toBe(stageCount);
  });

  it('reveals secret mascot Easter Egg when typing secret or double-clicking brand', () => {
    render(<App />);
    for (const ch of 'secret') {
      fireEvent.keyDown(window, { key: ch });
    }
    expect(screen.getByText(/Secret mascot Easter Egg unlocked/i)).toBeInTheDocument();

    const brand = document.querySelector('.ms-brand') as HTMLElement;
    fireEvent.doubleClick(brand);
    expect(screen.getByRole('status')).toHaveTextContent(/Easter Egg/);
  });

  it('switches to Cinema 2D style automatically when selecting an Everyday Human or AI Host character', () => {
    render(<App />);
    fireEvent.click(screen.getByRole('tab', { name: 'Studio & Export' }));
    expect(screen.getByText('Nova')).toBeInTheDocument();
    expect(screen.getByText('Alex')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Nova'));
    expect(screen.getByText(/Nova • Cinéma Humain 2D/)).toBeInTheDocument();
  });
});
