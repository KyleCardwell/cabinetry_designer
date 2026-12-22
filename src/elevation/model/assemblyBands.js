import { isAssembly, openBackSpans, regionFinished } from './assemblies.js';
import { assemblyTopSpans } from './assemblyRegions.js';
import { edgeLeaves, gridFromItems } from './grid.js';
import { resolveWall } from './room.js';
import { wallSideOf } from './wallSides.js';

const rooms = new WeakMap();
const bandRooms = new WeakSet();

/** The virtual top runs used by a split assembly's side and section drawings. */
export function assemblyBandContext(room, wall, run, settings) {
  if (!isAssembly(run) || run._bandOf) return null;
  const bands = bandRoom(room, settings);
  if (bands === room) return null;
  const view = resolveWall(bands, bands.walls.find(({ id }) => id === wall.id), wallSideOf(run));
  const spans = view.runs.filter(({ _bandOf }) => _bandOf === run.id);
  return spans.length ? { room: bands, wall: view, spans } : null;
}

/** A band-only room: virtual runs follow assembly top depths and open island backs. No sync. */
export function bandRoom(room, settings) {
  if (bandRooms.has(room)) return room;
  let cached = rooms.get(room);
  if (cached?.has(settings)) return cached.get(settings);
  const frozen = Object.isFrozen(room);
  const freeze = (value) => frozen ? Object.freeze(value) : value;
  const bandGrid = (id, depth) => {
    const grid = gridFromItems(id, [{ id: `${id}:region`, kind: 'canopy', width: null, depth }]);
    if (frozen) {
      grid.cols.forEach(freeze);
      grid.rows.forEach(freeze);
      grid.cells.forEach((cell) => { freeze(cell.node); freeze(cell); });
      freeze(grid.cols); freeze(grid.rows); freeze(grid.cells); freeze(grid);
    }
    return grid;
  };
  let split = false;
  const walls = (room.walls ?? []).map((wall) => {
    let changed = false;
    const runs = (wall.runs ?? []).flatMap((run) => {
      if (!isAssembly(run)) return [run];
      const spans = assemblyTopSpans(room, resolveWall(room, wall, wallSideOf(run)), run, settings);
      const topRegions = edgeLeaves(run.grid, 'top').filter(({ kind }) => kind !== 'void');
      const backSpans = topRegions.length && topRegions.every((leaf) => regionFinished(leaf, wall) === 'four')
        ? openBackSpans(wall, run) : [];
      if (spans.length < 2 && !backSpans.length) return [run];
      changed = split = true;
      const frontRuns = spans.length < 2 ? [run] : spans.map(({ x, width, topDepth }, index) => {
        const id = `${run.id}:top:${index + 1}`;
        return freeze({ ...run, id, _bandOf: run.id, x, width, grid: bandGrid(id, topDepth),
          anchors: freeze({ left: index === 0 ? run.anchors?.left : false,
            right: index === spans.length - 1 ? run.anchors?.right : false }) });
      });
      return [...frontRuns, ...backSpans.map(({ x, width }, index) => {
        const id = `${run.id}:back${index ? `:${index + 1}` : ''}`;
        return freeze({ ...run, id, _bandOf: run.id, x, width, grid: bandGrid(id, 0),
          wallSide: wallSideOf(run) === 'front' ? 'back' : 'front', outset: 0 - (run.outset ?? 0),
          anchors: freeze({ left: false, right: false }) });
      })];
    });
    return changed ? freeze({ ...wall, runs: freeze(runs) }) : wall;
  });
  const result = split ? freeze({ ...room, walls: freeze(walls) }) : room;
  if (split) bandRooms.add(result);
  if (!cached) rooms.set(room, cached = new WeakMap());
  cached.set(settings, result);
  return result;
}
