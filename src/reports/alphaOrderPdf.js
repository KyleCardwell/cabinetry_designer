import { PACKETS } from './copies.js';
import { BORDER_LAYOUT, PAGE_MARGINS, checkbox, field, reportFileName, reportFooter } from './pdfParts.js';

const entry = (label, value = '') => ({ ...field(label, value), margin: [0, 0, 0, 2] });
const pair = (...columns) => ({ columns, columnGap: 10, margin: [0, 0, 0, 6] });
const zipState = (address) => [address.zip, address.state].filter(Boolean).join(' / ');
const copyLabel = (copy) => ({
  text: copy.label ?? ' ', color: '#DC2626', bold: true, fontSize: 13, alignment: 'right', margin: [0, 0, 0, 4],
});
const title = (text) => ({ text, bold: true, fontSize: 16, alignment: 'center', margin: [0, 0, 0, 6] });
const jobDate = (order) => pair(entry('Job Name:', order.jobName), { ...entry('Date:', order.date), width: 112 });

function box(label, stack) {
  return {
    table: { widths: ['*'], body: [[{ stack: [
      { text: label, bold: true, fontSize: 9, margin: [0, 1, 0, 4] }, ...stack,
    ] }]], dontBreakRows: true },
    layout: BORDER_LAYOUT, margin: [0, 0, 0, 5],
  };
}

function customerPage(order, copy) {
  const company = order.company;
  const shipping = order.shipping;
  const reveals = order.reveals;
  const frame = order.faceFrame ?? {};
  const revealPair = (label, values, labels = ['Top', 'BTM']) => pair(
    { text: label, width: 98 }, entry(labels[0], values[0]), entry(labels[1], values[1]),
  );
  return { stack: [
    copyLabel(copy), title('Customer Information'), jobDate(order),
    pair(
      box('Company Information', [
        entry('Company', company.name), entry('Contact', company.contact), entry('Address', company.address),
        entry('City', company.city), entry('Zip / State', zipState(company)), entry('Phone #', company.phone),
        entry('Cell #', company.cell), entry('Fax #', company.fax), entry('Email', company.email),
      ]),
      box('Shipping Information', [
        entry('Ship To', shipping.to), entry('Contact', shipping.contact), entry('Cell #', shipping.cell),
        entry('Address', shipping.address), entry('City', shipping.city), entry('Zip / State', zipState(shipping)),
        checkbox('Residential Delivery', shipping.residential), checkbox('Lift Gate Requested', shipping.liftGate),
        entry('Will Call:', shipping.willCall ? 'X' : ''),
      ]),
    ),
    pair(
      box('Provided Hardware', [
        'Hinges & Plates (Soft Close)', 'Drawer Guides', 'Roll Out Guides', 'Adjustable Pins', 'File Rails', 'Other',
      ].map((label) => checkbox(label))),
      box('Special Instructions', Array.from({ length: Math.max(6, order.specialInstructions.length) }, (_, index) =>
        entry('', order.specialInstructions[index]))),
    ),
    pair(entry('Hinge Bore on Door:', order.hingeBore), entry('Hinge Style:', order.hingeStyle)),
    pair(
      box('Reveals', [
        revealPair('Base / Lower Cabinets', [reveals.base.top, reveals.base.bottom]),
        revealPair('Wall / Upper Cabinets', [reveals.wall.top, reveals.wall.bottom]),
        revealPair('Hanging / Lower Cabinets', [reveals.hanging.top, reveals.hanging.bottom]),
        revealPair('Tall / Upper-Lower Cabinets', [reveals.tall.top, reveals.tall.bottom]),
        revealPair('Sides', [reveals.sides.left, reveals.sides.right], ['Left', 'Right']),
        entry('Horizontal', reveals.horizontal), entry('Vertical', reveals.vertical),
      ]),
      box('Face Frame Information', [
        entry('Frame Thickness', frame.frameThickness), entry('Door Thickness', frame.doorThickness),
        entry('Frame & Door GAP', frame.frameDoorGap), entry('Drawer-Slide Set Back'),
        entry('Drawer Clip | Banded Parts Set Back'), entry('PH Set Back'), entry('Bumper Thickness', frame.bumper),
        entry('Mid-Spreader Location'), entry('Roll Out Block'),
      ]),
    ),
    { text: '585 N 700 W STE A, North Salt Lake, UT 84054\nPhone: (801) 295-9417   Fax: (801) 292-2762\nacc@alphacabinets.com   www.alphacabinets.com',
      alignment: 'center', fontSize: 8, margin: [0, 2, 0, 0] },
  ] };
}

const materialFields = (material = {}, finished = false) => [
  entry(finished ? 'Face (Finished)' : 'Face', material.face), entry('Core', material.core),
  entry(finished ? 'Back (Interior)' : 'Back', material.back),
];
const edgeFields = (name, thickness) => [entry('Name/#', name), entry('Thickness', thickness)];
const topBottomFields = () => [entry('Top Edge'), entry('BTM Edge')];
const drawerFields = (drawer) => [entry('Guides', drawer.guides), entry('Material', drawer.material), entry('BTMs', drawer.bottom)];

function setupPage(order, setup, index, copy) {
  return { pageBreak: 'before', stack: [
    copyLabel(copy), title(index ? '2nd Cabinet Setup' : 'Cabinet Setup'),
    entry('Company:', order.company.name), jobDate(order),
    pair(
      { stack: [
        box('Cabinet Box Material', materialFields(setup.box)),
        box('Box Edge', edgeFields(setup.box.edge)),
        box('Wall Top & BTM Edge', topBottomFields()),
        box('Adjustable Shelf (AS)', [entry('Material', setup.box.shelf), entry('AS Edge', setup.box.shelfEdge),
          entry('Thickness'), entry('AS Pin Style')]),
        box('Drawer Box (DRW)', drawerFields(setup.drawer)),
        box('Drawer Edge', edgeFields()), box('File Rail', [entry('File Rail')]),
        box('Roll Out Drawer Box (RO)', drawerFields(setup.rollout)),
        box('Roll Out Edge', edgeFields()),
      ] },
      { stack: [
        box('Finished Left (FL) & Right Sides (FR)', materialFields(setup.finished, true)),
        box('Finished Left & Right Box Edge', edgeFields()),
        box('Wall Finished End Top & BTM Edge', topBottomFields()),
        box('Finished Wall Bottom', materialFields(setup.finished, true)),
        box('Door & Drawer Front (DF)', materialFields(setup.doors)),
        box('Door Edge', edgeFields()), entry('Grain'), entry('Hinge Bore on Doors by ACC'),
        box('Panels / Fillers / Parts', materialFields(setup.panels)), box('End Panel Edge', edgeFields()),
      ] },
    ),
  ] };
}

function cabinetList(order, copy) {
  const centered = (text) => ({ text: text == null ? '' : String(text), alignment: 'center' });
  return { pageBreak: 'before', table: {
    headerRows: 2, dontBreakRows: true, keepWithHeaderRows: 1,
    widths: [22, 20, 71, 40, 40, 40, 40, 40, '*'],
    // Leave writing room on short blocks; longer comments determine their own height.
    heights: (index) => index > 1 ? 54 : undefined,
    body: [
      [{ colSpan: 9, stack: [copyLabel(copy), jobDate(order)] }, ...Array.from({ length: 8 }, () => ({}))],
      ['#', 'Qty', 'Name', 'W', 'H', 'D', 'Finish-Ends L', 'R', 'Comments'].map((text) => ({
        ...centered(text), bold: true, fillColor: '#D9D9D9', fontSize: 8,
      })),
      ...order.lines.map((line) => [
        ...[line.number, line.qty, line.name, line.width, line.height, line.depth].map(centered),
        { colSpan: 2, stack: [
          { columns: [centered(line.finishLeft ? 'F' : ''), centered(line.finishRight ? 'F' : '')], columnGap: 8 },
          { ...centered(line.door), fontSize: 8, margin: [0, 4, 0, 0] },
        ] }, {},
        { stack: line.comments.length ? line.comments.map((text) => ({ text })) : [{ text: '' }] },
      ]),
    ],
  }, layout: { ...BORDER_LAYOUT,
    hLineWidth: (index) => index > 1 ? 0.75 : 0, vLineWidth: () => 0,
    paddingTop: () => 4, paddingBottom: () => 4,
  } };
}

/** Each copy starts with customer/setup pages, followed by unsplit cabinet blocks. */
export function alphaOrderDocument(order, header, copyIds) {
  const copies = PACKETS.filter(({ id }) => copyIds.includes(id));
  const content = copies.map((copy, index) => ({
    ...(index ? { pageBreak: 'before' } : {}),
    stack: [customerPage(order, copy), ...order.setups.map((setup, index) => setupPage(order, setup, index, copy)),
      cabinetList(order, copy)],
  }));
  return {
    pageSize: 'LETTER', pageOrientation: 'portrait', pageMargins: PAGE_MARGINS,
    defaultStyle: { font: 'Roboto', fontSize: 8.5 }, content, footer: reportFooter(header, copies.length),
  };
}

export function alphaOrderFileName(header, roomName) {
  return reportFileName(header, roomName, 'Alpha Cabinet Order');
}
