import { describe, expect, it } from 'vitest';
import { auto, fixed, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { newAccessory } from '../../elevation/model/accessories.js';
import { newShape } from '../../elevation/model/libraryShapes.js';
import { newFinishGroup } from '../../elevation/model/finishGroups.js';
import { syncRoom } from '../../elevation/model/room.js';
import { reportHeader } from '../header.js';
import { alphaOrder } from '../alphaOrder.js';
import { shippingList } from '../shippingList.js';

const settings = DEFAULT_SETTINGS;
const W = { materialId: 'mat-white-melamine' };
const B = { materialId: 'mat-black-melamine' };
const M = { materialId: 'mat-prefinished-maple' };
const T = { materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' };
const interiorSettings = { ...settings, layerFinishGroups: [
  { level: 'project', node: { finishGroups: [
    { ...newFinishGroup([], null, 'P1'), materialId: 'mat-paint-grade', finish: 'SW Alabaster' },
    { ...newFinishGroup([{ label: 'A' }], null, 'P2'),
      materialId: T.materialId, finish: T.finish },
  ] } },
  { level: 'phase', node: { finishGroups: [
    { ...newFinishGroup([], null, 'H1'), materialId: 'mat-walnut', finish: 'Natural' },
  ] } },
] };

const woodSettings = { ...interiorSettings, layerFinishGroups: interiorSettings.layerFinishGroups.map((layer) => ({
  ...layer, node: { ...layer.node, ...(layer.level === 'phase' ? { finishGroupId: 'H1' } : {}) },
})) };

function order(design, effective = settings, project = { name: 'Cardwell' }) {
  return alphaOrder(design, effective, reportHeader({ project, room: design, settings: effective, revision: null }));
}

describe('Alpha order data', () => {
  it.each([
    [{ finishGroupId: 'H1' }, 'P1', 'WALNUT BOX - NATURAL', 'WALNUT'],
    [{ finishGroupId: 'H1' }, 'H1', 'WALNUT BOX', 'WALNUT'],
    [{ materialId: 'mat-white-oak' }, 'P1', 'WHITE OAK BOX', 'WHITE OAK'],
    [{ materialId: 'mat-white-oak', finish: 'Ebony' }, 'P1', 'WHITE OAK BOX - EBONY', 'WHITE OAK'],
    [{ finishGroupId: 'P2' }, 'P1', 'EGGER NEBRASKA OAK MELAMINE BOX', 'EGGER NEBRASKA OAK MELAMINE'],
    [W, 'P1', null, 'WHITE MELAMINE'],
  ])('prints cabinet box notes with finishes and uses the box for Alpha setups (MT4.2)',
    (boxMaterial, finishGroupId, note, material) => {
      const design = room({ boxMaterial: W, finishGroupId, walls: [wall({ runs: [run({ autoCount: false,
        items: [{ ...auto('cab'), boxMaterial }],
      })] })] });
      const notes = shippingList(design, interiorSettings).rows.find(({ key }) => key === 'cab').notes;
      expect(notes.filter((text) => text.includes(' BOX'))).toEqual(note ? [note] : []);
      const result = order(design, interiorSettings);
      expect(result.setups.at(-1)).toMatchObject({
        box: { face: material, shelf: material }, finished: { back: 'WHITE MELAMINE' },
      });
      expect(result.lines[0].comments.filter((text) => text.startsWith('Second Setup')))
        .toEqual(note ? [`Second Setup (${material} Box)`] : []);
    });

  it('shares group and material box setups and warns on a third setup by cabinet number (MT4.2)', () => {
    const design = room({ boxMaterial: W, finishGroupId: 'P1', walls: [wall({ runs: [run({ autoCount: false,
      items: [{ ...auto('c6'), boxMaterial: B },
        { ...auto('c4'), boxMaterial: { materialId: 'mat-walnut' } },
        { ...auto('c2'), boxMaterial: { finishGroupId: 'H1' } }],
    })] })], partNumberOverrides: { c2: 2, c4: 4, c6: 6 } });
    const result = order(design, interiorSettings);
    expect(result.setups.map(({ box }) => box)).toEqual(['WHITE MELAMINE', 'WALNUT'].map((material) => ({
      face: material, core: '', back: '', edge: "Alpha's Choice", shelf: material, shelfEdge: "Alpha's Choice",
    })));
    expect(result.lines.map(({ number }) => number)).toEqual([2, 4, 6]);
    expect(result.warnings).toEqual([{ code: 'alpha-third-box-material',
      message: 'Cab 6: a third box setup; the cabinet order form has two setups.' }]);
  });

  it.each([
    ['seeds', settings.vendors, 'By others (ProBox)'],
    ['renamed drawer vendor', settings.vendors.map((vendor) => vendor.id === 'probox' ? { ...vendor, name: 'Drawer Co' } : vendor),
      'By others (Drawer Co)'],
    ['unassigned drawer form', settings.vendors.filter((vendor) => !vendor.forms.includes('drawerBoxOrder')), 'By others'],
  ])('names drawer and roll-out materials for %s (MT2)', (_label, vendors, expected) => {
    const effective = { ...settings, vendors };
    const design = syncRoom(room({ walls: [wall({ runs: [run({ autoCount: false, items: [{ ...auto('alternate'), boxMaterial: W }] })] })],
      boxMaterial: M,
    }), effective);
    const result = order(design, effective);
    expect(result.setups).toHaveLength(2);
    for (const setup of result.setups) {
      expect(setup.drawer.material).toBe(expected);
      expect(setup.rollout.material).toBe(expected);
    }
  });

  it.each([
    { label: 'three drawer base', width: 22.5, cell: { face: { direction: 'vertical', children: [
      { type: 'drawer_front', size: 5.875 }, { type: 'drawer_front', size: 12 }, { type: 'drawer_front', size: 12 },
    ] } }, expected: { name: 'B3D', width: '22 1/2', height: '30 1/2', depth: '24', door: '',
      comments: ['RV\'s (3/32" L & R)', 'DF\'s (1 - 5 7/8", 2 - 12", 21" drws)', 'Full Top'] } },
    { label: 'trash beside a dishwasher', width: 17, dishwasher: true,
      cell: { purpose: 'trash', face: { type: 'door', action: 'pullout' }, shelves: { count: 0 } },
      expected: { name: 'BU', door: '', finishRight: true,
        comments: ['NLB', 'NPH (Trash)', 'Full Top', 'Fin Right (WALNUT, Dowel Front Hole)'] } },
    { label: 'sink with two false fronts', width: 36, cell: { purpose: 'sink', face: {
      direction: 'vertical', children: [{ direction: 'horizontal', size: 5.875,
        children: [{ type: 'false_front' }, { type: 'false_front' }] }, { type: 'pair_door' }],
    } }, expected: { name: 'BS2FF/Apron', door: 'Pair',
      comments: ['NLB', 'Apron (7 1/2" Tall, WALNUT, Set Back 1/8")', '2 false fronts'] } },
    { label: 'short vanity sink', width: 24, dimensions: { height: 15, depth: 19 },
      cell: { purpose: 'sink', face: { type: 'door', hinge: 'left' } },
      expected: { name: 'VSU/Apron', door: 'Hinge-Left',
        comments: ['RV\'s (3/32" L & R)', 'NLB', 'Apron (4 1/2" Tall, WALNUT, Set Back 1/8")'] } },
    { label: 'open tall with four shelves', width: 24, dimensions: { cabinetTypeId: 3, height: 84 },
      cell: { face: { type: 'open' }, interior: { shelves: { count: 4 } } },
      expected: { name: 'T', door: '', comments: ['RV\'s (3/32" L & R)', '4-AS', 'NPH (No Doors)'] } },
    { label: 'shop-built cabinet', width: 24, vendorId: 'shop' },
  ])('orders $label (AO4)', ({ width, dimensions, cell, dishwasher, vendorId, expected }) => {
    const effective = { ...woodSettings, runFlex: 0 };
    const design = room({ boxMaterial: W, walls: [wall({ runs: [run({ x: 12, width: width + 6 + (dishwasher ? 24 : 0),
      autoCount: false, ...dimensions,
      ends: { left: { type: 'filler', width: 3 }, right: { type: 'filler', width: 3 } },
      items: [{ ...fixed('cab', width), ...cell },
        ...(dishwasher ? [{ ...fixed('dishwasher', 24), kind: 'void' }] : [])],
    })] })], reportParts: vendorId ? { cab: { vendorId } } : {} });
    const result = order(design, effective);
    if (vendorId === 'shop') expect(result.lines).toEqual([]);
    else {
      expect(result.lines).toHaveLength(1);
      expect(result.lines[0]).toMatchObject({ qty: 1, finishLeft: false, finishRight: false, ...expected });
    }
  });

  it('uses Alpha hinge and no-plate wording for door actions and glass (AO4)', () => {
    for (const [face, purpose, door, flags] of [
      [{ type: 'door', hinge: 'right' }, undefined, 'Hinge-Right', []],
      [{ type: 'pair_door' }, undefined, 'Pair', []],
      [{ type: 'door', hinge: 'left', panelMaterial: 'glass' }, undefined, 'Glass (H-L)', []],
      [{ type: 'door', hinge: 'right', panelMaterial: 'glass' }, undefined, 'Glass (H-R)', []],
      [{ type: 'pair_door', panelMaterial: 'glass' }, undefined, 'Glass (Pair)', []],
      [{ type: 'door', hinge: 'top' }, undefined, 'Hinge @ Top', ['NPH (Hinge Top)']],
      [{ type: 'door', hinge: 'bottom' }, undefined, 'Hinge @ BTM', ['NPH (Hinge BTM)']],
      [{ type: 'door', action: 'pullout' }, 'hamper', '', ['NPH (Hamper)']],
      [{ type: 'door', action: 'pullout' }, undefined, '', ['NPH (Pull-out)']],
      [{ type: 'pair_door', action: 'sliding' }, undefined, '', ['NPH (Sliding)']],
      [{ type: 'door', action: 'pocket', hinge: 'left' }, undefined, '', ['NPH (Pocket)']],
    ]) {
      const design = room({ walls: [wall({ runs: [run({ width: 30, autoCount: false,
        items: [{ ...fixed('cab', 24), face, purpose, shelves: { count: 0 } }],
      })] })] });
      const line = order(design).lines[0];
      expect(line.door, JSON.stringify(face)).toBe(door);
      expect(line.comments.filter((note) => note.startsWith('NPH')), JSON.stringify(face)).toEqual(flags);
    }
  });

  it('orders alternate setup, reveals, fixed shelves, sections and construction comments by cabinet number (AO4)', () => {
    const effective = { ...woodSettings, runFlex: 0 };
    const design = room({ boxMaterial: M, walls: [wall({ runs: [run({ x: 12, width: 60, autoCount: false,
      items: [{ ...fixed('cab', 24), boxMaterial: W, reveals: { top: 8 }, purpose: 'sink',
        face: { direction: 'vertical', children: [{ type: 'door', hinge: 'right' }, { type: 'door', hinge: 'left', size: 12.3125 }] },
        interior: { direction: 'vertical', children: [{ shelves: { count: 2 } }, { shelves: { count: 0 } }],
          dividers: [{ kind: 'double_fixed', at: 12.5 }] },
        box: { top: 'overlay', bottom: 'overlay', back: 'inset', finTop: true, finBottom: true,
          finLeft: true, finRight: true } }, fixed('earlier', 24)],
    })] })], partNumberOverrides: { cab: 7, earlier: 2 },
    reportParts: { cab: { note: 'Check site dimensions' } } });
    const result = order(design, effective);
    expect(result.lines.map(({ number }) => number)).toEqual([2, 7]);
    expect(result.lines[1]).toMatchObject({ door: '', finishLeft: true, finishRight: true,
      comments: ['Second Setup (WHITE MELAMINE Box)', 'RV\'s (8" T)', '2-FS\'s (Up 12 1/8", 12 7/8")',
        'Upper Sec (Hinge-Right, 2-AS)', 'Lower Sec (Hinge-Left, NLB)',
        'Apron (8 1/2" Tall, WALNUT, Set Back 1/8")', 'Full Top', 'Top & BTM OL Left & Right',
        '3/4" Inset Back', 'Fin Top (WALNUT, Dowel)', 'Fin BTM (WALNUT, Dowel)',
        'Fin Left (WALNUT, Dowel Front Hole)', 'Fin Right (WALNUT, Dowel Front Hole)', 'Check site dimensions'],
    });
  });

  it('formats drawer fronts, roll-outs and appliance sections (AO4)', () => {
    const appliance = { ...newShape([], 'appliance'), kind: 'appliance', name: 'Oven' };
    const accessory = { ...newAccessory([], 'insert'), shapeId: appliance.id };
    const effective = { ...settings, runFlex: 0, shapes: [appliance], accessories: [accessory],
      defaultStyle: { ...settings.defaultStyle, cabinetStyleId: 14 } };
    const design = room({ walls: [wall({ runs: [run({ width: 66, autoCount: false, items: [
      { ...fixed('drawers', 30), face: { direction: 'vertical', children: [
        { direction: 'horizontal', size: 6, children: [
          { type: 'drawer_front', drawerBox: { slideId: 'accuride-3832' } }, { type: 'drawer_front' },
        ] }, { type: 'pair_door' },
      ] }, interior: { shelves: { count: 1 }, rollouts: { count: 1 } } },
      { ...fixed('oven', 30), face: { type: 'open' }, interior: { shelves: { count: 0 },
        accessories: [{ accessoryId: accessory.id }] } },
    ] })] })] });
    const lines = order(design, effective).lines;
    expect(lines[0].comments.find((note) => note.startsWith("DF's")))
      .toMatch(/Accuride 3832.*\(Jux\)$/);
    expect(lines[0].comments).toContain('1-AS');
    expect(lines[0].comments.some((note) => note.startsWith("1-RO's"))).toBe(true);
    expect(lines[1].comments.filter((note) => /^(NLB|NPH)/.test(note))).toEqual(['NLB', 'NPH (Oven)']);
  });

  it.each([
    ['Euro', 13, {
      base: { top: '1/4"', bottom: '1/8"' },
      hanging: { top: '1/4"', bottom: 'OH +1/8"' },
      wall: { top: '1/8"', bottom: 'OH +1/8"' },
      tall: { top: '1/8"', bottom: '1/8"' },
      sides: { left: '1/16"', right: '1/16"' }, horizontal: '1/8"', vertical: '1/8"',
    }, null],
    ['face frame', 14, {
      base: { top: '1 9/16"', bottom: '1 9/16"' },
      hanging: { top: '1 9/16"', bottom: '13/16"' },
      wall: { top: '1 9/16"', bottom: '13/16"' },
      tall: { top: '1 9/16"', bottom: '1 9/16"' },
      sides: { left: '13/16"', right: '13/16"' }, horizontal: '1 5/8"', vertical: '1/8"',
    }, { frameThickness: '13/16"', doorThickness: '13/16"', frameDoorGap: '1/16"', bumper: '1/16"' }],
  ])('prints %s shop reveals and frame dimensions (AO4)', (_label, cabinetStyleId, reveals, faceFrame) => {
    const result = order(room(), { ...settings, defaultStyle: { ...settings.defaultStyle, cabinetStyleId } });
    expect(result.reveals).toEqual(reveals);
    expect(result.faceFrame).toEqual(faceFrame);
  });

  it('builds the job, Alpha account and shipping header with vendor hardware left blank (AO4)', () => {
    const effective = { ...settings,
      defaultStyle: { ...settings.defaultStyle, cabinetStyleId: 14 },
      report: { ...settings.report, jobNumber: '573', companyName: 'Forever Furniture, Inc.',
        alphaFaceFrameName: 'Forever Furniture', companyContact: 'Kyle', companyAddress: '10 Shop Way',
        companyCity: 'Denver', companyState: 'CO', companyZip: '80201', companyPhone: '111',
        companyCell: '222', companyFax: '333', companyEmail: 'shop@example.com',
        shipTo: 'Job site', shipContact: 'Owner', shipCell: '444', shipAddress: '20 Job Lane',
        shipCity: 'Denver', shipState: 'CO', shipZip: '80202', residentialDelivery: true,
        liftGate: true, willCall: false },
    };
    const design = room({ name: 'Kitchen', boxMaterial: W, doorStyleId: 'thick',
      doorStyles: [{ ...settings.teamDoorStyle, id: 'thick', label: 'Thick', thickness: 1 }] });
    const before = structuredClone({ design, effective });
    const result = order(design, effective);
    expect(result).toMatchObject({ jobName: 'Cardwell - 573 KITCHEN - FACE FRAME', date: reportHeader({ room: design, settings: effective }).date,
      company: { name: 'Forever Furniture', contact: 'Kyle', address: '10 Shop Way', city: 'Denver',
        state: 'CO', zip: '80201', phone: '111', cell: '222', fax: '333', email: 'shop@example.com' },
      shipping: { to: 'Job site', contact: 'Owner', cell: '444', address: '20 Job Lane', city: 'Denver',
        state: 'CO', zip: '80202', residential: true, liftGate: true, willCall: false },
      hardware: { hingesAndPlates: false, drawerGuides: false, rolloutGuides: false,
        adjustablePins: false, fileRails: false, other: false },
      hingeBore: '', hingeStyle: '', faceFrame: { doorThickness: '1"' }, lines: [], warnings: [],
    });
    expect(order(design, effective, null).jobName).toBe('573 KITCHEN - FACE FRAME');
    expect({ design, effective }).toEqual(before);
  });

  it.each([
    [B, '', 'Edgeband: BLACK'],
    [B, '  Match the door sample  ', 'Match the door sample'],
    [W, '', "Edgeband: Alpha's Choice (sample provided)"],
    [undefined, '', "Edgeband: Alpha's Choice (sample provided)"],
  ])('orders material banding instructions and the selected alert (MT4)', (boxMaterial, edgebandAlert, expected) => {
    const effective = { ...settings, report: { ...settings.report, edgebandAlert } };
    const design = room({ boxMaterial, reportNote: '  Call before delivery  ' });
    const result = order(design, effective);
    expect(result.specialInstructions).toEqual(['Drawer Guides: Blum Tandem 562H', expected, 'Call before delivery']);
    expect(order({ ...design, reportNote: '  ' }, effective).specialInstructions)
      .toEqual(['Drawer Guides: Blum Tandem 562H', expected]);
    expect(result.warnings).toEqual([]);
  });

  it.each([
    ['one alternate material', ['second'], []],
    ['additional materials', ['third', 'second', 'shop', 'room-material'], [{ code: 'alpha-third-box-material',
      message: "Cab 3: a third box setup; the cabinet order form has two setups." }]],
  ])('selects box setups and repeats the five-piece room parts half for %s (AO6)', (_label, cabinets, warnings) => {
    const effective = woodSettings;
    const picks = { second: M, third: B, shop: B, 'room-material': W };
    const design = syncRoom(room({ boxMaterial: W, walls: [wall({ runs: [run({ autoCount: false,
      items: cabinets.map((id) => ({ ...auto(id), boxMaterial: picks[id] })) })] })],
      partNumberOverrides: { second: 2, third: 3, shop: 1, 'room-material': 4 },
      reportParts: { shop: { vendorId: 'shop' } },
    }), effective);
    const result = order(design, effective);
    expect(result.lines.every(({ kind }) => kind === 'cabinet')).toBe(true);
    expect(result.setups).toEqual(['WHITE MELAMINE', 'PREFINISHED MAPLE PLY'].map((material, index) => ({
      title: index ? '2nd Cabinet Setup' : '1st Cabinet Setup',
      box: { face: material, core: '', back: '', edge: "Alpha's Choice", shelf: material, shelfEdge: "Alpha's Choice" },
      finished: { face: 'WALNUT', core: '', back: 'WHITE MELAMINE' },
      drawer: { guides: 'Blum Tandem 562H', material: 'By others (ProBox)' },
      rollout: { guides: 'Blum Tandem 562H', material: 'By others (ProBox)' },
      doors: { face: 'By others', edge: '' }, panels: { face: 'By others', edge: '' }, grain: '',
    })));
    expect(result.warnings).toEqual(warnings);
    expect(order(room({ boxMaterial: W }), effective).setups).toEqual([result.setups[0]]);
  });

  it.each([
    { boxMaterial: { finishGroupId: 'H1' }, cabinets: [['same', { materialId: 'mat-walnut', finish: 'Ebony' }]],
      overrides: {}, reportParts: {}, effective: interiorSettings,
      setups: [['WALNUT', "Alpha's Choice"]],
      instruction: "Edgeband: Alpha's Choice (sample provided)", warnings: [] },
    { boxMaterial: W, cabinets: [['c6', B], ['c5', M], ['c3', M]],
      overrides: { c3: 3, c5: 5, c6: 6 }, reportParts: { c5: { vendorId: 'shop' } },
      setups: [['WHITE MELAMINE', "Alpha's Choice"], ['PREFINISHED MAPLE PLY', "Alpha's Choice"]],
      instruction: "Edgeband: Alpha's Choice (sample provided)",
      warnings: [{ code: 'alpha-third-box-material',
        message: 'Cab 6: a third box setup; the cabinet order form has two setups.' }] },
    { boxMaterial: { finishGroupId: 'H1' }, cabinets: [], overrides: {}, reportParts: {},
      effective: { ...interiorSettings, layerFinishGroups: [{ level: 'phase', node: { finishGroups: [
        { ...newFinishGroup([], null, 'H1'), materialId: B.materialId, finish: 'Black', edgeband: 'Walnut' },
      ] } }] },
      setups: [['BLACK MELAMINE', 'WALNUT']], instruction: 'Edgeband: WALNUT', warnings: [] },
  ])('builds Alpha setups from box picks, banding and cabinet numbers (MT4.2)',
    ({ boxMaterial, cabinets, overrides, reportParts, setups, instruction, warnings, effective = settings }) => {
      const design = room({ boxMaterial, walls: [wall({ runs: [run({ autoCount: false,
        items: cabinets.map(([id, pick]) => ({ ...auto(id), boxMaterial: pick })),
      })] })], partNumberOverrides: overrides, reportParts });
      const result = order(design, effective);
      expect(result.setups.map(({ box }) => box)).toEqual(setups.map(([text, edge]) => ({
        face: text, core: '', back: '', edge, shelf: text, shelfEdge: edge,
      })));
      expect(result.warnings).toEqual(warnings);
      expect(result.specialInstructions[1]).toBe(instruction);
      if (overrides.c3) expect(result.lines.map(({ number }) => number)).toEqual([3, 6]);
      if (setups.length === 1) {
        expect(result.lines.flatMap(({ comments }) => comments).filter((text) => text.startsWith('Second Setup'))).toEqual([]);
      }
    });

  it('lists the room slide first and each resolved drawer and rollout slide once (AO4)', () => {
    const slides = settings.slides.map((slide) => ({ ...slide, name: `Shop ${slide.model}` }));
    const effective = { ...settings, slides };
    const design = syncRoom(room({ walls: [wall({ runs: [run({ autoCount: false, items: [
      { ...auto('drawer'), face: { direction: 'vertical', size: null, children: [
        { type: 'drawer_front', size: 8, drawerBox: { slideId: 'accuride-4034' } },
        { type: 'drawer_front', size: null },
      ] } },
      { ...auto('rollouts'), face: { type: 'door', hinge: 'left' },
        interior: { rollouts: { count: 2, items: [{ slideId: 'accuride-3832' }, { slideId: 'accuride-4034' }] } } },
    ] })] })] }), effective);
    expect(order(design, effective).specialInstructions[0])
      .toBe('Drawer Guides: Shop 562H, Shop 4034, Shop 3832');
  });
});
