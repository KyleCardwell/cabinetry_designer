import { isAssembly } from './assemblies.js';
import { assemblyRegions } from './assemblyRegions.js';
import { blindEntries } from './blind.js';
import { blindCellWidths, cellDepth, cellPieces, panelOrientation } from './cells.js';
import { findLeaf } from './cellTree.js';
import { cornerPlanPieces } from './cornerPlan.js';
import {
  anchoredToCorner, cornerForRunSide, cornerReserveParts,
  faceFrontOffset, frontDepth, runBackOffset, runFaceThickness,
} from './corners.js';
import { runFaceStyles } from './doorStyleResolve.js';
import { teamDoorStyle } from './doorStyles.js';
import { frameRegions } from './frames.js';
import { dot, elevationToPlan, lineIntersection, planPointToWallX } from './geometry.js';
import { runItems } from './grid.js';
import { moldingProfiles } from './moldingProfiles.js';
import { nosingProjection } from './nosing.js';
import { resolveProfile } from './profile.js';
import { waterfallEnds } from './runBands.js';
import { teeFillers } from './tees.js';
import { topOverhangs } from './topOverhang.js';
import { runTop } from './tops.js';
import { miteredSpan, panelRunMiters } from './wallEndPanels.js';
import { wallSideFrame, wallSideOf, wallViewForRun } from './wallSides.js';

const WIDTH_EPSILON = 1e-6;

/** Keep only the topmost face of each vertical stack. */
export function topFaces(faces) {
  const kept = [];
  for (const face of [...faces].sort((a, b) => b.z - a.z || a.x - b.x)) {
    const overlaps = kept.some((other) => (
      Math.min(other.x + other.width, face.x + face.width)
      - Math.max(other.x, face.x) > WIDTH_EPSILON
    ));
    if (!overlaps) kept.push(face);
  }
  return kept.sort((a, b) => a.x - b.x);
}

function endSideOf(piece) {
  if (piece.role === 'end-left') return 'left';
  if (piece.role === 'end-right') return 'right';
  return null;
}

/** The ordered width of a filler piece, or null when it is what the layout says. */
function fillerOrderedWidth(run, piece, settings) {
  const side = endSideOf(piece);
  if (!side) return null;
  const stored = run.endFiller?.[side]?.width;
  if (stored > 0) return stored;
  return run.ends?.[side]?.type === 'blind' ? settings.blindFillerWidth : null;
}

/** How far a filler piece's return runs back behind its face. */
export function fillerReturnDepth(run, piece, settings) {
  const side = endSideOf(piece);
  const stored = side ? run.endFiller?.[side]?.returnDepth : null;
  if (stored !== undefined && stored !== null) return stored;
  if (side && run.ends?.[side]?.type === 'blind') return 0;
  return settings.fillerReturnDepth;
}

/** MDF-core runs use their thickest face; other fillers use the shop face thickness. */
export function runFillerThickness(room, wall, run, settings) {
  const faces = runFaceStyles(room, wall, run, settings);
  return faces.length && faces.every(({ design }) => design.slabCore === 'mdf')
    ? Math.max(...faces.map(({ style }) => style.thickness)) : settings.fillerThickness;
}

/** Assembled filler depth, with the return tongue seated into the face. */
export function fillerOrderedDepth(room, wall, run, piece, settings) {
  const thickness = runFillerThickness(room, wall, run, settings);
  const depth = fillerReturnDepth(run, piece, settings);
  return depth > 0 ? thickness + depth - settings.fillerReturnTongue : thickness;
}

/** Open cabinets touching either edge put the filler at the box fronts. */
export function fillerAtBoxFace(pieces, faceLayouts, filler) {
  const cabinets = pieces.filter((piece) => piece.kind === 'cabinet'
    && (Math.abs(piece.x + piece.width - filler.x) <= WIDTH_EPSILON
      || Math.abs(piece.x - filler.x - filler.width) <= WIDTH_EPSILON)
    && Math.min(piece.z + piece.height, filler.z + filler.height)
      - Math.max(piece.z, filler.z) > WIDTH_EPSILON);
  return cabinets.length > 0 && cabinets.every((piece) => (
    !(faceLayouts.get(piece.id)?.faces ?? []).some((face) => face.type !== 'open')
  ));
}

function fillerSpan(run, piece, settings) {
  const side = endSideOf(piece);
  const width = fillerOrderedWidth(run, piece, settings);
  if (!(width > 0)) return { start: piece.x, end: piece.x + piece.width };
  if (side === 'left') {
    const end = piece.x + piece.width;
    return { start: end - width, end };
  }
  return { start: piece.x, end: piece.x + width };
}

/** A cabinet's faces seen in plan: open sections have no face to draw, so the box front shows instead. */
function cabinetFaces(piece, faceLayouts) {
  const resolved = faceLayouts.get(piece.id)?.faces;
  const faces = resolved?.length > 0
    ? resolved
    : [{ path: 'r', x: piece.x, z: piece.z, width: piece.width, height: piece.height }];
  return faces
    .filter((face) => face.type !== 'open')
    .map((face) => ({ ...face, piece }));
}

function planFaces(run, settings, pieces, faceLayouts, panels, band, faceBack, faceFront, fillerBand) {
  const columns = new Map();
  for (const piece of pieces) {
    if (piece.kind !== 'cabinet') continue;
    const columnId = piece.columnId ?? piece.id;
    const faces = columns.get(columnId) ?? [];
    faces.push(...cabinetFaces(piece, faceLayouts));
    columns.set(columnId, faces);
  }
  const handled = new Set();

  return pieces.flatMap((piece) => {
    if (piece.kind === 'cabinet') {
      const columnId = piece.columnId ?? piece.id;
      if (handled.has(columnId)) return [];
      handled.add(columnId);
      return topFaces(columns.get(columnId) ?? []).map((face) => {
        const depth = band(face.piece);
        const thickness = face.thickness ?? teamDoorStyle(settings).thickness;
        // Non-T faces keep their own thickness past the bumper; T faces share the T front.
        const front = depth.front + faceFrontOffset({ ...run, _doorThickness: thickness }, settings);
        return {
          key: `${face.piece.id}:${face.path}${face.half ?? ''}`,
          kind: 'face',
          start: face.x,
          end: face.x + face.width,
          back: front - thickness,
          front,
        };
      });
    }
    if (piece.kind === 'filler') {
      const panel = panels.get(endSideOf(piece));
      if (panel) {
        return [{
          key: piece.id,
          kind: 'panel',
          start: panel.x,
          end: panel.x + panel.width,
          back: faceBack,
          front: faceFront,
        }];
      }
      const { start, end } = fillerSpan(run, piece, settings);
      return [{
        key: piece.id,
        kind: 'filler',
        start,
        end,
        ...fillerBand(piece),
      }];
    }
    if (piece.kind === 'end_panel') {
      return [{
        key: piece.id,
        kind: 'end_panel',
        start: piece.x,
        end: piece.x + piece.width,
        back: 0,
        front: faceFront,
      }];
    }
    if (piece.kind === 'panel' && ['side', 'back'].includes(panelOrientation(piece))) {
      return [{
        key: piece.id,
        kind: 'panel',
        start: piece.x,
        end: piece.x + piece.width,
        ...band(piece),
      }];
    }
    return [];
  });
}

/**
 * Replace only the corner-side edge of a flex filler face with the angled miter. In a face frame the
 * filler is part of its frame strip, so that strip's stile takes the miter instead.
 */
function miterFillerFaces(room, wall, run, settings, pieces, faces, frames) {
  const flexFiller = (candidate, side) => candidate.ends?.[side]?.type === 'filler'
    && candidate.ends[side].width == null;
  const cuts = new Map();
  for (const side of ['left', 'right']) {
    if (!flexFiller(run, side)) continue;
    const corner = cornerForRunSide(room, wall, run, side);
    if (corner.type !== 'inside' || Math.abs(corner.angle - 90) <= 0.5
      || !anchoredToCorner(run.anchors?.[side], corner)) continue;
    const reserve = cornerReserveParts(room, wall, side, run, settings, { laps: false });
    const neighborWall = room.walls.find(({ id }) => id === corner.neighborWallId);
    const neighbor = neighborWall?.runs.find(({ id }) => id === reserve.neighborRunId);
    const neighborSide = corner.neighborSide;
    if (!neighbor || !flexFiller(neighbor, neighborSide) || reserve.source !== 'auto') continue;
    const other = cornerReserveParts(room, wallViewForRun(neighborWall, neighbor),
      neighborSide, neighbor, settings, { laps: false });
    // Typed clearances and the deep/shallow case do not place both ends at the fronts' intersection.
    if (other.source !== 'auto' || other.neighborRunId !== run.id
      || reserve.total <= 0 || other.total <= 0) continue;
    const frame = wallSideFrame(room, wall, wallSideOf(run));
    const neighborFrame = wallSideFrame(room, neighborWall, wallSideOf(neighbor));
    const depth = frontDepth(run, settings);
    const meeting = lineIntersection(elevationToPlan(frame, 0, depth), frame.r,
      elevationToPlan(neighborFrame, 0, frontDepth(neighbor, settings)), neighborFrame.r);
    if (!meeting) continue;
    // The sum of the unit rays pointing away from the corner is its internal bisector.
    const ownSign = side === 'left' ? 1 : -1;
    const otherSign = neighborSide === 'left' ? 1 : -1;
    const bisector = {
      x: ownSign * frame.r.x + otherSign * neighborFrame.r.x,
      y: ownSign * frame.r.y + otherSign * neighborFrame.r.y,
    };
    const slope = dot(bisector, frame.r) / dot(bisector, frame.n);
    const u = planPointToWallX(frame, meeting);
    const v = depth - runBackOffset(run);
    const piece = pieces.find((piece) => endSideOf(piece) === side && piece.kind === 'filler');
    if (!piece) continue;
    const region = frames.regions.find(({ fillerIds }) => fillerIds.includes(piece.id));
    // One frame strip can hold the fillers at both ends, so a strip keeps a cut per side.
    const key = region?.id ?? piece.id;
    cuts.set(key, [...(cuts.get(key) ?? []), { side, uAt: (offset) => u + (offset - v) * slope }]);
  }
  return faces.map((face) => {
    if (!['filler', 'frame'].includes(face.kind) || !cuts.has(face.key)) return face;
    const polygon = cuts.get(face.key).reduce((outline, cut) => {
      // Let the back of the bevel reach the line too: a square end at P would leave a notch.
      const back = cut.uAt(face.back);
      const front = cut.uAt(face.front);
      const left = cut.side === 'left';
      const edge = left ? face.start : face.end;
      const reach = left ? Math.min(face.start, back, front) : Math.max(face.end, back, front);
      const rectangle = outline.map(([u, v]) => [Math.abs(u - edge) <= WIDTH_EPSILON ? reach : u, v]);
      const distance = ([u, v]) => (left ? 1 : -1) * (u - cut.uAt(v));
      return rectangle.flatMap((p, i) => {
        const q = rectangle[(i + 1) % rectangle.length];
        const sp = distance(p);
        const sq = distance(q);
        const kept = sp >= -WIDTH_EPSILON ? [p] : [];
        if ((sp > WIDTH_EPSILON && sq < -WIDTH_EPSILON)
          || (sp < -WIDTH_EPSILON && sq > WIDTH_EPSILON)) {
          const t = sp / (sp - sq);
          kept.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]);
        }
        return kept;
      });
    }, face.polygon
      ?? [[face.start, face.back], [face.end, face.back], [face.end, face.front], [face.start, face.front]]);
    return { ...face, polygon };
  });
}

function fillerReturns(run, settings, layout, panels, fillerBand, hidden = new Set()) {
  return layout.pieces.flatMap((piece, index) => {
    if (piece.kind !== 'filler' || hidden.has(piece.id)) return [];
    if (panels.has(endSideOf(piece))) return [];

    const span = fillerSpan(run, piece, settings);
    const trueWidth = span.end - span.start;
    const thickness = Math.min(settings.fillerReturnThickness, trueWidth);
    const returnDepth = fillerReturnDepth(run, piece, settings);
    if (!(returnDepth > 0)) return [];
    const front = fillerBand(piece).back + settings.fillerReturnTongue;

    return ['left', 'right'].flatMap((side) => {
      const neighborIndex = side === 'left' ? index - 1 : index + 1;
      if (layout.pieces[neighborIndex]?.kind !== 'cabinet') return [];
      return [{
        key: `${piece.id}:${side}`,
        start: side === 'left' ? span.start : span.end - thickness,
        end: side === 'left' ? span.start + thickness : span.end,
        back: front - returnDepth,
        front,
      }];
    });
  });
}

/**
 * A face frame region in plan (SPEC-36.1): one strip from the box fronts to the frame's front, mitered
 * into the end, side or wall end panel it covers at either end; those panels get the matching miter.
 */
function frameStrips(frames, pieces, faces, back, front) {
  const strips = [];
  const mitered = new Map();
  for (const region of frames.regions) {
    const end = region.x + region.width;
    const panels = [
      ...pieces.filter((piece) => region.panelIds.includes(piece.id)),
      ...(region.wallPanels ?? []),
    ];
    const leftPanels = panels.filter((panel) => Math.abs(panel.x - region.x) <= WIDTH_EPSILON);
    const rightPanels = panels.filter((panel) => Math.abs(panel.x + panel.width - end) <= WIDTH_EPSILON);
    const [left] = leftPanels;
    const [right] = rightPanels;
    const leftCut = (front - back) * Math.tan((region.cuts?.left ?? 0) * Math.PI / 180);
    const rightCut = (front - back) * Math.tan((region.cuts?.right ?? 0) * Math.PI / 180);
    strips.push({
      key: region.id,
      kind: 'frame',
      start: region.x,
      end,
      back,
      front,
      polygon: [
        [region.x + leftCut, front],
        [end - rightCut, front],
        [right ? right.x : end, back],
        [left ? left.x + left.width : region.x, back],
      ],
    });
    for (const panel of leftPanels) if (panel.id) mitered.set(panel.id, 'left');
    for (const panel of rightPanels) if (panel.id) mitered.set(panel.id, 'right');
  }
  const next = faces.map((range) => {
    const side = mitered.get(range.key);
    if (!side) return range;
    const polygon = side === 'left'
      ? [[range.start, range.back], [range.end, range.back], [range.end, back], [range.start, range.front]]
      : [[range.start, range.back], [range.end, range.back], [range.end, range.front], [range.start, back]];
    return { ...range, polygon };
  });
  return [...next, ...strips];
}

/**
 * A back panel mitered into a wall end panel (SPEC-43): it runs over the end panel to the outside
 * corner on its outer face and stops at the end panel on its inner face, the 45° cut between.
 */
function miterPanels(faces, run, miters) {
  return faces.map((range) => {
    const { x, width } = miteredSpan(
      { kind: range.kind, x: range.start, width: range.end - range.start }, run, miters,
    );
    if (Math.abs(x - range.start) <= WIDTH_EPSILON && Math.abs(x + width - range.end) <= WIDTH_EPSILON) return range;
    return {
      ...range,
      start: x,
      end: x + width,
      polygon: [[x, range.front], [x + width, range.front], [range.end, range.back], [range.start, range.back]],
    };
  });
}

/** Floor legs in wall coordinates, including the top's overhangs and front nosing. */
function planWaterfallLegs(room, wall, run, settings) {
  const ends = waterfallEnds(room, wall, run, settings);
  if (!ends.left && !ends.right) return [];
  const profile = resolveProfile(settings, room, wall);
  const top = runTop(wall, run, profile);
  const overhangs = topOverhangs(room, wall, run, settings);
  const projection = top.kind === 'wood'
    ? nosingProjection(moldingProfiles(profile, settings, run).nosing) : 0;
  return ['left', 'right'].filter((side) => ends[side]).map((side) => {
    const start = side === 'left'
      ? run.x - overhangs.left - top.height
      : run.x + run.width + overhangs.right;
    return {
      key: `${run.id}:waterfall:${side}`,
      kind: 'countertop',
      start,
      end: start + top.height,
      back: runBackOffset(run) - overhangs.back,
      front: frontDepth(run, settings) + overhangs.front + projection,
      top: run.z + run.height + top.height,
    };
  });
}

/** Return the boxes, faces, filler returns, waterfall legs, and overall plan span. */
export function planRunPieces(room, wall, run, settings, layout, faceLayouts) {
  const outset = runBackOffset(run);
  if (isAssembly(run)) {
    const cells = cellPieces(run, layout, { room, settings });
    const faces = assemblyRegions(room, wall, run, cells, settings).flatMap((region) => {
      const footprint = { key: region.id, kind: 'panel', start: region.x, end: region.x + region.width,
        back: region.back, front: region.front, top: region.z + region.height };
      if (region.topDepth >= region.bottomDepth) return [footprint];
      const slopeBack = region.back + region.topDepth;
      return [{ ...footprint, front: slopeBack }, { ...footprint, key: `${region.id}:slope`, back: slopeBack }];
    });
    return { span: { start: run.x, end: run.x + run.width }, boxes: [], faces, returns: [] };
  }
  const offset = faceFrontOffset(run, settings);
  const faceBack = run.depth + offset - runFaceThickness(run, settings);
  const faceFront = frontDepth(run, settings) - outset;
  const cells = cellPieces(run, layout, { room, settings });
  const fillerThickness = runFillerThickness(room, wall, run, settings);
  const fillerBand = (piece) => {
    const front = fillerAtBoxFace(cells.pieces, faceLayouts, piece) ? run.depth : faceFront;
    const side = endSideOf(piece);
    if (side && run.ends[side]?.type === 'blind' && !panels.has(side)) {
      // Open neighbors use the box-front baseline; a blind filler must sit wholly ahead of it.
      const back = Math.max(front - fillerThickness, run.depth);
      return { back, front: back + fillerThickness };
    }
    return { back: front - fillerThickness, front };
  };
  const frames = frameRegions(room, run, cells, settings);
  const framedIds = new Set(frames.regions.flatMap((region) => region.cabinetIds));
  const leafOf = (piece) => (piece.columnId
    ? findLeaf(run.grid, piece.id)
    : runItems(run).find((item) => item.id === piece.id));
  const band = (piece) => {
    const depth = cellDepth(piece, leafOf(piece), run.depth, settings, runFaceThickness(run, settings), offset);
    if (piece.align === 'back') return { back: 0, front: depth };
    const flushPanel = piece.kind === 'panel' && panelOrientation(piece) !== 'back'
      && piece.doors !== 'cover';
    const frontLine = flushPanel ? faceFront : run.depth;
    return { back: frontLine - depth, front: frontLine };
  };
  const blind = blindEntries(room, wall, run, settings, layout);
  const blindBoxes = new Map(blind.entries
    .filter((entry) => entry.extension > WIDTH_EPSILON)
    .map((entry) => [entry.pieceId, {
      start: entry.boxX,
      end: entry.boxX + entry.boxWidth,
    }]));
  const panels = new Map(blind.entries
    .filter((entry) => entry.panel)
    .map((entry) => [entry.side, entry.panel]));
  const leftBlindWidths = blindCellWidths(
    cells.pieces,
    layout.pieces,
    blind.entries.filter((entry) => entry.side === 'left'),
  );
  const rightBlindWidths = blindCellWidths(
    cells.pieces,
    layout.pieces,
    blind.entries.filter((entry) => entry.side === 'right'),
  );
  const boxes = cells.pieces.flatMap((piece) => {
    if (!['cabinet', 'shelves'].includes(piece.kind)) return [];
    const blindBox = blindBoxes.get(piece.id);
    const leftBlindWidth = leftBlindWidths.get(piece.id);
    const rightBlindWidth = rightBlindWidths.get(piece.id);
    const frameBox = framedIds.has(piece.id) ? faceLayouts.get(piece.id)?.box : null;
    return [{
      key: piece.id,
      start: blindBox?.start ?? (leftBlindWidth
        ? piece.x + piece.width - leftBlindWidth
        : frameBox?.x ?? piece.x),
      end: blindBox?.end ?? (rightBlindWidth
        ? piece.x + rightBlindWidth
        : frameBox ? frameBox.x + frameBox.width : piece.x + piece.width),
      ...band(piece),
      ...(piece.kind === 'shelves' ? { dashed: true } : {}),
    }];
  });
  const faces = miterPanels(frameStrips(frames, cells.pieces, planFaces(
    run,
    settings,
    cells.pieces.filter((piece) => !framedIds.has(piece.id) && !frames.fillerIds.has(piece.id)),
    faceLayouts,
    panels,
    band,
    faceBack,
    faceFront,
    fillerBand,
  ), run.depth, faceFront), run, panelRunMiters(room, wall, run, settings));
  const returns = fillerReturns(run, settings, layout, panels, fillerBand, frames.fillerIds);
  // T-fillers (SPEC-37): a hardwood flat `teeThickness` (13/16") thick from the box face, with the
  // filler's 3/4" return behind it into the box. An end T's flat reaches over its box on the
  // filler's own face; a T between boxes is a flat and a return centred on the seam. Horizontal Ts
  // don't show in plan.
  const { tees, ells } = teeFillers(room, run, cells, settings);
  const teeBack = run.depth;
  const teeFront = run.depth + settings.teeThickness;
  const teeReturnFront = teeBack + settings.fillerReturnTongue;
  const endTees = new Map(tees.filter((tee) => tee.end).map((tee) => [tee.id, tee]));
  const endElls = new Map(ells.map((ell) => [ell.pieceId, ell]));
  const seamTees = tees.filter((tee) => tee.orientation === 'vertical' && !tee.end);
  const teeFaces = [
    ...faces.map((face) => {
      const ell = endElls.get(face.key);
      if (ell) {
        // An L-shaped end panel (SPEC-37.2): the panel runs to the T-fillers' front and miters into its lip.
        const polygon = ell.side === 'left'
          ? [[face.start, face.back], [face.end, face.back], [face.end, teeBack], [face.start, teeFront]]
          : [[face.start, face.back], [face.end, face.back], [face.end, teeFront], [face.start, teeBack]];
        return { ...face, front: teeFront, polygon };
      }
      const tee = endTees.get(face.key);
      if (!tee) return face;
      const flat = { ...face, back: teeBack, front: teeFront };
      return tee.end === 'left'
        ? { ...flat, end: Math.max(face.end, tee.x + tee.width) }
        : { ...flat, start: Math.min(face.start, tee.x) };
    }),
    ...seamTees.map((tee) => ({
      key: tee.id, kind: 'filler', start: tee.x, end: tee.x + tee.width, back: teeBack, front: teeFront,
    })),
    // An L-shaped end panel's lip (SPEC-37.2): across the panel and the box edge it covers, a T's
    // thickness from the box face, mitered into the panel.
    ...ells.map((ell) => {
      const start = ell.x;
      const end = ell.x + ell.width;
      const polygon = ell.side === 'left'
        ? [[start, teeFront], [end, teeFront], [end, teeBack], [ell.lip.start, teeBack]]
        : [[start, teeFront], [end, teeFront], [ell.lip.end, teeBack], [start, teeBack]];
      return { key: `${ell.id}:lip`, kind: 'end_panel', start, end, back: teeBack, front: teeFront, polygon };
    }),
  ];
  const teeReturns = settings.fillerReturnDepth > 0
    ? seamTees.map((tee) => ({
      key: `${tee.id}:return`,
      start: tee.ret.start,
      end: tee.ret.end,
      back: teeReturnFront - settings.fillerReturnDepth,
      front: teeReturnFront,
    }))
    : [];
  const endReturns = returns.map((piece) => {
    const tee = [...endTees.keys()].find((id) => piece.key.startsWith(`${id}:`));
    return tee
      ? { ...piece, back: teeReturnFront - (piece.front - piece.back), front: teeReturnFront }
      : piece;
  });
  const waterfallLegs = planWaterfallLegs(room, wall, run, settings);
  const corner = cornerPlanPieces(room, wall, run, settings, layout, faceLayouts, teeFaces);
  const cornerBoxes = boxes.map((box) => ({ ...box, ...corner.boxes.get(box.key) }));
  const cornerFaces = miterFillerFaces(room, wall, run, settings, cells.pieces,
    [...teeFaces.filter(({ key }) => !corner.dropFaceKeys.has(key)), ...corner.faces], frames);
  const pieces = [...cornerBoxes, ...cornerFaces, ...endReturns, ...teeReturns, ...waterfallLegs];
  const shift = (piece) => (outset
    ? {
      ...piece,
      back: piece.back + outset,
      front: piece.front + outset,
      ...(piece.polygon ? { polygon: piece.polygon.map(([u, v]) => [u, v + outset]) } : {}),
    }
    : piece);

  return {
    span: {
      start: Math.min(...pieces.map((piece) => piece.start)),
      end: Math.max(...pieces.map((piece) => piece.end)),
    },
    boxes: cornerBoxes.map(shift),
    faces: cornerFaces.map(shift),
    returns: [...endReturns, ...teeReturns].map(shift),
    ...(waterfallLegs.length ? { waterfallLegs } : {}),
  };
}
