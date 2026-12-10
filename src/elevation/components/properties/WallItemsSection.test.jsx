import { expect, it } from 'vitest';
import { room, wall } from '../../../test/builders.js';
import { starterFixtureShapes } from '../../model/fixtureShapes.js';
import { wallSideView } from '../../model/wallSides.js';
import elevationReducer, { addWallItem, createInitialElevationState } from '../../store/elevationSlice.js';
import WallItemsSection from './WallItemsSection.jsx';

const nodes = (tree) => Array.isArray(tree) ? tree.flatMap(nodes)
  : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];

it('adds a centred floor toilet on the shown face and requires a live fixture shape (PL5)', () => {
  const shapes = starterFixtureShapes();
  const toilet = shapes.find(({ name }) => name === 'Toilet');
  let state = createInitialElevationState({
    settings: { shapes: shapes.map((shape) => shape.id === toilet.id ? { ...shape, name: 'tOiLeT' } : shape) },
    rooms: [room({ walls: [wall({ x2: 120 })] })],
    activeRoomId: 'room-1', activeWallId: 'wall-1',
  });
  const button = (side = 'front', settings = state.settings) => nodes(WallItemsSection({
    room: state.rooms[0], wall: wallSideView(state.rooms[0].walls[0], side), settings,
    onAdd: (item) => { state = elevationReducer(state, addWallItem({ wallId: 'wall-1', item })); },
  })).find(({ type, props }) => type === 'button' && props.children === 'Add toilet');

  for (const side of ['front', 'back']) {
    expect(button(side).props.disabled).toBe(false);
    button(side).props.onClick();
    expect(state.rooms[0].walls[0].items.at(-1)).toEqual({
      id: expect.any(String), shapeId: toilet.id, from: 'left', x: 60, z: 0, gap: 1,
      ...(side === 'back' ? { wallSide: 'back' } : {}),
    });
  }
  expect(new Set(state.rooms[0].walls[0].items.map(({ id }) => id)).size).toBe(2);
  const fallback = shapes.find(({ id }) => id !== toilet.id);
  button('front', { shapes: [fallback, { ...toilet, archived: true }] }).props.onClick();
  expect(state.rooms[0].walls[0].items.at(-1).shapeId).toBe(fallback.id);

  for (const unavailable of [[], [{ ...toilet, archived: true }], [{ ...toilet, kind: 'leg' }]]) {
    const disabled = button('front', { shapes: unavailable });
    expect(disabled.props.disabled).toBe(true);
    expect(disabled.props.title).toBe('Add a Plumbing fixture shape first (Shapes → Add starter fixtures).');
    disabled.props.onClick();
    expect(state.rooms[0].walls[0].items).toHaveLength(3);
  }
});
