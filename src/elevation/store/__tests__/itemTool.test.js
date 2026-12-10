import { expect, it } from 'vitest';
import elevationReducer, { createInitialElevationState, setItemTool, setTool } from '../elevationSlice.js';

it('arms a shape for placement and clears it when returning to Select (PL5.1)', () => {
  const armed = elevationReducer(createInitialElevationState(null), setItemTool({ shapeId: 's1' }));
  expect(armed).toMatchObject({ tool: 'item', itemShapeId: 's1' });
  expect(elevationReducer(armed, setTool('select')))
    .toMatchObject({ tool: 'select', itemShapeId: null });
});
