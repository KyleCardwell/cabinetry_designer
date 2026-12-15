import { expect, it } from 'vitest';
import { newFinishGroup } from '../finishGroups.js';
import { phaseSheetSet, sheetPrintSummary } from '../sheetSet.js';
import { DEFAULT_PREFS, DEFAULT_SETTINGS } from '../constants.js';
import { DEFAULT_DOOR_STYLE } from '../doorStyles.js';
import { ELEVATION_SCHEMA_VERSION, toRoomDocument } from '../../store/persistence.js';
import { auto, room, run, wall } from '../../../test/builders.js';

it.each([
  ['page moves and old files', [{ page: 1, roomIds: ['k'] }],
    [{ roomId: 'l', page: 4, kind: 'moved', from: 2 }, { roomId: null, page: 3, kind: 'emptyPage' }], [],
    [{ page: 2, file: 'T_2_Pantry-Laundry' }], [
      { text: 'Saved T.zip — 1 page', warn: false },
      { text: 'Page 1: Kitchen', warn: false },
      { text: 'Laundry moved from page 2 to page 4', warn: true },
      { text: "Page 3 is empty; it won't print until Repack", warn: true },
      { text: 'Delete the old page 2 files: T_2_Pantry-Laundry.dxf and T_2_Pantry-Laundry.pdf', warn: true },
    ]],
  ['oversized rooms and unreadable issues', [{ page: 1, roomIds: ['k'] }, { page: 2, roomIds: ['p', 'l'] }],
    [{ roomId: 'k', page: 1, kind: 'tooBig' }, { roomId: 'l', page: 2, kind: 'other' }], ['p'], [], [
      { text: 'Saved T.zip — 2 pages', warn: false },
      { text: 'Page 1: Kitchen', warn: false },
      { text: 'Page 2: Pantry, Laundry', warn: false },
      { text: 'Kitchen is bigger than a page (page 1)', warn: true },
      { text: 'Laundry: other (page 2)', warn: true },
      { text: "Pantry: its last issue couldn't be read, so it prints from the current drawing.", warn: true },
    ]],
  ['an issue with changed rooms', [{ page: 2, roomIds: ['p', 'l'] }, { page: 4, roomIds: ['n'] }], [], [], [], [
    { text: 'Issued L2 — 2 pages; new room versions: Laundry, New Room', warn: false },
    { text: 'Saved T.zip — 2 pages', warn: false },
    { text: 'Page 2: Pantry, Laundry', warn: false },
    { text: 'Page 4: New Room', warn: false },
  ], { label: 'L2', roomIds: ['l', 'n'] }],
  ['an issue with no changed rooms', [{ page: 1, roomIds: ['k'] }], [], [], [], [
    { text: 'Issued L2 — 1 page; no room changes', warn: false },
    { text: 'Saved T.zip — 1 page', warn: false },
    { text: 'Page 1: Kitchen', warn: false },
  ], { label: 'L2', roomIds: [] }],
])('summarizes %s with explicit warnings (SL6.4)', (_case, pages, flags, notes, stale, expected, issued) => {
  expect(sheetPrintSummary({ zipName: 'T.zip', pages, flags, notes, stale, issued,
    names: { k: 'Kitchen', p: 'Pantry', l: 'Laundry', n: 'New Room' },
  })).toEqual(expected);
});

it('builds saved rooms in phase order including walls alone and rejects missing designs (SL5.1)', () => {
  const rooms = [
    room({ walls: [wall({ runs: [run({ items: [auto('cab')] })] })] }),
    room({ walls: [wall()] }),
  ].map((design, i) => ({ row: {
    room_id: `saved-${i}`, name: ['Kitchen', 'Pantry'][i], schema_version: ELEVATION_SCHEMA_VERSION,
    document: toRoomDocument(design),
  } }));
  const args = {
    project: { name: 'Tingey', address: '12 Elm St' }, phaseName: 'Main', rooms,
    settings: { ...DEFAULT_SETTINGS }, prefs: { ...DEFAULT_PREFS }, layers: {}, date: new Date(2026, 11, 2),
  };
  const built = phaseSheetSet(args);
  expect(built.ok).toBe(true);
  expect(built.payload.rooms.map(({ room: info }) => info)).toEqual([
    { id: 'saved-0', name: 'Kitchen' }, { id: 'saved-1', name: 'Pantry' },
  ]);
  expect(built.names).toEqual({ 'saved-0': 'Kitchen', 'saved-1': 'Pantry' });
  expect(built.payload.sheet).toMatchObject({ jobName: 'Tingey', jobTitle: 'TINGEY RESIDENCE', jobAddress: '12 Elm St' });
  expect(built.payload.paperSize).toBe('archD');
  expect(built.payload.sheet).not.toHaveProperty('page');
  expect(built.payload.sheet).not.toHaveProperty('spec');
  expect(built.payload.rooms[0].elevations.length).toBeGreaterThan(0);
  expect(built.payload.rooms[1].elevations).toEqual([]);
  expect(built.payload.rooms[1]).toHaveProperty('plan');
  expect(built.payload.rooms[1]).toHaveProperty('spec');
  rooms[0].row.document.doorStyles = [{ ...DEFAULT_DOOR_STYLE, id: 'missing-style', label: 'A', designId: 'deleted-design' }];
  const failed = phaseSheetSet(args);
  expect(failed.ok).toBe(false);
  expect(failed.message).toBe("Can't print sheets:\nKitchen: uses deleted door designs — open it to pick replacements");
});

it('prints issued rooms with frozen libraries and settings and current phase scale (SL6.3)', () => {
  const design = room({ walls: [wall({ runs: [run({ items: [auto('cab')] })] })],
    doorStyles: [{ ...DEFAULT_DOOR_STYLE, id: 'style', label: 'A' }],
  });
  const frozenSettings = structuredClone(DEFAULT_SETTINGS);
  const frozenLayers = { project: { values: { finishGroupId: 'W', finishGroups: [
    { ...newFinishGroup([], null, 'W'), materialId: 'mat-walnut' },
  ] } } };
  const built = phaseSheetSet({ project: { name: 'Tingey' }, phaseName: 'Main',
    rooms: [{ row: { room_id: 'laundry', name: 'Laundry', document: toRoomDocument(design),
      schema_version: ELEVATION_SCHEMA_VERSION }, frozen: { settings: frozenSettings, layers: frozenLayers }, changed: false, movedIn: true }],
    liveRooms: [{ room_id: 'pantry', name: 'Pantry' }, { room_id: 'laundry', name: 'Laundry' }],
    settings: { ...DEFAULT_SETTINGS, doorDesigns: [] },
    prefs: { ...DEFAULT_PREFS, plotScale: 12 }, layers: {}, date: new Date(2026, 11, 3),
    assignment: { format: 1, pages: [{ page: 1, roomIds: ['laundry'] }], movedIn: ['laundry'] },
    printPages: [], revisions: ['DRAFT'],
  });
  expect(built.ok).toBe(true);
  expect(built.names).toEqual({ pantry: 'Pantry', laundry: 'Laundry' });
  expect(built.payload.assignment).toEqual({ format: 1, pages: [{ page: 1, roomIds: ['laundry'] }] });
  expect(built.payload.printPages).toEqual([]);
  expect(built.payload).not.toHaveProperty('pageRevisions');
  expect(built.payload.sheet.revisions).toEqual(['DRAFT']);
  expect(built.payload.plotScale).toBe(12);
  expect(built.payload.rooms[0]).toMatchObject({ changed: false, movedIn: true, spec: { wood: 'WALNUT' } });
});

it('builds phase sheets on Letter paper (SL7.3)', () => {
  const built = phaseSheetSet({ project: { name: 'Tingey' }, phaseName: 'Main',
    rooms: [{ row: { room_id: 'pantry', name: 'Pantry', document: toRoomDocument(room({ walls: [wall()] })),
      schema_version: ELEVATION_SCHEMA_VERSION } }],
    settings: { ...DEFAULT_SETTINGS }, prefs: { ...DEFAULT_PREFS, paperSize: 'letter' }, layers: {},
    date: new Date(2026, 11, 3),
  });
  expect(built.ok).toBe(true);
  expect(built.payload.paperSize).toBe('letter');
});
