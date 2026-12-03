import { getDesignApi } from '../../api/designApi.js';
import { drawingErrorMessage, requestPhaseSheets, saveBlob } from '../../api/drawings.js';
import { cleanOverrides } from '../model/settingsResolve.js';
import { versionFromRow } from '../model/roomVersions.js';
import { projectAddress } from '../model/designProjects.js';
import { sheetsZipName } from '../model/drawingPayload.js';
import { phaseSheetSet, printableRooms, sheetPrintSummary } from '../model/sheetSet.js';
import { cloudSync } from './cloudSync.js';

// Temporary adapter for the current print flow; the page loader replaces it next.
/** One revision line per label, ordered by its earliest issue across the phase. */
function roomRevisionLines(versionLists) {
  const issued = new Map();
  for (const versions of versionLists) {
    for (const { label, issuedAt } of versions) {
      const time = new Date(issuedAt).getTime();
      if (!issued.has(label) || time < issued.get(label)) issued.set(label, time);
    }
  }
  return [...issued].sort(([a, at], [b, bt]) => at - bt || a.localeCompare(b))
    .map(([label]) => label.slice(0, 80)).slice(-50);
}

/** Print a fresh phase's saved drawings; viewers can print without opening any room. */
export function printPhaseSheets({ estProjectId, phaseId }) {
  return async (_dispatch, getState, extra) => {
    const fail = (message) => ({ ok: false, message });
    const state = getState().elevation;
    const teamId = state.cloud?.teamId;
    if (state.source !== 'cloud' || !teamId || state.workspace?.loading) return fail('Open the shop data first.');
    try {
      const flushed = await (extra?.sync ?? cloudSync).flush();
      if (!flushed.ok) return fail(flushed.message ?? getState().elevation.cloud?.error?.message
        ?? 'Some changes aren\'t saved yet. Settle the save message, then try again.');
      const api = await (extra?.getDesignApi ?? getDesignApi)();
      const reply = await api.getProject(estProjectId);
      if (!reply.ok) return fail(`Couldn't print sheets: ${reply.message}`);
      const project = reply.project;
      if (!project) return fail("Couldn't print sheets: That project is not in the designer.");
      const phase = project.phases?.find((entry) => entry.phase_id === phaseId);
      if (!phase) return fail("Couldn't print sheets: That phase is not in this project.");
      if (phase.archived_at) return fail("Couldn't print sheets: This phase is archived.");
      const rooms = printableRooms(phase);
      if (!rooms.length) return fail(`No rooms to print in ${phase.name}.`);
      if (rooms.length > 40) return fail(`${phase.name} has ${rooms.length} rooms; sheets print at most 40.`);

      const [roomReplies, histories, logo] = await Promise.all([
        Promise.all(rooms.map(({ room_id }) => api.getRoom(room_id))),
        Promise.allSettled(rooms.map(({ room_id }) => api.listRoomVersions(room_id))),
        Promise.resolve().then(() => api.loadTeamLogo(teamId)).catch(() => null),
      ]);
      const failed = roomReplies.find((entry) => !entry.ok);
      if (failed) return fail(`Couldn't print sheets: ${failed.message}`);
      for (let i = 0; i < rooms.length; i += 1) {
        const row = roomReplies[i].room;
        if (!row || row.phase_id !== phaseId) return fail(`Couldn't print sheets: ${rooms[i].name} is not in this phase.`);
      }
      const { settings, prefs } = getState().elevation;
      const built = phaseSheetSet({
        project: { name: project.project.est_project_name ?? '', address: projectAddress(project.project) },
        phaseName: phase.name,
        rooms: roomReplies.map(({ room: row }) => ({ row })),
        settings,
        prefs,
        layers: {
          project: { id: estProjectId, values: cleanOverrides(project.design?.overrides, 'project'), version: project.design?.version ?? 1 },
          phase: { id: phaseId, values: cleanOverrides(phase.overrides, 'phase'), version: phase.version },
        },
        date: new Date(),
        logoSvg: logo?.ok ? logo.svg : null,
      });
      if (!built.ok) return built;
      const complete = histories.filter((entry) => entry.status === 'fulfilled' && entry.value.ok);
      built.payload.sheet.revisions = roomRevisionLines(complete.map(({ value }) => value.rows.map(versionFromRow)));
      let result;
      try {
        result = await requestPhaseSheets(built.payload);
      } catch (error) {
        return fail(`Sheet print failed: ${await drawingErrorMessage(error)}`);
      }
      const zipName = sheetsZipName(built.payload.sheet.jobName);
      saveBlob(result.blob, zipName);
      return { ok: true, lines: sheetPrintSummary({
        zipName, pages: result.pages, flags: result.flags, names: built.names,
      }).map(({ text }) => text) };
    } catch (error) {
      return fail(`Couldn't print sheets: ${error.message}`);
    }
  };
}
