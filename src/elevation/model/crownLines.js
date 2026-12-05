import { CABINET_TYPE_IDS } from './constants.js';
import { resolveProfile } from './profile.js';
import { wallSideOf } from './wallSides.js';

export const MAIN_CROWN_LINE = 'main';

/** The room's crown lines, in label order, including its inherited main line. */
export function roomCrownLines(room, settings) {
  return [
    { id: MAIN_CROWN_LINE, height: resolveProfile(settings, room).crownTop },
    ...(room?.crownLines ?? []),
  ].map(({ id, height }, index) => ({
    id, label: `Crown line ${index + 1}`, short: `CL${index + 1}`, height,
  }));
}

export function wallCrownLine(room, wall, settings) {
  const lines = roomCrownLines(room, settings);
  return lines.find(({ id }) => id === wall?.crownLineId) ?? lines[0];
}

/** Follow the same leader that supplies a stacked run's top; cycles use its own pick. */
export function runCrownLine(room, wall, run, settings) {
  const lines = roomCrownLines(room, settings);
  const seen = new Set();
  let source = run;
  while (source && !seen.has(source.id)) {
    seen.add(source.id);
    const leaderId = source.stack?.above?.runId
      ?? (source.heightMode !== 'auto' ? source.stack?.below?.runId : null);
    const leader = (wall?.runs ?? []).find((candidate) => candidate.id === leaderId
      && wallSideOf(candidate) === wallSideOf(source));
    if (!leader) break;
    if (seen.has(leader.id)) {
      source = run;
      break;
    }
    source = leader;
  }
  return (source?.cabinetTypeId !== CABINET_TYPE_IDS.BASE
    ? lines.find(({ id }) => id === source?.crownLineId) : null)
    ?? lines.find(({ id }) => id === wall?.crownLineId) ?? lines[0];
}

export function runCrownTop(run, profile) {
  return run._crownTop ?? profile.crownTop;
}

export function withRunCrownTop(profile, run) {
  return { ...profile, crownTop: runCrownTop(run, profile) };
}

/** Distinct lines used by the upper/tall runs on a face, lowest first. */
export function faceCrownLines(room, wall, side, settings) {
  const runs = (wall.runs ?? []).filter((run) => wallSideOf(run) === side
    && [CABINET_TYPE_IDS.UPPER, CABINET_TYPE_IDS.TALL].includes(run.cabinetTypeId));
  const lines = runs.length
    ? runs.map((run) => runCrownLine(room, wall, run, settings))
    : [wallCrownLine(room, wall, settings)];
  return [...new Map(lines.map((line) => [line.id, line])).values()]
    .sort((a, b) => a.height - b.height);
}
