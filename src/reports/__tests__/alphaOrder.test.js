import { describe, expect, it } from 'vitest';
import { auto, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { syncRoom } from '../../elevation/model/room.js';
import { reportHeader } from '../header.js';
import { alphaOrder } from '../alphaOrder.js';

const settings = DEFAULT_SETTINGS;

function order(design, effective = settings, project = { name: 'Cardwell' }) {
  return alphaOrder(design, effective, reportHeader({ project, room: design, settings: effective, revision: null }));
}

describe('Alpha order data', () => {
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
    const design = room({ name: 'Kitchen', doorStyleId: 'thick',
      doorStyles: [{ ...settings.teamDoorStyle, id: 'thick', label: 'Thick', thickness: 1 }] });
    const before = structuredClone({ design, effective });
    const result = order(design, effective);
    expect(result).toMatchObject({ jobName: 'Cardwell - 573 KITCHEN - FACE FRAME', date: '',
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
    ['Black Melamine', '', 'Edgeband: BLACK'],
    ['bLaCk Melamine', '  Match the door sample  ', 'Match the door sample'],
    ['White Melamine', '', "Edgeband: Alpha's Choice (sample provided)"],
  ])('orders instructions for %s and the selected edgeband alert (AO4)', (boxMaterial, edgebandAlert, expected) => {
    const effective = { ...settings, report: { ...settings.report, boxMaterial, edgebandAlert } };
    expect(order(room({ reportNote: '  Call before delivery  ' }), effective).specialInstructions)
      .toEqual(['Drawer Guides: Blum Tandem 562H', expected, 'Call before delivery']);
    expect(order(room({ reportNote: '  ' }), effective).specialInstructions)
      .toEqual(['Drawer Guides: Blum Tandem 562H', expected]);
  });

  it.each([
    ['one alternate material', ['second'], []],
    ['additional materials', ['third', 'second', 'shop', 'room-material'], [{ code: 'alpha-third-box-material',
      message: "Cab 3: a third box material; Alpha's form has two setups." }]],
  ])('selects two box setups by cabinet number for %s (AO4)', (_label, cabinets, warnings) => {
    const effective = { ...settings, report: { ...settings.report, boxMaterial: 'White Melamine', wood: 'Maple' } };
    const design = syncRoom(room({ walls: [wall({ runs: [run({ autoCount: false,
      items: cabinets.map(auto) })] })],
    partNumberOverrides: { second: 2, third: 3, shop: 1, 'room-material': 4 },
    reportParts: { second: { boxes: 'White Oak Veneer' }, third: { boxes: 'Walnut Veneer' },
      shop: { boxes: 'Birch Ply', shopBuilt: true }, orphan: { boxes: 'Birch Ply' } },
    }), effective);
    const result = order(design, effective);
    expect(result.setups).toEqual(['White Melamine', 'White Oak Veneer'].map((material, index) => ({
      title: index ? '2nd Cabinet Setup' : '1st Cabinet Setup',
      box: { face: material, core: '', back: '', edge: "Alpha's Choice", shelf: material, shelfEdge: "Alpha's Choice" },
      finished: { face: 'Maple', core: '', back: 'White Melamine' },
      drawer: { guides: 'Blum Tandem 562H', material: 'By others (ProBox)' },
      rollout: { guides: 'Blum Tandem 562H', material: 'By others (ProBox)' },
      doors: { face: 'By others' }, panels: { face: 'By others' },
    })));
    expect(result.warnings).toEqual(warnings);
    expect(order(room(), effective).setups).toEqual([result.setups[0]]);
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
