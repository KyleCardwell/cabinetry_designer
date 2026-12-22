import { createSlice } from '@reduxjs/toolkit';
import { DEFAULT_PREFS, DEFAULT_SETTINGS } from '../model/constants.js';
import { effectiveSettings } from '../model/effectiveSettings.js';
import { syncRoom } from '../model/room.js';
import { defaultElevationFace } from '../model/topology.js';
import {
  ELEVATION_SCHEMA_VERSION,
  loadElevationDocument,
  readElevationDocument,
} from './persistence.js';
import {
  copySettings,
  createRoom,
} from './slices/helpers.js';
import { roomReducers } from './slices/rooms.js';
import { wallReducers } from './slices/walls.js';
import { featureReducers } from './slices/features.js';
import { lineReducers } from './slices/lines.js';
import { sectionReducers } from './slices/sections.js';
import { runReducers } from './slices/runs.js';
import { itemReducers } from './slices/items.js';
import { cellReducers } from './slices/cells.js';
import { styleReducers } from './slices/styles.js';
import { doorStyleReducers } from './slices/doorStyles.js';
import { layerDoorStyleReducers } from './slices/layerDoorStyles.js';
import { finishGroupReducers } from './slices/finishGroups.js';
import { boxMaterialReducers } from './slices/boxMaterials.js';
import { doorDesignReducers } from './slices/doorDesigns.js';
import { pullReducers } from './slices/pulls.js';
import { slideReducers } from './slices/slides.js';
import { accessoryReducers } from './slices/accessories.js';
import { vendorReducers } from './slices/vendors.js';
import { sectionProfileReducers } from './slices/sectionProfiles.js';
import { shapeReducers } from './slices/shapes.js';
import { libraryReducers } from './slices/library.js';
import { uiReducers } from './slices/ui.js';
import { cloudReducers, registerInitialStateBuilder } from './slices/cloud.js';

/** Create the elevation slice's initial persisted and transient state. */
export function createInitialElevationState(document = loadElevationDocument()) {
  const settings = copySettings(document?.settings ?? DEFAULT_SETTINGS);
  for (const key of Object.keys(DEFAULT_PREFS)) delete settings[key];
  const prefs = { ...DEFAULT_PREFS };
  const fallbackRoom = document ? null : createRoom('Room 1', settings);
  // Derived fields aren't saved (SPEC-39.1): rebuild them, or recess runs load at the wall face.
  const rooms = (document?.rooms ?? [fallbackRoom]).map((room) => syncRoom(room, effectiveSettings({ settings, prefs }, room)));
  const activeRoomId = document ? document.activeRoomId : fallbackRoom.id;
  const activeRoom = rooms.find((room) => room.id === activeRoomId) ?? null;
  const emptyActiveRoom = Boolean(activeRoom && activeRoom.walls.length === 0);
  const openFace = document?.view === 'elevation' && !document.activeWallId
    ? defaultElevationFace(activeRoom)
    : null;
  const activeWallId = document ? document.activeWallId ?? openFace?.wallId ?? null : null;
  return {
    schemaVersion: ELEVATION_SCHEMA_VERSION,
    settings,
    prefs,
    // Project / phase overrides (SPEC-DB4): `{ id, values }` or null. Never saved to localStorage.
    layers: { project: null, phase: null },
    // Where settings and the library come from (SPEC-DB4): 'local' = this browser's
    // localStorage document (Elevation Lab sandbox), 'cloud' = the team's Supabase rows,
    // 'version' = one issued room version with its own frozen settings (SPEC-DB8a, read-only).
    source: 'local',
    cloud: null,
    teamServices: [],
    workspace: { loading: false, error: null },
    rooms,
    activeRoomId,
    activeWallId,
    activeEndView: null,
    activeWallSide: openFace?.side ?? 'front',
    view: emptyActiveRoom ? 'plan' : document?.view ?? 'plan',
    selection: {
      runId: null,
      pieceId: null,
      openingId: null,
      soffitId: null,
      recessId: null,
      wallId: document?.view === 'elevation' ? activeWallId : null,
    },
    facePath: null,
    doorsOff: false,
    interiorPath: null,
    interiorDivider: null,
    tool: emptyActiveRoom ? 'wall' : 'select',
    itemShapeId: null,
    message: null,
    // Hold-refusal corner action (WL3). Never saved; shown only for its matching message.
    messageAction: null,
    // Center-over pick mode (CV1): `{ wallId, runId }` or null. Never saved.
    centerPick: null,
    // Typed-width prompt (LL6): `{ roomId, wallId, runId, width, grow }` or null. Never saved.
    widthPrompt: null,
    // Copy / paste buffer (MR5): `{ kind, data }` or null. Never saved; kept across room loads.
    clipboard: null,
  };
}

registerInitialStateBuilder(createInitialElevationState);

const stored = readElevationDocument();

const elevationSlice = createSlice({
  name: 'elevation',
  initialState: { ...createInitialElevationState(stored.document), message: stored.message },
  reducers: {
    ...roomReducers,
    ...wallReducers,
    ...featureReducers,
    ...lineReducers,
    ...sectionReducers,
    ...runReducers,
    ...itemReducers,
    ...cellReducers,
    ...styleReducers,
    ...doorStyleReducers,
    ...layerDoorStyleReducers,
    ...finishGroupReducers,
    ...boxMaterialReducers,
    ...doorDesignReducers,
    ...pullReducers,
    ...slideReducers,
    ...accessoryReducers,
    ...vendorReducers,
    ...sectionProfileReducers,
    ...shapeReducers,
    ...libraryReducers,
    ...uiReducers,
    ...cloudReducers,
  },
});

export const {
  addRoom,
  renameRoom,
  deleteRoom,
  setActiveRoom,
  setRoomSetting,
  setRoomTFiller,
  addCrownLine,
  updateCrownLine,
  deleteCrownLine,
  updateRoomProfile,
  useAutoHeightsForRoom,
  setRoomPartNumberStart,
  setPartNumberOverride,
  setReportPartField,
  setRoomReportNote,
  centerRoomOnOrigin,
  addWall,
  addWallItem,
  updateWallItem,
  removeWallItem,
  addWallSegment,
  moveWallEndpoint,
  moveWallGroup,
  moveWallPerpendicular,
  connectWalls,
  disconnectWallEndpoint,
  landWallEndpoint,
  makeWallCorner,
  extendPastCorner,
  setWallLength,
  setWallCornerAngle,
  setWallTFiller,
  setWallEndPanel,
  setWallRealEnd,
  setWallEndLegs,
  setWallLanding,
  detachWallLanding,
  makeWallFirst,
  updateWall,
  setWallCrownLine,
  deleteWall,
  setActiveWall,
  setActiveWallSide,
  setCombinedElevation,
  setCombinedFace,
  setElevationOption,
  setEndView,
  flipWall,
  addRun,
  addSoffit,
  updateSoffit,
  setSoffitAnchor,
  deleteSoffit,
  addRecess,
  updateRecess,
  resizeRecess,
  deleteRecess,
  setRunRecess,
  addOpening,
  updateOpening,
  resizeOpening,
  setOpeningMeasureMode,
  setOpeningOffsetAnchor,
  setOpeningOffsetSide,
  moveOpening,
  deleteOpening,
  replaceRun,
  updateRun,
  deleteRun,
  setRunEnd,
  setRunEndGap,
  setRunType,
  setRunHeightMode,
  setRunCrownLine,
  setRunOverride,
  setRunTopOverhang,
  toggleRunWaterfall,
  setRunWaterfallBaseToLeg,
  addBaseCutout,
  updateBaseCutout,
  removeBaseCutout,
  addRunLegs,
  setRunEndLegs,
  applyRunLegPreset,
  updateRunLeg,
  removeRunLeg,
  addTopSegment,
  updateTopSegment,
  removeTopSegment,
  setRunAnchor,
  joinRunEdges,
  setRunJointOffset,
  joinRunStack,
  setRunStackOffset,
  freeRunStack,
  dissolveJoint,
  resizeRun,
  replaceWallLayout,
  setRunCornerClearance,
  setRunBlind,
  setRunEndFiller,
  setAutoCount,
  setMaxCabinetWidth,
  setRunSeamGap,
  setRunHoldWidth,
  setRunWidthFrom,
  applyRunWidthChoice,
  openRunWidthPrompt,
  closeRunWidthPrompt,
  setRunTFiller,
  setItemTFiller,
  setItemWidth,
  setColumnStep,
  setItemPin,
  addLayoutLine,
  addRoomLine,
  updateRoomLine,
  deleteRoomLine,
  addSection,
  updateSection,
  deleteSection,
  promoteLayoutLine,
  updateLayoutLine,
  deleteLayoutLine,
  setAttachment,
  setWallAttachment,
  attachOpeningToNewLine,
  attachRunToNewLine,
  centerRunOnLine,
  attachColumnToNewLine,
  attachColumnToOpening,
  setItemAbsorb,
  setCabinetPurpose,
  setCellSink,
  setCabinetSlide,
  setCabinetRolloutSetback,
  setCabinetBox,
  setItemInterior,
  setItemShelves,
  lockItem,
  unlockItem,
  splitItem,
  addItemAfter,
  removeItem,
  pasteColumn,
  applyColumnToRun,
  removeColumn,
  splitCell,
  removeCell,
  equalizeCells,
  unsplitCell,
  setTrackSize,
  setTrackGap,
  setCellBlind,
  setCellKind,
  setRegionFields,
  setCellDepth,
  setInsideEnd,
  setStepEnd,
  setCellBaseUnder,
  setCellShelves,
  wrapCell,
  setPanelType,
  addPanel,
  setPanelDoors,
  setRunEndExtend,
  setCellExtend,
  setItemFace,
  setFaceDrawerBox,
  setRoomStyle,
  setRunStyle,
  setRunFaceOptions,
  setRunBottom,
  setItemStyle,
  setItemReveals,
  addDoorStyle,
  updateDoorStyle,
  deleteDoorStyle,
  addLayerDoorStyle,
  updateLayerDoorStyle,
  deleteLayerDoorStyle,
  setLayerDoorStylePick,
  importDoorDesigns,
  importLibrary,
  addDoorDesign,
  updateDoorDesign,
  deleteDoorDesign,
  setPullPick,
  setCabinetPullHeight,
  moveMissingPull,
  moveMissingSlide,
  moveMissingAccessory,
  addPull,
  updatePull,
  deletePull,
  addSlide,
  updateSlide,
  deleteSlide,
  addAccessory,
  updateAccessory,
  deleteAccessory,
  addVendor,
  updateVendor,
  deleteVendor,
  moveVendor,
  setTeamDoorStyle,
  moveMissingDoorDesign,
  addSectionProfile,
  updateSectionProfile,
  setSectionProfileArchived,
  deleteSectionProfile,
  importSectionProfiles,
  addShape,
  updateShape,
  setShapeArchived,
  deleteShape,
  setDoorStylePick,
  addLayerFinishGroup,
  updateLayerFinishGroup,
  deleteLayerFinishGroup,
  setLayerFinishGroupPick,
  setFinishGroupPick,
  setPartFinishGroup,
  setLayerBoxMaterial,
  setBoxMaterialPick,
  setRoomDoorDrawing,
  setPartStyle,
  setFacePath,
  setDoorsOff,
  setInteriorPath,
  setSelection,
  clearSelection,
  setClipboard,
  setTool,
  setItemTool,
  setMessage,
  startCenterPick,
  endCenterPick,
  setView,
  setActiveEndView,
  setPref,
  setSetting,
  updateSettings,
  setLayerSetting,
  localWorkspaceLoaded,
  cloudWorkspaceLoading,
  cloudWorkspaceFailed,
  cloudWorkspaceLoaded,
  layersLoaded,
  cloudSaved,
  cloudSaveStatus,
  cloudRoomLoaded,
  cloudRoomRecovered,
  cloudRoomPatch,
  roomVersionLoaded,
} = elevationSlice.actions;

/**
 * Read-only rooms (SPEC-DB6a.1): while `cloud.room.readOnly` is set, every action that edits
 * the room is ignored, wherever it comes from. Built from the room-editing reducer groups, so
 * a reducer added to one of them is covered too. Selection, views, prefs, the library, shop
 * settings and the cloud bookkeeping still work.
 */
const VIEW_ONLY_ROOM_ACTIONS = new Set(['setActiveRoom', 'setActiveWall', 'setActiveWallSide']);
export const ROOM_EDIT_ACTION_TYPES = new Set([
  ...[roomReducers, wallReducers, featureReducers, lineReducers, sectionReducers, runReducers, itemReducers, cellReducers, styleReducers, doorStyleReducers]
    .flatMap((group) => Object.keys(group))
    .filter((name) => !VIEW_ONLY_ROOM_ACTIONS.has(name)),
  'moveMissingDoorDesign',
  'setPullPick',
  'setBoxMaterialPick',
  'setCabinetPullHeight',
  'moveMissingPull',
  'moveMissingSlide',
  'moveMissingAccessory',
  'cloudRoomRecovered',
].map((name) => `${elevationSlice.name}/${name}`));

/**
 * An issued version (SPEC-DB8a, `source: 'version'`) is frozen: besides the room edits, its
 * settings snapshot and library can't be changed either (nothing would save them anyway).
 */
const VERSION_LOCKED_ACTION_TYPES = new Set([
  ...ROOM_EDIT_ACTION_TYPES,
  ...[doorDesignReducers, layerDoorStyleReducers, sectionProfileReducers, shapeReducers, pullReducers, slideReducers, accessoryReducers, vendorReducers].flatMap((group) => Object.keys(group))
    .map((name) => `${elevationSlice.name}/${name}`),
  ...['setSetting', 'updateSettings', 'setLayerSetting', 'setLayerBoxMaterial'].map((name) => `${elevationSlice.name}/${name}`),
]);

export default function elevationReducer(state, action) {
  if (state?.cloud?.room?.readOnly && ROOM_EDIT_ACTION_TYPES.has(action.type)) return state;
  if (state?.source === 'version' && VERSION_LOCKED_ACTION_TYPES.has(action.type)) return state;
  return elevationSlice.reducer(state, action);
}
