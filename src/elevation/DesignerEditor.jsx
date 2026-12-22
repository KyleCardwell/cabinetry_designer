import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { setActiveEndView, setTool } from './store/elevationSlice.js';
import { selectSettings } from './store/selectors.js';
import ElevationCanvas from './components/ElevationCanvas.jsx';
import EndViewCanvas from './components/EndViewCanvas.jsx';
import AssemblySideView from './components/AssemblySideView.jsx';
import EndViewsPanel from './components/EndViewsPanel.jsx';
import SectionsPanel from './components/SectionsPanel.jsx';
import { endViewLetters, endViews } from './model/endViews.js';
import { sectionNumbers } from './model/sections.js';
import { wallLabel } from './model/topology.js';
import MessageToast from './components/MessageToast.jsx';
import ElevationToolbar from './components/ElevationToolbar.jsx';
import ExportDxfButton from './components/ExportDxfButton.jsx';
import PaperSizeSelect from './components/PaperSizeSelect.jsx';
import ReportsButton from '../reports/ReportsButton.jsx';
import MissingDoorDesignsNotice from './components/MissingDoorDesignsNotice.jsx';
import MissingPullsNotice from './components/MissingPullsNotice.jsx';
import MissingSlidesNotice from './components/MissingSlidesNotice.jsx';
import MissingAccessoriesNotice from './components/MissingAccessoriesNotice.jsx';
import JsonToggle from './components/JsonToggle.jsx';
import PropertiesPanel from './components/PropertiesPanel.jsx';
import RoomHeightsPanel from './components/RoomHeightsPanel.jsx';
import RoomPartNumbersPanel from './components/RoomPartNumbersPanel.jsx';
import RoomStylePanel from './components/RoomStylePanel.jsx';
import RoomDoorStylesPanel from './components/RoomDoorStylesPanel.jsx';
import RoomFinishGroupsPanel from './components/RoomFinishGroupsPanel.jsx';
import RoomPicker from './components/RoomPicker.jsx';
import RunWidthPrompt from './components/RunWidthPrompt.jsx';
import SampleRunsButton from './components/SampleRunsButton.jsx';
import SettingsDrawer from './components/SettingsDrawer.jsx';
import usePanelState from './components/panel/usePanelState.js';
import WallList from './components/WallList.jsx';
import PanelSection from './components/panel/PanelSection.jsx';
import { resolveWall } from './model/room.js';
import { isAssembly } from './model/assemblies.js';
import { wallViewForRun } from './model/wallSides.js';
import PlanCanvas from './plan/PlanCanvas.jsx';

export default function DesignerEditor({ mode = 'lab', header = null, banners = null, readOnly = false }) {
  const dispatch = useDispatch();
  const roomMode = mode === 'room';
  const [settingsOpen, setSettingsOpen] = usePanelState('settingsDrawer', false);
  const elevationCanvasRef = useRef(null);
  const [fitRequest, setFitRequest] = useState(0);
  const [elevationZoom, setElevationZoom] = useState(1);
  const {
    rooms,
    activeRoomId,
    activeWallId,
    activeWallSide,
    activeEndView,
    view,
    selection,
  } = useSelector((state) => state.elevation);
  const settings = useSelector(selectSettings);
  const activeRoom = rooms.find((room) => room.id === activeRoomId) ?? null;
  const shownEndView = useMemo(() => {
    if (!activeRoom || !activeEndView) return null;
    const section = activeRoom.sections?.find(({ id }) => activeEndView === `section:${id}`);
    if (section) return { key: activeEndView, section,
      label: wallLabel(activeRoom, activeRoom.walls.find(({ id }) => id === section.wallId)) };
    return endViews(activeRoom, settings)
      .find((candidate) => candidate.key === activeEndView && candidate.shown) ?? null;
  }, [activeRoom, activeEndView, settings]);
  const endLetter = useMemo(() => shownEndView
    ? shownEndView.section ? sectionNumbers(activeRoom).get(shownEndView.section.id)
      : endViewLetters(activeRoom, settings).get(shownEndView.key) : null, [activeRoom, shownEndView, settings]);
  const activeWall = useMemo(() => resolveWall(
    activeRoom,
    activeRoom?.walls.find((wall) => wall.id === activeWallId) ?? null,
    activeWallSide,
  ), [activeRoom, activeWallId, activeWallSide]);
  const selectedRunWall = useMemo(() => {
    if (!activeWall || selection.wallId !== activeWall.id || activeWall.thickness !== 0
      || activeWall.runs.some(({ id }) => id === selection.runId)) return activeWall;
    const hood = activeWall.sideSource.runs.find((run) => run.id === selection.runId
      && run.assembly?.preset === 'hood');
    return hood ? { ...wallViewForRun(activeWall, hood), length: activeWall.length } : activeWall;
  }, [activeWall, selection.wallId, selection.runId]);
  const selectedRun = selection.wallId === selectedRunWall?.id
    ? selectedRunWall.runs.find(({ id }) => id === selection.runId) : null;

  useEffect(() => {
    if (readOnly) dispatch(setTool('select'));
  }, [dispatch, readOnly]);

  useEffect(() => {
    if (activeEndView && !shownEndView) dispatch(setActiveEndView(null));
  }, [activeEndView, shownEndView, dispatch]);

  const roomPanels = (
    <>
      <fieldset disabled={roomMode && readOnly} className="space-y-5">
        <PanelSection id="left.walls" title="Walls">
          <WallList />
        </PanelSection>
        <EndViewsPanel room={activeRoom} settings={settings} readOnly={readOnly} />
      </fieldset>
      <SectionsPanel room={activeRoom} />
      <fieldset disabled={roomMode && readOnly} className="space-y-5">
        {activeRoom && <>
          <PanelSection
            id="left.heights"
            title="Room heights"
            badge={Object.values(activeRoom.profile ?? {}).filter((value) => value !== undefined).length}
          >
            <RoomHeightsPanel />
          </PanelSection>
          <PanelSection
            id="left.style"
            title="Style & door styles"
            defaultOpen={false}
            badge={Object.values(activeRoom.style ?? {}).filter((value) => value != null).length}
          >
            <div className="space-y-3">
              <RoomStylePanel />
              <RoomDoorStylesPanel />
              <RoomFinishGroupsPanel />
            </div>
          </PanelSection>
          <PanelSection id="left.parts" title="Part numbers & report" defaultOpen={false}>
            <RoomPartNumbersPanel />
          </PanelSection>
        </>}
      </fieldset>
    </>
  );

  return (
    <div className="flex h-full min-h-0 bg-gray-900 text-gray-100">
      <aside className="w-80 shrink-0 flex flex-col overflow-y-auto border-r border-gray-700 bg-gray-800/60 p-4">
        <div className="mb-5">
          {roomMode ? header : (
            <>
              <p className="text-xs font-medium uppercase tracking-[0.18em] text-blue-400">Elevation Lab</p>
              <p className="mt-1 text-xs text-gray-500">Scratch walls and cabinet runs</p>
            </>
          )}
          <div className="mt-3 flex flex-wrap items-center gap-2" aria-label="Room outputs">
            <PaperSizeSelect />
            <ExportDxfButton />
            <ReportsButton />
          </div>
        </div>
        <div className="space-y-5">
          {!roomMode && <RoomPicker />}
          {roomPanels}
          {!roomMode && <SampleRunsButton />}
          <JsonToggle />
        </div>
        <button
          type="button"
          aria-expanded={settingsOpen}
          onClick={() => setSettingsOpen((open) => !open)}
          className="mt-auto w-full border-t border-gray-700 pt-4 text-left text-sm font-semibold text-gray-300"
        >
          Settings
        </button>
      </aside>

      <section className="flex min-w-0 flex-1 flex-col">
        <ElevationToolbar
          onZoomToFit={() => setFitRequest((value) => value + 1)}
          onZoomIn={() => elevationCanvasRef.current?.zoomIn()}
          onZoomOut={() => elevationCanvasRef.current?.zoomOut()}
          zoom={elevationZoom}
          readOnly={readOnly}
          endView={shownEndView}
          endViewLetter={endLetter}
        />
        {roomMode && banners}
        <MissingDoorDesignsNotice />
        <MissingPullsNotice />
        <MissingSlidesNotice />
        <MissingAccessoriesNotice />
        <div className="relative min-h-0 flex-1">
          <SettingsDrawer shopStandards={!roomMode} readOnly={readOnly} />
          <MessageToast />
          <RunWidthPrompt />
          {view === 'plan' ? (
            <PlanCanvas fitRequest={fitRequest} />
          ) : shownEndView ? (
            <EndViewCanvas
              ref={elevationCanvasRef}
              key={`${activeRoomId}:${shownEndView.key}`}
              room={activeRoom}
              endView={shownEndView}
              settings={settings}
              fitRequest={fitRequest}
              onZoomChange={setElevationZoom}
            />
          ) : (
            <ElevationCanvas
              ref={elevationCanvasRef}
              room={activeRoom}
              wall={activeWall}
              settings={settings}
              fitRequest={fitRequest}
              onZoomChange={setElevationZoom}
            />
          )}
          {view !== 'plan' && !shownEndView && isAssembly(selectedRun) && (
            <AssemblySideView room={activeRoom} wall={selectedRunWall} run={selectedRun}
              settings={settings} selectedRegionId={selection.pieceId} />
          )}
        </div>
      </section>

      {(!shownEndView || shownEndView.section) && <PropertiesPanel readOnly={roomMode && readOnly} />}
    </div>
  );
}
