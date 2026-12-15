import { blindEntries, panelDepth } from './blind.js';
import { panelLevels, resolveDoorStyle } from './doorStyleResolve.js';
import { endMeetsRun } from './joints.js';

/** Ends that butt another run and blind panels receiving a return run default to sheet slab. */
export function endPanelSheet(room, wall, run, side, settings) {
  return endMeetsRun(wall, run, side) || (run.ends?.[side]?.type === 'blind'
    && panelDepth(room, wall, run, side, settings) > 0
    && blindEntries(room, wall, run, settings).entries.some((entry) => entry.side === side && entry.panel));
}

/** A panel cell is sheet slab by default unless it's a back panel, whose face shows (SPEC-46.2.1). */
export function isSheetCell(leaf) {
  return leaf?.align !== 'back';
}

/** Panels use their resolved door style or sheet material thickness (SPEC-EP1). */
export function panelThickness(room, wall, run, part, settings, { sheet = false } = {}) {
  const { style } = resolveDoorStyle(
    room, settings, 'panel', panelLevels(room, wall, run, part, { sheet }),
  );
  return style.thickness;
}

export function runEndThickness(room, wall, run, settings) {
  return Object.fromEntries(['left', 'right'].map((side) => [
    side,
    panelThickness(room, wall, run, run.ends?.[side] ?? null, settings, {
      sheet: endPanelSheet(room, wall, run, side, settings),
    }),
  ]));
}

/** A run end panel as drawn: its typed thickness, else its style's. */
export function endPanelThickness(room, wall, run, side, settings) {
  return run.ends?.[side]?.width ?? runEndThickness(room, wall, run, settings)[side];
}

export function wallPanelThickness(room, wall, settings) {
  return Object.fromEntries(['start', 'end'].map((endpoint) => {
    const panel = wall.endPanels?.[endpoint];
    return [endpoint, panel == null ? null : panelThickness(room, wall, null, panel, settings)];
  }));
}
