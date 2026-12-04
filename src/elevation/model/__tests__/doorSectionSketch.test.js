import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { doorSectionSketch } from '../doorSectionSketch.js';
import { doorSectionDimensions } from '../doorSection.js';
import { doorProfileOffsets } from '../doorProfileLines.js';
import { DEFAULT_DOOR_STYLE, findDoorDesign } from '../doorStyles.js';
import { formatInches, round6 } from '../units.js';

const { profiles } = JSON.parse(readFileSync(new URL('./fixtures/sectionProfiles.json', import.meta.url), 'utf8'));
const molding = profiles.find(({ id }) => id === 'am1');
const outside = profiles.find(({ id }) => id === 'out38');
const namedDesign = { ...findDoorDesign(DEFAULT_DOOR_STYLE.designId),
  profileNames: { outside: 'Square - E1', inside: 'Square', flatPanel: 'Flat - P2' },
};

it.each([
  {
    behaviour: 'sketches a five-piece section with thicknesses and both dimension chains',
    style: DEFAULT_DOOR_STYLE, design: namedDesign, bodyCount: 2,
    expected: { cuts: [], applied: [], openX: 6, dims: [
      { side: 'left', start: -0.8125, end: 0, text: '13/16"' },
      { side: 'right', start: -0.8125, end: -0.3125, text: '1/2"' },
      { side: 'bottom', start: 0, end: 3, text: '3"' },
      { side: 'top', start: 0, end: 3, text: '3"' },
    ], labels: [
      { text: 'SQUARE - E1', x0: 0, x1: 0, top: 0 },
      { text: 'SQUARE', x0: 3, x1: 3, top: 0 },
      { text: 'FLAT - P2', x0: 3, x1: 6, top: -0.3125 },
    ] },
  },
  {
    behaviour: 'sketches a 6" slab with its overall thickness (SL4.6)',
    style: { ...DEFAULT_DOOR_STYLE, designId: 'slab', thickness: 0.75 }, bodyCount: 1,
    expected: {
      body: [{ closed: true, points: [[0, 0, 0], [6, 0, 0], [6, -0.75, 0], [0, -0.75, 0]] }],
      cuts: [], applied: [], openX: 6,
      dims: [{ side: 'left', start: -0.75, end: 0, text: '3/4"' }],
      labels: [{ text: 'SQUARE', x0: 0, x1: 0, top: 0 }],
    },
  },
  {
    behaviour: 'sends the outside profile dimension chains with labels and closed cuts',
    style: { ...DEFAULT_DOOR_STYLE, profiles: { outside: 'out38', inside: null, panel: null } },
    design: namedDesign, sectionProfiles: [outside], bodyCount: 2, hasCuts: true,
    chainCounts: { bottom: 1, top: 2 },
    expected: { labels: [
      { text: outside.name.toUpperCase(), x0: 0, x1: 0.375, top: 0 },
      { text: 'SQUARE', x0: 3, x1: 3, top: 0 },
      { text: 'FLAT - P2', x0: 3, x1: 6, top: -0.3125 },
    ] },
  },
  {
    behaviour: 'omits a section when the door is too thin',
    style: { ...DEFAULT_DOOR_STYLE, thickness: 0.25 }, expected: null,
  },
])('$behaviour (SL4.5)', ({ style, design = findDoorDesign(style.designId), sectionProfiles = [], bodyCount, hasCuts, chainCounts, expected }) => {
  const sketch = doorSectionSketch(style, design, sectionProfiles);
  if (expected === null) {
    expect(sketch).toBeNull();
    return;
  }
  expect(sketch.body).toHaveLength(bodyCount);
  if (expected) expect(sketch).toMatchObject(expected);
  if (expected.dims) expect(sketch.dims).toEqual(expected.dims);
  if (chainCounts) {
    const { below, above } = doorSectionDimensions(style, design, sectionProfiles);
    const { reachOut } = doorProfileOffsets(style, design, sectionProfiles).slots.outside;
    for (const [side, chain] of [['bottom', below], ['top', above]]) {
      const dims = sketch.dims.filter((dim) => dim.side === side);
      expect(dims).toHaveLength(chainCounts[side]);
      expect(dims).toEqual(chain.map(({ from, to, value }) => ({
        side, start: round6(from), end: round6(to), text: formatInches(value),
      })));
      expect(dims[0].start).toBe(round6(-reachOut));
    }
  }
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
  expect(sketch.openX).toBe(6);
  expect(sketch.cuts).toHaveLength(1);
  expect(sketch.cuts[0].closed).toBe(true);
  expect(sketch.applied).toEqual([{ closed: true, points: expect.any(Array) }]);
  expect(sketch.labels).toEqual([
    { text: outside.name.toUpperCase(), x0: 0, x1: 0.375, top: 0 },
    { text: molding.name.toUpperCase(), x0: 3, x1: 4, top: 0.375 },
  ]);
});
