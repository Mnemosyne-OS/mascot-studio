// @vitest-environment node
import { describe, expect, it } from 'vitest';
import { ALL_MOODS, ALL_MOVES } from '../engines/moods';
import { exportFileName } from '../montage/deliver';
import { pickRecordMime } from '../montage/player';
import { builtinChubis } from './characters';
import {
  actorStateAt,
  draftFromLines,
  estimateDuration,
  GAP,
  LEAD_IN,
  montageDuration,
  normalizeMontage,
  parseScript,
  planLines,
  setVoicedDuration,
  subtitleAt,
  TAIL,
} from './montage';

const cast = builtinChubis().slice(0, 2); // Chubi, One

describe('reading a script', () => {
  it('reads speakers, moods and moves, and continues the last speaker', () => {
    const r = parseScript('Chubi (joie, saut): Salut !\n  et encore\nONE: Bonjour\nnobody: hé', cast, ALL_MOODS, ALL_MOVES);
    expect(r.lines).toEqual([
      { who: 'chubi', text: 'Salut !', mood: 'joie', move: 'saut' },
      { who: 'chubi', text: 'et encore' },
      { who: 'one', text: 'Bonjour' },
    ]);
    expect(r.unknown).toEqual(['nobody']);
  });

  it('ignores tags the engines do not know, and keeps a colon inside the text', () => {
    const r = parseScript('One (bizarre): Il est 10:30', cast, ALL_MOODS, ALL_MOVES);
    expect(r.lines).toEqual([{ who: 'one', text: 'Il est 10:30' }]);
  });
});

describe('laying lines out in time', () => {
  it('starts after the entrance and leaves a gap between lines', () => {
    const lines = planLines([{ who: 'chubi', text: 'un deux trois' }, { who: 'one', text: 'quatre' }], []);
    expect(lines[0].start).toBe(LEAD_IN);
    expect(lines[1].start).toBeCloseTo(LEAD_IN + lines[0].dur + GAP, 5);
    expect(lines[0].dur).toBe(estimateDuration('un deux trois'));
  });

  it('keeps the id and the voiced length of an unchanged line', () => {
    const first = planLines([{ who: 'chubi', text: 'Salut' }, { who: 'one', text: 'Bonjour' }], []);
    const voiced = setVoicedDuration(first, first[0].id, 3.21);
    expect(voiced[0].dur).toBe(3.21);
    expect(voiced[1].start).toBeCloseTo(LEAD_IN + 3.21 + GAP, 5);
    // The person edits the second line only: the first keeps its voice
    const again = planLines([{ who: 'chubi', text: 'Salut' }, { who: 'one', text: 'Bonsoir' }], voiced);
    expect(again[0].id).toBe(first[0].id);
    expect(again[0].voicedDur).toBe(3.21);
    expect(again[1].id).not.toBe(first[1].id);
    expect(again[1].voicedDur).toBeUndefined();
  });

  it('lasts as long as the speech, or the imported video if longer', () => {
    const lines = planLines([{ who: 'chubi', text: 'Salut' }], []);
    const spoken = lines[0].start + lines[0].dur + TAIL;
    expect(montageDuration({ lines, video: null })).toBeCloseTo(spoken, 5);
    expect(montageDuration({ lines, video: { name: 'v.mp4', url: 'blob:x', duration: 30 } })).toBe(30);
    // A recorder-made WebM reads Infinity until probed: it must not make the montage endless
    expect(montageDuration({ lines, video: { name: 'v.webm', url: 'blob:x', duration: Infinity } })).toBeCloseTo(spoken, 5);
  });
});

describe('who does what at time t', () => {
  const lines = planLines(
    [
      { who: 'chubi', text: 'un deux', mood: 'rire' },
      { who: 'one', text: 'trois', mood: 'colere' },
    ],
    []
  );

  it('the speaker talks during its line and keeps its mood after it', () => {
    const during = actorStateAt(lines, 'chubi', lines[0].start + 0.1, 'joie');
    expect(during.speaking?.id).toBe(lines[0].id);
    expect(during.mood).toBe('rire');
    const later = actorStateAt(lines, 'chubi', lines[1].start + 0.1, 'joie');
    expect(later.speaking).toBeNull();
    expect(later.mood).toBe('rire');
    expect(later.current?.who).toBe('one');
    expect(actorStateAt(lines, 'one', 0, 'neutre').mood).toBe('neutre');
  });

  it('a subtitle is held through the gap, then gone', () => {
    expect(subtitleAt(lines, lines[0].start + lines[0].dur + GAP / 2)?.id).toBe(lines[0].id);
    expect(subtitleAt(lines, 0)).toBeNull();
  });
});

describe('a saved montage', () => {
  it('forgets the imported video’s address but keeps its name', () => {
    const m = normalizeMontage({ format: '4:5', cast: ['a', 'b', 'c', 'd'], video: { name: 'clip.mp4', url: 'blob:old', duration: 12 } });
    expect(m.format).toBe('4:5');
    expect(m.cast).toEqual(['a', 'b', 'c']);
    expect(m.video).toEqual({ name: 'clip.mp4', url: '', duration: 12 });
  });

  it('falls back on a bad format', () => {
    expect(normalizeMontage({ format: '2:1' }).format).toBe('9:16');
  });
});

describe('the base cut from stock lines', () => {
  it('says hello first, then reacts, then goodbye, with names the parser reads back', () => {
    const script = draftFromLines(cast);
    const lines = script.split('\n');
    expect(lines[0]).toMatch(/^Chubi \(joie\): /);
    expect(lines[lines.length - 1]).toBe('Chubi: Au revoir les amis !');
    expect(parseScript(script, cast, ALL_MOODS, ALL_MOVES).unknown).toEqual([]);
  });
});

describe('export', () => {
  it('records MP4 when the window can, else WebM, else nothing', () => {
    expect(pickRecordMime((m) => m.startsWith('video/mp4'))).toMatch(/^video\/mp4/);
    expect(pickRecordMime((m) => m.startsWith('video/webm'))).toMatch(/^video\/webm/);
    expect(pickRecordMime(() => false)).toBeNull();
  });

  it('names the file after the title, with the right extension', () => {
    const at = new Date('2026-12-07T18:30:00Z');
    expect(exportFileName('Chubi à la plage !', 'video/mp4;codecs=avc1', at)).toBe('chubi-a-la-plage-202612071830.mp4');
    expect(exportFileName('', 'video/webm', at)).toBe('montage-202612071830.webm');
  });
});
