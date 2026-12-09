import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FurPuppet } from './furPuppet';

describe('FurPuppet start', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const settled = (p: Promise<void>) => {
    let state = 'pending';
    p.then(
      () => (state = 'ready'),
      (e: Error) => (state = e.message)
    );
    return () => state;
  };

  it('waits for a slow page: the 15 s for a broken stage start at its load, not at its creation', async () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const puppet = new FurPuppet(frame);
    const state = settled(puppet.ready);

    // three.js still downloading after a minute: not a failure
    await vi.advanceTimersByTimeAsync(60_000);
    expect(state()).toBe('pending');

    // The page has loaded, and its stage never answers: that is a broken stage
    frame.dispatchEvent(new Event('load'));
    await vi.advanceTimersByTimeAsync(14_000);
    expect(state()).toBe('pending');
    await vi.advanceTimersByTimeAsync(2_000);
    expect(state()).toBe('FUR_STAGE_TIMEOUT');
    puppet.dispose();
    frame.remove();
  });

  it('still gives up on a page that never loads', async () => {
    const frame = document.createElement('iframe');
    document.body.appendChild(frame);
    const puppet = new FurPuppet(frame);
    const state = settled(puppet.ready);
    await vi.advanceTimersByTimeAsync(181_000);
    expect(state()).toBe('FUR_STAGE_TIMEOUT');
    puppet.dispose();
    frame.remove();
  });
});
