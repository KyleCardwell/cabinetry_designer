import { PACKETS } from './copies.js';
import { BORDER_LAYOUT, PAGE_MARGINS, reportFileName, reportFooter } from './pdfParts.js';

/**
 * A size wraps only before an "x", carrying the x to the next line with its number; a whole number and its
 * fraction never split ("34 15/16 x 30 1/2" / "x 23 15/16").
 */
function sizeText(size) {
  return size.replace(/(\d) (?=\d)/g, '$1\u00a0').replace(/ x /g, ' x\u00a0');
}

const bordered = (cell) => ({ ...cell, border: [true, true, true, true] });
const fullRow = (cell) => [{ ...cell, colSpan: 6 }, {}, {}, {}, {}, {}];

function shippingTable(list, header, copy) {
  const detailRow = (label, value, right = { text: '' }) => [
    { text: label, bold: true }, { text: value, bold: true }, right,
  ];
  const titleRows = [
    [
      { text: 'Main - Shipping List', fontSize: 12, bold: true, colSpan: 2 }, {},
      { text: header.jobNumber ? `Job # ${header.jobNumber}` : '', bold: true, alignment: 'right' },
    ],
    detailRow('Job:', header.job, { text: header.address, bold: true, alignment: 'right' }),
    detailRow('Room:', header.room, {
      text: copy.label ?? '', bold: true, color: '#DC2626', fontSize: 13, alignment: 'right',
    }),
    detailRow('Wood:', header.wood),
    detailRow('Finish:', header.finish),
    detailRow('Boxes:', header.boxes),
  ];
  if (header.edgebandAlert) titleRows.push([
    { text: header.edgebandAlert, color: '#DC2626', fontSize: 11, bold: true, colSpan: 3 }, {}, {},
  ]);

  const partRow = (row) => [
    bordered({ text: row.number == null ? '' : String(row.number), alignment: 'center' }),
    bordered({ text: '' }),
    bordered({ text: '' }),
    bordered({ text: row.description, alignment: 'left' }),
    bordered(row.notes.length ? {
      stack: row.notes.map((text) => ({ text, fontSize: 9 })),
    } : { text: '' }),
    bordered({ text: sizeText(row.size), alignment: 'center' }),
  ];
  const rowsByKey = new Map(list.rows.map((row) => [row.key, row]));
  const partRows = list.sections ? list.sections.flatMap((section) => [
    fullRow(bordered({
      text: section.groupId == null ? 'No finish group'
        : `Wood: ${section.wood}${section.finish ? `     Finish: ${section.finish}` : ''}`,
      bold: true, fillColor: '#D9D9D9',
    })),
    ...section.rowKeys.map((key) => partRow(rowsByKey.get(key))),
  ]) : list.rows.map(partRow);

  const rows = [
    fullRow({
      table: { widths: ['auto', '*', 'auto'], body: titleRows }, layout: 'noBorders', fontSize: 10,
      border: [false, false, false, false], margin: [-4, -2, -4, 4],
    }),
    ['Part #', 'Built', 'Shipped', 'Description', 'Notes', 'Size'].map((text) => bordered({
      text, alignment: 'center', bold: true, fillColor: '#D9D9D9',
    })),
    ...partRows,
  ];
  for (const text of list.wallNotes ?? []) rows.push(fullRow(bordered({ text, fontSize: 9 })));
  if (list.roomNote) rows.push(fullRow(bordered({ text: `Room notes: ${list.roomNote}`, bold: true })));

  return {
    table: { headerRows: 2, widths: [38, 34, 40, 100, '*', 105], body: rows, dontBreakRows: true },
    layout: { ...BORDER_LAYOUT, defaultBorder: false },
  };
}

/** Pure pdfMake definition; each selected copy contains one complete shipping table. */
export function shippingListDocument(list, header, copyIds) {
  const copies = PACKETS.filter(({ id }) => copyIds.includes(id));
  const content = copies.map((copy) => shippingTable(list, header, copy));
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

export function shippingListFileName(header, roomName) {
  return reportFileName(header, roomName, 'Main Shipping List');
}
