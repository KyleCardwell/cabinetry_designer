import { expect, it } from 'vitest';
import { starterFixtureShapes } from '../../model/fixtureShapes.js';
import { gridLeaves } from '../../model/grid.js';
import elevationReducer, { setCellSink } from '../../store/elevationSlice.js';
import { stateWithRun } from '../../store/__tests__/helpers/sliceFixtures.js';
import { auto, run } from '../../../test/builders.js';
import SinkFaucetFields from './SinkFaucetFields.jsx';

const nodes = (tree) => Array.isArray(tree) ? tree.flatMap(nodes)
  : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];

it('stores a wall faucet pick and removes the faucet for None (PL4)', () => {
  let state = stateWithRun(run({ items: [{ ...auto('C'), purpose: 'sink' }] }));
  state.settings.shapes = starterFixtureShapes();
  const shape = state.settings.shapes.find(({ name }) => name === 'Wall-mount bath faucet');
  const item = () => gridLeaves(state.rooms[0].walls[0].runs[0].grid)[0];
  const select = () => nodes(SinkFaucetFields({
    settings: state.settings,
    value: item().sink?.faucet,
    onChange: (faucet) => {
      state = elevationReducer(state, setCellSink({
        wallId: 'wall-1', runId: 'run-1', cellId: 'C', patch: { faucet },
      }));
    },
  })).find(({ props }) => props['aria-label'] === 'Faucet');

  select().props.onChange({ target: { value: shape.id } });
  expect(item().sink.faucet).toEqual({ shapeId: shape.id, mount: 'wall' });
  select().props.onChange({ target: { value: '' } });
  expect(item().sink?.faucet).toBeUndefined();
});
