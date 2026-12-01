import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { doorSectionSketch } from '../doorSectionSketch.js';
import { DEFAULT_DOOR_STYLE, findDoorDesign } from '../doorStyles.js';

const { profiles } = JSON.parse(readFileSync(new URL('./fixtures/sectionProfiles.json', import.meta.url), 'utf8'));
const molding = profiles.find(({ id }) => id === 'am1');
const outside = profiles.find(({ id }) => id === 'out38');

it.each([
  {
    behaviour: 'sketches a full five-piece section with thicknesses and stile width',
    style: DEFAULT_DOOR_STYLE, bodyCount: 2,
    expected: { cuts: [], applied: [], openX: 6, dims: [
      { side: 'left', start: -0.8125, end: 0, text: '13/16"' },
      { side: 'right', start: -0.8125, end: -0.3125, text: '1/2"' },
      { side: 'bottom', start: 0, end: 3, text: '3"' },
    ], labels: [] },
  },
  {
    behaviour: 'sketches a slab with its overall thickness',
    style: { ...DEFAULT_DOOR_STYLE, designId: 'slab', thickness: 0.75 }, bodyCount: 1,
    expected: {
      body: [{ closed: true, points: [[0, 0, 0], [3, 0, 0], [3, -0.75, 0], [0, -0.75, 0]] }],
      cuts: [], applied: [], openX: 3,
      dims: [{ side: 'left', start: -0.75, end: 0, text: '3/4"' }], labels: [],
    },
  },
  {
    behaviour: 'labels the outside profile at its placed bounds and sends closed cuts',
    style: { ...DEFAULT_DOOR_STYLE, profiles: { outside: 'out38', inside: null, panel: null } },
    sectionProfiles: [outside], bodyCount: 2, hasCuts: true,
    expected: { labels: [{ text: outside.name.toUpperCase(), x0: 0, x1: 0.375, top: 0 }] },
  },
  {
    behaviour: 'omits a section when the door is too thin',
    style: { ...DEFAULT_DOOR_STYLE, thickness: 0.25 }, expected: null,
  },
])('$behaviour (SL4.3)', ({ style, sectionProfiles = [], bodyCount, hasCuts, expected }) => {
  const sketch = doorSectionSketch(style, findDoorDesign(style.designId), sectionProfiles);
  if (expected === null) {
    expect(sketch).toBeNull();
    return;
  }
  expect(sketch.body).toHaveLength(bodyCount);
  if (expected) expect(sketch).toMatchObject(expected);
  if (hasCuts) expect(sketch.cuts.length).toBeGreaterThanOrEqual(1);
  for (const loop of [...sketch.body, ...sketch.cuts, ...sketch.applied]) {
    expect(loop.closed).toBe(true);
  }
});

it('uses the widened slab body and labels outside and applied profiles in order (SL4.3)', () => {
  const style = { ...DEFAULT_DOOR_STYLE, designId: 'slab', thickness: 0.75,
    profiles: { outside: 'out38', inside: null, panel: null },
    appliedMoldings: [{ profileId: 'am1', offset: 3 }],
  };
  const sketch = doorSectionSketch(style, findDoorDesign(style.designId), [outside, molding]);
  expect(sketch.openX).toBe(5);
  expect(sketch.cuts).toHaveLength(1);
  expect(sketch.cuts[0].closed).toBe(true);
  expect(sketch.applied).toEqual([{ closed: true, points: expect.any(Array) }]);
  expect(sketch.labels).toEqual([
    { text: outside.name.toUpperCase(), x0: 0, x1: 0.375, top: 0 },
    { text: molding.name.toUpperCase(), x0: 3, x1: 4, top: 0.375 },
  ]);
});
