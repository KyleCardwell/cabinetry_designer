import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { loadSheetPages } from '../../elevation/store/sheetThunks.js';
import SheetPrintPanel from '../SheetPrintPanel.jsx';

vi.mock('../../elevation/store/sheetThunks.js', async (original) => ({
  ...await original(), loadSheetPages: vi.fn(),
}));

it('renders loaded saved pages and the changed page count (SL6.3)', async () => {
  loadSheetPages.mockReturnValue(async () => ({
    ok: true, saved: true, notes: [],
    view: {
      pages: [
        { page: 1, rooms: [{ id: 'kitchen', name: 'Kitchen' }], changed: true, sent: true, empty: false },
        { page: 2, rooms: [], changed: false, sent: true, empty: true },
        { page: 3, rooms: [{ id: 'bath', name: 'Bath' }], changed: true, sent: false, empty: false },
      ],
      newRooms: [{ id: 'pantry', name: 'Pantry' }], changedPages: [1, 3],
    },
  }));
  const store = configureStore({ reducer: (state = {}) => state });
  const pages = await store.dispatch(loadSheetPages({ estProjectId: 42, phaseId: 'phase-1' }));
  const markup = renderToStaticMarkup(<Provider store={store}>
    <SheetPrintPanel phase={{ phase_id: 'phase-1', rooms: [] }} estProjectId={42} pages={pages}
      loading={false} busy={false} edit={false} onBusyChange={vi.fn()} onReload={vi.fn()} />
  </Provider>);
  expect(markup).toContain('Page 1');
  expect(markup).toContain('Kitchen');
  expect(markup).toContain('Page 2');
  expect(markup).toContain('Empty');
  expect(markup).toContain('Page 3');
  expect(markup).toContain('Bath');
  expect(markup).toContain('Not sent yet');
  expect(markup).toContain('Changed pages (2)');
  expect(markup).toContain('Not on a page yet: Pantry');
  expect(markup).toContain('Repack (renumber every page)');
  expect(markup).toContain('Print draft');
  // Page checkboxes only appear once Picked pages is chosen.
  expect(markup).not.toContain('aria-label="Pick page ');
});

it('offers sheet issuing to editors of active phases (SL6.4)', () => {
  const store = configureStore({ reducer: (state = { auth: { userName: 'Kyle Cardwell' } }) => state });
  const pages = { ok: true, saved: false, notes: [], view: { pages: [], newRooms: [], changedPages: [] } };
  for (const [edit, archived_at, visible] of [[true, null, true], [false, null, false], [true, '2026-12-03', false]]) {
    const markup = renderToStaticMarkup(<Provider store={store}>
      <SheetPrintPanel phase={{ phase_id: 'phase-1', rooms: [], archived_at }} estProjectId={42} pages={pages}
        loading={false} busy={false} edit={edit} onBusyChange={vi.fn()} onReload={vi.fn()} onIssued={vi.fn()} />
    </Provider>);
    expect(markup.includes('Issue sheets…')).toBe(visible);
  }
});

it('requires Repack when saved pages use a different paper size (SL7.3)', () => {
  const store = configureStore({ reducer: (state = {}) => state });
  const pages = { ok: true, saved: true, paperSize: 'letter', savedPaperSize: 'archD', notes: [],
    view: { pages: [], newRooms: [], changedPages: [] } };
  const markup = renderToStaticMarkup(<Provider store={store}>
    <SheetPrintPanel phase={{ phase_id: 'phase', rooms: [] }} estProjectId={42} pages={pages}
      loading={false} busy={false} edit={false} onBusyChange={vi.fn()} onReload={vi.fn()} />
  </Provider>);
  expect(markup).toContain('aria-label="Paper"');
  expect(markup).toContain('<option value="letter" selected="">Letter (8.5 × 11)</option>');
  expect(markup).toContain('Saved pages are Arch D (24 × 36); printing on Letter (8.5 × 11) repacks every page.');
  const radios = markup.match(/<input type="radio"[^>]*>/g);
  expect(radios).toHaveLength(4);
  for (const radio of radios) {
    if (radio.includes('value="repack"')) {
      expect(radio).toContain('checked=""');
      expect(radio).not.toContain('disabled=""');
    } else {
      expect(radio).toContain('disabled=""');
      expect(radio).not.toContain('checked=""');
    }
  }
});
