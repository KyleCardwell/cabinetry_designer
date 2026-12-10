import { expect, it } from 'vitest';
import { room, wall } from '../../../test/builders.js';
import { starterFixtureShapes } from '../../model/fixtureShapes.js';
import { wallSideView } from '../../model/wallSides.js';
import elevationReducer, { createInitialElevationState, setSelection } from '../../store/elevationSlice.js';
import WallItemsSection from './WallItemsSection.jsx';

const nodes = (tree) => Array.isArray(tree) ? tree.flatMap(nodes)
  : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];

it('lists both faces with front first and selects an item on its face (PL5.1)', () => {
  const shapes = starterFixtureShapes();
  const toilet = shapes.find(({ name }) => name === 'Toilet');
  let state = createInitialElevationState({
    settings: { shapes },
    rooms: [room({ walls: [wall({ x2: 120, items: [
      { id: 'back-item', shapeId: toilet.id, wallSide: 'back', from: 'right', x: 24, z: 0, gap: 1 },
      { id: 'front-item', shapeId: toilet.id, from: 'left', x: 37.5, z: 0, gap: 1 },
    ] })] })],
    activeRoomId: 'room-1', activeWallId: 'wall-1',
  });
  for (const shownSide of ['front', 'back']) {
    const tree = WallItemsSection({
      wall: wallSideView(state.rooms[0].walls[0], shownSide), settings: state.settings,
      onSelect: (itemId) => { state = elevationReducer(state, setSelection({ itemId })); },
    });
    expect(tree.props.title).toBe('Items on this wall');
    const rows = nodes(tree).filter(({ type }) => type === 'button');
    expect(rows.map(({ props }) => props.children)).toEqual([
      'Toilet · Front · 37 1/2" from left',
      'Toilet · Back · 24" from right',
    ]);
    for (const [index, side] of ['front', 'back'].entries()) {
      rows[index].props.onClick();
      expect(state.selection).toMatchObject({ wallId: 'wall-1', itemId: `${side}-item` });
      expect(state.activeWallSide).toBe(side);
    }
  }
  expect(WallItemsSection({ wall: wall(), settings: state.settings })).toBeNull();
});
