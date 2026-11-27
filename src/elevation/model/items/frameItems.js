import { cornerEnd } from '../cornerEnd.js';
import { frameMembers, regionOpenings } from '../frames.js';
import { runFrame } from '../styles.js';
import { cornerFrameNotes } from './cornerNotes.js';
import { formatInch, formatSize } from './format.js';
import { frameMemberRoles, frameNotes, frameNotchNotes, frameReasons, frameReturnNotes, frameStandards, frameStepReturnNotes } from './frameNotes.js';

/** Keep corner cut details while ordering the members on scribed range edges wider. */
function scribedCornerFrame(corner, scribe, returnSide) {
  const { members, frame } = corner;
  const left = Math.min(...members.map((member) => member.x));
  const right = Math.max(...members.map((member) => member.x + member.width));
  const region = { x: left, width: right - left, z: frame.z, height: frame.height, cabinetIds: [] };
  const entries = frameMemberRoles(region, members, []).map((entry) => {
    const edge = { 'left-stile': 'left', 'right-stile': 'right',
      'bottom-rail': 'bottom', 'top-rail': 'top' }[entry.role];
    const amount = scribe[edge] ?? 0;
    const dimension = entry.kind === 'stile' ? 'width' : 'height';
    const reason = entry.kind === 'stile' && entry.side === 'B' && returnSide.type === 'end_panel'
      ? `mitered to ${formatInch(returnSide.width)} end panel, scribe` : 'scribe';
    return { ...entry, [dimension]: entry[dimension] + amount,
      ...(Number.isFinite(entry.backWidth) ? { backWidth: entry.backWidth + amount } : {}),
      ...(amount > 0 ? { reason } : {}) };
  });
  return {
    entries,
    corner: { ...corner, members: entries,
      frame: { ...frame, height: frame.height + scribe.bottom + scribe.top },
      ...(corner.diagonal ? { diagonal: { ...corner.diagonal,
        stiles: corner.diagonal.stiles.map((stile) => {
          const entry = entries.find((member) => member.side === stile.end.toUpperCase());
          return { ...stile, width: entry.width, backWidth: entry.backWidth };
        }),
      } } : {}),
    },
  };
}

export const frameItems = {
  kinds: ['frame'],
  description(part, context) {
    return context.cornerFrame ? `Corner ${context.cornerFrame.kind} Face Frame` : 'Face Frame';
  },
  size(part, context, { room, settings }) {
    const scribe = context.scribe();
    if (context.cornerFrame) {
      const { diagonal, frame } = context.cornerFrame;
      return diagonal ? formatSize(diagonal.frontWidth + scribe.left + scribe.right,
        frame.height + scribe.bottom + scribe.top, frame.thickness) : '';
    }
    const { run } = context;
    return formatSize(part.width + scribe.left + scribe.right,
      part.height + scribe.bottom + scribe.top, runFrame(room, run, settings).thickness);
  },
  notes(part, context, { room, settings, shop, numberOf, doorNotes }) {
    if (context.cornerFrame) {
      const { wall, run, scene, cornerFrame } = context;
      const { returnSide } = cornerEnd(room, wall, run, cornerFrame.side, settings, scene.result);
      const { corner, entries } = scribedCornerFrame(cornerFrame, context.scribe(), returnSide);
      const standards = frameStandards(shop.insetFrame, 0);
      // Corner notes retain their per-leg cuts; add the named scribe construction reasons.
      return { 10: [...cornerFrameNotes(corner, returnSide),
        ...frameNotes(entries.filter((entry) => entry.reason), standards)] };
    }
    const { run, scene, wall } = context;
    const groups = {};
    groups[10] = doorNotes(part.key);
    const region = scene.frames.regions.find(({ id }) => id === part.key);
    const members = region && frameMembers(region, regionOpenings(region, scene.faceLayouts));
    if (members) {
      const bead = runFrame(room, run, settings).bead;
      const standards = frameStandards(shop.insetFrame, bead);
      const entries = frameReasons(room, wall, run, scene, region,
        frameMemberRoles(region, members, scene.cells.pieces), settings, standards, context.scribe());
      groups[10] = frameNotes(entries, standards, { bead, numberOf });
    }
    groups[10] = [...(groups[10] ?? []), ...frameReturnNotes(run, region),
      ...frameNotchNotes(region, scene.cells.pieces, numberOf),
      ...frameStepReturnNotes(run, region, scene.cells, numberOf)];
    return groups;
  },
};
