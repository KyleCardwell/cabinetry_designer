import { describe, expect, it, vi } from 'vitest';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { resolveSettings } from '../../elevation/model/settingsResolve.js';
import { room as buildRoom } from '../../test/builders.js';
import { reportHeader } from '../header.js';

const project = { name: 'Cardwell', address: '4311 W 8480 S, West Jordan, UT 84088' };
const room = buildRoom({ name: 'Kitchen', boxMaterial: { materialId: 'mat-white-melamine' } });
const settings = {
  ...DEFAULT_SETTINGS,
  report: {
    ...DEFAULT_SETTINGS.report,
    jobNumber: '573',
    wood: 'PAINT GRADE',
    finish: 'SW6885 - KNOCKOUT ORANGE',
    wireBrushed: false,
    edgebandAlert: '',
  },
};
const input = { project, room, settings, revision: null, date: new Date(2026, 9, 15) };

describe('report header', () => {
  it.each([
    [{ materialId: 'mat-white-melamine' }, 'WHITE MELAMINE'],
    [undefined, ''],
    [{ materialId: 'mat-textured-melamine', finish: 'Egger Nebraska Oak' }, 'EGGER NEBRASKA OAK MELAMINE'],
  ])('builds the Euro kitchen header with the room box material (MT4)', (boxMaterial, boxes) => {
    expect(reportHeader({ ...input, room: { ...room, boxMaterial } })).toEqual({
      job: 'Cardwell',
      jobNumber: '573',
      address: '4311 W 8480 S, West Jordan, UT 84088',
      room: 'KITCHEN',
      orderRoom: '573 KITCHEN',
      wood: 'PAINT GRADE',
      finish: 'SW6885 - KNOCKOUT ORANGE',
      boxes,
      boxMaterial: settings.materials.find(({ id }) => id === boxMaterial?.materialId) ?? null,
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

  it('labels both face frame styles and wire brushed wood without a Job #', () => {
    for (const cabinetStyleId of [14, 15]) {
      expect(reportHeader({
        ...input,
        settings: {
          ...settings,
          defaultStyle: { ...settings.defaultStyle, cabinetStyleId },
          report: { ...settings.report, jobNumber: '', wireBrushed: true },
        },
      })).toMatchObject({
        faceFrame: true,
        room: 'KITCHEN - FACE FRAME',
        orderRoom: 'KITCHEN - FACE FRAME',
        wood: 'PAINT GRADE - WIRE BRUSHED',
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
        wood: 'Maple',
        finish: ' Clear ',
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
        wood: 'Maple',
        finish: ' Clear ',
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
    room: { name: 'Kitchen Opt 2' },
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
