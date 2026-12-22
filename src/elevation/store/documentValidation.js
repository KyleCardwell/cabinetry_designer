import { ASSEMBLY_PRESETS, ASSEMBLY_REGION_KINDS, REGION_FINISHED, REGION_BUILT_BY, REGION_SHAPES, isAssembly } from '../model/assemblies.js';
import { isPlainObject } from '@reduxjs/toolkit';
import {
  BOX_BACKS,
  BOX_KEYS,
  BOX_TOPS,
  CABINET_PURPOSE_IDS,
  CABINET_TYPE_IDS,
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  FRAME_JOINS,
  PINNABLE_KINDS,
  ATTACHABLE_KINDS,
} from '../model/constants.js';
import { isBottomPart } from '../model/bottoms.js';
import { isDoorDesignList } from '../model/doorDesigns.js';
import { PULL_KEYS, isPullList } from '../model/pulls.js';
import { isSlideList } from '../model/slides.js';
import { isAccessoryList } from '../model/accessories.js';
import { isMaterialList } from '../model/materials.js';
import { isBoxMaterialPick } from '../model/boxMaterials.js';
import { isVendorList } from '../model/vendors.js';
import { isSectionProfileList } from '../model/sectionProfiles.js';
import { isShapeList } from '../model/libraryShapes.js';
import { isLegList } from '../model/legs.js';
import { isEndLegs } from '../model/endLegs.js';
import { CORNER_KINDS, LEG_B_FACES, RETURN_PIECES } from '../model/cornerEnd.js';
import { registryEntry } from '../model/settingsRegistry.js';
import { VERIFY_KEYS } from '../model/profile.js';
import { isWallEndLegs } from '../model/wallEndLegs.js';
import {
  DOOR_STYLE_KEYS,
  findDoorDesign,
  isDoorStyle,
  isDoorStyleList,
  isPartSizes,
  isStyleRef,
} from '../model/doorStyles.js';
import { isFaceNode } from '../model/faces.js';
import { isShelfSettings, isStoredInterior } from '../model/interiorTree.js';
import { MAX_SHELVES } from '../model/cellTree.js';
import { LEAF_KINDS, isGridShape, rootItems } from '../model/grid.js';
import { isExtend } from '../model/extensions.js';
import {
  REVEAL_KEYS,
  RUN_TOP_OPTIONS,
  UPPER_BOTTOM_OPTIONS,
  isStyle,
} from '../model/styles.js';
import { SOFFIT_MOLDINGS } from '../model/soffits.js';
import { isAttachment, isLayoutLine } from '../model/layoutLines.js';
import { isRoomLine } from '../model/roomLines.js';
import { hasValidSections } from '../model/sections.js';
import { RECESS_KINDS, RECESS_MOLDINGS } from '../model/recesses.js';
import { MAIN_CROWN_LINE } from '../model/crownLines.js';

/** Current persisted schema version. */
export const ELEVATION_SCHEMA_VERSION = 4;

const DEFAULT_END_TYPES = new Set(['filler', 'end_panel', 'none', 'blind']);
const END_TYPES = new Set([...DEFAULT_END_TYPES, 'corner']);
const ITEM_KINDS = new Set(['cabinet', 'filler']);
const LEAF_KIND_SET = new Set(LEAF_KINDS);
/** Keys each non-cabinet cell kind may carry. */
const CELL_KIND_KEYS = {
  panel: ['id', 'kind', 'depth', 'align', 'doors', 'extend', 'styleId', 'sizes', 'baseUnder'],
  void: ['id', 'kind', 'baseUnder', 'purpose', 'sink'],
  shelves: ['id', 'kind', 'depth', 'align', 'shelves'],
};
const PIN_ANCHORS = new Set(['center', 'left', 'right']);
const PIN_DATUMS = new Set(['left', 'right', 'opening', 'return']);
const OPENING_PIN_ANCHORS = new Set([
  'center',
  'casing-left',
  'casing-right',
  'jamb-left',
  'jamb-right',
]);
const RUN_TYPE_IDS = new Set([
  CABINET_TYPE_IDS.BASE,
  CABINET_TYPE_IDS.UPPER,
  CABINET_TYPE_IDS.TALL,
]);
const PROFILE_KEYS = Object.keys(DEFAULT_PROFILE);
const PROFILE_PICK_KEYS = ['topMoldProfileId', 'crownProfileId', 'furnitureBaseProfileId', 'baseCutoutProfileId', 'nosingProfileId', 'lightRailProfileId'];
const RUN_OVERRIDE_KEYS = [
  'toeKickHeight',
  'baseKind',
  'furnitureBaseProud',
  'furnitureBaseProfileId',
  VERIFY_KEYS.furnitureBaseProfileId,
  'baseCutoutProfileId',
  'baseBoxHeight',
  'countertopThickness',
  'nosingProfileId',
  'upperClearance',
  'boxTop',
];
const V2_NUMERIC_SETTING_KEYS = Object.keys(DEFAULT_SETTINGS).filter(
  (key) => typeof DEFAULT_SETTINGS[key] === 'number',
);
export function isFiniteNumber(value) {
  return typeof value === 'number' && Number.isFinite(value);
}

export const TOP_OVERHANG_SIDES = ['front', 'back', 'left', 'right'];

function isTopOverhang(value) {
  return value === undefined || (Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length > 0
    && Object.entries(value).every(([side, entry]) => TOP_OVERHANG_SIDES.includes(side)
      && isFiniteNumber(entry) && entry >= 0));
}

function isWaterfall(value) {
  return value === undefined || (Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length > 0
    && Object.entries(value).every(([side, pick]) => ['left', 'right'].includes(side)
      && Boolean(pick) && typeof pick === 'object' && !Array.isArray(pick)
      && Object.entries(pick).every(([key, entry]) => key === 'baseToLeg' && entry === true)));
}

function hasStyleRefs(node) {
  return DOOR_STYLE_KEYS.every((key) => isStyleRef(node[key]));
}

function hasPullRefs(node) {
  return Object.values(PULL_KEYS).every((key) => isStyleRef(node[key]));
}

function isPartPick(entry) {
  return isStyleRef(entry.styleId) && (entry.sizes === undefined || isPartSizes(entry.sizes));
}

function isEnd(end) {
  if (end?.type === 'corner') {
    const corner = end.corner;
    return isPlainObject(end)
      && Object.keys(end).every((key) => ['type', 'width', 'corner'].includes(key))
      && end.width === null
      && isPlainObject(corner)
      && Object.keys(corner).every((key) => ['kind', 'legB', 'depthB', 'returnPiece', 'returnWidth', 'doors', 'legBFace', 'pulls'].includes(key))
      && CORNER_KINDS.includes(corner.kind)
      && [corner.legB, corner.depthB, corner.returnWidth].every((value) => value === null
        || (isFiniteNumber(value) && value > 0))
      && RETURN_PIECES.includes(corner.returnPiece)
      && (corner.legBFace === undefined || corner.legBFace === null || LEG_B_FACES.includes(corner.legBFace))
      && (corner.pulls === undefined || corner.pulls === null || corner.pulls === 'both')
      && (corner.doors === undefined || corner.doors === null
        || registryEntry('cornerDoors').choices.includes(corner.doors));
  }
  return Boolean(end)
    && !Object.hasOwn(end, 'corner')
    && isPartPick(end)
    && END_TYPES.has(end.type)
    && (end.frame === undefined || (end.type === 'end_panel' && FRAME_JOINS.includes(end.frame)))
    && (end.height === undefined || end.height === 'full' || end.height === 'cabinets')
    && (end.width === null || isFiniteNumber(end.width))
    && (end.auto === undefined || typeof end.auto === 'boolean')
    && isExtend(end.extend);
}

function isItemPin(pin) {
  return Boolean(pin)
    && PIN_ANCHORS.has(pin.anchor)
    && PIN_DATUMS.has(pin.from)
    && (pin.openingId === null || typeof pin.openingId === 'string')
    && (pin.from !== 'opening' || typeof pin.openingId === 'string')
    && OPENING_PIN_ANCHORS.has(pin.openingAnchor)
    && isFiniteNumber(pin.value)
    && (pin.from !== 'return' || (
      typeof pin.wallId === 'string'
      && typeof pin.runId === 'string'
      && ['left', 'right', 'center', 'both'].includes(pin.edge)
      && pin.anchor === (pin.edge === 'both' ? 'left' : pin.edge)
      && pin.openingId === null
      && pin.openingAnchor === 'center'
      && (pin.edge === 'both' ? isFiniteNumber(pin.valueRight) : pin.valueRight === undefined)
    ));
}

const T_FILLER_SIDES = ['left', 'right', 'top', 'bottom'];

/** A cabinet's own T-filler choice per side (SPEC-37): true covers, false doesn't, absent inherits. */
function isTFillerSides(value) {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length > 0
    && Object.entries(value).every(([key, entry]) => T_FILLER_SIDES.includes(key) && typeof entry === 'boolean');
}

/** Only nonempty box overrides belong in storage; side finishes (AO2) are boolean picks too. */
function isCabinetBox(value) {
  return isPlainObject(value) && Object.keys(value).length > 0
    && Object.entries(value).every(([key, entry]) => BOX_KEYS.includes(key) && (
      key === 'back' ? BOX_BACKS.includes(entry)
        : key === 'top' || key === 'bottom' ? BOX_TOPS.includes(entry)
          : typeof entry === 'boolean'
    ));
}

function isInsideEnds(value) {
  return isPlainObject(value) && Object.entries(value).every(([side, choice]) => (
    (side === 'left' || side === 'right') && (choice === 'none'
      || (isPlainObject(choice) && choice.type === 'return'
        && Object.keys(choice).every((key) => key === 'type' || key === 'width')
        && (choice.width === undefined || (isFiniteNumber(choice.width) && choice.width > 0))))
  ));
}

function isStepEnds(value) {
  return isPlainObject(value) && Object.entries(value).every(([side, choice]) => (
    (side === 'left' || side === 'right') && (choice === 'none'
      || (isPlainObject(choice) && (choice.type === 'panel'
        ? Object.keys(choice).every((key) => key === 'type')
        : choice.type === 'return'
          && Object.keys(choice).every((key) => key === 'type' || key === 'width')
          && (choice.width === undefined || (isFiniteNumber(choice.width) && choice.width > 0)))))
  ));
}

/** LL2: a root column may attach to a layout line (attachable kinds only, never together with a pin). */
function isColumnAttach(item) {
  return item.attach === undefined || (
    ATTACHABLE_KINDS.has(item.kind) && isAttachment(item.attach)
    && (item.pin === undefined || item.pin === null));
}

function isItem(item) {
  return Boolean(item)
    && (item.boxMaterial === undefined || (item.kind === 'cabinet' && isBoxMaterialPick(item.boxMaterial)))
    && !Object.hasOwn(item, 'interiorMaterial')
    && (item.finishGroupId === undefined || (item.kind === 'cabinet' && isFinishGroupId(item.finishGroupId)))
    && hasStyleRefs(item)
    && hasPullRefs(item)
    && (item.pullHeight === undefined || item.pullHeight === null
      || (item.kind === 'cabinet' && isFiniteNumber(item.pullHeight) && item.pullHeight > 0))
    && typeof item.id === 'string'
    && ITEM_KINDS.has(item.kind)
    && (item.width === null || isFiniteNumber(item.width))
    && (item.pin === undefined || item.pin === null
      || (PINNABLE_KINDS.has(item.kind) && isItemPin(item.pin)))
    && isColumnAttach(item)
    && (item.autoAdded === undefined
      || (item.kind === 'cabinet' && typeof item.autoAdded === 'boolean'))
    && (item.absorb === undefined
      || (item.kind === 'cabinet' && typeof item.absorb === 'boolean'))
    && (item.face === undefined || item.face === null
      || (item.kind === 'cabinet' && isFaceNode(item.face)))
    && (item.style === undefined || item.style === null
      || (item.kind === 'cabinet' && isStyle(item.style)))
    && (item.reveals === undefined || item.reveals === null
      || (item.kind === 'cabinet' && isOptionalNumericObject(item.reveals, REVEAL_KEYS)))
    && (item.tFiller === undefined || (item.kind === 'cabinet' && isTFillerSides(item.tFiller)))
    && (item.insideEnds === undefined || (item.kind === 'cabinet' && isInsideEnds(item.insideEnds)))
    && (item.stepEnds === undefined || (item.kind === 'cabinet' && isStepEnds(item.stepEnds)))
    && (item.purpose === undefined || (item.kind === 'cabinet' && CABINET_PURPOSE_IDS.has(item.purpose)))
    && (item.drawerSlideId === undefined || (item.kind === 'cabinet'
      && typeof item.drawerSlideId === 'string' && item.drawerSlideId.length > 0))
    && (item.rolloutSetback === undefined || (item.kind === 'cabinet'
      && isFiniteNumber(item.rolloutSetback) && item.rolloutSetback >= 0))
    && (item.box === undefined || (item.kind === 'cabinet' && isCabinetBox(item.box)))
    && (item.shelves === undefined || (item.kind === 'cabinet' && isShelfSettings(item.shelves)))
    && (item.interior === undefined || (item.kind === 'cabinet' && isStoredInterior(item.interior)));
}

function isOptionalNumericObject(value, allowedKeys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, entry]) => (
    allowedKeys.includes(key)
    && (entry === null || entry === undefined || isFiniteNumber(entry))
  ));
}

function isPartNumberOverrides(value) {
  return Boolean(value)
    && typeof value === 'object'
    && !Array.isArray(value)
    && Object.values(value).every((number) => Number.isInteger(number) && number > 0);
}

function isReportText(value, maxLength) {
  return typeof value === 'string' && value === value.trim() && value.length <= maxLength;
}

function isFinishGroupId(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function isReportParts(value) {
  const limits = { name: 60, note: 200, banding: 40 };
  return isPlainObject(value) && Object.values(value).every((entry) => (
    isPlainObject(entry)
    && Object.keys(entry).length > 0
    && Object.entries(entry).every(([field, text]) => (
      field === 'shelfFold' ? text === 'l'
        : ['vendorId', 'frontVendorId', 'finishGroupId'].includes(field) ? isFinishGroupId(text)
        : Object.hasOwn(limits, field) && isReportText(text, limits[field]) && text.length > 0
    ))
  ));
}

function isCompleteProfile(profile, profileKeys = PROFILE_KEYS) {
  return Boolean(profile) && profileKeys.every((key) => {
    if (PROFILE_PICK_KEYS.includes(key)) return isMoldingProfileId(profile[key]);
    if (key === 'baseKind') return isBaseKind(profile[key]);
    if (key === 'furnitureBaseProud') return isFurnitureBaseProud(profile[key]);
    if (['topMoldOverhang', 'lightRailHeight'].includes(key) && profile[key] === undefined) return true;
    return isFiniteNumber(profile[key]);
  });
}

function isMoldingProfileId(value) {
  return value === undefined || value === null || (typeof value === 'string' && value.length > 0);
}

function isBaseKind(value) {
  return value === undefined || value === null || value === 'toe_kick' || value === 'furniture_base';
}

function isFurnitureBaseProud(value) {
  return value === undefined || value === null || (isFiniteNumber(value) && value >= 0);
}

function isOptionalHeightProfile(value, profileKeys) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  return Object.entries(value).every(([key, entry]) => {
    if (!profileKeys.includes(key)) return false;
    if (Object.values(VERIFY_KEYS).includes(key)) return entry === true;
    if (PROFILE_PICK_KEYS.includes(key)) return isMoldingProfileId(entry);
    if (key === 'baseKind') return isBaseKind(entry);
    if (key === 'furnitureBaseProud') return isFurnitureBaseProud(entry);
    return entry === null || entry === undefined || isFiniteNumber(entry);
  });
}

function isRunAnchor(anchor) {
  return typeof anchor === 'boolean' || (Boolean(anchor) && (
    (anchor.to === 'opening'
      && typeof anchor.openingId === 'string'
      && (anchor.edge === 'casing' || anchor.edge === 'jamb')
      && (anchor.clearance === null || isFiniteNumber(anchor.clearance)))
    || (anchor.to === 'joint'
      && typeof anchor.jointId === 'string'
      && (anchor.offset === null || isFiniteNumber(anchor.offset)))
    || (anchor.to === 'wall'
      && typeof anchor.wallId === 'string')
    || (anchor.to === 'soffit'
      && typeof anchor.soffitId === 'string'
      && (anchor.offset === null || isFiniteNumber(anchor.offset)))
    || (anchor.to === 'follow'
      && typeof anchor.runId === 'string'
      && (anchor.side === 'left' || anchor.side === 'right')
      && (anchor.offset === null || isFiniteNumber(anchor.offset)))
    || (anchor.to === 'recess'
      && typeof anchor.recessId === 'string'
      && (anchor.edge === 'left' || anchor.edge === 'right')
      && (anchor.offset === null || isFiniteNumber(anchor.offset)))
  ));
}

const T_FILLER_RUN_VALUES = ['none', 'seams', 'all'];
const END_FILLER_MINIMUMS = { width: 0, returnDepth: -1 };

function isEndFillerSide(side) {
  return side === undefined || side === null || (
    Boolean(side)
    && typeof side === 'object'
    && !Array.isArray(side)
    && ['width', 'returnDepth'].every((key) => (
      side[key] === undefined
      || side[key] === null
      || (isFiniteNumber(side[key]) && side[key] > END_FILLER_MINIMUMS[key])
    ))
    && (side.tFiller === undefined || side.tFiller === null || typeof side.tFiller === 'boolean')
    && (side.cornerLap === undefined || side.cornerLap === 'over' || side.cornerLap === 'into')
  );
}

function isEndFiller(endFiller) {
  return endFiller === undefined
    || (Boolean(endFiller)
      && typeof endFiller === 'object'
      && !Array.isArray(endFiller)
      && isEndFillerSide(endFiller.left)
      && isEndFillerSide(endFiller.right));
}

function isStackLink(link) {
  return link === null || (Boolean(link) && typeof link === 'object'
    && typeof link.runId === 'string'
    && (link.offset === null || isFiniteNumber(link.offset)));
}

function isRunStack(stack) {
  return stack === undefined || (Boolean(stack) && typeof stack === 'object' && !Array.isArray(stack)
    && Object.keys(stack).every((key) => key === 'below' || key === 'above')
    && isStackLink(stack.below ?? null)
    && isStackLink(stack.above ?? null));
}

/** SPEC-50.6 cutouts keep cabinet references even when their cabinets are gone. */
export function isBaseCutoutList(value) {
  if (!Array.isArray(value)) return false;
  const ids = new Set();
  return Array.from(value).every((cutout) => {
    if (!cutout || typeof cutout !== 'object' || Array.isArray(cutout)
      || !['id', 'from', 'to'].every((key) => typeof cutout[key] === 'string' && cutout[key].length > 0)
      || ids.has(cutout.id)
      || (cutout.width !== undefined && !(isFiniteNumber(cutout.width) && cutout.width > 0))
      || ['left', 'right'].some((key) => cutout[key] !== undefined
        && !(isFiniteNumber(cutout[key]) && cutout[key] >= 0))
      || ['width', 'left', 'right'].every((key) => cutout[key] !== undefined)
      || (cutout.profileId !== undefined && cutout.profileId !== null && typeof cutout.profileId !== 'string')) return false;
    ids.add(cutout.id);
    return true;
  });
}

/** ST4 segments keep column references even when their columns are gone. */
export function isTopSegmentList(value) {
  if (!Array.isArray(value)) return false;
  const ids = new Set();
  return Array.from(value).every((segment) => {
    if (!segment || typeof segment !== 'object' || Array.isArray(segment)
      || !['id', 'from', 'to'].every((key) => typeof segment[key] === 'string' && segment[key].length > 0)
      || ids.has(segment.id)
      || !['wood', 'stone'].includes(segment.kind)
      || !(isFiniteNumber(segment.drop) && segment.drop > 0)
      || !['box', 'overlap'].includes(segment.mode)) return false;
    ids.add(segment.id);
    return true;
  });
}

function isCellSinkFaucet(value) {
  return isPlainObject(value)
    && Object.keys(value).every((key) => ['shapeId', 'mount', 'offset', 'behind', 'height'].includes(key))
    && typeof value.shapeId === 'string' && value.shapeId.length > 0
    && ['deck', 'wall'].includes(value.mount)
    && ['offset', 'height'].every((key) => value[key] === undefined || isFiniteNumber(value[key]))
    && (value.behind === undefined || (isFiniteNumber(value.behind) && value.behind >= 0));
}

const CELL_SINK_VALUES = {
  shape: (value) => ['oval', 'round', 'rectangle'].includes(value),
  width: (value) => isFiniteNumber(value) && value > 0,
  depth: (value) => isFiniteNumber(value) && value > 0,
  radius: (value) => isFiniteNumber(value) && value >= 0,
  mount: (value) => ['undermount', 'drop_in', 'vessel'].includes(value),
  height: (value) => isFiniteNumber(value) && value > 0,
  setback: (value) => isFiniteNumber(value) && value >= 0,
  offset: isFiniteNumber,
  spanTo: (value) => typeof value === 'string' && value.length > 0,
  faucet: isCellSinkFaucet,
};

/** A sink stores only the cell's explicit overrides; defaults are resolved when drawn. */
export function isCellSink(value) {
  return isPlainObject(value) && Object.keys(value).length > 0
    && Object.entries(value).every(([key, entry]) => (
      Object.hasOwn(CELL_SINK_VALUES, key) && CELL_SINK_VALUES[key](entry)
    ));
}

const RUN_FLEX_BOX_KEYS = ['run', 'left', 'right'];

/** SPEC-RF1: what the last sync's run flex did (how far each edge moved, the span it wrote, filler box sizes). */
function isRunFlex(flex) {
  return flex === undefined || (Boolean(flex) && typeof flex === 'object' && !Array.isArray(flex)
    && Object.keys(flex).every((key) => ['left', 'right', 'x', 'width', 'boxes'].includes(key))
    && ['left', 'right', 'x'].every((key) => isFiniteNumber(flex[key]))
    && isFiniteNumber(flex.width) && flex.width > 0
    && (flex.boxes === undefined || (Boolean(flex.boxes) && typeof flex.boxes === 'object'
      && !Array.isArray(flex.boxes)
      && Object.entries(flex.boxes).every(([key, box]) => RUN_FLEX_BOX_KEYS.includes(key)
        && isFiniteNumber(box) && box >= 0))));
}

function isRun(run) {
  return Boolean(run)
    && (run.finishGroupId === undefined || isFinishGroupId(run.finishGroupId))
    && hasStyleRefs(run)
    && hasPullRefs(run)
    && typeof run.id === 'string'
    && RUN_TYPE_IDS.has(run.cabinetTypeId)
    && ['x', 'width', 'z', 'height', 'depth'].every((key) => isFiniteNumber(run[key]))
    && isEnd(run.ends?.left)
    && isEnd(run.ends?.right)
    && typeof run.autoCount === 'boolean'
    && (run.maxCabinetWidth === null || isFiniteNumber(run.maxCabinetWidth))
    && (run.heightMode === 'auto' || run.heightMode === 'manual')
    && isOptionalHeightProfile(run.overrides, RUN_OVERRIDE_KEYS)
    && isRunAnchor(run.anchors?.left)
    && isRunAnchor(run.anchors?.right)
    && isStyle(run.style)
    && (run.wallSide === undefined || run.wallSide === 'front' || run.wallSide === 'back')
    && (run.upperBottom === undefined || UPPER_BOTTOM_OPTIONS.includes(run.upperBottom))
    && (run.hanging === undefined || run.hanging === true)
    && (run.holdWidth === undefined || run.holdWidth === true)
    && (run.widthFrom === undefined || run.widthFrom === 'cells')
    && (run.attach === undefined || isAttachment(run.attach))
    && isRunFlex(run.flex)
    && (run.top === undefined || RUN_TOP_OPTIONS.includes(run.top))
    && isTopOverhang(run.topOverhang)
    && isWaterfall(run.waterfall)
    && (run.bottom === undefined || (Array.isArray(run.bottom) && run.bottom.every(isBottomPart)))
    && isRunStack(run.stack)
    && (run.outset === undefined || (isFiniteNumber(run.outset) && run.outset >= 0))
    && (run.recessId === undefined || typeof run.recessId === 'string')
    && (run.seamGap === undefined || (isFiniteNumber(run.seamGap) && run.seamGap >= 0))
    && (run.tFiller === undefined || T_FILLER_RUN_VALUES.includes(run.tFiller))
    && isEndFiller(run.endFiller)
    && (run.baseCutouts === undefined || isBaseCutoutList(run.baseCutouts))
    && (run.legs === undefined || isLegList(run.legs))
    && (run.endLegs === undefined || isEndLegs(run.endLegs))
    && (run.topSegments === undefined || isTopSegmentList(run.topSegments))
    && run.sinks === undefined
    && run.items === undefined
    && run.blind === undefined
    && (run.assembly === undefined || (isPlainObject(run.assembly)
      && Object.keys(run.assembly).every((key) => key === 'preset')
      && ASSEMBLY_PRESETS.includes(run.assembly.preset)))
    && isRunGrid(run.grid, isAssembly(run));
}

function isLeafBlind(blind) {
  return blind === undefined || (
    Boolean(blind) && typeof blind === 'object' && !Array.isArray(blind)
    && Object.keys(blind).length > 0
    && Object.entries(blind).every(([side, width]) => (
      (side === 'left' || side === 'right') && isFiniteNumber(width) && width > 0
    )));
}

function isLeaf(leaf, assembly = false) {
  return Boolean(leaf) && typeof leaf.id === 'string'
    && (assembly ? ASSEMBLY_REGION_KINDS.includes(leaf.kind) : LEAF_KIND_SET.has(leaf.kind))
    && (leaf.finished === undefined || (assembly && REGION_FINISHED.includes(leaf.finished)))
    && (leaf.builtBy === undefined || (assembly && REGION_BUILT_BY.includes(leaf.builtBy)))
    && (leaf.shape === undefined || (assembly && leaf.kind !== 'void' && isPlainObject(leaf.shape)
      && REGION_SHAPES.includes(leaf.shape.type)
      && Object.keys(leaf.shape).every((key) => ['type', 'topDepth'].includes(key))
      && (leaf.shape.topDepth === undefined || (isFiniteNumber(leaf.shape.topDepth) && leaf.shape.topDepth > 0))))
    && isLeafBlind(leaf.blind)
    && (leaf.purpose === undefined
      || (leaf.kind === 'cabinet' && CABINET_PURPOSE_IDS.has(leaf.purpose))
      || (leaf.kind === 'void' && leaf.purpose === 'sink'))
    && (leaf.sink === undefined || (leaf.purpose === 'sink' && isCellSink(leaf.sink)))
    && (leaf.baseUnder === undefined
      || (['void', 'panel'].includes(leaf.kind) && leaf.baseUnder === true));
}

function isShelves(shelves) {
  return Boolean(shelves) && typeof shelves === 'object' && !Array.isArray(shelves)
    && Object.keys(shelves).every((key) => ['count', 'back', 'bottom', 'top'].includes(key))
    && (shelves.count === undefined
      || (Number.isInteger(shelves.count) && shelves.count >= 1 && shelves.count <= MAX_SHELVES))
    && ['bottom', 'top'].every((key) => shelves[key] === undefined
      || (isFiniteNumber(shelves[key]) && shelves[key] >= 0))
    && typeof shelves.back === 'boolean';
}

function isCellDepth(leaf) {
  return (leaf.depth === undefined || (isFiniteNumber(leaf.depth) && leaf.depth > 0))
    && (leaf.align === undefined || leaf.align === 'face' || leaf.align === 'back');
}

/** SPEC-34 cells: cabinets as before, plus panel, void and shelves; depth and align on any but a void. */
function isCellLeaf(leaf, assembly = false) {
  if (assembly) {
    if (!isLeaf(leaf, true)) return false;
    const { finished, builtBy, shape, ...rest } = leaf;
    void finished;
    void builtBy;
    void shape;
    leaf = rest;
    if (!LEAF_KIND_SET.has(leaf.kind)) return isCellDepth(leaf)
      && Object.keys(leaf).every((key) => ['id', 'kind', 'depth', 'align'].includes(key));
  }
  if (!isCellDepth(leaf)) return false;
  if (leaf.kind === 'cabinet') return isItem({ ...leaf, width: null });
  const keys = assembly && leaf.kind === 'void'
    ? [...CELL_KIND_KEYS.void, 'depth', 'align'] : CELL_KIND_KEYS[leaf.kind];
  return Boolean(keys)
    && Object.keys(leaf).every((key) => keys.includes(key))
    && (leaf.kind !== 'panel'
      || leaf.doors === undefined
      || leaf.doors === 'cover'
      || leaf.doors === 'flush')
    && (leaf.kind !== 'panel' || isExtend(leaf.extend))
    && (leaf.kind !== 'panel' || isPartPick(leaf))
    && (leaf.kind !== 'shelves' || isShelves(leaf.shelves));
}

/** SPEC-33 nested grids: one column of 2+ rows or one row of 2+ columns, no spans. */
function isCellGrid(grid, assembly = false) {
  const stack = grid.cols.length === 1 && grid.rows.length >= 2;
  const row = grid.rows.length === 1 && grid.cols.length >= 2;
  return grid.shape === undefined && (stack || row) && grid.cells.every((cell) => (
    cell.colSpan === 1 && cell.rowSpan === 1
    && ('cols' in cell.node ? isCellGrid(cell.node, assembly) : isCellLeaf(cell.node, assembly))
  ));
}

/** SPEC-34.1: a top-level column may be a cabinet, a filler, or any cell kind. */
function isRootItem(item, assembly = false) {
  if (assembly) {
    const { finished, builtBy, shape, ...rest } = item;
    void finished;
    void builtBy;
    void shape;
    item = rest;
  }
  if (item.kind === 'filler') {
    return isItem(item) && item.depth === undefined && item.align === undefined && isExtend(item.extend);
  }
  if (item.kind === 'cabinet') return isItem(item) && isCellDepth(item);
  const { width, gap, top, bottom, pin, attach, ...leaf } = item;
  void attach;
  void gap;
  void top;
  void bottom;
  return (width === null || (isFiniteNumber(width) && width > 0))
    // A root open cell may carry a pin like a cabinet (pins on opens, 2026-10-28).
    && (pin === undefined || pin === null || (PINNABLE_KINDS.has(item.kind) && isItemPin(pin)))
    && isColumnAttach(item)
    && isCellLeaf(leaf, assembly);
}

/** Round 34.1: the root is one row with no spans; a root cell may be any kind. */
function isRunGrid(grid, assembly = false) {
  return isGridShape(grid, (leaf) => isLeaf(leaf, assembly)) && grid.shape === undefined
    && grid.rows.length === 1
    && grid.cells.every((cell) => (
      cell.colSpan === 1 && cell.rowSpan === 1
      && (!('cols' in cell.node) || isCellGrid(cell.node, assembly))
    ))
    && rootItems(grid).every((item) => isRootItem(item, assembly));
}

function isConnection(connection) {
  return connection === null || (
    Boolean(connection)
    && typeof connection.wallId === 'string'
    && (connection.endpoint === 'start' || connection.endpoint === 'end')
  );
}

/** Validate a persisted opening, including pre-anchor v2/v3 documents. */
function isOpening(opening) {
  return Boolean(opening)
    && typeof opening.id === 'string'
    && (opening.kind === 'door' || opening.kind === 'window')
    && typeof opening.label === 'string'
    && (opening.labelOverride === undefined || opening.labelOverride === null
      || typeof opening.labelOverride === 'string')
    && (opening.measureMode === 'jamb' || opening.measureMode === 'casing')
    && ['width', 'height', 'sillZ', 'offset'].every(
      (key) => isFiniteNumber(opening[key]),
    )
    && (opening.offsetFrom === 'left' || opening.offsetFrom === 'right')
    && (opening.offsetAnchor === undefined
      || opening.offsetAnchor === 'edge'
      || opening.offsetAnchor === 'center')
    && (opening.casing === null || (
      Boolean(opening.casing)
      && isFiniteNumber(opening.casing.width)
      && isFiniteNumber(opening.casing.thickness)
    ))
    && (opening.recessId === undefined || typeof opening.recessId === 'string')
    && (opening.attach === undefined || isAttachment(opening.attach));
}

function isRealEnds(value) {
  return isPlainObject(value) && Object.entries(value).every(([endpoint, real]) => (
    ['start', 'end'].includes(endpoint) && real === true
  ));
}

function isEndPanels(endPanels) {
  return Boolean(endPanels)
    && typeof endPanels === 'object'
    && !Array.isArray(endPanels)
    && ['start', 'end'].every((endpoint) => (
      Object.hasOwn(endPanels, endpoint)
      && (endPanels[endpoint] === null || (
        Boolean(endPanels[endpoint])
        && typeof endPanels[endpoint] === 'object'
        && !Array.isArray(endPanels[endpoint])
        && isPartPick(endPanels[endpoint])
        && Object.hasOwn(endPanels[endpoint], 'width')
        && (endPanels[endpoint].width === null
          || (isFiniteNumber(endPanels[endpoint].width) && endPanels[endpoint].width >= 0))
        && (endPanels[endpoint].frame === undefined
          || FRAME_JOINS.includes(endPanels[endpoint].frame))
      ))
    ));
}

function isLandings(landings) {
  return Boolean(landings)
    && typeof landings === 'object'
    && !Array.isArray(landings)
    && ['start', 'end'].every((endpoint) => (
      Object.hasOwn(landings, endpoint)
      && (landings[endpoint] === null || (
        Boolean(landings[endpoint])
        && typeof landings[endpoint] === 'object'
        && !Array.isArray(landings[endpoint])
        && typeof landings[endpoint].wallId === 'string'
        && (landings[endpoint].side === 'front' || landings[endpoint].side === 'back')
        && typeof landings[endpoint].ref === 'string'
        && ['near', 'far', 'center'].includes(landings[endpoint].to)
        && isFiniteNumber(landings[endpoint].offset)
      ))
    ));
}

function isSoffitAnchor(anchor) {
  return anchor === false || (Boolean(anchor)
    && (anchor.offset === null || isFiniteNumber(anchor.offset))
    && (anchor.to === 'end'
      || (anchor.to === 'wall' && typeof anchor.wallId === 'string')));
}

function isSoffit(soffit) {
  return Boolean(soffit)
    && typeof soffit.id === 'string'
    && (soffit.wallSide === 'front' || soffit.wallSide === 'back')
    && ['x', 'width', 'bottom', 'depth'].every((key) => isFiniteNumber(soffit[key]))
    && SOFFIT_MOLDINGS.includes(soffit.molding)
    && isSoffitAnchor(soffit.anchors?.left)
    && isSoffitAnchor(soffit.anchors?.right);
}

function isRecess(recess) {
  return Boolean(recess)
    && typeof recess.id === 'string'
    && RECESS_KINDS.includes(recess.kind)
    && typeof recess.label === 'string'
    && (recess.wallSide === 'front' || recess.wallSide === 'back')
    && (recess.offsetFrom === 'left' || recess.offsetFrom === 'right')
    && (recess.offsetAnchor === 'edge' || recess.offsetAnchor === 'center')
    && ['offset', 'width', 'bottom', 'depth'].every((key) => isFiniteNumber(recess[key]))
    && recess.width > 0
    && recess.depth > 0
    && recess.bottom >= 0
    && (recess.height === null || (isFiniteNumber(recess.height) && recess.height > 0))
    && RECESS_MOLDINGS.includes(recess.molding);
}

/** Wall items store their shape's zero point in their own face's coordinates (PL5). */
export function isWallItemList(value) {
  if (!Array.isArray(value) || value.length === 0) return false;
  const keys = ['id', 'shapeId', 'wallSide', 'from', 'x', 'attach', 'zFrom', 'z', 'gap'];
  const ids = new Set();
  return Array.from(value).every((item) => {
    if (!isPlainObject(item) || !Object.keys(item).every((key) => keys.includes(key))
      || !['id', 'shapeId'].every((key) => typeof item[key] === 'string' && item[key].length > 0)
      || ids.has(item.id)
      || (item.wallSide !== undefined && item.wallSide !== 'back')
      || !['left', 'right'].includes(item.from)
      || !isFiniteNumber(item.x)
      || (item.attach !== undefined && (!isAttachment(item.attach) || item.attach.at !== 'center'))
      || (item.zFrom !== undefined && item.zFrom !== 'ceiling')
      || !['z', 'gap'].every((key) => isFiniteNumber(item[key]) && item[key] >= 0)) return false;
    ids.add(item.id);
    return true;
  });
}

function isWall(wall, profileKeys = PROFILE_KEYS) {
  return Boolean(wall)
    && (wall.tFiller === undefined || T_FILLER_RUN_VALUES.includes(wall.tFiller))
    && hasStyleRefs(wall)
    && hasPullRefs(wall)
    && typeof wall.id === 'string'
    && typeof wall.name === 'string'
    && (wall.numberOverride === null
      || (Number.isInteger(wall.numberOverride) && wall.numberOverride > 0))
    && typeof wall.elevationForced === 'boolean'
    && (wall.thicknessOverride === undefined || wall.thicknessOverride === null
      || (isFiniteNumber(wall.thicknessOverride) && wall.thicknessOverride >= 0))
    && ['x1', 'y1', 'x2', 'y2', 'height', 'thickness'].every(
      (key) => isFiniteNumber(wall[key]),
    )
    && typeof wall.flipped === 'boolean'
    && isConnection(wall.connections?.start)
    && isConnection(wall.connections?.end)
    && isOptionalHeightProfile(wall.profile, [...profileKeys, ...Object.values(VERIFY_KEYS)])
    && Array.isArray(wall.runs)
    && wall.runs.every(isRun)
    && (wall.items === undefined || isWallItemList(wall.items))
    && (wall.openings === undefined
      || (Array.isArray(wall.openings) && wall.openings.every(isOpening)))
    && (wall.soffits === undefined
      || (Array.isArray(wall.soffits) && wall.soffits.every(isSoffit)))
    && (wall.recesses === undefined
      || (Array.isArray(wall.recesses) && wall.recesses.every(isRecess)))
    && (wall.joints === undefined
      || (Array.isArray(wall.joints) && wall.joints.every((joint) => (
        Boolean(joint)
        && typeof joint.id === 'string'
        && isFiniteNumber(joint.x)
        && (joint.wallSide === undefined || joint.wallSide === 'front' || joint.wallSide === 'back')
      ))))
    && (wall.lines === undefined || (Array.isArray(wall.lines) && wall.lines.every(isLayoutLine)
      && new Set(wall.lines.map((line) => line.id)).size === wall.lines.length))
    && (wall.attach === undefined || isAttachment(wall.attach))
    && (wall.endPanels === undefined || isEndPanels(wall.endPanels))
    && (wall.realEnds === undefined || isRealEnds(wall.realEnds))
    && (wall.endLegs === undefined || isWallEndLegs(wall.endLegs))
    && (wall.landings === undefined || isLandings(wall.landings));
}

function isCrownLine(line) {
  return isPlainObject(line) && typeof line.id === 'string' && line.id.trim().length > 0
    && line.id !== MAIN_CROWN_LINE && isFiniteNumber(line.height) && line.height > 0;
}

/** Drop invalid crown lines and references, and retired wall crown heights on load. */
export function normalizeRoomCrownLines(room) {
  const { crownLines, ...rest } = room;
  const lines = Array.isArray(crownLines) ? crownLines.filter(isCrownLine)
    .map(({ id, height }) => ({ id, height })) : [];
  const ids = new Set([MAIN_CROWN_LINE, ...lines.map(({ id }) => id)]);
  const withValidLine = (value) => {
    const { crownLineId, ...entity } = value;
    return ids.has(crownLineId) ? { ...entity, crownLineId } : entity;
  };
  return {
    ...rest,
    ...(Array.isArray(crownLines) ? { crownLines: lines } : {}),
    walls: Array.isArray(room.walls) ? room.walls.map((wall) => {
      if (!isPlainObject(wall)) return wall;
      return {
        ...withValidLine(wall),
        profile: isPlainObject(wall.profile)
          ? Object.fromEntries(Object.entries(wall.profile).filter(([key]) => key !== 'crownTop'))
          : wall.profile,
        runs: Array.isArray(wall.runs)
          ? wall.runs.map((run) => isPlainObject(run) ? withValidLine(run) : run)
          : wall.runs,
      };
    }) : room.walls,
  };
}

export function isRoom(room, profileKeys = PROFILE_KEYS) {
  return Boolean(room)
    && hasValidSections(room)
    && (room.boxMaterial === undefined || isBoxMaterialPick(room.boxMaterial))
    && (room.finishGroupId === undefined || isFinishGroupId(room.finishGroupId))
    && (room.crownLines === undefined || (Array.isArray(room.crownLines) && room.crownLines.every(isCrownLine)))
    && (() => {
      const ids = new Set([MAIN_CROWN_LINE, ...(room.crownLines ?? []).map(({ id }) => id)]);
      const hasLine = (entity) => entity.crownLineId === undefined || ids.has(entity.crownLineId);
      return Array.isArray(room.walls) && room.walls.every((wall) => wall && hasLine(wall)
        && Array.isArray(wall.runs) && wall.runs.every((run) => run && hasLine(run)));
    })()
    && (room.firstWallId === undefined || typeof room.firstWallId === 'string')
    && (room.tFiller === undefined || T_FILLER_RUN_VALUES.includes(room.tFiller))
    && (room.roomLines === undefined || (Array.isArray(room.roomLines) && room.roomLines.every(isRoomLine)
      && new Set(room.roomLines.map((line) => line.id)).size === room.roomLines.length))
    && (room.settingsOverrides === undefined || (isPlainObject(room.settingsOverrides)
      && hasValidCornerDoorSettings(room.settingsOverrides)
      && hasValidWoodTopCorner(room.settingsOverrides)))
    && (room.doorDetails === undefined || typeof room.doorDetails === 'boolean')
    && (room.doorStyleTags === undefined || typeof room.doorStyleTags === 'boolean')
    && (room.swingMarks === undefined || typeof room.swingMarks === 'boolean')
    && (room.showPulls === undefined || typeof room.showPulls === 'boolean')
    && isDoorStyleList(room.doorStyles)
    && hasStyleRefs(room)
    && typeof room.id === 'string'
    && typeof room.name === 'string'
    && isOptionalHeightProfile(room.profile, [...profileKeys, ...Object.values(VERIFY_KEYS)])
    && isStyle(room.style)
    && Array.isArray(room.walls)
    && Array.isArray(room.wallOrder)
    && room.wallOrder.length === room.walls.length
    && new Set(room.wallOrder).size === room.wallOrder.length
    && room.walls.every((wall) => isWall(wall, profileKeys))
    && (() => {
      const ids = room.walls.flatMap((wall) => wall.runs.flatMap((run) => (run.legs ?? []).map((leg) => leg.id)));
      return new Set(ids).size === ids.length;
    })()
    && room.wallOrder.every((wallId) => room.walls.some((wall) => wall.id === wallId))
    && (room.partNumberStart === undefined
      || (Number.isInteger(room.partNumberStart) && room.partNumberStart > 0))
    && (room.partNumberOverrides === undefined
      || isPartNumberOverrides(room.partNumberOverrides))
    && (room.reportParts === undefined || isReportParts(room.reportParts))
    && (room.reportNote === undefined || isReportText(room.reportNote, 400))
    && (room.combinedElevations === undefined || isCombinedElevations(room.combinedElevations))
    && (room.elevationOptions === undefined || (isPlainObject(room.elevationOptions)
      && Object.values(room.elevationOptions).every((option) => isPlainObject(option)
        && ['section', 'end'].includes(option.returns))))
    && (room.endViews === undefined || (isPlainObject(room.endViews)
      && Object.values(room.endViews).every((choice) => choice === 'on' || choice === 'off')));
}

/** Combined elevations (Kyle 2026-10-16): `{ id, on, faces }` with faces as elevation keys. */
function isCombinedElevations(value) {
  return Array.isArray(value) && value.every((group) => isPlainObject(group)
    && typeof group.id === 'string'
    && typeof group.on === 'boolean'
    && Array.isArray(group.faces)
    && group.faces.every((key) => typeof key === 'string'));
}

function hasValidEnds(settings) {
  return DEFAULT_END_TYPES.has(settings.defaultEnds?.left)
    && DEFAULT_END_TYPES.has(settings.defaultEnds?.right);
}

function hasValidCornerDoorSettings(settings) {
  return (settings.cornerDoors === undefined || registryEntry('cornerDoors').choices.includes(settings.cornerDoors))
    && ['cornerDoorGap', 'cornerDiagonalReveal'].every((key) => settings[key] === undefined
      || (isFiniteNumber(settings[key]) && settings[key] >= 0));
}

function hasValidWoodTopCorner(settings) {
  return settings.woodTopCorner === undefined || registryEntry('woodTopCorner').choices.includes(settings.woodTopCorner);
}

function isSettings(settings, profileKeys = PROFILE_KEYS) {
  return Boolean(settings)
    && isDoorStyle(settings.teamDoorStyle)
    && settings.teamDoorStyle.id === 'default'
    && isVendorList(settings.vendors)
    && isDoorDesignList(settings.doorDesigns)
    && isPullList(settings.pulls)
    && isSlideList(settings.slides)
    && isAccessoryList(settings.accessories)
    && (settings.materials === undefined || isMaterialList(settings.materials))
    && isSectionProfileList(settings.sectionProfiles)
    && isShapeList(settings.shapes)
    && findDoorDesign(settings.teamDoorStyle.designId, settings.doorDesigns) !== null
    && V2_NUMERIC_SETTING_KEYS.every((key) => isFiniteNumber(settings[key]))
    && hasValidCornerDoorSettings(settings)
    && hasValidWoodTopCorner(settings)
    && isCompleteProfile(settings.defaultProfile, profileKeys)
    && typeof settings.snapHeightsToDefaults === 'boolean'
    && typeof settings.autoEndPanelOnFreeEnd === 'boolean'
    && typeof settings.openingsHaveCasing === 'boolean'
    && (settings.defaultOpeningMeasureMode === 'jamb'
      || settings.defaultOpeningMeasureMode === 'casing')
    && hasValidEnds(settings);
}

/** Return whether a value is a valid current elevation document. */
export function isElevationDocument(value) {
  if (!value || value.schemaVersion !== ELEVATION_SCHEMA_VERSION) return false;
  if (!isSettings(value.settings) || !Array.isArray(value.rooms)) return false;
  if (!value.rooms.every((room) => isRoom(room))) return false;
  if (value.view !== 'plan' && value.view !== 'elevation') return false;
  if (value.activeRoomId !== null && typeof value.activeRoomId !== 'string') return false;
  const activeRoom = value.activeRoomId === null
    ? null
    : value.rooms.find((room) => room.id === value.activeRoomId);
  if (value.activeRoomId !== null && !activeRoom) return false;
  if (value.activeWallId !== null && typeof value.activeWallId !== 'string') return false;
  return value.activeWallId === null
    || Boolean(activeRoom?.walls.some((wall) => wall.id === value.activeWallId));
}

