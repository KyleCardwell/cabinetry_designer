import { beforeEach, expect, it, vi } from 'vitest';
import { requestPhaseSheets, saveBlob } from '../../../api/drawings.js';
import { issuePhaseSheets, loadSheetPages, printPhaseSheets, moveRoomToPage } from '../sheetThunks.js';
import { DEFAULT_PREFS, DEFAULT_SETTINGS } from '../../model/constants.js';
import { buildSettingsSnapshot } from '../../model/settingsSnapshot.js';
import { ELEVATION_SCHEMA_VERSION, toRoomDocument } from '../persistence.js';
import { auto, room, run, wall } from '../../../test/builders.js';

vi.mock('../../../api/drawings.js', () => ({
  requestPhaseSheets: vi.fn(), saveBlob: vi.fn(), drawingErrorMessage: vi.fn(async (error) => error.message),
}));
beforeEach(() => vi.clearAllMocks());

function setup({ saved = true, pantryVersion = 6, unreadable = false } = {}) {
  const designs = [room({ walls: [wall({ runs: [run({ items: [auto('cab')] })] })] }), room({ walls: [wall()] })];
  const listed = ['pantry', 'laundry'].map((room_id, sort) => ({
    room_id, name: ['Pantry', 'Laundry'][sort], sort, version: sort ? 5 : pantryVersion,
  }));
  const current = Object.fromEntries(listed.map((entry, i) => [entry.room_id, {
    ...entry, phase_id: 'phase', document: toRoomDocument(designs[i]), schema_version: ELEVATION_SCHEMA_VERSION,
  }]));
  const versions = Object.fromEntries(listed.map((entry) => [`v-${entry.room_id}`, {
    ...current[entry.room_id], name: 'Name at issue',
    settings_snapshot: buildSettingsSnapshot({ settings: DEFAULT_SETTINGS, document: current[entry.room_id].document,
      issuedFrom: { roomVersion: 5 } }),
  }]));
  if (unreadable === 'snapshot') versions['v-laundry'].settings_snapshot = null;
  if (unreadable === 'document') versions['v-laundry'].schema_version = ELEVATION_SCHEMA_VERSION + 1;
  if (unreadable === 'missing') versions['v-laundry'] = null;
  const assignment = { format: 1, pages: [{ page: 1, roomIds: ['pantry'] }, { page: 2, roomIds: ['laundry'] }] };
  const phase = { phase_id: 'phase', name: 'Main', version: 1, sheet_pages_version: 3,
    sheet_pages: saved ? assignment : {}, rooms: [...listed].reverse() };
  const issues = saved ? [{ seq: 1, label: 'L1', repack: false, pages: [
    { page: 1, file: 'Tingey_1_Pantry', roomIds: ['pantry'] },
    { page: 2, file: 'Tingey_2_Laundry', roomIds: ['laundry'] },
  ] }] : [];
  const api = {
    getProject: vi.fn(async () => ({ ok: true, project: { project: { est_project_name: 'Tingey' }, phases: [phase] } })),
    listSheetIssues: vi.fn(async () => ({ ok: true, rows: issues })),
    listRoomVersions: vi.fn(async (id) => ({ ok: true, rows: saved ? [
      { seq: 1, version_id: 'old' }, { seq: 3, version_id: `v-${id}` }, { seq: 2, version_id: 'middle' },
    ] : [] })),
    getRoomVersion: vi.fn(async (id) => ({ ok: true, version: versions[id] })),
    getRoom: vi.fn(async (id) => ({ ok: true, room: current[id] })),
    loadTeamLogo: vi.fn(async () => ({ ok: false })),
    saveSheetPages: vi.fn(async () => ({ ok: true, sheet_pages_version: 4 })),
    issueSheets: vi.fn(async () => ({ ok: true, label: 'L2', seq: 2 })),
  };
  const state = { auth: { permissions: { edit: true } }, elevation: {
    source: 'cloud', cloud: { teamId: 'team' }, settings: structuredClone(DEFAULT_SETTINGS), prefs: { ...DEFAULT_PREFS },
  } };
  const sync = { flush: vi.fn(async () => ({ ok: true })) };
  const invoke = (thunk) => thunk(vi.fn(), () => state, { sync, getDesignApi: async () => api });
  requestPhaseSheets.mockResolvedValue({ blob: 'zip', assignment, flags: [], pages: issues[0]?.pages ?? [
    { page: 1, file: 'Tingey_1_Pantry-Laundry', roomIds: ['pantry', 'laundry'] },
  ] });
  return { api, phase, state, assignment, current, invoke };
}

it.each([
  ['all without saved pages', { saved: false }, {}, ['pantry', 'laundry'], ['pantry', 'laundry'], undefined, undefined],
  ['changed pages', {}, { mode: 'changed' }, ['pantry'], ['pantry'], [1], { 1: ['L1', 'DRAFT'] }],
  ['picked pages from issued drawings', {}, { mode: 'picked', picked: [2] }, ['laundry'], [], [2], { 2: ['L1', 'DRAFT'] }],
  ['unreadable last settings', { unreadable: 'snapshot' }, { mode: 'changed' }, ['pantry', 'laundry'], ['pantry', 'laundry'], [1, 2], { 1: ['L1', 'DRAFT'], 2: ['L1', 'DRAFT'] }],
  ['unreadable last documents', { unreadable: 'document' }, { mode: 'changed' }, ['pantry', 'laundry'], ['pantry', 'laundry'], [1, 2], { 1: ['L1', 'DRAFT'], 2: ['L1', 'DRAFT'] }],
  ['missing listed versions', { unreadable: 'missing' }, { mode: 'changed' }, ['pantry', 'laundry'], ['pantry', 'laundry'], [1, 2], { 1: ['L1', 'DRAFT'], 2: ['L1', 'DRAFT'] }],
  ['no changes', { pantryVersion: 5 }, { mode: 'changed' }, [], [], undefined, undefined],
])('prints %s using the selected room sources (SL6.3)', async (_case, options, args, ids, currentIds, printPages, pageRevisions) => {
  const ctx = setup(options);
  const reply = await ctx.invoke(printPhaseSheets({ estProjectId: 42, phaseId: 'phase', ...args }));
  if (!ids.length) {
    expect(reply).toEqual({ ok: false, message: 'Nothing changed since the last issue.' });
    expect(requestPhaseSheets).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    return;
  }
  expect(reply.ok).toBe(true);
  const payload = requestPhaseSheets.mock.calls[0][0];
  expect(payload.rooms.map(({ room }) => room.id)).toEqual(ids);
  expect(payload.rooms.map(({ room }) => room.name)).toEqual(ids.map((id) => id === 'pantry' ? 'Pantry' : 'Laundry'));
  expect(payload.rooms.map(({ changed }) => changed)).toEqual(ids.map((id) => currentIds.includes(id)));
  expect(payload.rooms.every(({ movedIn }) => movedIn === false)).toBe(true);
  expect(ctx.api.getRoom.mock.calls).toEqual(currentIds.map((id) => [id]));
  expect(payload.sheet.revisions).toEqual(['DRAFT']);
  expect(payload.printPages).toEqual(printPages);
  expect(payload.pageRevisions).toEqual(pageRevisions);
  if (options.saved === false) {
    expect(payload).not.toHaveProperty('assignment');
    expect(payload).not.toHaveProperty('printPages');
  } else {
    expect(payload.assignment).toEqual(ctx.assignment);
    expect(ctx.api.getRoomVersion.mock.calls).toEqual([['v-pantry'], ['v-laundry']]);
  }
  expect(reply.assignment).toEqual(ctx.assignment);
  expect(reply.repack).toBe(false);
  expect(reply.lines[0]).toMatchObject({ text: expect.stringContaining('Saved Tingey (DRAFT).zip'), warn: false });
  if (options.unreadable) expect(reply.lines).toContainEqual({
    text: "Laundry: its last issue couldn't be read, so it prints from the current drawing.", warn: true,
  });
  expect(saveBlob).toHaveBeenCalledWith('zip', 'Tingey (DRAFT).zip');
});

it.each(['changed', 'pages conflict', 'picked', 'viewer'])('issues sheets with %s (SL6.4)', async (scenario) => {
  const ctx = setup();
  const picked = scenario === 'picked';
  const printed = [{ page: picked ? 2 : 1, file: picked ? 'Tingey_2_Laundry' : 'Tingey_1_Pantry',
    roomIds: [picked ? 'laundry' : 'pantry'] }];
  requestPhaseSheets.mockResolvedValue({ blob: 'zip', assignment: { ...ctx.assignment, movedIn: ['pantry'] },
    flags: [], pages: printed });
  if (scenario === 'viewer') ctx.state.auth.permissions.edit = false;
  ctx.api.issueSheets.mockImplementationOnce(async (input) => {
    expect(saveBlob).not.toHaveBeenCalled();
    expect(requestPhaseSheets).toHaveBeenCalledTimes(1);
    expect(input.expectedPagesVersion).toBe(3);
    return scenario === 'pages conflict' ? { ok: false, reason: 'conflict', what: 'pages' }
      : { ok: true, label: 'L2', seq: 2 };
  });
  const reply = await ctx.invoke(issuePhaseSheets({ estProjectId: 42, phaseId: 'phase', label: '  L2  ',
    note: '  ', ...(picked ? { mode: 'picked', picked: [2] } : {}),
  }));
  if (scenario === 'viewer') {
    expect(reply).toEqual({ ok: false, message: "You don't have permission to issue sheets." });
    for (const method of Object.values(ctx.api)) expect(method).not.toHaveBeenCalled();
    expect(requestPhaseSheets).not.toHaveBeenCalled();
    expect(saveBlob).not.toHaveBeenCalled();
    return;
  }
  expect(requestPhaseSheets.mock.calls[0][0].pageRevisions).toEqual(picked ? { 2: ['L1', 'L2'] } : { 1: ['L1', 'L2'] });
  expect(ctx.api.getRoom.mock.calls).toEqual(picked ? [] : [['pantry']]);
  const snapshots = picked ? [] : [{
    roomId: 'pantry', expectedVersion: 6,
    settingsSnapshot: buildSettingsSnapshot({
      settings: ctx.state.elevation.settings,
      layers: { project: { id: 42, values: {}, version: 1 }, phase: { id: 'phase', values: {}, version: 1 } },
      document: toRoomDocument(ctx.current.pantry.document),
      issuedFrom: { teamId: 'team', estProjectId: 42, phaseId: 'phase', roomId: 'pantry', roomVersion: 6,
        teamVersion: null, projectVersion: null, phaseVersion: 1 },
    }),
  }];
  expect(ctx.api.issueSheets).toHaveBeenCalledTimes(1);
  expect(ctx.api.issueSheets).toHaveBeenCalledWith({
    phaseId: 'phase', label: 'L2', note: null, rooms: snapshots, expectedPagesVersion: 3,
    sheet: { repack: false, pages: printed, assignment: { ...ctx.assignment, paperSize: 'archD' } },
  });
  if (scenario === 'pages conflict') {
    expect(reply).toEqual({ ok: false, reason: 'conflict',
      message: 'The pages were changed by someone else at an unknown time. Nothing was issued; check the pages and try again.' });
    expect(saveBlob).not.toHaveBeenCalled();
  } else {
    expect(reply).toMatchObject({ ok: true, issued: { label: 'L2', seq: 2, roomIds: picked ? [] : ['pantry'] } });
    expect(reply.lines[0]).toEqual({ text: `Issued L2 — 1 page; ${picked ? 'no room changes' : 'new room versions: Pantry'}`, warn: false });
    expect(saveBlob).toHaveBeenCalledTimes(1);
    expect(saveBlob).toHaveBeenCalledWith('zip', 'Tingey.zip');
  }
});

it.each(['no pages', 'no assignment'])('stops an issue with %s returned by geometry (SL6.4)', async (scenario) => {
  const ctx = setup();
  requestPhaseSheets.mockResolvedValue({ blob: 'zip', flags: [],
    pages: scenario === 'no pages' ? [] : [{ page: 1, file: 'Tingey_1_Pantry', roomIds: ['pantry'] }],
    ...(scenario === 'no pages' ? { assignment: ctx.assignment } : {}),
  });
  expect(await ctx.invoke(issuePhaseSheets({ estProjectId: 42, phaseId: 'phase', label: 'L2' }))).toEqual({
    ok: false, message: scenario === 'no pages' ? 'Nothing to issue: no page was printed.'
      : "The sheet API didn't return the page layout; nothing was issued.",
  });
  expect(ctx.api.issueSheets).not.toHaveBeenCalled();
  expect(saveBlob).not.toHaveBeenCalled();
});

it.each(['getProject', 'listSheetIssues', 'listRoomVersions', 'getRoomVersion'])('stops page loading when %s fails (SL6.3)', async (method) => {
  const ctx = setup();
  const loaded = await ctx.invoke(loadSheetPages({ estProjectId: 42, phaseId: 'phase' }));
  expect(loaded).toMatchObject({ ok: true, saved: true, pagesVersion: 3, notes: [], view: { changedPages: [1] } });
  ctx.api[method].mockResolvedValue({ ok: false, message: 'Read failed' });
  expect(await ctx.invoke(loadSheetPages({ estProjectId: 42, phaseId: 'phase' })))
    .toEqual({ ok: false, message: "Couldn't print sheets: Read failed" });
});

it.each(['saved pages', 'first saved pages', 'first Ledger pages', 'same page', 'conflict', 'viewer', 'archived phase'])('moves rooms with %s and records their paper (SL7.3)', async (scenario) => {
  const first = scenario.startsWith('first ');
  const ctx = setup({ saved: !first });
  if (first) ctx.state.elevation.prefs.paperSize = 'letter';
  const fromAssignment = { ...ctx.assignment, ...(scenario === 'first Ledger pages' ? { paperSize: 'ledger' } : {}) };
  if (scenario === 'viewer') ctx.state.auth.permissions.edit = false;
  if (scenario === 'archived phase') ctx.phase.archived_at = '2026-12-03';
  if (scenario === 'conflict') ctx.api.saveSheetPages.mockImplementation(async () => {
    ctx.phase.sheet_pages_version = 8;
    return { ok: false, reason: 'conflict', updated_by_name: 'Kyle', updated_at: '2026-12-03T12:00:00Z' };
  });
  const reply = await ctx.invoke(moveRoomToPage({ estProjectId: 42, phaseId: 'phase', roomId: 'laundry',
    target: scenario === 'same page' ? 2 : 1, fromAssignment,
  }));
  if (['same page', 'viewer', 'archived phase'].includes(scenario)) {
    expect(ctx.api.saveSheetPages).not.toHaveBeenCalled();
    expect(reply).toEqual(scenario === 'same page' ? { ok: true, unchanged: true } : { ok: false,
      message: scenario === 'viewer' ? "You don't have permission to move rooms." : "Couldn't print sheets: This phase is archived.",
    });
    return;
  }
  expect(ctx.api.saveSheetPages).toHaveBeenCalledWith('phase', { format: 1, paperSize: scenario === 'first Ledger pages' ? 'ledger' : first ? 'letter' : 'archD',
    pages: [{ page: 1, roomIds: ['pantry', 'laundry'] }, { page: 2, roomIds: [] }], movedIn: ['laundry'],
  }, 3);
  if (scenario === 'conflict') {
    expect(ctx.api.getProject).toHaveBeenCalledTimes(2);
    expect(reply).toMatchObject({ ok: false, reason: 'conflict', pagesVersion: 8,
      message: `The pages were changed by Kyle at ${new Date('2026-12-03T12:00:00Z').toLocaleString()}. They have been reloaded; try again.`,
    });
  } else expect(reply.ok).toBe(true);
});

it.each(['print', 'issue', 'move'])('requires a repack for %s when the saved paper differs (SL7.3)', async (operation) => {
  const ctx = setup({ pantryVersion: 5 });
  ctx.state.elevation.prefs.paperSize = 'letter';
  const args = { estProjectId: 42, phaseId: 'phase', mode: 'picked', picked: [], label: 'L2',
    roomId: 'laundry', target: 1 };
  const pages = await ctx.invoke(loadSheetPages(args));
  expect(pages).toMatchObject({ saved: true, paperSize: 'letter', savedPaperSize: 'archD' });
  const action = { print: printPhaseSheets, issue: issuePhaseSheets, move: moveRoomToPage }[operation];
  const reply = await ctx.invoke(action(args));
  if (operation === 'move') {
    expect(reply).toEqual({ ok: false,
      message: 'Pages were laid out on Arch D. Print or issue a Repack on Letter first.' });
    expect(ctx.api.saveSheetPages).not.toHaveBeenCalled();
    expect(requestPhaseSheets).not.toHaveBeenCalled();
    return;
  }
  expect(reply.ok).toBe(true);
  const payload = requestPhaseSheets.mock.calls[0][0];
  expect(payload).not.toHaveProperty('assignment');
  expect(payload).not.toHaveProperty('printPages');
  expect(payload.paperSize).toBe('letter');
  expect(payload.rooms.map(({ room }) => room.id)).toEqual(['pantry', 'laundry']);
  if (operation === 'issue') {
    expect(ctx.api.issueSheets.mock.calls[0][0].sheet).toMatchObject({ repack: true,
      assignment: { paperSize: 'letter', pages: ctx.assignment.pages } });
  } else expect(reply.repack).toBe(true);
});
