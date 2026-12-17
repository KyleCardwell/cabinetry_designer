import { expect, it } from 'vitest';
import { doorCheckInDocument, doorCheckInFileName } from '../doorCheckInPdf.js';
import { PAGE_MARGINS, reportFooter } from '../pdfParts.js';

it('prints finish-group pages with repeating headings and packet copy labels (DC1.1)', () => {
  const header = {
    job: 'Cardwell', jobNumber: '608', room: 'KITCHEN - FACE FRAME',
    vendorNames: { cabinetOrder: 'Alpha' }, company: { name: 'Forever Furniture' },
    date: '12/17/2026', revision: 'Revision 2',
  };
  const checkIn = { pages: [
    { wood: 'PAINT GRADE', finish: 'SW ALABASTER', lines: [
      { number: 1, size: '14 1/2 x 30', notes: ['hl'], type: 'Door' },
      { number: 1, size: '14 1/2 x 30', notes: ['hr'], type: 'Door' },
    ] },
    { wood: 'WALNUT', finish: '', lines: [
      { number: 2, qty: 4, size: '7 x 30 1/2', notes: ['band 2w, 1h', 'Match sample'], type: 'Filler' },
    ] },
  ] };
  const doc = doorCheckInDocument(checkIn, header, ['master', 'cabinet_order', 'single']);
  expect(doc).toMatchObject({ pageSize: 'LETTER', pageOrientation: 'portrait', pageMargins: PAGE_MARGINS });
  expect(doc.content).toHaveLength(6);
  doc.content.forEach((node, index) => {
    const page = checkIn.pages[index % 2];
    expect(node.pageBreak).toBe(index ? 'before' : undefined);
    expect(node.table).toMatchObject({ headerRows: 2, dontBreakRows: true });
    expect(node.table.body[0][0].table.body).toEqual([
      [{ text: 'Door Check-In', fontSize: 12, bold: true, colSpan: 2 }, {},
        { text: 'Job # 608', bold: true, alignment: 'right' }],
      [{ text: 'Job:', bold: true }, { text: header.job, bold: true }, { text: '' }],
      [{ text: 'Room:', bold: true }, { text: header.room, bold: true }, { text: '' }],
      [{ text: 'Wood:', bold: true }, { text: page.wood, bold: true },
        { text: ['MASTER COPY', 'ALPHA COPY', ''][Math.floor(index / 2)],
          bold: true, color: '#DC2626', fontSize: 13, alignment: 'right' }],
      [{ text: 'Finish:', bold: true }, { text: page.finish, bold: true }, { text: '' }],
    ]);
    expect(node.table.body[1]).toEqual(['Part #', 'Description', 'Type'].map((text) => ({
      text, alignment: 'center', bold: true, fillColor: '#D9D9D9', border: [true, true, true, true],
    })));
    expect(node.table.body.slice(2)).toEqual(page.lines.map((line) => [
      { text: String(line.number), alignment: 'center', border: [true, true, true, true] },
      { stack: [{ text: line.size }, ...[...(line.qty ? ['4 ea'] : []), ...line.notes].map((text) => ({ text, fontSize: 9 }))],
        border: [true, true, true, true] },
      { text: line.type, border: [true, true, true, true] },
    ]));
    expect(node.layout.hLineColor()).toBe('#000000');
    expect(node.layout.vLineColor()).toBe('#000000');
  });
  expect(doc.footer(2, 6)).toEqual(reportFooter(header, 3)(2, 6));
  expect(doc.footer(2, 6).stack[0].columns[1].text).toBe('Page 2 of 2');
  const vendorDoc = doorCheckInDocument(checkIn, { ...header, vendorNames: { cabinetOrder: 'ACC' } }, ['cabinet_order']);
  expect(vendorDoc.content[0].table.body[0][0].table.body[3][2].text).toBe('ACC COPY');
  expect(doorCheckInFileName(header, 'Kitchen')).toBe('Cardwell - Kitchen - Door Check-In.pdf');
});
