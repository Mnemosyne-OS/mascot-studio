// @vitest-environment node
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ENTRANCE_IDS, EXIT_IDS } from '@mascot-engine';
import { FUR_GESTURES } from './furGestures';
import { MotionGlyph, type MotionGlyphKind } from './MotionGlyph';

const draw = (kind: MotionGlyphKind, id: string): string => renderToStaticMarkup(<MotionGlyph kind={kind} id={id} />);

describe('the drawings of the Position palette', () => {
  it('draws every entrance and every exit of the engine, the 3D ones included', () => {
    expect(ENTRANCE_IDS).toEqual(expect.arrayContaining(['fromBack', 'spinIn']));
    expect(EXIT_IDS).toEqual(expect.arrayContaining(['toBack', 'spinOut']));
    for (const [kind, ids] of [
      ['entrance', ENTRANCE_IDS],
      ['exit', EXIT_IDS],
    ] as const) {
      // An id the glyphs do not know is drawn as the character standing still, like none
      const still = draw(kind, 'none');
      const moving = ids.filter((id) => id !== 'none');
      for (const id of moving) expect(draw(kind, id), `${kind} ${id}`).not.toBe(still);
      expect(new Set(moving.map((id) => draw(kind, id))).size, kind).toBe(moving.length);
    }
  });

  it('draws each gesture its own way, and none as the character standing still', () => {
    const still = draw('gesture', 'none');
    expect(draw('gesture', 'moonwalk')).toBe(still);
    for (const g of FUR_GESTURES) expect(draw('gesture', g), g).not.toBe(still);
    expect(new Set(FUR_GESTURES.map((g) => draw('gesture', g))).size).toBe(FUR_GESTURES.length);
  });
});
