import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { auto, fixed, room as buildRoom, run as buildRun, wall as buildWall } from '../../test/builders.js';
import { connectWallStops } from '../../elevation/model/__tests__/helpers/wallStops.js';
import { newAccessory } from '../../elevation/model/accessories.js';
import { pickedMoldings } from '../../elevation/model/__tests__/helpers/pickedMoldings.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { frontDepth, runBackOffset } from '../../elevation/model/corners.js';
import { DEFAULT_DOOR_STYLE } from '../../elevation/model/doorStyles.js';
import * as drawerBoxModel from '../../elevation/model/drawerBoxes.js';
import * as frameModel from '../../elevation/model/frames.js';
import { gridFromItems } from '../../elevation/model/grid.js';
import { splitSection } from '../../elevation/model/interiorTree.js';
import { partNumbers } from '../../elevation/model/partNumbers.js';
import { resolveWall, syncRoom } from '../../elevation/model/room.js';
import { runBands } from '../../elevation/model/runBands.js';
import * as sceneModel from '../../elevation/model/runScene.js';
import * as shelfModel from '../../elevation/model/shelves.js';
import { normalizeElevationDocument } from '../../elevation/store/persistence.js';
import { doorLines } from '../../elevation/model/items/doorLines.js';
import { formatInch, formatSize } from '../../elevation/model/items/format.js';
import { reportHeader } from '../header.js';
import { proBoxOrder } from '../proBoxOrder.js';
import { shippingList } from '../shippingList.js';
import { itemDescription as shippingDescription } from '../../elevation/model/items/itemReport.js';
import { cabinetDescription, hingeNote } from '../../elevation/model/items/cabinetItems.js';
import { drawerFrontNote } from '../../elevation/model/items/interiorNotes.js';
import { moldingFeet } from '../../elevation/model/items/bandItems.js';

const settings = pickedMoldings(DEFAULT_SETTINGS);
const { runScene } = sceneModel;
const face = (type, rest = {}) => ({ type, size: null, ...rest });
const drawers = { direction: 'vertical', size: null,
  children: [face('drawer_front', { size: 5.875 }), face('drawer_front'), face('drawer_front')] };
const cabinet = (id = 'cab') => ({ id, kind: 'cabinet', face: drawers });
const ends = (left = 'none', right = 'none') => ({
  left: { type: left, width: null }, right: { type: right, width: null },
});
function run(id = 'run', pieces = [cabinet()], overrides = {}) {
  return buildRun({
    id, cabinetTypeId: 1, x: 24, width: 18, z: 4, height: 30.5, depth: 24,
    heightMode: 'manual', autoCount: false, maxCabinetWidth: null, overrides: {},
    anchors: { left: false, right: false }, ends: ends(),
    items: pieces.map((piece) => ({ ...piece, width: piece.width ?? null })),
    ...overrides,
  });
}
function room(runs = [run()], overrides = {}, wallOverrides = {}, s = settings) {
  return syncRoom(buildRoom({
    id: 'room', name: 'Kitchen', profile: { ...settings.defaultProfile }, wallOrder: ['wall'],
    walls: [buildWall({
      id: 'wall', name: 'Wall', x1: 0, y1: 0, x2: 144, y2: 0, height: 96, thickness: 4.5,
      flipped: false, connections: { start: null, end: null }, landings: { start: null, end: null },
      profile: {}, openings: [], joints: [], soffits: [], endPanels: { start: null, end: null },
      runs, ...wallOverrides,
    })], ...overrides,
  }), s);
}
const row = (r, key = 'cab', s = settings) => shippingList(r, s).rows.find((entry) => entry.key === key);
const adjustable = { number: null, key: 'adjustable-shelves', kind: 'adjustable_shelves',
  description: 'Adjustable Shelves', notes: [], size: '' };

describe('wood tops on the shipping list (FX4)', () => {
  const stored = JSON.parse(readFileSync(new URL('../../elevation/model/__tests__/fixtures/room9.json', import.meta.url), 'utf8'));
  const using = { ...DEFAULT_SETTINGS, ...stored.settingsOverrides };
  const deskId = '0f8a2992-b035-45af-9dcb-88e9196b28a8';
  const key = `wood_top:${deskId}`;
  const wood = { top: 'wood', autoCount: false,
    ends: { left: { type: 'none' }, right: { type: 'none' } } };

  it('prints the Room 9 description, W x D x T and no notes', () => {
    // The stored fixture has no nosing profile, so its free end gets the default 3/4-inch overhang.
    expect(row(syncRoom(stored, using), key, using)).toMatchObject({
      description: 'Wood Top', size: '60 15/16 x 25 5/8 x 1 1/2', notes: [],
    });
  });

  it('prints one island top across the front run and back panel, with Both faces', () => {
    const s = { ...DEFAULT_SETTINGS, runFlex: 0 };
    const r = buildRoom({ walls: [buildWall({ id: 'island', x2: 96, thickness: 0, runs: [
      buildRun({ ...wood, id: 'front', width: 96, items: [auto('cabinet')] }),
      buildRun({ ...wood, id: 'back', width: 96, depth: 0.75, wallSide: 'back',
        items: [{ ...auto('back-panel'), kind: 'panel', depth: 0.75, align: 'back' }] }),
    ] })] });
    const before = structuredClone(r);
    const tops = shippingList(r, s).rows.filter(({ kind }) => kind === 'wood_top');
    expect(tops).toHaveLength(1);
    expect(tops[0]).toMatchObject({ key: 'wood_top:front', description: 'Wood Top', notes: ['Both faces'] });
    expect(r).toEqual(before);
  });

  it('notes the Room 9 right waterfall and keeps the top thickness', () => {
    const r = structuredClone(stored);
    const desk = r.walls.flatMap(({ runs }) => runs).find(({ id }) => id === deskId);
    desk.waterfall = { right: {} };
    expect(row(syncRoom(r, using), key, using)).toMatchObject({
      description: 'Wood Top', notes: ['Waterfall R'], size: expect.stringMatching(/ x 1 1\/2$/),
    });
  });

  it('includes the picked nosing name, resolving run overrides before wall and room picks', () => {
    const s = { ...using, sectionProfiles: [{ id: 'nosing', kind: 'nosing', name: 'Desk bullnose',
      drawnPoints: { elevation: [], plan: [] },
      geometry: { points: { a: [0, 0], b: [1, 0], c: [0, -1.5] },
        loops: [{ closed: true, segs: [{ type: 'line', from: 'a', to: 'b' },
          { type: 'line', from: 'b', to: 'c' }, { type: 'line', from: 'c', to: 'a' }] }] } }] };
    const r = structuredClone(stored);
    const wall = r.walls.find(({ runs }) => runs.some(({ id }) => id === deskId));
    const desk = wall.runs.find(({ id }) => id === deskId);
    r.profile.nosingProfileId = 'missing';
    wall.profile.nosingProfileId = 'nosing';
    expect(row(syncRoom(r, s), key, s).notes).toEqual(['Desk bullnose']);
    desk.overrides.nosingProfileId = 'none';
    expect(row(syncRoom(r, s), key, s).notes).toEqual([]);
    desk.overrides.nosingProfileId = 'nosing';
    wall.profile.nosingProfileId = 'none';
    expect(row(syncRoom(r, s), key, s).notes).toEqual(['Desk bullnose']);
  });

  it('combines waterfalls from member runs, deduplicates nosings, and puts free text last', () => {
    const s = { ...DEFAULT_SETTINGS, runFlex: 0, sectionProfiles: [{ id: 'nosing', kind: 'nosing', name: 'Bullnose',
      drawnPoints: { elevation: [], plan: [] },
      geometry: { points: { a: [0, 0], b: [1, 0], c: [0, -1.5] },
        loops: [{ closed: true, segs: [{ type: 'line', from: 'a', to: 'b' },
          { type: 'line', from: 'b', to: 'c' }, { type: 'line', from: 'c', to: 'a' }] }] } }] };
    const r = buildRoom({ profile: { nosingProfileId: 'nosing' },
      reportParts: { 'wood_top:left': { name: ' Desk top ', note: ' Keep flat ' } },
      walls: [buildWall({ runs: [
        buildRun({ ...wood, id: 'left', x: 10, width: 30, items: [auto('L')], waterfall: { left: {} } }),
        buildRun({ ...wood, id: 'right', x: 40, width: 30, items: [auto('R')], waterfall: { right: {} } }),
      ] })] });
    const tops = shippingList(r, s).rows.filter(({ kind }) => kind === 'wood_top');
    expect(tops).toHaveLength(1);
    expect(tops[0]).toMatchObject({ description: 'Desk top', notes: ['Waterfall both', 'Bullnose', 'Keep flat'] });
    delete r.walls[0].runs[1].waterfall;
    expect(row(r, 'wood_top:left', s).notes).toEqual(['Waterfall L', 'Bullnose', 'Keep flat']);
  });

  it('lists a wood insert separately at its ordered size and excludes stone tops', () => {
    const s = { ...DEFAULT_SETTINGS, runFlex: 0 };
    const r = buildRoom({ walls: [buildWall({ runs: [buildRun({ ...wood, id: 'r', top: 'stone',
      width: 90, items: [fixed('A', 30), fixed('B', 30), fixed('C', 30)],
      topSegments: [{ id: 'insert', from: 'B', to: 'B', kind: 'wood', drop: 2, mode: 'box' }],
    })] })] });
    expect(shippingList(r, s).rows.filter(({ kind }) => kind === 'wood_top')).toEqual([
      { number: expect.any(Number), key: 'wood_top:r:top-insert', kind: 'wood_top',
        description: 'Wood Top', size: '30 x 26 1/8 x 3 1/2', notes: [] },
    ]);
  });
});

describe('ordered wood top size (FX4)', () => {
  it('prints ordered wood top dimensions with team scribe and honors zero (RP3)', () => {
    const s = { ...DEFAULT_SETTINGS, runFlex: 0 };
    const r = buildRoom({ walls: [buildWall({ id: 'w', x2: 96, thickness: 4.5, runs: [
      buildRun({ id: 'base', top: 'wood', width: 96, autoCount: false,
        anchors: { left: true, right: true }, items: [auto('C')],
        ends: { left: { type: 'none' }, right: { type: 'none' } } }),
    ] })] });
    connectWallStops(r, r.walls[0]);
    expect(row(r, 'wood_top:base', s)).toMatchObject({
      description: 'Wood Top', size: '97 x 26 1/8 x 1 1/2', notes: [],
    });
    expect(row(r, 'wood_top:base', { ...s, scribe: 0 })).toMatchObject({
      size: '96 x 25 5/8 x 1 1/2', notes: [],
    });
  });

  it('notes the left and right miters on separate wood top rows (PT2)', () => {
    const s = { ...DEFAULT_SETTINGS, runFlex: 0 };
    const wood = { top: 'wood', autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } } };
    const r = buildRoom({ walls: [buildWall({ id: 'w', x2: 96, thickness: 4.5, runs: [
      buildRun({ ...wood, id: 'base', width: 96,
        anchors: { left: true, right: true }, items: [auto('C')] }),
    ] })] });
    connectWallStops(r, r.walls[0]);
    r.walls[1].runs = [buildRun({ ...wood, id: 'return', x: 84, width: 36,
      anchors: { right: true }, items: [auto('R')] })];
    expect(row(r, 'wood_top:base', s)).toMatchObject({ size: '96 1/2 x 26 1/8 x 1 1/2', notes: ['Miter L'] });
    expect(row(r, 'wood_top:return', s)).toMatchObject({ size: '36 3/4 x 26 1/8 x 1 1/2', notes: ['Miter R'] });
    const butt = { ...s, woodTopCorner: 'butt' };
    expect(row(r, 'wood_top:base', butt).notes).toEqual([]);
    expect(row(r, 'wood_top:return', butt).notes).toEqual([]);
    const free = structuredClone(r);
    free.walls[0].runs[0].width = 90;
    free.walls[0].runs[0].anchors.right = false;
    free.walls[0].runs[0].waterfall = { right: {} };
    expect(row(free, 'wood_top:base', s).notes).toEqual(['Waterfall R', 'Miter L']);
    r.walls[2].runs = [buildRun({ ...wood, id: 'other-return', width: 36,
      anchors: { left: true }, items: [auto('O')] })];
    expect(row(r, 'wood_top:base', s).notes).toEqual(['Miter both']);
  });
});

describe('shipping inside panels (IE1)', () => {
  it('lists both sides like run-end panels with their style, thickness and notes', () => {
    for (const styleId of ['default', 'sheet']) {
      const r = room([run('run', [cabinet('a'), { id: 'gap', kind: 'void', width: 20 }, cabinet('c')], {
        width: 60, ends: {
          left: { type: 'end_panel', width: null, styleId },
          right: { type: 'end_panel', width: null, styleId },
        },
      })]);
      const before = structuredClone(r);
      for (const [key, end] of [['a:inside-right', 'run:right'], ['c:inside-left', 'run:left']]) {
        const panel = row(r, key);
        const runEnd = row(r, end);
        expect(panel).toMatchObject({ description: runEnd.description, size: runEnd.size, notes: runEnd.notes });
        expect(panel.size).toBe(`25 3/8 x 30 1/2 x ${styleId === 'sheet' ? '3/4' : '13/16'}`);
        expect(panel.description).toBe(`${styleId === 'sheet' ? 'Shop-built ' : ''}Base End Panel`);
      }
      r.reportParts = { 'c:inside-left': { vendorId: 'shop' } };
      expect(row(r, 'c:inside-left').description).toBe('Shop-built Base End Panel');
      r.reportParts = before.reportParts;
      expect(r).toEqual(before);
    }
  });
});

describe('shipping shoe shelf notes (IN13b)', () => {
  const rod = { ...newAccessory([], 'FR'), name: 'Fixed rod', reportText: 'fixed rod',
    size: { width: 'section', height: 1.25, depth: 1.25 }, lengthDeduction: 0.25,
    effects: [{ kind: 'line_bore_row' }] };
  const s = { ...settings, accessories: [rod] };
  const fixture = (interior, overrides = {}, leaf = {}) => room([run('run', [{
    id: 'cab', kind: 'cabinet', face: face('door', { hinge: 'left' }), interior, ...leaf,
  }], { width: 24, z: 0, ...overrides })], {}, {}, s);

  it('prints shoe-only base sections without nosing text', () => {
    for (const nosing of ['none', 'hardwood', 'folded']) {
      const r = fixture({ shelves: { shoe: 2 } }, {}, { shelves: { nosing } });
      expect(row(r, 'cab', s).notes).toEqual(['full top', 'fin left & right (dowel front holes)', '1/2" bottom scribe included', '2 shoe shelves', 'hl']);
    }
  });

  // §1 retains auto flat shelves above the stack: one shoe shelf leaves room for 1 as.
  // Keep the exact anchor expectation visible until the spec's conflicting case is resolved.
  it.fails('anchor 3: expects only a singular shoe shelf in the base despite the auto flat shelf', () => {
    const r = fixture({ shelves: { shoe: 1 } });
    expect(row(r, 'cab', s).notes).toEqual(['full top', '1/2" bottom scribe included', '1 shoe shelf', 'hl']);
  });

  it('prints the auto flat count before four shoe shelves in an 84-inch base', () => {
    const r = fixture({ shelves: { shoe: 4 } }, { height: 84 });
    const before = structuredClone({ r, s });
    expect(row(r, 'cab', s).notes).toEqual(['full top', 'fin left & right (dowel front holes)', '1/2" bottom scribe included', '4 as', '4 shoe shelves', 'hl']);
    expect({ r, s }).toEqual(before);
  });

  it('keeps glass material on the typed flat shelf only', () => {
    const r = fixture({ shelves: { glass: true, count: 1, shoe: 2 } });
    expect(row(r, 'cab', s).notes).toEqual(['full top', 'fin left & right (dowel front holes)', '1/2" bottom scribe included', '1 as (1/4" glass)', '2 shoe shelves', 'hl']);
  });

  it('adds third-row line bore for shoe-only sections unless line bore is manually off', () => {
    for (const [flags, notes] of [
      [{}, ['2 shoe shelves', '3rd row lb', 'fixed rod - 22 1/4"']],
      [{ lineBore: false }, ['NLB', '2 shoe shelves', 'fixed rod - 22 1/4"']],
    ]) {
      const r = fixture({ shelves: { count: 0, shoe: 2 }, accessories: [{ accessoryId: 'FR' }], ...flags },
        { cabinetTypeId: 3, height: 84 });
      expect(row(r, 'cab', s).notes).toEqual(['fin left & right (dowel front holes)', '1/2" bottom scribe included', ...notes, 'hl']);
    }
  });

  it('keeps flat and shoe shelf counts inside the named top section above a fixed shelf', () => {
    const interior = splitSection({}, 'r', 'vertical', 2);
    interior.children[0] = { shelves: { count: 2, shoe: 3 } };
    const r = fixture(interior, { cabinetTypeId: 3, height: 84 });
    expect(row(r, 'cab', s).notes).toContain('Top Sec (2 as, 3 shoe shelves)');
  });
});

describe('shipping accessory notes (IN13a)', () => {
  const rod = { ...newAccessory([], 'FR'), name: 'Fixed rod', reportText: 'fixed rod',
    size: { width: 'section', height: 1.25, depth: 1.25 }, lengthDeduction: 0.25,
    effects: [{ kind: 'line_bore_row' }] };
  const hook = { ...newAccessory([], 'HK'), name: 'Robe hook', reportText: 'robe hook',
    size: { width: 3, height: 2, depth: 3 } };
  const s = { ...settings, accessories: [rod, hook] };
  const fixture = (interior) => room([run('run', [{ id: 'cab', kind: 'cabinet',
    face: face('door', { hinge: 'left' }), interior }],
    { cabinetTypeId: 3, width: 24, height: 84, z: 0 })], {}, {}, s);

  it('puts third-row line bore immediately after shelves and prints the ordered rod length', () => {
    const r = fixture({ shelves: { count: 2 }, accessories: [{ accessoryId: 'FR' }] });
    const before = structuredClone({ r, s });
    expect(row(r, 'cab', s).notes).toEqual(['fin left & right (dowel front holes)', '1/2" bottom scribe included', '2 as', '3rd row lb', 'fixed rod - 22 1/4"', 'hl']);
    expect({ r, s }).toEqual(before);
  });

  it('prints rod quantity and length with NLB and no third row when there are no shelves', () => {
    const r = fixture({ shelves: { count: 0 }, accessories: [{ accessoryId: 'FR', qty: 2 }] });
    expect(row(r, 'cab', s).notes).toEqual(['fin left & right (dowel front holes)', '1/2" bottom scribe included', 'NLB', '2 fixed rod - 22 1/4"', 'hl']);
  });

  it('omits the third row when line bore is manually disabled', () => {
    const r = fixture({ shelves: { count: 2 }, lineBore: false, accessories: [{ accessoryId: 'FR' }] });
    expect(row(r, 'cab', s).notes).toEqual(['fin left & right (dowel front holes)', '1/2" bottom scribe included', 'NLB', '2 as', 'fixed rod - 22 1/4"', 'hl']);
  });

  it('keeps shelves, third row and rod length together inside the named top section', () => {
    const interior = splitSection({}, 'r', 'vertical', 2);
    interior.children[0] = { shelves: { count: 2 }, accessories: [{ accessoryId: 'FR' }] };
    const r = fixture(interior);
    expect(row(r, 'cab', s).notes).toContain('Top Sec (2 as, 3rd row lb, fixed rod - 22 1/4")');
    expect(row(r, 'cab', s).notes.filter((note) => note.includes('3rd row lb'))).toHaveLength(1);
  });

  it('prints a placed hook without length or position', () => {
    const r = fixture({ shelves: { count: 2 }, accessories: [{ accessoryId: 'HK', fromBottom: 60 }] });
    expect(row(r, 'cab', s).notes).toEqual(['fin left & right (dowel front holes)', '1/2" bottom scribe included', '2 as', 'robe hook', 'hl']);
  });
});

describe('shipping cabinet back notch notes (IN4c)', () => {
  const notchedDrawers = { ...drawers, children: drawers.children.map((front, index) =>
    index === 0 ? { ...front, drawerBox: { depth: 21 } } : front) };
  const fixture = (leaf = {}, overrides = {}, s = settings) => room([
    run('run', [{ ...cabinet(), face: notchedDrawers, ...leaf }], { depth: 22.5, ...overrides }),
  ], {}, {}, s);
  const notches = (r, s = settings) => row(r, 'cab', s).notes
    .filter((note) => note.startsWith('notch back for slides'));

  it('prints the quarter-inch notch after drawer rule notes', () => {
    const r = fixture({}, { width: 42 });
    const data = shelfModel.wallInteriorData(r, r.walls[0], 'front', settings);
    expect(data.boxes.get('cab').boxes[0]).toMatchObject({
      depth: 21, slideLength: 21, interiorDepth: 21.5, notch: 0.25,
    });
    expect(notches(r)).toEqual(['notch back for slides (1/4")']);
    expect(row(r).notes.slice(-2)).toEqual(['drawer stabilizers', 'notch back for slides (1/4")']);
  });

  it('prints one largest notch across drawer boxes and roll-outs', () => {
    const slide = { ...settings.slides[0], id: 'extra-clearance', backClearance: 1.25 };
    const s = { ...settings, slides: [...settings.slides, slide] };
    const r = fixture({
      face: { direction: 'vertical', size: null, children: [
        notchedDrawers.children[0], face('door', { hinge: 'left' }),
      ] },
      interior: { rollouts: { count: 2, items: [{ depth: 21, slideId: slide.id }, {}] } },
    }, {}, s);
    const data = shelfModel.wallInteriorData(r, r.walls[0], 'front', s);
    expect(data.boxes.get('cab').boxes[0].notch).toBe(0.25);
    expect(data.rollouts.get('cab').get('r').rollouts.map(({ notch }) => notch)).toEqual([0.75, null]);
    expect(notches(r, s)).toEqual(['notch back for slides (3/4")']);
    const header = reportHeader({ room: r, settings: s });
    const before = proBoxOrder(r, s, header);
    shippingList(r, s);
    expect(proBoxOrder(r, s, header)).toEqual(before);
    expect(before.lines.every(({ instructions }) => !instructions.includes('notch back for slides'))).toBe(true);
    expect(notches(fixture({ face: face('door', { hinge: 'left' }),
      interior: { rollouts: { count: 1, items: [{ depth: 21 }] } } })))
      .toEqual(['notch back for slides (1/4")']);
  });

  it('places the sink plumbing and stabilizer rules before the back notch', () => {
    expect(row(fixture({ purpose: 'sink' }, { width: 42 })).notes.slice(-3)).toEqual([
      'notch drw around plumbing', 'drawer stabilizers', 'notch back for slides (1/4")',
    ]);
  });

  it('omits the note without notches and preserves the ProBox order', () => {
    const r = fixture({ face: { direction: 'vertical', size: null, children: [
      face('drawer_front', { size: 5.875 }), face('door', { hinge: 'left' }),
    ] }, interior: { rollouts: { count: 1 } } });
    const header = reportHeader({ room: r, settings });
    const before = proBoxOrder(r, settings, header);
    const original = structuredClone(r);
    expect(notches(r)).toEqual([]);
    expect(notches(fixture({ face: face('door', { hinge: 'left' }) }))).toEqual([]);
    expect(proBoxOrder(r, settings, header)).toEqual(before);
    expect(r).toEqual(original);
  });
});

describe('drawer accessory tags (IN12c)', () => {
  const cu = { ...newAccessory([], 'CU'), name: 'Charging unit', reportText: 'charging unit',
    attachesTo: 'drawer_box', effects: [{ kind: 'clear_behind', inches: 2 }] };
  const knife = { ...newAccessory([], 'KN'), name: 'Knife insert', reportText: '',
    attachesTo: 'drawer_box', effects: [{ kind: 'max_height', inches: 4.25 }] };
  // Match the model anchors' 1/8-inch Euro top reveal.
  const s = { ...settings, stoneTopReveal: 0.125, drawerSlideId: 'blum-562h', accessories: [cu, knife] };
  const fixture = (items, drawerSlideId, library = s) => {
    const fronts = structuredClone(drawers);
    items.forEach((accessories, index) => {
      if (accessories.length) fronts.children[index].drawerBox = { accessories };
    });
    return room([run('run', [{ ...cabinet(), face: fronts, ...(drawerSlideId ? { drawerSlideId } : {}) }])],
      {}, {}, library);
  };

  it.each([
    [1, undefined, 'DF\'s (1 - 5 7/8" (charging unit), 2 - 12 1/16", 21" drws)'],
    [2, 'accuride-3832', 'DF\'s (1 - 5 7/8" (Accuride 3832, 20" deep, charging unit), 2 - 12 1/16" (Accuride 3832), 22" drws)'],
  ])('anchor %i: appends the charging text after slide and depth', (_anchor, slideId, expected) => {
    const r = fixture([[{ accessoryId: 'CU' }], [], []], slideId);
    const before = structuredClone({ r, s });
    expect(row(r, 'cab', s).notes).toEqual(['full top', 'fin left & right (dowel front holes)', expected]);
    expect({ r, s }).toEqual(before);
  });

  it('groups equal quantity tags and uses the name when report text is empty', () => {
    const r = fixture([[], [{ accessoryId: 'KN', qty: 2 }], [{ accessoryId: 'KN', qty: 2 }]]);
    expect(row(r, 'cab', s).notes)
      .toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 2 - 12 1/16" (2 Knife insert), 21" drws)']);
  });

  it('omits missing and wrong-place items and keeps counted items in stored order', () => {
    const section = { ...newAccessory([], 'section'), name: 'Section only' };
    const library = { ...s, accessories: [...s.accessories, section] };
    const missing = [{ accessoryId: 'gone' }];
    const wrong = [{ accessoryId: 'section' }];
    const plain = row(fixture([[], [], []], undefined, library), 'cab', library).notes;
    for (const items of [missing, wrong, [...missing, ...wrong]]) {
      expect(row(fixture([items, [], []], undefined, library), 'cab', library).notes).toEqual(plain);
    }
    const r = fixture([[...missing, { accessoryId: 'KN', qty: 2 }, ...wrong, { accessoryId: 'CU' }], [], []],
      undefined, library);
    expect(row(r, 'cab', library).notes).toEqual([
      'full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8" (2 Knife insert, charging unit), 2 - 12 1/16", 21" drws)',
    ]);
  });
});

describe('shipping accessory notes (IN12b)', () => {
  it('prints NLB then the Susan report text in a single-section 24-inch base', () => {
    const susan = { ...newAccessory([], 'susan'), name: 'Susan', reportText: '6472-28 lazy susan', wholeSection: true };
    const s = { ...settings, accessories: [susan] };
    const r = room([run('run', [{ id: 'cab', kind: 'cabinet', face: face('door', { hinge: 'left' }),
      interior: { accessories: [{ accessoryId: 'susan' }] } }], { width: 24 })], {}, {}, s);
    const data = shelfModel.wallInteriorData(r, r.walls[0], 'front', s);
    expect(row(r, 'cab', s).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'NLB', '6472-28 lazy susan', 'hl']);
    expect(row(r, 'cab', s).notes.slice(2, -1)).toEqual(['NLB', '6472-28 lazy susan']);
    expect(data.shelves.get('cab').get('r').count).toBe(0);
  });

  it('prints tall section shelves, then roll-outs, then accessory quantity and fallback name', () => {
    const tray = { ...newAccessory([], 'tray'), name: 'Tray dividers' };
    const s = { ...settings, accessories: [tray] };
    for (const count of [0, 2]) {
      const interior = splitSection({}, 'r', 'vertical', 2);
      interior.children[0] = { shelves: { count: 2 }, accessories: [{ accessoryId: 'tray', qty: 2 }],
        ...(count ? { rollouts: { count } } : {}) };
      const r = room([run('run', [{ id: 'cab', kind: 'cabinet', face: face('door', { hinge: 'left' }), interior }],
        { cabinetTypeId: 3, width: 24, height: 84, z: 0 })], {}, {}, s);
      const data = shelfModel.wallInteriorData(r, r.walls[0], 'front', s);
      expect(data.interiors.get('cab').dividers).toHaveLength(1);
      const rolloutText = count ? `, 2 ro - ${formatInch(data.rollouts.get('cab').get('r.0').rollouts[0].depth)}` : '';
      expect(row(r, 'cab', s).notes).toContain(`Top Sec (2 as${rolloutText}, 2 Tray dividers)`);
    }
  });
});

describe('interior shipping notes (IN10)', () => {
  const fixture = (leaf = {}, overrides = {}, s = settings) => room([
    run('run', [{ id: 'cab', kind: 'cabinet', face: face('door', { hinge: 'left' }), ...leaf }],
      { width: 24, ...overrides }),
  ], {}, {}, s);

  it('prints one combined physical section for shelves above zone-separated roll-outs (IN15b)', () => {
    const r = fixture({ interior: {
      direction: 'vertical', dividers: [{ kind: 'zone' }], children: [
        { shelves: { count: 2 } },
        { shelves: { count: 0 }, rollouts: { count: 2, items: [{ depth: 18 }, { depth: 18 }] } },
      ],
    } }, { cabinetTypeId: 3, height: 84 });
    const before = structuredClone(r);
    expect(row(r).notes).toEqual(['fin left & right (dowel front holes)', '2 as', '2 ro - 18"', 'hl']);
    expect(r).toEqual(before);
  });

  it('puts one adjustable shelf between the full top and left hinge', () => {
    expect(row(fixture()).notes).toEqual(['full top', 'fin left & right (dowel front holes)', '1 as', 'hl']);
  });

  it('adds the common drawer depth without automatic section flags', () => {
    expect(row(fixture({ face: drawers }, { width: 18 })).notes)
      .toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 2 - 12", 21" drws)']);
  });

  it('keeps the shelf below the single drawer and prints singular depth', () => {
    expect(row(fixture({ face: { direction: 'vertical', size: null,
      children: [face('drawer_front', { size: 5.875 }), face('door', { hinge: 'left' })] } })).notes)
      .toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 21" drw)', '1 as', 'hl']);
  });

  it('puts the automatic partition before its left and right sections', () => {
    expect(row(fixture({ face: face('pair_door') }, { width: 42 })).notes)
      .toEqual(['full top', 'fin left & right (dowel front holes)', 'pt 21" oc from L', 'Left Sec (1 as)', 'Right Sec (1 as)']);
  });

  it('groups the sink pair roll-outs and keeps its automatic NLB', () => {
    expect(row(fixture({ purpose: 'sink', face: face('pair_door'), interior: { rollouts: { count: 2 } } },
      { width: 36 })).notes).toEqual(['fin left & right (dowel front holes)', 'NLB', '2 ro - 18"']);
  });

  it('tags a cabinet-picked roll-out relative to the room slide', () => {
    expect(row(fixture({ drawerSlideId: 'accuride-3832', interior: { rollouts: { count: 1 } } })).notes)
      .toEqual(['full top', 'fin left & right (dowel front holes)', '1 as', '1 ro - 22" (Accuride 3832)', 'hl']);
  });

  it('prints resolved tall shelf positions and section counts in Euro and face frame', () => {
    for (const cabinetStyleId of [13, 14]) {
      const r = fixture({ face: { direction: 'vertical', size: null,
        children: [face('door', { hinge: 'left' }), face('door', { hinge: 'left' })] } },
      { cabinetTypeId: 3, height: 84, z: 0, style: { cabinetStyleId } });
      const data = shelfModel.wallInteriorData(r, r.walls[0], 'front', settings);
      const interior = data.interiors.get('cab');
      expect(interior.dividers).toHaveLength(1);
      const banding = cabinetStyleId === 14 ? ', no banding' : '';
      expect(row(r).notes).toEqual([
        ...(cabinetStyleId === 14 ? ['INSET FACE FRAME BOX'] : []),
        'fin left & right (dowel front holes)',
        ...(cabinetStyleId === 14 ? ['deck up 1 1/8" (with supports)'] : []),
        '1/2" bottom scribe included',
        `fs up ${formatInch(interior.dividers[0].fromBottom)} oc${banding}`,
        `Top Sec (${data.shelves.get('cab').get('r.0').count} as)`,
        `Btm Sec (${data.shelves.get('cab').get('r.1').count} as)`, 'hl',
      ]);
    }
  });

  it('shares one interior data pass per wall face across cabinets and runs', () => {
    const r = room([
      run('front', [cabinet(), cabinet('second')], { width: 36 }),
      run('another', [cabinet('third')], { x: 72 }),
      run('back', [cabinet('back-cab')], { wallSide: 'back' }),
    ]);
    const spy = vi.spyOn(shelfModel, 'wallInteriorData');
    try {
      shippingList(r, settings);
      expect(spy.mock.calls.map((args) => [args[1].id, args[2]]))
        .toEqual([['wall', 'front'], ['wall', 'back']]);
    } finally {
      spy.mockRestore();
    }
  });

  it('omits interior notes when the cabinet has no interior entry', () => {
    const resolve = shelfModel.wallInteriorData;
    const spy = vi.spyOn(shelfModel, 'wallInteriorData').mockImplementation((...args) => ({
      ...resolve(...args), interiors: new Map(),
    }));
    try {
      expect(row(fixture()).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'hl']);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('ROT rows and cabinet rule notes (IN6)', () => {
  const pullout = (drawerBox) => face('door', { action: 'pullout', ...(drawerBox ? { drawerBox } : {}) });
  const trash = (width = 18, drawerBox) => ({ id: 'T', kind: 'cabinet', width, purpose: 'trash',
    face: { direction: 'vertical', size: null,
      children: [face('drawer_front', { size: 5.875 }), pullout(drawerBox)] } });
  const fixture = (t = trash()) => room([run('run', [
    { ...cabinet('A'), width: 18 }, t, { id: 'B', kind: 'cabinet', face: face('door') },
  ], { width: 72 })]);

  it('ships the ROT and outside-sized lid after the trash cabinet', () => {
    const r = fixture();
    const before = structuredClone(r);
    const rows = shippingList(r, settings).rows;
    expect(rows.find(({ number }) => number === 3)).toEqual({
      number: 3, key: 'T:rot:r.1', kind: 'rot', description: 'ROT Drawer Box',
      size: formatSize(16, 15.125, 22), notes: ['bottom up 1 3/4"'],
    });
    expect(rows.find(({ number }) => number === 4)).toEqual({
      number: 4, key: 'T:lid:r.1', kind: 'trash_lid', description: 'Trash Lid',
      size: formatSize(16, 22, 0.75), notes: [],
    });
    expect(rows.find(({ key }) => key === 'T').notes)
      .toEqual(['full top', 'DF\'s (1 - 5 7/8", 21" drw)', 'pull-out']);
    expect(r).toEqual(before);
  });

  it('uses the narrow depth row and tags a box slide that differs from the room', () => {
    const narrow = shippingList(fixture(trash(15)), settings).rows.find(({ kind }) => kind === 'rot');
    expect(narrow).toMatchObject({ size: '13 x 15 1/8 x 21', notes: [] });
    const r = fixture(trash(18, { slideId: 'accuride-3832' }));
    expect(row(r, 'T:rot:r.1')).toMatchObject({
      size: '15 1/2 x 15 1/8 x 22', notes: ['bottom up 1 3/4"', 'Accuride 3832'],
    });
    expect(row(r, 'T:lid:r.1')).toMatchObject({ size: '15 1/2 x 22 x 3/4', notes: [] });
    expect(row(r, 'T:lid:r.1', { ...settings, sheetThickness: 0.6875 }).size)
      .toBe('15 5/8 x 22 x 11/16');
  });

  it('places sink and stabilizer notes immediately after the drawer front note', () => {
    // The model anchors use 1/8-inch Euro reveals, including the top.
    const s = { ...settings, stoneTopReveal: 0.125 };
    const r = room([run('run', [{ ...cabinet('A'), purpose: 'sink' }])], {}, {}, s);
    expect(row(r, 'A', s).notes).toEqual([
      'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 2 - 12 1/16", 18" drws)', 'notch drw around plumbing',
    ]);
    const wide = room([run('run', [cabinet('A')], { width: 42 })], {}, {}, s);
    expect(row(wide, 'A', s).notes).toEqual([
      'full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 2 - 12 1/16", 21" drws)', 'drawer stabilizers',
    ]);
    const both = room([run('run', [{ ...cabinet('A'), purpose: 'sink' }], { width: 42 })]);
    expect(row(both, 'A').notes.slice(-2)).toEqual(['notch drw around plumbing', 'drawer stabilizers']);
  });

  it('retains the drawer front slide tag when a file rule picks the slide', () => {
    const s = { ...settings, stoneTopReveal: 0.125 };
    const r = room([run('run', [{ ...cabinet(), purpose: 'file', face: {
      direction: 'vertical', size: null,
      children: [face('drawer_front', { size: 5.875 }), face('drawer_front')],
    } }])], {}, {}, s);
    expect(row(r, 'cab', s).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 1 - 24 1/4" (Accuride 3832, 22" deep), 21" drws)']);
  });

  it('shares the wall-face cache and looks up each nested ROT path on both faces', () => {
    const pair = { ...trash(), width: null, face: { direction: 'horizontal', size: null,
      children: [pullout({ height: 10.25, depth: 18 }), pullout({ height: 12.125, depth: 21 })] } };
    const r = room([
      run('front', [pair], { width: 36 }),
      run('back', [{ ...trash(), id: 'back-T' }], { wallSide: 'back' }),
    ]);
    const spy = vi.spyOn(drawerBoxModel, 'wallDrawerBoxes');
    try {
      const rows = shippingList(r, settings).rows;
      expect(rows.find(({ key }) => key === 'T:rot:r.0').size).toBe('34 x 10 1/4 x 18');
      expect(rows.find(({ key }) => key === 'T:rot:r.1').size).toBe('34 x 12 1/8 x 21');
      expect(rows.find(({ key }) => key === 'back-T:rot:r.1').size).toBe('16 x 15 1/8 x 22');
      expect(spy.mock.calls.map((args) => [args[1].id, args[2]]))
        .toEqual([['wall', 'front'], ['wall', 'back']]);
    } finally {
      spy.mockRestore();
    }
  });

  it('keeps overrides and free text, and leaves both sizes blank without a sized box', () => {
    const r = fixture();
    r.reportParts = {
      'T:rot:r.1': { name: ' Custom ROT ', note: ' check fit ', vendorId: 'shop' },
      'T:lid:r.1': { vendorId: 'shop', note: ' lid note ' },
    };
    expect(row(r, 'T:rot:r.1')).toMatchObject({
      description: 'Custom ROT', notes: ['bottom up 1 3/4"', 'check fit'],
    });
    expect(row(r, 'T:lid:r.1')).toMatchObject({ description: 'Shop-built Trash Lid', notes: ['lid note'] });
    delete r.reportParts['T:rot:r.1'].name;
    expect(row(r, 'T:rot:r.1').description).toBe('Shop-built ROT Drawer Box');
    for (const height of [1, 3.5]) {
      const tiny = room([run('run', [{ ...trash(), face: pullout() }], { height })]);
      expect(shippingList(tiny, settings).rows.filter(({ kind }) => ['rot', 'trash_lid'].includes(kind))
        .map(({ size }) => size)).toEqual(['', '']);
    }
  });
});

describe('shipping slide tags (IN5)', () => {
  const picked = () => ({ ...cabinet(), face: { ...drawers, children: [
    face('drawer_front', { size: 5.875 }), face('drawer_front'),
    face('drawer_front', { drawerBox: { slideId: 'accuride-3832' } }),
  ] } });

  it('keeps the room slide untagged and splits a picked bottom box', () => {
    expect(row(room()).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 2 - 12", 21" drws)']);
    const r = room([run('run', [picked()])]);
    const before = structuredClone(r);
    expect(row(r).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 1 - 12", 1 - 12" (Accuride 3832, 22" deep), 21" drws)']);
    expect(r).toEqual(before);
  });

  it('tags every cabinet-picked front relative to the room slide', () => {
    const r = room([run('run', [{ ...cabinet(), face: structuredClone(drawers), drawerSlideId: 'accuride-3832' }])]);
    expect(row(r).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8" (Accuride 3832), 2 - 12" (Accuride 3832), 22" drws)']);
    r.walls[0].runs[0].grid.cells[0].node.face.children[2].drawerBox = { slideId: 'blum-562h' };
    expect(row(r).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8" (Accuride 3832), 1 - 12" (Accuride 3832), 1 - 12" (21" deep), 22" drws)']);
  });

  it('uses the resolved room slide and current library name', () => {
    const s = { ...settings, drawerSlideId: 'accuride-3832' };
    expect(row(room(undefined, {}, {}, s), 'cab', s).notes)
      .toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 2 - 12", 22" drws)']);
    const renamed = { ...settings, slides: settings.slides.map((slide) =>
      slide.id === 'accuride-3832' ? { ...slide, name: 'Accuride' } : slide) };
    expect(row(room([run('run', [picked()])], {}, {}, renamed), 'cab', renamed).notes)
      .toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 1 - 12", 1 - 12" (Accuride, 22" deep), 21" drws)']);
    const missing = { ...settings, drawerSlideId: 'missing-slide' };
    expect(row(room(), 'cab', missing).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 2 - 12", 21" drws)']);
  });

  it('groups rounded heights and tags by first top-down, left-right appearance', () => {
    const faces = [
      face('drawer_front', { path: 'bottom', height: 6.001, x: 0, z: 0 }),
      face('drawer_front', { path: 'right', height: 6, x: 10, z: 10 }),
      face('drawer_front', { path: 'left', height: 6, x: 0, z: 10 }),
      face('false_front', { path: 'false', height: 6, z: 30 }),
    ];
    const names = new Map([['left', 'Accuride 3832'], ['bottom', 'Accuride 3832']]);
    const before = structuredClone({ faces, names });
    expect(drawerFrontNote(faces, names)).toBe('DF\'s (2 - 6" (Accuride 3832), 1 - 6")');
    expect({ faces, names }).toEqual(before);
  });

  it('resolves boxes once per wall face across cabinets and runs', () => {
    const r = room([
      run('front', [picked(), cabinet('second')], { width: 36 }),
      run('another', [cabinet('third')], { x: 72 }),
      run('back', [{ ...picked(), id: 'back-cab' }], { wallSide: 'back' }),
    ]);
    const spy = vi.spyOn(drawerBoxModel, 'wallDrawerBoxes');
    try {
      const rows = shippingList(r, settings).rows;
      expect(rows.find(({ key }) => key === 'back-cab').notes)
        .toEqual(['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 1 - 12", 1 - 12" (Accuride 3832, 22" deep), 21" drws)']);
      expect(spy.mock.calls.map((args) => [args[1].id, args[2]]))
        .toEqual([['wall', 'front'], ['wall', 'back']]);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('face frame reasons (RP2.4)', () => {
  const flat = { ...settings, defaultStyle: { ...settings.defaultStyle, cabinetStyleId: 14 } };
  const door = (id, extra = {}) => ({ id, kind: 'cabinet', face: face('door'), ...extra });
  const notes = (r, s = flat, shop = s) => shippingList(r, s, shop).rows
    .filter(({ kind }) => kind === 'frame').map(({ notes }) => notes);

  it.each([
    ['D1', 14, ['1 9/16" left stile (mitered to 13/16" end panel)']],
    ['D2', 15, ['beaded face frame - 1 3/4" stiles & rails']],
  ])('explains a mitered run end panel (%s)', (_anchor, cabinetStyleId, expected) => {
    const s = { ...flat,
      defaultStyle: { ...flat.defaultStyle, cabinetStyleId } };
    const r = room([run('run', [door('a')], { ends: ends('end_panel') })], {}, {}, s);
    expect(notes(r, s)).toEqual([expected]);
  });

  it('explains a folded flex filler at a wall (D3)', () => {
    const r = room([run('run', [door('a', { width: 45 })], {
      x: 0, width: 48, anchors: { left: true, right: false },
      ends: { ...ends(), left: { type: 'filler', width: null } },
    })], {}, {}, flat);
    const wall = resolveWall(r, r.walls[0], 'front');
    const scene = runScene(r, wall, wall.runs[0], flat);
    const filler = scene.cells.pieces.find(({ kind }) => kind === 'filler');
    expect(notes(r)).toEqual([[`${formatInch(filler.width + 0.75)} left stile (filler)`]]);
  });

  it('prefers corner lap to filler when a face frame laps a Euro run (D4)', () => {
    const makeRun = (id) => run(id, [door(`${id}-cab`, { width: 45 })], {
      x: 0, width: 48, anchors: { left: true, right: true },
      ends: { left: { type: 'filler', width: null }, right: { type: 'filler', width: null } },
    });
    const a = makeRun('a');
    a.style = { cabinetStyleId: 14 };
    const b = makeRun('b');
    const r = syncRoom({ id: 'room', profile: { ...settings.defaultProfile }, walls: [
      { id: 'A', x1: 0, y1: 0, x2: 84.875, y2: 0, height: 96, thickness: 4.5,
        connections: { end: { wallId: 'B', endpoint: 'start' } },
        profile: {}, openings: [], runs: [a] },
      { id: 'B', x1: 84.875, y1: 0, x2: 84.875, y2: 120.875, height: 96, thickness: 4.5,
        connections: { start: { wallId: 'A', endpoint: 'end' } },
        profile: {}, openings: [], runs: [b] },
    ] }, settings);
    expect(notes(r, settings)).toHaveLength(1);
    expect(notes(r, settings)[0]).toContainEqual(expect.stringMatching(/right stile \(corner lap\)$/));
    expect(notes(r, settings)[0]).not.toContainEqual(expect.stringMatching(/right stile \(filler\)$/));
  });

  it('explains a half-inch gap between flat boxes (D5)', () => {
    const r = room([run('run', [door('a', { gap: 0.5 }), door('b')])], {}, {}, flat);
    expect(notes(r)).toEqual([['2" stile @ #1/#2 (1/2" spacer)']]);
  });

  it('explains an upper bottom rail covering a light rail (D6)', () => {
    const r = room([run('run', [door('a')], { cabinetTypeId: 2, z: 54, depth: 12,
      bottom: [{ id: 'light', kind: 'light_rail', height: 1.5, doors: 'cover' }],
    })], {}, {}, flat);
    expect(notes(r)).toEqual([['2 1/4" bottom rail (light rail behind)']]);
  });

  it('leaves typed reveals without reasons (D7 / C6)', () => {
    const r = room([run('run', [door('a', { reveals: { left: 2.0625 } }), door('b')])], {}, {}, flat);
    expect(notes(r)).toEqual([['2 13/16" left stile']]);
  });

  it('uses the correct wall panel endpoint and style thickness on front and back views', () => {
    const r = room(['front', 'back'].map((wallSide) => run(wallSide, [door(`${wallSide}-cab`)], {
      x: 0, width: 48, wallSide, anchors: { left: true, right: true },
    })), {}, { x2: 48, thickness: 0,
      endPanels: { start: { width: null, styleId: 'thick' }, end: { width: null } },
    }, flat);
    r.doorStyles = [{ ...DEFAULT_DOOR_STYLE, id: 'thick', thickness: 1 }];
    expect(notes(syncRoom(r, flat))).toEqual([
      ['1 3/4" left stile (mitered to 1" end panel)', '1 9/16" right stile (mitered to 13/16" end panel)'],
      ['1 9/16" left stile (mitered to 13/16" end panel)', '1 3/4" right stile (mitered to 1" end panel)'],
    ]);
  });

  it('subtracts the beaded seam gap and ignores gaps equal to the run standard', () => {
    const s = { ...flat, defaultStyle: { ...flat.defaultStyle, cabinetStyleId: 15 } };
    const beaded = 'beaded face frame - 1 3/4" outer stiles & rails, 2" interior stiles & rails';
    const fixture = (gap) => room([run('run', [door('a', { gap }), door('b')])], {}, {}, s);
    expect(notes(fixture(1), s)).toEqual([[beaded, '2 1/2" stile @ #1/#2 (1/2" spacer)']]);
    expect(notes(fixture(0.5), s)).toEqual([[beaded]]);
    const standard = { ...s, insetFrame: { ...s.insetFrame, stile: 1 } };
    expect(notes(fixture(1), s, standard)).toEqual([[
      'beaded face frame - 2 1/4" outer stiles & rails, 2 1/2" interior stiles & rails',
      '1 3/4" left stile', '1 3/4" right stile']]);
  });

  it('joins only the leading covered bottom part labels', () => {
    const r = room([run('run', [door('a')], { cabinetTypeId: 2, z: 54, depth: 12,
      bottom: [
        { id: 'light', kind: 'light_rail', height: 1.5, doors: 'cover' },
        { id: 'panel', kind: 'panel', height: 0.75, doors: 'flush' },
        { id: 'cap', kind: 'bottom_cap', height: 1, doors: 'visible' },
      ],
    })], {}, {}, flat);
    expect(notes(r)).toEqual([['3" bottom rail (light rail & panel behind)']]);
  });
});

describe('shipping face frame notes (RP2.4)', () => {
  function fixture(insetFrame = {}, cabinetStyleId = 14, reveals = []) {
    const s = { ...settings, insetFrame: { ...settings.insetFrame, ...insetFrame },
      defaultStyle: { ...settings.defaultStyle, cabinetStyleId } };
    const r = room([run('run', ['a', 'b'].map((id, index) => ({
      id, kind: 'cabinet', face: face('door', { hinge: 'left' }), reveals: reveals[index],
    })))], { settingsOverrides: { insetFrame } }, {}, s);
    return { r, s };
  }

  it.each([
    ['C1', {}, 14, [], false, []],
    ['C2', { stile: 1 }, 14, [], false, ['2" stiles, 1 1/2" rails']],
    ['C3', { stile: 1, rail: 2 }, 14, [], false, ['2" stiles & rails']],
    ['C4', {}, 15, [], false, ['beaded face frame - 1 3/4" outer stiles & rails, 2" interior stiles & rails']],
    ['C5', { stile: 1 }, 14, [], true, []],
    ['C6', {}, 14, [{ left: 2.0625 }], false, ['2 13/16" left stile']],
    ['C7', {}, 14, [{ right: 1 }, { left: 1 }], false, ['2" stile @ #1/#2']],
    ['C8', {}, 14, [{ right: 1 }, { left: 1 }], false, ['2" stile @ #1/#2', 'glue up']],
  ])('prints the frame row notes for %s', (anchor, insetFrame, style, reveals, sameShop, expected) => {
    const { r, s } = fixture(insetFrame, style, reveals);
    const frame = partNumbers(r, s).parts.find(({ kind }) => kind === 'frame');
    if (anchor === 'C8') r.reportParts = { [frame.key]: { note: 'glue up' } };
    const result = shippingList(r, s, sameShop ? s : settings);
    expect(result.rows.filter(({ kind }) => kind === 'cabinet').map(({ number }) => number)).toEqual([1, 2]);
    expect(result.rows.find(({ kind }) => kind === 'frame')).toMatchObject({ number: 3, notes: expected });
  });

  it('uses room settings as the standards when shop settings are omitted', () => {
    const { r, s } = fixture({ stile: 1 });
    expect(shippingList(r, s).rows.find(({ kind }) => kind === 'frame').notes).toEqual([]);
  });

  it('uses the shipping row part-number overrides for member locations', () => {
    const { r, s } = fixture({}, 14, [{ right: 1 }, { left: 1 }]);
    r.partNumberOverrides = { a: 8, b: 5 };
    expect(shippingList(r, s, settings).rows.find(({ kind }) => kind === 'frame').notes)
      .toEqual(['2" stile @ #5/#8']);
  });

  it('preserves free text without frame notes when members cannot be cut apart', () => {
    const { r, s } = fixture({}, 15);
    const frame = partNumbers(r, s).parts.find(({ kind }) => kind === 'frame');
    r.reportParts = { [frame.key]: { note: 'glue up' } };
    const spy = vi.spyOn(frameModel, 'frameMembers').mockReturnValue(null);
    try {
      expect(shippingList(r, s, settings).rows.find(({ kind }) => kind === 'frame').notes).toEqual(['glue up']);
    } finally {
      spy.mockRestore();
    }
  });
});

describe('ordered filler depths (FL1)', () => {
  const endRun = (overrides = {}) => run('run', undefined, {
    width: 19.625, ends: { ...ends(), left: { type: 'filler', width: 1.625 } }, ...overrides,
  });

  it('keeps the standard filler depth beside one-inch doors (P2)', () => {
    const r = room([endRun({ doorStyleId: 'thick' })], { doorStyles: [
      { ...DEFAULT_DOOR_STYLE, id: 'thick', thickness: 1 },
    ] });
    expect(r.walls[0].runs[0]._doorThickness).toBe(1);
    expect(row(r, 'run:left').size).toBe('1 5/8 x 30 1/2 x 3 3/16');
  });

  it('uses MDF face thickness when every door and drawer front is MDF core (P3)', () => {
    const r = room([endRun({ doorStyleId: 'mdf' })], { doorStyles: [
      { ...DEFAULT_DOOR_STYLE, id: 'mdf', designId: 'slab-mdf', thickness: 0.75 },
    ] });
    expect(r.walls[0].runs[0]._doorThickness).toBe(0.75);
    expect(row(r, 'run:left').size).toBe('1 5/8 x 30 1/2 x 3 1/8');
  });

  it('uses a stored four-inch return (P6) and omits the tongue deduction for a typed zero', () => {
    const r = room([endRun({ endFiller: { left: { returnDepth: 4 } } })]);
    expect(row(r, 'run:left').size).toBe('1 5/8 x 30 1/2 x 4 11/16');
    r.walls[0].runs[0].endFiller.left.returnDepth = 0;
    expect(row(r, 'run:left').size).toBe('1 5/8 x 30 1/2 x 13/16');
  });

  it('uses the configured face thickness (P10) and tongue depth for ordinary and T-fillers', () => {
    const s = { ...settings, fillerThickness: 0.75 };
    const r = room([endRun()], {}, {}, s);
    expect(row(r, 'run:left', s).size).toBe('1 5/8 x 30 1/2 x 3 1/8');
    const tongue = { ...s, fillerReturnTongue: 0.25 };
    expect(row(r, 'run:left', tongue).size).toBe('1 5/8 x 30 1/2 x 3');
    const tees = room([run('run', [cabinet('a'), cabinet('b')], { width: 40, tFiller: 'seams' })], {}, {}, tongue);
    expect(row(tees, 'tee:a|b', tongue).size).toBe('1 1/2 x 30 1/2 x 3 1/16');
  });
});

describe('shipping hinge notes (HP1)', () => {
  it('keeps a left swing note and omits plain pairs', () => {
    expect(hingeNote([face('door', { hinge: 'left' })])).toBe('hl');
    expect(hingeNote(['left', 'right'].map((half) => face('pair_door', { path: 'r', half })))).toBeNull();
  });

  it('spells out vertical hinges and orders mixed notes top-down', () => {
    expect(hingeNote([face('door', { hinge: 'top' })])).toBe('hinge top');
    expect(hingeNote([face('door', { hinge: 'bottom' })])).toBe('hinge bottom');
    const faces = [face('door', { z: 0, height: 10, hinge: 'left' }),
      face('door', { z: 10, height: 10, hinge: 'top' })];
    const before = structuredClone(faces);
    expect(hingeNote(faces)).toBe('hinge top, hl');
    expect(faces).toEqual(before);
  });

  it('names flipper and pocket actions with their side hinges', () => {
    expect(hingeNote([face('door', { action: 'flipper', hinge: 'right' })])).toBe('flipper door hr');
    expect(hingeNote([face('door', { action: 'flipper', hinge: 'left' })])).toBe('flipper door hl');
    expect(hingeNote([face('door', { action: 'pocket', hinge: 'left' })])).toBe('pocket door hl');
    expect(hingeNote([face('door', { action: 'pocket', hinge: 'right' })])).toBe('pocket door hr');
  });

  it('notes each action pair once by path in face order', () => {
    const pair = (action, path, x) => ['right', 'left'].map((half) => face('pair_door', {
      action, path, half, x: x + (half === 'right' ? 10 : 0), z: 0, height: 10,
    }));
    const flipper = pair('flipper', 'r.0', 0);
    expect(hingeNote(flipper)).toBe('flipper doors');
    expect(hingeNote(pair('pocket', 'r.1', 20))).toBe('pocket doors');
    expect(hingeNote(pair('sliding', 'r.2', 40))).toBe('sliding doors');
    expect(hingeNote([...pair('sliding', 'r.2', 40), ...pair('pocket', 'r.1', 20), ...flipper,
      ...pair('flipper', 'r.3', 60)]))
      .toBe('flipper doors, pocket doors, sliding doors, flipper doors');
  });

  it('notes a pull-out above drawer fronts without a hinge', () => {
    expect(hingeNote([face('drawer_front', { z: 0, height: 10 }),
      face('drawer_front', { z: 10, height: 10 }), face('door', { action: 'pullout', z: 20, height: 10 })]))
      .toBe('pull-out');
    const r = room([run('run', [{ ...cabinet(), face: { direction: 'vertical', size: null,
      children: [face('door', { action: 'pullout', size: 10 }), face('drawer_front'), face('drawer_front')] } }])]);
    expect(row(r).notes).toContain('pull-out');
  });

  it('collapses repeated sliding notes and passes pair actions into report rows', () => {
    expect(hingeNote([face('door', { action: 'sliding' }), face('door', { action: 'sliding' })]))
      .toBe('sliding door');
    const r = room([run('run', [{ ...cabinet(), face: face('pair_door', { action: 'flipper' }) }])]);
    expect(row(r).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'NLB, NPH (No Doors)', 'flipper doors']);
  });
});

describe('box construction notes (IN1b)', () => {
  const fixture = (leaf = {}, runOverrides = {}, wallOverrides = {}, roomOverrides = {}) => room([
    run('run', [{ ...cabinet(), face: face('open'), ...leaf }], runOverrides),
  ], roomOverrides, wallOverrides);

  it('prints full top for a standard base', () => {
    expect(row(fixture()).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'NPH (No Doors)', '1 as']);
  });

  it('omits the standard base sink spreaders note', () => {
    expect(row(fixture({ purpose: 'sink' })).notes).toEqual(['fin left & right (dowel front holes)', 'NLB, NPH (No Doors)']);
    expect(row(fixture({ purpose: 'cooktop' })).notes).toEqual(['fin left & right (dowel front holes)', 'NLB, NPH (No Doors)']);
  });

  it('combines upper overlays before the finished bottom note', () => {
    const r = fixture({ box: { top: 'overlay', bottom: 'overlay', finBottom: true } },
      { cabinetTypeId: 2, z: 54, depth: 12 });
    expect(row(r).notes).toEqual(['top & bottom overlay sides', 'fin bottom (dowel front holes)',
      'fin left & right (dowel front holes)', 'NPH (No Doors)', '1 as']);
  });

  it('orders full top, reveals, no deck, inset back and missing side', () => {
    const r = fixture({ box: { bottom: 'none', right: false }, reveals: { left: 0.125 } },
      {}, { thickness: 0 });
    expect(row(r).notes).toEqual(['full top', 'fin left (dowel front holes)', 'RV\'s (1/8" L)', 'no deck', '3/4" inset back', 'no right side', 'NPH (No Doors)', '1 as']);
  });

  it('prints tall spreaders before an applied back', () => {
    const r = fixture({ box: { top: 'spreaders', back: 'applied' } },
      { cabinetTypeId: 3, z: 0, height: 84 });
    expect(row(r).notes).toEqual(['top spreaders', 'fin left & right (dowel front holes)', '1/2" bottom scribe included', '1/4" applied back', 'NPH (No Doors)', '6 as']);
  });

  it('orders individual overlays and finishes between Boxes and reveals, with free text last', () => {
    for (const [box, overlay] of [
      [{ top: 'overlay' }, 'top overlays sides'],
      [{ bottom: 'overlay' }, 'bottom overlays sides'],
    ]) {
      const r = fixture({ boxMaterial: { materialId: 'mat-white-melamine' }, box: { ...box, finTop: true, finBottom: true }, reveals: { left: 0.125 } },
        {}, {}, { reportParts: { cab: { note: 'last' } } });
      expect(row(r).notes).toEqual(['WHITE MELAMINE BOX', 'full top', overlay,
        'fin top (dowel front holes)', 'fin bottom (dowel front holes)', 'fin left & right (dowel front holes)', 'RV\'s (1/8" L)', 'NPH (No Doors)', '1 as', 'last']);
    }
  });

  it('orders missing parts and bottom spreaders while suppressing finishes on non-full parts', () => {
    const r = fixture({ box: {
      top: 'none', bottom: 'spreaders', back: 'none', left: false, right: false, finTop: true, finBottom: true,
    } });
    const before = structuredClone(r);
    expect(row(r).notes).toEqual(['no top', 'bottom spreaders', 'no back', 'no left side', 'no right side', 'NPH (No Doors)', '1 as']);
    expect(r).toEqual(before);
    expect(row(fixture({ box: { top: 'spreaders', bottom: 'none', finTop: true, finBottom: true } })).notes)
      .toEqual(['fin left & right (dowel front holes)', 'no deck', '3/4" inset back', 'NPH (No Doors)', '1 as']);
  });

  it('uses nested cabinet leaves and keeps construction notes off filler rows', () => {
    const grid = gridFromItems('nested', [
      { ...cabinet(), width: null, face: face('open'), box: { back: 'none' } },
      { id: 'fill', kind: 'filler', width: 3 },
    ]);
    const r = room([run('run', [{ id: 'group', grid }])]);
    expect(row(r).notes).toEqual(['full top', 'fin left (dowel front holes)', 'no back', 'NPH (No Doors)', '1 as']);
    expect(row(r, 'fill').notes).toEqual(['L-shape']);
  });
});

describe('cabinet notes (RP2)', () => {
  it('groups working drawer heights top-down', () => {
    const faces = [face('drawer_front', { z: 0, height: 12 }),
      face('drawer_front', { z: 24, height: 5.875 }), face('drawer_front', { z: 12, height: 12 })];
    const before = structuredClone(faces);
    expect(drawerFrontNote(faces)).toBe('DF\'s (1 - 5 7/8", 2 - 12")');
    expect(drawerFrontNote([5.875, 12, 12].map((height) => face('drawer_front', { height }))))
      .toBe('DF\'s (1 - 5 7/8", 2 - 12")');
    expect(faces).toEqual(before);
  });

  it('counts identical fronts and groups to the nearest thirty-second', () => {
    expect(drawerFrontNote([6, 6, 6].map((height) => face('drawer_front', { height })))).toBe('DF\'s (3 - 6")');
    expect(drawerFrontNote([6.001, 5.999, 6.032].map((height, index) => face('drawer_front', { height, z: 20 - index * 10 }))))
      .toBe('DF\'s (2 - 6", 1 - 6 1/32")');
    expect(drawerFrontNote([face('false_front', { height: 6 }), face('door')])).toBeNull();
  });

  it('prints a right hinge and collapses repeated known sides', () => {
    expect(hingeNote([face('door', { hinge: 'right' })])).toBe('hr');
    expect(hingeNote([face('door', { hinge: 'left' }), face('door', { hinge: 'left' })])).toBe('hl');
  });

  it('prints mixed hinges top-down, then left-right', () => {
    const faces = [face('door', { z: 0, height: 10, hinge: 'right' }),
      face('door', { z: 10, height: 10, hinge: 'left' })];
    const before = structuredClone(faces);
    expect(hingeNote(faces)).toBe('hl, hr');
    expect(faces).toEqual(before);
    expect(hingeNote([face('door', { x: 20, hinge: 'right' }), face('door', { x: 0, hinge: 'left' })]))
      .toBe('hl, hr');
  });

  it('marks each unknown hinge and excludes pair halves', () => {
    expect(hingeNote([face('door')])).toBe('hinge?');
    expect(hingeNote([face('pair_door', { half: 'left' }), face('pair_door', { half: 'right' })])).toBeNull();
    expect(hingeNote([face('door'), face('door', { hinge: 'right' }), face('door')])).toBe('hinge?, hr, hinge?');
    expect(hingeNote([])).toBeNull();
  });

  it('prints only reveals differing from the standard in T, B, L, R, H, V order', () => {
    const r = room([run('run', [{ ...cabinet(), face: face('open'), reveals: { top: 0.25, bottom: 0.125 } }])]);
    expect(row(r).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'NPH (No Doors)', '1 as']);
    r.walls[0].runs[0].grid.cells[0].node.reveals = {
      vertical: 0.125, right: 0.25, horizontal: 0, bottom: null, left: 0.125, top: 0.25,
    };
    expect(row(r).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'RV\'s (1/8" L, 1/4" R, 0" horizontal)', 'NPH (No Doors)', '1 as']);
    r.walls[0].runs[0].grid.cells[0].node.reveals = { bottom: -1.625 };
    expect(row(r).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'RV\'s (1 5/8" OH B)', 'NPH (No Doors)', '1 as']);
    delete r.walls[0].runs[0].grid.cells[0].node.reveals;
    expect(row(r).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'NPH (No Doors)', '1 as']);
  });

  it.each([
    [{ materialId: 'mat-white-melamine' }, { materialId: 'mat-black-melamine' }, 'BLACK MELAMINE BOX'],
    [{ materialId: 'mat-white-melamine' }, { materialId: 'mat-white-melamine' }, null],
    [{ materialId: 'mat-white-melamine' }, undefined, null],
    [{ materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' },
      { materialId: 'mat-textured-melamine', finish: 'Egger Cashmere' }, 'EGGER CASHMERE MELAMINE BOX'],
    [{ materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' },
      { materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' }, null],
  ])('prints a cabinet box note when its own pick differs from the room (MT4)', (roomPick, cabinetPick, note) => {
    const r = room([run('run', [{ ...cabinet(), face: face('open'), boxMaterial: cabinetPick }])], {
      boxMaterial: roomPick,
    });
    expect(row(r).notes).toEqual([note, 'full top', 'fin left & right (dowel front holes)',
      'NPH (No Doors)', '1 as'].filter(Boolean));
  });

  it('uses the widest resolved single door and the blind extension', () => {
    const r = room([run('run', [{ ...cabinet(), face: face('door') }], {
      width: 24, blind: { left: 39.5, right: null }, ends: { ...ends(), left: { type: 'blind', width: 6 } },
    })]);
    expect(row(r).notes).toEqual(['full top', 'fin right (dowel front holes)', 'Door x 17 7/8", Blind x 21 1/2"', '1 as', 'hl']);
    r.walls[0].runs[0].grid.cells[0].node.face = { direction: 'horizontal', size: null,
      children: [face('door', { size: 6 }), face('door')] };
    expect(row(r).notes[2]).toBe('Door x 11 3/4", Blind x 21 1/2"');
  });

  it('uses visible width when a blind cabinet has no single door', () => {
    const r = room([run('run', [{ ...cabinet(), face: face('pair_door') }], {
      width: 24, blind: { left: null, right: 39.5 }, ends: { ...ends(), right: { type: 'blind', width: 6 } },
    })]);
    expect(row(r).notes).toEqual(['full top', 'fin left (dowel front holes)', 'Door x 18", Blind x 21 1/2"',
      'pt 9" oc from L', 'Left Sec (1 as)', 'Right Sec (1 as)']);
  });

  it('passes through the right-side T-filler rabbet note', () => {
    const r = room([run('run', [{ ...cabinet(), face: face('open') }], {
      width: 21, ends: { ...ends(), right: { type: 'filler', width: 3 } },
      endFiller: { right: { tFiller: true } },
    })]);
    expect(row(r).notes).toEqual(['full top', 'fin left (dowel front holes)', 'RV\'s (13/16" R)', 'NPH (No Doors)', '1 as', 'FF to rabbet right side for T-filler']);
    expect(row(r, 'run:right').notes).toEqual(['T-shape - 3/4" left offset']);
  });

  it('keeps box, drawer, hinge and free-text notes in order', () => {
    const r = room([run('run', [{ ...cabinet(), boxMaterial: { materialId: 'mat-white-melamine' }, face: { direction: 'vertical', size: null,
      children: [face('drawer_front', { size: 5.875 }), face('door', { hinge: 'left' })] } }])], {
      reportParts: { cab: { note: ' x ' } },
    });
    expect(row(r)).toMatchObject({ description: 'Base Top Drawer',
      notes: ['WHITE MELAMINE BOX', 'full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 21" drw)', '1 as', 'hl', 'x'] });
  });

  it('counts false fronts separately from drawers and ignores pair hinges', () => {
    const sink = { ...cabinet(), face: { direction: 'vertical', size: null,
      children: [face('false_front', { size: 5.875 }), face('pair_door')] } };
    expect(row(room([run('run', [sink])])).notes).toEqual(['full top', 'fin left & right (dowel front holes)', 'false front', '1 as']);
    sink.face.children.unshift(face('false_front', { size: 5.875 }));
    expect(row(room([run('run', [sink])])).notes).toEqual(['full top', 'fin left & right (dowel front holes)', '2 false fronts', '1 as']);
  });

  it('orders all seven groups before free text and preserves the room', () => {
    const r = room([run('run', [{ ...cabinet(), boxMaterial: { materialId: 'mat-white-melamine' }, reveals: { top: 0.25 }, face: {
      direction: 'vertical', size: null, children: [face('drawer_front', { size: 5.875 }),
        face('false_front', { size: 5.875 }), face('door', { hinge: 'left' })],
    } }], { width: 27, blind: { left: 39.5, right: null },
      ends: { left: { type: 'blind', width: 6 }, right: { type: 'filler', width: 3 } },
      endFiller: { right: { tFiller: true } },
    })], { reportParts: { cab: { note: 'last' } } });
    const before = structuredClone(r);
    expect(row(r).notes).toEqual(['WHITE MELAMINE BOX', 'full top', 'RV\'s (3/32" L, 27/32" R)',
      'Door x 17 1/16", Blind x 21 1/2"', 'false front', 'DF\'s (1 - 5 7/8", 21" drw)', '1 as', 'hl',
      'FF to rabbet right side for T-filler', 'last']);
    expect(r).toEqual(before);
  });
});

describe('reveal notes (RP2.2)', () => {
  const revealNotes = (r, s = settings) => row(r, 'cab', s).notes.filter((note) => /^(OP|RV)'s/.test(note));
  const uncaptured = (overrides = {}, reveals, roomOverrides = {}) => room([run('run', [
    { ...cabinet(), width: 24, face: face('door', { hinge: 'left' }), reveals },
    { ...cabinet('cab2'), width: 24, face: face('door', { hinge: 'left' }) },
  ], { width: 48, ...overrides })], roomOverrides);

  it('prints the Euro stone overlap top reveal for B (ST5)', () => {
    const r = room([run('run', ['A', 'B', 'C'].map((id) => ({
      id, kind: 'cabinet', width: 30, face: face('door', { hinge: 'left' }),
    })), {
      x: 0, width: 90, top: 'stone', style: { cabinetStyleId: 13 },
      topSegments: [{ id: 's', from: 'B', to: 'B', kind: 'stone', drop: 1, mode: 'overlap' }],
    })]);
    const before = structuredClone(r);
    expect(row(r, 'B')).toMatchObject({ number: 2 });
    expect(row(r, 'B').notes.filter((note) => note.startsWith("RV's"))).toEqual(['RV\'s (1 1/4" T)']);
    for (const id of ['A', 'C']) {
      expect(row(r, id).notes.filter((note) => note.startsWith("RV's"))).toEqual([]);
    }
    expect(r).toEqual(before);
  });

  it('compares final base reveals against the stone standard', () => {
    for (const [top, reveals, expected] of [
      [undefined, undefined, []],
      ['wood', undefined, ['RV\'s (1/8" T)']],
      ['wood', { bottom: 0.25 }, ['RV\'s (1/8" T, 1/4" B)']],
      [undefined, { top: 0.25 }, []],
    ]) {
      const r = uncaptured({ top }, reveals);
      expect(revealNotes(r)).toEqual(expected);
      expect(row(r, 'cab2').notes.filter((note) => note.startsWith("RV's")))
        .toEqual(top === 'wood' ? ['RV\'s (1/8" T)'] : []);
    }
  });

  it('uses each tall and upper type standard', () => {
    expect(revealNotes(uncaptured({ cabinetTypeId: 3, height: 84, z: 0, top: 'wood' }))).toEqual([]);
    expect(revealNotes(uncaptured({ cabinetTypeId: 2, z: 54, depth: 12 }))).toEqual([]);
  });

  it('prints rule-made captured side reveals', () => {
    const r = room([run('run', [{ ...cabinet(), face: face('door', { hinge: 'left' }) }], {
      width: 36, ends: {
        left: { type: 'filler', width: 3 }, right: { type: 'filler', width: 3 },
      },
    })]);
    expect(revealNotes(r)).toEqual(['RV\'s (3/32" L & R)']);
  });

  it('prints typed openings and actual reveals using room, run and leaf styles (AO1.1)', () => {
    const insetRoom = { style: { cabinetStyleId: 14 } };
    const r = uncaptured({}, { top: 0.25 }, insetRoom);
    expect(revealNotes(r)).toEqual(['OP\'s (1/4" T)', 'RV\'s (5/16" T)']);
    const base = r.walls[0].runs[0];
    delete base.grid.cells[0].node.reveals;
    expect(revealNotes(r)).toEqual([]);
    expect(revealNotes(uncaptured({ style: { cabinetStyleId: 13 } }, { top: 0.25 }, insetRoom)))
      .toEqual([]);
    const leafEuro = structuredClone(r);
    leafEuro.walls[0].runs[0].grid.cells[0].node.reveals = { top: 0.25 };
    leafEuro.walls[0].runs[0].grid.cells[0].node.style = { cabinetStyleId: 13 };
    expect(revealNotes(leafEuro)).toEqual([]);
  });

  it('compares at 1e-6 tolerance before formatting and orders all six differences', () => {
    const r = uncaptured({}, { top: 0.25 + 0.5e-6 });
    expect(revealNotes(r)).toEqual([]);
    r.walls[0].runs[0].grid.cells[0].node.reveals.top = 0.25 + 2e-6;
    expect(revealNotes(r)).toEqual(['RV\'s (1/4" T)']);
    r.walls[0].runs[0].grid.cells[0].node.reveals = {
      vertical: 0, right: 0, horizontal: 0, bottom: 0, left: 0, top: 0,
    };
    expect(revealNotes(r)).toEqual(['RV\'s (0" T & B, 0" L & R, 0" horizontal, 0" vertical)']);
  });

  it('falls back to typed-only notes when a cabinet has no face layout', () => {
    const r = uncaptured({}, { top: 0.25, bottom: null });
    const data = shelfModel.wallInteriorData(r, r.walls[0], 'front', settings);
    const interiorSpy = vi.spyOn(shelfModel, 'wallInteriorData').mockReturnValue(data);
    const spy = vi.spyOn(sceneModel, 'runScene').mockImplementation((...args) => ({
      ...runScene(...args), faceLayouts: new Map(),
    }));
    try {
      expect(revealNotes(r)).toEqual(['RV\'s (1/4" T)']);
      delete r.walls[0].runs[0].grid.cells[0].node.reveals;
      expect(revealNotes(r)).toEqual([]);
    } finally {
      spy.mockRestore();
      interiorSpy.mockRestore();
    }
  });
});

describe('cabinet descriptions (RP2)', () => {
  it('counts working drawer fronts', () => {
    expect(cabinetDescription(1, Array.from({ length: 3 }, () => face('drawer_front')))).toBe('Base 3 Drawers');
  });

  it('recognizes a drawer above every door', () => {
    expect(cabinetDescription(1, [face('drawer_front', { z: 24.5, height: 5.875 }),
      face('door', { z: 0, height: 24.375 })])).toBe('Base Top Drawer');
  });

  it('implies doors for every run type, including resolved pair halves and panels', () => {
    expect(cabinetDescription(1, [face('pair_door', { half: 'L' }), face('pair_door', { half: 'R' })])).toBe('Base');
    expect(cabinetDescription(3, Array.from({ length: 6 }, () => face('door')))).toBe('Tall');
    expect(cabinetDescription(2, [face('door')])).toBe('Upper');
    expect(cabinetDescription(1, [face('panel')])).toBe('Base');
  });

  it('calls open or absent faces Open', () => {
    expect(cabinetDescription(1, [face('open')])).toBe('Base Open');
    expect(cabinetDescription(1, [])).toBe('Base Open');
  });

  it('handles singular, multiple top drawers and other mixes', () => {
    expect(cabinetDescription(1, [face('drawer_front')])).toBe('Base 1 Drawer');
    const two = [face('drawer_front', { z: 25, height: 5 }), face('drawer_front', { z: 25, height: 5 })];
    expect(cabinetDescription(1, [...two, face('door', { z: 0, height: 24 }), face('door', { z: 0, height: 24 })]))
      .toBe('Base 2 Top Drawers');
    expect(cabinetDescription(1, [face('door', { z: 6, height: 24 }), face('drawer_front', { z: 0, height: 5 })]))
      .toBe('Base Drawers & Doors');
    expect(cabinetDescription(1, [face('drawer_front', { z: 24 - 0.0000005 }), face('door', { z: 0, height: 24 })]))
      .toBe('Base Top Drawer');
    expect(cabinetDescription(1, [face('drawer_front', { z: 24 - 0.000002 }), face('door', { z: 0, height: 24 })]))
      .toBe('Base Drawers & Doors');
  });

  it('ignores false fronts above pairs', () => {
    expect(cabinetDescription(1, [face('false_front', { z: 25 }), face('pair_door', { half: 'L' }),
      face('pair_door', { half: 'R' })])).toBe('Base');
    expect(cabinetDescription(1, [face('false_front'), face('open')])).toBe('Base Open');
  });
});

describe('shipping list rows (RP2)', () => {
  it('uses resolved cabinet faces and box depth without mutating the room', () => {
    const r = room();
    const before = structuredClone(r);
    expect(row(r)).toEqual({ number: 1, key: 'cab', kind: 'cabinet',
      description: 'Base 3 Drawers', notes: ['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 2 - 12", 21" drws)'], size: '18 x 30 1/2 x 24' });
    const part = partNumbers(r, settings).parts.find(({ key }) => key === 'cab');
    expect(shippingDescription(r, settings, part)).toBe('Base 3 Drawers');
    expect(r).toEqual(before);
  });

  it('lets the typed name replace the entire description and keeps free text last', () => {
    const r = room(undefined, { reportParts: { cab: { name: 'Pencil Base', note: 'check pulls', vendorId: 'shop' } } });
    expect(row(r)).toMatchObject({ description: 'Pencil Base', notes: ['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 2 - 12", 21" drws)', 'check pulls'] });
    r.reportParts.cab.name = '  ';
    r.reportParts.cab.note = '   ';
    expect(row(r)).toMatchObject({ description: 'Shop-built Base 3 Drawers', notes: ['full top', 'fin left & right (dowel front holes)', 'DF\'s (1 - 5 7/8", 2 - 12", 21" drws)'] });
  });

  it('adds the normal filler return to its thickness', () => {
    const r = room([run('run', undefined, { width: 19.625,
      ends: { ...ends('filler'), left: { type: 'filler', width: 1.625 } } })]);
    expect(row(r, 'run:left')).toMatchObject({ description: 'Base Filler', size: '1 5/8 x 30 1/2 x 3 3/16' });
  });

  it('orders the blind filler six inches wide with no return', () => {
    const r = room([run('run', undefined, { width: 48, blind: { left: 42, right: null },
      ends: ends('blind') })]);
    expect(row(r, 'run:left')).toMatchObject({ description: 'Base Filler', size: '6 x 30 1/2 x 13/16' });
  });

  it('orders an end panel at its typed thickness, as nosing on a door style (MT5.2)', () => {
    const end = (styleId) => ({ left: { type: 'none', width: null }, right: { type: 'end_panel', width: 1.5, styleId } });
    const part = (styleId) => row(room([run('run', undefined, { width: 19.5, ends: end(styleId) })]), 'run:right');
    expect(part('sheet').size).toBe('25 3/8 x 30 1/2 x 1 1/2');
    expect(part('default')).toMatchObject({ size: '25 3/8 x 30 1/2 x 13/16',
      notes: expect.arrayContaining(['add 11/16" square nosing, mitered (1 1/2" thick)']) });
  });

  it('orders a free end by depth and accepts the explicit Shop-built flag', () => {
    const r = room([run('run', undefined, { width: 18.75, ends: ends('none', 'end_panel') })]);
    expect(row(r, 'run:right')).toMatchObject({ description: 'Base End Panel', size: '25 3/8 x 30 1/2 x 13/16' });
    r.reportParts = { 'run:right': { vendorId: 'shop' } };
    expect(row(r, 'run:right').description).toBe('Shop-built Base End Panel');
  });

  it('recognizes a joined end as sheet, unless its own style overrides it', () => {
    const r = room([
      run('run', undefined, { width: 18.75, ends: ends('end_panel'),
        anchors: { left: { to: 'follow', runId: 'other', side: 'right', offset: 0 }, right: false } }),
      run('other', [cabinet('other-cab')], { x: 60 }),
    ]);
    expect(row(r, 'run:left')).toMatchObject({ description: 'Shop-built Base End Panel', size: '25 3/8 x 30 1/2 x 3/4' });
    r.walls[0].runs.find(({ id }) => id === 'run').ends.left.styleId = 'default';
    expect(row(syncRoom(r, settings), 'run:left').description).toBe('Base End Panel');
  });

  it('prints a flush side cell with the drawing depth and its resolved style', () => {
    const r = room([run('run', [{ id: 'panel', kind: 'panel', width: 0.75, styleId: 'default' }, cabinet()], { width: 18.75 })]);
    expect(row(r, 'panel')).toMatchObject({ description: 'Base Side Panel', size: '25 3/8 x 30 1/2 x 3/4' });
    r.walls[0].runs[0].grid.cells[0].node.styleId = 'sheet';
    expect(row(syncRoom(r, settings), 'panel').description).toBe('Shop-built Base Side Panel');
  });

  it('prints a wall end panel across the wall end (run depth + wall), its top and resolved thickness', () => {
    const r = room([run('run', undefined, { z: 6, anchors: { left: true, right: false } })], {},
      { endPanels: { start: {}, end: null } });
    expect(row(r, 'wall:endPanel:start')).toMatchObject({ description: 'Wall End Panel', size: '29 3/8 x 37 x 13/16' });
  });

  it('uses ordered furniture base dimensions', () => {
    const r = room([run('run', undefined, { width: 96.5 })], {
      profile: { ...settings.defaultProfile, baseKind: 'furniture_base', furnitureBaseProud: 0 },
    });
    expect(row(r, 'furniture_base:run')).toMatchObject({ description: 'Furniture Base', size: '96 1/2 x 4 1/2 x 24 7/8' });
  });

  it('retains Toe Kick and Crown molding rows at their part numbers', () => {
    const r = room([run('run', undefined, { top: 'crown' })]);
    const rows = shippingList(r, settings).rows;
    expect(rows.filter(({ key }) => ['molding:toeKick', 'molding:crown'].includes(key)))
      .toEqual(['Toe Kick', 'Crown'].map((description, index) => ({
        number: index === 0 ? 2 : 4, key: index === 0 ? 'molding:toeKick' : 'molding:crown',
        kind: 'molding', description, notes: [index === 0 ? '3 7/8" tall' : '4 1/2" tall x 2 3/4" deep'],
        size: index === 0 ? '6 feet\nsend 1 extra length' : '7 feet\nsend 1 extra length',
      })));
    // Existing part numbering also carries Top Mold with Crown; step c must keep that entry.
    expect(rows.slice(1, -1).map(({ description }) => description)).toEqual(['Toe Kick', 'Top Mold', 'Crown']);
  });

  it('always ends with Adjustable Shelves and trims the room note', () => {
    expect(shippingList(room(undefined, { reportNote: ' Ship Fri ' }), settings)).toMatchObject({ roomNote: 'Ship Fri' });
    expect(shippingList(room(), settings).rows.at(-1)).toEqual(adjustable);
    expect(shippingList(room(undefined, { reportNote: '   ' }), settings).roomNote).toBeNull();
  });

  it('sorts overrides numerically and preserves part order for duplicate numbers', () => {
    const r = room([run('run', [cabinet('a'), cabinet('b'), cabinet('c')], { width: 54 })], {
      partNumberOverrides: { c: 40 },
    });
    expect(shippingList(r, settings).rows.map(({ key }) => key)).toEqual(['a', 'b', 'molding:toeKick', 'c', 'adjustable-shelves']);
    r.partNumberOverrides = { c: 2, a: 2 };
    const numbers = partNumbers(r, settings);
    const result = shippingList(r, settings);
    expect(result.rows.slice(0, -1).map(({ key }) => key)).toEqual(['b', 'a', 'c', 'molding:toeKick']);
    expect(result.warnings).toEqual(numbers.warnings);
    expect(result.warnings).toEqual([{ code: 'duplicate-part-number', number: 2, keys: ['a', 'c'] }]);
  });

  it('returns only Adjustable Shelves for an empty room', () => {
    expect(shippingList(room([]), settings)).toEqual({ rows: [adjustable], wallNotes: [], roomNote: null, warnings: [] });
  });

  it('uses the picked molding profile name without a Shop-built prefix', () => {
    const s = { ...settings, sectionProfiles: [{ id: 'crown', kind: 'crown', name: 'Cove',
      drawnPoints: { elevation: [], plan: [] }, geometry: {
      points: { a: [0, 0], b: [0, 4.5], c: [1, 0] },
      loops: [{ id: 'outline', closed: true, segs: [
        { type: 'line', from: 'a', to: 'b' }, { type: 'line', from: 'b', to: 'c' }, { type: 'line', from: 'c', to: 'a' },
      ] }],
    } }] };
    const r = room([run('run', undefined, { top: 'crown' })], {
      profile: { ...settings.defaultProfile, crownProfileId: 'crown' },
      reportParts: { 'molding:crown': { vendorId: 'shop', note: ' Match existing ' } },
    }, {}, s);
    expect(row(r, 'molding:crown', s)).toMatchObject({ description: 'Cove', size: '7 feet\nsend 1 extra length',
      notes: ['4 1/2" tall x 1" deep', 'Match existing'] });
  });

  it('uses tee thickness and default return for both end and seam T-fillers', () => {
    const r = room([run('run', [cabinet('a'), cabinet('b')], { width: 40, tFiller: 'seams',
      ends: { ...ends(), left: { type: 'filler', width: 3 } }, endFiller: { left: { tFiller: true } } })]);
    const fillers = shippingList(r, settings).rows.filter(({ kind }) => kind === 'filler');
    expect(fillers.length).toBe(2);
    expect(fillers.every(({ description }) => description === 'Base Filler')).toBe(true);
    expect(row(r, 'run:left').size).toBe('3 3/4 x 30 1/2 x 3 3/16');
    expect(row(r, 'tee:a|b').size).toBe('1 1/2 x 30 1/2 x 3 3/16');
  });

  it('uses the blind panel face width, the cabinet ordered width and custom filler returns', () => {
    const r = room([run('run', undefined, { width: 48, blind: { left: 42, right: null }, ends: ends('blind'),
      endFiller: { left: { returnDepth: 1 } } })]);
    expect(row(r, 'run:left').size).toBe('6 x 30 1/2 x 1 11/16');
    // Tall blind corners have a separate panel at the blind end.
    let tall = room([run('run', undefined, { width: 24, height: 86, cabinetTypeId: 3,
      blind: { left: 42, right: null }, ends: { ...ends(), left: { type: 'blind', width: 3 } } })]);
    tall.walls[0].connections.start = { wallId: 'neighbor', endpoint: 'start' };
    tall.walls.push({ ...tall.walls[0], id: 'neighbor', x2: 0, y2: 96,
      connections: { start: { wallId: 'wall', endpoint: 'start' }, end: null },
      runs: [run('neighbor-run', [cabinet('neighbor-cab')], { anchors: { left: false, right: true } })],
    });
    tall.wallOrder.push('neighbor');
    tall = syncRoom(tall, settings);
    expect(row(tall, 'run:left').description).toBe('Shop-built Tall Blind Panel');
    expect(row(tall, 'run:left').size).toBe('27 7/8 x 86 x 3/4');
    expect(row(tall).size).toBe('42 x 86 x 24');
  });

  it('orders panel faces by orientation, including shelf backs and floating shelves', () => {
    const auto = (id) => ({ id, size: null, sizeMode: 'auto' });
    const grid = { id: 'panels', cols: [auto('col')], rows: [
      { id: 'top-row', size: 0.75, sizeMode: 'manual' }, auto('middle-row'), { id: 'bottom-row', size: 0.75, sizeMode: 'manual' },
    ], cells: [
      { col: 0, row: 0, colSpan: 1, rowSpan: 1, node: { id: 'top', kind: 'panel' } },
      { col: 0, row: 1, colSpan: 1, rowSpan: 1, node: { id: 'back', kind: 'panel', align: 'back', depth: 0.75 } },
      { col: 0, row: 2, colSpan: 1, rowSpan: 1, node: { id: 'bottom', kind: 'panel' } },
    ] };
    const r = room([
      run('panels', [{ id: 'panels', kind: 'cabinet', grid }], { width: 18 }),
      run('shelves', [{ id: 'shelves', kind: 'shelves', shelves: { count: 2, back: true } }], { x: 60 }),
    ]);
    expect(row(r, 'top')).toMatchObject({ description: 'Shop-built Base Top Panel', size: '18 x 24 1/2 x 3/4' });
    expect(row(r, 'bottom')).toMatchObject({ description: 'Shop-built Base Bottom Panel', size: '18 x 24 1/2 x 3/4' });
    expect(row(r, 'back')).toMatchObject({ description: 'Base Back Panel', size: '18 x 29 x 3/4' });
    expect(row(r, 'shelves:back')).toMatchObject({ description: 'Shop-built Shelf Back Panel', size: '18 x 30 1/2 x 3/4' });
    expect(row(r, 'shelves:shelf-1')).toMatchObject({ description: 'Floating Shelf', size: '18 x 23 1/4 x 1 1/2' });
  });

  it('uses the style thickness for a thick door-style panel but retains drawn sheet thickness', () => {
    const r = room([run('run', [{ id: 'panel', kind: 'panel', align: 'back', depth: 1.5625 }])]);
    expect(row(r, 'panel')).toMatchObject({ description: 'Base Back Panel', size: '18 x 30 1/2 x 13/16',
      notes: ['do not sand edges', 'add 3/4" square nosing, mitered (1 9/16" thick)'] });
    r.walls[0].runs[0].grid.cells[0].node.styleId = 'sheet';
    expect(row(syncRoom(r, settings), 'panel')).toMatchObject({ description: 'Shop-built Base Back Panel', size: '18 x 30 1/2 x 1 9/16' });
  });

  it('uses resolved back-side runs and the run face frame thickness', () => {
    const s = { ...settings, defaultStyle: { ...settings.defaultStyle, cabinetStyleId: 14 } };
    const r = room([run('run', undefined, { wallSide: 'back', cabinetTypeId: 2, depth: 12 })], {}, {}, s);
    const result = shippingList(r, s);
    expect(result.rows.find(({ kind }) => kind === 'cabinet')).toMatchObject({ description: 'Upper 3 Drawers', size: '16 1/2 x 30 1/2 x 12' });
    expect(result.rows.find(({ kind }) => kind === 'frame')).toMatchObject({ description: 'Face Frame', size: '18 x 31 1/4 x 13/16' });
  });

  it('resolves shipping rows for the golden rooms without missing descriptions or dimensions', () => {
    const document = normalizeElevationDocument(JSON.parse(readFileSync(
      new URL('../../elevation/model/__tests__/fixtures/golden.json', import.meta.url), 'utf8',
    )));
    for (const stored of document.rooms) {
      const r = syncRoom(stored, document.settings);
      for (const entry of shippingList(r, document.settings).rows) {
        expect(entry.description).toBeTruthy();
        expect(entry.description).not.toContain('undefined');
        if (entry.kind === 'molding') expect(entry.size).toMatch(/^\d+ feet\nsend 1 extra length$/);
        else if (entry.kind === 'adjustable_shelves') expect(entry.size).toBe('');
        else expect(entry.size).toMatch(/^\d[^x]* x \d[^x]* x \d[^x]*$/);
      }
    }
  });
});

describe('panel, filler and base notes (RP2)', () => {
  it('labels a one-return run end filler L-shape', () => {
    const r = room([run('run', undefined, { width: 21, ends: { ...ends(), right: { type: 'filler', width: 3 } } })]);
    expect(row(r, 'run:right').notes).toEqual(['L-shape']);
  });

  it('labels a filler between two cabinets U-shape', () => {
    const r = room([run('run', [cabinet('a'), { id: 'fill', kind: 'filler', width: 3 }, cabinet('b')], { width: 39 })]);
    expect(row(r, 'fill').notes).toEqual(['U-shape']);
  });

  it('leaves a blind filler with no return unannotated', () => {
    const r = room([run('run', undefined, { width: 48, blind: { left: 42, right: null }, ends: ends('blind') })]);
    expect(row(r, 'run:left').notes).toEqual([]);
  });

  it('retains T-filler notes at ends and seams, before free text', () => {
    const r = room([run('run', [cabinet('a'), cabinet('b')], { cabinetTypeId: 2, z: 54, depth: 12,
      width: 40, tFiller: 'seams', ends: { ...ends(), left: { type: 'filler', width: 3 } },
      endFiller: { left: { tFiller: true } },
    })], { reportParts: { 'run:left': { note: 'last' } } });
    expect(row(r, 'run:left').notes).toEqual(['T-shape - 3/4" right offset', 'return up 1/8"', 'last']);
    expect(row(r, 'tee:a|b').notes).toEqual(['T-shape', 'return up 1/8"']);
  });

  it('puts an upper return after shape and omits it when extended down', () => {
    const r = room([run('run', undefined, { cabinetTypeId: 2, z: 54, depth: 12, width: 21,
      ends: { ...ends(), left: { type: 'filler', width: 3 } },
    })]);
    expect(row(r, 'run:left').notes).toEqual(['L-shape', 'return up 1/8"']);
    r.walls[0].runs[0].ends.left.extend = { down: { to: 'floor' } };
    expect(row(syncRoom(r, settings), 'run:left').notes).toEqual(['L-shape']);
  });

  it('copies door panel notes including a scribe before free text', () => {
    const r = room([run('run', undefined, { width: 18.75, ends: { ...ends(), right: {
      type: 'end_panel', width: null, sizes: { stiles: { left: 3.5 }, notes: { left: 'scribe' } },
    } } })], { reportParts: { 'run:right': { note: 'last' } } });
    const notes = ['do not sand edges', '3 1/2" LS & RS'];
    expect(doorLines(r, settings).items.find(({ key }) => key === 'run:right').notes).toEqual(notes);
    expect(row(r, 'run:right').notes).toEqual([...notes, 'last']);
    // A cabinet's vendor face notes never leak into its shipping row.
    expect(row(r).notes).not.toContain('1 7/8" TR & BR');
  });

  it('leaves joined sheet panels off the vendor notes', () => {
    const r = room([
      run('run', undefined, { ends: ends('end_panel'),
        anchors: { left: { to: 'follow', runId: 'other', side: 'right', offset: 0 }, right: false } }),
      run('other', [cabinet('other')], { x: 60 }),
    ]);
    expect(row(r, 'run:left').notes).toEqual([]);
  });

  it('adds nosing to a thick side panel and prints the style thickness', () => {
    const r = room([run('run', [{ id: 'side', kind: 'panel', width: 1.5625, styleId: 'default' }, cabinet()], { width: 19.5625 })]);
    expect(row(r, 'side')).toMatchObject({ size: '25 3/8 x 30 1/2 x 13/16',
      notes: ['do not sand edges', '3 1/2" LS', 'add 3/4" square nosing, mitered (1 9/16" thick)'] });
  });

  it('prints furniture base dimensions with team scribe and honors zero (RP3)', () => {
    const r = room([run('run', undefined, { anchors: { left: true, right: false } })], {
      profile: { ...settings.defaultProfile, baseKind: 'furniture_base', furnitureBaseProud: 0 },
    });
    connectWallStops(r, r.walls[0], ['start']);
    expect(row(syncRoom(r, settings), 'furniture_base:run')).toMatchObject({ size: '18 1/2 x 4 1/2 x 24 7/8', notes: [] });
    const s = { ...settings, scribe: 0 };
    expect(row(r, 'furniture_base:run', s)).toMatchObject({ size: '18 x 4 x 24 7/8', notes: [] });
  });

  it('keeps a shop-built end panel on shipping with its prefix', () => {
    const r = room([run('run', undefined, { ends: ends('none', 'end_panel') })], {
      reportParts: { 'run:right': { vendorId: 'shop' } },
    });
    expect(row(r, 'run:right')).toMatchObject({ description: 'Shop-built Base End Panel', notes: [] });
  });

  it('keeps L-panel shape and chip notes ahead of vendor notes and suppresses extended chips', () => {
    const r = room([run('run', undefined, { cabinetTypeId: 2, z: 54, depth: 12,
      tFiller: 'seams', ends: ends('end_panel'),
      bottom: [{ id: 'rail', kind: 'light_rail', height: 1.5, doors: 'flush' }],
    })]);
    expect(row(r, 'run:left').notes).toEqual(['L-shape', 'chip detail bottom 1/8"', 'do not sand edges', '3 1/2" LS']);
    r.walls[0].runs[0].ends.left.extend = { down: { to: 'floor' } };
    expect(row(syncRoom(r, settings), 'run:left').notes).toEqual(['L-shape', 'do not sand edges', '3 1/2" LS']);
  });
});

describe('deep top mold notes (FS1)', () => {
  const s = { ...settings, runFlex: 0,
    defaultProfile: { ...settings.defaultProfile, topMoldProfileId: 'deep-top', topMoldOverhang: 0.25 },
    sectionProfiles: [...settings.sectionProfiles, { id: 'deep-top', name: 'Top Mold', kind: 'top_mold',
      drawnPoints: { elevation: [], plan: [] },
      geometry: { points: { a: [0, 0], b: [0.75, 0], c: [0.75, 3], d: [0, 3] },
        loops: [{ closed: true, segs: [{ type: 'line', from: 'a', to: 'b' },
          { type: 'line', from: 'b', to: 'c' }, { type: 'line', from: 'c', to: 'd' },
          { type: 'line', from: 'd', to: 'a' }] }] } }],
  };
  const upper = { id: 'upper', cabinetTypeId: 2, x: 0, width: 96, depth: 12, z: 54, height: 36,
    top: 'crown', ends: ends(), items: [auto('cabinet')] };
  const shelves = { id: 'shelves', x: 144, width: 96, depth: 12, top: 'crown', ends: ends(),
    items: [{ ...auto('shelf-cell'), kind: 'shelves', shelves: { count: 2 } }] };

  it('adds 13-inch depth over shelves, retaining their length and other molding notes', () => {
    const r = buildRoom({ walls: [buildWall({ x2: 288,
      runs: [buildRun(upper), buildRun(shelves)] })] });
    const before = structuredClone(r);
    expect(row(r, 'molding:topMold', s)).toMatchObject({ size: '21 feet\nsend 1 extra length',
      notes: ['3" tall x 3/4" deep, 13" deep over shelves'] });
    expect(row(r, 'molding:crown', s).notes).toEqual(['4 1/2" tall x 2 3/4" deep']);
    expect(row(r, 'molding:toeKick', s).notes).toEqual(['3 7/8" tall']);
    expect(r).toEqual(before);
  });

  it('omits the deep note for a nested Top / bottom panel over or under shelves', () => {
    for (const panelRow of [0, 1]) {
      const r = buildRoom({ walls: [buildWall({ x2: 288, runs: [buildRun(upper), buildRun({ ...shelves,
        items: [{ ...auto('stack'), grid: { id: 'stack', cols: [{ id: 'col', size: null, sizeMode: 'auto' }],
          rows: [0, 1].map((i) => ({ id: `row-${i}`, size: i === panelRow ? 0.75 : null,
            sizeMode: i === panelRow ? 'manual' : 'auto' })),
          cells: [0, 1].map((i) => ({ col: 0, row: i, colSpan: 1, rowSpan: 1,
            node: i === panelRow ? { id: 'panel', kind: 'panel' }
              : { id: 'shelf-cell', kind: 'shelves', shelves: { count: 2 } } })),
        } }],
      })] })] });
      expect(row(r, 'panel', s).description).toMatch(/(?:Top|Bottom) Panel$/);
      expect(row(r, 'molding:topMold', s).notes).toEqual(['3" tall x 3/4" deep']);
    }
  });

  it('sorts depths numerically and deduplicates their formatted inch values', () => {
    for (const [depths, note] of [
      [[15, 12], '13" & 16"'],
      [[15, 8, 12, 12.001, 12.25], '9" & 13" & 13 1/4" & 16"'],
    ]) {
      const r = buildRoom({ walls: [buildWall({ x2: 720,
        runs: depths.map((depth, i) => buildRun({ ...shelves, id: `shelves-${i}`, x: i * 144, depth,
          items: [{ ...auto(`shelf-${i}`), kind: 'shelves', shelves: { count: 2 } },
            { ...fixed(`back-${i}`, 24), kind: 'panel', depth: 0.75, align: 'back' }],
        })),
      })] });
      expect(row(r, 'molding:topMold', s).notes).toEqual([`3" tall x 3/4" deep, ${note} deep over shelves`]);
    }
  });

  it('excludes shelves with Top None from the top mold row and depth note', () => {
    const r = buildRoom({ walls: [buildWall({ x2: 288,
      runs: [buildRun(upper), buildRun({ ...shelves, top: 'none' })] })] });
    expect(row(r, 'molding:topMold', s)).toMatchObject({ size: '11 feet\nsend 1 extra length',
      notes: ['3" tall x 3/4" deep'] });
    r.walls[0].runs.shift();
    expect(row(r, 'molding:topMold', s)).toBeUndefined();
  });
});

describe('molding rows (RP2)', () => {
  function upper(width = 96, anchors = { left: true, right: true }, wallLength = width, extra = {}) {
    const stored = room([run('upper', [cabinet()], { cabinetTypeId: 2, x: 0, width, depth: 12,
      z: 54, height: 36, top: 'crown', anchors, ...extra })], {}, { x2: wallLength });
    connectWallStops(stored, stored.walls[0]);
    return syncRoom(stored, settings);
  }
  function bandsOf(r, s = settings) {
    const wall = resolveWall(r, r.walls[0]);
    const resolved = wall.runs[0];
    const scene = runScene(r, wall, resolved, s);
    return { wall, run: resolved, scene, bands: runBands(r, wall, resolved, s, scene) };
  }
  function twoWalls(firstWidth, secondWidth, secondProfile = {}) {
    const anchors = { left: true, right: true };
    const first = room([run('first', [cabinet('a')], { x: 0, width: firstWidth, anchors })], {}, { x2: firstWidth });
    const second = buildWall({ ...structuredClone(first.walls[0]), id: 'wall2', y1: 200, y2: 200,
      x2: secondWidth, profile: secondProfile,
      runs: [run('second', [cabinet('b')], { x: 0, width: secondWidth, anchors })] });
    first.walls.push(second);
    first.wallOrder.push(second.id);
    for (const host of [...first.walls]) connectWallStops(first, host);
    return syncRoom(first, settings);
  }

  it.each([[0, -0], [72, 6], [73, 7], [168, 14], [168.0625, 14], [168.125, 15], [264, 22]])(
    'rounds %s measured inches to %s feet with a sixteenth allowance (RP2.5)', (inches, feet) => {
      expect(moldingFeet(inches)).toBe(feet);
    },
  );

  it('sums 117 and 58 inches of toe kick before rounding', () => {
    const r = twoWalls(117, 58);
    expect(bandsOf(r).bands.toeKicks.map(({ width }) => width)).toEqual([117]);
    const wall = resolveWall(r, r.walls[1]);
    const second = wall.runs[0];
    expect(runBands(r, wall, second, settings, runScene(r, wall, second, settings)).toeKicks
      .map(({ width }) => width)).toEqual([58]);
    expect(row(r, 'molding:toeKick').size).toBe('15 feet\nsend 1 extra length');
  });

  it('uses the band width of a square-ended 96-inch crown', () => {
    const r = upper();
    const { bands } = bandsOf(r);
    expect(bands.crown.width).toBe(96);
    for (const kind of ['topMold', 'crown']) {
      expect(bands[kind].ends.map(({ type }) => type)).toEqual(['square', 'square']);
      expect(row(r, `molding:${kind}`).size).toBe('8 feet\nsend 1 extra length');
    }
  });

  it('adds the 12 7/8-inch face depth and 3-inch crown past at a return', () => {
    const r = upper(96, { left: true, right: false }, 144);
    const { run, bands } = bandsOf(r);
    expect(frontDepth(run, settings) - runBackOffset(run)).toBe(12.875);
    expect(bands.crown.width).toBe(99);
    expect(bands.crown.ends.map(({ type }) => type)).toEqual(['square', 'return']);
    expect(moldingFeet(bands.crown.width + 12.875 + 3)).toBe(10);
    expect(row(r, 'molding:crown').size).toBe('10 feet\nsend 1 extra length');
    // Include the return before rounding shorter pieces to whole feet.
    const shorter = upper(60, { left: true, right: false }, 144);
    expect(row(shorter, 'molding:crown').size).toBe('7 feet\nsend 1 extra length');
    expect(row(shorter, 'molding:topMold').size).toBe('7 feet\nsend 1 extra length');
    const both = upper(50, { left: false, right: false }, 144, { x: 24 });
    expect(row(both, 'molding:crown').size).toBe('8 feet\nsend 1 extra length');
  });

  it('uses the unpicked toe-kick profile height less the top gap', () => {
    expect(row(room(), 'molding:toeKick').notes).toEqual(['3 7/8" tall']);
    expect(row(room(), 'molding:toeKick', { ...settings, toeKickTopGap: 0 }).notes).toEqual(['4" tall']);
    expect(row(room(), 'molding:toeKick', { ...settings, toeKickTopGap: 0.25 }).notes).toEqual(['3 3/4" tall']);
  });

  it('prints the picked CV10 height and bounds depth', () => {
    const s = { ...settings, sectionProfiles: [{ id: 'cv10', name: 'CV10', kind: 'crown',
      drawnPoints: { elevation: [], plan: [] }, geometry: {
        points: { a: [0, 0], b: [4.625, 0], c: [0, -4.625] },
        loops: [{ closed: true, segs: [{ type: 'line', from: 'a', to: 'b' },
          { type: 'line', from: 'b', to: 'c' }, { type: 'line', from: 'c', to: 'a' }] }],
      } }] };
    const r = upper();
    r.profile.crownProfileId = 'cv10';
    expect(row(syncRoom(r, s), 'molding:crown', s)).toMatchObject({ description: 'CV10',
      notes: ['4 5/8" tall x 4 5/8" deep'] });
  });

  it('joins distinct wall heights and omits repeated heights', () => {
    const r = twoWalls(117, 58, { toeKickHeight: 3.5 });
    r.walls[0].runs.push(run('repeat', [cabinet('c')], { wallSide: 'back' }));
    expect(row(syncRoom(r, settings), 'molding:toeKick').notes).toEqual(['3 7/8" & 3 3/8" tall']);
  });

  it('puts the free-text molding note last', () => {
    const r = room(undefined, { reportParts: { 'molding:toeKick': { note: ' add scribe if necessary ' } } });
    expect(row(r, 'molding:toeKick').notes).toEqual(['3 7/8" tall', 'add scribe if necessary']);
  });

  it('includes both wall faces and excludes furniture bases from toe-kick length', () => {
    const r = room([run('front', [cabinet('a')], { x: 24, width: 74 }),
      run('back', [cabinet('b')], { wallSide: 'back', x: 24, width: 74 }),
      run('furniture', [cabinet('c')], { x: 130, width: 36, overrides: { baseKind: 'furniture_base' } })],
    {}, { x2: 216 });
    // Both faces' free ends return under their end panels too (Kyle 2026-12-10).
    expect(row(r, 'molding:toeKick').size).toBe('20 feet\nsend 1 extra length');
    expect(shippingList(r, settings).rows.filter(({ kind }) => kind === 'molding')).toHaveLength(1);
    expect(row(r, 'furniture_base:furniture').size).toMatch(/^\d[^x]* x \d[^x]* x \d[^x]*$/);
  });

  it('subtracts the back offset from return depths and leaves inputs unchanged', () => {
    const r = upper(120, { left: false, right: false }, 200, { x: 24, outset: 7 });
    const before = structuredClone(r);
    expect(row(r, 'molding:crown').size).toBe('14 feet\nsend 1 extra length');
    expect(r).toEqual(before);
  });
});

describe('stacked tall cabinets on the shipping list (FX2)', () => {
  // Kyle's Room 9: a face frame tall run, an open cabinet over a 30 1/2" box under one shared rail.
  const stacked = () => ({
    id: 'tall:grid', cols: [{ id: 'col', size: null, sizeMode: 'auto' }], rows: [{ id: 'row', size: null, sizeMode: 'auto' }],
    cells: [{ col: 0, row: 0, colSpan: 1, rowSpan: 1, node: {
      id: 'stack', cols: [{ id: 'stack:col', size: null, sizeMode: 'auto' }],
      rows: [{ id: 'top', size: null, sizeMode: 'auto' }, { id: 'bottom', size: 30.5, sizeMode: 'manual' }],
      cells: [
        { col: 0, row: 0, colSpan: 1, rowSpan: 1, node: { id: 'upper', kind: 'cabinet', face: face('open') } },
        { col: 0, row: 1, colSpan: 1, rowSpan: 1, node: { id: 'lower', kind: 'cabinet' } },
      ],
    } }],
  });
  const tall = (styleId, lower = 30.5) => {
    const grid = stacked();
    grid.cells[0].node.rows[1].size = lower;
    return room([{ ...run('tall', undefined, { cabinetTypeId: 3, height: 88, depth: 16, width: 30.5 }), grid }],
      { style: { cabinetStyleId: styleId } });
  };

  it('lists a stacked floor box as a base and prints opening and actual seam reveals (AO1.1)', () => {
    const r = tall(14);
    expect(row(r, 'lower')).toMatchObject({ description: 'Base' });
    expect(row(r, 'lower').notes.slice(0, 5)).toEqual([
      'full top', 'fin left & right (dowel front holes)', 'deck up 1 1/8" (with supports)', 'OP\'s (3/4" T)', 'RV\'s (13/16" T)',
    ]);
    expect(row(r, 'upper')).toMatchObject({ description: 'Tall Open' });
    expect(row(r, 'upper').notes.slice(0, 3)).toEqual(['fin left & right (dowel front holes)', 'OP\'s (3/4" B)', 'RV\'s (13/16" B)']);
  });

  it('keeps a floor box over 36 1/2" a tall, with no full top note', () => {
    expect(row(tall(14, 36.5), 'lower').description).toBe('Base');
    const r = tall(14, 64);
    expect(row(r, 'lower').description).toBe('Tall');
    expect(row(r, 'lower').notes).not.toContain('full top');
  });

  it('keeps a full-height tall a tall', () => {
    const r = room([run('tall', [cabinet('full')], { cabinetTypeId: 3, height: 88, depth: 16 })]);
    expect(row(r, 'full').description).toBe('Tall 3 Drawers');
  });
});
