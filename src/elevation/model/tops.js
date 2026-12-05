import { CABINET_TYPE_IDS } from './constants.js';
import { moldingProfiles } from './moldingProfiles.js';
import { boxTopOf, mergeDefined, moldingStack } from './profile.js';
import { runMolding } from './soffits.js';
import { withRunCrownTop } from './crownLines.js';

export const TOP_LABELS = {
  stone: 'Stone countertop',
  wood: 'Shop-built wood top',
  crown: 'Crown',
  topMold: 'Top mold',
  none: 'None',
};

/** Whether a top is a countertop (stone or shop-built wood) rather than a molding. */
export function isCountertop(kind) {
  return kind === 'stone' || kind === 'wood';
}

/** Explicit stone, or the default stone top on a base with nothing held above it. */
export function isStoneTop(run) {
  return run.top === 'stone'
    || (run.top == null && run.cabinetTypeId === CABINET_TYPE_IDS.BASE && !run.stack?.above);
}

/**
 * The top a run gets when run.top is unset — today's behaviour: none under a run it's held under,
 * stone on a base, the soffit's molding (or crown) on an auto-height upper or tall (or a manual one
 * whose box top lines up with the auto box top), otherwise none.
 */
export function defaultRunTop(wall, run, profile) {
  if (run.stack?.above) return 'none';
  if (run.cabinetTypeId === CABINET_TYPE_IDS.BASE) return 'stone';
  // FX13: a manual run whose box top lines up with the auto box top keeps the default molding.
  if (run.heightMode !== 'auto'
    && Math.abs(run.z + run.height - boxTopOf(mergeDefined(withRunCrownTop(profile, run), run.overrides))) > 1e-6) return 'none';
  return runMolding(wall, run, profile);
}

/** The part on top of a run: its kind and height. `profile` is the wall's resolved profile. */
export function runTop(wall, run, profile) {
  const kind = run.top ?? defaultRunTop(wall, run, profile);
  const countertop = run.overrides?.countertopThickness ?? profile.countertopThickness;
  const height = isCountertop(kind) ? countertop
    : kind === 'crown' ? moldingStack(profile)
      : kind === 'topMold' ? profile.topMoldHeight
        : 0;
  return { kind, height };
}

/** The moldings actually drawn, independent of the reserved top height. */
export function runMoldings(wall, run, profile, settings) {
  const { kind } = runTop(wall, run, profile);
  const { picked } = moldingProfiles(profile, settings, run);
  return {
    topMold: (kind === 'crown' || kind === 'topMold') && picked.topMold === 'profile',
    crown: kind === 'crown' && picked.crown === 'profile',
  };
}
