import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import { SheetPalette } from './SheetPalette';
import { translate, type Key } from '../i18n/strings';
import { parseSheetName, sheetPropId, type Invoke, type SheetListing } from './sheetLibrary';
import { SheetStore } from './sheetStage';

const t = (key: Key, vars?: Record<string, string | number>) => translate('en', key, vars);
const WISP = 'critters-wisp_128x104_96f_9x11_30fps_danger.png';

function listing(): SheetListing {
  const meta = parseSheetName(WISP)!;
  return {
    root: '/home/alex/Mnemosyne Apps',
    sources: [
      { name: 'Pixel FX', sheets: [{ ...meta, id: sheetPropId('Pixel FX', WISP), source: 'Pixel FX', path: `/x/${WISP}`, mtime: 1 }] },
      { name: 'Spark FX', sheets: [] },
    ],
  };
}

const store = () => new SheetStore((async () => new Promise(() => {})) as Invoke);

describe('SheetPalette', () => {
  it('shows one icon per sheet, named only in its tooltip, and puts the clicked one on the stage', () => {
    const onAdd = vi.fn();
    const onRefresh = vi.fn();
    render(
      <SheetPalette
        t={t}
        state={{ kind: 'ready', listing: listing() }}
        store={store()}
        version={0}
        selectedProp={null}
        onAdd={onAdd}
        onRefresh={onRefresh}
        onDragPayloadStart={() => {}}
      />
    );
    // Opening the palette reads the folders again
    expect(onRefresh).toHaveBeenCalledTimes(1);
    const tile = screen.getByRole('button', { name: 'critters wisp' });
    expect(tile.textContent).toBe('');
    expect(tile.getAttribute('title')).toBe('critters wisp');
    fireEvent.click(tile);
    expect(onAdd).toHaveBeenCalledWith(sheetPropId('Pixel FX', WISP));
    expect(screen.getByText(t('tl.sheets.empty', { app: 'Spark FX' }))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: t('tl.sheets.refresh') }));
    expect(onRefresh).toHaveBeenCalledTimes(2);
  });

  it('drags a sheet as a stage object', () => {
    const onDrag = vi.fn();
    render(
      <SheetPalette
        t={t}
        state={{ kind: 'ready', listing: listing() }}
        store={store()}
        version={0}
        selectedProp={null}
        onAdd={() => {}}
        onRefresh={() => {}}
        onDragPayloadStart={onDrag}
      />
    );
    const setData = vi.fn();
    fireEvent.dragStart(screen.getByRole('button', { name: 'critters wisp' }), { dataTransfer: { setData, effectAllowed: '' } });
    expect(onDrag).toHaveBeenCalledWith({ kind: 'stageProp', prop: sheetPropId('Pixel FX', WISP) });
  });

  it('says it is reading, and says why it could not', () => {
    const props = { t, store: store(), version: 0, selectedProp: null, onAdd: () => {}, onRefresh: () => {}, onDragPayloadStart: () => {} };
    const { rerender } = render(<SheetPalette {...props} state={{ kind: 'loading' }} />);
    expect(screen.getByText(t('tl.sheets.loading'))).toBeTruthy();
    rerender(<SheetPalette {...props} state={{ kind: 'error', code: 'PERMISSION_DENIED' }} />);
    expect(screen.getByText(t('tl.sheets.failed', { code: 'PERMISSION_DENIED' }))).toBeTruthy();
  });
});
