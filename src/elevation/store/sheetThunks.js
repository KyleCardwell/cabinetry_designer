import { getDesignApi } from '../../api/designApi.js';
import { drawingErrorMessage, requestPhaseSheets, saveBlob } from '../../api/drawings.js';
import { effectiveSettings } from '../model/effectiveSettings.js';
import { PAPER_SIZES, paperSize } from '../model/drawingScale.js';
import { cleanOverrides } from '../model/settingsResolve.js';
import { buildSettingsSnapshot, settingsFromSnapshot } from '../model/settingsSnapshot.js';
import { roomFromDocument, toRoomDocument } from './persistence.js';
import { projectAddress } from '../model/designProjects.js';
import { sheetsZipName } from '../model/drawingPayload.js';
import { phaseSheetSet, printableRooms, sheetPrintSummary } from '../model/sheetSet.js';
import {
  issuedRoomIds, liveAssignment, roomChanged, sheetIssueInput, sheetRequest, sheetPagesView, staleFiles,
  moveRoomToPage as movePages,
} from '../model/sheetPages.js';
import { cloudSync } from './cloudSync.js';

const fail = (message) => ({ ok: false, message });
const printFailure = (error) => fail(`Couldn't print sheets: ${error.message}`);
const issueFailure = (error) => fail(`Couldn't issue sheets: ${error.message}`);
const issuePermission = () => fail("You don't have permission to issue sheets.");
const checked = (reply) => {
  if (!reply.ok) throw new Error(reply.message);
  return reply;
};

/** Every operation judges the complete phase after pending room saves have finished. */
async function loadPhaseSheets({ estProjectId, phaseId, issuing = false }, getState, extra) {
  const loadFailure = issuing ? (message) => issueFailure(new Error(message)) : fail;
  const operationFailure = issuing ? issueFailure : printFailure;
  const state = getState().elevation;
  if (state.source !== 'cloud' || !state.cloud?.teamId || state.workspace?.loading) return loadFailure('Open the shop data first.');
  const flushed = await (extra?.sync ?? cloudSync).flush();
  if (!flushed.ok) return loadFailure(flushed.message ?? getState().elevation.cloud?.error?.message
    ?? 'Some changes aren\'t saved yet. Settle the save message, then try again.');
  const api = await (extra?.getDesignApi ?? getDesignApi)();
  const { project } = checked(await api.getProject(estProjectId));
  if (!project) return operationFailure(new Error("That project is not in the designer."));
  const phase = project.phases?.find((entry) => entry.phase_id === phaseId);
  if (!phase) return operationFailure(new Error("That phase is not in this project."));
  if (phase.archived_at) return issuing ? issuePermission() : printFailure(new Error("This phase is archived."));
  const liveRooms = printableRooms(phase);
  if (!liveRooms.length) return loadFailure(`No rooms to print in ${phase.name}.`);
  if (liveRooms.length > 40) return loadFailure(`${phase.name} has ${liveRooms.length} rooms; sheets print at most 40.`);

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
  const { settings, prefs } = getState().elevation;
  const layers = {
    project: { id: estProjectId, values: cleanOverrides(project.design?.overrides, 'project'), version: project.design?.version ?? 1 },
    phase: { id: phaseId, values: cleanOverrides(phase.overrides, 'phase'), version: phase.version },
  };
  const live = liveAssignment(phase.sheet_pages, liveRoomIds);
  return {
    ok: true, api, project, phase, liveRooms, liveRoomIds, lastVersions, changedIds, notes,
    issues: history.rows, pagesVersion: phase.sheet_pages_version,
    settings, prefs, layers, paperSize: paperSize(effectiveSettings({ settings, prefs, layers }, null)),
    assignment: live.assignment, movedIn: live.movedIn, savedPaperSize: live.paperSize,
  };
}

function pageResult(loaded) {
  return {
    ok: true, saved: loaded.assignment !== null, pagesVersion: loaded.pagesVersion,
    view: sheetPagesView(loaded), notes: loaded.notes,
    paperSize: loaded.paperSize, savedPaperSize: loaded.savedPaperSize,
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

/** Build and request sheets without downloading the returned ZIP. */
async function preparePhaseSheets(loaded, { phaseId, mode, picked, repack, issueLabel = null }, getState) {
  repack = repack || (loaded.assignment !== null && loaded.savedPaperSize !== loaded.paperSize);
  const request = sheetRequest({ ...loaded, mode, picked, repack, issueLabel });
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
  const { settings, prefs, layers } = loaded;
  const { cloud } = getState().elevation;
  const built = phaseSheetSet({
    ...request,
    project: { name: project.project.est_project_name ?? '', address: projectAddress(project.project) },
    phaseName: phase.name, rooms, liveRooms, settings, prefs,
    layers,
    date: new Date(), logoSvg: logo?.ok ? logo.svg : null,
  });
  if (!built.ok) return issueLabel === null ? built : issueFailure(new Error(built.message));
  let result;
  try {
    result = await requestPhaseSheets(built.payload);
  } catch (error) {
    const message = await drawingErrorMessage(error);
    return issueLabel === null ? fail(`Sheet print failed: ${message}`) : issueFailure(new Error(message));
  }
  return { ok: true, loaded, request, repack, built: { ...built, settings, layers, cloud }, rooms, result };
}

/** Changed rooms use current saved drawings; other rooms use their last issued snapshot. */
export function printPhaseSheets({ estProjectId, phaseId, mode = 'all', picked = [], repack = false }) {
  return async (_dispatch, getState, extra) => {
    try {
      const loaded = await loadPhaseSheets({ estProjectId, phaseId }, getState, extra);
      if (!loaded.ok) return loaded;
      const prepared = await preparePhaseSheets(loaded, { estProjectId, phaseId, mode, picked, repack }, getState);
      if (!prepared.ok) return prepared;
      const { request, built, result, repack: effectiveRepack } = prepared;
      const sent = new Set(request.sendIds);
      const zipName = sheetsZipName(built.payload.sheet.jobName, { draft: true });
      saveBlob(result.blob, zipName);
      return { ok: true, assignment: result.assignment, repack: effectiveRepack, lines: sheetPrintSummary({
        zipName, pages: result.pages, flags: result.flags, names: built.names,
        notes: loaded.notes.filter((id) => sent.has(id)),
        stale: staleFiles({ issues: loaded.issues, printed: result.pages, assignment: result.assignment ?? request.assignment, repack: effectiveRepack }),
      }) };
    } catch (error) {
      return printFailure(error);
    }
  };
}

export function issuePhaseSheets({ estProjectId, phaseId, label, note = '', mode = 'changed', picked = [], repack = false }) {
  return async (_dispatch, getState, extra) => {
    if (!getState().auth?.permissions?.edit) return issuePermission();
    const text = (label ?? '').trim();
    if (!text || text.length > 80) return fail('Enter a revision label (80 characters at most).');
    try {
      const loaded = await loadPhaseSheets({ estProjectId, phaseId, issuing: true }, getState, extra);
      if (!loaded.ok) return loaded;
      const prepared = await preparePhaseSheets(loaded, {
        estProjectId, phaseId, mode, picked, repack, issueLabel: text,
      }, getState);
      if (!prepared.ok) return prepared;
      const { request, built, rooms, result, repack: effectiveRepack } = prepared;
      if (!result.pages.length) return fail('Nothing to issue: no page was printed.');
      if (!result.assignment) return fail("The sheet API didn't return the page layout; nothing was issued.");
      const roomIds = issuedRoomIds({ printed: result.pages, ...loaded });
      const { settings, layers, cloud } = built;
      const snapshots = roomIds.map((roomId) => {
        const { row } = rooms.find(({ row }) => row.room_id === roomId);
        const document = roomFromDocument(row.document, row.schema_version, settings);
        if (!document.ok) throw new Error(document.message);
        return {
          roomId, expectedVersion: row.version,
          settingsSnapshot: buildSettingsSnapshot({
            settings, layers, document: toRoomDocument(document.room), rows: cloud.rows,
            issuedFrom: {
              teamId: cloud.teamId, estProjectId, phaseId, roomId, roomVersion: row.version,
              teamVersion: cloud.teamVersion ?? null, projectVersion: loaded.project.design?.version ?? null,
              phaseVersion: loaded.phase.version,
            },
          }),
        };
      });
      const reply = await loaded.api.issueSheets({
        phaseId, label: text, note: note.trim() || null, expectedPagesVersion: loaded.pagesVersion,
        rooms: snapshots,
        sheet: sheetIssueInput({ printed: result.pages, assignment: result.assignment,
          repack: effectiveRepack && loaded.assignment !== null, paperSize: loaded.paperSize }),
      });
      if (!reply.ok) {
        if (reply.reason !== 'conflict') return issueFailure(new Error(reply.message));
        const who = reply.updated_by_name ?? 'someone else';
        const when = reply.updated_at ? new Date(reply.updated_at).toLocaleString() : 'an unknown time';
        return { ok: false, reason: 'conflict', message: reply.what === 'pages'
          ? `The pages were changed by ${who} at ${when}. Nothing was issued; check the pages and try again.`
          : `${reply.room_name ?? built.names[reply.room_id]} was saved by ${who} at ${when} after the pages were loaded. Nothing was issued; try again.` };
      }
      const issued = { label: text, seq: reply.seq, roomIds };
      const zipName = sheetsZipName(built.payload.sheet.jobName);
      saveBlob(result.blob, zipName);
      const sent = new Set(request.sendIds);
      return { ok: true, issued, lines: sheetPrintSummary({
        zipName, pages: result.pages, flags: result.flags, names: built.names, issued,
        notes: loaded.notes.filter((id) => sent.has(id)),
        stale: staleFiles({ issues: loaded.issues, printed: result.pages, assignment: result.assignment, repack: effectiveRepack }),
      }) };
    } catch (error) {
      return issueFailure(error);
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
      if (loaded.assignment && loaded.savedPaperSize !== loaded.paperSize) {
        const paperName = (size) => PAPER_SIZES.find(([value]) => value === size)[1].split(' (')[0];
        return fail(`Pages were laid out on ${paperName(loaded.savedPaperSize)}. Print or issue a Repack on ${paperName(loaded.paperSize)} first.`);
      }
      const live = loaded.assignment ? loaded : liveAssignment(fromAssignment, loaded.liveRoomIds);
      const base = live.assignment ? { ...live.assignment, movedIn: live.movedIn,
        paperSize: loaded.assignment ? loaded.savedPaperSize : fromAssignment.paperSize ?? loaded.paperSize,
      } : null;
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
