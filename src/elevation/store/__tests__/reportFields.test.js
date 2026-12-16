import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import elevationReducer, {
  addRoom, createInitialElevationState, renameRoom, setReportPartField, setRoomReportNote,
} from '../elevationSlice.js';
import {
  isRoom, normalizeElevationDocument, roomFromDocument, toElevationDocument, toRoomDocument,
} from '../persistence.js';

const golden = JSON.parse(readFileSync(new URL('../../model/__tests__/fixtures/golden.json', import.meta.url), 'utf8'));
const savedDocument = () => normalizeElevationDocument(structuredClone(golden));
const initialState = () => createInitialElevationState(null);
const setField = (state, field, value, extra = {}) => elevationReducer(state,
  setReportPartField({ key: 'c1', field, value, ...extra }));

describe('room report fields (RP2)', () => {
  it('trims and caps report text and stores or clears the shelf fold pick (AO6)', () => {
    let state = setField(initialState(), 'name', '  Microwave Cabinet ');
    expect(state.rooms[0].reportParts.c1).toEqual({ name: 'Microwave Cabinet' });
    state = setField(state, 'name', '  ');
    expect(state.rooms[0].reportParts).not.toHaveProperty('c1');
    state = setField(state, 'name', 'Cabinet');
    state = setField(state, 'note', '  Ship Fri  ');
    state = setField(state, 'name', null);
    expect(state.rooms[0].reportParts.c1).toEqual({ note: 'Ship Fri' });
    for (const [field, limit] of [['name', 60], ['note', 200], ['banding', 40]]) {
      const state = setField(initialState(), field, `  ${'x'.repeat(250)}  `);
      expect(state.rooms[0].reportParts.c1).toEqual({ [field]: 'x'.repeat(limit) });
      expect(isRoom(state.rooms[0])).toBe(true);
    }
    state = setField(state, 'banding', '  no banding  ');
    state = setField(state, 'shelfFold', 'l');
    expect(state.rooms[0].reportParts.c1).toEqual({ note: 'Ship Fri', banding: 'no banding', shelfFold: 'l' });
    for (const value of ['', 'wrapped', 'L', false, undefined]) {
      expect(setField(state, 'shelfFold', value)).toBe(state);
    }
    state = setField(state, 'shelfFold', null);
    state = setField(state, 'banding', '   ');
    expect(state.rooms[0].reportParts.c1).toEqual({ note: 'Ship Fri' });
  });

  it.each(['vendorId', 'frontVendorId'])('stores valid %s picks, refuses unknown vendors, and clears picks (MT5)', (field) => {
    for (const value of [null, '']) {
      let state = setField(initialState(), field, 'alpha');
      expect(state.rooms[0].reportParts.c1).toEqual({ [field]: 'alpha' });
      state = setField(state, field, value);
      expect(state.rooms[0].reportParts).not.toHaveProperty('c1');
    }
    let state = setField(initialState(), 'note', 'x');
    for (const value of ['nope', '  ', false, true, 1, undefined]) {
      expect(setField(state, field, value)).toBe(state);
    }
    state = setField(state, field, 'shop');
    expect(state.rooms[0].reportParts.c1).toEqual({ note: 'x', [field]: 'shop' });
    state = setField(state, field, null);
    expect(state.rooms[0].reportParts.c1).toEqual({ note: 'x' });
  });

  it('ignores unknown fields, invalid inputs, keys and rooms and targets the requested room', () => {
    const state = setField(initialState(), 'note', 'Keep');
    for (const [field, value, extra] of [
      ['color', 'red'], ['boxes', 'MAPLE PLY'], ['constructor', 'red'], ['name', 7], ['note', {}],
      ['note', 'x', { key: '' }],
      ['note', 'x', { key: null }], ['note', 'x', { roomId: 'missing' }],
    ]) expect(setField(state, field, value, extra)).toBe(state);
    let next = elevationReducer(state, addRoom({ name: 'Other' }));
    next = setField(next, 'note', 'First only', { roomId: state.activeRoomId });
    expect(next.rooms[0].reportParts.c1.note).toBe('First only');
    expect(next.rooms[1].reportParts).toEqual({});
  });

  it.each([
    [{ a: { vendorId: 'gone' } }, true],
    [{ a: { vendorId: '' } }, false],
    [{ a: { ['shop' + 'Built']: true } }, false],
  ])('validates report vendor picks %j as %s and saves valid report data (MT5)', (pickedParts, expected) => {
    const document = savedDocument();
    const room = document.rooms[0];
    expect(isRoom({ ...room, reportParts: pickedParts })).toBe(expected);
    for (const reportParts of [
      { a: { note: 7 } }, { a: { vendorId: false } }, { a: {} }, null, [],
      { a: null }, { a: [] }, { a: { color: 'red' } }, { a: { boxes: 'MAPLE PLY' } }, { a: { note: '' } },
      { a: { note: ' x ' } }, { a: { frontVendorId: null } },
      { a: { shelfFold: 'wrapped' } }, { a: { shelfFold: null } }, { a: { banding: '' } },
      { a: { vendorId: ' ' } }, { a: { frontVendorId: '' } }, { a: { frontVendorId: 7 } },
      ...[['name', 60], ['note', 200], ['banding', 40]].map(([field, limit]) => (
        { a: { [field]: 'x'.repeat(limit + 1) } }
      )),
    ]) expect(isRoom({ ...room, reportParts })).toBe(false);
    for (const reportNote of [null, false, 7, {}, ' x ', 'x'.repeat(401)]) {
      expect(isRoom({ ...room, reportNote })).toBe(false);
    }
    if (!expected) return;
    delete room.reportParts;
    expect(isRoom({ ...room, reportNote: 'Ship Fri' })).toBe(true);
    for (const reportParts of [pickedParts, {}, { a: { note: 'x' } }, { a: { banding: 'no banding', shelfFold: 'l' } },
      { a: { name: 'Cabinet', vendorId: 'alpha', frontVendorId: 'shop', note: 'x' }, removedPart: { note: 'Keep' } }]) {
      Object.assign(room, { reportParts, reportNote: 'Ship Fri' });
      expect(isRoom(room)).toBe(true);
      const normalized = normalizeElevationDocument(document);
      expect(normalized.rooms[0]).toEqual(room);
      let state = createInitialElevationState(normalized);
      state = elevationReducer(state, renameRoom({ roomId: room.id, name: 'Renamed' }));
      const serialized = JSON.parse(JSON.stringify(toElevationDocument(state)));
      const loaded = normalizeElevationDocument(serialized).rooms[0];
      const copied = roomFromDocument(toRoomDocument(loaded), document.schemaVersion, document.settings);
      expect(copied.ok).toBe(true);
      expect(copied.room).toMatchObject({ reportParts, reportNote: 'Ship Fri' });
    }
  });

  it('trims and caps room notes at 400 characters and clears blanks', () => {
    let state = initialState();
    state = elevationReducer(state, setRoomReportNote({ value: '  Ship Fri  ' }));
    expect(state.rooms[0].reportNote).toBe('Ship Fri');
    state = elevationReducer(state, setRoomReportNote({ value: `  ${'x'.repeat(450)}  ` }));
    expect(state.rooms[0].reportNote).toBe('x'.repeat(400));
    for (const value of [7, {}, undefined]) {
      expect(elevationReducer(state, setRoomReportNote({ value }))).toBe(state);
    }
    expect(elevationReducer(state, setRoomReportNote({ roomId: 'missing', value: 'x' }))).toBe(state);
    for (const value of ['  ', null, false]) {
      const cleared = elevationReducer(state, setRoomReportNote({ value }));
      expect(cleared.rooms[0].reportNote).toBe('');
    }
    state = elevationReducer(state, addRoom({ name: 'Other' }));
    state = elevationReducer(state, setRoomReportNote({ roomId: state.rooms[0].id, value: 'First' }));
    expect(state.rooms[0].reportNote).toBe('First');
    expect(state.rooms[1].reportNote).toBe('');
  });
});
