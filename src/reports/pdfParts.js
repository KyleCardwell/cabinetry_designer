export const PAGE_MARGINS = [18, 18, 18, 36];

export const contactText = ({ phone, fax }) => [phone && `Phone: ${phone}`, fax && `Fax: ${fax}`]
  .filter(Boolean).join('   ');

export const BORDER_LAYOUT = {
  hLineWidth: () => 0.75, vLineWidth: () => 0.75,
  hLineColor: () => '#000000', vLineColor: () => '#000000',
  paddingTop: () => 2, paddingBottom: () => 2,
  paddingLeft: () => 4, paddingRight: () => 4,
};

export const underline = (text = '') => ({ text: text || ' ', border: [false, false, false, true] });
export const fieldLayout = { ...BORDER_LAYOUT, defaultBorder: false };

export function field(label, value = '') {
  return {
    table: { widths: ['auto', '*'], body: [[{ text: label }, underline(value)]] },
    layout: fieldLayout, margin: [0, 0, 0, 4],
  };
}

export function checkbox(label, checked = false) {
  const canvas = [{ type: 'rect', x: 0, y: 0, w: 9, h: 9, lineWidth: 0.75, lineColor: '#000000' }];
  if (checked) canvas.push(
    { type: 'line', x1: 0, y1: 0, x2: 9, y2: 9, lineWidth: 0.75, lineColor: '#000000' },
    { type: 'line', x1: 0, y1: 9, x2: 9, y2: 0, lineWidth: 0.75, lineColor: '#000000' },
  );
  return { columns: [{ canvas, width: 9 }, { text: label, width: '*' }], columnGap: 4, margin: [0, 2, 0, 3] };
}

export function reportFooter(header, copyCount) {
  return function footer(currentPage, pageCount) {
    const perCopy = pageCount / (copyCount || 1);
    const pageNumber = ((currentPage - 1) % perCopy) + 1;
    return {
      margin: [PAGE_MARGINS[0], 6, PAGE_MARGINS[2], 0],
      fontSize: 8,
      stack: [
        {
          columns: [
            { text: [header.company.name, contactText(header.company)].filter(Boolean).join('   '), width: '*', bold: true },
            { text: `Page ${pageNumber} of ${perCopy}`, width: 'auto', alignment: 'right' },
          ],
          columnGap: 12,
        },
        {
          columns: [
            { text: header.revision ?? '', width: '*' },
            { text: header.date, width: 'auto', alignment: 'right' },
          ],
          margin: [0, 3, 0, 0],
        },
      ],
    };
  };
}

export function reportFileName(header, roomName, title) {
  // Windows' reserved filename characters also cover the path separators on macOS/Linux.
  return `${header.job || 'Room'} - ${roomName} - ${title}.pdf`.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-');
}
