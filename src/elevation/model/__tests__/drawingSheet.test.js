import { expect, it } from 'vitest';
import { drawingSheet, toDrawingPayload } from '../drawingPayload.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { room } from '../../../test/builders.js';

const project = { name: 'Tingey ', address: '2010 E Walker Ln, Holladay, UT 84117' };
const versions = [
  { seq: 2, label: 'KC 11/24/26' },
  { seq: 1, label: 'BR 11/5/26' },
];
const title = {
  jobTitle: 'TINGEY RESIDENCE',
  jobAddress: '2010 E Walker Ln, Holladay, UT 84117',
  date: '11/05/26',
  page: '1',
};

it.each([
  {
    behaviour: 'sends project details and issued labels oldest first',
    paperSize: 'archD', source: 'cloud', project, versions, date: new Date(2026, 10, 5),
    expected: { ...title, revisions: ['BR 11/5/26', 'KC 11/24/26'] },
  },
  {
    behaviour: 'limits issued labels to the version being viewed',
    paperSize: 'archD', source: 'version', issuedSeq: 1, project, versions, date: new Date(2026, 10, 5),
    expected: { ...title, revisions: ['BR 11/5/26'] },
  },
  {
    behaviour: 'sends empty project details and revisions for a local room',
    paperSize: 'archD', source: 'local', date: new Date(2026, 7, 19),
    expected: { jobTitle: '', jobAddress: '', date: '08/19/26', page: '1', revisions: [] },
  },
  {
    behaviour: 'omits the sheet key for Ledger exports',
    paperSize: 'ledger', source: 'cloud', project, versions, date: new Date(2026, 10, 5),
    expected: undefined,
  },
])('$behaviour (SL1)', ({ paperSize, expected, ...values }) => {
  const settings = { ...DEFAULT_SETTINGS, paperSize };
  const sheet = drawingSheet(settings, values);
  expect(sheet).toEqual(expected);
  const payload = toDrawingPayload(room(), settings, { sheet });
  if (expected === undefined) expect(payload).not.toHaveProperty('sheet');
  else expect(payload.sheet).toEqual(expected);
});
