import { runBelowBox } from './bottoms.js';
import { CABINET_TYPE_IDS, DEFAULT_PROFILE } from './constants.js';
import { moldingProfiles } from './moldingProfiles.js';
import { withRunCrownTop } from './crownLines.js';

export const NULL_PROFILE_PICKS = ['furnitureBaseProfileId', 'baseCutoutProfileId', 'nosingProfileId', 'lightRailProfileId'];
export const VERIFY_KEYS = {
  lightRailProfileId: 'lightRailVerify',
  crownProfileId: 'crownVerify',
  topMoldProfileId: 'topMoldVerify',
  furnitureBaseProfileId: 'furnitureBaseVerify',
  nosingProfileId: 'nosingVerify',
};

function definedEntries(value) {
  return Object.entries(value ?? {}).filter(([key, entry]) => entry !== undefined
    && (entry !== null || NULL_PROFILE_PICKS.includes(key)));
}

export function mergeDefined(...values) {
  return Object.fromEntries(values.flatMap(definedEntries));
}

/** Resolve the inherited height profile for a wall. */
export function resolveProfile(settings, room, wall) {
  const wallProfile = Object.fromEntries(Object.entries(wall?.profile ?? {})
    .filter(([key]) => key !== 'crownTop'));
  const profile = { ...DEFAULT_PROFILE, ...mergeDefined(settings.defaultProfile, room?.profile, wallProfile) };
  for (const [pick, flag] of Object.entries(VERIFY_KEYS)) {
    profile[flag] = settings.defaultProfile?.[flag] === true;
    for (const level of [room?.profile, wallProfile]) {
      if (Object.hasOwn(mergeDefined(level), pick)) profile[flag] = level[flag] === true;
    }
  }
  const { topMold, crown } = moldingProfiles(profile, settings);
  return {
    ...profile,
    topMoldHeight: topMold?.height ?? profile.topMoldHeight,
    crownHeight: crown?.height ?? profile.crownHeight,
  };
}

/** A run's verification follows its own furniture-base and nosing picks when set. */
export function runMoldingVerify(profile, run) {
  return {
    furnitureBaseVerify: Object.hasOwn(mergeDefined(run?.overrides), 'furnitureBaseProfileId')
      ? run.overrides.furnitureBaseVerify === true : profile.furnitureBaseVerify === true,
    nosingVerify: Object.hasOwn(mergeDefined(run?.overrides), 'nosingProfileId')
      ? run.overrides.nosingVerify === true : profile.nosingVerify === true,
  };
}

/** Return the specified total height of the top-mold and crown stack. */
export function moldingStack(profile) {
  return profile.crownStackHeight;
}

/** Return the resolved top of the cabinet box. */
export function boxTopOf(profile) {
  return profile.boxTop ?? (profile.crownTop - moldingStack(profile));
}

/** Return the derived overlap between the top-mold and crown profiles. */
export function crownOverlap(profile) {
  return profile.topMoldHeight + profile.crownHeight - profile.crownStackHeight;
}

/** Return the finished countertop surface height. */
export function counterTop(profile) {
  return profile.toeKickHeight + profile.baseBoxHeight + profile.countertopThickness;
}

/**
 * Resolve a run's vertical box geometry and diagnostics.
 *
 * @param {object} run
 * @param {object} profile
 * @param {object[]} baseRunsBelow
 * @param {number|object} [wallOrHeight]
 * @returns {{z:number,height:number,warnings:object[],errors:object[]}}
 */
export function resolveVertical(run, profile, baseRunsBelow = [], wallOrHeight) {
  const warnings = [];
  const errors = [];

  if (run.heightMode === 'manual') {
    if (run.height <= 0) errors.push({ code: 'no-room-for-box' });
    return { z: run.z, height: run.height, warnings, errors };
  }

  const q = mergeDefined(withRunCrownTop(profile, run), run.overrides);
  const boxTop = boxTopOf(q);
  let z;
  let height;

  if (run.cabinetTypeId === CABINET_TYPE_IDS.BASE) {
    // A hanging base's frame drops below its box (SPEC-36.3): the box starts that much higher and is
    // that much shorter, so its top, and the counter, stay where they were.
    const drop = run._frame?.drop ?? 0;
    z = q.toeKickHeight + drop;
    height = q.baseBoxHeight - drop;
  } else if (run.cabinetTypeId === CABINET_TYPE_IDS.TALL) {
    z = q.toeKickHeight;
    height = boxTop - z;
  } else {
    const overlappingBases = baseRunsBelow.filter((base) => (
      (Number.isFinite(base.counterTop)
        ? base.counterTop < boxTop - 1e-6
        : base.cabinetTypeId === CABINET_TYPE_IDS.BASE)
      && Math.min(run.x + run.width, base.x + base.width) - Math.max(run.x, base.x) > 1e-6
    ));
    const counterHeights = overlappingBases.map((base) => (
      Number.isFinite(base.counterTop)
        ? base.counterTop
        : counterTop(mergeDefined(profile, base.overrides))
    ));
    let counterReference = counterTop(q);
    if (counterHeights.length > 0) {
      counterReference = Math.max(...counterHeights);
      if (counterHeights.some((value) => Math.abs(value - counterHeights[0]) > 1e-6)) {
        warnings.push({ code: 'mixed-counter-heights' });
      }
    }
    // The clearance runs to the bottom of a face frame's bottom rail, which drops below the box (SPEC-36.1).
    // Or to the bottom of the parts below (SPEC-46.2.1).
    z = counterReference + q.upperClearance + runBelowBox(run);
    height = boxTop - z;
  }

  if (height <= 0) errors.push({ code: 'no-room-for-box' });
  const wallHeight = typeof wallOrHeight === 'number'
    ? wallOrHeight
    : wallOrHeight?.height ?? profile.wallHeight;
  if (
    run.cabinetTypeId !== CABINET_TYPE_IDS.BASE
    && Number.isFinite(wallHeight)
    && boxTop + moldingStack(q) > wallHeight + 1e-6
  ) {
    warnings.push({ code: 'crown-above-ceiling' });
  }

  return { z, height, warnings, errors };
}
