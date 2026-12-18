import { describe, expect, it, vi } from 'vitest';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../../model/constants.js';
import { elevationMarkers } from '../elevationMarkers.js';
import { boxesOverlap, lineHitsBox } from '../../model/planBoxes.js';
import { polygonContainsPoint } from '../../model/footprints.js';
import * as placement from '../../model/planMarkPlacement.js';
import { planSolidParts } from '../../model/planParts.js';
import { planMarks } from '../../model/planMarks.js';
import { planDimensions } from '../../model/planDimensions.js';
import { syncRoom } from '../../model/room.js';
import { dot, elevationToPlan, subtract, wallFrame } from '../../model/geometry.js';
import { endViews, endViewLetters, endViewDrawing } from '../../model/endViews.js';
import { toDrawingPayload } from '../../model/drawingPayload.js';
import { wallSideFrame } from '../../model/wallSides.js';
import { goldenRooms } from '../../model/__tests__/helpers/goldenRooms.js';
import { room, run, wall } from '../../../test/builders.js';

describe('elevationMarkers', () => {
  it.each([['G1', 'A2'], ['N3', 'A1'], ['S1', 'B1']])('keeps %s end marker %s inside the room on screen and DXF (EV3)', (key, letter) => {
    const loaded = goldenRooms().find((entry) => entry.key === key).load();
    const { settings } = loaded;
    const testRoom = syncRoom(loaded.room, settings);
    const letters = endViewLetters(testRoom, settings);
    const view = endViews(testRoom, settings).find((view) => letters.get(view.key) === letter);
    const wall = testRoom.walls.find(({ id }) => id === view.end.wallId);
    const run = wall.runs.find(({ id }) => id === view.end.runId);
    const frame = wallSideFrame(testRoom, wall);
    const origin = elevationToPlan(frame,
      run.x + (view.end.side === 'left' ? 13 / 32 : run.width - 13 / 32), run.depth / 2);
    const parts = planSolidParts(testRoom, settings);
    const dxf = planMarks(testRoom, settings, planDimensions(testRoom, settings), parts).marks
      .find(({ text }) => text === letter);
    const points = [4, 1].map((scale) => elevationMarkers(testRoom, settings, scale)
      .find((marker) => marker.key === view.key).point);
    points.push({ x: dxf.at[0], y: -dxf.at[1] });
    // The flag's point stays 3" outside the panel's outer face, or level with it by N3's wall (EV5.1.2): 1.8 radii on screen, 0.27" on paper at 1/2" scale.
    const panel = endViewDrawing(testRoom, view.end, settings).parts.find(({ panelOf }) => panelOf === view.key);
    const outward = view.end.side === 'left' ? -1 : 1;
    for (const [point, tip] of [[points[0], 1.8 * 14 / 4], [points[2], 0.27 * 24]]) {
      expect(outward * dot(subtract(point, frame.leftPoint), frame.r) - tip).toBeGreaterThanOrEqual(panel.front + (key === 'N3' ? 0 : 3) - 1e-6);
    }
    for (const point of points) {
      for (const wall of testRoom.walls.filter(({ thickness }) => thickness > 0)) {
        const { r, n, length, leftPoint } = wallFrame(testRoom, wall);
        const center = elevationToPlan({ r, n, leftPoint }, length / 2, -wall.thickness / 2);
        expect(lineHitsBox([[origin.x, origin.y], [point.x, point.y]], {
          center: [center.x, center.y], axes: [[r.x, r.y], [n.x, n.y]],
          half: [length / 2, wall.thickness / 2],
        }), `${key} crosses ${wall.id}`).toBe(false);
      }
      expect(dot(subtract(point, frame.leftPoint), frame.n)).toBeGreaterThan(0);
      if (key === 'G1') {
        const bases = new Set(wall.runs.filter(({ cabinetTypeId }) => cabinetTypeId === CABINET_TYPE_IDS.BASE)
          .map(({ id }) => id));
        const front = Math.max(...parts.filter(({ kind, runId }) => kind === 'cabinet' && bases.has(runId))
          .flatMap(({ points }) => points.map(([x]) => x)));
        expect(point.x).toBeGreaterThan(front);
      } else if (key === 'N3') {
        expect(point.y).toBeLessThan(109);
      } else {
        expect(dot(subtract(point, frame.leftPoint), frame.r)).toBeGreaterThanOrEqual(panel.front - 1e-6);
      }
    }
  });

  it.each([[40, 30], [48, 40]])('places an end marker inside a closed %s by %s room at both zoom levels and in the payload (EV3)', (width, height) => {
    const corners = [[0, 0], [width, 0], [width, height], [0, height]];
    const testRoom = syncRoom(room({
      endViews: { 'run:closet-run:left': 'on' },
      walls: corners.map(([x1, y1], i) => wall({
        id: `wall-${i}`, x1, y1, x2: corners[(i + 1) % 4][0], y2: corners[(i + 1) % 4][1],
        thickness: 4.5,
        connections: {
          start: { wallId: `wall-${(i + 3) % 4}`, endpoint: 'end' },
          end: { wallId: `wall-${(i + 1) % 4}`, endpoint: 'start' },
        },
        runs: i === 1 ? [run({ id: 'closet-run', width: 32, ends: {
          left: { type: 'end_panel' }, right: { type: 'filler' },
        } })] : [],
      })),
    }), DEFAULT_SETTINGS);
    const letter = endViewLetters(testRoom, DEFAULT_SETTINGS).get('run:closet-run:left');
    const points = [1, 4].map((scale) => elevationMarkers(testRoom, DEFAULT_SETTINGS, scale)
      .find(({ key }) => key === 'run:closet-run:left').point);
    const marker = toDrawingPayload(testRoom, DEFAULT_SETTINGS).plan.marks.find(({ text }) => text === letter);
    points.push({ x: marker.at[0], y: -marker.at[1] });
    for (const { x, y } of points) {
      expect(x).toBeGreaterThan(0);
      expect(x).toBeLessThan(width);
      expect(y).toBeGreaterThan(0);
      expect(y).toBeLessThan(height);
    }
  });

  it('points the end view flags toward the left and right ends on screen and DXF (EV3)', () => {
    const testRoom = syncRoom(room({
      endViews: { 'run:run-1:left': 'on', 'run:run-1:right': 'on' },
      walls: [wall({ runs: [run({ x: 40, width: 60, ends: {
        left: { type: 'end_panel' }, right: { type: 'end_panel' },
      } })] })],
    }), DEFAULT_SETTINGS);
    const screen = elevationMarkers(testRoom, DEFAULT_SETTINGS, 4);
    const dxf = planMarks(testRoom, DEFAULT_SETTINGS, planDimensions(testRoom, DEFAULT_SETTINGS),
      planSolidParts(testRoom, DEFAULT_SETTINGS)).marks;
    for (const [side, toward] of [['left', 1], ['right', -1]]) {
      const marker = screen.find(({ key }) => key === `run:run-1:${side}`);
      // The screen flag tip subtracts direction; the DXF flag follows direction in y-up coordinates.
      expect(-marker.direction.x).toBe(toward);
      expect(marker.direction.y).toBe(0);
      const mark = dxf.find(({ text }) => text === marker.letter);
      expect(mark.direction).toEqual([toward, 0]);
      expect((marker.point.x - (side === 'left' ? 40 : 100)) * toward).toBeLessThan(-6);
      expect((mark.at[0] - (side === 'left' ? 40 : 100)) * toward).toBeLessThan(-6);
    }
  });

  it('clears N4 cabinet footprints and keeps already clear marker points (GC5.2)', () => {
    const { room, settings } = goldenRooms().find(({ key }) => key === 'N4').load();
    const place = vi.spyOn(placement, 'placePlanMarks');
    try {
      const markers = elevationMarkers(room, settings, 4, 1);
      const [items, , options] = place.mock.calls[0];
      const [, blockers] = place.mock.calls[2];
      const moved = place.mock.results[2].value;
      const withoutFootprints = placement.placePlanMarks(items, {}, options);
      const footprints = planSolidParts(room, settings)
        .filter(({ kind }) => kind === 'cabinet' || kind === 'wall')
        .map(({ id, kind, points }) => ({ id, kind, points: points.map(([x, y]) => [x, -y]) }));
      expect(blockers.polygons).toEqual(footprints.map(({ points }) => points));
      const boxAt = (key, at) => {
        const item = items.find((item) => item.key === key);
        return {
          center: at.map((value, i) => value + item.shift[i]),
          axes: item.axes,
          half: item.half.map((half) => half + options.gap / 2),
        };
      };
      const hits = (box, { points }) => polygonContainsPoint(points.map(([x, y]) => ({ x, y })),
        { x: box.center[0], y: box.center[1] })
        || points.some((point, i) => lineHitsBox([point, points[(i + 1) % points.length]], box));
      const cabinets = footprints.filter(({ kind }) => kind === 'cabinet');
      const clearBefore = withoutFootprints.filter(({ key, at }) => (
        !footprints.some((polygon) => hits(boxAt(key, at), polygon))
      ));
      expect(markers.map(({ letter }) => letter)).toEqual(expect.arrayContaining(['E', 'F']));
      for (const { key, point, letter } of markers) {
        const box = boxAt(key, [point.x, point.y]);
        expect(cabinets.filter((polygon) => hits(box, polygon)).map(({ id }) => id), letter).toEqual([]);
      }
      for (const { key, hits } of moved) {
        expect(hits, markers.find((marker) => marker.key === key).letter).toBe(0);
      }
      expect(clearBefore.length).toBeGreaterThan(0);
      for (const { key, at } of clearBefore) {
        expect(markers.find((marker) => marker.key === key).point).toEqual({ x: at[0], y: at[1] });
      }
    } finally {
      place.mockRestore();
    }
  });

  it('separates nearby marker footprints at full and smaller zoom (GC5.1)', () => {
    const testRoom = room({ walls: [
      wall({ id: 'A', y1: 0, y2: 0, elevationForced: true }),
      wall({ id: 'B', y1: 10, y2: 10, elevationForced: true }),
    ] });

    for (const scale of [1, 0.5]) {
      const markers = elevationMarkers(testRoom, DEFAULT_SETTINGS, scale);
      expect(markers).toHaveLength(2);
      const boxes = markers.map(({ point, direction }) => {
        const u = [-direction.x, -direction.y];
        return {
          center: [point.x + u[0] * 5.6 / scale, point.y + u[1] * 5.6 / scale],
          axes: [u, [-u[1], u[0]]],
          half: [21.1 / scale, 22.5 / scale], // Footprint plus half of the 3px gap on each side.
        };
      });
      expect(boxesOverlap(boxes[0], boxes[1])).toBe(false);
    }
  });

  it('places front and back markers past the deepest run', () => {
    const testRoom = room({ walls: [wall({ id: 'H', x1: 0, y1: 0, x2: 246, y2: 0, thickness: 4.5, runs: [
      run({ id: 'B1', cabinetTypeId: CABINET_TYPE_IDS.BASE, depth: 24, width: 30, x: 20 }),
      run({ id: 'U1', cabinetTypeId: CABINET_TYPE_IDS.UPPER, depth: 12, width: 30, x: 100, wallSide: 'back' }),
    ] })] });

    expect(elevationMarkers(testRoom, DEFAULT_SETTINGS, 2)).toEqual([
      {
        key: 'H',
        wallId: 'H',
        side: 'front',
        letter: 'A',
        point: { x: 35, y: 43.375 },
        direction: { x: 0, y: 1 },
      },
      {
        key: 'H:back',
        wallId: 'H',
        side: 'back',
        letter: 'B',
        point: { x: 131, y: -52.875 },
        direction: { x: 0, y: -1 },
      },
    ]);
  });

  it('centres a marker on the span of the side runs', () => {
    const testRoom = room({ walls: [wall({ id: 'H', x1: 0, y1: 0, x2: 246, y2: 0, thickness: 4.5, runs: [
      run({ id: 'B1', cabinetTypeId: CABINET_TYPE_IDS.BASE, depth: 24, width: 30, x: 20 }),
      run({ id: 'B2', cabinetTypeId: CABINET_TYPE_IDS.BASE, depth: 24, x: 140, width: 40 }),
    ] })] });

    expect(elevationMarkers(testRoom, DEFAULT_SETTINGS, 2)).toEqual([
      {
        key: 'H',
        wallId: 'H',
        side: 'front',
        letter: 'A',
        point: { x: 100, y: 43.375 },
        direction: { x: 0, y: 1 },
      },
    ]);
  });

  it('keeps the shifted wall-centre marker for a side with no runs', () => {
    const testRoom = room({ walls: [wall({ id: 'H', x1: 0, y1: 0, x2: 246, y2: 0, thickness: 4.5, elevationForced: true })] });

    expect(elevationMarkers(testRoom, DEFAULT_SETTINGS, 2)).toEqual([
      {
        key: 'H',
        wallId: 'H',
        side: 'front',
        letter: 'A',
        point: { x: 135, y: 18.5 },
        direction: { x: 0, y: 1 },
      },
    ]);
  });

  it('Kyle 2026-10-23: a combined elevation centres its marker on all its walls, past every face\'s cabinets', () => {
    const to = (wallId, endpoint) => ({ wallId, endpoint });
    const testRoom = room({ walls: [
      wall({ id: 'A', x1: 0, y1: 0, x2: 100, y2: 0, thickness: 4.5, connections: { start: null, end: to('J', 'start') },
        runs: [run({ id: 'A1', cabinetTypeId: CABINET_TYPE_IDS.BASE, depth: 24, width: 30, x: 10 })] }),
      wall({ id: 'J', x1: 100, y1: 0, x2: 100, y2: 16, thickness: 4.5, connections: { start: to('A', 'end'), end: to('B', 'start') } }),
      wall({ id: 'B', x1: 100, y1: 16, x2: 160, y2: 16, thickness: 4.5, connections: { start: to('J', 'end'), end: to('K', 'start') },
        runs: [run({ id: 'B1', cabinetTypeId: CABINET_TYPE_IDS.BASE, depth: 24, width: 30, x: 0 })] }),
      wall({ id: 'K', x1: 160, y1: 16, x2: 160, y2: 0, thickness: 4.5, connections: { start: to('B', 'end'), end: to('C', 'start') } }),
      wall({ id: 'C', x1: 160, y1: 0, x2: 240, y2: 0, thickness: 4.5, connections: { start: to('K', 'end'), end: null },
        runs: [run({ id: 'C1', cabinetTypeId: CABINET_TYPE_IDS.BASE, depth: 24, width: 30, x: 0 })] }),
    ] });
    const alone = elevationMarkers(testRoom, DEFAULT_SETTINGS, 2);
    testRoom.combinedElevations = [{ id: 'g', on: true, faces: ['A', 'B', 'C'] }];
    const markers = elevationMarkers(testRoom, DEFAULT_SETTINGS, 2);
    expect(markers).toHaveLength(1);
    const [marker] = markers;
    const along = (m) => m.point.x * Math.abs(m.direction.y) + m.point.y * Math.abs(m.direction.x);
    const across = (m) => m.point.x * m.direction.x + m.point.y * m.direction.y;
    const walls = testRoom.walls.filter(({ id }) => ['A', 'B', 'C'].includes(id));
    const ends = walls.flatMap((wall) => [wall.x1, wall.x2]);
    expect(along(marker)).toBeCloseTo((Math.min(...ends) + Math.max(...ends)) / 2, 6);
    for (const single of alone) expect(across(marker)).toBeGreaterThanOrEqual(across(single) - 1e-6);
  });
});
