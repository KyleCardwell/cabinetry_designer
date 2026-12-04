import { bandDepths } from './bandDepths.js';
import { DEFAULT_SETTINGS } from './constants.js';
import { frontDepth } from './corners.js';
import { runFaceLayouts } from './faceLayouts.js';
import { runBaseProfile } from './furnitureBase.js';
import { moldingProfiles } from './moldingProfiles.js';
import { resolveProfile } from './profile.js';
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
  return { base, h: base.height, B: box.front, t: toe?.front, s: toe && frontDepth(run, settings) - toe.front,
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

function partPoints(part) {
  const points = part.loop.points;
  const minY = Math.min(...points.map((p) => p[1]));
  const maxY = Math.max(...points.map((p) => p[1]));
  const minX = Math.min(...points.map((p) => p[0]));
  const maxX = Math.max(...points.map((p) => p[0]));
  return { minX, maxX, minY, maxY, height: maxY - minY,
    bottom: points.filter((p) => p[1] === minY).sort((a, b) => b[0] - a[0])[0].slice(0, 2),
    top: points.filter((p) => p[1] === maxY).sort((a, b) => b[0] - a[0])[0].slice(0, 2),
    front: points.filter((p) => p[0] === maxX).sort((a, b) => a[1] - b[1])[0].slice(0, 2) };
}

function insideAt(points, y) {
  const crossings = [];
  for (let i = 0; i < points.length; i++) {
    const [x1, y1] = points[i];
    const [x2, y2] = points[(i + 1) % points.length];
    if (Math.min(y1, y2) <= y && y < Math.max(y1, y2)) {
      crossings.push(x1 + (y - y1) * (x2 - x1) / (y2 - y1));
    }
  }
  crossings.sort((a, b) => a - b);
  return (crossings[0] + crossings[1]) / 2;
}

function crownSection(room, wall, run, settings) {
  const profile = resolveProfile(settings, room, wall);
  const moldings = moldingProfiles(profile, settings, run);
  if (runTop(wall, run, profile).kind !== 'crown' || moldings.picked.crown === 'none') return null;
  const sections = runSections(room, wall, run, settings);
  const box = sections.find(({ piece }) => piece === 'box');
  if (!box) return null;
  const fronts = frontSection(room, wall, run, settings, sections, box);
  const { F } = fronts;
  const T = box.z + box.height;
  const top = T + profile.crownStackHeight;
  const crownZ = top - profile.crownHeight;
  const crown = sections.find(({ piece }) => piece === 'crown');
  const crownKnown = Boolean(moldings.crown && crown?.outline);
  const topMold = sections.find(({ piece }) => piece === 'top_mold');
  const topMoldKnown = Boolean(topMold?.outline);
  const topMoldPart = moldings.picked.topMold === 'none' ? null : topMoldKnown ? moldingPart(topMold)
    : rectangle(F, F + Math.max(moldings.overhang, 0.75), T,
      T + (crownKnown ? Math.min(profile.topMoldHeight, crownZ - T) : profile.topMoldHeight));
  const tmPoints = topMoldPart && partPoints(topMoldPart);
  const crownPart = crownKnown ? moldingPart(crown)
    : rectangle(tmPoints ? tmPoints.maxX : F, F + bandDepths(settings).crownProjection, crownZ, top);
  const soffit = governingSoffit(wall, run, profile);
  const ceiling = soffit ? soffit.bottom : wall.height;
  return { box, ...fronts, B: box.front, T, top, crownZ, profile, moldings,
    crownKnown, topMoldKnown, crownPart, topMoldPart, tmPoints,
    crownPoints: partPoints(crownPart), soffit, ceiling, reaches: Math.abs(top - ceiling) <= 1 / 16 };
}

function crownDrawing(section) {
  const { box, B, T, F, faces, hasFronts, framed, rail, top, crownZ, profile, moldings,
    crownKnown, topMoldKnown, crownPart, topMoldPart, tmPoints, crownPoints, ceiling, soffit, reaches } = section;
  const Cf = crownPoints.maxX;
  const tmTop = tmPoints?.height ?? 0;
  const c1 = Cf + 0.75;
  const crownColumn = !topMoldPart || crownZ >= T + tmTop - 1e-6 ? c1 : c1 + 1.5;
  const maxX = crownColumn + (topMoldPart ? 1.5 : 0) + 0.75;
  const fTop = faces ? faces.z + faces.height : T;
  const yc = (Math.max(T + tmTop, crownZ) + top) / 2;
  const yt = (T + Math.min(T + tmTop, crownZ)) / 2;
  const unknown = !crownKnown ? crownPoints : topMoldPart && !topMoldKnown ? tmPoints : null;
  const vertical = (p1, p2, at, height) => ({ p1, p2, angle: 90, at: round6(at), text: formatInches(height) });
  return {
    kind: 'crown', title: 'Crown Detail',
    subtitle: crownKnown ? moldings.crown.profile.name.toUpperCase().slice(0, 60) : 'TBD',
    window: { minX: round6(B - 6), maxX: round6(maxX), minY: round6(T - (framed ? rail : 0) - 5),
      maxY: round6(top + 1.5) },
    parts: [crownPart, ...(topMoldPart ? [topMoldPart] : []),
      rectangle(box.back, B, box.z, T), rectangle(box.back, B, T - 0.75, T),
      ...(faces ? framed ? [rectangle(faces.back, F, T - rail, T),
        rectangle(faces.back, F, faces.z, T - rail - 1 / 16)]
        : [rectangle(faces.back, F, faces.z, fTop)] : []),
    ],
    lines: reaches ? [{ start: point(B - 6, ceiling), end: point(maxX, ceiling) }] : [],
    labels: [
      { text: 'CROWN', at: point(B - 1, yc), align: 'right',
        target: point(insideAt(crownPart.loop.points, yc), yc) },
      ...(topMoldPart ? [{ text: 'TOP MOLD', at: point(B - 1, yt), align: 'right',
        target: point(insideAt(topMoldPart.loop.points, yt), yt) }] : []),
      { text: 'CABINET TOP', at: point(B - 2.5, T - 2.5), align: 'right',
        target: point(B - 3.5, T - 0.375), leader: 'above' },
      ...(faces && framed ? [{ text: 'FACE FRAME', at: point(F + 0.5, T - rail - 2), align: 'left',
        target: point((faces.back + F) / 2, T - rail / 2) }] : []),
      ...(!framed || hasFronts ? faceLabels(section,
        point(F + 0.5, framed ? T - rail - 3.5 : T - 3),
        faces && point((faces.back + F) / 2, framed ? T - rail - 3 : T - 2.5)) : []),
      ...(reaches ? [{ text: soffit ? 'SOFFIT' : 'CEILING', at: point(B - 1, ceiling + 0.75),
        align: 'right', target: point(B - 0.5, ceiling) }] : []),
    ],
    dims: [
      ...(framed ? [vertical(point(F, T - rail), point(F, T), c1, rail)] : []),
      ...(topMoldPart ? [vertical(tmPoints.bottom, tmPoints.top, c1, tmTop)] : []),
      vertical(crownPoints.bottom, crownPoints.top, crownColumn,
        crownKnown ? profile.crownHeight : crownPoints.height),
      ...(topMoldPart ? [vertical(tmPoints.bottom, crownPoints.top, crownColumn + 1.5, top - T)] : []),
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

/** Distinct toe kick, furniture base and crown details, each kind in wall, side and run order (DT3). */
export function roomDetails(room, settings) {
  const toeKicks = new Map();
  const furnitureBases = new Map();
  const crowns = new Map();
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
      }
    }
  }
  return [
    ...[...toeKicks.values()].map((runs) => toeKickDrawing(representativeSection(runs))),
    ...[...furnitureBases.values()].map((runs) => furnitureBaseDrawing(representativeSection(runs))),
    ...[...crowns.values()].map((runs) => {
      const reaching = runs.filter(({ section }) => section.reaches);
      return crownDrawing(representativeSection(reaching.length ? reaching : runs));
    }),
  ];
}
