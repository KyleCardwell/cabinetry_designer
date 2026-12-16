import { expect, it } from 'vitest';
import { auto, fixed, room, run, wall } from '../../../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../constants.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../../doorStyles.js';
import { newFinishGroup } from '../../finishGroups.js';
import { roomParts } from '../../parts.js';
import { syncRoom } from '../../room.js';
import { E, fourEndLegs, legShape } from '../../__tests__/fixtures/legs.js';
import { moldingRips } from '../bandItems.js';
import { endPieceSize } from '../endPieceItems.js';
import { itemFacts } from '../itemFacts.js';
import { bandingName, bandingText, isSheetPart, partBlank } from '../partBlanks.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0, layerFinishGroups: [{ level: 'project', node: {
  finishGroups: [{ ...newFinishGroup([], null, 'walnut'), materialId: 'mat-walnut', grain: 'vertical' }],
} }] };
const styles = DOOR_DESIGNS.map((design) => ({ ...DEFAULT_DOOR_STYLE, id: design.id,
  designId: design.id, thickness: design.defaults.thickness }));
const ends = { left: { type: 'none' }, right: { type: 'none' } };
const fillerBand = { w: 2, h: 1, side: null };

it.each([
  { behavior: 'unfolds a three-inch end filler', key: 'run-1:left',
    input: run({ autoCount: false, items: [auto('cab')],
      ends: { ...ends, left: { type: 'filler', width: 3 } } }),
    finished: [3, 30.5, 3.125], blank: [7, 30.5, 0.75], banding: fillerBand, folded: true },
  { behavior: 'unfolds both returns of an interior filler', key: 'fill',
    input: run({ autoCount: false, ends, items: [auto('a'), { id: 'fill', kind: 'filler', width: 3 }, auto('b')] }),
    finished: [3, 30.5, 3.125], blank: [9, 30.5, 0.75], banding: fillerBand, folded: true },
  { behavior: 'unfolds a five-inch end filler', key: 'run-1:left',
    input: run({ autoCount: false, items: [auto('cab')],
      ends: { ...ends, left: { type: 'filler', width: 5 } } }),
    finished: [5, 30.5, 3.125], blank: [8, 30.5, 0.75], banding: fillerBand, folded: true },
  { behavior: 'orders a flat filler with a zero return pick', key: 'run-1:left',
    input: run({ autoCount: false, items: [auto('cab')], endFiller: { left: { returnDepth: 0 } },
      ends: { ...ends, left: { type: 'filler', width: 3 } } }),
    finished: [3, 30.5, 0.75], blank: [3, 30.5, 0.75], banding: fillerBand, folded: false },
  { behavior: 'unfolds a seam T filler', key: 'tee:a|b',
    input: run({ autoCount: false, tFiller: 'seams', ends, items: [auto('a'), auto('b')] }),
    finished: [1.5, 30.5, 3.1875], blank: [7, 30.5, 0.75], banding: fillerBand, folded: true },
  { behavior: 'orders a flat right end panel', key: 'run-1:right',
    input: run({ autoCount: false, items: [auto('cab')],
      ends: { ...ends, right: { type: 'end_panel' } } }),
    finished: [25.375, 30.5, 0.75], blank: [25.375, 30.5, 0.75], banding: fillerBand, folded: false },
  { behavior: 'unfolds the T lip of a sheet end panel', key: 'run-1:right',
    input: run({ autoCount: false, tFiller: 'seams', items: [auto('cab')],
      ends: { ...ends, right: { type: 'end_panel', styleId: 'sheet' } } }),
    finished: [25.3125, 30.5, 0.75], blank: [28, 30.5, 0.75], banding: fillerBand, folded: true },
  ...['wrapped', 'l'].map((fold) => ({ behavior: `unfolds a ${fold} shelf with a free right end`, key: 's:shelf-1',
    input: run({ x: 12, width: 66, depth: 12, autoCount: false, ends,
      items: [fixed('cab', 30), { ...fixed('s', 36), kind: 'shelves', shelves: { count: 1 } }] }),
    fold, finished: [36, 12, 1.5], blank: [36, fold === 'l' ? 14 : 26, 0.75],
    banding: { w: 1, h: 1, side: 'right' }, folded: true })),
  ...['filler', 'panel', 'wall'].map((blocker) => ({ behavior: `omits shelf end banding against a ${blocker}`, key: 's:shelf-1',
    input: run({ x: 12, width: blocker === 'wall' ? 66 : 69, depth: 12, autoCount: false,
      ends: blocker === 'wall' ? ends : { ...ends, right: { type: blocker === 'panel' ? 'end_panel' : 'filler', width: 3 } },
      anchors: { left: false, right: false },
      items: [fixed('cab', 30), { ...fixed('s', 36), kind: 'shelves', shelves: { count: 1 } }] }),
    buildingWall: blocker === 'wall',
    finished: [36, 12, 1.5], blank: [36, 26, 0.75], banding: { w: 1, h: 0, side: null }, folded: true })),
])('$behavior (AO6)', ({ input, key, finished, blank, banding, folded, fold, buildingWall }) => {
  const document = room({ doorStyles: styles, doorStyleId: 'slab-mdf', finishGroupId: 'walnut',
    walls: [wall({ runs: [input] }), ...(buildingWall ? [wall({ id: 'return-wall',
      x1: 78, y1: 0, x2: 78, y2: 24, thickness: 4.5 })] : [])],
    reportParts: fold === 'l' ? { [key]: { shelfFold: 'l' } } : {} });
  const part = roomParts(document, settings).find((entry) => entry.key === key);
  expect(part).toBeDefined();
  const facts = itemFacts(document, settings)(part);
  const ctx = { room: document, settings };
  expect(endPieceSize(part, facts, ctx)).toEqual(finished);
  expect(partBlank(part, facts, ctx)).toEqual({ width: blank[0], height: blank[1], depth: blank[2], folded, banding });
});

it.each([
  [{ w: 2, h: 1, side: null }, 'band 2w, 1h', 'Band 2-Widths & 1-Height'],
  [{ w: 1, h: 1, side: 'right' }, 'band 1w, 1h (right)', 'Band 1-Width & 1-Height (Right Edge)'],
  [{ w: 1, h: 0, side: null }, 'band 1w', 'Band 1-Width'],
  [{ w: 2, h: 2, side: null }, 'band 2w, 2h', 'Band 2-Widths & 2-Heights'],
  [null, null, null],
])('formats %j banding for shipping and Alpha (AO6)', (banding, shipping, alpha) => {
  expect(bandingText(banding, 'shipping')).toBe(shipping);
  expect(bandingText(banding, 'alpha')).toBe(alpha);
});

it('resolves sheet stock, edgeband and numeric molding rips (AO6)', () => {
  expect(bandingName({ group: { edgeband: 'Walnut' }, sheetMaterial: { edgeband: 'Maple' } })).toBe('Walnut');
  expect(bandingName({ sheetMaterial: { edgeband: 'Maple' } })).toBe('Maple');
  expect(bandingName({})).toBe("Alpha's Choice");
  for (const kind of ['filler', 'end_panel', 'panel', 'shelf', 'wall_end_panel', 'leg_panel', 'leg_filler']) {
    expect(isSheetPart({ kind })).toBe(true);
  }
  for (const kind of ['cabinet', 'leg', 'frame', 'furniture_base', 'wood_top']) {
    expect(isSheetPart({ kind })).toBe(false);
    expect(partBlank({ kind }, {}, {})).toBeNull();
  }
  for (const molding of ['toeKick', 'topMold', 'crown']) {
    expect(isSheetPart({ kind: 'molding', molding })).toBe(molding !== 'crown');
    expect(partBlank({ kind: 'molding', molding }, {}, {})).toBeNull();
  }
  expect(moldingRips({ molding: 'topMold' }, { sizes: [
    { height: 4, depth: 3, measured: 120 }, { height: 3, depth: 0.75, measured: 48 },
  ] }, settings)).toEqual([{ count: 3, width: 8, folded: true }, { count: 1, width: 3, folded: false }]);
  const document = room({ walls: [wall({ runs: [run({ autoCount: false, items: [auto('cab')] })] })],
    finishGroupId: 'walnut', doorStyles: styles, doorStyleId: 'slab-mdf' });
  const part = roomParts(document, settings).find(({ kind }) => kind === 'filler');
  for (const thickness of [0.625, null]) {
    const stock = { ...settings, sheetThickness: 0.5,
      materials: settings.materials.map((entry) => entry.id === 'mat-walnut' ? { ...entry, thickness } : entry) };
    expect(partBlank(part, itemFacts(document, stock)(part), { room: document, settings: stock }).depth)
      .toBe(thickness ?? 0.5);
  }
  // Both panel return producers use the picked return depth and include both returns in a C.
  const legSettings = { ...settings, shapes: [legShape()] };
  for (const kind of ['leg_panel', 'wall_end_panel']) {
    for (const returns of ['front', 'both']) {
      const panel = { returns, returnDepth: 4.5 };
      const input = room({ doorStyles: styles, doorStyleId: 'slab-mdf', finishGroupId: 'walnut',
        walls: [wall({ runs: [run({ x: 10, width: 36, ends,
          ...(kind === 'leg_panel' ? { endLegs: { ...fourEndLegs, left: { ...E, fit: 'between', panel } } }
            : { anchors: { left: true, right: false } }),
        })], ...(kind === 'wall_end_panel' ? { endPanels: { start: { width: null }, end: null },
          endLegs: { start: { faces: { front: E }, fit: 'between', panel } } } : {}) })],
      });
      const resolved = syncRoom(input, legSettings);
      const part = roomParts(resolved, legSettings).find((entry) => entry.kind === kind);
      const blank = partBlank(part, itemFacts(resolved, legSettings)(part), { room: resolved, settings: legSettings });
      expect(blank).toMatchObject({ width: returns === 'both' ? 28 : 24, depth: 0.75, folded: true,
        banding: { w: 2, h: kind === 'wall_end_panel' ? 2 : 1, side: null } });
    }
  }
});
