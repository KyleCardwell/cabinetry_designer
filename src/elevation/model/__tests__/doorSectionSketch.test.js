import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { doorSectionSketch } from '../doorSectionSketch.js';
import { DEFAULT_DOOR_STYLE, findDoorDesign } from '../doorStyles.js';

const { profiles } = JSON.parse(readFileSync(new URL('./fixtures/sectionProfiles.json', import.meta.url), 'utf8'));
const molding = profiles.find(({ id }) => id === 'am1');
const outside = profiles.find(({ id }) => id === 'out38');
// Extend out38 past the core edge to exercise the outward molding span.
const reachingOutside = { ...outside, geometry: { ...outside.geometry,
  points: { ...outside.geometry.points, e: [-0.5, 0] },
  loops: outside.geometry.loops.map((loop) => ({ ...loop,
    segs: [{ type: 'line', from: 'e', to: 'a' }, ...loop.segs],
  })),
} };
const namedDesign = { ...findDoorDesign(DEFAULT_DOOR_STYLE.designId),
  profileNames: { outside: 'Square - E1', inside: 'Square', flatPanel: 'Flat - P2' },
};

it.each([
  {
    behaviour: 'sketches each five-piece size once with default profile names',
    style: DEFAULT_DOOR_STYLE, design: namedDesign, bodyCount: 2,
    expected: { cuts: [], applied: [], openX: 6, dims: [
      { side: 'left', start: -0.8125, end: 0, text: '13/16"' },
      { side: 'right', start: -0.8125, end: -0.3125, text: '1/2"' },
      { side: 'bottom', start: 0, end: 3, text: '3"' },
    ], labels: [
      { text: 'SQUARE - E1', x0: 0, x1: 0, top: 0 },
      { text: 'SQUARE', x0: 3, x1: 3, top: 0 },
      { text: 'FLAT - P2', x0: 3, x1: 6, top: -0.3125 },
    ] },
  },
  {
    behaviour: 'sketches the slab thickness and labels its outside profile width and face',
    slabNames: [
      [{ outside: 'Square', slab: 'Slab' }, 'SLAB'],
      [{ outside: 'Square', slab: 'S1' }, 'S1'],
      [{ outside: 'Square' }, 'SLAB'],
    ],
    style: { ...DEFAULT_DOOR_STYLE, designId: 'slab', thickness: 0.75,
      profiles: { outside: 'out38', inside: null, panel: null },
    }, sectionProfiles: [reachingOutside], bodyCount: 1, hasCuts: true,
    expected: {
      body: [{ closed: true, points: [[0, 0, 0], [6, 0, 0], [6, -0.75, 0], [0, -0.75, 0]] }],
      applied: [], openX: 6,
      dims: [{ side: 'left', start: -0.75, end: 0, text: '3/4"' }],
      labels: [
        { text: '7/8" ROUND 3/8', x0: -0.5, x1: 0.375, top: 0 },
        { text: 'SLAB', x0: 0, x1: 6, top: 0 },
      ],
    },
  },
  {
    behaviour: 'omits the outward molding dimension and labels the outside profile width',
    style: { ...DEFAULT_DOOR_STYLE, profiles: { outside: 'out38', inside: null, panel: null } },
    design: namedDesign, sectionProfiles: [reachingOutside], bodyCount: 2, hasCuts: true,
    expected: { dims: [
      { side: 'left', start: -0.8125, end: 0, text: '13/16"' },
      { side: 'right', start: -0.8125, end: -0.3125, text: '1/2"' },
      { side: 'bottom', start: 0, end: 3, text: '3"' },
    ], labels: [
      { text: '7/8" ROUND 3/8', x0: -0.5, x1: 0.375, top: 0 },
      { text: 'SQUARE', x0: 3, x1: 3, top: 0 },
      { text: 'FLAT - P2', x0: 3, x1: 6, top: -0.3125 },
    ] },
  },
  {
    behaviour: 'dimensions only flats above an applied molding and labels its width',
    style: { ...DEFAULT_DOOR_STYLE, appliedMoldings: [{ profileId: 'am1', offset: -1 }] },
    design: namedDesign, sectionProfiles: [molding], bodyCount: 2,
    expected: { applied: [{ closed: true, points: expect.any(Array) }], dims: [
      { side: 'left', start: -0.8125, end: 0, text: '13/16"' },
      { side: 'right', start: -0.8125, end: -0.3125, text: '1/2"' },
      { side: 'bottom', start: 0, end: 3, text: '3"' },
      { side: 'top', start: 0, end: 1.75, text: '1 3/4"' },
      { side: 'top', start: 2.75, end: 3, text: '1/4"' },
    ], labels: [
      { text: 'SQUARE - E1', x0: 0, x1: 0, top: 0 },
      { text: 'SQUARE', x0: 3, x1: 3, top: 0 },
      { text: 'FLAT - P2', x0: 3, x1: 6, top: -0.3125 },
      { text: '1" APPLIED 1', x0: 1.75, x1: 2.75, top: 0.375 },
    ] },
  },
])('$behaviour (DT8.2)', ({ style, design = findDoorDesign(style.designId), sectionProfiles = [], bodyCount, hasCuts, expected, slabNames = [] }) => {
  const sketch = doorSectionSketch(style, design, sectionProfiles);
  expect(sketch.body).toHaveLength(bodyCount);
  expect(sketch).toMatchObject(expected);
  expect(sketch.dims).toEqual(expected.dims);
  expect(sketch.labels).toEqual(expected.labels);
  for (const [profileNames, text] of slabNames) {
    const named = doorSectionSketch(style, { ...design, profileNames }, sectionProfiles);
    expect(named.labels).toEqual([
      ...expected.labels.slice(0, -1), { text, x0: 0, x1: 6, top: 0 },
    ]);
  }
  if (hasCuts) expect(sketch.cuts.length).toBeGreaterThanOrEqual(1);
  for (const loop of [...sketch.body, ...sketch.cuts, ...sketch.applied]) {
    expect(loop.closed).toBe(true);
  }
});

it('labels outside and applied profile widths before the slab face (DT8.2)', () => {
  const style = { ...DEFAULT_DOOR_STYLE, designId: 'slab', thickness: 0.75,
    profiles: { outside: 'out38', inside: null, panel: null },
    appliedMoldings: [{ profileId: 'am1', offset: 3 }],
  };
  const sketch = doorSectionSketch(style, findDoorDesign(style.designId), [outside, molding]);
  expect(sketch.openX).toBe(6);
  expect(sketch.cuts).toHaveLength(1);
  expect(sketch.cuts[0].closed).toBe(true);
  expect(sketch.applied).toEqual([{ closed: true, points: expect.any(Array) }]);
  expect(sketch.labels).toEqual([
    { text: '3/8" ROUND 3/8', x0: 0, x1: 0.375, top: 0 },
    { text: '1" APPLIED 1', x0: 3, x1: 4, top: 0.375 },
    { text: 'SLAB', x0: 0, x1: 6, top: 0 },
  ]);
  expect(sketch.dims).toEqual([
    { side: 'left', start: -0.75, end: 0, text: '3/4"' },
    { side: 'bottom', start: 0, end: 3, text: '3"' },
    { side: 'top', start: 0.375, end: 3, text: '2 5/8"' },
  ]);
});
