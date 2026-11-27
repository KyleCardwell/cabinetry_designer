import { expect, it } from 'vitest';
import { auto, fixed, room, run, wall } from '../../test/builders.js';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { normalizeCornerEnd } from '../../elevation/model/cornerEnd.js';
import { partScribe } from '../../elevation/model/scribe.js';
import { syncRoom } from '../../elevation/model/room.js';
import { shippingList } from '../shippingList.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0, scribe: 0.5 };

it.each([
  { name: 'floor base', z: 0, height: 34.5, cabinetTypeId: 1, size: '30 x 35 x 24', scribe: true },
  { name: 'base on toe kick', z: 4, height: 34.5, cabinetTypeId: 1, size: '30 x 34 1/2 x 24', scribe: false },
  { name: 'upper', z: 54, height: 34.5, cabinetTypeId: 2, size: '30 x 34 1/2 x 24', scribe: false },
])('orders the bottom allowance for a $name (RP3)', ({ z, height, cabinetTypeId, size, scribe }) => {
  const assembled = syncRoom(room({ walls: [wall({ runs: [run({ x: 24, width: 30,
    z, height, cabinetTypeId, autoCount: false, items: [auto('cab')],
    ends: { left: { type: 'none' }, right: { type: 'none' } },
  })] })] }), settings);
  const box = shippingList(assembled, settings).rows.find(({ key }) => key === 'cab');
  expect(box.size).toBe(size);
  expect(box.notes.includes('1/2" bottom scribe included')).toBe(scribe);
});

it.each([
  { name: 'floor frame', cabinetStyleId: 14, z: 0, sideWall: false,
    size: '31 1/2 x 35 x 13/16', note: '2" bottom rail (scribe)' },
  { name: 'flat wall stile', cabinetStyleId: 14, z: 4, sideWall: true,
    size: '30 1/2 x 34 1/2 x 13/16', note: '2" left stile (scribe)' },
  { name: 'beaded wall stile', cabinetStyleId: 15, z: 4, sideWall: true,
    size: '30 1/2 x 34 1/2 x 13/16', note: '2 1/4" left stile (scribe)' },
  { name: 'folded filler stile', cabinetStyleId: 14, z: 4, sideWall: true, filler: true,
    size: '30 1/2 x 34 1/2 x 13/16', note: '3 1/2" left stile (filler, scribe)' },
  { name: 'narrow wall stile', cabinetStyleId: 14, z: 4, sideWall: true, reveals: { left: 0.25 },
    size: '30 1/2 x 34 1/2 x 13/16', note: '1 1/2" left stile (scribe)' },
])('widens the edge member of a $name (RP3)', ({ cabinetStyleId, z, sideWall, filler, reveals, size, note }) => {
  const assembled = syncRoom(room({ style: { cabinetStyleId }, walls: [
    wall({ runs: [run({ x: sideWall ? 0 : 24, width: z === 0 ? 31.5 : 30, z, height: 34.5, autoCount: false,
      items: [{ ...(filler ? fixed('cab', 27.75) : auto('cab')), reveals }],
      anchors: { left: !!filler, right: false },
      ends: { left: filler ? { type: 'filler', width: 2.25 } : { type: 'none' }, right: { type: 'none' } },
    })] }),
    ...(sideWall ? [wall({ id: 'side', x1: 0, y1: 144, x2: 0, y2: 0 })] : []),
  ] }), settings);
  const rows = shippingList(assembled, settings).rows;
  const frame = rows.find(({ kind }) => kind === 'frame');
  expect(frame.size).toBe(size);
  expect(frame.notes).toContain(note);
  if (cabinetStyleId === 15) expect(frame.notes[0]).toBe('beaded face frame - 1 3/4" stiles & rails');
  if (z === 0) expect(rows.find(({ key }) => key === 'cab')).toMatchObject({
    size: '30 x 35 x 24', notes: expect.arrayContaining(['1/2" bottom scribe included']),
  });
});

it('widens every outside bay rail at the floor and ceiling (RP3)', () => {
  const assembled = syncRoom(room({ style: { cabinetStyleId: 14 }, walls: [wall({ height: 96,
    runs: [run({ x: 24, width: 60, z: 0, height: 96, cabinetTypeId: 3, autoCount: false,
      items: [auto('a'), auto('b')], ends: { left: { type: 'none' }, right: { type: 'none' } },
    })],
  })] }), settings);
  const frame = shippingList(assembled, settings).rows.find(({ kind }) => kind === 'frame');
  expect(frame.size).toBe('60 x 97 x 13/16');
  expect(frame.notes).toEqual(['2" top rail (scribe)', '2" bottom rail (scribe)']);
});

it('orders floor scribe on corner frame ranges and their bottom rails (RP3)', () => {
  for (const kind of [90, 45]) {
    const assembled = syncRoom(room({ style: { cabinetStyleId: 14 }, walls: [
      wall({ connections: { start: { wallId: 'return', endpoint: 'end' }, end: null },
        runs: [run({ width: 144, z: 0, height: 34.5, autoCount: false,
          items: [fixed('cc', 36), auto('a')], anchors: { left: true, right: false },
          ends: { left: normalizeCornerEnd({ corner: { kind } }), right: { type: 'none' } },
        })] }),
      wall({ id: 'return', x1: 0, y1: 144, x2: 0, y2: 0,
        connections: { start: null, end: { wallId: 'wall-1', endpoint: 'start' } } }),
    ] }), settings);
    expect(partScribe(assembled, settings).get('cc:frame').bottom).toBe(0.5);
    const frame = shippingList(assembled, settings).rows.find(({ key }) => key === 'cc:frame');
    expect(frame.notes).toContain('2" bottom rail (scribe)');
    if (kind === 90) expect(frame.notes.join('; ')).toContain('BR 2 x');
    else expect(frame.size).toContain(' x 35 x ');
  }
});
