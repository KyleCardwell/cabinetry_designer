import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { doorOrder } from '../../../reports/doorOrder.js';
import { reportHeader } from '../../../reports/header.js';
import { proBoxOrder } from '../../../reports/proBoxOrder.js';
import { shippingList } from '../../../reports/shippingList.js';
import { toDrawingPayload } from '../drawingPayload.js';
import { endViews } from '../endViews.js';
import { partNumbers } from '../partNumbers.js';
import { roomDiagnostics, syncRoom } from '../roomSync.js';
import { goldenRooms } from './helpers/goldenRooms.js';

const ids = vi.hoisted(() => ({ count: 0 }));
vi.mock('uuid', () => ({ v4: () => `outputs-golden-${(ids.count += 1)}` }));
beforeEach(() => {
  ids.count = 0;
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-01-01T12:00:00Z'));
});
afterEach(() => { vi.useRealTimers(); });

// Fixed report inputs; reportHeader still derives construction and drawer specs per room,
// just as ReportsDialog does. Local date components avoid timezone-dependent date labels.
const HEADER = {
  project: { name: 'Golden Job', address: '100 Golden Street' },
  roomName: 'Golden Room',
  jobNumber: 'GC0-001',
  revision: 'GC0',
  date: new Date(2026, 0, 1, 12),
};

function sorted(value) {
  if (value instanceof Map) return sorted(Object.fromEntries(value));
  if (value instanceof Set) return [...value].map(sorted);
  if (Array.isArray(value)) return value.map(sorted);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]));
  }
  return value;
}
const stable = (value) => `${JSON.stringify(sorted(value), null, 2)}\n`;
const kinds = (parts) => parts.reduce((counts, { kind }) => {
  counts[kind] = (counts[kind] ?? 0) + 1;
  return counts;
}, {});

function coverage({ payload, parts, shipping, doorOrder, proBox, diagnostics }, room, settings) {
  const messages = [parts, shipping, doorOrder, proBox, ...Object.values(diagnostics)];
  // Coverage inventories keep wall views then candidate order; payload order follows the sheet (EV5.1).
  const byKey = new Map(payload.elevations.map((view) => [view.key, view]));
  const elevations = [
    ...payload.elevations.filter(({ endView }) => !endView),
    ...endViews(room, settings).flatMap(({ key }) => byKey.has(key) ? [byKey.get(key)] : []),
  ];
  return {
    elevations: elevations.map(({ wallId, side, parts }) => ({ wallId, side, partKinds: kinds(parts) })),
    planPartKinds: kinds(payload.plan.parts),
    counts: {
      parts: parts.parts.length,
      shippingRows: shipping.rows.length,
      doorOrderLines: doorOrder.pages.reduce((count, page) =>
        count + page.sections.reduce((sum, section) => sum + section.lines.length, 0), 0),
      proBoxLines: proBox.lines.length,
      warnings: messages.reduce((sum, output) => sum + (output.warnings?.length ?? 0), 0),
      errors: messages.reduce((sum, output) => sum + (output.errors?.length ?? 0), 0),
    },
  };
}

const goldenPayloads = [];
let outputFailure;
describe.sequential('GC0 golden outputs', () => {
  for (const { key, name, load } of goldenRooms()) {
    it(`${key} ${name} outputs`, async (context) => {
      if (outputFailure) context.skip();
      let outputs;
      try {
        const { room, settings, shop } = load();
        const synced = syncRoom(room, settings);
        const header = reportHeader({
          ...HEADER,
          room: { ...synced, name: HEADER.roomName },
          settings: { ...settings, report: { ...settings.report, jobNumber: HEADER.jobNumber } },
        });
        outputs = {
          payload: toDrawingPayload(synced, settings),
          parts: partNumbers(synced, settings),
          shipping: shippingList(synced, settings, shop),
          doorOrder: doorOrder(synced, settings),
          proBox: proBoxOrder(synced, settings, header),
          diagnostics: roomDiagnostics(room, settings),
        };
        outputs.coverage = coverage(outputs, synced, settings);
      } catch (error) {
        outputFailure = error;
        error.message = `${key} ${name}: ${error.message}`;
        throw error;
      }
      goldenPayloads.push({ key, payload: outputs.payload });
      // DT2.2: payload toe kicks sit three inches behind the face, including corner returns.
      // SL9: rows are 1/4" apart; the first plan row and through lines stay 3/8" out.
      // Compute every output before writing any snapshot for this room.
      for (const [file, value] of Object.entries(outputs)) {
        const path = fileURLToPath(new URL(`./__golden__/${key}/${file}.json`, import.meta.url));
        // SL5.7 checks planSpan separately without changing the golden payload snapshot.
        const snapshot = file === 'payload' ? {
          ...value,
          elevations: value.elevations.map(({ planSpan, ...elevation }) => elevation), // eslint-disable-line no-unused-vars
        } : value;
        await expect(stable(snapshot)).toMatchFileSnapshot(path);
      }
    });
  }
});

it.each([
  ['carry contiguous strips that reach back from the part front', (parts) => {
    for (const part of parts.filter(({ strips }) => strips)) {
      expect(part.strips.length).toBeGreaterThan(1);
      expect(part.strips[0].z1).toBeCloseTo(part.z, 6);
      expect(part.strips.at(-1).z2).toBeCloseTo(part.z + part.height, 6);
      part.strips.forEach((strip, index) => {
        expect(strip.z2).toBeGreaterThan(strip.z1);
        expect(strip.front).toBeLessThanOrEqual(part.front + 1e-6);
        if (index) expect(strip.z1).toBeCloseTo(part.strips[index - 1].z2, 6);
      });
      expect(part.strips.some(({ front }) => front < part.front - 1e-6)).toBe(true);
    }
  }],
  ['leave toe kicks, stone tops and parts below runs without strips', (parts) => {
    const plain = parts.filter(({ kind }) => !['crown', 'top_mold', 'furniture_base', 'countertop'].includes(kind));
    expect(plain.filter(({ strips }) => strips)).toEqual([]);
  }],
  ['give crowns at one height the same insets (N4)', (parts, key) => {
    if (key !== 'N4') return;
    const byHeight = new Map();
    for (const part of parts.filter(({ kind, strips }) => kind === 'crown' && strips)) {
      const insets = part.strips.map(({ z1, z2, front }) => [z1 - part.z, z2 - part.z, part.front - front]);
      const known = byHeight.get(`${part.z}:${part.height}`);
      if (!known) byHeight.set(`${part.z}:${part.height}`, insets);
      else {
        expect(insets).toHaveLength(known.length);
        insets.forEach((row, i) => row.forEach((value, j) => expect(value).toBeCloseTo(known[i][j], 6)));
      }
    }
    expect(byHeight.size).toBeGreaterThan(0);
  }],
])('band parts %s (D7)', (_title, check) => {
  expect(goldenPayloads).toHaveLength(goldenRooms().length);
  for (const { key, payload } of goldenPayloads) {
    check(payload.elevations.flatMap(({ parts }) => parts), key);
  }
});

it('places every golden elevation badge without overlapping another box (GC5)', () => {
  expect(goldenPayloads).toHaveLength(goldenRooms().length);
  for (const { key, payload } of goldenPayloads) {
    for (const elevation of payload.elevations) {
      const badges = elevation.partNumbers;
      for (let i = 0; i < badges.length; i += 1) {
        for (let j = i + 1; j < badges.length; j += 1) {
          const a = badges[i];
          const b = badges[j];
          const overlap = Math.abs(a.x - b.x) < (a.width + b.width) / 2 - 1e-6
            && Math.abs(a.z - b.z) < (a.height + b.height) / 2 - 1e-6;
          expect(overlap, `${key} ${elevation.letter}: ${a.key} / ${b.key}`).toBe(false);
        }
      }
    }
  }
});
