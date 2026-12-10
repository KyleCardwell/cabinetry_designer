import { configureStore } from '@reduxjs/toolkit';
import { renderToStaticMarkup } from 'react-dom/server';
import { Provider } from 'react-redux';
import { expect, it } from 'vitest';
import { line, room, wall } from '../../../test/builders.js';
import { starterFixtureShapes } from '../../model/fixtureShapes.js';
import elevationReducer, { createInitialElevationState, setSelection } from '../../store/elevationSlice.js';
import PropertiesPanel from '../PropertiesPanel.jsx';

it('renders the selected item fields and uses Item for a missing shape header (PL5.1)', () => {
  const shapes = starterFixtureShapes();
  const shapeId = shapes.find(({ name }) => name === 'Toilet').id;
  for (const missing of [false, true]) {
    const store = configureStore({
      reducer: { elevation: elevationReducer },
      preloadedState: { elevation: createInitialElevationState({
        settings: { shapes: missing ? [] : shapes },
        view: 'elevation', activeRoomId: 'room-1', activeWallId: 'wall-1',
        rooms: [room({ walls: [wall({
          lines: [line('layout-line', 60)],
          items: [{ id: 'toilet', shapeId, from: 'left', x: 62, z: 0, gap: 1,
            attach: { lineId: 'layout-line', at: 'center', offset: 2 } }],
        })] })],
      }) },
    });
    store.dispatch(setSelection({ itemId: 'toilet' }));
    const html = renderToStaticMarkup(<Provider store={store}><PropertiesPanel /></Provider>);
    const header = html.match(/<header[\s\S]*?<\/header>/)[0];
    expect(header).toContain(`<span>${missing ? 'Item' : 'Toilet'}</span>`);
    for (const label of ['Shape', 'Face', 'Layout line', 'Offset', 'Measure from', 'Centerline', 'Height from', 'Height', 'Gap from wall']) {
      expect(html).toContain(`aria-label="Wall item toilet ${label}"`);
    }
    expect(html).toContain('aria-label="Delete wall item toilet"');
    expect(html).toContain('Delete</button>');
    if (missing) expect(html).toContain('A wall item&#x27;s shape is missing from the library.');
  }
});
