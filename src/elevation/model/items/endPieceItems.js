import { panelOrientation } from '../cells.js';
import { endPanelThickness, runEndThickness } from '../panelThickness.js';
import { fillerOrderedDepth, fillerReturnDepth, runFillerThickness } from '../planPieces.js';
import { endPieceBottom, endPieceNotes, resolveStyle, runFrame } from '../styles.js';
import { openBelowDrops } from '../tees.js';
import { formatSize } from './format.js';
import { nosingNote, orderedThickness, TYPE_LABELS } from './shared.js';

/** Drawn thickness shared by nosing notes and vendor rules, including sheet panels. */
export function endPieceDrawnThickness(part, context, { room, settings }) {
  const { wall, run, end, piece } = context;
  if (part.source === 'corner_return') return context.corner.returnSide.width;
  if (context.blindPanel) return runEndThickness(room, wall, run, settings)[end];
  if (part.kind === 'end_panel') return piece?.inside ? runEndThickness(room, wall, run, settings)[end]
    : endPanelThickness(room, wall, run, end, settings);
  if (part.kind === 'panel') {
    const orientation = panelOrientation(piece);
    return orientation === 'side' ? part.width : orientation === 'top' ? part.height
      : context.rectangle().front - context.rectangle().back;
  }
}

/** Finished numeric dimensions shared by shipping sizes and sheet blanks. */
export function endPieceSize(part, context, { room, settings }) {
  const scribe = context.scribe();
  const returned = context.scribe(':left', ':right', ':return');
  const heightScribe = Math.max(scribe.bottom, returned.bottom) + Math.max(scribe.top, returned.top);
  if (part.source === 'corner_return') {
    const { wall, run, corner, style } = context;
    // A face frame upper's end panel hangs with the frame below the box (Kyle 2026-11-27).
    const frameDrop = runFrame(room, run, settings)?.drop ?? 0;
    return part.kind === 'end_panel'
      ? [corner.depthB + scribe.left + scribe.right, run.height + frameDrop + heightScribe,
        orderedThickness(corner.returnSide.width, style)]
      : [corner.returnSide.width + scribe.back + scribe.front, run.height + heightScribe, runFillerThickness(room, wall, run, settings)];
  }
  const { wall, run, scene, piece, end, blindPanel, style } = context;
  // End parts retain box heights in the numbered list; order the extra open-below overhang too,
  // and a face frame upper's drop: its end panels hang with the frame (Kyle 2026-11-27).
  const endPiece = piece && end && !piece.inside && ['filler', 'end_panel'].includes(part.kind);
  const openDrop = endPiece ? openBelowDrops(room, run, scene.cells, settings)(piece) : 0;
  const frameDrop = endPiece ? runFrame(room, run, settings)?.drop ?? 0 : 0;
  const height = openDrop > 0 || frameDrop > 0
    ? scene.drawnPieces.find(({ id }) => id === piece.id).height : part.height;
  if (blindPanel) return [part.width + scribe.back + scribe.front, height + heightScribe,
    orderedThickness(runEndThickness(room, wall, run, settings)[end], style)];
  if (part.kind === 'filler') {
    const tee = scene.tees.some((tee) => tee.id === part.key || tee.pieceId === part.key);
    const thickness = tee ? settings.teeThickness + settings.fillerReturnDepth - settings.fillerReturnTongue
      : fillerOrderedDepth(room, wall, run, piece, settings);
    return [part.width + scribe.left + scribe.right, height + heightScribe, thickness + returned.back];
  }
  const rect = context.rectangle();
  const depth = rect.front - rect.back;
  switch (part.kind) {
    case 'end_panel': {
      const butted = scene.frames.regions.some((region) => region.legButts
        ?.some((joint) => joint.panelId === part.key));
      // The drawn rectangle stops at the frame's back. A panel mitered to the frame is ordered
      // through the frame to the face; a leg-covered butt stays behind the frame.
      const mitered = scene.frames.regions.some((region) => region.panelIds.includes(part.key));
      const frame = butted || mitered ? runFrame(room, run, settings).thickness : 0;
      const orderedDepth = butted ? depth - frame : depth + frame;
      return [orderedDepth + scribe.back + scribe.front,
        height + heightScribe, orderedThickness(endPieceDrawnThickness(part, context, { room, settings }), style)];
    }
    case 'panel': {
      const orientation = panelOrientation(piece);
      const sizes = orientation === 'side' ? [depth + scribe.back + scribe.front, part.height + heightScribe, part.width]
        : orientation === 'top' ? [part.width + scribe.left + scribe.right, depth + scribe.back + scribe.front, part.height]
          : [part.width + scribe.left + scribe.right, part.height + heightScribe, depth];
      sizes[2] = orderedThickness(sizes[2], style);
      return sizes;
    }
    case 'shelf': return [part.width, depth, part.height];
  }
}

export const endPieceItems = {
  kinds: ['corner_return', 'filler', 'end_panel', 'panel', 'shelf'],
  description(part, context) {
    const { run, scene, piece, blindPanel, shelfBack } = context;
    const type = TYPE_LABELS[run?.cabinetTypeId];
    let description;
    if (part.source === 'corner_return') {
      description = `${type} ${part.kind === 'end_panel' ? 'End Panel' : 'Filler'}`;
    } else switch (part.kind) {
      case 'filler': description = `${type} ${blindPanel ? 'Blind Panel' : 'Filler'}`; break;
      case 'end_panel': description = `${type} ${scene.panelPieceIds.has(part.key) ? 'Blind' : 'End'} Panel`; break;
      case 'panel': {
        const orientation = panelOrientation(piece);
        const position = piece?.z + piece?.height / 2 > run.z + run.height / 2 ? 'Top' : 'Bottom';
        description = shelfBack ? 'Shelf Back Panel' : `${type} ${
          orientation === 'side' ? 'Side' : orientation === 'back' ? 'Back' : position
        } Panel`;
        break;
      }
      case 'shelf': description = 'Floating Shelf'; break;
    }
    return description;
  },
  size(part, context, { room, settings }) {
    return formatSize(...endPieceSize(part, context, { room, settings }));
  },
  notes(part, context, { room, settings }) {
    const { run, scene, piece, shapeNotes, style } = context;
    const groups = {};
    // Scribe is already in the ordered size, so it gets no note of its own (Kyle 2026-10-23).
    if (part.source === 'corner_return') {
      groups[9] = endPieceNotes(part.kind, endPieceBottom(run, resolveStyle(settings, room, run), settings));
    } else if (['filler', 'end_panel'].includes(part.kind)) {
      const tee = scene.tees.find((tee) => tee.id === part.key || tee.pieceId === part.key);
      const notes = shapeNotes.get(tee?.id ?? part.key) ?? [];
      groups[8] = notes.filter((note) => note.startsWith('T-shape') || note === 'L-shape');
      if (!groups[8].length && part.kind === 'filler' && fillerReturnDepth(run, piece, settings) > 0) {
        const index = scene.cells.pieces.indexOf(piece);
        const returns = [-1, 1].filter((offset) => scene.cells.pieces[index + offset]?.kind === 'cabinet').length;
        groups[8] = returns === 2 ? ['U-shape'] : returns === 1 ? ['L-shape'] : [];
      }
      if (!piece?.extend?.down) {
        groups[9] = tee ? notes.filter((note) => !note.startsWith('T-shape'))
          : endPieceNotes(part.kind, {
            ...endPieceBottom(run, resolveStyle(settings, room, run), settings),
            drop: piece ? piece.z - (scene.drawnPieces.find(({ id }) => id === piece.id)?.z ?? piece.z) : 0,
          });
      }
    }
    if (style && style.id !== 'sheet') {
      const drawn = endPieceDrawnThickness(part, context, { room, settings });
      groups[11] = nosingNote(drawn, style);
    }
    return groups;
  },
};
