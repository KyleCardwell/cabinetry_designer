import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { resolveSettings } from '../../elevation/model/settingsResolve.js';
import { auto, room as buildRoom, run, wall } from '../../test/builders.js';
import { reportHeader } from '../header.js';
import { newFinishGroup } from '../../elevation/model/finishGroups.js';
import { alphaOrder } from '../alphaOrder.js';
import { sheetSpec } from '../../elevation/model/drawingPayload.js';
import { syncRoom } from '../../elevation/model/room.js';
import { finishWarnings } from '../finishWarnings.js';

const P = { ...newFinishGroup([], null, 'P'), materialId: 'mat-paint-grade', finish: 'SW Alabaster' };
const W2 = { ...newFinishGroup([P], null, 'W2'), materialId: 'mat-walnut', finish: 'Natural',
  wireBrushed: true, grain: 'vertical' };

const project = { name: 'Cardwell', address: '4311 W 8480 S, West Jordan, UT 84088' };
const room = buildRoom({ name: 'Kitchen', finishGroupId: 'P', boxMaterial: { materialId: 'mat-white-melamine' } });
const settings = {
  ...DEFAULT_SETTINGS,
  layerFinishGroups: [{ level: 'project', node: { finishGroups: [P, W2] } }],
  report: {
    ...DEFAULT_SETTINGS.report,
    jobNumber: '573',
    edgebandAlert: '',
  },
};
const input = { project, room, settings, revision: null, date: new Date(2026, 9, 15) };

it.each([
  { pick: null, wood: '', finish: '', warning: 'No finish group picked for this room; Wood and Finish print blank.' },
  { pick: P.id, wood: 'PAINT GRADE', finish: 'SW ALABASTER',
    warning: 'Parts 2: a picked finish group was removed; using the next one up.' },
])('prints resolved room text and warns for missing or removed part picks (MT6)', ({ pick, wood, finish, warning }) => {
  const design = buildRoom({ finishGroupId: pick, boxMaterial: room.boxMaterial,
    walls: [wall({ runs: [run({ autoCount: false, top: 'none', overrides: { toeKickHeight: 0 },
      ends: { left: { type: 'none' }, right: { type: 'none' } },
      items: [{ ...auto('cab'), box: { finLeft: true } }, { id: 'panel', kind: 'panel', width: 18, depth: 0.75 }],
    })] })], partNumberOverrides: { cab: 1, panel: 2 },
    reportParts: pick ? { panel: { finishGroupId: 'removed' } } : {},
  });
  const header = reportHeader({ ...input, room: design });
  expect(header).toMatchObject({ wood, finish });
  expect(header.warnings.map(({ message }) => message)).toEqual([warning]);
  expect(sheetSpec(design, settings)).toMatchObject({ wood, finish });
  if (!pick) expect(alphaOrder(design, settings, header).lines[0].comments).toContain('Fin Left (Dowel Front Hole)');
});

it.each([[P, W2]])('uses the first group for setup sheets and each cabinet group for finished comments (MT6)', (first, second) => {
  const design = buildRoom({ finishGroupId: first.id, boxMaterial: room.boxMaterial, walls: [wall({
    runs: [first, second].map((group, index) => run({ id: `run-${index}`, x: index * 60, width: 60,
      autoCount: false, finishGroupId: group.id, top: 'none', overrides: { toeKickHeight: 0 },
      items: [{ ...auto(`cab-${index}`), box: { finLeft: true } }],
    })),
  })] });
  const header = reportHeader({ ...input, room: design });
  const order = alphaOrder(design, settings, header);
  expect(order.setups[0].finished.face).toBe('PAINT GRADE');
  expect(order.lines[0].comments).toContain('Fin Left (PAINT GRADE, Dowel Front Hole)');
  expect(order.lines[1].comments).toContain('Fin Left (WALNUT - WIRE BRUSHED, Dowel Front Hole)');
  expect(header).toMatchObject({ wood: 'PAINT GRADE / WALNUT - VERTICAL GRAIN - WIRE BRUSHED', finish: 'SW ALABASTER / NATURAL' });
  const longSettings = { ...settings, materials: settings.materials.map((material) => ({ ...material, name: 'X'.repeat(100) })),
    layerFinishGroups: [{ level: 'project', node: { finishGroups: [{ ...first, finish: 'Z'.repeat(60) }, { ...second, finish: 'Y'.repeat(60) }] } }],
  };
  const longHeader = reportHeader({ ...input, room: design, settings: longSettings });
  expect(longHeader.wood.length).toBeGreaterThan(80);
  expect(longHeader.finish.length).toBeGreaterThan(80);
  expect(sheetSpec(design, longSettings)).toMatchObject({ wood: 'X'.repeat(80), finish: `${'Z'.repeat(60)} / ${'Y'.repeat(17)}` });
});

it('collects partial group, missing material and removed box warnings once with part numbers (MT6)', () => {
  const design = buildRoom({ boxMaterial: { materialId: 'removed' }, walls: [wall({ runs: [run({
    autoCount: false, top: 'none', overrides: { toeKickHeight: 0 },
    ends: { left: { type: 'none' }, right: { type: 'none' } },
    items: [{ ...auto('cab1'), finishGroupId: P.id, boxMaterial: { finishGroupId: 'removed' } },
      { ...auto('cab2'), finishGroupId: P.id }, auto('cab3')],
  })] })], partNumberOverrides: { cab1: 7, cab2: 2, cab3: 4 } });
  for (const materialId of [null, 'removed']) {
    const effective = { ...settings, layerFinishGroups: [{ level: 'project', node: {
      finishGroups: [{ ...P, materialId, displayLabel: 'Proj A' }],
    } }] };
    expect(finishWarnings(design, effective)).toEqual([
      { code: 'finish-group-missing', message: 'No finish group for parts 4; their Wood and Finish print blank.' },
      { code: 'finish-group-material-missing', message: 'Proj A has no material; its Wood prints blank.' },
      { code: 'box-material-unknown', message: "The room's picked box material was removed; using the next one up." },
      { code: 'box-material-unknown', message: "Cab 7: its picked box material was removed; using the room's." },
      { code: 'box-material-missing', message: 'No box material picked for this room.' },
    ]);
  }
});

it.each([
  ['phase', { finishGroupId: 'removed' }, { finishGroups: [P], finishGroupId: 'P' }, {},
    ["The phase's default finish group was removed; using the project's."]],
  ['room', {}, { finishGroups: [P], finishGroupId: 'P' }, { finishGroupId: 'removed' },
    ["The room's picked finish group was removed; using the next one up."]],
  ['overridden phase', { finishGroupId: 'removed' }, { finishGroups: [P] }, { finishGroupId: 'P' }, []],
])('names the %s level whose finish group pick was removed (MT6.1)', (_name, phase, projectNode, picks, messages) => {
  const design = buildRoom({ boxMaterial: room.boxMaterial, ...picks,
    walls: [wall({ runs: [run({ autoCount: false, items: [auto('cab')] })] })] });
  const effective = { ...settings, layerFinishGroups: [{ level: 'phase', node: phase }, { level: 'project', node: projectNode }] };
  expect(finishWarnings(design, effective).map(({ message }) => message)).toEqual(messages);
});

it.each([
  ['phase', { finishGroupId: 'removed' }, { materialId: 'mat-white-melamine' },
    ["The phase's default box material was removed; using the project's."]],
  ['project', undefined, { materialId: 'removed' },
    ["The project's default box material was removed; pick one in Project settings.", 'No box material picked for this room.']],
])('names the %s level whose default box material was removed (MT6.2)', (_name, phaseBox, projectBox, messages) => {
  const effective = { ...settings, layerBoxMaterials: [{ level: 'phase', node: { boxMaterial: phaseBox } },
    { level: 'project', node: { boxMaterial: projectBox } }] };
  expect(finishWarnings(buildRoom({ finishGroupId: 'P' }), effective).map(({ message }) => message)).toEqual(messages);
});

describe('report header', () => {
  it.each([
    [{ materialId: 'mat-white-melamine' }, 'WHITE MELAMINE', 'mat-white-melamine'],
    [{ finishGroupId: 'P1' }, 'MDF', 'mat-paint-grade'],
    [{ finishGroupId: 'H1' }, 'WALNUT - NATURAL', 'mat-walnut'],
  ])('builds report and drawing headers from the room box pick and finish (MT4.2)', (boxMaterial, boxes, materialId) => {
    const effective = { ...settings, layerFinishGroups: [
      { level: 'project', node: { finishGroups: [
        { ...newFinishGroup([], null, 'P1'), materialId: 'mat-paint-grade', finish: 'SW Alabaster' },
      ] } },
      { level: 'phase', node: { finishGroups: [
        { ...newFinishGroup([], null, 'H1'), materialId: 'mat-walnut', finish: 'Natural' },
      ] } },
    ] };
    const design = syncRoom(buildRoom({ ...room, finishGroupId: 'P1', boxMaterial,
      walls: [wall({ runs: [run({ autoCount: false, items: [auto('cab')] })] })],
    }), effective);
    expect(sheetSpec(design, effective)).toMatchObject({ interiors: boxes, wood: 'PAINT GRADE', finish: 'SW ALABASTER' });
    expect(reportHeader({ ...input, room: design, settings: effective })).toEqual({
      job: 'Cardwell',
      jobNumber: '573',
      address: '4311 W 8480 S, West Jordan, UT 84088',
      room: 'KITCHEN',
      orderRoom: '573 KITCHEN',
      wood: 'PAINT GRADE',
      finish: 'SW ALABASTER',
      warnings: [],
      boxes,
      boxMaterial: settings.materials.find(({ id }) => id === materialId),
      edgebandAlert: null,
      faceFrame: false,
      vendorNames: { cabinetOrder: 'Alpha', doorOrder: 'Stillwater', doorCheckIn: 'Alpha', drawerBoxOrder: 'ProBox' },
      drawerBoxOrder: DEFAULT_SETTINGS.drawerBoxOrder,
      company: { name: '', address: '', city: '', state: '', zip: '', phone: '', fax: '', cell: '', email: '', contact: '' },
      alphaAccount: '',
      shipping: { to: '', contact: '', cell: '', address: '', city: '', state: '', zip: '',
        residential: false, liftGate: false, willCall: false },
      date: '10/15/2026',
      revision: null,
    });
  });

  it.each([W2])('labels face frame rooms and prints group grain and wire brushing without a Job # (MT6)', (group) => {
    for (const cabinetStyleId of [14, 15]) {
      expect(reportHeader({
        ...input,
        room: { ...room, finishGroupId: group.id },
        settings: {
          ...settings,
          defaultStyle: { ...settings.defaultStyle, cabinetStyleId },
          report: { ...settings.report, jobNumber: '' },
        },
      })).toMatchObject({
        faceFrame: true,
        room: 'KITCHEN - FACE FRAME',
        orderRoom: 'KITCHEN - FACE FRAME',
        wood: 'WALNUT - VERTICAL GRAIN - WIRE BRUSHED',
        finish: 'NATURAL',
      });
      expect(sheetSpec({ ...room, finishGroupId: group.id }, settings)).toMatchObject({
        wood: 'WALNUT - VERTICAL GRAIN - WIRE BRUSHED', finish: 'NATURAL',
      });
    }
  });

  it('leaves job and address blank without a project', () => {
    expect(reportHeader({ ...input, project: null })).toMatchObject({ job: '', address: '' });
  });

  it('trims only Job # and the alert, preserves typed text and revision, and defaults to today', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(2026, 0, 5, 23, 30));
    try {
      const report = {
        ...settings.report,
        jobNumber: ' 573 ',
        edgebandAlert: '  Match edge  ',
        companyName: 'Forever Furniture, Inc.',
        companyPhone: ' (801) 555-0123 ',
        companyFax: '801-555-0124',
      };
      expect(reportHeader({
        ...input, settings: { ...settings, report }, date: undefined, revision: 'Issued v2',
      })).toMatchObject({
        jobNumber: '573',
        orderRoom: '573 KITCHEN',
        edgebandAlert: 'Match edge',
        boxes: 'WHITE MELAMINE',
        company: {
          name: 'Forever Furniture, Inc.', phone: ' (801) 555-0123 ', fax: '801-555-0124',
        },
        date: '01/05/2026',
        revision: 'Issued v2',
      });
      expect(reportHeader({
        ...input,
        settings: { ...settings, report: { ...report, jobNumber: '  ', edgebandAlert: '  ' } },
      })).toMatchObject({ jobNumber: '', orderRoom: 'KITCHEN', edgebandAlert: null });
    } finally {
      vi.useRealTimers();
    }
  });
});


it('includes face-frame, company address and ProBox defaults (IN11a)', () => {
  expect(reportHeader({
    ...input,
    room: buildRoom({ name: 'Kitchen Opt 2' }),
    settings: {
      ...settings,
      defaultStyle: { ...settings.defaultStyle, cabinetStyleId: 14 },
      report: { ...settings.report, companyAddress: '4311 W 8480 S',
        companyCity: 'West Jordan', companyState: 'UT', companyZip: '84088' },
    },
  })).toMatchObject({
    job: 'Cardwell', faceFrame: true, orderRoom: '573 KITCHEN OPT 2 - FACE FRAME',
    company: { address: '4311 W 8480 S', city: 'West Jordan', state: 'UT', zip: '84088' },
    drawerBoxOrder: { sideThickness: '5/8"' },
  });
});

it('carries a room box-spec override and fills missing header leaves (IN11a)', () => {
  const effective = resolveSettings([
    { level: 'team', values: { drawerBoxOrder: { assembly: 'Shop finish' } } },
    { level: 'room', values: { drawerBoxOrder: { sideMaterial: 'Soft Maple' } } },
  ]);
  expect(reportHeader({ ...input, settings: effective }).drawerBoxOrder).toEqual({
    ...DEFAULT_SETTINGS.drawerBoxOrder, sideMaterial: 'Soft Maple', assembly: 'Shop finish',
  });
  const partial = { ...settings, drawerBoxOrder: { sideMaterial: 'Soft Maple' } };
  const header = reportHeader({ ...input, settings: partial });
  expect(header.drawerBoxOrder).toEqual({ ...DEFAULT_SETTINGS.drawerBoxOrder, sideMaterial: 'Soft Maple' });
  expect(partial.drawerBoxOrder).toEqual({ sideMaterial: 'Soft Maple' });
  const { drawerBoxOrder, ...older } = settings;
  expect(reportHeader({ ...input, settings: older }).drawerBoxOrder).toEqual(drawerBoxOrder);
});

it('picks the Alpha account for the room style, falling back to the company name, and carries shipping (AO1)', () => {
  const report = { ...settings.report, companyName: 'Forever Furniture, Inc.', alphaEuroName: 'Forever Furniture',
    alphaFaceFrameName: 'Forever Furniture 1 1/2"', companyContact: 'Wade/Tyler', willCall: true, shipTo: 'Jobsite' };
  const faceFrame = { ...settings.defaultStyle, cabinetStyleId: 14 };
  expect(reportHeader({ ...input, settings: { ...settings, report } }).alphaAccount).toBe('Forever Furniture');
  expect(reportHeader({ ...input, settings: { ...settings, defaultStyle: faceFrame, report } }).alphaAccount)
    .toBe('Forever Furniture 1 1/2"');
  expect(reportHeader({ ...input, settings: { ...settings, report: { ...report, alphaEuroName: '  ' } } })
    .alphaAccount).toBe('Forever Furniture, Inc.');
  expect(reportHeader({ ...input, settings: { ...settings, report } })).toMatchObject({
    company: { contact: 'Wade/Tyler' }, shipping: { to: 'Jobsite', willCall: true, liftGate: false },
  });
});
