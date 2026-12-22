import { bandDepths } from './bandDepths.js';
import { resolveLightRail } from './bottoms.js';
import { DEFAULT_SETTINGS } from './constants.js';
import { frontDepth } from './corners.js';
import { isAssembly } from './assemblies.js';
import { runTopFront } from './assemblyRegions.js';
import { runFaceLayouts } from './faceLayouts.js';
import { runBaseProfile } from './furnitureBase.js';
import { moldingProfiles } from './moldingProfiles.js';
import { resolveProfile, runMoldingVerify } from './profile.js';
import { resolveWall } from './room.js';
import { runSections } from './runSections.js';
import { governingSoffit } from './soffits.js';
import { runTFiller } from './styles.js';
import { runTop } from './tops.js';
import { formatInches, round6 } from './units.js';
import { WALL_SIDES } from './wallSides.js';

const point = (x, y) => [round6(x), round6(y)];
const rectangle = (back, front, bottom, top, fill = 'none') => ({
  loop: { closed: true, points: [point(back, bottom), point(front, bottom),
    point(front, top), point(back, top)] },
  fill,
});

function frontSection(room, wall, run, settings, sections, box) {
  const hasFronts = [...runFaceLayouts(room, wall, run, settings).values()].some(({ faces }) =>
    faces.some(({ type }) => ['door', 'pair_door', 'drawer_front', 'false_front'].includes(type)));
  const faces = hasFronts || runTFiller(run) ? sections.find(({ piece }) => piece === 'faces') : null;
  const framed = Boolean(run._frame);
  const rail = { ...DEFAULT_SETTINGS.insetFrame, ...settings.insetFrame }.rail;
  const F = faces ? faces.front : box.front;
  return { faces, F, hasFronts, framed, rail };
}

function baseSection(room, wall, run, settings) {
  const base = runBaseProfile(room, wall, run, settings);
  if (!['toe_kick', 'furniture_base'].includes(base.kind)) return null;
  const sections = runSections(room, wall, run, settings);
  const toe = sections.find(({ piece }) => piece === 'toe_kick');
  const box = sections.find(({ piece }) => piece === 'box');
  if (!box || (base.kind === 'toe_kick' && !toe)) return null;
  const fronts = frontSection(room, wall, run, settings, sections, box);
  const { F } = fronts;
  const furniture = sections.find(({ piece }) => piece === 'furniture_base');
  const Bk = furniture ? furniture.back : F;
  const Bf = base.picked ? furniture.front : Bk + Math.max(base.proud, 0.75);
  const verify = base.kind === 'furniture_base'
    && runMoldingVerify(resolveProfile(settings, room, wall), run).furnitureBaseVerify;
  return { base, verify, h: base.height, B: box.front, t: toe?.front, s: toe && frontDepth(run, settings) - toe.front,
    z: box.z, box, ...fronts, rt: box.z + fronts.rail, furniture, Bk, Bf };
}

function cabinetParts({ B, z, F, box, faces, framed, rt }) {
  return [
    rectangle(box.back, B, z, z + box.height),
    rectangle(box.back, B, framed ? rt - 0.75 : z, framed ? rt : z + 0.75),
    ...(faces ? (framed ? [
      rectangle(faces.back, F, faces.z, rt),
      rectangle(faces.back, F, rt + 1 / 16, faces.z + faces.height),
    ] : [rectangle(faces.back, F, faces.z, faces.z + faces.height)]) : []),
  ];
}

function cabinetBottomLabel({ B, z, framed, rt }) {
  return { text: 'CABINET BOTTOM', at: point(B - 2.5, framed ? rt + 2 : z + 2.5),
    align: 'right', target: point(B - 3.5, framed ? rt - 0.375 : z + 0.375), leader: 'below' };
}

function faceLabels({ z, F, faces, hasFronts, framed, rt }, at,
  target = faces && point((faces.back + F) / 2, framed ? rt + 2 : z + 2.5)) {
  return faces ? (framed ? [
    { text: 'CABINET DOOR', at,
      align: 'left', target },
  ] : [{ text: hasFronts ? 'CABINET DOOR' : 'T-FILLER',
    at, align: 'left', target }]) : [];
}

function toeKickDrawing(section) {
  const { h, B, t, s, z, F, faces, framed, rail, rt } = section;
  return {
    kind: 'toe_kick',
    title: 'Toe Kick Detail',
    subtitle: `${formatInches(h)} TOE KICK - ${formatInches(s)} SETBACK`,
    window: { minX: round6(B - 6), maxX: round6(F + 1.5), minY: 0,
      maxY: round6(framed ? rt + 4.5 : z + 5) },
    parts: [
      rectangle(t - 0.75, t, 0, h, 'grey'),
      ...cabinetParts(section),
    ],
    lines: [{ start: point(B - 6, 0), end: point(F + 1.5, 0) }],
    labels: [
      { text: 'TOE KICK', at: point(t - 1.75, h / 2),
        align: 'right', target: point(t - 0.375, h / 2 + 0.5) },
      cabinetBottomLabel(section),
      ...(faces && framed ? [
        { text: 'FACE FRAME', at: point(F + 0.375, h / 4), align: 'right',
          target: point((faces.back + F) / 2, z + rail / 4), leader: 'above' },
      ] : []),
      ...faceLabels(section, point(F + 0.5, framed ? rt + 2.5 : z + 3)),
    ],
    dims: [
      { p1: point(t, h), p2: point(t + s, h), angle: 0, at: round6(h - 0.75), text: formatInches(s) },
      { p1: point(B, 0), p2: point(B, h), angle: 90, at: round6(F + 0.75), text: formatInches(h) },
      ...(framed ? [{ p1: point(B, z), p2: point(B, rt), angle: 90,
        at: round6(F + 0.75), text: formatInches(rail) }] : []),
    ],
  };
}

function furnitureBaseDrawing(section) {
  const { base, h, B, z, F, faces, framed, rail, rt, furniture, Bk, Bf } = section;
  return {
    kind: 'furniture_base',
    title: 'Furniture Base Detail',
    subtitle: base.picked ? base.picked.profile.name.toUpperCase().slice(0, 60) : 'TBD',
    ...(section.verify ? { verify: true } : {}),
    window: { minX: round6(B - 6), maxX: round6(Bf + 1.5), minY: 0,
      maxY: round6(framed ? rt + 4.5 : z + 5) },
    parts: [
      base.picked ? { loop: { closed: true, points: furniture.outline.map(([x, y, bulge]) =>
        [...point(x, y), ...(bulge ? [round6(bulge)] : [])]) }, fill: 'grey' }
        : rectangle(Bk, Bf, 0, h),
      ...cabinetParts(section),
    ],
    lines: [
      { start: point(B - 6, 0), end: point(Bf + 1.5, 0) },
      ...(Bk > B + 1e-6 ? [{ start: point(Bk, h), end: point(B, h) }] : []),
    ],
    labels: [
      { text: 'FURNITURE BASE', at: point(B - 1, framed ? h / 4 : h / 2), align: 'right',
        target: point((Bk + Bf) / 2, framed ? h / 4 : h - 1) },
      ...(framed && faces ? [{ text: 'FACE FRAME', at: point(B - 1, 3 * h / 4),
        align: 'right', target: point((faces.back + F) / 2, z + rail / 2) }] : []),
      cabinetBottomLabel(section),
      ...faceLabels(section, point(Bf + 0.5, framed ? rt + 2.5 : z + 3)),
    ],
    dims: [
      { p1: point(Bf, 0), p2: point(Bf, h), angle: 90, at: round6(Bf + 0.75), text: formatInches(h) },
      ...(framed ? [{ p1: point(F, z), p2: point(F, rt), angle: 90,
        at: round6(Bf + 0.75), text: formatInches(rail) }] : []),
    ],
    ...(!base.picked ? { unknownAt: point((Bk + Bf) / 2, h / 2) } : {}),
  };
}

function moldingPart(piece) {
  return { loop: { closed: true, points: piece.outline.map(([x, y, bulge]) =>
    [...point(x, y), ...(bulge ? [round6(bulge)] : [])]) }, fill: 'grey' };
}

function insideAt(points, y) {
  const crossings = points.flatMap(([x1, y1], index) => {
    const [x2, y2] = points[(index + 1) % points.length];
    return Math.min(y1, y2) <= y && y < Math.max(y1, y2)
      ? [x1 + (y - y1) * (x2 - x1) / (y2 - y1)] : [];
  }).sort((a, b) => a - b);
  return (crossings[0] + crossings[1]) / 2;
}

function lightRailSections(room, wall, run, settings) {
  const sections = runSections(room, wall, run, settings);
  const box = sections.find(({ piece }) => piece === 'box');
  if (!box) return [];
  const fronts = frontSection(room, wall, run, settings, sections, box);
  const profile = resolveProfile(settings, room, wall);
  const parts = (run.bottom ?? []).filter(({ kind }) => kind === 'light_rail');
  const upperDrop = { ...DEFAULT_SETTINGS.insetFrame, ...settings.insetFrame }.upperDrop;
  return sections.filter(({ piece }) => piece === 'light_rail').map((piece, index) => ({
    box, B: box.front, z: box.z, ...fronts, rt: box.z + fronts.rail - upperDrop,
    r: resolveLightRail(profile, settings, run, parts[index]),
    piece, rb: piece.z, rTop: piece.z + piece.height, rFront: piece.front, rBack: piece.back,
  }));
}

function lightRailDrawing(section) {
  const { box, B, z, F, faces, hasFronts, framed, rt, r, piece, rb, rTop, rFront, rBack } = section;
  const railPart = piece.outline ? moldingPart(piece) : rectangle(rBack, rFront, rb, rTop, 'grey');
  const c1 = Math.max(F, rFront) + 0.75;
  const ty = rTop - 0.375;
  return {
    kind: 'light_rail', title: r.front === 'faces' ? 'Flush Light Rail Detail' : 'Light Rail Detail',
    subtitle: r.picked ? r.picked.name.toUpperCase().slice(0, 60) : `${formatInches(rTop - rb)} LIGHT RAIL`,
    ...(r.verify ? { verify: true } : {}),
    window: { minX: round6(B - 6), maxX: round6(c1 + 0.75), minY: round6(rb - 1.5),
      maxY: round6(framed ? rt + 4.5 : z + 5) },
    parts: [railPart,
      rectangle(box.back, B, z, z + box.height), rectangle(box.back, B, z, z + 0.75),
      ...(faces ? framed ? [rectangle(faces.back, F, faces.z, rt),
        rectangle(faces.back, F, rt + 1 / 16, faces.z + faces.height)]
        : [rectangle(faces.back, F, faces.z, faces.z + faces.height)] : []),
    ],
    lines: [],
    labels: [
      { text: 'LIGHT RAIL', at: point(rBack - 0.5, rb - 0.5), align: 'right',
        target: point(insideAt(railPart.loop.points, ty), ty) },
      cabinetBottomLabel({ B, z, framed: false }),
      ...(faces && framed ? [{ text: 'FACE FRAME', at: point(F + 0.5, rt + 1), align: 'left',
        target: point((faces.back + F) / 2, (faces.z + rt) / 2) }] : []),
      ...(!framed || hasFronts ? faceLabels(section, point(F + 0.5, framed ? rt + 2.5 : z + 3)) : []),
    ],
    dims: [{ p1: point(rFront, rb), p2: point(rFront, rTop), angle: 90,
      at: round6(c1), text: formatInches(rTop - rb) }],
  };
}

/** A run's first light rail section, flush with the box or faces (DT5). */
export function lightRailDetail(room, wall, run, settings) {
  const section = lightRailSections(room, wall, run, settings)[0];
  return section ? lightRailDrawing(section) : null;
}

/** An outline's vertices plus the left / right / top / bottom extremes of its arcs (DT7.2). */
function outlineExtremes(points) {
  const candidates = points.map((p) => p.slice(0, 2));
  const turn = 2 * Math.PI;
  points.forEach(([x1, y1, bulge], index) => {
    if (!bulge) return;
    const [x2, y2] = points[(index + 1) % points.length];
    const k = (1 - bulge * bulge) / (4 * bulge);
    const cx = (x1 + x2) / 2 - (y2 - y1) * k;
    const cy = (y1 + y2) / 2 + (x2 - x1) * k;
    const r = Math.hypot(x2 - x1, y2 - y1) * (1 + bulge * bulge) / (4 * Math.abs(bulge));
    const sweep = 4 * Math.atan(Math.abs(bulge));
    const start = Math.atan2(y1 - cy, x1 - cx);
    for (const angle of [0, Math.PI / 2, Math.PI, 3 * Math.PI / 2]) {
      const travel = bulge > 0 ? angle - start : start - angle;
      if (((travel % turn) + turn) % turn <= sweep + 1e-9) {
        candidates.push([cx + r * Math.cos(angle), cy + r * Math.sin(angle)]);
      }
    }
  });
  return candidates;
}

/** Extents and extreme points of a part's outline, arcs included (DT7.2). */
function partPoints(part) {
  const points = outlineExtremes(part.loop.points);
  const minY = Math.min(...points.map((p) => p[1]));
  const maxY = Math.max(...points.map((p) => p[1]));
  const minX = Math.min(...points.map((p) => p[0]));
  const maxX = Math.max(...points.map((p) => p[0]));
  const near = (a, b) => Math.abs(a - b) <= 1e-9;
  return { minX, maxX, minY, maxY, height: maxY - minY,
    bottom: point(...points.filter((p) => near(p[1], minY)).sort((a, b) => b[0] - a[0])[0]),
    top: point(...points.filter((p) => near(p[1], maxY)).sort((a, b) => b[0] - a[0])[0]),
    front: point(...points.filter((p) => near(p[0], maxX)).sort((a, b) => a[1] - b[1])[0]) };
}

function woodTopSection(room, wall, run, settings) {
  const profile = resolveProfile(settings, room, wall);
  if (runTop(wall, run, profile).kind !== 'wood') return null;
  const sections = runSections(room, wall, run, settings);
  const box = sections.find(({ piece }) => piece === 'box');
  const piece = sections.find(({ piece }) => piece === 'countertop');
  if (!box || !piece) return null;
  const fronts = frontSection(room, wall, run, settings, sections, box);
  const T = box.z + box.height;
  return { box, ...fronts, B: box.front, T,
    fTop: fronts.faces ? fronts.faces.z + fronts.faces.height : T,
    piece, tb: piece.z, tTop: piece.z + piece.height, tFront: piece.front, tBack: piece.back,
    nosing: moldingProfiles(profile, settings, run).nosing,
    verify: runMoldingVerify(profile, run).nosingVerify };
}

function woodTopDrawing(section) {
  const { box, B, T, F, faces, hasFronts, framed, rail, fTop,
    piece, tb, tTop, tFront, tBack, nosing } = section;
  const topPart = piece.outline ? moldingPart(piece) : rectangle(tBack, tFront, tb, tTop, 'grey');
  const p = partPoints(topPart);
  return {
    kind: 'nosing', title: 'Wood Top Detail',
    subtitle: nosing ? nosing.profile.name.toUpperCase().slice(0, 60) : 'SQUARE EDGE',
    ...(section.verify ? { verify: true } : {}),
    window: { minX: round6(B - 6), maxX: round6(tFront + 1.5),
      minY: round6(framed ? T - rail - 3.25 : T - 3), maxY: round6(tTop + 2) },
    parts: [topPart,
      rectangle(box.back, B, box.z, T), rectangle(box.back, B, T - 0.75, T),
      ...(faces ? framed ? [rectangle(faces.back, F, T - rail, T),
        rectangle(faces.back, F, faces.z, T - rail - 1 / 16)]
        : [rectangle(faces.back, F, faces.z, fTop)] : []),
    ],
    lines: [],
    labels: [
      { text: 'WOOD TOP', at: point(B - 2.5, tTop + 1.5), align: 'right',
        target: point(B - 3.5, tTop - 0.375), leader: 'below' },
      { text: 'CABINET TOP', at: point(B - 2.5, T - 2), align: 'right',
        target: point(B - 3.5, T - 0.375), leader: 'above' },
      ...(faces && framed ? [{ text: 'FACE FRAME', at: point(F + 0.5, T - rail - 1.75), align: 'left',
        target: point((faces.back + F) / 2, T - rail / 2) }] : []),
      ...(!framed || hasFronts ? faceLabels(section,
        point(F + 0.5, framed ? T - rail - 2.75 : T - 2),
        faces && point((faces.back + F) / 2, framed ? T - rail - 2.25 : T - 1.5)) : []),
    ],
    dims: [
      { p1: p.bottom, p2: p.top, angle: 90, at: round6(tFront + 0.75), text: formatInches(tTop - tb) },
      { p1: point(F, fTop), p2: p.front, angle: 0,
        at: round6((framed ? T - rail : fTop) - 0.75), text: formatInches(tFront - F) },
    ],
  };
}

/** A run's wood top section, with its nosing profile or a square edge (DT7). */
export function woodTopDetail(room, wall, run, settings) {
  const section = woodTopSection(room, wall, run, settings);
  return section ? woodTopDrawing(section) : null;
}

function crownSection(room, wall, run, settings) {
  const profile = resolveProfile(settings, room, wall);
  const moldings = moldingProfiles(profile, settings, run);
  if (runTop(wall, run, profile).kind !== 'crown' || moldings.picked.crown === 'none') return null;
  const sections = runSections(room, wall, run, settings);
  const box = sections.find(({ piece }) => piece === 'box');
  if (!box) return null;
  const fronts = frontSection(room, wall, run, settings, sections, box);
  const B = isAssembly(run) ? runTopFront(room, wall, run, settings) : box.front;
  if (isAssembly(run)) fronts.F = B;
  const { F } = fronts;
  const T = box.z + box.height;
  const top = T + profile.crownStackHeight;
  const crownZ = top - profile.crownHeight;
  const crown = sections.find(({ piece }) => piece === 'crown');
  const crownKnown = Boolean(moldings.crown && crown?.outline);
  const topMold = sections.find(({ piece }) => piece === 'top_mold');
  const topMoldKnown = Boolean(topMold?.outline);
  const placeholderHeight = Math.min(profile.topMoldHeight, crownZ - T);
  const topMoldPart = moldings.picked.topMold === 'none' || (!topMoldKnown && placeholderHeight <= 0)
    ? null : topMoldKnown ? moldingPart(topMold)
      : rectangle(F, F + Math.max(moldings.overhang, 0.75), T, T + placeholderHeight);
  const tmPoints = topMoldPart && partPoints(topMoldPart);
  const crownPart = crownKnown ? moldingPart(crown)
    : rectangle(tmPoints ? tmPoints.maxX : F, F + bandDepths(settings).crownProjection, crownZ, top);
  const soffit = governingSoffit(wall, run, profile);
  const ceiling = soffit ? soffit.bottom : wall.height;
  const verify = profile.crownVerify || (moldings.picked.topMold !== 'none' && profile.topMoldVerify);
  return { box, ...fronts, B, T, top, crownZ, profile, moldings, verify,
    crownKnown, topMoldKnown, crownPart, topMoldPart, tmPoints,
    crownPoints: partPoints(crownPart), soffit, ceiling, reaches: Math.abs(top - ceiling) <= 1 / 16 };
}

function crownDrawing(section) {
  const { box, B, T, F, faces, hasFronts, framed, rail, top, crownZ, profile, moldings,
    crownKnown, topMoldKnown, crownPart, topMoldPart, tmPoints, crownPoints, ceiling, soffit, reaches } = section;
  const Cf = crownPoints.maxX;
  const tmTop = tmPoints?.height ?? 0;
  const visibleTopMold = Math.min(tmTop, crownZ - T);
  const c1 = Cf + 0.75;
  const maxX = c1 + (topMoldPart ? 1.5 : 0) + 0.75;
  const fTop = faces ? faces.z + faces.height : T;
  const unknown = !crownKnown ? crownPoints : topMoldPart && !topMoldKnown ? tmPoints : null;
  const vertical = (p1, p2, at, height) => ({ p1, p2, angle: 90, at: round6(at), text: formatInches(height) });
  return {
    kind: 'crown', title: 'Crown Detail',
    subtitle: crownKnown ? moldings.crown.profile.name.toUpperCase().slice(0, 60) : 'TBD',
    ...(section.verify ? { verify: true } : {}),
    window: { minX: round6(B - 6), maxX: round6(maxX), minY: round6(framed ? T - rail - 3.25 : T - 3),
      maxY: round6(top + 0.5) },
    parts: [crownPart, ...(topMoldPart ? [topMoldPart] : []),
      rectangle(box.back, B, box.z, T), rectangle(box.back, B, T - 0.75, T),
      ...(faces ? framed ? [rectangle(faces.back, F, T - rail, T),
        rectangle(faces.back, F, faces.z, T - rail - 1 / 16)]
        : [rectangle(faces.back, F, faces.z, fTop)] : []),
    ],
    lines: reaches ? [{ start: point(B - 6, ceiling), end: point(maxX, ceiling) }] : [],
    labels: [
      { text: 'CABINET TOP', at: point(B - 2.5, T - 2), align: 'right',
        target: point(B - 3.5, T - 0.375), leader: 'above' },
      ...(faces && framed ? [{ text: 'FACE FRAME', at: point(F + 0.5, T - rail - 1.75), align: 'left',
        target: point((faces.back + F) / 2, T - rail / 2) }] : []),
      ...(!framed || hasFronts ? faceLabels(section,
        point(F + 0.5, framed ? T - rail - 2.75 : T - 2),
        faces && point((faces.back + F) / 2, framed ? T - rail - 2.25 : T - 1.5)) : []),
      ...(reaches ? [{ text: soffit ? 'SOFFIT' : 'CEILING', at: point(B - 1, ceiling - 1),
        align: 'right', target: point(B - 0.5, ceiling) }] : []),
    ],
    dims: [
      ...(framed ? [vertical(point(F, T - rail), point(F, T), c1, rail)] : []),
      ...(visibleTopMold > 1e-6 ? [vertical(tmPoints.bottom,
        crownZ < T + tmTop - 1e-6 ? crownPoints.bottom : tmPoints.top, c1, visibleTopMold)] : []),
      vertical(crownPoints.bottom, crownPoints.top, c1,
        crownKnown ? profile.crownHeight : crownPoints.height),
      ...(topMoldPart ? [vertical(tmPoints.bottom, crownPoints.top, c1 + 1.5, top - T)] : []),
      { p1: point(F, fTop), p2: crownPoints.front, angle: 0,
        at: round6((framed ? T - rail : fTop) - 0.75), text: formatInches(Cf - F) },
    ],
    ...(unknown ? { unknownAt: point((unknown.minX + unknown.maxX) / 2,
      (unknown.minY + unknown.maxY) / 2) } : {}),
  };
}

/** A run's crown section, with a ceiling or soffit only where its crown reaches it (DT3). */
export function crownDetail(room, wall, run, settings) {
  const section = crownSection(room, wall, run, settings);
  return section ? crownDrawing(section) : null;
}

/** A run's toe kick section in inches, ready for the drawing sheet header (DT1). */
export function toeKickDetail(room, wall, run, settings) {
  const section = baseSection(room, wall, run, settings);
  return section?.base.kind === 'toe_kick' ? toeKickDrawing(section) : null;
}

/** A run's furniture base section, including a TBD placeholder without a profile (DT2). */
export function furnitureBaseDetail(room, wall, run, settings) {
  const section = baseSection(room, wall, run, settings);
  return section?.base.kind === 'furniture_base' ? furnitureBaseDrawing(section) : null;
}

function representativeSection(runs) {
  const { section } = runs.find(({ section }) => section.hasFronts)
    ?? runs.find(({ run }) => !runTFiller(run)) ?? runs[0];
  return section;
}

/** Distinct toe kick, furniture base, crown, light rail and wood top details;
 * each kind follows wall, side and run order (DT7). */
export function roomDetails(room, settings) {
  const toeKicks = new Map();
  const furnitureBases = new Map();
  const crowns = new Map();
  const lightRails = new Map();
  const woodTops = new Map();
  for (const wall of room.walls) {
    for (const side of WALL_SIDES) {
      const view = resolveWall(room, wall, side);
      for (const run of view.runs) {
        const section = baseSection(room, view, run, settings);
        if (section) {
          const { base, h, s, framed } = section;
          const groups = base.kind === 'toe_kick' ? toeKicks : furnitureBases;
          const key = JSON.stringify(base.kind === 'toe_kick' ? [round6(h), round6(s), framed]
            : ['furniture_base', base.picked ? base.picked.profile.id : null,
              round6(h), round6(base.proud), framed]);
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push({ section, run });
        }
        const crown = crownSection(room, view, run, settings);
        if (crown) {
          const { crownKnown, topMoldKnown, moldings, profile, framed } = crown;
          const key = JSON.stringify(['crown', crownKnown ? moldings.crown.profile.id : null,
            topMoldKnown ? moldings.topMold.profile.id : moldings.picked.topMold === 'none' ? 'none' : null,
            round6(profile.crownStackHeight), round6(profile.crownHeight), round6(profile.topMoldHeight),
            round6(moldings.overhang), framed]);
          if (!crowns.has(key)) crowns.set(key, []);
          crowns.get(key).push({ section: crown, run });
        }
        for (const lightRail of lightRailSections(room, view, run, settings)) {
          const { r, rb, rTop, framed } = lightRail;
          const key = JSON.stringify(['light_rail', r.profileId, round6(rTop - rb), r.front, r.doors, framed]);
          if (!lightRails.has(key)) lightRails.set(key, []);
          lightRails.get(key).push({ section: lightRail, run });
        }
        const woodTop = woodTopSection(room, view, run, settings);
        if (woodTop) {
          const { nosing, tb, tTop, tFront, F, framed } = woodTop;
          const key = JSON.stringify(['nosing', nosing ? nosing.profile.id : null,
            round6(tTop - tb), round6(tFront - F), framed]);
          if (!woodTops.has(key)) woodTops.set(key, []);
          woodTops.get(key).push({ section: woodTop, run });
        }
      }
    }
  }
  return [
    ...[...toeKicks.values()].map((runs) => toeKickDrawing(representativeSection(runs))),
    ...[...furnitureBases.values()].map((runs) => furnitureBaseDrawing({
      ...representativeSection(runs), verify: runs.some(({ section }) => section.verify),
    })),
    ...[...crowns.values()].map((runs) => {
      const reaching = runs.filter(({ section }) => section.reaches);
      return crownDrawing({ ...representativeSection(reaching.length ? reaching : runs),
        verify: runs.some(({ section }) => section.verify) });
    }),
    ...[...lightRails.values()].map((runs) => {
      const section = representativeSection(runs);
      return lightRailDrawing({ ...section,
        r: { ...section.r, verify: runs.some(({ section }) => section.r.verify) } });
    }),
    ...[...woodTops.values()].map((runs) => woodTopDrawing({
      ...representativeSection(runs), verify: runs.some(({ section }) => section.verify),
    })),
  ];
}
