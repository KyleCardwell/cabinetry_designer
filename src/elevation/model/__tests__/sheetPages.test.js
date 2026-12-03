import { expect, it } from 'vitest';
import {
  liveAssignment, roomChanged, revisionLines, allRevisionLines, changedPages,
  sheetRequest, issuedRoomIds, sheetIssueInput, staleFiles, moveRoomToPage, sheetPagesView,
} from '../sheetPages.js';

const A = { format: 1, pages: [
  { page: 1, roomIds: ['k'] }, { page: 2, roomIds: ['p', 'l'] }, { page: 3, roomIds: ['b'] },
] };
const I1 = { seq: 1, label: 'L1', repack: false, pages: [
  { page: 1, file: 'T_1_Kitchen', roomIds: ['k'] },
  { page: 2, file: 'T_2_Pantry-Laundry', roomIds: ['p', 'l'] },
  { page: 3, file: 'T_3_Bath', roomIds: ['b'] },
] };
const liveRoomIds = ['k', 'p', 'l', 'b', 'n'];
const L1 = ['L1', 'DRAFT'];
const manyIssues = Array.from({ length: 55 }, (_, i) => ({
  seq: i + 1, label: `${i + 1}${'x'.repeat(100)}`, repack: true, pages: I1.pages,
}));
const latestLines = [...Array.from({ length: 49 }, (_, i) => `${i + 7}${'x'.repeat(80)}`.slice(0, 80)), 'DRAFT'];
const repackIssues = [
  { ...I1, pages: I1.pages.slice(0, 2) },
  { seq: 2, label: 'L2', pages: [{ page: 2 }] },
  { ...I1, seq: 3, label: 'L3', repack: true },
  { seq: 4, label: 'L4', pages: [{ page: 3 }] },
];

it.each([
  ['archived rooms', { ...A, movedIn: ['l', 'b', 'l'] }, ['k', 'p', 'l'], {
    assignment: { format: 1, pages: [A.pages[0], A.pages[1], { page: 3, roomIds: [] }] }, movedIn: ['l'], paperSize: 'archD',
  }],
  ['Letter pages', { ...A, paperSize: 'letter' }, liveRoomIds, { assignment: A, movedIn: [], paperSize: 'letter' }],
  ['never saved', {}, liveRoomIds, { assignment: null, movedIn: [], paperSize: null }],
  ['missing saved pages', null, liveRoomIds, { assignment: null, movedIn: [], paperSize: null }],
])('builds the live assignment and paper for %s (SL7.3)', (_case, saved, ids, expected) => {
  expect(liveAssignment(saved, ids)).toEqual(expected);
});

it.each([
  [{ pages: [{ page: 1, roomIds: ['pantry', 'kitchen'] }, { page: 2, roomIds: [] }], movedIn: ['kitchen'] },
    ['kitchen', 'pantry'], {
      assignment: { format: 1, pages: [{ page: 1, roomIds: ['kitchen', 'pantry'] }, { page: 2, roomIds: [] }] },
      movedIn: ['kitchen'], paperSize: 'archD',
    }],
])('lists saved page rooms in phase order (SL6.5)', (saved, ids, expected) => {
  expect(liveAssignment(saved, ids)).toEqual(expected);
});

it.each([
  ['the issued drawing', 7, { settings_snapshot: { issuedFrom: { roomVersion: 7 } } }, false],
  ['a different issued version', 7, { settings_snapshot: { issuedFrom: { roomVersion: 8 } } }, true],
  ['no issue', 7, null, true],
  ['no issued room version', 7, { settings_snapshot: { issuedFrom: { roomVersion: null } } }, true],
])('identifies changes for %s (SL6.3)', (_case, version, issued, expected) => {
  expect(roomChanged({ version }, issued)).toBe(expected);
});

it.each([
  ['page history', [I1, { seq: 2, label: 'L2', pages: [{ page: 3 }] }], ['L1'], ['L1', 'L2'], [], ['L1', 'L2']],
  ['repack history', [...repackIssues].reverse(), ['L1', 'L2', 'L3'], ['L1', 'L2', 'L3', 'L4'],
    ['L1', 'L2', 'L3'], ['L1', 'L2', 'L3', 'L4']],
])('derives revisions from %s in issue order (SL6.3)', (_case, issues, page2, page3, base, all) => {
  expect(revisionLines(issues, 2)).toEqual(page2);
  expect(revisionLines(issues, 3)).toEqual(page3);
  expect(revisionLines(issues, null)).toEqual(base);
  expect(allRevisionLines(issues)).toEqual(all);
});

it.each([
  ['no edits', A, [], [I1], []],
  ['an edited room', A, ['l'], [I1], [2]],
  ['a moved room', { format: 1, pages: [A.pages[0], { page: 2, roomIds: ['p'] }, { page: 3, roomIds: ['b', 'l'] }] }, [], [I1], [2, 3]],
  ['an unsent page', { ...A, pages: [...A.pages, { page: 4, roomIds: ['x'] }] }, [], [I1], [4]],
  ['issues without room sets', A, [], [{ ...I1, pages: I1.pages.map(({ page, file }) => ({ page, file })) }], []],
  ['an empty page and reordered set', { ...A, pages: [{ page: 1, roomIds: [] }, { page: 2, roomIds: ['l', 'p'] }] }, ['k'], [I1], []],
  ['pages absent since repack', { ...A, pages: [...A.pages, { page: 4, roomIds: ['x'] }] }, [],
    [{ seq: 1, pages: [{ page: 4, roomIds: ['x'] }] }, ...repackIssues.slice(1)], [4]],
])('finds changed pages for %s (SL6.3)', (_case, assignment, ids, issues, expected) => {
  expect(changedPages({ assignment, changedIds: new Set(ids), issues })).toEqual(expected);
});

it.each([
  ['changed', { issueLabel: null }, [2], ['p', 'l', 'b', 'n'], { 2: L1, 3: L1 }, ['DRAFT']],
  ['changed with an issue label', { issueLabel: 'L2' }, [2], ['p', 'l', 'b', 'n'],
    { 2: ['L1', 'L2'], 3: ['L1', 'L2'] }, ['L2']],
  ['repack with an issue label', { repack: true, issueLabel: 'L2' }, null, liveRoomIds, {}, ['L1', 'L2']],
  ['a moved room', { movedIn: ['l'] }, [2], ['p', 'l', 'b', 'n'], { 2: L1, 3: L1 }, ['DRAFT']],
  ['picked', { mode: 'picked', picked: [1] }, [1], ['k', 'b', 'n'], { 1: L1, 3: L1 }, ['DRAFT']],
  ['all', { mode: 'all' }, null, liveRoomIds, { 1: L1, 2: L1, 3: L1 }, ['DRAFT']],
  ['repack', { repack: true }, null, liveRoomIds, {}, L1],
  ['never saved', { assignment: null }, null, liveRoomIds, {}, L1],
  ['only new rooms', { changedIds: new Set() }, [], ['b', 'n'], { 3: L1 }, ['DRAFT']],
  ['revision limits', { mode: 'all', issues: manyIssues }, null, liveRoomIds, { 1: latestLines, 2: latestLines, 3: latestLines }, latestLines],
  ['nothing changed', { liveRoomIds: ['k', 'p', 'l', 'b'], changedIds: new Set() }],
])('selects rooms and revisions for %s printing (SL6.4)', (_case, overrides, printPages, sendIds, pageRevisions, revisions) => {
  const args = { assignment: A, movedIn: [], liveRoomIds, changedIds: new Set(['l', 'n']), issues: [I1], mode: 'changed', ...overrides };
  const result = sheetRequest(args);
  if (sendIds === undefined) {
    expect(result).toEqual({ nothing: true });
    return;
  }
  expect(result).toEqual({
    assignment: args.repack ? null : args.assignment,
    printPages, sendIds, pageRevisions, revisions,
    roomFlags: Object.fromEntries(sendIds.map((id) => [id, {
      changed: args.assignment === null || args.changedIds.has(id) || id === 'n', movedIn: args.movedIn.includes(id),
    }])),
  });
});

it.each([
  ['changed sent rooms', [I1.pages[1], { page: 4, file: 'T_4_New', roomIds: ['n'] }], ['l', 'n']],
  ['an unchanged sent room', [I1.pages[0]], []],
])('issues only %s in live-room order (SL6.4)', (_case, printed, expected) => {
  expect(issuedRoomIds({ printed, changedIds: new Set(['l', 'n', 'b']), liveRoomIds })).toEqual(expected);
});

it('builds issue input with sorted sent pages and the current paper (SL7.3)', () => {
  const newPage = { page: 4, file: 'T_4_New', roomIds: ['n'] };
  expect(sheetIssueInput({
    printed: [newPage, I1.pages[1]],
    assignment: { ...A, pages: [...A.pages, { page: 4, roomIds: ['n'] }], movedIn: ['l'] },
    repack: false, paperSize: 'letter',
  })).toEqual({
    repack: false,
    pages: [I1.pages[1], newPage],
    assignment: { format: 1, paperSize: 'letter', pages: [...A.pages, { page: 4, roomIds: ['n'] }] },
  });
});

it.each([
  ['renamed files', [{ page: 2, file: 'T_2_Pantry' }, { page: 4, file: 'T_4_Laundry' }],
    { format: 1, pages: [A.pages[0], { page: 2, roomIds: ['p'] }, A.pages[2], { page: 4, roomIds: ['l'] }] }, false,
    [{ page: 2, file: 'T_2_Pantry-Laundry' }]],
  ['an emptied page', [{ page: 1, file: 'T_1_Kitchen' }],
    { ...A, pages: [A.pages[0], A.pages[1], { page: 3, roomIds: [] }] }, false,
    [{ page: 3, file: 'T_3_Bath' }]],
  ['a repack', [{ page: 1, file: 'T_1_Kitchen' }, { page: 2, file: 'T_2_Pantry-Laundry-Bath' }],
    { format: 1, pages: [A.pages[0], { page: 2, roomIds: ['p', 'l', 'b'] }] }, true,
    [{ page: 2, file: 'T_2_Pantry-Laundry' }, { page: 3, file: 'T_3_Bath' }]],
])('lists obsolete files after %s (SL6.3)', (_case, printed, assignment, repack, expected) => {
  expect(staleFiles({ issues: [I1], printed, assignment, repack })).toEqual(expected);
  expect(staleFiles({ issues: [], printed, assignment, repack })).toEqual([]);
  const afterRepack = [I1, { seq: 2, label: 'L2', repack: true, pages: [{ page: 9, file: 'New_9' }] }];
  expect(staleFiles({ issues: afterRepack, printed: [], assignment: { format: 1, pages: [] }, repack }))
    .toEqual([{ page: 9, file: 'New_9' }]);
});

it.each([
  ['l', 1, { format: 1, pages: [{ page: 1, roomIds: ['k', 'l'] }, { page: 2, roomIds: ['p'] }, A.pages[2]], movedIn: ['l'] }],
  ['l', 'new', { format: 1, pages: [A.pages[0], { page: 2, roomIds: ['p'] }, A.pages[2], { page: 4, roomIds: ['l'] }], movedIn: ['l'] }],
  ['k', 1, null],
  ['b', 1, { format: 1, pages: [{ page: 1, roomIds: ['k', 'b'] }, A.pages[1], { page: 3, roomIds: [] }], movedIn: ['l', 'b'] }],
  ['n', 3, { ...A, pages: [A.pages[0], A.pages[1], { page: 3, roomIds: ['b', 'n'] }], movedIn: ['l', 'n'] }],
])('moves room %s to page %s with its paper and metadata (SL7.3)', (id, target, expected) => {
  expect(moveRoomToPage({ ...A, paperSize: 'ledger', custom: 'metadata', movedIn: ['l'] }, id, target))
    .toEqual(expected ? { ...expected, paperSize: 'ledger', custom: 'metadata' } : null);
});

it.each([
  [A, [
    { page: 1, rooms: [{ id: 'k', name: 'Kitchen', changed: false, movedIn: false }], changed: false, sent: true, empty: false },
    { page: 2, rooms: [{ id: 'p', name: 'Pantry', changed: false, movedIn: false }, { id: 'l', name: 'Laundry', changed: true, movedIn: true }], changed: true, sent: true, empty: false },
    { page: 3, rooms: [{ id: 'b', name: 'Bath', changed: false, movedIn: false }], changed: false, sent: true, empty: false },
  ], [{ id: 'n', name: 'New' }], [2]],
  [{ format: 1, pages: [{ page: 7, roomIds: [] }] },
    [{ page: 7, rooms: [], changed: false, sent: false, empty: true }],
    [{ id: 'k', name: 'Kitchen' }, { id: 'p', name: 'Pantry' }, { id: 'l', name: 'Laundry' }, { id: 'b', name: 'Bath' }, { id: 'n', name: 'New' }], []],
])('describes page contents, sent status and new rooms (SL6.3)', (assignment, pages, newRooms, changed) => {
  const names = { k: 'Kitchen', p: 'Pantry', l: 'Laundry', b: 'Bath', n: 'New' };
  expect(sheetPagesView({ assignment, movedIn: ['l'], changedIds: new Set(['l', 'n']), issues: [I1],
    liveRooms: liveRoomIds.map((room_id) => ({ room_id, name: names[room_id] })),
  })).toEqual({ pages, newRooms, changedPages: changed });
});
