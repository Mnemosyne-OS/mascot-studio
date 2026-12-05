import { describe, expect, it, vi } from 'vitest';
import manifest from '../mnemo-plugin.json';
import { mascotStudioAgentHandlers, type StudioDoor, type StudioStateSnapshot } from './agentActions';

interface Declared {
  id: string;
  summary: string;
  effect: string;
  params?: Record<string, { type: string; description: string }>;
  required?: string[];
}

const declared: Declared[] = (manifest as { agentActions?: Declared[] }).agentActions ?? [];
const guide: unknown = (manifest as { agentGuide?: unknown }).agentGuide;

function createDoor(): StudioDoor {
  let snap: StudioStateSnapshot = {
    mascot: 'bip',
    style: 'cartoon',
    expression: 'happy',
    prop: 'none',
    theme: 'kawaii',
    entrance: 'pop',
    signText: 'LOCAL',
    stickerOutline: true,
    flipX: false,
    autoTalk: false,
    favorites: ['this-is-fine'],
  };
  return {
    getState: () => snap,
    configure: vi.fn((patch) => {
      snap = { ...snap, ...patch };
      return snap;
    }),
    exportAsset: vi.fn(async (format, size) => ({ saved: `C:/Apps/MascotStudio/bip.${format}` + (size ? '' : '') })),
    toggleFavorite: vi.fn(async (id, on) => {
      snap = { ...snap, favorites: on ? [...new Set([...snap.favorites, id])] : snap.favorites.filter((x) => x !== id) };
      return snap.favorites;
    }),
    loadScenario: vi.fn((scenarioId) => ({ scenarioId, title: 'Episode', tracks: 3, duration: 11.4 })),
    setVoiceProfile: vi.fn((p) => p),
    generateVoices: vi.fn(async () => ({ generated: 9 })),
  };
}

describe('MascotStudio manifest and agentActions parity', () => {
  it('declares matching handlers for every action', () => {
    const handlers = mascotStudioAgentHandlers(createDoor());
    expect(declared.length).toBeGreaterThan(0);
    expect(Object.keys(handlers).sort()).toEqual(declared.map((a) => a.id).sort());
  });

  it('passes host manifest validation bounds', () => {
    expect(declared.length).toBeLessThanOrEqual(40);
    expect(new Set(declared.map((a) => a.id)).size).toBe(declared.length);
    for (const a of declared) {
      expect(a.id).toMatch(/^[a-z][a-zA-Z0-9]{0,39}$/);
      expect(['read', 'write', 'spend']).toContain(a.effect);
      expect(a.summary.trim().length).toBeGreaterThan(0);
      expect(a.summary.length).toBeLessThanOrEqual(300);
      const params = a.params ?? {};
      expect(Object.keys(params).length).toBeLessThanOrEqual(16);
      for (const [k, p] of Object.entries(params)) {
        expect(k).toMatch(/^[a-zA-Z][a-zA-Z0-9]{0,39}$/);
        expect(['string', 'number', 'boolean', 'object', 'list']).toContain(p.type);
      }
      for (const req of a.required ?? []) expect(Object.keys(params)).toContain(req);
    }
    const guideText = Array.isArray(guide) ? guide.map((l) => `- ${String(l)}`).join('\n') : String(guide ?? '');
    expect(guideText.length).toBeGreaterThan(0);
    expect(guideText.length).toBeLessThanOrEqual(1500);
  });

  it('rejects unknown mascot or preset values cleanly', async () => {
    const handlers = mascotStudioAgentHandlers(createDoor());
    await expect(Promise.resolve(handlers.configure!({ mascot: 'unknown-hero' }))).rejects.toThrow(/Invalid mascot/);
    await expect(Promise.resolve(handlers.configure!({ preset: 'nope' }))).rejects.toThrow(/Unknown preset/);
    await expect(Promise.resolve(handlers.toggleFavorite!({ presetId: 'nope', favorite: true }))).rejects.toThrow(/Unknown presetId/);
  });

  it('configures valid mascot state and exports via the same door', async () => {
    const door = createDoor();
    const handlers = mascotStudioAgentHandlers(door);
    const res = await handlers.configure!({ mascot: 'krab', style: 'cli-block', expression: 'panicked', prop: 'laptopFire' });
    expect((res as { state: StudioStateSnapshot }).state.mascot).toBe('krab');
    const exp = await handlers.exportAsset!({ format: 'png', size: 1024 });
    expect(door.exportAsset).toHaveBeenCalledWith('png', 1024);
    expect(exp).toEqual({ saved: 'C:/Apps/MascotStudio/bip.png' });
  });
});
