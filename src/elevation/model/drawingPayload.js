import { withBuildCache } from './buildCache.js';
import { elevationKey, elevationLetters, wallLabel } from './topology.js';
import { resolveWall } from './room.js';
import { WALL_SIDES, wallSideFrame } from './wallSides.js';
import { elevationToPlan } from './geometry.js';
import { elevationParts } from './elevationParts.js';
import { bandParts } from './bandParts.js';
import { wallParts } from './wallParts.js';
import { cornerParts } from './cornerParts.js';
import { dropRepeatedWallHeight, elevationDimensions } from './elevationDimensions.js';
import { faceCutEnds } from './cutEnds.js';
import { elevationMarks } from './elevationMarks.js';
import { elevationCallouts } from './elevationCallouts.js';
import { resolveProfile } from './profile.js';
import { runTop } from './tops.js';
import { elevationDoorDetails } from './elevationDoorDetails.js';
import { doorDrawing } from './doorDetails.js';
import { doorSectionSketch } from './doorSectionSketch.js';
import { roomFinishText } from './roomFinishGroups.js';
import { roomDetails } from './sheetDetails.js';
import { elevationSwingMarks } from './swingMarks.js';
import { elevationPulls } from './pullLayouts.js';
import { elevationPartNumbers } from './elevationPartNumbers.js';
import { combinedViewOf } from './combinedElevations.js';
import { roomPartList } from './partList.js';
import { endViewHost, endViews } from './endViews.js';
import { wallShowThrough } from './showThrough.js';
import { glassMarks } from './glassMarks.js';
import { openingGeometry } from './openings.js';
import { runLegs } from './legs.js';
import { runSinks } from './sinks.js';
import { wallItems } from './wallItems.js';
import { runLegFills } from './legFills.js';
import { runScene } from './runScene.js';
import { cornerSquashes, squashRect, squashX } from './cornerSquash.js';
import { cornerLegPayload } from './cornerLegPayload.js';
import { plotScale } from './drawingScale.js';
import { DEFAULT_SETTINGS } from './constants.js';
import { teamDoorStyle, findDoorDesign, DOOR_DESIGNS } from './doorStyles.js';
import { allDoorStyles } from './doorStyleResolve.js';
import { finishSuffix, materialText, roomBoxMaterial, roomFinish } from './boxMaterials.js';
import { boxMaterialNote } from './items/cabinetItems.js';
import { doorLines } from './items/doorLines.js';
import { drawerBoxLines } from './items/drawerBoxLines.js';
import { doorOrder } from '../../reports/doorOrder.js';

export const DRAWING_PAYLOAD_VERSION = 1;

/** Paper inches of wall beyond the outermost drawn part at a cut-off end (SL5.3.1). */
export const CUT_END_STUB = 0.25;

const up = (point) => [point.x + 0, 0 - point.y];

/** Spec-box values from the room's effective settings and installed door order. */
export function sheetSpec(room, settings) {
  const { wood, finish } = roomFinishText(room, settings);
  const boxMaterial = roomBoxMaterial(room, settings);
  const faceStyles = new Map();
  for (const { faceType, style } of doorLines(room, settings).items) {
    if (!faceType) continue;
    const usage = faceStyles.get(style.id) ?? { doors: false, drawers: false };
    // Any non-drawer face (door, pair_door, ...) is a door for the heading.
    if (faceType === 'drawer_front' || faceType === 'false_front') usage.drawers = true;
    else usage.doors = true;
    faceStyles.set(style.id, usage);
  }
  const styles = new Map();
  for (const page of doorOrder(room, settings, { all: true }).pages) {
    if (!faceStyles.has(page.styleId)) continue;
    const first = styles.get(page.styleId);
    if (!first || (first.type === 'slab' && page.type !== 'slab')) styles.set(page.styleId, page);
  }
  const doorSketches = [];
  const doorLabels = [];
  const doorHeadings = [];
  let verifyDoorStyle = false;
  const doorDetail = [...styles.values()].map(({ styleId, header }) => {
    const style = styleId === 'default' ? teamDoorStyle(settings)
      : allDoorStyles(room, settings).find(({ id }) => id === styleId);
    if (style.verify === true) verifyDoorStyle = true;
    doorLabels.push(style.label.toUpperCase());
    const { doors, drawers } = faceStyles.get(styleId);
    doorHeadings.push(doors && drawers ? 'Door/Drawer Detail:' : doors ? 'Door Detail:' : 'Drawer Detail:');
    const design = findDoorDesign(style.designId, settings.doorDesigns ?? DOOR_DESIGNS);
    doorSketches.push(doorSectionSketch(style, design, settings.sectionProfiles ?? []));
    const parts = [
      `${header.edgeProfile} EDGE`,
      header.insideProfile && `${header.insideProfile} INSIDE`,
      header.panelProfile && `${header.panelProfile} PANEL`,
      header.appliedMoldings && `${header.appliedMoldings} APPLIED`,
    ].filter(Boolean);
    return `${style.label}: ${header.style} - ${parts.join(', ')}`;
  });
  return {
    wood: wood.slice(0, 80),
    finish: finish.slice(0, 80),
    doorDetail,
    doorHeadings,
    ...(verifyDoorStyle ? { doorVerify: 'VERIFY DOOR STYLE' } : {}),
    ...(doorDrawing(room).tags ? { doorLabels } : {}),
    doorSketches,
    details: roomDetails(room, settings),
    interiors: room.walls.some((wall) => WALL_SIDES.some((side) =>
      elevationParts(room, wall, side, settings).some(({ kind }) => kind === 'cabinet')))
      ? (materialText(boxMaterial.material, boxMaterial.finish)
        + finishSuffix(boxMaterial.finish, boxMaterial.material, roomFinish(room, settings))).toUpperCase() : null,
    drawers: drawerBoxLines(room, settings).length
      ? (settings.drawerBoxOrder?.sideMaterial ?? DEFAULT_SETTINGS.drawerBoxOrder.sideMaterial)
        .replace(/ Ply$/i, '') : null,
  };
}

/** Shared project title and date for drawing and phase sheets. */
export function sheetTitle(project, date) {
  return {
    jobTitle: project ? `${project.name.trim().toUpperCase()} RESIDENCE`.slice(0, 80) : '',
    jobAddress: (project?.address ?? '').slice(0, 120),
    date: [date.getMonth() + 1, date.getDate(), date.getFullYear() % 100]
      .map((value) => String(value).padStart(2, '0')).join('/'),
  };
}

/** Sheet title-block values for the open project and room (SL1). */
export function drawingSheet(_settings, { project, date, versions = [], source, issuedSeq, logoSvg, spec }) {
  const cloudRoom = source === 'cloud' || source === 'version';
  const openProject = cloudRoom ? project : null;
  return {
    ...sheetTitle(openProject, date),
    page: '1',
    revisions: cloudRoom ? versions
      .filter(({ seq }) => source !== 'version' || seq <= issuedSeq)
      .sort((a, b) => a.seq - b.seq)
      .map(({ label }) => label) : [],
    ...(typeof logoSvg === 'string' && logoSvg.length > 0 && logoSvg.length <= 500000 ? { logoSvg } : {}),
    ...(spec ? { spec } : {}),
  };
}

export function shapeBlockName(name, id) {
  const label = name.toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);
  const suffix = id.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  return `SHAPE_${label}_${suffix}`;
}

function itemLines({ x, z, width, height }) {
  if (width === 0 || height === 0) return [{ x1: x, z1: z, x2: x + width, z2: z + height }];
  return [
    { x1: x, z1: z, x2: x + width, z2: z },
    { x1: x + width, z1: z, x2: x + width, z2: z + height },
    { x1: x + width, z1: z + height, x2: x, z2: z + height },
    { x1: x, z1: z + height, x2: x, z2: z },
  ];
}

function interiorRecord({ itemId, items }) {
  const seen = new Set();
  const lines = items.filter(({ drawing }) => !drawing).flatMap(itemLines).filter(({ x1, z1, x2, z2 }) => {
    const ends = [[x1, z1], [x2, z2]].sort(([ax, az], [bx, bz]) => ax - bx || az - bz);
    const key = JSON.stringify(ends);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  const labels = items.filter(({ kind, label, width, height }) => kind === 'accessory' && label && width > 0 && height > 0)
    .map(({ label, x, z, width, height }) => ({ text: label, x, z, width, height }));
  return { partId: itemId, lines, labels };
}

/** Flat hood backs belong to drawings only; reports keep reading elevationParts (AS3.2). */
function assemblyBackParts(room, wall, side, settings) {
  const source = wall.sideSource ?? wall;
  if (source.thickness !== 0) return [];
  const view = resolveWall(room, source, side === 'back' ? 'front' : 'back');
  return view.runs.filter((run) => run.assembly?.preset === 'hood').flatMap((run) =>
    runScene(room, view, run, settings).regions.map((region) => {
      const front = 0 - region.back;
      return { id: `${region.id}:back`, kind: 'panel', runId: run.id,
        x: view.length - region.x - region.width, width: region.width, z: region.z, height: region.height,
        front, back: front - Math.max(region.bottomDepth, region.topDepth), coversBoxEdges: false };
    }));
}

export function faceParts(room, wall, side, settings, options) {
  return [
    ...elevationParts(room, wall, side, settings),
    ...assemblyBackParts(room, wall, side, settings),
    ...bandParts(room, wall, side, settings),
    ...wallParts(room, wall, side, settings, { soffitJoins: options?.soffitJoins }),
    ...(options?.cornerShapes?.flatMap((shape) => shape.parts) ?? cornerParts(room, wall, side, settings)),
  ];
}

/** One face's door details (openings, profile lines, miters, tags) for `faceParts` output, as the drawing gets them. */
export function faceDoorDetails(room, wall, side, settings, sourceParts) {
  const partIds = new Set(sourceParts.map(({ id }) => id));
  const doorDetails = elevationDoorDetails(room, wall, side, settings, partIds);
  if (doorDrawing(room).details) {
    for (const { id, doorDetail } of sourceParts) {
      if (!doorDetail) continue;
      const entry = { partId: id };
      for (const field of ['openings', 'profileLines', 'miters']) {
        if (doorDetail[field]?.length) entry[field] = doorDetail[field];
      }
      if (entry.openings || entry.profileLines || entry.miters) doorDetails.push(entry);
    }
  }
  return doorDetails;
}

/**
 * Everything one face draws, as geometry gets it, without its dimensions, marks or part numbers:
 * parts (frame openings and glass as `holes`), door details, swing marks, pulls, visible interiors,
 * accessory shapes and glass marks. Measure snaps to all of it (FX5).
 */
export function faceDrawing(room, wall, side, settings, options) {
  const view = resolveWall(room, wall, side);
  const cornerLegs = cornerLegPayload(room, view, settings);
  const legs = view.runs.flatMap((run) => runLegs(room, view, run, settings)
    .map((placed) => ({ ...placed, runId: run.id })));
  const fixtures = view.runs.flatMap((run) => runSinks(room, view, run, settings)
    .flatMap((sink) => [sink, ...(sink.faucet ? [{ ...sink.faucet, runId: run.id }] : [])])
    .filter(({ elevation }) => elevation));
  fixtures.push(...wallItems(room, wall, side, settings)
    .map(({ item, elevation }) => ({ id: item.id, elevation })));
  const sourceParts = faceParts(room, wall, side, settings, options);
  // Geometry accepts details in doorDetails only, never on the parts themselves.
  const parts = sourceParts.map(({ doorDetail, panelOf, ...part }) => part); // eslint-disable-line no-unused-vars
  parts.push(...legs.map(({ leg, runId, bounds, front, back }) => ({
    id: leg.id, kind: 'leg', runId, ...bounds, front, back,
    coversBoxEdges: false, opaque: false, openEdges: ['left', 'right', 'top', 'bottom'],
  })));
  parts.push(...fixtures.map(({ id, runId, elevation: { bounds, front, back } }) => ({
    id, kind: 'fixture', ...(runId === undefined ? {} : { runId }), ...bounds, front, back,
    coversBoxEdges: false, opaque: false, openEdges: ['left', 'right', 'top', 'bottom'],
  })));
  parts.push(...view.runs.flatMap((run) => runLegFills(room, view, run, settings)
    .flatMap(({ id, type, bounds, front, back, face, returns = [] }) => [{
      id, kind: type === 'panel' ? 'end_panel' : 'filler', runId: run.id, ...bounds,
      front: face?.front ?? front, back: face?.back ?? back,
      coversBoxEdges: type === 'filler',
    }, ...returns.map(({ edge, start, end, front, back }) => ({
      id: `${id}:return-${edge}`, kind: 'end_panel', runId: run.id,
      x: start, width: end - start, z: bounds.z, height: bounds.height, front, back,
      coversBoxEdges: false,
    }))])));
  parts.push(...cornerLegs.parts);
  const partIds = new Set(parts.map(({ id }) => id));
  const doorDetails = [...faceDoorDetails(room, wall, side, settings, sourceParts), ...cornerLegs.doorDetails];
  const swingMarks = [...elevationSwingMarks(room, wall, side, settings, partIds), ...cornerLegs.swingMarks];
  const pulls = [...elevationPulls(room, wall, side, settings, partIds), ...cornerLegs.pulls];
  const showThrough = [...wallShowThrough(room, wall, side, settings).values()];
  const interiors = showThrough.map(interiorRecord)
    .filter(({ partId, lines, labels }) => partIds.has(partId) && (lines.length || labels.length));
  const shapes = showThrough.filter(({ itemId }) => partIds.has(itemId))
    .flatMap(({ itemId, items }) => items.filter(({ drawing }) => drawing).map(({ drawing }) => ({
      partId: itemId,
      kind: 'accessory',
      depth: drawing.depth,
      loops: drawing.outlines.map(({ closed, outline }) => ({ closed, points: outline })),
      ...(!drawing.stretched ? { block: {
        name: shapeBlockName(drawing.shapeName, drawing.shapeId),
        ...drawing.insert,
        mirror: drawing.mirror,
      } } : {}),
    })));
  shapes.push(...legs.map(({ leg, shapeName, stretched, outlines, insert }) => ({
    partId: leg.id,
    kind: 'leg',
    depth: 0,
    loops: outlines.map(({ closed, outline }) => ({ closed, points: outline })),
    ...(!stretched && !leg.square ? { block: {
      name: shapeBlockName(shapeName, leg.shapeId), ...insert, mirror: leg.mirror === true,
    } } : {}),
  })));
  shapes.push(...fixtures.map(({ id, elevation: { outlines } }) => ({
    partId: id, kind: 'fixture', depth: 0,
    loops: outlines.map(({ closed, outline }) => ({ closed, points: outline })),
  })));
  const squashes = new Map(view.runs.flatMap((run) =>
    [...cornerSquashes(runScene(room, view, run, settings).faceLayouts)]));
  const glass = showThrough.flatMap(({ glass }) => glass).map((entry) => {
    const squash = squashes.get(entry.partId.split(':')[0]);
    return squash ? {
      ...entry,
      openings: entry.openings.map((rect) => squashRect(rect, squash)),
      marks: entry.marks.map((mark) => ({
        ...mark, x1: squashX(mark.x1, squash), x2: squashX(mark.x2, squash),
      })),
    } : entry;
  });
  const openingsByPart = new Map(glass.map(({ partId, openings }) => [partId, openings]));
  for (const part of parts) {
    if (part.kind === 'face' && openingsByPart.has(part.id)) part.holes = openingsByPart.get(part.id);
  }
  const glassMarksOut = [
    ...glass.map(({ partId, marks }) => ({ partId, lines: marks })),
    ...(view.openings ?? []).filter(({ kind }) => kind === 'window').map((opening) => ({
      partId: opening.id, lines: glassMarks(openingGeometry(opening, view.length, settings).jamb),
    })),
  ].filter(({ partId, lines }) => partIds.has(partId) && lines.length);
  return { view, parts, doorDetails, swingMarks, pulls, interiors, shapes, glassMarks: glassMarksOut };
}

export function facePayload(room, wall, side, key, letter, settings, options, byKey) {
  const {
    view, parts, doorDetails, swingMarks, pulls, interiors, shapes, glassMarks: marks,
  } = options?.drawing ?? faceDrawing(room, wall, side, settings, options);
  const frame = options?.combined === true ? null : wallSideFrame(room, wall, side);
  const cut = faceCutEnds(room, wall, side);
  const cutEdges = options?.cutEdges ?? {
    left: cut.left ? Math.min(...parts.map(({ x }) => x)) : null,
    right: cut.right ? Math.max(...parts.map(({ x, width }) => x + width)) : null,
  };
  const dimensions = elevationDimensions(room, wall, side, settings, { ...options, cutEdges });
  const profile = resolveProfile(settings, room, view);
  const woodTopRunIds = new Set(view.runs.filter((run) => runTop(view, run, profile).kind === 'wood')
    .map(({ id }) => id));
  const callouts = elevationCallouts(parts, settings, woodTopRunIds);
  const scale = plotScale(settings);
  const stub = CUT_END_STUB * scale;
  const trim = Object.fromEntries(['left', 'right'].filter((edge) => cut[edge])
    .map((edge) => [edge, Math.max(0, Math.min(view.length, cutEdges[edge] + (edge === 'left' ? -stub : stub)))]));
  const notes = parts.filter(({ kind }) => kind === 'cabinet').flatMap((part) => {
    const text = boxMaterialNote(room, part.id, settings);
    return text ? [{
      partId: part.id, text, x: part.x + part.width / 2,
      z: part.z + 3 / 16 * scale, maxWidth: part.width - 1 / 8 * scale,
    }] : [];
  });

  return {
    key,
    letter,
    wallId: wall.id,
    side,
    title: `Elevation ${letter}`,
    wallLabel: wallLabel(room, wall),
    length: view.length,
    ...(frame ? { planSpan: {
      left: up(elevationToPlan(frame, 0, 0)),
      right: up(elevationToPlan(frame, view.length, 0)),
    } } : {}),
    height: wall.height,
    parts,
    dimensions: options?.combined === true ? dimensions : dropRepeatedWallHeight(dimensions, { leftCut: cut.left }),
    marks: elevationMarks(room, wall, side, settings),
    doorDetails,
    partNumbers: elevationPartNumbers(room, wall, side, settings, byKey, parts),
    ...(Object.keys(trim).length ? { trim } : {}),
    ...(swingMarks.length ? { swingMarks } : {}),
    ...(pulls.length ? { pulls } : {}),
    ...(interiors.length ? { interiors } : {}),
    ...(shapes.length ? { shapes } : {}),
    ...(marks.length ? { glassMarks: marks } : {}),
    ...(notes.length ? { notes } : {}),
    ...(callouts.length ? { callouts } : {}),
  };
}

/** Letter-ordered faces shared by the drawing payload and room part list. */
export function* drawingElevationFaces(room) {
  for (const [key, letter] of elevationLetters(room)) {
    const wall = room.walls.find((candidate) => WALL_SIDES.some(
      (side) => elevationKey(candidate.id, side) === key,
    ));
    const side = WALL_SIDES.find((candidate) => elevationKey(wall.id, candidate) === key);
    const combined = combinedViewOf(room, wall.id, side);
    yield { key, letter, wall, side, combined };
  }
}

/**
 * What geometry draws for one room (SPEC-40, payload v1): one elevation per lettered wall face, in
 * letter order. Takes a synced room (every room in the store is). Round 40 carries each face's
 * outline; round 41 adds each face's parts; round 42 its bands; 42.1 the wall's own parts; 42.2 its
 * neighbours (corner returns and profiles). Round 43 adds the drawing scale and each face's dimensions;
 * 43.3 its centreline marks; round 44 the room in plan; round 45 its dimensions; 45.1 its
 * markers and labels; 46.4 each face's door details; 50.13 its part number badges; HP2 its swing marks;
 * HP5 its pulls; CE combines every saved group into one elevation; IN14 its visible interiors and glass.
 */
export function toDrawingPayload(room, settings, { revision, sheet } = {}) {
  return withBuildCache(() => {
    const list = roomPartList(room, settings);
    const withoutTags = (parts) => parts.map(({ itemKey, ...part }) => part); // eslint-disable-line no-unused-vars
    const sides = new Map(endViews(room, settings).filter(({ shown }) => shown)
      .map(({ key, end }) => [key, endViewHost(room, end).side]));
    const elevations = list.elevations.flatMap((host) => [
      ...list.endViews.filter((view) => view.endView.of === host.key && sides.get(view.key) === 'left'),
      host,
      ...list.endViews.filter((view) => view.endView.of === host.key && sides.get(view.key) === 'right'),
      ...(list.sections ?? []).filter((view) => view.endView.of === host.key),
    ]);
    elevations.push(...(list.sections ?? []).filter((view) => !view.endView.of));

    return {
      payloadVersion: DRAWING_PAYLOAD_VERSION,
      units: 'in',
      room: {
        id: room.id,
        name: room.name,
        ...(typeof revision === 'string' && revision.length > 0 ? { revision: revision.slice(0, 80) } : {}),
      },
      elevations: elevations.map((elevation) => ({
        ...elevation, parts: withoutTags(elevation.parts),
      })),
      plotScale: list.plotScale,
      paperSize: list.paperSize,
      ...(sheet ? { sheet } : {}),
      plan: { ...list.plan, parts: withoutTags(list.plan.parts) },
    };
  }, room);
}

/** "G1 Euro kitchen" → "g1-euro-kitchen.zip" (SPEC-40); the API uses the same rule. */
export function drawingZipName(roomName) {
  const name = roomName.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  return `${name || 'room'}.zip`;
}

/** The sheet API's job-name filename rule (SL5.1). */
/** Draft (working-copy) prints get " (DRAFT)" so they can't be mistaken for an issued set. */
export function sheetsZipName(jobName, { draft = false } = {}) {
  const name = jobName.replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim(); // eslint-disable-line no-control-regex
  return `${name || 'Sheets'}${draft ? ' (DRAFT)' : ''}.zip`;
}
