import { layoutDimensionRow } from '../canvas/dimensionLayout.js';
import { planSideReach } from '../model/planDimensions.js';
import { openingPlanDepths, recessGeometry, recessesOn } from '../model/recesses.js';
import { openingGeometry } from '../model/openings.js';
import { wallSideFrame } from '../model/wallSides.js';
import { wallFaceSegments } from '../model/wallFaceRow.js';
import { wallOutline } from '../model/wallOutline.js';
import { elevationToPlan, wallFrame } from '../model/geometry.js';
import { endViewLetters, endViews } from '../model/endViews.js';
import { endViewMarkerPlacement, planMarkerPlacement, sectionMarkerPlacement } from '../model/planMarkerPlacement.js';
import { sectionNumbers } from '../model/sections.js';
import { placePlanMarks } from '../model/planMarkPlacement.js';
import { planSolidParts } from '../model/planParts.js';
import { elevationKey, elevationLetters } from '../model/topology.js';
import { PLAN_DIM_FONT_SIZE } from './constants.js';

export const MARKER_RADIUS = 14;
export const MARKER_FLAG_LENGTH = 11;
const MARKER_CLEARANCE = 6;
const MARKER_SHIFT = 24;

/** Shared canvas row positions keep the marker flag beyond the last row and its moved text. */
export function canvasDimensionRows(room, wall, settings, scale, factor = 1) {
  // SPEC-36.3.1: wing walls and, on the front, doors and windows share one row inside the wall's length.
  const faceRows = {
    front: wallFaceSegments(room, wall, 'front', settings),
    back: wallFaceSegments(room, wall, 'back', settings),
  };
  const hasFrontLandings = faceRows.front.length > 0;
  // SPEC-38.1: a recess at least as deep as the wall bumps the wall out on the other face, where that face's
  // row (and on the front, the overall length) is drawn, so those move out past the deepest one.
  const bumpOut = (side) => Math.max(0, ...recessesOn(wall, side)
    .filter((recess) => recess.kind !== 'projection' && recess.depth >= wall.thickness - 1e-6)
    .map((recess) => recess.depth));
  const outside = wall.thickness
    + Math.max(bumpOut('front'), planSideReach(room, wall, 'back', settings));
  const innerRowOffset = outside + 22 * factor / scale;
  const layouts = Object.fromEntries(Object.entries(faceRows).map(([side, segments]) => [
    side, layoutDimensionRow(segments, { scale, fontSize: PLAN_DIM_FONT_SIZE * factor, padding: 4 * factor }),
  ]));
  const endpoints = wallOutline(room, wall).slice(0, 2);
  const length = Math.hypot(endpoints[1].x - endpoints[0].x, endpoints[1].y - endpoints[0].y);
  layouts.wall = layoutDimensionRow([{ start: 0, end: length }], { scale, fontSize: PLAN_DIM_FONT_SIZE * factor, padding: 4 * factor });
  const dimensionOffset = innerRowOffset + (hasFrontLandings ? (20 + layouts.front.levels * 14) * factor / scale : 0);
  const backRowOffset = wall.thickness
    + Math.max(bumpOut('back'), planSideReach(room, wall, 'front', settings)) + 42 * factor / scale;
  return {
    segments: faceRows, layouts, outside, innerRowOffset, dimensionOffset, backRowOffset,
    nextAt: {
      back: dimensionOffset - wall.thickness + (layouts.wall.levels * 14 + 24) * factor / scale,
      front: faceRows.back.length > 0
        ? backRowOffset - wall.thickness + (layouts.back.levels * 14 + 24) * factor / scale : null,
    },
  };
}

export function elevationMarkers(room, settings, scale, factor = 1) {
  const letters = elevationLetters(room);
  const markers = [];
  const endPlacements = new Map();

  for (const wall of room?.walls ?? []) {
    for (const side of ['front', 'back']) {
      const key = elevationKey(wall.id, side);
      const letter = letters.get(key);
      if (!letter) continue;

      const { frame, center, offset: reach, hasRuns } = planMarkerPlacement(room, key, settings, {
        clearance: MARKER_CLEARANCE,
        rowsAt: (faceWall, faceSide) => canvasDimensionRows(room, faceWall, settings, scale, factor).nextAt[faceSide],
      });
      const shift = hasRuns ? 0 : (side === 'front' ? 1 : -1) * MARKER_SHIFT / scale;
      const anchor = elevationToPlan(frame, center, 0);
      const offset = reach + (MARKER_RADIUS + MARKER_FLAG_LENGTH) / scale;
      const direction = frame.n;
      const d = wallFrame(room, wall).d;
      const point = {
        x: anchor.x + direction.x * offset + d.x * shift,
        y: anchor.y + direction.y * offset + d.y * shift,
      };

      markers.push({ key, wallId: wall.id, side, letter, point, direction });
    }
  }

  const endLetters = room ? endViewLetters(room, settings) : new Map();
  for (const view of room ? endViews(room, settings) : []) {
    const letter = endLetters.get(view.key);
    if (!letter) continue;
    const placement = endViewMarkerPlacement(room, view, settings, {
      clearance: MARKER_CLEARANCE + (MARKER_RADIUS + MARKER_FLAG_LENGTH) / scale,
    });
    if (!placement) continue;
    endPlacements.set(view.key, placement);
    const { point, direction } = placement;
    markers.push({ key: view.key, wallId: view.end.wallId, letter, point, direction });
  }

  const candidates = Array.from({ length: 4 }, (_, a) => Array.from(
    { length: 5 }, (_, i) => ({ a, b: i - 2 }),
  )).flat().sort((one, two) => one.a + Math.abs(one.b) - two.a - Math.abs(two.b)
    || one.a - two.a || two.b - one.b);
  const radius = MARKER_RADIUS / scale;
  const out = (2.8 * MARKER_RADIUS + 3) / scale;
  const side = (3 * MARKER_RADIUS + 3) / scale;
  const items = [...markers].sort((one, two) => one.letter.length - two.letter.length
    || one.letter.localeCompare(two.letter)).map(({ key, point, direction }) => {
    // Canvas directions point away from the wall; the footprint's u points toward it.
    const u = [-direction.x, -direction.y];
    const v = [-u[1], u[0]];
    const placement = endPlacements.get(key);
    return {
      key,
      at: [point.x, point.y],
      axes: [u, v],
      half: [1.4 * radius, 1.5 * radius],
      shift: u.map((value) => value * 0.4 * radius),
      steps: placement ? placement.positions({ outStep: out, sideStep: side, tip: 1.8 * radius, sideOrder: -1 })
        .map((candidate) => [candidate.x - point.x, candidate.y - point.y])
        : candidates.map(({ a, b }) => u.map((value, i) => -value * a * out + v[i] * b * side)),
    };
  });
  // These use the canvas's planRunPieces / wallOutline geometry; undo the DXF y flip.
  const polygons = (room ? planSolidParts(room, settings) : [])
    .filter(({ kind }) => kind === 'cabinet' || kind === 'wall')
    .map(({ points }) => points.map(([x, y]) => [x, -y]));
  const options = { gap: 3 / scale };
  const original = placePlanMarks(items, {}, options);
  // Reserve already-clear positions so an earlier moved marker cannot displace a later one.
  const checked = placePlanMarks(items.map((item, i) => ({
    ...item, at: original[i].at, steps: [[0, 0]],
  })), { polygons }, options);
  const clear = new Set(checked.filter(({ hits }) => hits === 0).map(({ key }) => key));
  const boxes = items.flatMap((item, i) => (clear.has(item.key) ? [{
    center: original[i].at.map((value, axis) => value + item.shift[axis]),
    axes: item.axes,
    half: item.half,
  }] : []));
  const moved = placePlanMarks(items.filter(({ key }) => !clear.has(key)), { polygons, boxes }, options);
  const points = new Map([...original, ...moved]
    .map(({ key, at }) => [key, { x: at[0], y: at[1] }]));
  const result = markers.map((marker) => ({ ...marker, point: points.get(marker.key) }));
  const occupied = items.map((item) => {
    const point = points.get(item.key);
    return { center: [point.x + item.shift[0], point.y + item.shift[1]], axes: item.axes, half: item.half };
  });
  // Opening and recess labels are fixed on screen. Reserve their existing text rectangles for sections only.
  if (room?.sections?.length) {
    const reserveLabel = (frame, x, depth) => {
      const point = elevationToPlan(frame, x, depth);
      occupied.push({ center: [point.x, point.y], axes: [[frame.r.x, frame.r.y], [frame.n.x, frame.n.y]],
        half: [60 * factor / scale, PLAN_DIM_FONT_SIZE * factor / 2 / scale] });
    };
    for (const wall of room.walls) {
      const frame = wallFrame(room, wall);
      for (const opening of wall.openings ?? []) {
        const { jamb } = openingGeometry(opening, frame.length, settings);
        reserveLabel(frame, jamb.x + jamb.width / 2, openingPlanDepths(wall, opening).back
          - planSideReach(room, wall, 'back', settings) - 10 * factor / scale);
      }
      for (const side of ['front', 'back']) {
        const frame = wallSideFrame(room, wall, side);
        for (const recess of recessesOn(wall, side)) {
          const geometry = recessGeometry(recess, frame.length, wall.height);
          const bump = recess.kind !== 'projection' && geometry.depth >= wall.thickness - 1e-6 ? geometry.depth : 0;
          reserveLabel(frame, geometry.x + geometry.width / 2, -wall.thickness - bump
            - planSideReach(room, wall, side === 'front' ? 'back' : 'front', settings) - 10 * factor / scale);
        }
      }
    }
  }
  const numbers = sectionNumbers(room);
  for (const section of room?.sections ?? []) {
    const placement = sectionMarkerPlacement(room, section, settings, {
      clearance: MARKER_CLEARANCE, radius,
      rowsAt: (wall, side) => canvasDimensionRows(room, wall, settings, scale, factor).nextAt[side],
    });
    if (!placement) continue;
    const u = [placement.direction.x, placement.direction.y];
    const at = [placement.point.x, placement.point.y];
    const item = { key: `section:${section.id}`, at, axes: [u, [-u[1], u[0]]],
      half: [1.4 * radius, 1.5 * radius], shift: u.map((value) => value * 0.4 * radius),
      steps: placement.positions({ outStep: out }).map((point) => [point.x - at[0], point.y - at[1]]),
    };
    const [placed] = placePlanMarks([item], { polygons, boxes: occupied }, options);
    occupied.push({ center: placed.at.map((value, i) => value + item.shift[i]), axes: item.axes, half: item.half });
    const point = { x: placed.at[0], y: placed.at[1] };
    result.push({ key: item.key, wallId: section.wallId, sectionId: section.id, point,
      letter: String(numbers.get(section.id)), line: placement.lineTo(point),
      // PlanElevationMarker's flag points against its direction.
      direction: { x: -u[0], y: -u[1] } });
  }
  return result;
}
