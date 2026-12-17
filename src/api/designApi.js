/**
 * Thin wrapper over the D3 tables and RPCs (SPEC-DB3 "RPC reference") for what D4 loads
 * and saves. Every call resolves (never throws) to one of:
 *   { ok: true, ...data }
 *   { ok: false, reason: 'conflict', version, updated_by_name, updated_at }   (from the RPC)
 *   { ok: false, reason: 'permission' | 'not_found' | 'bad_input' | 'duplicate' | 'stale'
 *               | 'network' | 'error', message }
 * `client` is a supabase-js client; tests pass a fake.
 */
const ERROR_REASONS = {
  42501: 'permission',
  P0002: 'not_found',
  22023: 'bad_input',
  23505: 'duplicate',
  40001: 'stale',
};

function errorReply(error) {
  return {
    ok: false,
    reason: ERROR_REASONS[error?.code] ?? 'error',
    message: error?.message ?? 'Unknown error',
  };
}

async function run(query) {
  try {
    const { data, error } = await query();
    if (error) return errorReply(error);
    return { ok: true, data };
  } catch (error) {
    return { ok: false, reason: 'network', message: error?.message ?? 'Network error' };
  }
}

const PAGE_SIZE = 1000; // Supabase returns at most 1,000 rows a request by default, without an error.

/** Every row of a list, a page at a time. `query` builds it fresh, in an order that never ties. → { ok, rows } */
async function listAll(query) {
  const rows = [];
  for (;;) {
    const from = rows.length;
    const reply = await run(() => query().range(from, from + PAGE_SIZE - 1));
    if (!reply.ok) return reply;
    rows.push(...(reply.data ?? []));
    if ((reply.data?.length ?? 0) < PAGE_SIZE) return { ok: true, rows };
  }
}

async function rpc(client, name, args) {
  const reply = await run(() => client.rpc(name, args));
  if (!reply.ok) return reply;
  const { data } = reply;
  if (data && typeof data === 'object' && !Array.isArray(data) && 'ok' in data) return data;
  return { ok: true, data };
}

const PROFILE_COLUMNS = 'profile_id, kind, name, data, version, sort, archived_at';
const ROOM_COLUMNS = 'room_id, phase_id, name, status, status_at, version, schema_version, document, archived_at, updated_at';
const DESIGN_COLUMNS = 'design_id, code, data, version, sort, archived_at';
const PULL_COLUMNS = 'pull_id, name, data, hardware_pull_id, version, sort, archived_at';
const SLIDE_COLUMNS = 'slide_id, name, data, hardware_slide_id, version, sort, archived_at';
const ACCESSORY_COLUMNS = 'accessory_id, name, data, version, sort, archived_at';
const SHAPE_COLUMNS = 'shape_id, name, data, version, sort, archived_at';
const MATERIAL_COLUMNS = 'id, name, thickness, bd_ft_price, box_mat, face_mat, five_piece, slab_door, needs_finish, sheet_kind, edgeband, hardwood_in_stock';
const VERSION_COLUMNS = 'version_id, room_id, seq, label, note, document, schema_version, settings_snapshot, issued_by, issued_at';

export function createDesignApi(client) {
  return {
    /** The team's SVG file text for drawing sheets. → { ok, svg: string | null } */
    async loadTeamLogo(teamId) {
      const reply = await run(() => client.from('teams')
        .select('logo_path').eq('team_id', teamId).maybeSingle());
      if (!reply.ok) return reply;
      const path = reply.data?.logo_path;
      if (typeof path !== 'string' || !/\.svg$/i.test(path)) return { ok: true, svg: null };
      const logo = await run(async () => {
        const { data, error } = await client.storage.from('team-files').download(`${teamId}/${path}`);
        return error ? { error } : { data: await data.text() };
      });
      return logo.ok ? { ok: true, svg: logo.data } : logo;
    },
    /** → { ok, row: { settings, version, updated_at } | null } */
    async loadTeamSettings(teamId) {
      const reply = await run(() => client.from('design_team_settings')
        .select('settings, version, updated_at').eq('team_id', teamId).maybeSingle());
      return reply.ok ? { ok: true, row: reply.data ?? null } : reply;
    },
    /** Every profile, archived too (archived profiles still draw old rooms, DB8). → { ok, rows } */
    async listProfiles(teamId) {
      return listAll(() => client.from('design_profiles').select(PROFILE_COLUMNS)
        .eq('team_id', teamId).order('sort').order('created_at').order('profile_id'));
    },
    /** Live door designs only (an archived one shows as missing → reassign). → { ok, rows } */
    async listDoorDesigns(teamId) {
      return listAll(() => client.from('design_door_designs').select(DESIGN_COLUMNS)
        .eq('team_id', teamId).is('archived_at', null).order('sort').order('created_at').order('design_id'));
    },
    /** Live pulls only, in library order. → { ok, rows } */
    async listPulls(teamId) {
      return listAll(() => client.from('design_pulls').select(PULL_COLUMNS)
        .eq('team_id', teamId).is('archived_at', null).order('sort').order('created_at').order('pull_id'));
    },
    /** Live slides only, in library order. → { ok, rows } */
    async listSlides(teamId) {
      return listAll(() => client.from('design_slides').select(SLIDE_COLUMNS)
        .eq('team_id', teamId).is('archived_at', null).order('sort').order('created_at').order('slide_id'));
    },
    /** Live accessories only, in library order. → { ok, rows } */
    async listAccessories(teamId) {
      return listAll(() => client.from('design_accessories').select(ACCESSORY_COLUMNS)
        .eq('team_id', teamId).is('archived_at', null).order('sort').order('created_at').order('accessory_id'));
    },
    /** Every shape, archived too (an accessory that points at an archived shape still draws it, SH1). → { ok, rows } */
    async listShapes(teamId) {
      return listAll(() => client.from('design_shapes').select(SHAPE_COLUMNS)
        .eq('team_id', teamId).order('sort').order('created_at').order('shape_id'));
    },
    /**
     * The shop's materials (the estimator's wood_catalog, read only — SPEC-MT1), in name order.
     * → { ok, rows } (raw rows; `materialFromRow` reads them)
     */
    async listMaterials(teamId) {
      return listAll(() => client.from('wood_catalog').select(MATERIAL_COLUMNS)
        .eq('team_id', teamId).order('name').order('id'));
    },
    /**
     * The shop's services (the estimator's team_services_view), for library labour minutes.
     * → { ok, rows: [{ id, name, active }] } with id = team_service_id, in name order.
     */
    async listTeamServices(teamId) {
      const reply = await run(() => client.from('team_services_view')
        .select('team_service_id, name, is_active').eq('team_id', teamId).order('name'));
      return reply.ok ? { ok: true, rows: (reply.data ?? []).map((row) => ({
        id: row.team_service_id, name: row.name, active: row.is_active !== false,
      })) } : reply;
    },
    /** → { ok, project: <get_design_project reply> | null } */
    async getProject(estProjectId) {
      const reply = await rpc(client, 'get_design_project', { p_est_project_id: estProjectId });
      return reply.ok ? { ok: true, project: reply.data ?? null } : reply;
    },
    /**
     * One room with its document (a plain select, DB16). → { ok, room: row | null }
     * Row: room_id, phase_id, name, status, status_at, version, schema_version, document, archived_at, updated_at.
     */
    async getRoom(roomId) {
      const reply = await run(() => client.from('design_rooms')
        .select(ROOM_COLUMNS).eq('room_id', roomId).maybeSingle());
      return reply.ok ? { ok: true, room: reply.data ?? null } : reply;
    },
    /**
     * Autosave of a room's document. → { ok, version, updated_at, status } | conflict
     * | { ok:false, reason:'status', status, status_by_name, status_at, version } | { ok:false, reason:'archived' }
     * `demote` is true only after the user confirmed editing an Approved/Released room.
     */
    saveRoomDocument({ roomId, document, schemaVersion, expectedVersion, demote = false }) {
      return rpc(client, 'save_room_document', {
        p_room_id: roomId, p_document: document, p_schema_version: schemaVersion,
        p_expected_version: expectedVersion, p_demote: demote,
      });
    },
    /** → { ok, status, status_at, version } | conflict */
    setRoomStatus({ roomId, status, expectedVersion }) {
      return rpc(client, 'set_room_status', {
        p_room_id: roomId, p_status: status, p_expected_version: expectedVersion,
      });
    },
    /** Freeze the room's saved draft as its next version. → { ok, version_id, seq, label, issued_at } | conflict */
    issueRoomVersion({ roomId, label, note = null, settingsSnapshot, expectedVersion }) {
      return rpc(client, 'issue_room_version', {
        p_room_id: roomId, p_label: label, p_note: note,
        p_settings_snapshot: settingsSnapshot, p_expected_version: expectedVersion,
      });
    },
    /** A room's issued versions, newest first, without documents. → { ok, rows } */
    async listRoomVersions(roomId) {
      const reply = await rpc(client, 'list_design_room_versions', { p_room_id: roomId });
      return reply.ok ? { ok: true, rows: reply.data ?? [] } : reply;
    },
    /**
     * One issued version with its document and settings snapshot (a plain select). → { ok, version: row | null }
     * Row: version_id, room_id, seq, label, note, document, schema_version, settings_snapshot, issued_by, issued_at.
     */
    async getRoomVersion(versionId) {
      const reply = await run(() => client.from('design_room_versions')
        .select(VERSION_COLUMNS).eq('version_id', versionId).maybeSingle());
      return reply.ok ? { ok: true, version: reply.data ?? null } : reply;
    },
    saveTeamSettings(teamId, settings, expectedVersion) {
      return rpc(client, 'save_team_settings', {
        p_team_id: teamId, p_settings: settings, p_expected_version: expectedVersion,
      });
    },
    saveProfile({ teamId, profileId, kind, name, data, sort = null, expectedVersion }) {
      return rpc(client, 'save_profile', {
        p_team_id: teamId, p_profile_id: profileId, p_kind: kind, p_name: name,
        p_data: data, p_sort: sort, p_expected_version: expectedVersion,
      });
    },
    saveDoorDesign({ teamId, designId, code, data, sort = null, expectedVersion }) {
      return rpc(client, 'save_door_design', {
        p_team_id: teamId, p_design_id: designId, p_code: code,
        p_data: data, p_sort: sort, p_expected_version: expectedVersion,
      });
    },
    savePull({ teamId, pullId, name, data, hardwarePullId = null, sort = null, expectedVersion }) {
      return rpc(client, 'save_pull', {
        p_team_id: teamId, p_pull_id: pullId, p_name: name, p_data: data,
        p_hardware_pull_id: hardwarePullId, p_sort: sort, p_expected_version: expectedVersion,
      });
    },
    saveSlide({ teamId, slideId, name, data, hardwareSlideId = null, sort = null, expectedVersion }) {
      return rpc(client, 'save_slide', {
        p_team_id: teamId, p_slide_id: slideId, p_name: name, p_data: data,
        p_hardware_slide_id: hardwareSlideId, p_sort: sort, p_expected_version: expectedVersion,
      });
    },
    saveAccessory({ teamId, accessoryId, name, data, sort = null, expectedVersion }) {
      return rpc(client, 'save_accessory', {
        p_team_id: teamId, p_accessory_id: accessoryId, p_name: name, p_data: data,
        p_sort: sort, p_expected_version: expectedVersion,
      });
    },
    saveShape({ teamId, shapeId, name, data, sort = null, expectedVersion }) {
      return rpc(client, 'save_shape', {
        p_team_id: teamId, p_shape_id: shapeId, p_name: name, p_data: data,
        p_sort: sort, p_expected_version: expectedVersion,
      });
    },
    archiveLibraryItem(kind, id, archived = true) {
      return rpc(client, 'archive_library_item', { p_kind: kind, p_id: id, p_archived: archived });
    },
    saveProjectOverrides(estProjectId, overrides, expectedVersion) {
      return rpc(client, 'save_project_overrides', {
        p_est_project_id: estProjectId, p_overrides: overrides, p_expected_version: expectedVersion,
      });
    },
    savePhaseOverrides(phaseId, overrides, expectedVersion) {
      return rpc(client, 'save_phase_overrides', {
        p_phase_id: phaseId, p_overrides: overrides, p_expected_version: expectedVersion,
      });
    },
    /** The phase's page assignment (SL6.1), on its own version. → { ok, sheet_pages_version, updated_at } | conflict (what: 'pages') */
    saveSheetPages(phaseId, pages, expectedVersion) {
      return rpc(client, 'save_phase_sheet_pages', {
        p_phase_id: phaseId, p_pages: pages, p_expected_pages_version: expectedVersion,
      });
    },
    /**
     * Issue sheets (SL6.1): issues the changed rooms, logs the pages sent, saves the assignment, all or nothing.
     * rooms: [{ roomId, expectedVersion, settingsSnapshot }]; sheet: { repack, pages: [{ page, file, roomIds }], assignment }.
     * → { ok, issue_id, seq, label, issued_at, sheet_pages_version, versions: [{ room_id, version_id, seq }] }
     *   | conflict (what: 'pages' | 'room', room_id, room_name)
     */
    issueSheets({ phaseId, label, note = null, rooms = [], sheet, expectedPagesVersion }) {
      return rpc(client, 'issue_phase_sheets', {
        p_phase_id: phaseId, p_label: label, p_note: note, p_rooms: rooms,
        p_sheet: sheet, p_expected_pages_version: expectedPagesVersion,
      });
    },
    /** A phase's sheet issues, oldest first: issue_id, seq, label, note, repack, pages, issued_by(_name), issued_at. → { ok, rows } */
    async listSheetIssues(phaseId) {
      const reply = await rpc(client, 'list_design_sheet_issues', { p_phase_id: phaseId });
      return reply.ok ? { ok: true, rows: reply.data ?? [] } : reply;
    },
    async listProjects(teamId, includeArchived = false) {
      const reply = await rpc(client, 'list_design_projects', {
        p_team_id: teamId, p_include_archived: includeArchived,
      });
      return reply.ok ? { ok: true, rows: reply.data ?? [] } : reply;
    },
    async listAttachableProjects(teamId, search = '') {
      const reply = await rpc(client, 'list_attachable_estimate_projects', {
        p_team_id: teamId, p_search: search,
      });
      return reply.ok ? { ok: true, rows: reply.data ?? [] } : reply;
    },
    createProject({ teamId, estProjectId = null, project = null, phaseName = null,
      roomName = null, roomDocument = null, schemaVersion = null }) {
      return rpc(client, 'create_design_project', {
        p_team_id: teamId, p_est_project_id: estProjectId, p_project: project,
        p_phase_name: phaseName, p_room_name: roomName, p_room_document: roomDocument,
        p_schema_version: schemaVersion,
      });
    },
    updateProjectInfo(estProjectId, info) {
      return rpc(client, 'update_design_project_info', { p_est_project_id: estProjectId, p_info: info });
    },
    archiveProject(estProjectId, archived = true) {
      return rpc(client, 'archive_design_project', { p_est_project_id: estProjectId, p_archived: archived });
    },
    createPhase(estProjectId, name) {
      return rpc(client, 'create_design_phase', { p_est_project_id: estProjectId, p_name: name });
    },
    updatePhase(phaseId, { name = null, sort = null, archived = null } = {}) {
      return rpc(client, 'update_design_phase', {
        p_phase_id: phaseId, p_name: name, p_sort: sort, p_archived: archived,
      });
    },
    createRoom(phaseId, name, document, schemaVersion) {
      return rpc(client, 'create_design_room', {
        p_phase_id: phaseId, p_name: name, p_document: document, p_schema_version: schemaVersion,
      });
    },
    copyRoom(roomId, toPhaseId, name = null) {
      return rpc(client, 'copy_design_room', { p_room_id: roomId, p_to_phase_id: toPhaseId, p_name: name });
    },
    reorderRooms(phaseId, roomIds) {
      return rpc(client, 'reorder_design_rooms', { p_phase_id: phaseId, p_room_ids: roomIds });
    },
    updateRoomInfo(roomId, { name = null, sort = null, archived = null } = {}) {
      return rpc(client, 'update_design_room_info', {
        p_room_id: roomId, p_name: name, p_sort: sort, p_archived: archived,
      });
    },
  };
}

let defaultApi = null;

/** The app's API over the real Supabase client, loaded on first use (keeps tests env-free). */
export async function getDesignApi() {
  if (!defaultApi) {
    const { supabase } = await import('./supabaseClient.js');
    defaultApi = createDesignApi(supabase);
  }
  return defaultApi;
}
