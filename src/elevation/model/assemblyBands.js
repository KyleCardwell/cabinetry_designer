import { isAssembly } from './assemblies.js';
import { assemblyTopSpans } from './assemblyRegions.js';
import { gridFromItems } from './grid.js';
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

/** A band-only room: each distinct assembly top depth behaves as a neighboring run. No sync. */
export function bandRoom(room, settings) {
  if (bandRooms.has(room)) return room;
  let cached = rooms.get(room);
  if (cached?.has(settings)) return cached.get(settings);
  const frozen = Object.isFrozen(room);
  const freeze = (value) => frozen ? Object.freeze(value) : value;
  let split = false;
  const walls = (room.walls ?? []).map((wall) => {
    let changed = false;
    const runs = (wall.runs ?? []).flatMap((run) => {
      if (!isAssembly(run)) return [run];
      const spans = assemblyTopSpans(room, resolveWall(room, wall, wallSideOf(run)), run, settings);
      if (spans.length < 2) return [run];
      changed = split = true;
      return spans.map(({ x, width, topDepth }, index) => {
        const id = `${run.id}:top:${index + 1}`;
        const grid = gridFromItems(id, [{ id: `${id}:region`, kind: 'canopy', width: null, depth: topDepth }]);
        if (frozen) {
          grid.cols.forEach(freeze);
          grid.rows.forEach(freeze);
          grid.cells.forEach((cell) => { freeze(cell.node); freeze(cell); });
          freeze(grid.cols); freeze(grid.rows); freeze(grid.cells); freeze(grid);
        }
        return freeze({ ...run, id, _bandOf: run.id, x, width, grid,
          anchors: freeze({ left: index === 0 ? run.anchors?.left : false,
            right: index === spans.length - 1 ? run.anchors?.right : false }) });
      });
    });
    return changed ? freeze({ ...wall, runs: freeze(runs) }) : wall;
  });
  const result = split ? freeze({ ...room, walls: freeze(walls) }) : room;
  if (split) bandRooms.add(result);
  if (!cached) rooms.set(room, cached = new WeakMap());
  cached.set(settings, result);
  return result;
}
