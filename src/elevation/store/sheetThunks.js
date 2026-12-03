import { getDesignApi } from '../../api/designApi.js';
import { drawingErrorMessage, requestPhaseSheets, saveBlob } from '../../api/drawings.js';
import { cleanOverrides } from '../model/settingsResolve.js';
import { settingsFromSnapshot } from '../model/settingsSnapshot.js';
import { roomFromDocument } from './persistence.js';
import { projectAddress } from '../model/designProjects.js';
import { sheetsZipName } from '../model/drawingPayload.js';
import { phaseSheetSet, printableRooms, sheetPrintSummary } from '../model/sheetSet.js';
import {
  liveAssignment, roomChanged, sheetRequest, sheetPagesView, staleFiles,
  moveRoomToPage as movePages,
} from '../model/sheetPages.js';
import { cloudSync } from './cloudSync.js';

const fail = (message) => ({ ok: false, message });
const printFailure = (error) => fail(`Couldn't print sheets: ${error.message}`);
const checked = (reply) => {
  if (!reply.ok) throw new Error(reply.message);
  return reply;
};

/** Every operation judges the complete phase after pending room saves have finished. */
async function loadPhaseSheets({ estProjectId, phaseId }, getState, extra) {
  const state = getState().elevation;
  if (state.source !== 'cloud' || !state.cloud?.teamId || state.workspace?.loading) return fail('Open the shop data first.');
  const flushed = await (extra?.sync ?? cloudSync).flush();
  if (!flushed.ok) return fail(flushed.message ?? getState().elevation.cloud?.error?.message
    ?? 'Some changes aren\'t saved yet. Settle the save message, then try again.');
  const api = await (extra?.getDesignApi ?? getDesignApi)();
  const { project } = checked(await api.getProject(estProjectId));
  if (!project) return fail("Couldn't print sheets: That project is not in the designer.");
  const phase = project.phases?.find((entry) => entry.phase_id === phaseId);
  if (!phase) return fail("Couldn't print sheets: That phase is not in this project.");
  if (phase.archived_at) return fail("Couldn't print sheets: This phase is archived.");
  const liveRooms = printableRooms(phase);
  if (!liveRooms.length) return fail(`No rooms to print in ${phase.name}.`);
  if (liveRooms.length > 40) return fail(`${phase.name} has ${liveRooms.length} rooms; sheets print at most 40.`);

  const [history, versions] = await Promise.all([
    Promise.resolve().then(() => api.listSheetIssues(phaseId)).then(checked),
    Promise.all(liveRooms.map(async (room) => {
      const { rows } = checked(await api.listRoomVersions(room.room_id));
      const latest = rows.reduce((last, row) => !last || row.seq > last.seq ? row : last, null);
      return latest ? { row: checked(await api.getRoomVersion(latest.version_id)).version, issued: true }
        : { row: null, issued: false };
    })),
  ]);
  const changedIds = new Set();
  const notes = [];
  const lastVersions = new Map();
  liveRooms.forEach((room, index) => {
    const { row, issued } = versions[index];
    let frozen = null;
    if (row) {
      const snapshot = settingsFromSnapshot(row.settings_snapshot);
      if (snapshot.ok && roomFromDocument(row.document, row.schema_version, snapshot.settings).ok) frozen = snapshot;
    }
    // A missing row after a listed version is unreadable, just like an invalid snapshot.
    if (issued && !frozen) notes.push(room.room_id);
    if (roomChanged(room, row) || (issued && !frozen)) changedIds.add(room.room_id);
    lastVersions.set(room.room_id, { row, frozen });
  });
  const liveRoomIds = liveRooms.map(({ room_id }) => room_id);
  return {
    ok: true, api, project, phase, liveRooms, liveRoomIds, lastVersions, changedIds, notes,
    issues: history.rows, pagesVersion: phase.sheet_pages_version,
    ...liveAssignment(phase.sheet_pages, liveRoomIds),
  };
}

function pageResult(loaded) {
  return {
    ok: true, saved: loaded.assignment !== null, pagesVersion: loaded.pagesVersion,
    view: sheetPagesView(loaded), notes: loaded.notes,
  };
}

export function loadSheetPages(args) {
  return async (_dispatch, getState, extra) => {
    try {
      const loaded = await loadPhaseSheets(args, getState, extra);
      return loaded.ok ? pageResult(loaded) : loaded;
    } catch (error) {
      return printFailure(error);
    }
  };
}

/** Changed rooms use current saved drawings; other rooms use their last issued snapshot. */
export function printPhaseSheets({ estProjectId, phaseId, mode = 'all', picked = [], repack = false }) {
  return async (_dispatch, getState, extra) => {
    try {
      const loaded = await loadPhaseSheets({ estProjectId, phaseId }, getState, extra);
      if (!loaded.ok) return loaded;
      const request = sheetRequest({ ...loaded, mode, picked, repack });
      if (request.nothing) return fail('Nothing changed since the last issue.');
      const { api, liveRooms, lastVersions, project, phase } = loaded;
      const sent = new Set(request.sendIds);
      const [rooms, logo] = await Promise.all([
        Promise.all(liveRooms.filter(({ room_id }) => sent.has(room_id)).map(async (listed) => {
          const flags = request.roomFlags[listed.room_id];
          if (flags.changed) {
            const { room: row } = checked(await api.getRoom(listed.room_id));
            if (!row || row.phase_id !== phaseId) throw new Error(`${listed.name} is not in this phase.`);
            return { row: { ...row, name: listed.name }, ...flags };
          }
          const { row: version, frozen } = lastVersions.get(listed.room_id);
          return { row: { room_id: listed.room_id, name: listed.name,
            document: version.document, schema_version: version.schema_version }, frozen, ...flags };
        })),
        Promise.resolve().then(() => api.loadTeamLogo(getState().elevation.cloud.teamId)).catch(() => null),
      ]);
      const { settings, prefs } = getState().elevation;
      const built = phaseSheetSet({
        ...request,
        project: { name: project.project.est_project_name ?? '', address: projectAddress(project.project) },
        phaseName: phase.name, rooms, liveRooms, settings, prefs,
        layers: {
          project: { id: estProjectId, values: cleanOverrides(project.design?.overrides, 'project'), version: project.design?.version ?? 1 },
          phase: { id: phaseId, values: cleanOverrides(phase.overrides, 'phase'), version: phase.version },
        },
        date: new Date(), logoSvg: logo?.ok ? logo.svg : null,
      });
      if (!built.ok) return built;
      let result;
      try {
        result = await requestPhaseSheets(built.payload);
      } catch (error) {
        return fail(`Sheet print failed: ${await drawingErrorMessage(error)}`);
      }
      const zipName = sheetsZipName(built.payload.sheet.jobName);
      saveBlob(result.blob, zipName);
      return { ok: true, assignment: result.assignment, repack, lines: sheetPrintSummary({
        zipName, pages: result.pages, flags: result.flags, names: built.names,
        notes: loaded.notes.filter((id) => sent.has(id)),
        stale: staleFiles({ issues: loaded.issues, printed: result.pages, assignment: result.assignment ?? request.assignment, repack }),
      }) };
    } catch (error) {
      return printFailure(error);
    }
  };
}

export function moveRoomToPage({ estProjectId, phaseId, roomId, target, fromAssignment = null }) {
  return async (_dispatch, getState, extra) => {
    if (!getState().auth?.permissions?.edit) return fail("You don't have permission to move rooms.");
    try {
      const args = { estProjectId, phaseId };
      const loaded = await loadPhaseSheets(args, getState, extra);
      if (!loaded.ok) return loaded;
      if (!loaded.liveRoomIds.includes(roomId)) return fail("Couldn't print sheets: That room is not in this phase.");
      const live = loaded.assignment ? loaded : liveAssignment(fromAssignment, loaded.liveRoomIds);
      const base = live.assignment ? { ...live.assignment, movedIn: live.movedIn } : null;
      const next = movePages(base, roomId, target);
      if (!next) return { ok: true, unchanged: true };
      const reply = await loaded.api.saveSheetPages(phaseId, next, loaded.pagesVersion);
      if (reply.ok) return reply;
      if (reply.reason !== 'conflict') return printFailure(new Error(reply.message));
      const reloaded = await loadPhaseSheets(args, getState, extra);
      if (!reloaded.ok) return reloaded;
      const who = reply.updated_by_name ?? 'someone else';
      const when = reply.updated_at ? new Date(reply.updated_at).toLocaleString() : 'an unknown time';
      return { ...pageResult(reloaded), ok: false, reason: 'conflict',
        message: `The pages were changed by ${who} at ${when}. They have been reloaded; try again.` };
    } catch (error) {
      return printFailure(error);
    }
  };
}
