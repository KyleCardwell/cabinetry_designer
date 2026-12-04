import { DEFAULT_SETTINGS } from './constants.js';
import { frontDepth } from './corners.js';
import { runFaceLayouts } from './faceLayouts.js';
import { runBaseProfile } from './furnitureBase.js';
import { resolveWall } from './room.js';
import { runSections } from './runSections.js';
import { runTFiller } from './styles.js';
import { formatInches, round6 } from './units.js';
import { WALL_SIDES } from './wallSides.js';

const point = (x, y) => [round6(x), round6(y)];
const rectangle = (back, front, bottom, top, fill = 'none') => ({
  loop: { closed: true, points: [point(back, bottom), point(front, bottom),
    point(front, top), point(back, top)] },
  fill,
});

function baseSection(room, wall, run, settings) {
  const base = runBaseProfile(room, wall, run, settings);
  if (!['toe_kick', 'furniture_base'].includes(base.kind)) return null;
  const sections = runSections(room, wall, run, settings);
  const toe = sections.find(({ piece }) => piece === 'toe_kick');
  const box = sections.find(({ piece }) => piece === 'box');
  if (!box || (base.kind === 'toe_kick' && !toe)) return null;
  const hasFronts = [...runFaceLayouts(room, wall, run, settings).values()].some(({ faces }) =>
    faces.some(({ type }) => ['door', 'pair_door', 'drawer_front', 'false_front'].includes(type)));
  const faces = hasFronts || runTFiller(run) ? sections.find(({ piece }) => piece === 'faces') : null;
  const framed = Boolean(run._frame);
  const rail = { ...DEFAULT_SETTINGS.insetFrame, ...settings.insetFrame }.rail;
  const F = faces ? faces.front : box.front;
  const furniture = sections.find(({ piece }) => piece === 'furniture_base');
  const Bk = furniture ? furniture.back : F;
  const Bf = base.picked ? furniture.front : Bk + Math.max(base.proud, 0.75);
  return { base, h: base.height, B: box.front, t: toe?.front, s: toe && frontDepth(run, settings) - toe.front,
    z: box.z, F, box, faces, hasFronts, framed, rail, rt: box.z + rail, furniture, Bk, Bf };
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

function faceLabels({ z, F, faces, hasFronts, framed, rt }, at) {
  return faces ? (framed ? [
    { text: 'CABINET DOOR', at,
      align: 'left', target: point((faces.back + F) / 2, rt + 2) },
  ] : [{ text: hasFronts ? 'CABINET DOOR' : 'T-FILLER',
    at, align: 'left', target: point((faces.back + F) / 2, z + 2.5) }]) : [];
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

/** Distinct base details, toe kicks first, each kind in wall, side and run order (DT2). */
export function roomDetails(room, settings) {
  const toeKicks = new Map();
  const furnitureBases = new Map();
  for (const wall of room.walls) {
    for (const side of WALL_SIDES) {
      const view = resolveWall(room, wall, side);
      for (const run of view.runs) {
        const section = baseSection(room, view, run, settings);
        if (!section) continue;
        const { base, h, s, framed } = section;
        const groups = base.kind === 'toe_kick' ? toeKicks : furnitureBases;
        const key = JSON.stringify(base.kind === 'toe_kick' ? [round6(h), round6(s), framed]
          : ['furniture_base', base.picked ? base.picked.profile.id : null,
            round6(h), round6(base.proud), framed]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ section, run });
      }
    }
  }
  return [
    ...[...toeKicks.values()].map((runs) => toeKickDrawing(representativeSection(runs))),
    ...[...furnitureBases.values()].map((runs) => furnitureBaseDrawing(representativeSection(runs))),
  ];
}
