import { auto, room, run, wall } from '../../test/builders.js';
import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS, CABINET_TYPE_IDS } from '../../elevation/model/constants.js';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS } from '../../elevation/model/doorStyles.js';
import { newFinishGroup } from '../../elevation/model/finishGroups.js';
import { midDefaults, partSizes } from '../../elevation/model/doorSizes.js';
import { runDoorDetails } from '../../elevation/model/doorDetails.js';
import { doorProfileOffsets } from '../../elevation/model/doorProfileLines.js';
import { partNumbers } from '../../elevation/model/partNumbers.js';
import * as numbering from '../../elevation/model/partNumbers.js';
import { syncRoom } from '../../elevation/model/room.js';
import { room8Upper, settings as insideSettings } from '../../elevation/model/__tests__/helpers/room8Upper.js';
import { doorOrder, mergeLines } from '../doorOrder.js';
import { doorLines, stileRailNotes } from '../../elevation/model/items/doorLines.js';
import { sheetSpec } from '../../elevation/model/drawingPayload.js';

const style = DEFAULT_DOOR_STYLE;

describe('inside panel door orders (IE1)', () => {
  it('orders five-piece inside panels under their numbers and honors sheet and shop-built exclusions', () => {
    const { room } = room8Upper();
    const before = structuredClone(room);
    const result = doorOrder(room, insideSettings);
    const panels = doorLines(room, insideSettings).items.filter(({ kind }) => kind === 'endPanel');
    expect(panels.map(({ pieceId }) => pieceId)).toEqual([
      'r:left', 'a:inside-right', 'c:inside-left', 'r:right',
    ]);
    for (const [key, number, edge] of [['a:inside-right', 3, 'RS'], ['c:inside-left', 6, 'LS']]) {
      expect(panels.find(({ pieceId }) => pieceId === key)).toMatchObject({
        style: { id: 'default' }, design: { construction: 'five_piece' }, width: 25.3125,
        height: 60.125, notes: ['do not sand edges', `3 1/2" ${edge}`],
      });
      expect(result.pages.flatMap(({ sections }) => sections.flatMap(({ lines }) => lines)))
        .toContainEqual({ number, qty: 1, width: 25.3125, height: 60.125,
          size: '25 5/16 x 60 1/8', notes: `do not sand edges - 3 1/2" ${edge}` });
    }
    expect(result.warnings).toEqual([]);
    expect(room).toEqual(before);
    room.reportParts = { 'a:inside-right': { vendorId: 'shop' } };
    room.walls[0].runs[0].ends.left.styleId = 'sheet';
    const excluded = doorLines(syncRoom(room, insideSettings), insideSettings).items;
    expect(excluded.some(({ pieceId }) => pieceId === 'a:inside-right' || pieceId === 'c:inside-left')).toBe(false);
  });
});
const settings = { ...DEFAULT_SETTINGS, doorDesigns: DOOR_DESIGNS };
const frame = (sizes = {}) => partSizes(style, DOOR_DESIGNS[0], { width: 18, height: 60, sizes });
const face = (type, size = null, rest = {}) => ({ type, size, ...rest });
const drawers = (top = 5.875) => ({
  direction: 'vertical', size: null,
  children: [face('drawer_front', top), face('drawer_front', 12), face('drawer_front', 12)],
});
const sections = (order) => order.pages.flatMap((page) => page.sections);
const pageKeys = (order) => order.pages.map(({ styleId, type, sections }) => {
  expect(sections).toHaveLength(1);
  expect(sections[0].id).toBe(type);
  return { styleId, type };
});
const lines = (order) => order.pages.flatMap((page) => page.sections.flatMap((section) => section.lines));

describe('door order form data', () => {
  it('appends the molding overall width to a mid stile note (MR1c)', () => {
    expect(stileRailNotes(style, {
      ...frame(), midStiles: [{ at: 12, width: 3.25, overall: 4.25 }],
    })).toEqual(['3 1/4" MS 12" oc from left (4 1/4" w/ molding)']);
  });

  it('keeps plain mid rail notes and appends molding widths when present (MR1c)', () => {
    expect(stileRailNotes(style, {
      ...frame(), midRails: [{ at: 31.5, width: 3.625 }],
    })).toEqual(['3 5/8" MR up 31 1/2" oc']);
    expect(stileRailNotes(style, {
      ...frame(), midRails: [{ at: 31.5, width: 3.625, overall: 4.625 }],
    })).toEqual(['3 5/8" MR up 31 1/2" oc (4 5/8" w/ molding)']);
  });

  it('carries profile mid defaults through face details and end-panel orders (MR1b)', () => {
    const molding = {
      id: 'mid-molding', name: 'Mid molding', kind: 'applied_molding',
      geometry: {
        units: 'in', points: { a: [-0.25, 0], b: [0.5, -0.125] },
        loops: [{ id: 'L1', closed: false, segs: [{ type: 'line', from: 'a', to: 'b' }] }],
      },
    };
    const s = { ...settings, sectionProfiles: [molding], teamDoorStyle: {
      ...style, appliedMoldings: [{ profileId: molding.id, offset: 0 }],
    } };
    const columns = { split: 'cols', children: [{ size: 3 }, {}], mids: [{ width: 4 }] };
    const sizes = { layout: { split: 'rows', children: [{ ...columns, size: 10.375 }, columns] } };
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, width: 18, autoCount: false,
      items: [{ width: null, id: 'cab', kind: 'cabinet', face: face('door', null, { sizes }) }], ends: { left: { type: 'none', width: null }, right: { type: 'end_panel', width: null, sizes } } })] })] }), s);
    const before = structuredClone(r);
    const items = doorLines(r, s).items;
    expect(items.map(({ kind }) => kind)).toEqual(['face', 'endPanel']);
    for (const item of items) {
      expect(item.sizes.midRails).toMatchObject([{ at: 15, width: 3.25, source: 'flat', overall: 4.25 }]);
      expect(item.sizes.midStiles).toMatchObject([
        { at: 8, width: 4, source: 'part', overall: 5 }, { at: 8, width: 4, source: 'part', overall: 5 },
      ]);
      expect(item.notes).toEqual([
        ...(item.kind === 'endPanel' ? ['do not sand edges', '3 1/2" RS'] : []),
        '3 1/4" MR up 15" oc (4 1/4" w/ molding)',
        '4" MS 8" oc from left, BR to MR1 (5" w/ molding)', '4" MS 8" oc from left, MR1 to TR (5" w/ molding)',
      ]);
    }
    expect(r).toEqual(before);
  });

  it('keeps same-size glass and standard doors on separate lines with the sash note first (IN14)', () => {
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'cab', kind: 'cabinet', face: {
      direction: 'horizontal', size: null, children: [
        face('door', null, { panelMaterial: 'glass', sizes: { stiles: { left: 3.5 } } }),
        face('door'),
      ],
    } }], width: 36 })] })] }), settings);
    const items = doorLines(r, settings).items;
    expect(items.map(({ notes }) => notes)).toEqual([
      ['sash panel (glass)', '3 1/2" LS'], [],
    ]);
    const result = lines(doorOrder(r, settings));
    expect(result).toHaveLength(2);
    expect(result.map(({ number, width, height }) => [number, width, height])).toEqual([
      [1, 17.875, 30.125], [1, 17.875, 30.125],
    ]);
    expect(result.map(({ qty, notes }) => [qty, notes])).toEqual([
      [1, 'sash panel (glass) - 3 1/2" LS'], [1, ''],
    ]);
  });

  it('collapses equal short-face rail exceptions', () => {
    expect(stileRailNotes(style, frame({ rails: { top: 1.875, bottom: 1.875 } })))
      .toEqual(['1 7/8" TR & BR']);
  });

  it('attaches a side note to a single exception', () => {
    expect(stileRailNotes(style, frame({ stiles: { left: 3.5 } }), { left: 'scribe' }))
      .toEqual(['3 1/2" LS (scribe)']);
  });

  it('orders side exceptions, mid rails and mid stiles', () => {
    expect(stileRailNotes(style, {
      ...frame({ rails: { top: 2.625 } }),
      midRails: [{ at: 31.5, width: 3.625 }], midStiles: [{ at: 12, width: 3 }],
    })).toEqual(['2 5/8" TR', '3 5/8" MR up 31 1/2" oc', '3" MS 12" oc from left']);
  });

  it('merges identical lines within a part number, then sorts', () => {
    expect(mergeLines([4, 3, 4, 9].map((number) => ({
      number, width: number === 4 ? 17.875 : 23.875, height: 30.125, notes: '',
    })))).toEqual([
      { number: 3, qty: 1, width: 23.875, height: 30.125, size: '23 7/8 x 30 1/8', notes: '' },
      { number: 4, qty: 2, width: 17.875, height: 30.125, size: '17 7/8 x 30 1/8', notes: '' },
      { number: 9, qty: 1, width: 23.875, height: 30.125, size: '23 7/8 x 30 1/8', notes: '' },
    ]);
  });

  it('orders installed drawers and scribed end panels (RP3)', () => {
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, autoCount: false,
      items: [{ ...auto('cab'), face: drawers() }], width: 18.8125, ends: { left: { type: 'none', width: null }, right: { type: 'end_panel', width: null } } })] })] }), settings);
    const before = structuredClone(r);
    const order = doorOrder(r, settings);
    const numbers = partNumbers(r, settings).byKey;
    expect(order.warnings).toEqual([]);
    expect(pageKeys(order)).toEqual([
      { styleId: 'default', type: 'drawer_fronts' }, { styleId: 'default', type: 'doors' },
    ]);
    expect(sections(order)).toEqual([
      { id: 'drawer_fronts', title: 'Drawer Fronts', lines: [
        { number: numbers.get('cab'), qty: 2, width: 17.875, height: 12, size: '17 7/8 x 12', notes: '' },
        { number: numbers.get('cab'), qty: 1, width: 17.875, height: 5.875, size: '17 7/8 x 5 7/8', notes: '1 7/8" TR & BR' },
      ] },
      { id: 'doors', title: 'Doors', lines: [
        { number: numbers.get('run:right'), qty: 1, width: 25.375, height: 30.5, size: '25 3/8 x 30 1/2', notes: 'do not sand edges - 3 1/2" RS' },
      ] },
    ]);
    expect(r).toEqual(before);
  });

  it('puts a short-face slab in Slab without frame notes', () => {
    const order = doorOrder(syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, autoCount: false,
      items: [{ width: null, id: 'cab', kind: 'cabinet', face: drawers(4.5) }], width: 18.8125, ends: { left: { type: 'none', width: null }, right: { type: 'end_panel', width: null } } })] })] }), settings), settings);
    expect(pageKeys(order)).toEqual([
      { styleId: 'default', type: 'drawer_fronts' }, { styleId: 'default', type: 'doors' },
      { styleId: 'default', type: 'slab' },
    ]);
    expect(sections(order)[2].lines).toEqual([
      { number: 1, qty: 1, width: 17.875, height: 4.5, size: '17 7/8 x 4 1/2', notes: '' },
    ]);
  });

  it('merges the two 14 7/8 inch halves of a Euro 30 inch pair', () => {
    const order = doorOrder(syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'pair', x: 24, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'cab', kind: 'cabinet', face: face('pair_door') }], width: 30 })] })] }), settings), settings);
    expect(lines(order)).toEqual([
      { number: 1, qty: 2, width: 14.875, height: 30.125, size: '14 7/8 x 30 1/8', notes: '' },
    ]);
  });

  it('skips joined sheet ends and sheet panel cells', () => {
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [
      run({ id: 'joined', x: 24, width: 18, autoCount: false,
      items: [{ width: null, id: 'cab', kind: 'cabinet', face: face('open') }], anchors: { left: { to: 'follow', runId: 'other', side: 'right', offset: 0 }, right: false }, ends: { left: { type: 'end_panel', width: null }, right: { type: 'none', width: null } } }),
      run({ id: 'other', width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'sheet', kind: 'panel', align: 'back', styleId: 'sheet', depth: 0.75 }], x: 60 }),
      run({ id: 'sheet-default', width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'sheet-default', kind: 'panel', align: 'front', depth: 0.75 }], x: 90 }),
    ] })] }), settings);
    expect(doorOrder(r, settings)).toEqual({ pages: [], warnings: [] });
    r.walls[0].runs.find(({ id }) => id === 'joined').ends.left.styleId = 'default';
    expect(lines(doorOrder(syncRoom(r, settings), settings))).toEqual([
      expect.objectContaining({ qty: 1, size: '25 3/8 x 30 1/2', notes: 'do not sand edges - 3 1/2" LS' }),
    ]);
  });

  it('groups resolved styles and builds their header in part number order', () => {
    const s = { ...settings, report: { ...settings.report, doorFormNote: 'No Midrails Unless Noted' },
      doorDesigns: [...DOOR_DESIGNS, { ...DOOR_DESIGNS[0], id: '110', code: '110', description: 'Square', vendor: 'Stillwater' }] };
    const a = { ...style, id: 'A', designId: '110' };
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [
      run({ id: 'fronts', x: 24, width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ ...auto('cab'), face: drawers() }], drawerFrontStyleId: 'default' }),
      run({ id: 'doors', width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'door', kind: 'cabinet', face: face('door') }], x: 60 }),
    ] })], doorStyles: [a], doorStyleId: 'A', partNumberOverrides: { door: 1, cab: 9 } }), s);
    const order = doorOrder(r, s);
    expect(pageKeys(order)).toEqual([
      { styleId: 'A', type: 'doors' }, { styleId: 'default', type: 'drawer_fronts' },
    ]);
    expect(order.pages[0].header).toEqual({
      style: '110', wood: null, vendor: 'STILLWATER', thickness: '13/16"',
      edgeProfile: 'SQUARE', insideProfile: 'SQUARE', panelProfile: 'FLAT', appliedMoldings: null,
      notes: '3" Stiles & Rails - No Midrails Unless Noted',
    });
  });

  it('has no pages or warnings without faces or panels', () => {
    expect(doorOrder(syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [] })] }), settings), settings)).toEqual({ pages: [], warnings: [] });
    expect(doorOrder(syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'open', x: 24, width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'cab', kind: 'cabinet', face: face('open') }] })] })] }), settings), settings))
      .toEqual({ pages: [], warnings: [] });
  });

  it.each(['No Midrails Unless Noted', null])('omits frame details from a rule-slab header with note %s (RP1.1)', (note) => {
    const s = { ...settings, report: { doorFormNote: note } };
    const order = doorOrder(syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'cab', kind: 'cabinet', face: drawers(4.5) }] })] })] }), settings), s);
    expect(pageKeys(order)).toEqual([
      { styleId: 'default', type: 'drawer_fronts' }, { styleId: 'default', type: 'slab' },
    ]);
    expect(order.pages[1].header).toEqual({
      ...order.pages[0].header, insideProfile: null, panelProfile: null, notes: note,
    });
    expect(order.pages[0].header).toMatchObject({
      insideProfile: 'SQUARE', panelProfile: 'FLAT',
      notes: ['3" Stiles & Rails', note].filter(Boolean).join(' - '),
    });
  });

  it.each(['', '   '])('uses the upper-cased description when the design code is %j (RP1.1)', (code) => {
    const s = { ...settings, doorDesigns: [{ ...DOOR_DESIGNS[0], code, description: 'Square' }] };
    const order = doorOrder(syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } },
      items: [{ ...auto('cab'), face: drawers() }] })] })] }), settings), s);
    expect(order.pages[0].header.style).toBe('SQUARE');
  });

  it('keeps all types of a style together before the next style despite interleaved part numbers', () => {
    const a = { ...style, id: 'A' };
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [
      run({ id: 'a-door', width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'a-door', kind: 'cabinet', face: face('door') }], x: 0, doorStyleId: 'A' }),
      run({ id: 'b-door', width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'b-door', kind: 'cabinet', face: face('door') }], x: 30 }),
      run({ id: 'a-fronts', width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'a-fronts', kind: 'cabinet', face: drawers(4.5) }], x: 60, drawerFrontStyleId: 'A' }),
      run({ id: 'b-fronts', width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'b-fronts', kind: 'cabinet', face: drawers(4.5) }], x: 90 }),
    ] })], doorStyles: [a], partNumberOverrides: { 'a-door': 1, 'b-door': 2, 'a-fronts': 9, 'b-fronts': 3 } }), settings);
    const order = doorOrder(r, settings);
    expect(pageKeys(order)).toEqual([
      { styleId: 'A', type: 'drawer_fronts' }, { styleId: 'A', type: 'doors' }, { styleId: 'A', type: 'slab' },
      { styleId: 'default', type: 'drawer_fronts' }, { styleId: 'default', type: 'doors' },
      { styleId: 'default', type: 'slab' },
    ]);
    expect(order.pages.map((page) => page.sections[0].lines[0].number)).toEqual([9, 1, 9, 3, 2, 3]);
  });

  it('rounds merge keys to 1/32, keeps distinct notes, and sorts by height then width', () => {
    const order = mergeLines([
      { number: 2, width: 10, height: 12 }, { number: 2, width: 10.001, height: 12.001 },
      { number: 2, width: 10, height: 12, notes: 'scribe' },
      { number: 2, width: 11, height: 12 }, { number: 2, width: 10, height: 13 },
    ]);
    expect(order.map(({ width, height, qty, notes }) => [width, height, qty, notes]))
      .toEqual([[10, 13, 1, ''], [11, 12, 1, ''], [10, 12, 2, ''], [10, 12, 1, 'scribe']]);
    expect(stileRailNotes(style, frame({ rails: { top: 3 + 0.0000005 } }))).toEqual([]);
    expect(stileRailNotes(style, frame({
      rails: { top: 2, bottom: 2.5 }, stiles: { left: 3.5, right: 4 },
      notes: { top: 'top', bottom: 'bottom', left: 'left', right: 'right' },
    }))).toEqual(['2" TR (top)', '2 1/2" BR (bottom)', '3 1/2" LS (left)', '4" RS (right)']);
  });

  it('keeps slab-design fronts in their regular sections and preserves false-front notes', () => {
    const slab = { ...style, id: 'slab-style', designId: 'slab' };
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'cab', kind: 'cabinet', face: {
      direction: 'vertical', size: null, children: [face('false_front', 4.5), face('door')],
    } }] })] })], doorStyles: [slab], doorStyleId: slab.id }), settings);
    const order = doorOrder(r, { ...settings, report: { doorFormNote: 'Shop note' } });
    expect(pageKeys(order)).toEqual([
      { styleId: slab.id, type: 'drawer_fronts' }, { styleId: slab.id, type: 'doors' },
    ]);
    expect(lines(order).map(({ notes }) => notes)).toEqual(['false front', '']);
    for (const page of order.pages) {
      expect(page.header).toMatchObject({ style: 'Slab', insideProfile: null, panelProfile: null, notes: 'Shop note' });
    }
  });

  it('lists back and wall end panels once and omits sheet blind panels (GC6.4)', () => {
    let r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [
      run({ id: 'blind', autoCount: false,
      items: [{ width: null, id: 'cab', kind: 'cabinet', face: face('open') }], x: 25, width: 24, height: 86, cabinetTypeId: CABINET_TYPE_IDS.TALL, blind: { left: 42, right: null }, ends: { left: { type: 'blind', width: 3 }, right: { type: 'none', width: null } } }),
      run({ id: 'back', width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'back', kind: 'panel', align: 'back', depth: 0.75 }], x: 60 }),
      run({ id: 'wallrun', width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'open', kind: 'cabinet', face: face('open') }], x: 0, anchors: { left: true, right: true }, wallSide: 'back' }),
    ], endPanels: { start: null, end: { width: 0.8125 } } })] }), settings);
    r.walls[0].connections.start = { wallId: 'neighbor', endpoint: 'start' };
    r.walls.push({
      ...r.walls[0], id: 'neighbor', x2: 0, y2: 96, endPanels: { start: null, end: null },
      connections: { start: { wallId: 'wall', endpoint: 'start' }, end: null },
      runs: [run({ id: 'neighbor', x: 24, width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'neighbor-cab', kind: 'cabinet', face: face('open') }], anchors: { left: false, right: true } })],
    });
    r.wallOrder.push('neighbor');
    r = syncRoom(r, settings);
    const order = doorOrder(r, settings);
    const numbers = partNumbers(r, settings).byKey;
    expect(order.warnings).toEqual([]);
    expect(lines(order).map(({ number, notes, qty }) => [number, notes, qty])).toEqual(
      ['wall:endPanel:end', 'back'].map((key) => [numbers.get(key),
        `do not sand edges${key === 'wall:endPanel:end' ? ' - 3 1/2" BR' : ''}`, 1])
        .sort((a, b) => a[0] - b[0]),
    );
    expect(lines(order).find(({ number }) => number === numbers.get('wall:endPanel:end')))
      .toMatchObject({ size: '13/16 x 35' });
  });

  it('prints profile names and missing picks, with asymmetric style notes', () => {
    const s = { ...settings, sectionProfiles: [{ id: 'edge', name: 'Ogee' }, { id: 'bead', name: 'Bead' }] };
    const custom = { ...style, id: 'custom', stiles: { left: 3, right: 3 }, rails: { top: 2.75, bottom: 2.75 },
      panel: { ...style.panel, type: 'raised' }, profiles: { outside: 'edge', inside: 'gone', panel: null },
      appliedMoldings: [{ profileId: 'bead', offset: 0 }, { profileId: 'missing', offset: 0 }, { profileId: null, offset: 1 }] };
    const order = doorOrder(syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, width: 18, autoCount: false,
      items: [{ width: null, id: 'cab', kind: 'cabinet', face: drawers(4.5) }], ends: { left: { type: 'none', width: null }, right: { type: 'end_panel', width: null } } })] })], doorStyles: [custom], doorStyleId: custom.id }), s), s);
    expect(pageKeys(order)).toEqual([
      { styleId: 'custom', type: 'drawer_fronts' }, { styleId: 'custom', type: 'doors' },
      { styleId: 'custom', type: 'slab' },
    ]);
    expect(order.pages[0].header).toMatchObject({
      wood: null, edgeProfile: 'OGEE', insideProfile: 'MISSING PROFILE', panelProfile: 'RAISED',
      appliedMoldings: 'BEAD, MISSING PROFILE', notes: '3" Stiles, 2 3/4" Rails',
    });
    expect(order.warnings).toEqual([
      { code: 'report-profile-missing', styleId: 'custom', id: 'gone', slot: 'inside' },
      { code: 'report-profile-missing', styleId: 'custom', id: 'missing', slot: 'applied' },
    ]);
  });

  it('marks an unnumbered part with ? and warns', () => {
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } },
      items: [{ ...auto('cab'), face: drawers() }] })] })] }), settings);
    // A corrupt/incomplete numbering map is exceptional; keep the actual drawing model in use.
    const get = vi.spyOn(numbering, 'partNumbers').mockReturnValueOnce({ byKey: new Map() });
    try {
      const order = doorOrder(r, settings);
      expect(lines(order).every(({ number }) => number === '?')).toBe(true);
      expect(order.warnings).toHaveLength(3);
      expect(order.warnings).toEqual(['r.0', 'r.1', 'r.2'].map((path) => ({
        code: 'report-part-unnumbered', pieceId: 'cab', key: `cab:${path}`,
      })));
    } finally {
      get.mockRestore();
    }
  });
});

describe('vendor items (RP2)', () => {
  it('keeps cabinet ownership and unjoined panel note lines', () => {
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, autoCount: false,
      items: [{ ...auto('cab'), face: drawers() }], width: 18.8125, ends: { left: { type: 'none', width: null }, right: { type: 'end_panel', width: null,
        sizes: { stiles: { left: 3.5 }, notes: { left: 'scribe' } } } } })] })] }), settings);
    const before = structuredClone(r);
    const result = doorLines(r, settings);
    expect(result.warnings).toEqual([]);
    expect(result.items.filter(({ kind }) => kind === 'face')).toHaveLength(3);
    expect(result.items.filter(({ kind }) => kind === 'face').every(({ key, pieceId }) => key === 'cab' && pieceId === 'cab')).toBe(true);
    expect(result.items.find(({ key }) => key === 'run:right')).toMatchObject({
      pieceId: 'run:right', kind: 'endPanel', style, design: DOOR_DESIGNS[0],
      width: 25.375, height: 30.5, type: 'doors', notes: ['do not sand edges', '3 1/2" LS & RS'],
    });
    expect(r).toEqual(before);
  });

  it('orders a side panel cell depth by height rather than its elevation thickness', () => {
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'side', kind: 'panel', styleId: 'default' }], width: 1.5625 })] })] }), settings);
    expect(lines(doorOrder(r, settings))).toEqual([
      expect.objectContaining({ size: '25 3/8 x 30 1/2', notes: 'do not sand edges - 3 1/2" LS' }),
    ]);
    expect(doorLines(r, settings).items[0].sizes.opening).toEqual({ width: 18.875, height: 24.5 });
  });

  it('orders a top panel cell width by depth and sizes its rails from the face', () => {
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'top', kind: 'panel', styleId: 'default' }], width: 18, height: 0.75 })] })] }), settings);
    expect(lines(doorOrder(r, settings))).toEqual([
      expect.objectContaining({ size: '18 x 24 1/2', notes: 'do not sand edges - 3 1/2" TR' }),
    ]);
    expect(doorLines(r, settings).items[0]).toMatchObject({
      type: 'doors', sizes: { construction: 'five_piece', opening: { width: 12, height: 18 } },
    });
  });

  it('omits an explicitly shop-built panel from items and pages', () => {
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, width: 18, autoCount: false,
      items: [{ width: null, id: 'cab', kind: 'cabinet', face: face('open') }], ends: { left: { type: 'none', width: null }, right: { type: 'end_panel', width: null } } })] })], reportParts: { 'run:right': { vendorId: 'shop' } } }), settings);
    expect(doorLines(r, settings)).toEqual({ items: [], warnings: [] });
    expect(doorOrder(r, settings)).toEqual({ pages: [], warnings: [] });
  });

  it('omits all three shop-built fronts and orders another cabinet’s fronts (MT5)', () => {
    const r = syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [run({ id: 'run', x: 24, width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ ...auto('cab'), face: drawers() }] }), run({ id: 'other', width: 18, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null, id: 'other', kind: 'cabinet', face: face('door') }], x: 60 })] })], reportParts: { cab: { frontVendorId: 'shop' } } }), settings);
    expect(doorLines(r, settings).items.map(({ key }) => key)).toEqual(['other']);
    expect(lines(doorOrder(r, settings))).toEqual([
      expect.objectContaining({ number: partNumbers(r, settings).byKey.get('other'), qty: 1 }),
    ]);
  });
});

describe('layout order notes and paired doors (MR2c)', () => {
  const rows = (children) => ({ split: 'rows', children });
  const cols = (children) => ({ split: 'cols', children });
  const sized = (layout, mid) => partSizes(style, DOOR_DESIGNS[0], { width: 30, height: 39, sizes: { layout } }, mid);
  const pairRoom = (layout) => {
    const pair = run({ id: 'pair', x: 24, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [{ width: null,
      id: 'cab', kind: 'cabinet', face: face('pair_door', null, { sizes: { layout } }),
    }], width: 60.25, height: 39.375 });
    // Fix the box width so run rounding cannot change the 30-inch door halves.
    pair.grid.cols[0] = { ...pair.grid.cols[0], size: 60.25, sizeMode: 'manual' };
    return syncRoom(room({ id: 'room', name: 'Kitchen', wallOrder: ['wall'],
      walls: [wall({ id: 'wall', name: 'Wall', runs: [pair] })] }), settings);
  };

  it('orders full rails and three partial stiles by true coordinates', () => {
    const layout = rows([cols([{}, { size: 8 }, {}]), cols([{}, {}]), {}]);
    expect(stileRailNotes(style, sized(layout))).toEqual([
      '3" MR up 13 1/2" oc', '3" MR up 25 1/2" oc',
      '3" MS 9 1/2" oc from left, BR to MR1', '3" MS 15" oc from left, MR1 to MR2',
      '3" MS 20 1/2" oc from left, BR to MR1',
    ]);
  });

  it('appends the bounding members of a partial rail', () => {
    expect(stileRailNotes(style, sized(cols([rows([{}, {}]), {}])))).toEqual([
      '3" MR up 19 1/2" oc, LS to MS1', '3" MS 15" oc from left',
    ]);
  });

  it('mirrors the right half openings and gives asymmetric halves distinct order lines', () => {
    const r = pairRoom(cols([{ size: 8 }, {}]));
    const before = structuredClone(r);
    const items = doorLines(r, settings).items;
    expect(items.map(({ width, height, notes }) => ({ width, height, notes }))).toEqual([
      { width: 30, height: 39, notes: ['3" MS 12 1/2" oc from left'] },
      { width: 30, height: 39, notes: ['3" MS 17 1/2" oc from left'] },
    ]);
    const wall = r.walls[0];
    const parts = runDoorDetails(r, wall, wall.runs[0], settings).parts.filter(({ kind }) => kind === 'face');
    expect(parts.map(({ x, z, openings }) => openings.map((panel) => ({
      ...panel, x: panel.x - x, z: panel.z - z,
    })))).toEqual([
      [{ x: 3, z: 3, width: 8, height: 33 }, { x: 14, z: 3, width: 13, height: 33 }],
      [{ x: 19, z: 3, width: 8, height: 33 }, { x: 3, z: 3, width: 13, height: 33 }],
    ]);
    expect(lines(doorOrder(r, settings)).map(({ qty, notes }) => ({ qty, notes }))).toEqual([
      { qty: 1, notes: '3" MS 12 1/2" oc from left' }, { qty: 1, notes: '3" MS 17 1/2" oc from left' },
    ]);
    expect(r).toEqual(before);
  });

  it('keeps symmetric pair notes identical and merges the order lines', () => {
    const r = pairRoom(cols([{}, {}]));
    expect(doorLines(r, settings).items.map(({ notes }) => notes)).toEqual([
      ['3" MS 15" oc from left'], ['3" MS 15" oc from left'],
    ]);
    expect(lines(doorOrder(r, settings))).toEqual([{
      number: 1, qty: 2, width: 30, height: 39, size: '30 x 39', notes: '3" MS 15" oc from left',
    }]);
  });

  it('puts partial member ends before the applied molding overall width', () => {
    const molding = {
      id: 'mid-molding', kind: 'applied_molding', geometry: {
        units: 'in', points: { a: [-0.25, 0], b: [0.5, -0.125] },
        loops: [{ id: 'L1', closed: false, segs: [{ type: 'line', from: 'a', to: 'b' }] }],
      },
    };
    const applied = { ...style, appliedMoldings: [{ profileId: molding.id, offset: 0 }] };
    const offsets = doorProfileOffsets(applied, DOOR_DESIGNS[0], [molding]);
    const mid = midDefaults(applied, DOOR_DESIGNS[0], offsets);
    expect(mid).toMatchObject({ stile: 3.25, over: 0.5 });
    expect(stileRailNotes(applied, sized(cols([rows([{}, {}]), {}]), mid))).toEqual([
      '3 1/4" MR up 19 1/2" oc, LS to MS1 (4 1/4" w/ molding)',
      '3 1/4" MS 15" oc from left (4 1/4" w/ molding)',
    ]);
  });
});


it.each([
  { behavior: 'omits cabinet vendor slab fronts and panels while including their drawing spec',
    designId: 'slab-mdf', reportParts: {}, expected: [] },
  { behavior: 'orders slab panels picked to Stillwater', designId: 'slab-mdf',
    reportParts: { 'run-1:right': { vendorId: 'stillwater' } }, expected: [['STILLWATER', [3]]] },
  { behavior: 'orders only the slab doors picked to Stillwater', designId: 'slab-mdf',
    reportParts: { cab: { frontVendorId: 'stillwater' } }, expected: [['STILLWATER', [2]]] },
  { behavior: 'orders five-piece fronts and panels picked to Alpha', designId: 'five-piece-square',
    reportParts: { cab: { frontVendorId: 'alpha' }, 'run-1:right': { vendorId: 'alpha' } },
    expected: [['ALPHA', [2, 3]]] },
])('$behavior (DC1)', ({ designId, reportParts, expected }) => {
  const stock = { ...settings, runFlex: 0, layerFinishGroups: [{ level: 'project', node: {
    finishGroups: [{ ...newFinishGroup([], null, 'walnut'), materialId: 'mat-walnut', grain: 'vertical' }],
  } }] };
  const styles = DOOR_DESIGNS.map((design) => ({ ...DEFAULT_DOOR_STYLE, id: design.id,
    designId: design.id, thickness: design.defaults.thickness }));
  const document = room({ doorStyles: styles, doorStyleId: designId, finishGroupId: 'walnut',
    walls: [wall({ runs: [run({ width: 120, autoCount: false, items: [auto('cab')],
      ends: { left: { type: 'filler', width: 3 }, right: { type: 'end_panel' } } })] })],
    reportParts });
  const order = doorOrder(document, stock);
  expect(order.pages.map(({ header, sections }) => [header.vendor,
    sections.flatMap(({ lines }) => lines.map(({ number }) => number))])).toEqual(expected);
  if (reportParts.cab) {
    expect(lines(order)).toContainEqual(expect.objectContaining({
      number: 2, qty: 2, size: '57 31/32 x 30 1/8',
    }));
  }
  const panelPage = order.pages.find((page) => page.sections.some(({ lines }) => lines.some(({ number }) => number === 3)));
  if (panelPage) {
    expect(panelPage.sections.flatMap(({ lines }) => lines)).toContainEqual(expect.objectContaining({
      number: 3, size: '25 3/8 x 30 1/2',
    }));
  }
  if (!expected.length) {
    expect(sheetSpec(document, stock).doorDetail).toEqual(['Std: Slab - MDF Core - SQUARE EDGE']);
    expect(lines(doorOrder(document, stock, { all: true })).map(({ number }) => number).sort()).toEqual([2, 3]);
  }
});
