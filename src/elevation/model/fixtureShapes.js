import { v4 as uuid } from 'uuid';
import { fixtures } from './starterFixtures.json';

function fixture(name, box, views) {
  return { id: uuid(), name, version: 1, archived: false, kind: /faucet/i.test(name) ? 'faucet' : 'fixture', box, views, stretch: {} };
}

/** Editable team-library starters; y points back toward the wall in every view. */
export function starterFixtureShapes() {
  return structuredClone(fixtures).map(({ name, box, views }) => fixture(name, box, views));
}
