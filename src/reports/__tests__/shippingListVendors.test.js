import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../../elevation/model/doorStyles.js';
import { newFinishGroup } from '../../elevation/model/finishGroups.js';
import { roomParts } from '../../elevation/model/parts.js';
import { foldedWidth, ripCount, shippingMoldings } from '../../elevation/model/items/bandItems.js';
import { itemDescription, itemReport, itemReportContext } from '../../elevation/model/items/itemReport.js';
import { alphaOrder } from '../alphaOrder.js';
import { reportHeader } from '../header.js';
import { shippingList } from '../shippingList.js';

const styles = DOOR_DESIGNS.map((design) => ({ ...DEFAULT_DOOR_STYLE, id: design.id,
  designId: design.id, thickness: design.defaults.thickness }));
const settings = { ...DEFAULT_SETTINGS, runFlex: 0, layerFinishGroups: [{ level: 'project', node: {
  finishGroups: ['walnut', 'textured-melamine', 'paint-grade'].map((id) => ({
    ...newFinishGroup([], null, id), materialId: `mat-${id}`, grain: 'vertical',
  })),
} }] };

it.each([[4, 3, 8], [3, 3, 7], [3.5, 3, 7], [3.25, 3, 7]])(
  'folds %s-inch height and %s-inch depth into %s-inch rips (MT5)', (height, depth, expected) => {
    expect(foldedWidth(height, depth)).toBe(expected);
  });
it.each([[48, 1], [48.0625, 1], [49, 2], [96, 2], [96.0625, 2], [97, 3], [276, 4]])(
  'orders %s inches as %s rips with the appropriate spare (MT5)', (inches, expected) => {
    expect(ripCount(inches)).toBe(expected);
  });

it('describes vendor picks and material rules with vendor notes first and typed notes last (MT5)', () => {
  const document = room({ doorStyles: styles, doorStyleId: 'five-piece-square',
    walls: [wall({ runs: [run({ autoCount: false, items: [auto('cab')],
      ends: { left: { type: 'filler', width: 3 }, right: { type: 'end_panel', styleId: 'sheet' } },
    })] })] });
  const rows = shippingList(document, settings).rows;
  for (const [key, description] of [['run-1:left', 'Base Filler'], ['molding:toeKick', 'Toe Kick'],
    ['run-1:right', 'Shop-built Base End Panel']]) {
    expect(rows.find((row) => row.key === key).description).toBe(description);
    expect(rows.find((row) => row.key === key).notes.some((note) => note.startsWith('from '))).toBe(false);
  }
  const veneer = { ...document, doorStyleId: 'slab-mdf', finishGroupId: 'walnut' };
  const veneerRows = shippingList(veneer, settings).rows;
  expect(veneerRows.find(({ key }) => key === 'run-1:left').notes[0]).toBe('from Alpha');
  expect(veneerRows.find(({ key }) => key === 'run-1:right')).toMatchObject({
    description: 'Base End Panel', notes: ['from Alpha', 'band 2w, 1h'],
  });
  const panel = roomParts(veneer, settings).find(({ key }) => key === 'run-1:right');
  expect(itemDescription(veneer, settings, panel)).toBe('Base End Panel');
  expect(veneerRows.find(({ key }) => key === 'molding:toeKick').notes).toEqual(['3 7/8" tall']);

  const painted = { ...veneer, finishGroupId: 'paint-grade', walls: [wall({ runs: [run({
    autoCount: false, items: [{ id: 'side', kind: 'panel', width: 1.5625, styleId: 'slab-mdf' }, auto('cab')],
    ends: { left: { type: 'none' }, right: { type: 'end_panel', styleId: 'sheet' } },
  })] })] };
  const paintRows = shippingList(painted, settings).rows;
  expect(paintRows.find(({ key }) => key === 'run-1:right').notes).toEqual(['from Alpha', 'band 2w, 1h']);
  expect(paintRows.find(({ key }) => key === 'side')).toMatchObject({ description: 'Shop-built Base Side Panel',
    notes: ['add 13/16" square nosing, mitered (1 9/16" thick)'] });
  const picked = { ...document, reportParts: { 'run-1:left': { vendorId: 'alpha', note: 'check' },
    'run-1:right': { vendorId: 'shop' } } };
  const pickedNotes = shippingList(picked, settings).rows.find(({ key }) => key === 'run-1:left').notes;
  expect(pickedNotes[0]).toBe('from Alpha');
  expect(pickedNotes.at(-1)).toBe('check');
  const fivePiece = { ...document, reportParts: { 'run-1:right': { vendorId: 'alpha' } },
    walls: [wall({ runs: [run({ autoCount: false, items: [auto('cab')],
      ends: { left: { type: 'none' }, right: { type: 'end_panel', styleId: 'five-piece-square' } },
    })] })] };
  expect(shippingList(fivePiece, settings).rows.find(({ key }) => key === 'run-1:right').notes.slice(0, 2))
    .toEqual(['from Alpha', 'do not sand edges']);
  const shopFiller = { ...document, reportParts: { 'run-1:left': { vendorId: 'shop' } } };
  expect(shippingList(shopFiller, settings).rows.find(({ key }) => key === 'run-1:left').description)
    .toBe('Shop-built Base Filler');
  shopFiller.reportParts['run-1:left'].name = 'Custom filler';
  expect(itemDescription(shopFiller, settings, roomParts(shopFiller, settings).find(({ key }) => key === 'run-1:left')))
    .toBe('Custom filler');
});

it('puts cabinet and front picks first on shipping and leaves those notes out of cabinet order comments (MT5)', () => {
  for (const [frontVendorId, note] of [['alpha', 'doors from Alpha'], ['shop', 'doors shop-built']]) {
    const document = room({ walls: [wall({ runs: [run({ autoCount: false, items: [auto('cab')] })] })],
      reportParts: { cab: { vendorId: 'alpha', frontVendorId, note: 'check cabinet' } } });
    const notes = shippingList(document, settings).rows.find(({ key }) => key === 'cab').notes;
    expect(notes.slice(0, 2)).toEqual(['from Alpha', note]);
    expect(notes.at(-1)).toBe('check cabinet');
    const header = reportHeader({ project: {}, room: document, settings, revision: null });
    const comments = alphaOrder(document, settings, header).lines[0].comments;
    expect(comments.some((text) => /^(from |doors from |doors shop-built$)/.test(text))).toBe(false);
    expect(comments).toContain('check cabinet');
  }
});

it('prints room warnings for missing material rows, unassigned forms and removed picks (MT5)', () => {
  const document = room({ doorStyles: styles, doorStyleId: 'slab-mdf',
    walls: [wall({ runs: [run({ autoCount: false, overrides: { baseKind: 'none' }, items: [auto('cab')],
      ends: { left: { type: 'filler', width: 3 }, right: { type: 'none' } },
    })] })] });
  const warning = 'No vendor for parts 1; doors on 2. Pick a finish group whose material has a sheet kind.';
  const list = shippingList(document, settings);
  expect(list.wallNotes).toEqual([warning]);
  expect(list.warnings).toEqual([{ code: 'vendor-row-missing', message: warning }]);
  const onlyDoors = { ...document, reportParts: { 'run-1:left': { vendorId: 'shop' } } };
  expect(shippingList(onlyDoors, settings).wallNotes).toEqual([
    'No vendor for doors on 2. Pick a finish group whose material has a sheet kind.',
  ]);
  const onlyParts = { ...document, reportParts: { cab: { frontVendorId: 'shop' } } };
  expect(shippingList(onlyParts, settings).wallNotes).toEqual([
    'No vendor for parts 1. Pick a finish group whose material has a sheet kind.',
  ]);
  const removed = { ...document, doorStyleId: 'five-piece-square', reportParts: { cab: { frontVendorId: 'gone' } } };
  expect(shippingList(removed, settings).wallNotes).toEqual([
    "Part 2: its picked vendor was removed; using the shop's rules.",
  ]);
  const noDoorForm = { ...settings, vendors: settings.vendors.filter(({ id }) => id !== 'stillwater') };
  expect(shippingList({ ...removed, reportParts: {} }, noDoorForm).wallNotes).toEqual([
    'No vendor gets the Door order form (Shop settings, Vendors).',
  ]);
});

it('orders molding rips by each size and splits measured lengths including deep shelf mold (MT5)', () => {
  const document = room({ doorStyles: styles, doorStyleId: 'slab-mdf', finishGroupId: 'textured-melamine',
    walls: [wall({ runs: [run({ autoCount: false, items: [auto('cab')] })] })],
    reportParts: { 'molding:toeKick': { vendorId: 'alpha' }, 'molding:topMold': { vendorId: 'alpha' } } });
  const ctx = itemReportContext(document, settings, { doorItems: new Map() });
  const topDocument = { ...document, profile: { topMoldProfileId: 'test-top' }, walls: [wall({ runs: [run({
    top: 'topMold', autoCount: false, items: [auto('cab')],
  })] })] };
  const topSettings = { ...settings, sectionProfiles: [{ id: 'test-top', kind: 'top_mold', name: 'Top Mold', drawnPoints: { elevation: [], plan: [] },
    geometry: { points: { a: [0, 0], b: [3, 0], c: [3, 4], d: [0, 4] }, loops: [{ closed: true, segs: [
      { type: 'line', from: 'a', to: 'b' }, { type: 'line', from: 'b', to: 'c' },
      { type: 'line', from: 'c', to: 'd' }, { type: 'line', from: 'd', to: 'a' },
    ] }] } }] };
  const topCtx = itemReportContext(topDocument, topSettings, { doorItems: new Map() });
  for (const [kind, sizes, note, notes, size, context] of [
    ['toeKick', [{ height: 3.875, depth: null, measured: 276 }], '3 7/8" tall',
      ['from Alpha', '4 ea', '3 7/8" rips', '3 7/8" tall'], '23 feet\nsend 1 extra length', ctx],
    ['topMold', [{ height: 4, depth: 3, measured: 120 }], '4" tall x 3" deep',
      ['from Alpha', '3 ea', '8" wide rips for L-shape', 'band 1 long edge', '4" tall x 3" deep'],
      '10 feet\nsend 1 extra length', topCtx],
    ['toeKick', [{ height: 3.875, depth: null, measured: 100 }, { height: 3.375, depth: null, measured: 50 }],
      '3 7/8" & 3 3/8" tall', ['from Alpha', '3 ea', '3 7/8" rips', '2 ea', '3 3/8" rips', '3 7/8" & 3 3/8" tall'],
      '13 feet\nsend 1 extra length', ctx],
    ['toeKick', [{ height: 3.875, depth: null, measured: 48 }], '3 7/8" tall',
      ['from Alpha', '1 ea', '3 7/8" rips', '3 7/8" tall'], '4 feet', ctx],
    ...[0.75, null].map((depth) => ['topMold', [{ height: 3, depth, measured: 48 }], '3" tall',
      ['from Alpha', '1 ea', '3" rips', 'band 1 long edge', '3" tall'], '4 feet', topCtx]),
  ]) {
    const item = { kind: 'molding', molding: kind, key: `molding:${kind}` };
    const molding = { sizes, note, measured: sizes.reduce((sum, entry) => sum + entry.measured, 0) };
    expect(itemReport(item, { molding }, context)).toMatchObject({ notes, size });
    if (size === '4 feet' && kind === 'toeKick') {
      const shopDocument = { ...document, reportParts: { 'molding:toeKick': { vendorId: 'shop' } } };
      const shopCtx = itemReportContext(shopDocument, settings, { doorItems: new Map() });
      expect(itemReport(item, { molding }, shopCtx).size).toBe('4 feet\nsend 1 extra length');
    }
  }
  expect(shippingList({ ...topDocument, finishGroupId: 'walnut', reportParts: {} }, topSettings).rows
    .find(({ key }) => key === 'molding:topMold').notes.slice(0, 3)).toEqual([
    'from Alpha', expect.stringMatching(/^\d+ ea$/), '8" wide rips for L-shape',
  ]);
  const multi = { ...topDocument, walls: [wall({ x2: 560, runs: [
    run({ id: 'one', width: 100, top: 'topMold', autoCount: false, items: [auto('c1')] }),
    run({ id: 'two', x: 140, width: 50, top: 'topMold', overrides: { toeKickHeight: 3.5 },
      autoCount: false, items: [auto('c2')] }),
    run({ id: 'shelves', x: 220, width: 100, depth: 12, top: 'topMold', autoCount: false,
      items: [{ ...auto('shelf'), kind: 'shelves', shelves: { count: 2 } }] }),
    run({ id: 'shallow-shelves', x: 360, width: 100, depth: 9, top: 'topMold', autoCount: false,
      items: [{ ...auto('shallow-shelf'), kind: 'shelves', shelves: { count: 2 } }] }),
  ] })] };
  const measured = shippingMoldings(multi, topSettings);
  expect(measured.toeKick.sizes.map(({ height }) => height)).toEqual([3.875, 3.375]);
  expect(measured.topMold.sizes.map(({ depth }) => depth)).toEqual([3, 12.25, 15.25]);
  for (const [kind, molding] of Object.entries(measured)) {
    expect(molding.sizes.reduce((sum, entry) => sum + entry.measured, 0)).toBeCloseTo(molding.measured);
    for (const size of molding.sizes) {
      const runs = multi.walls[0].runs.filter((entry) => kind === 'toeKick'
        ? (entry.overrides.toeKickHeight ?? 4) - 0.125 === size.height
        : kind === 'topMold' && (entry.id.includes('shelves') ? entry.depth + 3.25 : 3) === size.depth);
      const expected = runs.reduce((sum, entry) => sum + shippingMoldings({ ...multi,
        walls: [wall({ runs: [entry] })] }, topSettings)[kind].measured, 0);
      expect(size.measured).toBeCloseTo(expected);
    }
  }
});
