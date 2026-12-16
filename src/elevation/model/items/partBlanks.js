import { cellSideNeighbors, EPSILON, gapReach, panelOrientation } from '../cells.js';
import { sheetThickness } from '../doorStyles.js';
import { panelLevels, resolveDoorStyle } from '../doorStyleResolve.js';
import { itemFinishGroup } from '../finishGroups.js';
import { fillerReturnDepth } from '../planPieces.js';
import { isFreeRunEnd } from '../runDefaults.js';
import { runScene } from '../runScene.js';
import { edgeScribe } from '../scribe.js';
import { foldedWidth } from './bandItems.js';
import { endPieceDrawnThickness, endPieceSize } from './endPieceItems.js';
import { legSize } from './legItems.js';
import { nosingNote } from './shared.js';
import { wallPanelDrawnThickness, wallPanelSize } from './wallPanelItems.js';

/** Panel construction and vendor routing are resolved separately from sheet-part kinds. */
export function isSheetPart(part) {
  return ['filler', 'end_panel', 'panel', 'shelf', 'leg_filler', 'leg_panel', 'wall_end_panel'].includes(part.kind)
    || (part.kind === 'molding' && ['toeKick', 'topMold'].includes(part.molding));
}

export function bandingName(resolvedGroup) {
  return resolvedGroup?.group?.edgeband || resolvedGroup?.sheetMaterial?.edgeband || "Alpha's Choice";
}

export function bandingText(banding, form) {
  if (!banding || (!banding.w && !banding.h)) return null;
  const { w, h, side } = banding;
  if (form === 'shipping') return `band ${[w && `${w}w`, h && `${h}h`].filter(Boolean).join(', ')}${
    side ? ` (${side})` : ''}`;
  const edges = [w && `${w}-${w === 1 ? 'Width' : 'Widths'}`, h && `${h}-${h === 1 ? 'Height' : 'Heights'}`];
  return `Band ${edges.filter(Boolean).join(' & ')}${side ? ` (${side === 'left' ? 'Left' : 'Right'} Edge)` : ''}`;
}

function shelfBanding(part, facts, { room, settings }) {
  const { run, wall, scene, piece } = facts;
  const rect = facts.rectangle();
  // Use a positive allowance to detect building contact even when the shop's scribe is zero.
  const building = edgeScribe(room, { ...settings, scribe: 1 / 16 }, {
    wallId: part.wallId, side: part.side, start: piece.x, end: piece.x + part.width,
    back: rect.back, front: rect.front, bottom: part.z, top: part.z + part.height,
  });
  const pieces = [...scene.cells.pieces.filter((entry) => entry.kind !== 'shelves'), ...scene.shelves];
  const neighbors = cellSideNeighbors(pieces, part.key, gapReach(scene.cells.gaps ?? []));
  const atHeight = (entry) => Math.min(entry.z + entry.height, part.z + part.height)
    - Math.max(entry.z, part.z) > EPSILON;
  const free = ['left', 'right'].filter((side) => {
    if (building[side] || neighbors[side].some((entry) => entry.kind !== 'void')) return false;
    // A void within this run is exposed, regardless of how the run's outer end is anchored.
    const edge = side === 'left' ? piece.x : piece.x + piece.width;
    const outer = side === 'left' ? run.x : run.x + run.width;
    if (Math.abs(edge - outer) > gapReach(scene.cells.gaps ?? []) + EPSILON) return true;
    // Check anchors here, then actual rectangles of every run type at this shelf's height.
    if (!isFreeRunEnd({ ...wall, runs: [] }, run, side, settings)) return false;
    return wall.runs.filter((entry) => entry.id !== run.id && atHeight(entry)).every((entry) => {
      const other = runScene(room, wall, entry, settings);
      const contacts = cellSideNeighbors([...pieces, ...other.cells.pieces.filter((p) => p.kind !== 'shelves'),
        ...other.shelves], part.key, settings.adjacentRunGap);
      return contacts[side].every((p) => p.kind === 'void');
    });
  });
  return { w: 1, h: free.length, side: free.length === 1 ? free[0] : null };
}

/** Flat order blank, in inches, derived from the shipping producers' numeric finished sizes. */
export function partBlank(part, facts, ctx) {
  if (!isSheetPart(part) || part.kind === 'molding') return null;
  const { room, settings } = ctx;
  const wallPanel = part.kind === 'wall_end_panel';
  const leg = ['leg_panel', 'leg_filler'].includes(part.kind);
  let [width, height] = wallPanel ? wallPanelSize(part, facts, ctx)
    : leg ? legSize(part, facts) : endPieceSize(part, facts, ctx);
  const depth = itemFinishGroup(room, settings, part).sheetMaterial?.thickness ?? sheetThickness(settings);
  let banding = { w: 2, h: 1, side: null };
  let returns = [];
  let filler = false;
  const { run, scene, piece } = facts;
  if (part.kind === 'shelf') {
    banding = shelfBanding(part, facts, ctx);
    height = foldedWidth((room.reportParts?.[part.key]?.shelfFold === 'l' ? 1 : 2) * height, part.height);
    return { width, height, depth, folded: true, banding };
  }
  if (wallPanel || part.kind === 'leg_panel') {
    const data = wallPanel ? facts.fit : facts.fill;
    const returned = facts.scribe(...(wallPanel ? [':return-front', ':return-back'] : [':return', ':return-front', ':return-back']));
    const side = (wallPanel ? facts.endpoint === 'start' : data.side === 'left') ? 'right' : 'left';
    returns = (data.returns ?? []).map(() => data.returnDepth + returned[side]);
    if (wallPanel) banding.h = 2;
  } else if (part.kind === 'leg_filler') {
    filler = true;
    if (settings.fillerReturnDepth > 0) returns = [settings.fillerReturnDepth + facts.scribe(':return').back];
  } else if (part.kind === 'filler' && !facts.blindPanel) {
    filler = true;
    const tee = scene.tees.find((entry) => entry.id === part.key || entry.pieceId === part.key);
    if (tee) {
      if (settings.fillerReturnDepth > 0) returns = [settings.fillerReturnDepth + facts.scribe(':return').back];
    } else if (piece && fillerReturnDepth(run, piece, settings) > 0) {
      const neighbors = cellSideNeighbors(scene.cells.pieces, piece.id, gapReach(scene.cells.gaps ?? []));
      returns = ['left', 'right'].filter((side) => neighbors[side].some((entry) => entry.kind === 'cabinet'))
        .map((side) => fillerReturnDepth(run, piece, settings) + facts.scribe(`:${side}`).back);
    }
  } else {
    const ell = scene?.ells.find((entry) => entry.pieceId === part.key);
    if (ell) returns = [endPieceDrawnThickness(part, facts, ctx) + 0.75];
    if (part.kind === 'end_panel' && facts.wall.thickness === 0) banding.h = 2;
    if (part.kind === 'panel') {
      const orientation = panelOrientation(piece);
      if (facts.shelfBack) banding = null;
      else if (orientation === 'back') banding.h = 2;
      else if (orientation === 'top') banding = { w: 1, h: 0, side: null };
    }
  }
  const drawn = wallPanel ? wallPanelDrawnThickness(part, facts, ctx)
    : leg ? facts.fill.thickness : endPieceDrawnThickness(part, facts, ctx);
  const style = facts.style ?? (part.kind === 'leg_panel' ? resolveDoorStyle(room, settings, 'panel',
    panelLevels(room, facts.wall, run, run.ends?.[facts.fill.side])).style : null);
  if (nosingNote(drawn, style)) banding = { w: 2, h: 0, side: null };
  if (returns.length) width = Math.max(filler ? 7 : 0,
    foldedWidth(width, returns.reduce((sum, value) => sum + value, 0)));
  return { width, height, depth, folded: returns.length > 0, banding };
}
