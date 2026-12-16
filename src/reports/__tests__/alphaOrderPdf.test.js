import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { auto, room, run, wall } from '../../test/builders.js';
import { newFinishGroup } from '../../elevation/model/finishGroups.js';
import { reportHeader } from '../header.js';
import { alphaOrder } from '../alphaOrder.js';
import { alphaOrderDocument, alphaOrderFileName } from '../alphaOrderPdf.js';
import { pdfBytes } from '../pdf.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0,
  layerFinishGroups: [{ level: 'project', node: { finishGroupId: 'W', finishGroups: [
    { ...newFinishGroup([], null, 'W'), materialId: 'mat-walnut' },
  ] } }],
  report: { ...DEFAULT_SETTINGS.report, companyContact: 'Kyle',
    companyName: 'Forever Furniture, Inc.', alphaEuroName: 'Forever Furniture', companyPhone: '111', companyFax: '333',
    companyAddress: '10 Shop Way', companyCity: 'Denver', companyState: 'CO', companyZip: '80201',
    companyCell: '222', companyEmail: 'shop@example.com', shipTo: 'Job site', shipContact: 'Owner', shipCell: '444',
    shipAddress: '20 Job Lane', shipCity: 'Denver', shipState: 'CO', shipZip: '80202',
    residentialDelivery: true, liftGate: true, willCall: true } };
const design = room({ name: 'Kitchen', boxMaterial: { materialId: 'mat-prefinished-maple' }, walls: [wall({ length: 400, runs: [run({ width: 390, autoCount: false,
  items: Array.from({ length: 12 }, (_, index) => ({ ...auto(`cab-${index}`), face: { type: 'pair_door' } })),
})] })] });
const header = reportHeader({ project: { name: 'Cardwell' }, room: design, settings,
  revision: 'Revision 2', date: new Date(2026, 11, 11) });
const order = alphaOrder(design, settings, header);

function nodes(value) {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!value || typeof value !== 'object') return [];
  return [value, ...Object.values(value).filter((entry) => typeof entry === 'object').flatMap(nodes)];
}
const texts = (value) => nodes(value).flatMap((node) => typeof node.text === 'string' ? [node.text] : []);
const fields = (value) => nodes(value).filter((node) => node.stack?.length === 3 && node.stack[2]?.canvas)
  .map((node) => [texts(node.stack[0]).join(''), texts(node.stack[1]).join('')]);
const section = (value, label) => nodes(value).find((node) => node.stack?.[0]?.columns?.[0]?.text === label);
const document = (data = order, copies = ['single']) => alphaOrderDocument(data, header, copies);

describe('Alpha cabinet order PDF', () => {
  it('paginates cabinet lists and labels every page of the selected copy (AO5)', async () => {
    expect(order.lines).toHaveLength(12);
    expect(order.setups).toHaveLength(1);
    const doc = document(order, ['cabinet_order', 'master']);
    const [master, cabinet] = doc.content;
    expect(master.pageBreak).toBeUndefined();
    expect(cabinet.pageBreak).toBe('before');
    for (const copy of doc.content) {
      expect(copy.stack).toHaveLength(3);
      expect(texts(copy.stack[0])).toContain('Customer Information');
      expect(texts(copy.stack[1])).toContain('Cabinet Setup');
      expect(copy.stack.slice(1).every((page) => page.pageBreak === 'before')).toBe(true);
      expect(copy.stack[2].table).toMatchObject({ headerRows: 1, dontBreakRows: true });
    }
    const rendered = await PDFDocument.load(await pdfBytes(doc));
    const count = rendered.getPageCount();
    const perCopy = count / 2;
    expect(perCopy).toBeGreaterThanOrEqual(3);
    for (let page = 1; page <= count; page++) {
      const withinCopy = (page - 1) % perCopy + 1;
      expect(texts(doc.header(page, count))).toEqual(page <= perCopy ? ['MASTER COPY'] : []);
      expect(texts(doc.footer(page, count))).toEqual(withinCopy <= 2 ? []
        : [`Page ${withinCopy - 2} of ${perCopy - 2}`]);
    }
  });

  it('fills the four face frame dimensions from the order (AO5)', () => {
    const framed = { ...settings, defaultStyle: { ...settings.defaultStyle, cabinetStyleId: 14 } };
    const frameOrder = alphaOrder(design, framed, reportHeader({ room: design, settings: framed }));
    const info = section(document(frameOrder).content, 'Face Frame Information');
    expect(fields(info)).toEqual([
      ['Frame Thickness:', '13/16"'], ['Banded Parts Set Back:', ' '],
      ['Door Thickness:', '13/16"'], ['PH Set Back:', ' '],
      ['Frame & Door GAP:', '1/16"'], ['Bumper Thickness:', '1/16"'],
      ['Drawer-Slide Set Back:', ' '], ['Mid-Spreader Location:', ' '],
      ['Drawer Clip:', ' '], ['Roll Out Block:', ' '],
    ]);
  });

  it('leaves four unlabeled face frame rows for Euro orders (AO5)', () => {
    expect(order.faceFrame).toBeNull();
    const info = section(document().content, 'Face Frame Information');
    expect(info.stack.slice(2)).toHaveLength(4);
    expect(fields(info)).toEqual(Array.from({ length: 8 }, () => ['', ' ']));
  });

  it('inserts the second cabinet setup after the first setup (AO5)', () => {
    const alternateDesign = structuredClone(design);
    alternateDesign.walls[0].runs[0].grid.cells[0].node.boxMaterial = { materialId: 'mat-white-melamine' };
    const alternate = alphaOrder(alternateDesign, settings, header);
    const [copy] = document(alternate).content;
    expect(copy.stack).toHaveLength(4);
    expect(texts(copy.stack[0])).toContain('Customer Information');
    expect(texts(copy.stack[1])).toContain('Cabinet Setup');
    expect(texts(copy.stack[2])).toContain('2nd Cabinet Setup');
    expect(fields(section(copy.stack[1], 'Cabinet Box Material'))[0]).toEqual(['Face', 'PREFINISHED MAPLE PLY']);
    expect(fields(section(copy.stack[2], 'Cabinet Box Material'))[0]).toEqual(['Face', 'WHITE MELAMINE']);
    expect(copy.stack[3].table.dontBreakRows).toBe(true);
  });

  it.each([
    { door: 'Pair', finishRight: true, ends: 'U - F', hinge: 'P', comments: ['NLB'] },
    { door: '', finishRight: false, ends: 'U - U', hinge: '*', comments: ['NLB'] },
    { door: 'Glass (H-R)', finishRight: false, ends: 'U - U', hinge: 'R', comments: ['Glass (H-R)', 'NLB'] },
  ])('prints $door hinge and $ends finished sides with cabinet comments (AO5)', ({ door, finishRight, ends, hinge, comments }) => {
    const line = { ...order.lines[0], finishLeft: false, finishRight, door,
      width: '22 1/2', height: '30 1/2', depth: '24', comments: ['NLB'] };
    const table = document({ ...order, lines: [line] }).content[0].stack[2].table;
    const block = table.body[1][0].stack;
    expect(block[1].table.body[0].map(({ text }) => text)).toEqual([
      String(line.number), '1', line.name, ends, hinge, '22 1/2', '30 1/2', '24', '',
    ]);
    expect(block[3].table.body.map(([{ text }]) => text)).toEqual(comments);
  });

  it('uses the Alpha account, delivery picks, instructions and reveal values on customer information (AO5)', () => {
    const customer = document().content[0].stack[0];
    expect(fields(customer).slice(0, 10)).toEqual([
      ['Company:', order.company.name], ['Contact:', 'Kyle'], ['Address:', '10 Shop Way'], ['City:', 'Denver'],
      ['Zip:', '80201'], ['State:', 'CO'], ['Phone #:', order.company.phone], ['Cell #:', '222'],
      ['Fax #:', order.company.fax], ['Email:', 'shop@example.com'],
    ]);
    expect(fields(section(customer, 'Shipping Information'))).toEqual([
      ['Ship To:', 'Job site'], ['Contact:', 'Owner'], ['Cell #:', '444'], ['Address:', '20 Job Lane'],
      ['City:', 'Denver'], ['Zip:', '80202'], ['State:', 'CO'],
    ]);
    expect(texts(section(customer, 'Shipping Information'))).toContain('X');
    const shippingChecks = nodes(section(customer, 'Shipping Information')).filter((node) => node.canvas?.[0]?.type === 'rect');
    expect(shippingChecks.slice(1).map(({ canvas }) => canvas.length)).toEqual([3, 3]);
    const hardware = nodes(section(customer, 'Provided Hardware')).filter((node) => node.canvas?.[0]?.type === 'rect');
    expect(hardware.slice(1)).toHaveLength(6);
    expect(hardware.slice(1).every(({ canvas }) => canvas.length === 1)).toBe(true);
    for (const instruction of order.specialInstructions) {
      expect(texts(section(customer, 'Special Instructions:'))).toContain(instruction);
    }
    expect(fields(section(customer, 'Reveals'))).toEqual([
      ['Top:', order.reveals.base.top], ['BTM:', order.reveals.base.bottom],
      ['Top:', order.reveals.wall.top], ['BTM:', order.reveals.wall.bottom],
      ['Top:', order.reveals.hanging.top], ['BTM:', order.reveals.hanging.bottom],
      ['Top:', order.reveals.tall.top], ['BTM:', order.reveals.tall.bottom],
      ['Left:', order.reveals.sides.left], ['Right:', order.reveals.sides.right],
      ['Horizontal:', order.reveals.horizontal], ['Vertical:', order.reveals.vertical],
    ]);
    expect(order.date).toBe(header.date);
    expect(texts(customer)).toContain(header.date);
  });

  it('prints part rows with blank side and hinge cells and setup faces, edges and grain (AO6)', async () => {
    const part = { kind: 'part', number: 13, qty: 1, name: 'Filler', width: '7', height: '31', depth: '3/4',
      comments: ['Band 2-Widths & 1-Height', 'Check sample'] };
    const setup = { ...order.setups[0],
      doors: { face: 'WALNUT - EBONY', edge: 'Walnut band' },
      panels: { face: 'WALNUT - EBONY', edge: 'Walnut band' }, grain: 'Horizontal' };
    const doc = document({ ...order, setups: [setup], lines: [part] });
    const [, setupPage, list] = doc.content[0].stack;
    for (const label of ['Door & Drawer Front (DF)', 'Panels / Fillers / Parts']) {
      expect(fields(section(setupPage, label))).toEqual([['Face', 'WALNUT - EBONY'], ['Core', ' '], ['Back', ' ']]);
    }
    for (const label of ['Door Edge', 'End Panel Edge']) {
      expect(fields(section(setupPage, label))).toEqual([['Name/#', 'Walnut band'], ['Thickness', ' ']]);
    }
    expect(fields(setupPage)).toContainEqual(['Grain:', 'Horizontal']);
    const block = list.table.body[1][0].stack;
    expect(block[1].table.body[0].map(({ text }) => text)).toEqual([
      '13', '1', 'Filler', '', '', '7', '31', '3/4', '',
    ]);
    expect(block[3].table.body.map(([{ text }]) => text)).toEqual(part.comments);
    expect((await PDFDocument.load(await pdfBytes(doc))).getPageCount()).toBe(3);
  });

  it('prints setup materials with blank write-ins and names the Alpha order download (AO5)', () => {
    const setup = document().content[0].stack[1];
    expect(fields(section(setup, 'Cabinet Box Material'))).toEqual([['Face', 'PREFINISHED MAPLE PLY'], ['Core', ' '], ['Back', ' ']]);
    expect(fields(section(setup, 'Box Edge'))).toEqual([['Name/#', "Alpha's Choice"], ['Thickness', ' ']]);
    expect(fields(section(setup, 'Adjustable Shelf (AS)'))).toEqual([
      ['Material', 'PREFINISHED MAPLE PLY'], ['AS Edge', "Alpha's Choice"], ['Thickness', ' '], ['AS Pin Style:', ' '],
    ]);
    for (const label of ['Finished Left (FL) & Right Sides (FR)', 'Finished Wall Bottom']) {
      expect(fields(section(setup, label))).toEqual([['Face (Finished)', 'WALNUT'], ['Core', ' '], ['Back (Interior)', 'PREFINISHED MAPLE PLY']]);
    }
    for (const label of ['Drawer Box (DRW)', 'Roll Out Drawer Box (RO)']) {
      expect(fields(section(setup, label))).toEqual([['Guides', 'Blum Tandem 562H'], ['Material', 'By others (ProBox)'], ['BTMs', ' ']]);
    }
    for (const label of ['Door & Drawer Front (DF)', 'Panels / Fillers / Parts']) {
      expect(fields(section(setup, label))).toEqual([['Face', 'By others'], ['Core', ' '], ['Back', ' ']]);
    }
    expect(alphaOrderFileName(header, 'Kitchen', settings.vendors)).toBe('Cardwell - Kitchen - Alpha Cabinet Order.pdf');
    expect(alphaOrderFileName({ job: '' }, 'A/B', settings.vendors)).toBe('Room - A-B - Alpha Cabinet Order.pdf');
    const vendors = settings.vendors.map((vendor) => vendor.id === 'alpha' ? { ...vendor, name: 'ACC' } : vendor);
    expect(alphaOrderFileName(header, 'Kitchen', vendors)).toBe('Cardwell - Kitchen - ACC Cabinet Order.pdf');
    expect(alphaOrderFileName(header, 'Kitchen', [])).toBe('Cardwell - Kitchen - Cabinet Order.pdf');
  });
});
