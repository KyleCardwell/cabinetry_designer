import { expect, it } from 'vitest';
import { phaseSheetSet, sheetPrintSummary, sheetRevisions } from '../sheetSet.js';
import { DEFAULT_PREFS, DEFAULT_SETTINGS } from '../constants.js';
import { DEFAULT_DOOR_STYLE } from '../doorStyles.js';
import { ELEVATION_SCHEMA_VERSION, toRoomDocument } from '../../store/persistence.js';
import { auto, room, run, wall } from '../../../test/builders.js';

it('orders distinct revision labels by earliest issue and keeps the latest fifty (SL5.1)', () => {
  expect(sheetRevisions([
    [{ label: 'KC 10/13/26', issuedAt: '2026-10-13T15:00Z' }, { label: 'BR 11/02/26', issuedAt: '2026-11-02T16:00Z' }],
    [{ label: 'KC 10/13/26', issuedAt: '2026-10-13T18:00Z' }, { label: 'JW 10/20/26', issuedAt: '2026-10-20T14:00Z' }],
    [],
  ])).toEqual(['KC 10/13/26', 'JW 10/20/26', 'BR 11/02/26']);
  const versions = Array.from({ length: 55 }, (_, i) => ({
    label: `Revision ${i + 1}`, issuedAt: new Date(Date.UTC(2026, 0, i + 1)).toISOString(),
  }));
  const revisions = sheetRevisions([versions]);
  expect(revisions).toHaveLength(50);
  expect(revisions[0]).toBe('Revision 6');
});

it('summarizes sheet pages, oversized rooms and incomplete revisions (SL5.1)', () => {
  expect(sheetPrintSummary({
    zipName: 'Tingey.zip',
    pages: [{ page: 1, roomIds: ['k'] }, { page: 2, roomIds: ['p', 'l'] }],
    flags: [{ roomId: 'k', page: 1, kind: 'tooBig' }],
    names: { k: 'Kitchen', p: 'Pantry', l: 'Laundry' }, revisionsIncomplete: true,
  })).toEqual([
    'Saved Tingey.zip — 2 pages', 'Page 1: Kitchen', 'Page 2: Pantry, Laundry',
    'Kitchen is bigger than a page (page 1)', 'Revision lines may be incomplete.',
  ]);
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
