import { describe, expect, it } from 'vitest';
import { fixed, room, run, wall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../../model/constants.js';
import { updateRootItem } from '../../model/grid.js';
import { cloneRoom } from '../../model/roomClone.js';
import { syncRoom } from '../../model/roomSync.js';
import { findSection, isSection, sectionCellAt, sectionSnapX, sectionX, syncSections } from '../../model/sections.js';
import { isRoom } from '../documentValidation.js';
import elevationReducer, {
  addSection, createInitialElevationState, deleteRun, deleteSection, deleteWall, flipWall, updateSection,
} from '../elevationSlice.js';
import { ELEVATION_SCHEMA_VERSION, roomFromDocument, toRoomDocument } from '../persistence.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0 };
const source = syncRoom(room({ walls: [wall({ runs: [run({
  width: 72, autoCount: false,
  ends: { left: { type: 'none' }, right: { type: 'none' } },
  items: [fixed('b1', 24), fixed('b2', 48)],
})] })] }), settings);
const initial = {
  ...createInitialElevationState(null), settings, rooms: [source], activeRoomId: source.id,
  activeWallId: 'wall-1',
};

describe('stored sections', () => {
  it.each([
    { behavior: 'follows a cabinet center through a width change', at: 'center', offset: -8, value: 40,
      edit: 'resize', expected: { value: 43 } },
    { behavior: 'follows a cabinet edge through a width change', at: 'left', offset: 3, value: 27,
      edit: 'resize', expected: { value: 33 } },
    { behavior: 'allows an offset outside a cabinet', at: 'right', offset: 2, value: 74,
      expected: { value: 74 } },
    { behavior: 'changes the measured end without moving', at: 'center', offset: -8, value: 40,
      edit: 'from', expected: { from: 'right', value: 104, cell: { offset: -8 } } },
    { behavior: 'changes an attached distance through its offset', at: 'center', offset: -8, value: 40,
      edit: 'value', expected: { value: 50, cell: { runId: 'run-1', itemId: 'b2', offset: 2 } } },
    { behavior: 'detaches when the run is deleted', at: 'center', offset: -8, value: 40,
      edit: 'run', expected: { value: 40 } },
    { behavior: 'mirrors the attachment and look when the wall flips', at: 'left', offset: 3, value: 27,
      look: 'right', edit: 'flip', expected: { from: 'right', value: 27, look: 'left',
        cell: { runId: 'run-1', itemId: 'b2', at: 'right', offset: -3 } } },
    { behavior: 'removes the sections key when the wall is deleted', value: 12, edit: 'wall' },
  ])('$behavior (EV6)', ({ at, offset, value, look, edit, expected }) => {
    const action = addSection({ wallId: 'wall-1', from: 'left', value, look,
      ...(at ? { cell: { runId: 'run-1', itemId: 'b2', at, offset } } : {}),
    });
    const sectionId = action.payload.id;
    let state = elevationReducer(initial, action);
    const added = findSection(state.rooms[0], sectionId);
    expect(added.value).toBe(value);
    if (at) expect(sectionCellAt(state.rooms[0], added, added.cell, settings)).toBe(offset);
    if (edit === 'resize') {
      const resized = cloneRoom(state.rooms[0]);
      const cabinetRun = resized.walls[0].runs[0];
      cabinetRun.grid = updateRootItem(updateRootItem(cabinetRun.grid, 'b1', { width: 30 }), 'b2', { width: 42 });
      state = { ...state, rooms: [syncRoom(resized, settings)] };
    } else if (edit === 'from') state = elevationReducer(state, updateSection({ sectionId, from: 'right' }));
    else if (edit === 'value') state = elevationReducer(state, updateSection({ sectionId, value: 50 }));
    else if (edit === 'run') state = elevationReducer(state, deleteRun({ wallId: 'wall-1', runId: 'run-1' }));
    else if (edit === 'flip') state = elevationReducer(state, flipWall({ wallId: 'wall-1' }));
    else if (edit === 'wall') state = elevationReducer(state, deleteWall({ wallId: 'wall-1' }));
    if (edit === 'wall') expect(state.rooms[0]).not.toHaveProperty('sections');
    else {
      const section = findSection(state.rooms[0], sectionId);
      expect(section).toMatchObject(expected);
      if (edit === 'run') expect(section).not.toHaveProperty('cell');
      expect(syncSections(state.rooms[0], settings)).toBe(state.rooms[0]);
    }
  });

  it('keeps the position when attaching, changing the followed edge or detaching (EV6)', () => {
    const action = addSection({ wallId: 'wall-1', from: 'left', value: 40 });
    const sectionId = action.payload.id;
    let state = elevationReducer(initial, action);
    for (const [at, offset] of [['center', -8], ['left', 16], ['right', -32]]) {
      state = elevationReducer(state, updateSection({ sectionId,
        cell: { runId: 'run-1', itemId: 'b2', at, offset: 0 },
      }));
      expect(findSection(state.rooms[0], sectionId)).toMatchObject({ value: 40, cell: { at, offset } });
    }
    state = elevationReducer(state, updateSection({ sectionId,
      cell: { runId: 'run-1', itemId: 'b2', at: 'right', offset: 2 },
    }));
    expect(findSection(state.rooms[0], sectionId).value).toBe(74);
    state = elevationReducer(state, updateSection({ sectionId, cell: null }));
    expect(findSection(state.rooms[0], sectionId)).toMatchObject({ value: 74 });
    expect(findSection(state.rooms[0], sectionId)).not.toHaveProperty('cell');
    state = elevationReducer(state, deleteSection({ sectionId }));
    expect(state.rooms[0]).not.toHaveProperty('sections');

    const openRoom = syncRoom(room({ walls: [wall({ runs: [run({
      wallSide: 'back', width: 72, autoCount: false,
      ends: { left: { type: 'none' }, right: { type: 'none' } },
      items: [fixed('b1', 24), { id: 'space', kind: 'void', width: 48 }],
    })] })] }), settings);
    const openSection = { id: 'open', wallId: 'wall-1', wallSide: 'back', from: 'left', value: 40,
      look: 'left', cell: { runId: 'run-1', itemId: 'space', at: 'center', offset: 0 } };
    openSection.cell.offset = sectionCellAt(openRoom, openSection, openSection.cell, settings);
    const attached = syncSections({ ...openRoom, sections: [openSection] }, settings);
    expect(attached.sections[0].value).toBe(40);
    const moved = cloneRoom(attached);
    moved.walls[0].runs[0].x = 10;
    expect(syncRoom(moved, settings).sections[0].value).toBe(50);
    delete moved.walls[0].runs[0].wallSide;
    const detached = syncRoom(moved, settings).sections[0];
    expect(detached.value).toBe(40);
    expect(detached).not.toHaveProperty('cell');
  });

  it('validates section settings and stores beyond only when off (EV8)', () => {
    const action = addSection({ wallId: 'wall-1', from: 'left', value: 40,
      cell: { runId: 'run-1', itemId: 'b2', at: 'center', offset: -8 },
    });
    let state = elevationReducer(initial, action);
    const stored = toRoomDocument(state.rooms[0]);
    const section = stored.sections[0];
    expect(section).toEqual({ id: action.payload.id, wallId: 'wall-1', from: 'left', value: 40, look: 'left',
      cell: { runId: 'run-1', itemId: 'b2', at: 'center', offset: -8 } });
    expect(isSection(section)).toBe(true);
    expect(isRoom(stored)).toBe(true);
    expect(roomFromDocument(JSON.parse(JSON.stringify(stored)), ELEVATION_SCHEMA_VERSION, settings))
      .toMatchObject({ ok: true, room: { sections: [section] } });
    const cloned = cloneRoom(stored);
    expect(cloned.sections[0]).not.toBe(section);
    expect(cloned.sections[0].cell).not.toBe(section.cell);
    state = elevationReducer(state, updateSection({ sectionId: section.id, beyond: false }));
    const off = findSection(state.rooms[0], section.id);
    expect(off.beyond).toBe(false);
    expect(isSection(off)).toBe(true);
    expect(roomFromDocument(JSON.parse(JSON.stringify(toRoomDocument(state.rooms[0]))),
      ELEVATION_SCHEMA_VERSION, settings)).toMatchObject({ ok: true, room: { sections: [off] } });
    state = elevationReducer(state, updateSection({ sectionId: section.id, beyond: true }));
    expect(findSection(state.rooms[0], section.id)).not.toHaveProperty('beyond');
    for (const invalid of [
      null, [], {}, { ...section, extra: true }, { ...section, wallSide: 'front' },
      { ...section, id: '' }, { ...section, wallId: '' }, { ...section, from: 'center' },
      { ...section, value: NaN }, { ...section, look: 'back' }, { ...section, cell: null },
      { ...section, beyond: true }, { ...section, beyond: null }, { ...section, beyond: 0 },
      { ...section, cell: { ...section.cell, extra: true } },
      { ...section, cell: { ...section.cell, runId: '' } },
      { ...section, cell: { ...section.cell, itemId: '' } },
      { ...section, cell: { ...section.cell, at: 'top' } },
      { ...section, cell: { ...section.cell, offset: Infinity } },
    ]) {
      expect(isSection(invalid)).toBe(false);
      expect(isRoom({ ...stored, sections: [invalid] })).toBe(false);
    }
    for (const sections of [null, {}, [], [section, section]]) {
      expect(isRoom({ ...stored, sections })).toBe(false);
    }
    expect(sectionX({ ...section, value: 200 }, 144)).toBe(144);
    expect(sectionX({ ...section, from: 'right', value: 200 }, 144)).toBe(0);
  });
});

it.each([
  [47.3, 48], [40.02, 40], [150, 144],
])('snaps section position %s to %s on its face (EV6)', (x, expected) => {
  const snapRoom = syncRoom(room({ walls: [wall({ runs: [source.walls[0].runs[0], run({
    id: 'upper', cabinetTypeId: CABINET_TYPE_IDS.UPPER, width: 60, z: 54, height: 30, depth: 12, autoCount: false,
    ends: { left: { type: 'none' }, right: { type: 'none' } }, items: [fixed('u1', 60)],
  })] })] }), settings);
  expect(sectionSnapX(snapRoom, snapRoom.walls[0], 'front', x, settings, { tolerance: 1 })).toBe(expected);
});
