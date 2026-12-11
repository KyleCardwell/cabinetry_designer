import { describe, expect, it } from 'vitest';
import { PDFDocument } from 'pdf-lib';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { auto, room, run, wall } from '../../test/builders.js';
import { reportHeader } from '../header.js';
import { alphaOrder } from '../alphaOrder.js';
import { alphaOrderDocument, alphaOrderFileName } from '../alphaOrderPdf.js';
import { pdfBytes } from '../pdf.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0,
  report: { ...DEFAULT_SETTINGS.report, wood: 'Maple', boxMaterial: 'White Melamine', companyContact: 'Kyle',
    companyName: 'Forever Furniture, Inc.', alphaEuroName: 'Forever Furniture', companyPhone: '111', companyFax: '333',
    companyAddress: '10 Shop Way', companyCity: 'Denver', companyState: 'CO', companyZip: '80201',
    companyCell: '222', companyEmail: 'shop@example.com', shipTo: 'Job site', shipContact: 'Owner', shipCell: '444',
    shipAddress: '20 Job Lane', shipCity: 'Denver', shipState: 'CO', shipZip: '80202',
    residentialDelivery: true, liftGate: true, willCall: true } };
const design = room({ name: 'Kitchen', walls: [wall({ length: 400, runs: [run({ width: 390, autoCount: false,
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
const fields = (value) => nodes(value).filter((node) => node.table?.widths.join() === 'auto,*')
  .map((node) => node.table.body[0].map(({ text }) => text));
const section = (value, label) => nodes(value).find((node) => node.stack?.[0]?.text === label);
const document = (data = order, copies = ['single']) => alphaOrderDocument(data, header, copies);

describe('Alpha cabinet order PDF', () => {
  it('paginates twelve cabinet blocks into four pages per selected copy (AO5)', async () => {
    expect(order.lines).toHaveLength(12);
    const doc = document(order, ['cabinet_order', 'master']);
    expect(doc).toMatchObject({ pageSize: 'LETTER', pageOrientation: 'portrait', pageMargins: [18, 18, 18, 36] });
    expect(doc.content).toHaveLength(2);
    const [master, cabinet] = doc.content;
    expect(master.pageBreak).toBeUndefined();
    expect(cabinet.pageBreak).toBe('before');
    for (const copy of doc.content) {
      expect(copy.stack).toHaveLength(3);
      expect(copy.stack.slice(1).every((page) => page.pageBreak === 'before')).toBe(true);
      expect(copy.stack[2].table).toMatchObject({ headerRows: 2, dontBreakRows: true });
    }
    expect(texts(master)).toContain('MASTER COPY');
    expect(texts(cabinet)).not.toContain('MASTER COPY');
    const rendered = await PDFDocument.load(await pdfBytes(doc));
    expect(rendered.getPageCount()).toBe(8);
    for (let page = 1; page <= 8; page++) {
      expect(texts(doc.footer(page, 8))).toContain(`Page ${(page - 1) % 4 + 1} of 4`);
    }
  });

  it('fills the four face frame dimensions from the order (AO5)', () => {
    const framed = { ...settings, defaultStyle: { ...settings.defaultStyle, cabinetStyleId: 14 } };
    const frameOrder = alphaOrder(design, framed, reportHeader({ room: design, settings: framed }));
    const info = section(document(frameOrder).content, 'Face Frame Information');
    expect(fields(info)).toEqual([
      ['Frame Thickness', '13/16"'], ['Door Thickness', '13/16"'], ['Frame & Door GAP', '1/16"'],
      ['Drawer-Slide Set Back', ' '], ['Drawer Clip | Banded Parts Set Back', ' '], ['PH Set Back', ' '],
      ['Bumper Thickness', '1/16"'], ['Mid-Spreader Location', ' '], ['Roll Out Block', ' '],
    ]);
  });

  it('inserts the second cabinet setup after the first setup (AO5)', () => {
    const alternate = alphaOrder({ ...design, reportParts: { 'cab-0': { boxes: 'Walnut Ply' } } }, settings, header);
    const [copy] = document(alternate).content;
    expect(copy.stack).toHaveLength(4);
    expect(copy.stack.slice(0, 3).map((page) => page.stack[1].text))
      .toEqual(['Customer Information', 'Cabinet Setup', '2nd Cabinet Setup']);
    expect(fields(section(copy.stack[1], 'Cabinet Box Material'))[0]).toEqual(['Face', 'White Melamine']);
    expect(fields(section(copy.stack[2], 'Cabinet Box Material'))[0]).toEqual(['Face', 'Walnut Ply']);
    expect(copy.stack[3].table.dontBreakRows).toBe(true);
  });

  it('places finished right and pair doors beside each cabinet’s dimensions and comments (AO5)', () => {
    const data = { ...order, lines: [{ ...order.lines[0], finishLeft: false, finishRight: true, door: 'Pair',
      width: '22 1/2', height: '30 1/2', depth: '24', comments: ['NLB', 'Full Top', 'Fin Right (Maple, Dowel Front Hole)'] }] };
    const table = document(data).content[0].stack[2].table;
    expect(table.body[1].map(({ text }) => text)).toEqual(['#', 'Qty', 'Name', 'W', 'H', 'D', 'Finish-Ends L', 'R', 'Comments']);
    const row = table.body[2];
    expect(row.slice(0, 6).map(({ text }) => text)).toEqual([
      String(data.lines[0].number), '1', data.lines[0].name, '22 1/2', '30 1/2', '24',
    ]);
    expect(row[6].colSpan).toBe(2);
    expect(row[6].stack[0].columns.map(({ text }) => text)).toEqual(['', 'F']);
    expect(row[6].stack[1]).toMatchObject({ text: 'Pair', fontSize: 8 });
    expect(row[8].stack.map(({ text }) => text)).toEqual(data.lines[0].comments);
  });

  it('uses the Alpha account, delivery picks, instructions and reveal values on customer information (AO5)', () => {
    const customer = document().content[0].stack[0];
    expect(fields(section(customer, 'Company Information'))).toEqual([
      ['Company', order.company.name], ['Contact', 'Kyle'], ['Address', '10 Shop Way'], ['City', 'Denver'],
      ['Zip / State', '80201 / CO'], ['Phone #', order.company.phone], ['Cell #', '222'],
      ['Fax #', order.company.fax], ['Email', 'shop@example.com'],
    ]);
    expect(fields(section(customer, 'Shipping Information'))).toEqual([
      ['Ship To', 'Job site'], ['Contact', 'Owner'], ['Cell #', '444'], ['Address', '20 Job Lane'],
      ['City', 'Denver'], ['Zip / State', '80202 / CO'], ['Will Call:', 'X'],
    ]);
    const shippingBoxes = nodes(section(customer, 'Shipping Information')).filter((node) => node.canvas);
    expect(shippingBoxes.map(({ canvas }) => canvas.length)).toEqual([3, 3]);
    const hardware = nodes(section(customer, 'Provided Hardware')).filter((node) => node.canvas);
    expect(hardware).toHaveLength(6);
    expect(hardware.every(({ canvas }) => canvas.length === 1)).toBe(true);
    expect(fields(section(customer, 'Special Instructions')).map(([, value]) => value))
      .toEqual([...order.specialInstructions, ...Array(6 - order.specialInstructions.length).fill(' ')]);
    expect(fields(section(customer, 'Reveals'))).toEqual([
      ['Top', order.reveals.base.top], ['BTM', order.reveals.base.bottom],
      ['Top', order.reveals.wall.top], ['BTM', order.reveals.wall.bottom],
      ['Top', order.reveals.hanging.top], ['BTM', order.reveals.hanging.bottom],
      ['Top', order.reveals.tall.top], ['BTM', order.reveals.tall.bottom],
      ['Left', order.reveals.sides.left], ['Right', order.reveals.sides.right],
      ['Horizontal', order.reveals.horizontal], ['Vertical', order.reveals.vertical],
    ]);
    expect(fields(section(customer, 'Face Frame Information')).every(([, value]) => value === ' ')).toBe(true);
    expect(fields(customer)).toContainEqual(['Date:', ' ']);
  });

  it('prints setup materials with blank write-ins and names the Alpha order download (AO5)', () => {
    const setup = document().content[0].stack[1];
    expect(fields(section(setup, 'Cabinet Box Material'))).toEqual([['Face', 'White Melamine'], ['Core', ' '], ['Back', ' ']]);
    expect(fields(section(setup, 'Box Edge'))).toEqual([['Name/#', "Alpha's Choice"], ['Thickness', ' ']]);
    expect(fields(section(setup, 'Adjustable Shelf (AS)'))).toEqual([
      ['Material', 'White Melamine'], ['AS Edge', "Alpha's Choice"], ['Thickness', ' '], ['AS Pin Style', ' '],
    ]);
    for (const label of ['Finished Left (FL) & Right Sides (FR)', 'Finished Wall Bottom']) {
      expect(fields(section(setup, label))).toEqual([['Face (Finished)', 'Maple'], ['Core', ' '], ['Back (Interior)', 'White Melamine']]);
    }
    for (const label of ['Drawer Box (DRW)', 'Roll Out Drawer Box (RO)']) {
      expect(fields(section(setup, label))).toEqual([['Guides', 'Blum Tandem 562H'], ['Material', 'By others (ProBox)'], ['BTMs', ' ']]);
    }
    for (const label of ['Door & Drawer Front (DF)', 'Panels / Fillers / Parts']) {
      expect(fields(section(setup, label))).toEqual([['Face', 'By others'], ['Core', ' '], ['Back', ' ']]);
    }
    expect(alphaOrderFileName(header, 'Kitchen')).toBe('Cardwell - Kitchen - Alpha Cabinet Order.pdf');
    expect(alphaOrderFileName({ job: '' }, 'A/B')).toBe('Room - A-B - Alpha Cabinet Order.pdf');
  });
});
