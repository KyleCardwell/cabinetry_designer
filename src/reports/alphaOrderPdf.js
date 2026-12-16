import { PACKETS } from './copies.js';
import { reportFileName } from './pdfParts.js';
import { reportTitle } from '../elevation/model/vendors.js';

const BLUE = '#0070C0';
const PURPLE = '#7030A0';
const GREEN = '#00B050';
const ORANGE = '#E26B0A';
const DASH = { length: 1, space: 3 };
const PAGE_WIDTH = 568.8;
const zeroPadding = {
  paddingLeft: () => 0, paddingRight: () => 0, paddingTop: () => 0, paddingBottom: () => 0,
};
const noLines = { ...zeroPadding, hLineWidth: () => 0, vLineWidth: () => 0 };

// Conservative Roboto character widths keep long write-ins on one line without
// needing a DOM/canvas (these definitions are also built in Node for packets).
function fittedSize(value, width, size, minimum) {
  const units = [...String(value ?? '')].reduce((sum, char) => sum +
    (/[ilI.,' :!|]/.test(char) ? 0.28 : /[MW@%]/.test(char) ? 0.95 : /[A-Z0-9]/.test(char) ? 0.67 : 0.56), 0);
  return Math.max(minimum, Math.min(size, (width - 3) / (units || 1)));
}

function at(text, x, y, width, style = {}) {
  return { absolutePosition: { x, y }, columns: [{ text: Array.isArray(text) ? text : text == null ? '' : String(text), width, ...style }] };
}
const centered = (text, x, y, width, style = {}) => at(text, x, y, width, { alignment: 'center', ...style });
const drawing = (canvas) => ({ canvas, absolutePosition: { x: 0, y: 0 } });
const rule = (x1, y1, x2, y2 = y1, lineWidth = 0.1) => ({ type: 'line', x1, y1, x2, y2, lineWidth });
const outline = (x, y, w, h) => drawing([{ type: 'rect', x, y, w, h, lineWidth: 0.8 }]);
const heading = (text, x, y, width, fontSize, style = {}) => centered(text, x, y, width,
  { fontSize, decoration: 'underline', ...style });

function field(label, value, labelStart, lineStart, lineEnd, bottom, style = {}) {
  const { fontSize = 11, minimum = 7, color = BLUE, labelSize = 10, labelStyle = {} } = style;
  return { stack: [
    at(label, labelStart, bottom - labelSize * 1.17, lineStart - labelStart - 2,
      { fontSize: labelSize, alignment: 'right', ...labelStyle }),
    centered(value || ' ', lineStart, bottom - fontSize * 1.17, lineEnd - lineStart,
      { fontSize: fittedSize(value, lineEnd - lineStart, fontSize, minimum), color, noWrap: true }),
    drawing([rule(lineStart, bottom, lineEnd)]),
  ] };
}

function check(label, checked, x, y, labelX = x + 13, fontSize = 9) {
  const canvas = [{ type: 'rect', x, y, w: 9, h: 9, lineWidth: 0.75 }];
  if (checked) canvas.push(rule(x, y, x + 9, y + 9, 0.75), rule(x, y + 9, x + 9, y, 0.75));
  const width = labelX === 91 ? 114 : 125;
  return { stack: [drawing(canvas), at(label, labelX, y - 1, width,
    { fontSize: fittedSize(label, width, fontSize, 7), noWrap: true })] };
}

function customerPage(order) {
  const company = order.company;
  const shipping = order.shipping;
  const reveals = order.reveals;
  const stack = [
    heading('Customer Information', 43.3, 42, 524.3, 18, { bold: true, italics: true }),
    at('Job Name:', 47, 73, 64, { fontSize: 11.5 }),
    at(order.jobName, 111, 70, 285, { fontSize: fittedSize(order.jobName, 285, 16, 7), color: '#0000FF', noWrap: true }),
    at(order.date, 402, 73, 150, { fontSize: 12.5 }),
    drawing([rule(43.7, 88, 567.2, 88, 0.8)]),
  ];
  const companyRows = ['Company:', 'Contact:', 'Address:', 'City:', '', 'Phone #:', 'Cell #:', 'Fax #:', 'Email:'];
  const companyValues = [company.name, company.contact, company.address, company.city, '', company.phone,
    company.cell, company.fax, company.email];
  stack.push({ stack: [outline(43.3, 95, 258.6, 157), ...companyRows.flatMap((label, i) => i === 4
    ? [field('Zip:', company.zip, 51, 76, 173.4, 173.3), field('State:', company.state, 178, 238, 301.1, 173.3)]
    : [field(label, companyValues[i], 45, 108.5, 301.1, 111 + i * 15.6, { labelSize: i ? 10 : 12.5 })])] });
  stack.push({ stack: [
    heading('Shipping Information', 311, 99, 254, 10, { alignment: 'left', bold: true }),
    outline(309, 95, 258.6, 157),
    ...['Ship To:', 'Contact:', 'Cell #:', 'Address:', 'City:'].map((label, i) =>
      field(label, [shipping.to, shipping.contact, shipping.cell, shipping.address, shipping.city][i],
        311, 374.2, 566.8, 126.5 + i * 15.6)),
    field('Zip:', shipping.zip, 317, 341.8, 439.1, 204.5),
    field('State:', shipping.state, 443, 503.8, 566.8, 204.5),
    check('Residential Delivery', shipping.residential, 320, 208),
    check('Lift Gate Requested', shipping.liftGate, 456, 208),
    drawing([rule(309, 220, 567.6, 220, 0.8)]),
    at('Will Call:', 316, 231, 67, { fontSize: 12.5, decoration: 'underline' }),
    at(shipping.willCall ? 'X' : '', 384, 231, 30, { fontSize: 12.5 }),
  ] });
  stack.push({ stack: [
    heading('Provided Hardware', 43.3, 261, 162.9, 11), outline(43.3, 258, 162.9, 108.6),
    ...['Hinges & Plates (Soft Close)', 'Drawer Guides', 'Roll Out Guides', 'Adjustable Pins', 'File Rails', 'Other']
      .map((label, i) => check(label, false, 66, 278.7 + 15.6 * i, 91, 10)),
  ] });
  stack.push({ stack: [
    centered('Special Instructions:', 237.7, 261, 329.9, { fontSize: 11 }), outline(237.7, 258, 329.9, 108.6),
    ...Array.from({ length: 6 }, (_, i) => ({ stack: [
      centered(order.specialInstructions[i] || ' ', 239, 277.7 + i * 15.6, 327.3,
        { fontSize: fittedSize(order.specialInstructions[i], 327.3, 9, 6.5), color: BLUE, noWrap: true }),
      drawing([rule(237.7, 288.6 + i * 15.6, 567.6)]),
    ] })),
  ] });
  stack.push(outline(43.3, 373, 524.3, 30),
    field('Hinge Bore on Door:', order.hingeBore, 50, 141, 301.6, 395.4,
      { labelSize: 9, labelStyle: { bold: true } }),
    field('Hinge Style:', order.hingeStyle, 310, 406.6, 566.8, 395.4,
      { labelSize: 9, labelStyle: { bold: true } }));
  const revealBand = (left, right, values, labels, index) => ({ stack: [
    ...[left, right].map((text, i) => ({ ...heading('', 43.3 + i * 265.7, 435 + 44 * index, 258.6, 10),
      columns: [{ width: 258.6, text, alignment: 'center', decoration: 'underline', fontSize: 10 }] })),
    ...labels.map((label, i) => field(label, values[i], [45, 175, 311, 441][i],
      [108.5, 238.1, 374.2, 503.8][i], [173.4, 301.6, 439.1, 566.8][i],
      461.3 + 43.9 * index, { labelStyle: { bold: index < 2 } })),
  ] });
  const revealTitle = (word, rest) => [{ text: word, bold: true, fontSize: 11 }, { text: rest }];
  stack.push({ stack: [
    heading('Reveals', 43.3, 416, 524.3, 12.5), outline(43.3, 410, 524.3, 154),
    revealBand(revealTitle('Base', ' / Lower Cabinets'), revealTitle('Wall', ' / Upper Cabinets'),
      [reveals.base.top, reveals.base.bottom, reveals.wall.top, reveals.wall.bottom], ['Top:', 'BTM:', 'Top:', 'BTM:'], 0),
    revealBand(revealTitle('Hanging', ' / Lower Cabinets'), revealTitle('Tall', ' / Upper-Lower Cabinets'),
      [reveals.hanging.top, reveals.hanging.bottom, reveals.tall.top, reveals.tall.bottom], ['Top:', 'BTM:', 'Top:', 'BTM:'], 1),
    revealBand('Sides', 'Horizontal & Vertical',
      [reveals.sides.left, reveals.sides.right, reveals.horizontal, reveals.vertical], ['Left:', 'Right:', 'Horizontal:', 'Vertical:'], 2),
  ] });
  const frame = order.faceFrame;
  const frameLabels = frame ? [
    ['Frame Thickness:', 'Banded Parts Set Back:'], ['Door Thickness:', 'PH Set Back:'],
    ['Frame & Door GAP:', 'Bumper Thickness:'], ['Drawer-Slide Set Back:', 'Mid-Spreader Location:'],
    ['Drawer Clip:', 'Roll Out Block:'],
  ] : Array.from({ length: 4 }, () => ['', '']);
  const frameValues = frame ? [[frame.frameThickness, ''], [frame.doorThickness, ''], [frame.frameDoorGap, frame.bumper]] : [];
  stack.push({ stack: [
    heading('Face Frame Information', 43.3, 575.5, 524.3, 9, { bold: true }), outline(43.3, 571, 524.3, 118),
    ...frameLabels.map((labels, i) => ({ stack: labels.map((label, side) => field(label, frameValues[i]?.[side],
      side ? 308 : 45, side ? 439 : 173.3, side ? 566.8 : 301.6, 600.7 + 22 * i,
      { labelStyle: { bold: true } })) })),
  ] });
  stack.push(at('585 N 700 W  STE A\nNorth Salt Lake, UT 84054', 303.4, 700, 160, { fontSize: 9 }),
    at('Phone: (801) 295-9417\nFax: (801) 292-2762', 303.4, 732, 160, { fontSize: 9 }),
    heading('Email', 437, 700, 132, 9),
    heading('acc@alphacabinets.com', 437, 711, 132, 9, { font: 'Helvetica', color: '#0000FF' }),
    heading('Website', 437, 732, 132, 9),
    heading('www.alphacabinets.com', 437, 743, 132, 9, { font: 'Helvetica', color: '#0000FF' }));
  return { stack };
}

function setupPage(order, setup, index) {
  const stack = [
    at(order.date, 61, 27.7, 100, { fontSize: 11 }),
    heading(index ? '2nd Cabinet Setup' : 'Cabinet Setup', 161, 25, 290, 18, { bold: true, italics: true }),
    at('Company:', 73.6, 47, 62, { fontSize: 12.5 }),
    at(order.company.name, 136, 47, 164, { fontSize: fittedSize(order.company.name, 164, 12.5, 7), noWrap: true }),
    at('Job Name:', 325.8, 47, 64, { fontSize: 12.5 }),
    at(order.jobName, 390, 48.5, 172, { fontSize: fittedSize(order.jobName, 172, 11, 7), noWrap: true }),
  ];
  const group = (label, side, y, rows, first = false) => ({ stack: [
    heading(label, side ? 310.9 : 49.6, y, 250, first ? 12.5 : 11,
      { alignment: 'left', italics: true, bold: !first }),
    ...rows.map(([name, value, color = PURPLE], i) => {
      const qualified = name === 'Face (Finished)' || name === 'Back (Interior)';
      const pin = name === 'AS Pin Style:';
      const label = qualified ? [{ text: name.split(' ')[0], bold: true }, { text: ` ${name.slice(name.indexOf('('))}` }] : name;
      return field(label, value, pin ? 55.7 : side ? 310 : 49, pin ? 130.6 : qualified ? 392 : side ? 359.5 : 98.2,
        side ? 561.5 : 300.1, y + 31.3 + i * 19.2,
        { fontSize: 12.5, color, labelSize: pin ? 11 : 9,
          labelStyle: { bold: ['Face', 'Core', 'Back', 'Guides'].includes(name),
            ...(name === 'Guides' ? { color: '#800000' } : {}), ...(pin ? { alignment: 'left' } : {}) } });
    }),
  ] });
  const material = (data = {}, finished = false) => [
    [finished ? 'Face (Finished)' : 'Face', data.face], ['Core', data.core, GREEN],
    [finished ? 'Back (Interior)' : 'Back', data.back],
  ];
  const edge = (value) => [['Name/#', value, GREEN], ['Thickness', '', ORANGE]];
  const topBottom = [['Top Edge', '', GREEN], ['BTM Edge', '', GREEN]];
  const drawer = (data) => [['Guides', data.guides, GREEN], ['Material', data.material], ['BTMs', data.bottom]];
  for (const [x, y, h] of [[46.7, 63.4, 308], [308, 63.4, 308], [46.7, 389.8, 173.6],
    [308, 389.8, 173.6], [46.7, 581.8, 154.4], [308, 581.8, 154.4]]) stack.push(outline(x, y, 254.3, h));
  stack.push(
    group('Cabinet Box Material', 0, 66, material(setup.box), true),
    group('Box Edge', 0, 138, edge(setup.box.edge)),
    group('Wall Top & BTM Edge', 0, 191, topBottom),
    group('Adjustable Shelf (AS)', 0, 244, [['Material', setup.box.shelf], ['AS Edge', setup.box.shelfEdge, GREEN],
      ['Thickness', '', ORANGE], ['AS Pin Style:', '', ORANGE]]),
    group('Finished Left (FL) & Right Sides (FR)', 1, 66, material(setup.finished, true), true),
    group('Finished Left & Right Box Edge', 1, 138, edge()),
    group('Wall Finished End Top & BTM Edge', 1, 191, topBottom),
    group('Finished Wall Bottom', 1, 244, material(setup.finished, true)),
    group('Drawer Box (DRW)', 0, 392.5, drawer(setup.drawer), true),
    group('Drawer Edge', 0, 464.5, edge()),
    heading('File Rail', 49.2, 539, 70, 11, { bold: true, italics: true, alignment: 'left' }),
    drawing([rule(98.2, 552, 300.1)]),
    group('Door & Drawer Front (DF)', 1, 392.5, material(setup.doors), true),
    group('Door Edge', 1, 464.5, edge(setup.doors.edge)),
    field('Grain:', setup.grain, 311, 359.5, 561.5, 548, { labelSize: 10, color: '#494529', labelStyle: { alignment: 'left' } }),
    at('Hinge Bore on Doors by ACC', 311, 550, 154, { fontSize: 11.5 }),
    centered('', 466.1, 550, 64.9, { fontSize: 12.5, color: BLUE }),
    drawing([rule(308, 549, 562.3), rule(466.1, 549, 466.1, 563.4), rule(531, 549, 531, 563.4)]),
    group('Roll Out Drawer Box (RO)', 0, 584.5, drawer(setup.rollout), true),
    group('Roll Out Edge', 0, 656.5, edge()),
    group('Panels / Fillers / Parts', 1, 584.5, material(setup.panels), true),
    group('End Panel Edge', 1, 656.5, edge(setup.panels.edge)),
  );
  return { pageBreak: 'before', stack };
}

const LIST_WIDTHS = [35.5, 36, 123.4, 42.2, 44.2, 78.2, 80.2, 79.7, 49.4];
const SEPARATORS = [35.5, 71.5, 194.9, 237.1, 281.3, 359.5, 439.7];
const dottedSeparators = (top, bottom) => SEPARATORS.map((x) => ({ ...rule(x, top, x, bottom, 1), dash: DASH }));

function mainRow(values, head = false) {
  return { table: { widths: LIST_WIDTHS, heights: head ? 19 : 21, body: [values.map((value, i) => ({
    text: String(value ?? ''), font: head ? 'Roboto' : 'Helvetica', fontSize: i === 3 || i === 4 ? (head ? 7 : 9) : (head ? 8.5 : 11),
    alignment: i === 2 && !head ? 'left' : 'center', margin: [i === 2 && !head ? 7.7 : 0, head ? 1 : 4, 0, 0], noWrap: true,
  }))] }, layout: noLines };
}

function cabinetList(order) {
  // Detached relative nodes repeat at the same offsets on every list page;
  // the final canvas reserves the header's measured 97 pt height in the table.
  const relative = (node, x, y) => ({ ...node, relativePosition: { x, y } });
  const listHeader = { stack: [
    relative({ text: order.date, font: 'Helvetica', fontSize: 9, alignment: 'right', margin: [0, 0, 17.8, 0] }, 0, 1.5),
    relative({ text: `${order.company.name} - (${order.jobName})`, font: 'Times', fontSize: 13.5,
      alignment: 'center' }, 0, 5),
    relative({ text: 'Cabinet List', font: 'Times', fontSize: 20, alignment: 'center', decoration: 'underline',
      decorationThickness: 1 }, 0, 29),
    relative({ text: `( Total Items: ${order.lines.length} )`, font: 'Times', fontSize: 8.5 }, 7.4, 57),
    relative({ canvas: dottedSeparators(0, 19) }, 0, 79),
    relative(mainRow(['Cab', 'Qty', 'Cabinet Name', 'L - R', 'Hinge', 'Width', 'Height', 'Depth', ''], true), 0, 78),
    { canvas: [rule(0, 95.5, PAGE_WIDTH, 95.5, 3.5), rule(0, 97, PAGE_WIDTH, 97, 1)] },
  ] };
  const hinges = { 'Hinge-Left': 'L', 'Hinge-Right': 'R', Pair: 'P', 'Hinge @ Top': 'T', 'Hinge @ BTM': 'B',
    'Glass (H-L)': 'L', 'Glass (H-R)': 'R', 'Glass (Pair)': 'P' };
  const blocks = order.lines.map((line) => {
    const part = line.kind === 'part';
    const comments = [...(line.door?.startsWith('Glass (') ? [line.door] : []), ...line.comments];
    return [{ stack: [
      { canvas: dottedSeparators(3, 17.5), relativePosition: { x: 0, y: 0 } },
      mainRow([line.number, line.qty, line.name, part ? '' : `${line.finishLeft ? 'F' : 'U'} - ${line.finishRight ? 'F' : 'U'}`,
        part ? '' : hinges[line.door] ?? '*', line.width, line.height, line.depth, '']),
      { canvas: [{ ...rule(236.8, 0, PAGE_WIDTH, 0, 1), dash: DASH }], relativePosition: { x: 0, y: 0 } },
      ...(comments.length ? [{ table: { widths: [331], body: comments.map((text) => [{ text, fontSize: 7,
        lineHeight: 14 / (7 * 1.171875), margin: [0.6, 0, 0, 0] }]) }, margin: [236.8, 0, 0, 0], layout: {
        ...zeroPadding, hLineWidth: () => 0, vLineWidth: (i) => i === 0 ? 1 : 0,
        hLineStyle: () => ({ dash: DASH }), vLineStyle: () => ({ dash: DASH }),
      } }] : []),
      { canvas: [{ ...rule(236.8, 0, 236.8, 1.5, 1), dash: DASH }, rule(0, 1.5, PAGE_WIDTH, 1.5, 1)] },
    ] }];
  });
  return { pageBreak: 'before', table: { widths: [PAGE_WIDTH], headerRows: 1, dontBreakRows: true,
    keepWithHeaderRows: 1, body: [[listHeader], ...blocks] }, layout: noLines };
}

/** Each copy starts with customer/setup pages, followed by unsplit cabinet blocks. */
export function alphaOrderDocument(order, header, copyIds) {
  const copies = PACKETS.filter(({ id }) => copyIds.includes(id));
  const content = copies.map((copy, index) => ({
    ...(index ? { pageBreak: 'before' } : {}),
    stack: [customerPage(order), ...order.setups.map((setup, index) => setupPage(order, setup, index)), cabinetList(order)],
  }));
  return {
    pageSize: 'LETTER', pageOrientation: 'portrait', pageMargins: [21.6, 22, 21.6, 30],
    defaultStyle: { font: 'Roboto', fontSize: 10 }, content,
    header(currentPage, pageCount) {
      const copy = copies[Math.floor((currentPage - 1) / (pageCount / copies.length))];
      return copy?.label ? at(copy.label, 21.6, 8, PAGE_WIDTH, { color: '#DC2626', bold: true, fontSize: 11 }) : null;
    },
    footer(currentPage, pageCount) {
      const pagesPerCopy = pageCount / copies.length;
      const page = (currentPage - 1) % pagesPerCopy + 1;
      const beforeList = 1 + order.setups.length;
      // pdfMake positions footer nodes relative to the 762 pt footer origin.
      return page > beforeList ? at(`Page ${page - beforeList} of ${pagesPerCopy - beforeList}`,
        21.6, -3, 558.1, { font: 'Times', fontSize: 8.5, alignment: 'right' }) : null;
    },
  };
}

export function alphaOrderFileName(header, roomName, vendors) {
  return reportFileName(header, roomName, reportTitle('cabinetOrder', vendors));
}
