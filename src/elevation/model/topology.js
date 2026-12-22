import { wallSideOf } from './wallSides.js';
import { openBackSpans } from './assemblies.js';

const AREA_EPSILON = 1e-6;
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

function otherEndpoint(endpoint) {
  return endpoint === 'start' ? 'end' : 'start';
}

function endpointPoint(wall, endpoint) {
  return endpoint === 'start'
    ? { x: wall.x1, y: wall.y1 }
    : { x: wall.x2, y: wall.y2 };
}

function validConnection(wall, endpoint, wallById) {
  const connection = wall.connections?.[endpoint];
  return connection && wallById.has(connection.wallId) ? connection : null;
}

/**
 * Split a room's walls into ordered path and cycle traversals.
 *
 * @param {object} room
 * @returns {Array<{kind:'path'|'cycle',walls:Array<{wallId:string,from:'start'|'end',to:'start'|'end'}>}>}
 */
export function wallComponents(room) {
  const walls = room?.walls ?? [];
  const wallById = new Map(walls.map((wall) => [wall.id, wall]));
  const wallIndex = new Map(walls.map((wall, index) => [wall.id, index]));
  const seen = new Set();
  const components = [];

  for (const seed of walls) {
    if (seen.has(seed.id)) continue;

    const memberIds = new Set();
    const pending = [seed.id];
    while (pending.length > 0) {
      const wallId = pending.pop();
      if (memberIds.has(wallId)) continue;
      memberIds.add(wallId);
      const wall = wallById.get(wallId);
      for (const endpoint of ['start', 'end']) {
        const connection = validConnection(wall, endpoint, wallById);
        if (connection && !memberIds.has(connection.wallId)) pending.push(connection.wallId);
      }
    }

    const members = walls.filter((wall) => memberIds.has(wall.id));
    const degree = (wall) => ['start', 'end'].reduce(
      (count, endpoint) => count + (validConnection(wall, endpoint, wallById) ? 1 : 0),
      0,
    );
    const cycle = members.length > 1 && members.every((wall) => degree(wall) === 2);
    const startWall = cycle
      ? members[0]
      : members.find((wall) => degree(wall) < 2) ?? members[0];
    let from = 'start';
    if (!cycle && members.length > 1) {
      from = validConnection(startWall, 'start', wallById) ? 'end' : 'start';
    }

    const traversal = [];
    let wall = startWall;
    while (wall && !seen.has(wall.id)) {
      const to = otherEndpoint(from);
      traversal.push({ wallId: wall.id, from, to });
      seen.add(wall.id);
      const connection = validConnection(wall, to, wallById);
      if (!connection || seen.has(connection.wallId)) break;
      wall = wallById.get(connection.wallId);
      from = connection.endpoint;
    }

    // Valid elevation rooms cannot branch, but retain every wall if malformed
    // one-sided connection data is encountered while loading old local data.
    for (const member of members) {
      if (seen.has(member.id)) continue;
      traversal.push({ wallId: member.id, from: 'start', to: 'end' });
      seen.add(member.id);
    }

    components.push({ kind: cycle ? 'cycle' : 'path', walls: traversal });
  }

  return components.sort((a, b) => {
    const aIndex = Math.min(...a.walls.map((entry) => wallIndex.get(entry.wallId)));
    const bIndex = Math.min(...b.walls.map((entry) => wallIndex.get(entry.wallId)));
    return aIndex - bIndex;
  });
}

/**
 * Return +1 for a non-negative chain area and -1 for a clockwise-negative chain.
 *
 * @param {object} room
 * @param {{kind:string,walls:Array<object>}} component
 * @returns {1|-1}
 */
export function chainOrientation(room, component) {
  const wallById = new Map((room?.walls ?? []).map((wall) => [wall.id, wall]));
  if (!component?.walls?.length) return 1;
  const first = component.walls[0];
  const firstWall = wallById.get(first.wallId);
  if (!firstWall) return 1;
  const vertices = [endpointPoint(firstWall, first.from)];
  for (const entry of component.walls) {
    const wall = wallById.get(entry.wallId);
    if (wall) vertices.push(endpointPoint(wall, entry.to));
  }
  if (component.kind === 'cycle' && vertices.length > 1) vertices.pop();
  if (vertices.length < 3) return 1;

  let twiceArea = 0;
  for (let index = 0; index < vertices.length; index += 1) {
    const current = vertices[index];
    const next = vertices[(index + 1) % vertices.length];
    twiceArea += current.x * next.y - next.x * current.y;
  }
  return twiceArea / 2 >= -AREA_EPSILON ? 1 : -1;
}

/**
 * Return a component's wall ids in elevation left-to-right chain order.
 * Cycles start at the room's chosen first wall, else the previously earliest wall.
 *
 * @param {object} room
 * @param {{kind:'path'|'cycle',walls:Array<object>}} component
 * @param {string[]} previousOrder
 * @returns {string[]}
 */
function chainOrder(room, component, previousOrder = []) {
  const orientation = chainOrientation(room, component);
  let ordered = component.walls.map((entry) => entry.wallId);
  if (orientation < 0) ordered = ordered.reverse();
  if (component.kind !== 'cycle' || ordered.length === 0) return ordered;

  const firstIndex = ordered.indexOf(room.firstWallId);
  if (firstIndex !== -1) return [...ordered.slice(firstIndex), ...ordered.slice(0, firstIndex)];

  const previousIndex = new Map(previousOrder.map((wallId, index) => [wallId, index]));
  const roomIndex = new Map((room?.walls ?? []).map((wall, index) => [wall.id, index]));
  const startId = ordered.reduce((best, wallId) => {
    if (best === null) return wallId;
    const bestPrevious = previousIndex.get(best) ?? Number.POSITIVE_INFINITY;
    const nextPrevious = previousIndex.get(wallId) ?? Number.POSITIVE_INFINITY;
    if (nextPrevious !== bestPrevious) return nextPrevious < bestPrevious ? wallId : best;
    return (roomIndex.get(wallId) ?? Number.POSITIVE_INFINITY)
      < (roomIndex.get(best) ?? Number.POSITIVE_INFINITY) ? wallId : best;
  }, null);
  const startIndex = ordered.indexOf(startId);
  return [...ordered.slice(startIndex), ...ordered.slice(0, startIndex)];
}

/**
 * Compute stable room-wide wall order from chain geometry and previous ordering.
 *
 * @param {object} room
 * @param {string[]} previousOrder
 * @returns {string[]}
 */
export function computeWallOrder(room, previousOrder = []) {
  const previousIndex = new Map(previousOrder.map((wallId, index) => [wallId, index]));
  const roomIndex = new Map((room?.walls ?? []).map((wall, index) => [wall.id, index]));
  return wallComponents(room)
    .map((component) => ({
      component,
      first: component.walls.some(({ wallId }) => wallId === room.firstWallId) ? 0 : 1,
      previous: Math.min(...component.walls.map(
        ({ wallId }) => previousIndex.get(wallId) ?? Number.POSITIVE_INFINITY,
      )),
      room: Math.min(...component.walls.map(
        ({ wallId }) => roomIndex.get(wallId) ?? Number.POSITIVE_INFINITY,
      )),
    }))
    .sort((a, b) => a.first - b.first || a.previous - b.previous || a.room - b.room)
    .flatMap(({ component }) => chainOrder(room, component, previousOrder));
}

/** Return why a wall cannot be made Wall 1, or null when allowed. */
export function firstWallBlocker(room, wallId) {
  const taken = (room?.walls ?? []).find((wall) => wall.id !== wallId && wall.numberOverride === 1);
  if (taken) return { code: 'number-taken', wallId: taken.id };

  const component = wallComponents(room).find((candidate) => (
    candidate.walls.some((entry) => entry.wallId === wallId)
  ));
  if (component?.kind === 'path' && component.walls.length > 1) {
    const [firstId] = chainOrder(room, component);
    if (wallId !== firstId) return { code: 'open-chain', wallId: firstId };
  }
  return null;
}

/** Return the displayed number for every wall id. */
export function wallNumbers(room) {
  const walls = room?.walls ?? [];
  const wallById = new Map(walls.map((wall) => [wall.id, wall]));
  const numbers = new Map();
  const taken = new Set();
  for (const wall of walls) {
    if (Number.isInteger(wall.numberOverride) && wall.numberOverride > 0) {
      numbers.set(wall.id, wall.numberOverride);
      taken.add(wall.numberOverride);
    }
  }

  const orderedIds = [
    ...(room?.wallOrder ?? []),
    ...walls.map((wall) => wall.id),
  ].filter((wallId, index, ids) => wallById.has(wallId) && ids.indexOf(wallId) === index);
  let nextNumber = 1;
  for (const wallId of orderedIds) {
    if (numbers.has(wallId)) continue;
    while (taken.has(nextNumber)) nextNumber += 1;
    numbers.set(wallId, nextNumber);
    taken.add(nextNumber);
    nextNumber += 1;
  }
  return numbers;
}

/** Convert a 1-based index to spreadsheet-style letters: 1 -> A, 26 -> Z, 27 -> AA. */
export function indexToLetters(n) {
  let value = n;
  let result = '';
  while (value > 0) {
    result = LETTERS[(value - 1) % 26] + result;
    value = Math.floor((value - 1) / 26);
  }
  return result;
}

/** Return the map key for one side of a wall's elevation. */
export function elevationKey(wallId, side) {
  return side === 'back' ? `${wallId}:back` : wallId;
}

/** A wall counts as "with cabinets" for elevation lettering on the requested side. */
export function wallHasCabinets(wall, side = 'front') {
  const source = wall?.sideSource ?? wall;
  return (source?.runs ?? []).some((run) => wallSideOf(run) === side || openBackSpans(source, run).length > 0);
}

/** Every face's elevation key in lettering order: each wall's front in wall order, then each back. */
function letteringOrder(room) {
  const walls = room?.walls ?? [];
  const wallById = new Map(walls.map((wall) => [wall.id, wall]));
  const orderedIds = [
    ...(room?.wallOrder ?? []),
    ...walls.map((wall) => wall.id),
  ].filter((wallId, index, ids) => wallById.has(wallId) && ids.indexOf(wallId) === index);
  return [...orderedIds, ...orderedIds.map((wallId) => elevationKey(wallId, 'back'))];
}

/** A face key's wall id and side. */
export function faceKeyParts(key) {
  const back = key.endsWith(':back');
  return { wallId: back ? key.slice(0, -':back'.length) : key, side: back ? 'back' : 'front' };
}

/**
 * The room's combined elevations that are on (Kyle 2026-10-16): each { id, faces }, its faces as elevation
 * keys in lettering order, so the first leads (it takes the letter and the plan marker). A face belongs to
 * the first group that claims it; a group needs two faces that still exist.
 */
export function combinedGroups(room) {
  const rank = new Map(letteringOrder(room).map((key, index) => [key, index]));
  const claimed = new Set();
  return (room?.combinedElevations ?? []).filter((group) => group.on).flatMap((group) => {
    const faces = [...new Set(group.faces)]
      .filter((key) => rank.has(key) && !claimed.has(key))
      .sort((one, two) => rank.get(one) - rank.get(two));
    if (faces.length < 2) return [];
    for (const key of faces) claimed.add(key);
    return [{ id: group.id, faces }];
  });
}

/** The key that letters a face: its combined elevation's lead, or the face itself. */
export function elevationLeadKey(room, key) {
  return combinedGroups(room).find((group) => group.faces.includes(key))?.faces[0] ?? key;
}

/** The returns view for an elevation, shared by every face of an enabled combined view. */
export function returnsView(room, key) {
  return room?.elevationOptions?.[elevationLeadKey(room, key)]?.returns === 'end' ? 'end' : 'section';
}

/**
 * Return the elevation letter for every face that has cabinets or wall items (a front can be forced in), fronts in wall
 * order, then backs. A combined elevation takes one letter, at its lead, when any of its faces would.
 */
export function elevationLetters(room) {
  const wallById = new Map((room?.walls ?? []).map((wall) => [wall.id, wall]));
  const qualifies = (key) => {
    const { wallId, side } = faceKeyParts(key);
    const wall = wallById.get(wallId);
    return wallHasCabinets(wall, side)
      || (wall?.items ?? []).some((item) => wallSideOf(item) === side)
      || (side === 'front' && Boolean(wall?.elevationForced));
  };
  const groupOf = new Map(combinedGroups(room).flatMap((group) => group.faces.map((key) => [key, group])));
  const letters = new Map();
  let next = 1;
  for (const key of letteringOrder(room)) {
    const group = groupOf.get(key);
    if (group ? key !== group.faces[0] || !group.faces.some(qualifies) : !qualifies(key)) continue;
    letters.set(key, indexToLetters(next));
    next += 1;
  }
  return letters;
}

/**
 * The face the elevation view opens to when no wall is picked: elevation A when the room has one,
 * else wall 1's front. Null for a room without walls.
 */
export function defaultElevationFace(room) {
  const [firstKey] = elevationLetters(room).keys();
  if (firstKey) return faceKeyParts(firstKey);
  const numbers = [...wallNumbers(room)].sort((one, two) => one[1] - two[1]);
  return numbers.length ? { wallId: numbers[0][0], side: 'front' } : null;
}

/** "Elevation A", or null when the wall has no letter. */
export function elevationLabel(room, wallOrView) {
  const key = elevationLeadKey(room, elevationKey(wallOrView.id, wallOrView.side ?? 'front'));
  const letter = elevationLetters(room).get(key);
  return letter ? `Elevation ${letter}` : null;
}

/** Return warnings for duplicate explicit wall-number overrides. */
export function wallNumberWarnings(room) {
  const byNumber = new Map();
  for (const wall of room?.walls ?? []) {
    if (!Number.isInteger(wall.numberOverride) || wall.numberOverride < 1) continue;
    const wallIds = byNumber.get(wall.numberOverride) ?? [];
    wallIds.push(wall.id);
    byNumber.set(wall.numberOverride, wallIds);
  }
  return [...byNumber.values()]
    .filter((wallIds) => wallIds.length > 1)
    .map((wallIds) => ({ code: 'duplicate-wall-number', wallIds }));
}

/** Return a numbered wall label, optionally followed by its custom name. */
export function wallLabel(room, wall) {
  const number = wallNumbers(room).get(wall.id)
    ?? Math.max(1, (room?.walls ?? []).findIndex((candidate) => candidate.id === wall.id) + 1);
  return wall.name ? `Wall ${number} · ${wall.name}` : `Wall ${number}`;
}

/** Return the adjacent wall id in room order, wrapping at either end. */
export function nextWallId(room, activeWallId, direction) {
  const wallIds = (room?.wallOrder ?? []).filter((wallId) => (
    room?.walls?.some((wall) => wall.id === wallId)
  ));
  if (wallIds.length === 0) return null;
  if (wallIds.length === 1) return wallIds[0];
  const currentIndex = wallIds.indexOf(activeWallId);
  if (currentIndex === -1) return wallIds[0];
  const step = direction === 'previous' || direction === 'left' || direction < 0 ? -1 : 1;
  return wallIds[(currentIndex + step + wallIds.length) % wallIds.length];
}
