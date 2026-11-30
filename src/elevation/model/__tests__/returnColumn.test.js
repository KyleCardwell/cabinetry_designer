import { describe, expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { cornerShapes } from '../cornerParts.js';
import { endColumnSection } from '../returnColumn.js';
import { resolveWall, syncRoom } from '../room.js';
import { runSections } from '../runSections.js';
import { runSide } from '../runSide.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0 };
const NONE = { type: 'none' };

function returnRoom(items, overrides = {}) {
  return syncRoom(room({ walls: [
    wall({ id: 'H', x2: 120, connections: { start: null, end: { wallId: 'R', endpoint: 'start' } } }),
    wall({ id: 'R', x1: 120, y1: 0, x2: 120, y2: 120,
      connections: { start: { wallId: 'H', endpoint: 'end' }, end: null },
      runs: [run({ id: 'return', width: 60, height: 34.5, autoCount: false,
        ends: { left: NONE, right: NONE }, anchors: { left: true, right: false }, items, ...overrides })],
    }),
  ] }), settings);
}

const returnParts = (subject, options) => cornerShapes(subject, subject.walls[0], 'front', settings, options)
  .find(({ kind, runId }) => kind === 'return' && runId === 'return').parts;
const part = (parts, name) => parts.find(({ id }) => id.endsWith(`:${name}`));

describe('return column sections (RS3)', () => {
  it('cuts the shorter corner column and views the full far column end-on (RS3)', () => {
    const subject = returnRoom([
      { ...auto('corner'), top: { value: 4.5, source: 'manual' } }, auto('far'),
    ]);
    const view = resolveWall(subject, subject.walls[1], 'front');
    const current = view.runs[0];
    const column = endColumnSection(subject, view, current, 'left', settings);
    expect(column.box).toEqual({ z: current.z, height: 30 });
    expect(part(returnParts(subject), 'box')).toMatchObject({ kind: 'section', z: current.z, height: 30 });
    expect(part(returnParts(subject), 'faces')).toMatchObject(column.faces);
    expect(part(returnParts(subject, { returns: 'end' }), 'box'))
      .toMatchObject({ kind: 'profile', z: current.z, height: 34.5 });
  });

  it('hangs a face frame upper section below its box by the frame drop (RS3)', () => {
    const upper = {
      cabinetTypeId: CABINET_TYPE_IDS.UPPER, z: 54.75, height: 36, depth: 12,
      style: { cabinetStyleId: 14 }, autoCount: false, ends: { left: NONE, right: NONE },
    };
    const subject = syncRoom(room({ walls: [wall({ runs: [
      run({ ...upper, id: 'adjacent', width: 30, items: [auto('adjacent-box')] }),
      run({ ...upper, id: 'upper', x: 30, width: 60, items: [auto('upper-box')],
        anchors: { left: { to: 'joint', runId: 'adjacent' }, right: false } }),
    ] })] }), settings);
    const view = resolveWall(subject, subject.walls[0], 'front');
    const current = view.runs.find(({ id }) => id === 'upper');
    expect(current._frame.drop).toBe(0.75);
    const expected = { z: current.z - 0.75, height: current.height + 0.75 };
    const column = endColumnSection(subject, view, current, 'left', settings);
    expect(column.faces).toEqual(expected);
    expect(runSide(subject, view, current, settings, { column }).find(({ piece }) => piece === 'faces'))
      .toMatchObject(expected);
  });

  it('falls back to the run section for a void at the corner end (RS3)', () => {
    const subject = returnRoom([{ id: 'open', kind: 'void', width: null }, auto('far')]);
    const view = resolveWall(subject, subject.walls[1], 'front');
    const current = view.runs[0];
    const column = endColumnSection(subject, view, current, 'left', settings);
    expect(column).toBeNull();
    expect(runSide(subject, view, current, settings, { column })).toEqual(runSections(subject, view, current, settings));
    for (const piece of runSections(subject, view, current, settings)) {
      expect(part(returnParts(subject), piece.piece)).toMatchObject({ z: piece.z, height: piece.height });
    }
  });

  it('cuts a crossing host run with the run-level section even with a shorter end column (RS3)', () => {
    const subject = syncRoom(room({ walls: [
      wall({ id: 'H', x2: 120, runs: [run({ id: 'crossing', width: 120, height: 34.5,
        autoCount: false, ends: { left: NONE, right: NONE },
        items: [{ ...auto('short'), top: { value: 4.5, source: 'manual' } }, auto('far')],
      })] }),
      wall({ id: 'W', x1: 60, y1: 0, x2: 60, y2: 72, thickness: 0,
        landings: { start: { wallId: 'H', side: 'front', ref: 'left', to: 'near', offset: 60 }, end: null },
        runs: [run({ id: 'desk', width: 40, items: [auto('desk')], anchors: { left: true, right: false } })],
      }),
    ] }), settings);
    const view = resolveWall(subject, subject.walls[0], 'front');
    const current = view.runs[0];
    expect(endColumnSection(subject, view, current, 'left', settings).box.height).toBe(30);
    const parts = cornerShapes(subject, subject.walls[1], 'front', settings, { returns: 'end' })
      .find(({ key }) => key === 'left:H:crossing').parts;
    expect(part(parts, 'box')).toMatchObject({ kind: 'section', height: 34.5 });
    for (const piece of runSections(subject, view, current, settings)) {
      expect(part(parts, piece.piece)).toMatchObject({ z: piece.z, height: piece.height });
    }
  });
});
