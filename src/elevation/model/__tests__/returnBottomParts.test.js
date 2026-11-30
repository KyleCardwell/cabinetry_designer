import { describe, expect, it } from 'vitest';
import { run } from '../../../test/builders.js';
import { bottomPartSections } from '../bottoms.js';
import { CABINET_TYPE_IDS } from '../constants.js';

const depths = { back: 2, boxFront: 14, faceFront: 14.875 };

describe('parts below a run in return sections', () => {
  it.each([
    ['cover', 14],
    ['flush', 14.875],
    ['visible', 14],
  ])('places a Euro %s light rail as an L at the specified front (RS2)', (doors, front) => {
    const upper = run({
      cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, depth: 12,
      bottom: [{ id: 'rail', kind: 'light_rail', height: 1.5, doors }],
    });
    const [piece] = bottomPartSections(upper, depths);
    expect(piece).toEqual({
      piece: 'light_rail', back: front - 3.25, front, z: 52.5, height: 1.5,
      outline: [
        [front - 0.75, 52.5, 0], [front, 52.5, 0], [front, 54, 0],
        [front - 3.25, 54, 0], [front - 3.25, 53.25, 0], [front - 0.75, 53.25, 0],
      ],
    });
    expect(piece.outline).toHaveLength(6);
  });

  it('starts a covered light trough four inches off the wall (RS2)', () => {
    const upper = run({
      cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, depth: 12,
      bottom: [{ id: 'trough', kind: 'light_trough', height: 3, doors: 'cover' }],
    });
    expect(bottomPartSections(upper, depths)).toEqual([
      { piece: 'light_trough', back: 6, front: 14, z: 51, height: 3 },
    ]);
  });

  it('keeps a flush light trough behind the face frame at the box front (RS2)', () => {
    const upper = run({
      cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, depth: 12, _frame: { drop: 1.5 },
      bottom: [{ id: 'trough', kind: 'light_trough', height: 3, doors: 'flush' }],
    });
    expect(bottomPartSections(upper, depths)).toEqual([
      { piece: 'light_trough', back: 6, front: 14, z: 51, height: 3, behind: true },
    ]);
  });

  it('extends the bottom cap to the face front below a covered rail (RS2)', () => {
    const upper = run({
      cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, depth: 12,
      bottom: [
        { id: 'rail', kind: 'light_rail', height: 1.5, doors: 'cover' },
        { id: 'cap', kind: 'bottom_cap', height: 0.75, doors: 'visible' },
      ],
    });
    expect(bottomPartSections(upper, depths)[1]).toEqual({
      piece: 'bottom_cap', back: 2, front: 14.875, z: 51.75, height: 0.75,
    });
  });

  it('omits corbels from the section (RS2)', () => {
    const upper = run({
      cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54, depth: 12,
      bottom: [{ id: 'corbels', kind: 'corbels', height: 6, doors: 'visible' }],
    });
    expect(bottomPartSections(upper, depths)).toEqual([]);
  });
});
