import { PACKETS } from './copies.js';
import { BORDER_LAYOUT, PAGE_MARGINS, reportFileName, reportFooter } from './pdfParts.js';

const bordered = (cell) => ({ ...cell, border: [true, true, true, true] });

function checkInTable(page, header, copy) {
  const label = copy.id === 'cabinet_order'
    ? (header.vendorNames?.cabinetOrder ? `${header.vendorNames.cabinetOrder.toUpperCase()} COPY` : '')
    : copy.label ?? '';
  const detailRow = (name, value, right = { text: '' }) => [
    { text: name, bold: true }, { text: value, bold: true }, right,
  ];
  const titleRows = [
    [
      { text: 'Door Check-In', fontSize: 12, bold: true, colSpan: 2 }, {},
      { text: header.jobNumber ? `Job # ${header.jobNumber}` : '', bold: true, alignment: 'right' },
    ],
    detailRow('Job:', header.job),
    detailRow('Room:', header.room),
    detailRow('Wood:', page.wood, {
      text: label, bold: true, color: '#DC2626', fontSize: 13, alignment: 'right',
    }),
    detailRow('Finish:', page.finish ?? ''),
  ];
  const rows = [
    [{
      colSpan: 3, table: { widths: ['auto', '*', 'auto'], body: titleRows },
      layout: 'noBorders', fontSize: 10, border: [false, false, false, false], margin: [-4, -2, -4, 4],
    }, {}, {}],
    ['Part #', 'Description', 'Type'].map((text) => bordered({
      text, alignment: 'center', bold: true, fillColor: '#D9D9D9',
    })),
    ...page.lines.map((line) => [
      bordered({ text: String(line.number), alignment: 'center' }),
      bordered({ stack: [{ text: line.size },
        ...[...(line.qty > 1 ? [`${line.qty} ea`] : []), ...line.notes].map((text) => ({ text, fontSize: 9 }))] }),
      bordered({ text: line.type }),
    ]),
  ];
  return {
    table: { headerRows: 2, widths: [45, '*', 95], body: rows, dontBreakRows: true },
    layout: { ...BORDER_LAYOUT, defaultBorder: false },
  };
}

/** Pure pdfMake definition; each selected copy contains the complete finish-group sequence. */
export function doorCheckInDocument(checkIn, header, copyIds) {
  const copies = PACKETS.filter(({ id }) => copyIds.includes(id));
  const content = copies.flatMap((copy) => checkIn.pages.map((page) => checkInTable(page, header, copy)));
  content.forEach((table, index) => {
    if (index > 0) table.pageBreak = 'before';
  });
  return {
    pageSize: 'LETTER',
    pageOrientation: 'portrait',
    pageMargins: PAGE_MARGINS,
    defaultStyle: { font: 'Roboto', fontSize: 10 },
    content,
    footer: reportFooter(header, copies.length),
  };
}

export function doorCheckInFileName(header, roomName) {
  return reportFileName(header, roomName, 'Door Check-In');
}
