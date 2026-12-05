import { describe, expect, it } from 'vitest';
import { room, run, wall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { roomCrownLines } from '../crownLines.js';
import { roomDiagnostics, syncRoom } from '../roomSync.js';
import { ELEVATION_SCHEMA_VERSION, roomFromDocument, toRoomDocument } from '../../store/persistence.js';

const { TALL, UPPER } = CABINET_TYPE_IDS;
const crownLines = [{ id: 'L2', height: 102 }];

describe('room crown lines', () => {
  it.each([
    { label: 'main tall', type: TALL, lines: undefined, z: 4, height: 86 },
    { label: 'selected tall', type: TALL, lines: crownLines, runLine: 'L2', z: 4, height: 92 },
    { label: 'wall upper', type: UPPER, lines: crownLines, wallLine: 'L2', z: 54, height: 42 },
    { label: 'main upper override', type: UPPER, lines: crownLines, wallLine: 'L2', runLine: 'main', z: 54, height: 36 },
    { label: 'explicit box top', type: TALL, lines: crownLines, runLine: 'L2', overrides: { boxTop: 88 }, z: 4, height: 84 },
    { label: 'missing run line', type: TALL, lines: crownLines, runLine: 'gone', z: 4, height: 86 },
  ])('sizes $label from its crown line (ML2)', ({ type, lines, runLine, wallLine, overrides, z, height }) => {
    const synced = syncRoom(room({
      crownLines: lines,
      walls: [wall({
        profile: { wallHeight: 108 },
        crownLineId: wallLine,
        runs: [run({ cabinetTypeId: type, heightMode: 'auto', crownLineId: runLine, overrides })],
      })],
    }), DEFAULT_SETTINGS);
    expect(synced.walls[0].runs[0]).toMatchObject({ z, height });
    expect(toRoomDocument(synced).walls[0].runs[0]).not.toHaveProperty('_crownTop');
  });

  it('loads valid crown lines and removes wall crown heights and invalid references (ML2)', () => {
    const result = roomFromDocument(room({
      profile: { crownTop: 100 },
      crownLines: [...crownLines, null, { id: '', height: 102 }, { id: 'zero', height: 0 },
        { id: 'infinite', height: Infinity }, { id: 'text', height: '102' }],
      walls: [wall({
        crownLineId: 'gone',
        profile: { crownTop: 90, wallHeight: 108 },
        runs: [run({ cabinetTypeId: TALL, heightMode: 'auto', crownLineId: 'gone' })],
      })],
    }), ELEVATION_SCHEMA_VERSION, DEFAULT_SETTINGS);
    expect(result.ok).toBe(true);
    expect(result.room.crownLines).toEqual(crownLines);
    expect(result.room.walls[0].profile).not.toHaveProperty('crownTop');
    expect(result.room.walls[0]).not.toHaveProperty('crownLineId');
    expect(result.room.walls[0].runs[0]).not.toHaveProperty('crownLineId');
    const synced = syncRoom(result.room, DEFAULT_SETTINGS);
    const tall = synced.walls[0].runs[0];
    expect(tall.z + tall.height).toBe(94);
  });

  it('warns when a run crown line is above the ceiling (ML2)', () => {
    const drawing = room({
      crownLines,
      walls: [wall({
        profile: { wallHeight: 96 },
        runs: [run({ cabinetTypeId: TALL, heightMode: 'auto', crownLineId: 'L2' })],
      })],
    });
    expect(roomDiagnostics(drawing, DEFAULT_SETTINGS)['run-1'].warnings)
      .toContainEqual({ code: 'crown-above-ceiling' });
  });

  it('labels crown lines in room order (ML2)', () => {
    expect(roomCrownLines(room({ crownLines }), DEFAULT_SETTINGS)).toEqual([
      { id: 'main', label: 'Crown line 1', short: 'CL1', height: 96 },
      { id: 'L2', label: 'Crown line 2', short: 'CL2', height: 102 },
    ]);
  });
});
