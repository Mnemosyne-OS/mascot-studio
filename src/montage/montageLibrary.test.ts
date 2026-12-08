import { describe, expect, it } from 'vitest';
import type { ScenarioTimeline } from '@mascot-engine';
import { makeVoiceSignature, textOfSignature } from '../voiceCache';
import { removeMontage, scenarioOf, seedLibrary, voiceTextsOf, withCurrentScenario, type MontageLibrary } from './montageLibrary';

const clip = (id: string, caption: string) => ({ id, start: 0, duration: 2, mascot: 'bip', caption });
const preset = (id: string, captions: string[]): ScenarioTimeline => ({
  version: 2,
  id,
  title: `Title ${id}`,
  loop: false,
  tracks: [{ id: 't1', name: 'V1', clips: captions.map((c, i) => clip(`c${i}`, c)) }],
} as unknown as ScenarioTimeline);
const PRESETS = [preset('a', ['Bonjour', 'Shared line']), preset('b', ['Salut', 'Shared line'])];

describe('the montage list', () => {
  it('offers each bundled scenario once, and a deleted one does not come back', () => {
    const lib = seedLibrary(null, null, PRESETS, 'New');
    expect(lib.items.map((m) => m.presetId)).toEqual(['a', 'b']);
    const { lib: after } = removeMontage(lib, 'preset:a', 'New', PRESETS);
    const again = seedLibrary(after, null, [...PRESETS, preset('c', ['Hola'])], 'New');
    expect(again.items.map((m) => m.presetId)).toEqual(['b', 'c']);
  });

  it('drops an untouched scenario the studio no longer ships, keeps an edited one', () => {
    const lib = seedLibrary(null, null, PRESETS, 'New');
    const edited = withCurrentScenario(lib, { ...scenarioOf(lib.items[0], PRESETS), title: 'Mine' });
    const onlyB = [PRESETS[1]!];
    expect(seedLibrary(lib, null, onlyB, 'New').items.map((m) => m.id)).toEqual(['preset:b']);
    const kept = seedLibrary(edited, null, onlyB, 'New');
    expect(kept.items.map((m) => m.id)).toEqual(['preset:a', 'preset:b']);
    expect(scenarioOf(kept.items[0], onlyB).title).toBe('Mine');
  });

  it('brings in the montage of the one-montage era as the entry of its bundled scenario', () => {
    const edited = { ...scenarioOf({ id: 'x', presetId: 'b', updatedAt: 0 }, PRESETS), title: 'Mine' };
    const lib = seedLibrary(null, edited, PRESETS, 'New');
    expect(lib.items).toHaveLength(2);
    expect(lib.currentId).toBe('preset:b');
    expect(scenarioOf(lib.items[1], PRESETS).title).toBe('Mine');
  });

  it('keeps an edit in the current montage only', () => {
    const lib = seedLibrary(null, null, PRESETS, 'New');
    const next = withCurrentScenario(lib, { ...scenarioOf(lib.items[0], PRESETS), title: 'Edited' });
    expect(scenarioOf(next.items[0], PRESETS).title).toBe('Edited');
    expect(next.items[1]!.scenario).toBeUndefined();
  });

  it('frees only the lines no other montage speaks, and passes the current one on', () => {
    const lib: MontageLibrary = seedLibrary(null, null, PRESETS, 'New');
    const r = removeMontage(lib, 'preset:a', 'New', PRESETS);
    expect([...r.orphanTexts]).toEqual(['Bonjour']);
    expect(r.wasCurrent).toBe(true);
    expect(r.lib.currentId).toBe('preset:b');
  });

  it('leaves an empty, silent montage when the last one goes', () => {
    const lib = seedLibrary(null, null, [PRESETS[0]!], 'New');
    const r = removeMontage(lib, 'preset:a', 'New', PRESETS);
    expect(r.lib.items).toHaveLength(1);
    expect(scenarioOf(r.lib.items[0], PRESETS).title).toBe('New');
    expect(voiceTextsOf(scenarioOf(r.lib.items[0], PRESETS)).size).toBe(0);
    expect([...r.orphanTexts].sort()).toEqual(['Bonjour', 'Shared line']);
  });

  it('names a cached voice by the same text the montage holds, whatever the voice', () => {
    const sig = makeVoiceSignature({ caption: ' **Shared**  line ', engine: 'piper', voice: 'fr_FR-siwis-medium', speed: 1.2 });
    expect(textOfSignature(sig)).toBe('Shared line');
    expect(voiceTextsOf(preset('z', ['**Shared** line'])).has(textOfSignature(sig))).toBe(true);
  });
});
