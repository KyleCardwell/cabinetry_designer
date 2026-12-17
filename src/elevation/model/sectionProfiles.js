import { round6 } from './units.js';

function isPlainObject(value) {
  if (value === null || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/** Allowed own keys, with every required key present. */
function hasKeys(value, allowed, required = allowed) {
  return isPlainObject(value)
    && Reflect.ownKeys(value).every((key) => allowed.includes(key))
    && required.every((key) => Object.hasOwn(value, key));
}

const isNonEmptyString = (value) => typeof value === 'string' && value.length > 0;
const isCoordinate = (value) => Array.isArray(value) && value.length === 2
  && Number.isFinite(value[0]) && Number.isFinite(value[1]);
const RADIUS_TOLERANCE = 1 / 256;
const EPS = 1e-6;

function isSegment(segment, points) {
  if (!isPlainObject(segment)) return false;
  const keys = segment.type === 'line' ? ['type', 'from', 'to']
    : ['type', 'from', 'to', 'center', 'ccw'];
  if (!hasKeys(segment, keys)
    || !isNonEmptyString(segment.from) || !isNonEmptyString(segment.to)
    || !Object.hasOwn(points, segment.from) || !Object.hasOwn(points, segment.to)
    || segment.from === segment.to) return false;
  if (segment.type === 'line') return true;
  if (segment.type !== 'arc' || !isCoordinate(segment.center)
    || typeof segment.ccw !== 'boolean') return false;
  const [cx, cy] = segment.center;
  const [fx, fy] = points[segment.from];
  const [tx, ty] = points[segment.to];
  const radius = Math.hypot(fx - cx, fy - cy);
  const endRadius = Math.hypot(tx - cx, ty - cy);
  return radius > RADIUS_TOLERANCE
    && Math.abs(radius - endRadius) <= RADIUS_TOLERANCE;
}

/** SPEC-47 geometry uses named inch points and chained line or arc loops; drafts may be empty. */
export function isProfileGeometry(geometry, { draft = false } = {}) {
  if (!hasKeys(geometry, ['units', 'points', 'loops']) || geometry.units !== 'in'
    || !isPlainObject(geometry.points)) return false;
  const pointIds = Reflect.ownKeys(geometry.points);
  if ((!draft && pointIds.length < 2)
    || !pointIds.every((id) => isNonEmptyString(id) && isCoordinate(geometry.points[id]))
    || !Array.isArray(geometry.loops) || (!draft && geometry.loops.length === 0)) return false;
  const loopIds = new Set();
  for (const loop of geometry.loops) {
    if (!hasKeys(loop, ['id', 'closed', 'segs']) || !isNonEmptyString(loop.id)
      || loopIds.has(loop.id) || typeof loop.closed !== 'boolean'
      || !Array.isArray(loop.segs) || loop.segs.length === 0) return false;
    loopIds.add(loop.id);
    let previousTo;
    let hasArc = false;
    for (const segment of loop.segs) {
      if (!isSegment(segment, geometry.points)
        || (previousTo !== undefined && segment.from !== previousTo)) return false;
      previousTo = segment.to;
      hasArc ||= segment.type === 'arc';
    }
    const closes = previousTo === loop.segs[0].from;
    if (loop.closed !== closes
      || (loop.closed && loop.segs.length < (hasArc ? 2 : 3))) return false;
  }
  return true;
}

function isPointList(list, points) {
  return Array.isArray(list) && new Set(list).size === list.length
    && Array.from(list).every((id) => isNonEmptyString(id) && Object.hasOwn(points, id));
}

/** SPEC-47 section profiles validate metadata, geometry and drawn point references (SPEC-48.2: no pins). */
export function isSectionProfile(profile, { draft = false } = {}) {
  if (!hasKeys(profile, [
    'id', 'name', 'kind', 'geometry', 'drawnPoints', 'version', 'archived', 'stretch', 'topGap',
  ], ['id', 'name', 'kind', 'geometry', 'drawnPoints', 'version', 'archived']) || !isNonEmptyString(profile.id)
    || !isNonEmptyString(profile.name) || profile.name !== profile.name.trim()
    || !isProfileKind(profile.kind)
    || !isProfileGeometry(profile.geometry, { draft })
    || !hasKeys(profile.drawnPoints, ['elevation', 'plan'], ['elevation'])
    || !Number.isInteger(profile.version) || profile.version < 1
    || typeof profile.archived !== 'boolean'
    || (Object.hasOwn(profile, 'topGap')
      && (profile.kind !== 'base_cutout' || !Number.isFinite(profile.topGap) || profile.topGap <= 0))
    || (Object.hasOwn(profile, 'stretch')
      && (!hasKeys(profile.stretch, ['y']) || (draft
        ? !Number.isFinite(profile.stretch.y) : !isStretchLine(profile, profile.stretch.y))))) return false;
  const points = profile.geometry.points;
  return isPointList(profile.drawnPoints.elevation, points)
    && (!Object.hasOwn(profile.drawnPoints, 'plan') || isPointList(profile.drawnPoints.plan, points));
}

export const isSectionProfileDraft = (profile) => isSectionProfile(profile, { draft: true });

/** SPEC-47 section profile libraries contain valid profiles with unique ids. */
export function isSectionProfileList(list) {
  if (!Array.isArray(list)) return false;
  const ids = new Set();
  for (const profile of list) {
    if (!isSectionProfile(profile) || ids.has(profile.id)) return false;
    ids.add(profile.id);
  }
  return true;
}

/** SPEC-48.1.1 slots take one profile kind. */
export const PROFILE_SLOTS = {
  door_outside: 'door_outside',
  door_inside: 'door_inside',
  door_panel: 'door_panel',
  door_applied: 'applied_molding',
  slab_applied: 'applied_molding',
  crown: 'crown',
  top_mold: 'top_mold',
  furniture_base: 'furniture_base',
  toe_kick: 'toe_kick',
  nosing: 'nosing',
};

/** A profile fits a slot of its own kind (SPEC-48.2). */
export function profileFitsSlot(profile, slot) {
  return Object.hasOwn(PROFILE_SLOTS, slot)
    && profile.kind === PROFILE_SLOTS[slot];
}

const DOOR_SLOT_KINDS = {
  outside: 'door_outside',
  inside: 'door_inside',
  panel: 'door_panel',
  applied: 'applied_molding',
};

/** SPEC-48.3 the profile kind a door style slot takes. */
export function doorProfileSlotKind(slot) {
  return typeof slot === 'string' && Object.hasOwn(DOOR_SLOT_KINDS, slot) ? DOOR_SLOT_KINDS[slot] : null;
}

/** What a door style slot can pick: its design's default name, its kind's live profiles, then a pick that no longer fits. */
export function doorProfileChoices(profiles, slot, pickedId, design) {
  const kind = doorProfileSlotKind(slot);
  if (kind === null) return [];
  const defaultName = slot === 'applied' ? 'None'
    : design?.profileNames?.[slot === 'panel' ? 'flatPanel' : slot] ?? (slot === 'panel' ? 'Flat' : 'Square');
  const choices = [
    { id: null, name: defaultName, note: null },
    ...profiles.filter((profile) => profile.kind === kind && !profile.archived)
      .map(({ id, name }) => ({ id, name, note: null })),
  ];
  if (isNonEmptyString(pickedId) && !choices.some(({ id }) => id === pickedId)) {
    const picked = profiles.find(({ id }) => id === pickedId);
    choices.push(picked
      ? { id: picked.id, name: picked.name, note: picked.kind !== kind ? 'wrong kind' : 'archived' }
      : { id: pickedId, name: 'Missing profile', note: 'missing' });
  }
  return choices;
}

const PROFILE_LINE_LABELS = { outside: 'Outside edge', inside: 'Inside profile', panel: 'Panel', applied: 'Applied molding' };

/** One line per slot the design uses, naming the picked profile or the design's default; problem = the pick no longer fits. */
export function doorStyleProfileLines(style, design, profiles) {
  return Object.keys(PROFILE_LINE_LABELS).filter((slot) => design?.slots.includes(slot)).flatMap((slot) => {
    const picks = slot === 'applied' ? (style.appliedMoldings ?? []).map(({ profileId }) => profileId)
      : [style.profiles?.[slot] ?? null];
    return picks.map((pickedId, index) => {
      const choice = doorProfileChoices(profiles, slot, pickedId, design).find(({ id }) => id === pickedId);
      let name = choice.name;
      if (pickedId === null && slot === 'applied') name = 'Plain line';
      if (pickedId === null && slot === 'panel' && style.panel.type === 'raised') name = 'Raised';
      const problem = ['missing', 'wrong kind'].includes(choice.note);
      return {
        key: `${slot}${index}`,
        label: PROFILE_LINE_LABELS[slot],
        name: choice.note === 'wrong kind' ? `${name} (wrong kind)` : name,
        problem,
      };
    });
  });
}

const FULL_TURN = 2 * Math.PI;

function positiveAngle(angle) {
  const remainder = angle % FULL_TURN;
  return remainder < 0 ? remainder + FULL_TURN : remainder;
}

export function arcMeasure(segment, points) {
  const [cx, cy] = segment.center;
  const [fx, fy] = points[segment.from];
  const [tx, ty] = points[segment.to];
  const start = Math.atan2(fy - cy, fx - cx);
  const end = Math.atan2(ty - cy, tx - cx);
  const direction = segment.ccw ? 1 : -1;
  return {
    radius: Math.hypot(fx - cx, fy - cy),
    start,
    direction,
    sweep: positiveAngle(direction * (end - start)),
  };
}

/** SPEC-47 bounds include every named point and axis extremes inside arc sweeps. */
export function sectionProfileBounds(profile) {
  const { points, loops } = profile.geometry;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  const include = ([x, y]) => {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  };
  Object.values(points).forEach(include);
  for (const loop of loops) {
    for (const segment of loop.segs) {
      if (segment.type !== 'arc') continue;
      const { radius, start, direction, sweep } = arcMeasure(segment, points);
      const [cx, cy] = segment.center;
      const extremes = [
        [0, [cx + radius, cy]],
        [Math.PI / 2, [cx, cy + radius]],
        [Math.PI, [cx - radius, cy]],
        [3 * Math.PI / 2, [cx, cy - radius]],
      ];
      for (const [angle, point] of extremes) {
        const distance = positiveAngle(direction * (angle - start));
        if (distance > 0 && distance < sweep) include(point);
      }
    }
  }
  return { minX, minY, maxX, maxY };
}

/** Door and furniture base profiles stretch down; top mold stretches up. */
export function canStretch(kind) {
  return isProfileKind(kind) && (PROFILE_KINDS[kind].axes === 'door'
    || kind === 'top_mold' || kind === 'furniture_base');
}

function stretchRange(profile, y) {
  const { minY, maxY } = sectionProfileBounds(profile);
  return minY + EPS < y && y < (profile.kind === 'top_mold' ? maxY : 0) - EPS;
}

/** A stretch line sits inside the profile and touches or crosses no arc. */
export function isStretchLine(profile, y) {
  if (!Number.isFinite(y) || !canStretch(profile?.kind)
    || !isProfileGeometry(profile.geometry)) return false;
  if (!stretchRange(profile, y)) return false;
  const { points, loops } = profile.geometry;
  return loops.every((loop) => loop.segs.every((segment) => {
    if (segment.type !== 'arc') return true;
    const bounds = sectionProfileBounds({ geometry: {
      points: { [segment.from]: points[segment.from], [segment.to]: points[segment.to] },
      loops: [{ segs: [segment] }],
    } });
    return bounds.maxY < y - EPS || bounds.minY > y + EPS;
  }));
}

/** SPEC-50.1.1 report a draft stretch line's save-time problem. */
export function stretchLineProblem(profile) {
  if (!Object.hasOwn(profile, 'stretch') || isStretchLine(profile, profile.stretch.y)) return null;
  const y = profile.stretch.y;
  return canStretch(profile.kind) && stretchRange(profile, y) ? 'arc' : 'range';
}

/** Choose the valid sixteenth nearest half depth/height, preferring the deeper/taller tie. */
export function defaultStretchY(profile) {
  if (!canStretch(profile?.kind)) return null;
  const { minY, maxY } = sectionProfileBounds(profile);
  const up = profile.kind === 'top_mold';
  const halfDepth = (up ? maxY : minY) / 2;
  let best = null;
  let distance = Infinity;
  const start = up ? Math.ceil(maxY * 16) - 1 : Math.floor(minY * 16) + 1;
  const end = up ? minY * 16 : 0;
  for (let tick = start; up ? tick > end : tick < end; tick += up ? -1 : 1) {
    const y = tick / 16;
    const nextDistance = Math.abs(y - halfDepth);
    if (nextDistance < distance && isStretchLine(profile, y)) {
      best = y;
      distance = nextDistance;
    }
  }
  return best ?? round6(Math.round(halfDepth * 16) / 16);
}

/** Plain deep copy of SPEC-47 geometry that also works on Immer drafts. */
function cloneProfileGeometry(geometry) {
  return {
    ...geometry,
    points: Object.fromEntries(Object.entries(geometry.points).map(([id, [x, y]]) => [id, [x, y]])),
    loops: geometry.loops.map((loop) => ({
      ...loop,
      segs: loop.segs.map((segment) => (segment.center
        ? { ...segment, center: [segment.center[0], segment.center[1]] }
        : { ...segment })),
    })),
  };
}

/** Move points and arc centers on the stretchable side to the target depth/height. */
export function stretchProfileGeometry(profile, targetY) {
  if (!canStretch(profile.kind) || !Object.hasOwn(profile, 'stretch')) return profile.geometry;
  const y = profile.stretch.y;
  const up = profile.kind === 'top_mold';
  if (!Number.isFinite(targetY) || (up ? targetY <= y + EPS : targetY >= y - EPS)) return null;
  const bounds = sectionProfileBounds(profile);
  const delta = targetY - (up ? bounds.maxY : bounds.minY);
  const moves = (point) => up ? point[1] > y + EPS : point[1] < y - EPS;
  const move = ([x, py]) => [round6(x), round6(py + delta)];
  // Copy by hand: inside reducers `profile` is an Immer draft (a Proxy), which structuredClone rejects.
  const geometry = cloneProfileGeometry(profile.geometry);
  for (const [id, point] of Object.entries(profile.geometry.points)) {
    if (moves(point)) geometry.points[id] = move(point);
  }
  for (const loop of geometry.loops) {
    for (const segment of loop.segs) {
      if (segment.type === 'arc'
        && moves(profile.geometry.points[segment.from]) && moves(profile.geometry.points[segment.to])) {
        segment.center = move(segment.center);
      }
    }
  }
  return geometry;
}

function svgNumber(value) {
  return String(Number(value.toFixed(4)));
}

/** SPEC-47 thumbnail paths flip y and round coordinates and radii to four decimals. */
export function sectionProfileSvgPath(profile) {
  const { points, loops } = profile.geometry;
  const coordinates = ([x, y]) => [svgNumber(x), svgNumber(-y)];
  return loops.map((loop) => {
    const tokens = ['M', ...coordinates(points[loop.segs[0].from])];
    for (const segment of loop.segs) {
      if (segment.type === 'arc') {
        const { radius, sweep } = arcMeasure(segment, points);
        const r = svgNumber(radius);
        tokens.push('A', r, r, '0', sweep > Math.PI ? '1' : '0', segment.ccw ? '0' : '1');
      } else {
        tokens.push('L');
      }
      tokens.push(...coordinates(points[segment.to]));
    }
    if (loop.closed) tokens.push('Z');
    return tokens.join(' ');
  }).join(' ');
}

/** SPEC-47 creates a square or independent copy with the first unused name; SPEC-48.3 a new square can start as a kind. */
export function newSectionProfile(profiles, id, base = null, kind = 'other') {
  const names = new Set(profiles.map((profile) => profile.name.toLowerCase()));
  const k = base ? base.kind : (isProfileKind(kind) ? kind : 'other');
  const initialName = base ? `${base.name} copy` : k === 'other' ? 'New profile' : `New ${PROFILE_KINDS[k].label.toLowerCase()}`;
  let name = initialName;
  let number = 2;
  while (names.has(name.toLowerCase())) {
    name = `${initialName} ${number}`;
    number += 1;
  }
  const profile = base ? structuredClone(base) : {
    kind: k,
    geometry: {
      units: 'in',
      points: { p1: [0, 0], p2: [0.75, 0], p3: [0.75, -0.75], p4: [0, -0.75] },
      loops: [{
        id: 'L1',
        closed: true,
        segs: [
          { type: 'line', from: 'p1', to: 'p2' },
          { type: 'line', from: 'p2', to: 'p3' },
          { type: 'line', from: 'p3', to: 'p4' },
          { type: 'line', from: 'p4', to: 'p1' },
        ],
      }],
    },
    drawnPoints: { elevation: [] },
  };
  return { ...profile, id, name, version: 1, archived: false };
}

/** SPEC-47 filters library profiles by name, kind and archive status in list order. */
export function filterSectionProfiles(profiles, { search = '', kind = null, showArchived = false } = {}) {
  const query = search.trim().toLowerCase();
  return profiles.filter((profile) => (showArchived || !profile.archived)
    && profile.name.toLowerCase().includes(query)
    && (kind === null || profile.kind === kind));
}

/** SPEC-47 exports the entire library in a versioned profiles file. */
export function profileFile(profiles) {
  return { kind: 'section-profiles', version: 1, profiles };
}

/** SPEC-47 parses the file envelope without validating entries or throwing. */
export function parseProfileFile(text) {
  try {
    const file = JSON.parse(text);
    return file?.kind === 'section-profiles' && file.version === 1 && Array.isArray(file.profiles)
      ? file.profiles.map(migrateSectionProfile) : null;
  } catch {
    return null;
  }
}

/** SPEC-47 merges valid entries by id, replacing in place and appending new ids. */
export function mergeImportedProfiles(profiles, incoming) {
  const next = [...profiles];
  const indices = new Map(next.map((profile, index) => [profile.id, index]));
  let added = 0;
  let replaced = 0;
  let skipped = 0;
  for (const profile of incoming) {
    if (!isSectionProfile(profile)) {
      skipped += 1;
    } else if (indices.has(profile.id)) {
      next[indices.get(profile.id)] = profile;
      replaced += 1;
    } else {
      indices.set(profile.id, next.length);
      next.push(profile);
      added += 1;
    }
  }
  return { profiles: next, added, replaced, skipped };
}

/** SPEC-48.1.1 profile kinds in library order with their drawing axes; SPEC-48.2 adds what 0, 0 means. */
export const PROFILE_KINDS = {
  door_outside: { label: 'Door outside edge', axes: 'door', origin: "the door's outside edge, at the front face" },
  door_inside: { label: 'Door inside profile', axes: 'door', origin: 'the edge of the panel opening, at the front face' },
  door_panel: { label: 'Raised panel', axes: 'door', origin: 'the edge of the panel opening, at the front face' },
  applied_molding: { label: 'Applied molding', axes: 'door', origin: 'the line the molding is applied along, at the front face' },
  crown: { label: 'Crown', axes: 'run', origin: "its back, at its top (placed on the top mold's face, at the top of crown line)" },
  top_mold: { label: 'Top mold', axes: 'run', origin: 'its front face, at its bottom (placed at the box top, past the faces by the top mold overhang)' },
  light_rail: { label: 'Light rail', axes: 'run', origin: 'its front face, at its top (hung under the box, its front at the box front or the face fronts)' },
  furniture_base: { label: 'Furniture base', axes: 'run', origin: 'its front face, at its top (placed at the top of the base, proud of the faces)' },
  base_cutout: { label: 'Base cutout', axes: 'cutout', origin: "where the cutout leaves the floor; x toward the cutout's center, y up" },
  toe_kick: { label: 'Toe kick', axes: 'run', origin: "the toe kick's face, at the floor" },
  nosing: { label: 'Nosing', axes: 'run', origin: "the top's front edge, at its top surface (its back edge sits on the faces, plus any front overhang)" },
  other: { label: 'Other', axes: 'free', origin: null },
};

/** SPEC-48.1.1 recognizes only own string kind names. */
export function isProfileKind(kind) {
  return typeof kind === 'string' && Object.hasOwn(PROFILE_KINDS, kind);
}

/** SPEC-48.1.1 labels known kinds and returns unknown kinds as stored. */
export function profileKindLabel(kind) {
  return Object.hasOwn(PROFILE_KINDS, kind) ? PROFILE_KINDS[kind].label : kind;
}

/** SPEC-48.1.1 lists used kinds in library order, including archived profiles. */
export function profileKindOptions(profiles) {
  const used = new Set(profiles.map((profile) => profile.kind));
  return Object.keys(PROFILE_KINDS).filter((kind) => used.has(kind));
}

const OLD_PINS = {
  door_outside: { x: 'door_edge', y: 'door_edge' },
  door_inside: { x: 'frame_edge', y: 'frame_edge' },
  door_panel: { x: 'panel_edge', y: 'panel_edge' },
  applied_molding: { x: 'apply_point', y: 'apply_point' },
  crown: { x: 'box_front', y: 'box_top' },
  top_mold: { x: 'box_front', y: 'box_top' },
  furniture_base: { x: 'box_front', y: 'floor' },
  toe_kick: { x: 'box_front', y: 'floor' },
  nosing: { x: 'edge_face', y: 'edge_top' },
};

/** SPEC-48.2 turns older tags into a kind and moves the old pin to 0, 0, without mutating the input. */
export function migrateSectionProfile(entry) {
  if (!isPlainObject(entry)) return entry;
  const fromTags = Array.isArray(entry.tags) && !Object.hasOwn(entry, 'kind');
  const hasAttach = Object.hasOwn(entry, 'attach');
  if (!fromTags && !hasAttach) return entry;
  const next = structuredClone(entry);
  if (fromTags) {
    const tag = entry.tags.find((value) => (isProfileKind(value) && value !== 'other')
      || value === 'door_applied' || value === 'slab_applied');
    next.kind = tag === 'door_applied' || tag === 'slab_applied' ? 'applied_molding' : tag ?? 'other';
    delete next.tags;
  }
  if (hasAttach) {
    const { points, loops } = next.geometry ?? {};
    const pin = (name) => {
      const id = isPlainObject(entry.attach) ? entry.attach[name] : null;
      return isNonEmptyString(id) && isPlainObject(points)
        && Object.hasOwn(points, id) && isCoordinate(points[id]) ? points[id] : null;
    };
    const pins = Object.hasOwn(OLD_PINS, next.kind) ? OLD_PINS[next.kind] : null;
    const dx = pins ? pin(pins.x)?.[0] ?? 0 : 0;
    const dy = pins ? pin(pins.y)?.[1] ?? 0 : 0;
    if (dx !== 0 || dy !== 0) {
      const move = ([x, y]) => [round6(x - dx), round6(y - dy)];
      for (const id of Object.keys(points)) {
        if (isCoordinate(points[id])) points[id] = move(points[id]);
      }
      if (Array.isArray(loops)) {
        for (const loop of loops) {
          if (!Array.isArray(loop?.segs)) continue;
          for (const segment of loop.segs) {
            if (segment?.type === 'arc' && isCoordinate(segment.center)) {
              segment.center = move(segment.center);
            }
          }
        }
      }
    }
    delete next.attach;
  }
  return next;
}
