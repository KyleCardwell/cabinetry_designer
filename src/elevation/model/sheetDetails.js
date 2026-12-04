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

function toeKickSection(room, wall, run, settings) {
  const base = runBaseProfile(room, wall, run, settings);
  if (base.kind !== 'toe_kick') return null;
  const sections = runSections(room, wall, run, settings);
  const toe = sections.find(({ piece }) => piece === 'toe_kick');
  const box = sections.find(({ piece }) => piece === 'box');
  if (!toe || !box) return null;
  const hasFronts = [...runFaceLayouts(room, wall, run, settings).values()].some(({ faces }) =>
    faces.some(({ type }) => ['door', 'drawer_front', 'false_front'].includes(type)));
  const faces = hasFronts || runTFiller(run) ? sections.find(({ piece }) => piece === 'faces') : null;
  return { h: base.height, B: box.front, t: toe.front, s: box.front - toe.front,
    z: box.z, F: faces ? faces.front : box.front, box, faces, hasFronts };
}

function toeKickDrawing({ h, B, t, s, z, F, box, faces, hasFronts }, run) {
  return {
    kind: 'toe_kick',
    title: 'Toe Kick Detail',
    subtitle: `${formatInches(h)} TOE KICK - ${formatInches(s)} SETBACK`,
    window: { minX: round6(B - 6), maxX: round6(F + 1.5), minY: 0, maxY: round6(z + 5) },
    parts: [
      rectangle(t - 0.75, t, 0, h, 'grey'),
      rectangle(box.back, B, z, z + box.height),
      rectangle(box.back, B, z, z + 0.75),
      ...(faces ? [rectangle(faces.back, F, faces.z, faces.z + faces.height)] : []),
    ],
    lines: [{ start: point(B - 6, 0), end: point(F + 1.5, 0) }],
    labels: [
      { text: 'TOE KICK', at: point(t - 1.75, h / 2),
        align: 'right', target: point(t - 0.375, h / 2 + 0.5) },
      { text: 'CABINET BOTTOM', at: point(B - 2.5, z + 2.5),
        align: 'right', target: point(B - 3.5, z + 0.375), leader: 'below' },
      ...(faces ? [{ text: hasFronts ? (run._frame ? 'FACE FRAME' : 'CABINET DOOR') : 'T-FILLER',
        at: point(F + 0.5, z + 3), align: 'left', target: point((faces.back + F) / 2, z + 2.5) }] : []),
    ],
    dims: [
      { p1: point(t, h), p2: point(B, h), angle: 0, at: round6(h - 0.75), text: formatInches(s) },
      { p1: point(B, 0), p2: point(B, h), angle: 90, at: round6(F + 0.75), text: formatInches(h) },
    ],
  };
}

/** A run's toe kick section in inches, ready for the drawing sheet header (DT1). */
export function toeKickDetail(room, wall, run, settings) {
  const section = toeKickSection(room, wall, run, settings);
  return section ? toeKickDrawing(section, run) : null;
}

/** Distinct toe kick details in wall, side and run order (DT1). */
export function roomDetails(room, settings) {
  const groups = new Map();
  for (const wall of room.walls) {
    for (const side of WALL_SIDES) {
      const view = resolveWall(room, wall, side);
      for (const run of view.runs) {
        const section = toeKickSection(room, view, run, settings);
        if (!section) continue;
        const key = JSON.stringify([round6(section.h), round6(section.s), Boolean(run._frame)]);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key).push({ section, run });
      }
    }
  }
  return [...groups.values()].map((runs) => {
    const { section, run } = runs.find(({ section }) => section.hasFronts)
      ?? runs.find(({ run }) => !runTFiller(run)) ?? runs[0];
    return toeKickDrawing(section, run);
  });
}
