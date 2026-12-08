import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const host = vi.hoisted(() => ({
  loadHostState: vi.fn(),
  mergeHostState: vi.fn(async () => undefined),
}));
vi.mock('../host', () => host);

// The store keeps module state (may it write the app's copy?): a fresh module per test
async function freshStore() {
  vi.resetModules();
  return import('./castStore');
}

describe("the cast's copy in the app", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    window.localStorage.clear();
    host.loadHostState.mockReset();
    host.mergeHostState.mockClear();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('never writes the defaults over the app copy when reading it failed', async () => {
    const store = await freshStore();
    host.loadHostState.mockRejectedValueOnce(new Error('TIMEOUT'));
    await expect(store.readHostCopy()).rejects.toThrow('TIMEOUT');
    store.saveCast(store.defaultCast());
    await vi.advanceTimersByTimeAsync(5_000);
    expect(host.mergeHostState).not.toHaveBeenCalled();
    // ...and the local copy says it was never checked against the app's
    expect(store.localCastUnconfirmed()).toBe(true);
  });

  it('a later successful read lets the cast follow, and clears the mark', async () => {
    const store = await freshStore();
    host.loadHostState.mockRejectedValueOnce(new Error('TIMEOUT'));
    await expect(store.readHostCopy()).rejects.toThrow();
    store.saveCast(store.defaultCast());
    host.loadHostState.mockResolvedValueOnce({ cast: [] });
    await store.readHostCopy();
    expect(store.localCastUnconfirmed()).toBe(false);
    const cast = store.defaultCast().slice(0, 1);
    store.saveCast(cast);
    await vi.advanceTimersByTimeAsync(2_000);
    expect(host.mergeHostState).toHaveBeenCalledWith({ cast });
  });

  it('tells the studio when the app refuses its copy (too large)', async () => {
    const store = await freshStore();
    store.allowHostWrites();
    const heard: Array<string | null> = [];
    const stop = store.watchHostSaves((e) => heard.push(e));
    host.mergeHostState.mockRejectedValueOnce(new Error('TOO_LARGE'));
    store.saveCast(store.defaultCast());
    await vi.advanceTimersByTimeAsync(2_000);
    store.saveCast(store.defaultCast().slice(0, 2));
    await vi.advanceTimersByTimeAsync(2_000);
    expect(heard).toEqual(['TOO_LARGE', null]);
    stop();
  });

  it("a window that started from its own cast writes the app's copy without reading it", async () => {
    const store = await freshStore();
    store.allowHostWrites();
    store.saveCast(store.defaultCast());
    await vi.advanceTimersByTimeAsync(2_000);
    expect(host.mergeHostState).toHaveBeenCalledTimes(1);
    expect(store.localCastUnconfirmed()).toBe(false);
  });
});
