import { buildCacheFor, withBuildCache } from '../elevation/model/buildCache.js';
import { CABINET_TYPE_IDS } from '../elevation/model/constants.js';
import { cornerEnd } from '../elevation/model/cornerEnd.js';
import { listedTypeId as cabinetListedTypeId } from '../elevation/model/items/cabinetItems.js';
import { itemFacts } from '../elevation/model/items/itemFacts.js';
import { EPSILON } from '../elevation/model/items/shared.js';
import { resolveSink, sinkRoomKind } from '../elevation/model/sinks.js';

export function alphaSeries({ listedTypeId, onTallRun = false, hanging = false, height, depth }) {
  if (listedTypeId === CABINET_TYPE_IDS.UPPER) return 'W';
  if (listedTypeId === CABINET_TYPE_IDS.TALL) return 'T';
  if (onTallRun) return 'B';
  if (hanging) return 'H';
  if (depth < 22.5) return height <= 27.5 ? 'V' : 'E';
  return height <= 26 ? 'D' : 'B';
}

const doorLike = ({ type }) => ['door', 'pair_door', 'panel'].includes(type);
const drawerLike = ({ type }) => ['drawer_front', 'false_front'].includes(type);
const topEdge = ({ z, height }) => z + height;

function faceRows(faces) {
  const rows = [];
  const fronts = faces.filter((face) => doorLike(face) || drawerLike(face))
    .sort((a, b) => topEdge(b) - topEdge(a));
  for (const front of fronts) {
    const row = rows.find((row) => Math.abs(topEdge(row[0]) - topEdge(front)) <= EPSILON);
    if (row) row.push(front);
    else rows.push([front]);
  }
  return rows;
}

function sinkSuffix(faces, rows) {
  const falseFronts = (rows[0] ?? []).filter(({ type }) => type === 'false_front');
  if (!falseFronts.length) return 'SU';
  if (falseFronts.length > 1) return 'S2FF';
  const front = falseFronts[0];
  const drawers = faces.filter(({ type }) => type === 'drawer_front');
  const left = drawers.filter(({ x, width }) => x + width <= front.x + EPSILON).length;
  const right = drawers.filter(({ x }) => x >= front.x + front.width - EPSILON).length;
  if (!left && !right) return 'SFF';
  return `SFF/S${Math.max(left, right)}D${left >= right ? 'L' : 'R'}`;
}

function baseRowsSuffix(faces, rows, purpose) {
  const top = rows[0] ?? [];
  if (!top.length || top.some(doorLike)) return 'U';
  const topDrawers = top.filter(drawerLike).length;
  if (faces.some(doorLike)) return topDrawers > 1 ? '2TD' : 'TD';
  return `${rows.length}D${purpose === 'file' ? 'F' : ''}`
    + (rows.length > 1 && topDrawers > 1 ? '/2TD' : '');
}

/** Alpha's series and face suffix, using exposed fronts rather than hidden drawer/ROT boxes. */
export function alphaName({ series, faces = [], rollouts = 0, purpose, sinkMount,
  corner, blindSide, microwave = false }) {
  const cornerKind = typeof corner === 'object' && corner !== null ? corner.kind : corner;
  const blind = blindSide ? `/BC${blindSide === 'left' ? 'L' : 'R'}` : '';
  if (series === 'T') return `T${blind}`;
  if (series === 'W') return `W${cornerKind ? `/${cornerKind}C` : microwave ? 'M' : ''}${blind}`;
  const rows = faceRows(faces);
  const sink = purpose === 'sink';
  let suffix;
  if (cornerKind === 45) suffix = sink ? 'SFF/45C' : 'U/45C';
  else if (cornerKind === 90) suffix = 'U/90C';
  else if (sink) suffix = sinkSuffix(faces, rows);
  else if (microwave) suffix = 'MD';
  else suffix = baseRowsSuffix(faces, rows, purpose);
  const modifiers = [
    !sink && rollouts > 0 ? 'RO' : null,
    blind ? blind.slice(1) : null,
    sink && (sinkMount ?? 'undermount') === 'undermount' ? 'Apron' : null,
  ].filter(Boolean);
  return [`${series}${suffix}`, ...modifiers].join('/');
}

/** Gather exactly the resolved face, blind and interior data used by shipping cabinet notes. */
export function alphaNameFor(room, settings, part) {
  return withBuildCache(() => {
    const factsFor = buildCacheFor(room).byRoom('alphaNameFacts', room, settings,
      () => itemFacts(room, settings));
    const facts = factsFor(part);
    const { scene, leaf, run, wall, piece, interiorData } = facts;
    const layout = scene.faceLayouts.get(part.key);
    // Match cabinetItems.size: bottom scribe is included, and corners order by their legs.
    const height = part.height + facts.scribe().bottom;
    const rect = layout?.corner ? null : facts.rectangle();
    const depth = layout?.corner
      ? cornerEnd(room, wall, run, layout.corner.side, settings, scene.result).legB
      : rect.front - rect.back;
    const data = interiorData();
    const rollouts = [...(data.rollouts.get(part.key)?.values() ?? [])]
      .reduce((count, section) => count + section.rollouts.length, 0);
    const purpose = leaf?.purpose;
    const microwave = purpose !== 'sink' && [...(data.accessories.get(part.key)?.values() ?? [])]
      .flatMap(({ items }) => items).some(({ accessory }) => {
        const shape = settings.shapes?.find(({ id }) => id === accessory?.shapeId);
        return shape?.kind === 'appliance' && /microwave/i.test(shape.name);
      });
    const blind = scene.blind.entries.find(({ pieceId }) => pieceId === part.key);
    const sinkMount = purpose === 'sink'
      ? resolveSink(leaf.sink ?? {}, sinkRoomKind(room.name), part.width).mount : undefined;
    return alphaName({
      series: alphaSeries({ listedTypeId: cabinetListedTypeId(run, piece),
        onTallRun: run.cabinetTypeId === CABINET_TYPE_IDS.TALL,
        hanging: run.hanging === true, height, depth }),
      faces: layout?.faces ?? [], rollouts, purpose, sinkMount,
      corner: layout?.corner, blindSide: blind?.side, microwave,
    });
  }, room);
}
