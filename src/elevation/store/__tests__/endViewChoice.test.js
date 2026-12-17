import { describe, expect, it } from 'vitest';
import elevationReducer, { setEndView } from '../elevationSlice.js';
import { run, stateWithRun } from './helpers/sliceFixtures.js';

describe('stored end view choices (EV2)', () => {
  it('stores on and off, removes the field on auto, and ignores unknown ends or choices', () => {
    const state = stateWithRun(run({ id: 'run-1' }));
    const roomId = state.rooms[0].id;
    const apply = (current, payload) => elevationReducer(current, setEndView({ roomId, ...payload }));
    let next = apply(state, { key: 'run:run-1:left', choice: 'on' });
    next = apply(next, { key: 'wall:wall-1:end', choice: 'off' });
    expect(next.rooms[0].endViews).toEqual({ 'run:run-1:left': 'on', 'wall:wall-1:end': 'off' });
    next = apply(next, { key: 'run:gone:left', choice: 'on' });
    next = apply(next, { key: 'run:run-1:right', choice: 'maybe' });
    expect(Object.keys(next.rooms[0].endViews)).toHaveLength(2);
    next = apply(next, { key: 'run:run-1:left', choice: 'auto' });
    next = apply(next, { key: 'wall:wall-1:end', choice: 'auto' });
    expect(next.rooms[0]).not.toHaveProperty('endViews');
  });
});
