import { describe, expect, it, vi } from 'vitest';
import { syncBackdropVideo, type VideoLike } from './backdropVideo';

function fakeVideo(duration = 10): VideoLike & { plays: number; pauses: number; seeks: number[] } {
  let time = 0;
  const v = {
    duration,
    paused: true,
    seeking: false,
    plays: 0,
    pauses: 0,
    seeks: [] as number[],
    get currentTime() {
      return time;
    },
    set currentTime(x: number) {
      time = x;
      v.seeks.push(x);
    },
    play: vi.fn(async () => {
      v.paused = false;
      v.plays += 1;
    }),
    pause: () => {
      v.paused = true;
      v.pauses += 1;
    },
  };
  return v;
}

describe('the backdrop video follows the playhead', () => {
  it('starts from the playhead, and is left alone while it keeps up', async () => {
    const v = fakeVideo();
    syncBackdropVideo(v, 2, true);
    await Promise.resolve();
    expect(v.seeks).toEqual([2]);
    expect(v.plays).toBe(1);
    v.currentTime = 2.1;
    v.seeks.length = 0;
    syncBackdropVideo(v, 2.2, true);
    expect(v.seeks).toEqual([]);
    expect(v.plays).toBe(1);
  });

  it('is sought back when it drifts (a loop, a jump), and on a scrub while paused', () => {
    const v = fakeVideo();
    syncBackdropVideo(v, 0, true);
    syncBackdropVideo(v, 5, true);
    expect(v.currentTime).toBe(5);
    syncBackdropVideo(v, 3, false);
    expect(v.paused).toBe(true);
    expect(v.currentTime).toBe(3);
  });

  it('rests on its last frame past its end, without changing the montage', () => {
    const v = fakeVideo(4);
    syncBackdropVideo(v, 1, true);
    syncBackdropVideo(v, 6, true);
    expect(v.paused).toBe(true);
    expect(v.currentTime).toBe(4);
  });
});
