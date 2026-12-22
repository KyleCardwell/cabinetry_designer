import { isAssembly } from './assemblies.js';
import { bandParts } from './bandParts.js';
import { BOTTOM_PART_KINDS } from './bottoms.js';
import { endPiecePart } from './endPieceParts.js';
import { faceFeatures, joinIslandBands } from './endViewExtras.js';
import { END_VIEW_PAD, endViewPayloadPartNumbers } from './endViews.js';
import { hoodBackPieces, seenRun, seenRunParts, takeDoorDetails } from './endViewParts.js';
import { placeEndShape, recessJoinedBases } from './endViewShapes.js';
import { openingGeometry } from './openings.js';
import { partNumbers } from './partNumbers.js';
import { recessGeometry, recessesOn } from './recesses.js';
import { columnSection } from './returnColumn.js';
import { resolveWall } from './room.js';
import { runScene } from './runScene.js';
import { runSide } from './runSide.js';
import { cutCabinetPieces } from './sectionCut.js';
import { flattenOutline, outlineBounds } from './sectionProfileOutline.js';
import { sectionHost, sectionX } from './sections.js';
import { sectionChains } from './sectionDimensions.js';
import { chainDimensions } from './endViewDimensions.js';
import { wallLabel } from './topology.js';
import { wallSideOf } from './wallSides.js';
import { wallEndPanels } from './wallEndPanels.js';

const EPSILON = 1e-6;
const BODY = new Set(['box', 'faces']);

/** A numbered cut as a payload elevation, kept separate from report elevations (EV6). */
export function sectionPayload(room, section, number, settings, byKey = partNumbers(room, settings).byKey) {
  const drawing = sectionDrawing(room, section, settings);
  if (!drawing) return null;
  const wall = room.walls.find(({ id }) => id === section.wallId);
  const host = sectionHost(room, section);
  return {
    key: drawing.key, letter: String(number), wallId: wall.id, side: wallSideOf(section),
    title: `Section ${number}`, wallLabel: wallLabel(room, wall),
    length: drawing.length, height: drawing.height,
    parts: drawing.parts.map(({ panelOf, numberKey, beyond, ...part }) => ({ // eslint-disable-line no-unused-vars
      ...part, ...(beyond ? { beyond: true } : {}),
    })),
    dimensions: chainDimensions(sectionChains(room, section, drawing, settings), drawing, settings),
    marks: [], doorDetails: drawing.doorDetails,
    partNumbers: endViewPayloadPartNumbers(drawing, byKey, settings),
    ...(drawing.shapes.length ? { shapes: drawing.shapes } : {}),
    endView: { ...drawing.sides, section: true, ...(host ? { of: host } : {}) },
  };
}

// A seam belongs to the material in the direction the section looks.
const cuts = (s, x, width, right) => right
  ? s >= x - EPSILON && s < x + width - EPSILON
  : s > x + EPSILON && s <= x + width + EPSILON;

function cutColumn(scene, run, s, right) {
  if (!cuts(s, run.x, run.width, right)) return null;
  if (isAssembly(run)) {
    const regions = scene.regions.filter((region) => cuts(s, region.x, region.width, right));
    return regions.length ? columnSection(scene, run, regions) : null;
  }
  const at = scene.cells.pieces.filter((piece) => cuts(s, piece.x, piece.width, right));
  let cabinets = at.filter(({ kind }) => kind === 'cabinet');
  if (!cabinets.length) {
    if (at.some(({ kind }) => kind === 'void')) return null;
    // Fillers, panels and the small gaps beside them use the nearest cabinet column.
    const all = scene.cells.pieces.filter(({ kind }) => kind === 'cabinet');
    const distance = (piece) => Math.max(piece.x - s, s - piece.x - piece.width, 0);
    const nearest = Math.min(...all.map(distance));
    const tied = all.filter((piece) => Math.abs(distance(piece) - nearest) <= EPSILON);
    const toward = tied.filter((piece) => right ? piece.x >= s : piece.x + piece.width <= s);
    cabinets = toward.length ? toward : tied;
  }
  return cabinets.length ? { ...columnSection(scene, run, cabinets), cabinetIds: cabinets.map(({ id }) => id) } : null;
}

/** Replace a whole column only when every cabinet supports a real cut. */
function cabinetCut(room, wall, face, run, column, s, right, settings) {
  if (!column || column.regions) return null;
  const result = [];
  const frames = new Set();
  for (const cabinetId of column.cabinetIds) {
    const pieces = cutCabinetPieces(room, wall, face, run, [cabinetId], s, right, settings);
    if (pieces === null) return null;
    const counts = new Map();
    for (const piece of pieces) {
      // Stacked cabinets can share a frame region; draw each of its members once.
      if (piece.kind === 'frame') {
        const key = [piece.piece, piece.z, piece.height, piece.back, piece.front].join(':');
        if (frames.has(key)) continue;
        frames.add(key);
      }
      const count = (counts.get(piece.piece) ?? 0) + 1;
      counts.set(piece.piece, count);
      result.push({ ...piece, cabinetId, idSuffix: count > 1 ? `:${count}` : '' });
    }
  }
  return result;
}

/** Vertical spans of an elevation band at the cut, including cutouts in its outline. */
function bandSpans(band, s, right) {
  if (!cuts(s, band.x, band.width, right)) return [];
  if (!band.outline) return [[band.z, band.z + band.height]];
  const loop = flattenOutline(band.outline);
  // Read just inside the chosen side when a cut lands on an outline's vertical edge.
  const x = s + (right ? EPSILON : -EPSILON);
  const zs = loop.flatMap(([a, z], i) => {
    const [b, top] = loop[(i + 1) % loop.length];
    return (a <= x && b > x || b <= x && a > x) ? [z + (x - a) * (top - z) / (b - a)] : [];
  }).sort((a, b) => a - b);
  return zs.filter((_, i) => i % 2 === 0).map((z, i) => [z, zs[i * 2 + 1]]);
}

function clipPiece(piece, bottom, top) {
  const z = Math.max(piece.z, bottom);
  const end = Math.min(piece.z + piece.height, top);
  if (end - z <= EPSILON) return [];
  if (z === piece.z && end === piece.z + piece.height) return [piece];
  let outline = piece.outline && flattenOutline(piece.outline);
  for (const [cut, direction] of [[z, 1], [end, -1]]) {
    if (!outline) break;
    outline = outline.flatMap((point, i, loop) => {
      const next = loop[(i + 1) % loop.length];
      const inside = direction * (point[1] - cut) >= 0;
      const nextInside = direction * (next[1] - cut) >= 0;
      const crossing = inside !== nextInside
        ? [[point[0] + (cut - point[1]) * (next[0] - point[0]) / (next[1] - point[1]), cut]] : [];
      return [...(inside ? [point] : []), ...crossing];
    });
  }
  if (outline) {
    if (outline.length < 3) return [];
    const { minX, maxX, minY, maxY } = outlineBounds(outline);
    return [{ ...piece, z: minY, height: maxY - minY, back: minX, front: maxX,
      outline: outline.map(([x, z]) => [x, z, 0]) }];
  }
  return [{ ...piece, z, height: end - z }];
}

/** Wall slices in own-face depth coordinates, split at openings and changes in recess depth. */
function cutWall(views, position, right, own, thickness, settings) {
  if (!(thickness > 0)) return [];
  const view = views.get(own);
  const holes = (view.openings ?? []).map((opening) => openingGeometry(opening, view.length, settings).jamb)
    .filter(({ x, width }) => cuts(position(own), x, width, right(own)));
  const recesses = [...views].flatMap(([face, wall]) => recessesOn(wall)
    .map((recess) => recessGeometry(recess, wall.length, wall.height))
    .filter(({ x, width, plane }) => plane < 0 && cuts(position(face), x, width, right(face)))
    .map((rect) => ({ ...rect, own: face === own, deep: rect.depth >= thickness - EPSILON })));
  const levels = [...new Set([0, view.height,
    ...holes.flatMap(({ z, height }) => [z, z + height]),
    ...recesses.flatMap(({ bottom, top, deep }) => [bottom, top,
      ...(deep ? [bottom - thickness, top + thickness] : [])]),
  ].map((z) => Math.max(0, Math.min(view.height, z))))].sort((a, b) => a - b);
  const groups = [];
  for (let i = 0; i < levels.length - 1; i += 1) {
    const [z, top] = [levels[i], levels[i + 1]];
    const mid = (z + top) / 2;
    if (holes.some((hole) => mid > hole.z && mid < hole.z + hole.height)) continue;
    let low = -thickness;
    let high = 0;
    for (const recess of recesses) {
      // A deep recess keeps wall thickness around its head and sill, as in plan.
      if (recess.deep && mid > recess.bottom - thickness && mid < recess.top + thickness) {
        if (recess.own) low = Math.min(low, -thickness - recess.depth);
        else high = Math.max(high, recess.depth);
      }
    }
    for (const recess of recesses.filter(({ bottom, top }) => mid > bottom && mid < top)) {
      if (recess.own) high = Math.min(high, -recess.depth);
      else low = Math.max(low, -thickness + recess.depth);
    }
    if (high - low <= EPSILON) continue;
    const last = groups.at(-1)?.at(-1);
    if (!last || Math.abs(last.top - z) > EPSILON
      || Math.min(last.high, high) - Math.max(last.low, low) <= EPSILON) groups.push([]);
    groups.at(-1).push({ z, top, low, high });
  }
  return groups.map((slices) => {
    const edge = (field) => slices.flatMap((slice) => [[slice[field], slice.z], [slice[field], slice.top]]);
    const points = [...edge('low'), ...edge('high').reverse()];
    const unique = points.filter((point, i) => point[0] !== points[(i + 1) % points.length][0]
      || point[1] !== points[(i + 1) % points.length][1]);
    return unique.filter(([x, z], i) => {
      const prev = unique[(i + unique.length - 1) % unique.length];
      const next = unique[(i + 1) % unique.length];
      return (x - prev[0]) * (next[1] - z) !== (z - prev[1]) * (next[0] - x);
    });
  });
}

/** The existing cut through one run, also used to see the next cabinet across an opening. */
function cutRunPieces(room, view, run, settings, bands, s, right,
  column = cutColumn(runScene(room, view, run, settings), run, s, right)) {
  const backPieces = hoodBackPieces(room, view, run, settings);
  const backBands = backPieces.length ? bandParts(room, view.sideSource ?? view,
    view.side === 'back' ? 'front' : 'back', settings) : [];
  return [...runSide(room, view, run, settings, { column }), ...backPieces].flatMap((piece) => {
    if (BODY.has(piece.piece)) return column ? [piece] : [];
    if (!column && BOTTOM_PART_KINDS.includes(piece.piece)) return [];
    const ownSpan = piece.x != null && piece.width != null;
    if (ownSpan && !cuts(s, piece.x, piece.width, right)) return [];
    const spans = (piece.hoodBack ? backBands : bands)
      .filter((band) => band.runId === run.id && band.kind === piece.piece)
      .filter((band) => !ownSpan || band.id === (piece.hoodBack
        ? `${run.id}${piece.idSuffix}:${piece.piece}` : `${run.id}:${piece.piece}${piece.idSuffix ?? ''}`))
      .flatMap((band) => bandSpans(band, piece.hoodBack ? view.length - s : s, piece.hoodBack ? !right : right))
      .sort((a, b) => a[0] - b[0]);
    const merged = [];
    for (const [bottom, top] of spans) {
      const last = merged.at(-1);
      if (last && bottom <= last[1] + EPSILON) last[1] = Math.max(last[1], top);
      else merged.push([bottom, top]);
    }
    return merged.flatMap(([bottom, top]) => clipPiece(piece, bottom, top))
      .map((cut, i) => ({ ...cut,
        ...(i ? { idSuffix: `${piece.idSuffix ?? ''}:cut${i + 1}` } : {}) }));
  });
}

/** Columns, the far panel and placed items wholly past a cut in this run. */
function cutRunRest(room, entry, settings, s, right, ahead) {
  const { face, view, run, bands } = entry;
  const farSide = right ? 'right' : 'left';
  const end = seenRun(room, view, run, farSide, settings);
  const splitBands = end.pieces.some(({ piece, x }) => x != null && (piece === 'crown' || piece === 'top_mold'));
  const scene = runScene(room, view, run, settings);
  const candidates = isAssembly(run) ? scene.regions : scene.cells.pieces.filter(({ kind }) => kind === 'cabinet');
  const columns = candidates.filter(({ x, width }) => ahead(right ? x : x + width)
    && !cuts(s, x, width, right)).map((cabinet) => {
    const edge = right ? cabinet.x : cabinet.x + cabinet.width;
    const pieces = cutRunPieces(room, view, run, settings, bands, cabinet.x + cabinet.width / 2, right,
      columnSection(scene, run, [cabinet]))
      .filter((piece) => !splitBands || piece.piece !== 'crown' && piece.piece !== 'top_mold')
      .map((piece) => ({ ...piece, behind: false }));
    return { cabinetId: cabinet.id, pieces, run: { ...run,
      x: right ? edge : run.x, width: right ? run.x + run.width - edge : edge - run.x } };
  });
  if (splitBands) {
    const near = seenRun(room, view, run, right ? 'left' : 'right', settings);
    const pieces = near.pieces.filter(({ piece, x, width }) => x != null
      && (piece === 'crown' || piece === 'top_mold')
      && ahead(right ? x : x + width) && !cuts(s, x, width, right));
    if (pieces.length) columns.push({ run, pieces });
  }
  const endPieces = end.pieces.filter(({ piece }) => piece === 'end_panel');
  const whollyAhead = ({ bounds }) => ahead(right ? bounds.x : bounds.x + bounds.width);
  const legs = end.legs.filter(whollyAhead);
  return { ...end, face, side: right ? 'left' : 'right', how: 'rest', farSide, columns, endPieces,
    pieces: [...columns.flatMap(({ pieces }) => pieces), ...endPieces],
    legs, fills: end.fills.filter(whollyAhead), fixtures: end.fixtures.filter(whollyAhead),
    atEnd: end.atEnd.filter((leg) => legs.includes(leg)),
    floorLegs: end.floorLegs.filter((leg) => legs.includes(leg)) };
}

/** Use the usual end projection at each column's near edge and at the far panel's own edges. */
function cutRunRestParts(room, wall, entry, settings, options) {
  const added = seenRunParts(room, wall, { ...entry, pieces: [] }, settings, options);
  const groups = [
    { run: entry.run, side: entry.farSide, pieces: entry.endPieces },
    ...entry.columns.map((column) => ({ ...column, side: entry.side })),
  ];
  for (const group of groups) {
    const projected = seenRunParts(room, wall, { ...entry, ...group,
      legs: [], fills: [], fixtures: [], atEnd: [], floorLegs: [] }, settings, options);
    const prefix = `${options.key}:${entry.run.id}:`;
    for (const part of projected.parts) {
      part.id = `${prefix}beyond:${group.cabinetId ? `${group.cabinetId}:` : ''}${part.id.slice(prefix.length)}`;
    }
    added.parts.push(...projected.parts);
  }
  // Seen from inside the cut cabinet: a panel's stiles and rails are on its far face (EV8.1).
  for (const part of added.parts) delete part.doorDetail;
  return added;
}

/** One section through its wall, with looked-at run ends beyond anything cut (EV8). */
export function sectionDrawing(room, section, settings) {
  const wall = room.walls.find(({ id }) => id === section.wallId);
  if (!wall) return null;
  const key = `section:${section.id}`;
  const source = wall.sideSource ?? wall;
  const own = wallSideOf(section);
  const views = new Map(['front', 'back'].map((face) => [face, resolveWall(room, wall, face)]));
  const view = views.get(own);
  const thickness = Math.max(0, source.thickness ?? 0);
  const s = sectionX(section, view.length);
  const position = (face) => face === own ? s : view.length - s;
  const right = (face) => (section.look === 'right') === (face === own);
  const depthOf = (face, d) => face === own ? d : -(thickness + d);
  const runs = [...views].flatMap(([face, view]) => {
    const bands = bandParts(room, wall, face, settings);
    return view.runs.filter(({ height }) => height > 0).map((run) => {
      const column = cutColumn(runScene(room, view, run, settings), run, position(face), right(face));
      const pieces = cutRunPieces(room, view, run, settings, bands, position(face), right(face), column);
      return { face, view, run, column, pieces, bands };
    });
  });
  const sides = { left: false, right: false,
    top: thickness > 0 && source.height >= Math.max(...room.walls.map(({ height }) => height)) };
  const open = (face) => !runs.some((entry) => entry.face === face && entry.pieces.length
    && cuts(position(face), entry.run.x, entry.run.width, right(face)));
  const drawn = (face) => open(face) && (face === own || open(own) && !sides.top);
  const anyCut = !open('front') || !open('back');
  const showBeyond = section.beyond !== false;
  const lookedAt = (face) => anyCut && showBeyond ? face === own || !sides.top : drawn(face);
  const ahead = (face, edge) => right(face)
    ? edge >= position(face) - EPSILON : edge <= position(face) + EPSILON;
  const looked = runs.filter(({ face, pieces }) => lookedAt(face)
    && !(anyCut && !open(face) && pieces.length)).flatMap(({ face, view, run, bands }) => {
    const side = right(face) ? 'left' : 'right';
    const near = right(face) ? run.x : run.x + run.width;
    if (ahead(face, near)) return [{ ...seenRun(room, view, run, side, settings), how: 'end' }];
    if (!cuts(position(face), run.x, run.width, right(face))) return [];
    // Inside an empty assembly column, see each region ahead at its own near edge.
    if (isAssembly(run)) {
      const rest = cutRunRest(room, { face, view, run, bands }, settings, position(face), right(face),
        (edge) => ahead(face, edge));
      return rest.columns.length ? [rest] : [];
    }
    // Inside an empty opening, see the nearest cabinet's section rather than the run's outer end.
    const scene = runScene(room, view, run, settings);
    const next = scene.cells.pieces.filter(({ kind, x, width }) => kind === 'cabinet'
      && ahead(face, right(face) ? x : x + width))
      .sort((a, b) => right(face) ? a.x - b.x : b.x + b.width - a.x - a.width)[0];
    if (!next) return [];
    const edge = right(face) ? next.x : next.x + next.width;
    const pieces = cutRunPieces(room, view, run, settings, bands, next.x + next.width / 2, right(face))
      .map((piece) => ({ ...piece, behind: false }));
    return [{ face, view, side, how: 'opening', run: { ...run,
      x: right(face) ? edge : run.x, width: right(face) ? run.x + run.width - edge : edge - run.x },
      pieces, legs: [], fills: [], fixtures: [], atEnd: [], floorLegs: [] }];
  });
  const seen = looked.filter(({ face }) => drawn(face));
  const beyond = looked.filter(({ face }) => !drawn(face));
  const lookedRuns = new Set(looked.map(({ run }) => run.id));
  const cutRuns = runs.filter(({ run }) => !lookedRuns.has(run.id));
  if (showBeyond) {
    const rest = cutRuns.filter(({ face, run, pieces }) => lookedAt(face) && pieces.length
      && cuts(position(face), run.x, run.width, right(face)))
      .map((entry) => cutRunRest(room, entry, settings, position(entry.face), right(entry.face),
        (edge) => ahead(entry.face, edge)))
      .filter(({ pieces, legs, fills, fixtures }) => pieces.length || legs.length || fills.length || fixtures.length);
    looked.push(...rest);
    beyond.push(...rest);
  }
  const features = [...views].flatMap(([face, view]) => faceFeatures(view).flatMap((feature) => {
    const cut = cuts(position(face), feature.s0, feature.s1 - feature.s0, right(face));
    return cut || lookedAt(face) && ahead(face, right(face) ? feature.s0 : feature.s1)
      ? [{ ...feature, face, cut }] : [];
  }));
  const walls = cutWall(views, position, right, own, thickness, settings);
  const depths = [0, -thickness, ...walls.flatMap((loop) => loop.map(([d]) => d)),
    ...[...cutRuns, ...looked].flatMap(({ face, pieces }) => pieces.flatMap(({ back, front }) => [back, front]
      .map((d) => depthOf(face, d)))),
    ...looked.flatMap(({ face, legs, fills, fixtures }) => [...legs, ...fills, ...fixtures]
      .flatMap(({ back, front }) => [back, front].map((d) => depthOf(face, d)))),
    ...features.flatMap(({ face, depth }) => [depthOf(face, 0), depthOf(face, depth)]),
  ];
  const otherDrawn = [...cutRuns, ...looked].some(({ face, pieces, legs = [], fills = [], fixtures = [] }) =>
    face !== own && (pieces.length || legs.length || fills.length || fixtures.length))
    || features.some(({ face }) => face !== own);
  const low = Math.min(...depths) - (otherDrawn ? END_VIEW_PAD : 0);
  const high = Math.max(...depths) + END_VIEW_PAD;
  const total = high - low;
  const toX = (d) => section.look === 'right' ? d - low : high - d;
  const shapes = [];
  const parts = cutRuns.flatMap(({ face, view, run, column, pieces }) => {
    const material = cabinetCut(room, wall, face, run, column, position(face), right(face), settings);
    const drawnPieces = material ? [...pieces.filter(({ piece }) => !BODY.has(piece)), ...material] : pieces;
    return drawnPieces.filter((piece) => showBeyond || !piece.beyond).map((piece) => {
      const xOf = (d) => toX(depthOf(face, d));
      const xs = [piece.back, piece.front].map(xOf);
      const part = { ...endPiecePart({ room, settings, wallView: view, run, piece, xOf, min: 0, max: total,
        x: Math.min(...xs), width: Math.abs(xs[1] - xs[0]), asEnd: false,
        id: `${key}:${run.id}:${piece.cabinetId ? `${piece.cabinetId}:` : ''}${piece.piece}${piece.idSuffix ?? ''}`,
        kind: piece.kind ?? (BODY.has(piece.piece) ? 'profile' : piece.piece),
        back: 0, front: 0, translucent: piece.kind === 'accessory' || !piece.kind && !BODY.has(piece.piece),
      }), face, ...(piece.beyond ? { beyond: piece.beyond } : {}) };
      if (piece.accessory) {
        part.openEdges = ['left', 'right', 'top', 'bottom'];
        shapes.push({ partId: part.id, kind: 'accessory', depth: 0,
          loops: placeEndShape(piece.accessory.shape, { side: right(face) ? 'left' : 'right',
            mirror: piece.accessory.mirror, front: piece.front, z: piece.z }, xOf) });
      }
      return part;
    });
  });
  const fromLeft = section.look === 'right';
  const sOf = (face, value) => (face === own ? value : view.length - value) - s;
  const floorLegParts = [];
  const panels = wallEndPanels(room, wall, settings);
  for (const entry of looked) {
    const project = entry.how === 'rest' ? cutRunRestParts : seenRunParts;
    const added = project(room, wall, entry, settings,
      { key, xOf: (d) => toX(depthOf(entry.face, d)), sOf, fromLeft, total, panels });
    if (anyCut && showBeyond) for (const part of [...added.parts, ...added.floorLegParts]) {
      part.beyond = true;
      delete part.panelOf;
      delete part.numberKey;
    }
    parts.push(...added.parts);
    shapes.push(...added.shapes);
    floorLegParts.push(...added.floorLegParts);
  }
  for (const { id, kind, face, s0, s1, depth, z, height, cut } of features) {
    const xs = [0, depth].map((d) => toX(depthOf(face, d)));
    const edges = cut ? [0, 0] : [s0, s1].map((value) => (fromLeft ? -1 : 1) * sOf(face, value));
    parts.push({ id: `${key}:${face}:${id}`, kind, x: Math.min(...xs), z,
      width: Math.abs(xs[1] - xs[0]), height, back: Math.min(...edges), front: Math.max(...edges),
      coversBoxEdges: false, ...(anyCut && showBeyond && !cut ? { beyond: true } : {}) });
  }
  for (const [i, loop] of walls.entries()) {
    const outline = loop.map(([d, z]) => [toX(d), z, 0]);
    const xs = outline.map(([x]) => x);
    const zs = outline.map(([, z]) => z);
    parts.push({ id: `${key}:wall:wing_wall${i ? `:${i + 1}` : ''}`, kind: 'wing_wall',
      x: Math.min(...xs), z: Math.min(...zs), width: Math.max(...xs) - Math.min(...xs),
      height: Math.max(...zs) - Math.min(...zs), back: 0, front: 0, coversBoxEdges: false,
      ...(outline.length === 4 ? {} : { outline }) });
  }
  // Keep the face's source pieces and projected parts before island joining loses the back run's id.
  const depthParts = (face, pieces) => pieces.filter(({ piece }) => BODY.has(piece)).map(({ back, front }) => {
    const xs = [back, front].map((d) => toX(depthOf(face, d)));
    return { x: Math.min(...xs), width: Math.abs(xs[1] - xs[0]) };
  });
  const faces = Object.fromEntries([...views].map(([face, view]) => [face, {
    view,
    cut: cutRuns.filter((entry) => entry.face === face && entry.pieces.length)
      .map(({ run, pieces }) => ({ run, pieces, depthParts: depthParts(face, pieces),
        parts: parts.filter((part) => part.face === face && part.runId === run.id && !part.beyond) })),
    seen: seen.filter((entry) => entry.face === face).map(({ run, side, how, pieces }) => ({
      run, side, how, pieces, depthParts: depthParts(face, pieces),
      parts: parts.filter((part) => part.face === face && part.runId === run.id),
    })),
    beyond: beyond.filter((entry) => entry.face === face).map(({ run, side, how, pieces }) => ({
      run, side, how, pieces, depthParts: depthParts(face, pieces),
      parts: parts.filter((part) => part.face === face && part.runId === run.id && part.beyond),
    })),
    features: features.filter((feature) => feature.face === face),
  }]));
  // Join looked-at island bands separately so they never merge with the cut.
  const bothSeen = drawn('front') && drawn('back');
  const joining = parts.filter((part) => (part.kind === 'countertop'
    || (part.beyond || bothSeen) && part.kind === 'furniture_base')
    && (part.beyond || bothSeen || !lookedRuns.has(part.runId))
    && (thickness === 0 || source.height <= part.z + EPSILON));
  const joined = [false, true].flatMap((beyond) => {
    const group = joining.filter((part) => !!part.beyond === beyond);
    return recessJoinedBases(joinIslandBands(group, { nearest: beyond || bothSeen ? -Infinity : 0 }),
      group, floorLegParts.filter((part) => !!part.beyond === beyond));
  });
  const result = [...parts.filter((part) => !joining.includes(part)), ...joined];
  for (const part of result) delete part.face;
  return { key, parts: result, faces, shapes, doorDetails: takeDoorDetails(room, result),
    length: total, height: source.height, wallPlane: toX(0), sides };
}
