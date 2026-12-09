import { expect, it, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { configureStore } from '@reduxjs/toolkit';
import { DEFAULT_SETTINGS, runScene } from '../../model/index.js';
import { gridLeaves } from '../../model/grid.js';
import { resolveWall, syncRoom } from '../../model/room.js';
import { setCellSink } from '../../store/elevationSlice.js';
import { auto, room, run, wall } from '../../../test/builders.js';
import CellSinkSection from './CellSinkSection.jsx';

const fields = vi.hoisted(() => new Map());
vi.mock('../InchInput.jsx', async (original) => {
  const { default: InchInput } = await original();
  return { default: (props) => {
    fields.set(props['aria-label'], props);
    return <InchInput {...props} />;
  } };
});

it('identifies the covering sink and clears the width override (PL2.1)', () => {
  const settings = { ...DEFAULT_SETTINGS };
  const design = syncRoom(room({ name: 'Kitchen', walls: [wall({ runs: [run({
    width: 60, autoCount: false, top: 'wood',
    items: [
      { ...auto('A'), purpose: 'sink', sink: { spanTo: 'B', width: 28 } },
      { ...auto('B'), purpose: 'sink' },
    ],
  })] })] }), settings);
  const view = resolveWall(design, design.walls[0]);
  const support = view.runs[0];
  const pieces = runScene(design, view, support, settings).cells.pieces;
  const store = configureStore({ reducer: (state = {}) => state });
  const dispatch = vi.spyOn(store, 'dispatch');
  const render = (id) => renderToStaticMarkup(
    <Provider store={store}>
      <CellSinkSection room={design} wall={view} run={support} settings={settings}
        item={gridLeaves(support.grid).find((cell) => cell.id === id)}
        piece={pieces.find((cell) => cell.id === id)} />
    </Provider>,
  );

  expect(render('B')).toContain('Part of the sink on Cabinet 28 1/2');
  expect(fields.size).toBe(0);
  render('A');
  expect(fields.get('Sink width').value).toBe(28);
  fields.get('Sink width').onCommit(null);
  expect(dispatch).toHaveBeenLastCalledWith(setCellSink({
    wallId: view.id, runId: support.id, cellId: 'A', patch: { width: undefined },
  }));
});
