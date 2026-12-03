import { roomFromDocument } from '../store/persistence.js';
import { effectiveSettings } from './effectiveSettings.js';
import { syncRoom } from './room.js';
import { missingDoorDesigns } from './doorDesigns.js';
import { missingPulls } from './pulls.js';
import { missingSlides } from './slides.js';
import { missingAccessories } from './accessories.js';
import { paperSize, plotScale } from './drawingScale.js';
import { DRAWING_PAYLOAD_VERSION, sheetTitle, sheetSpec, toDrawingPayload } from './drawingPayload.js';

/** Live rooms in the phase table's order, without changing the fresh project response. */
export function printableRooms(phase) {
  return (phase.rooms ?? []).filter((row) => !row.archived_at).sort((a, b) => a.sort - b.sort);
}

/** Build saved rooms as the editor would, without changing the open workspace. */
export function phaseSheetSet({ project, phaseName, rooms, settings, prefs, layers, date, logoSvg,
  assignment = null, printPages = null, pageRevisions = {}, revisions = [], liveRooms = rooms.map(({ row }) => row) }) {
  if (!rooms.length) return { ok: false, message: `No rooms to print in ${phaseName}.` };
  if (rooms.length > 40) return { ok: false, message: `${phaseName} has ${rooms.length} rooms; sheets print at most 40.` };
  const parts = { settings, prefs, layers };
  const phaseSettings = effectiveSettings(parts, null);
  if (paperSize(phaseSettings) !== 'archD') return { ok: false, message: 'Sheets print on Arch D only for now.' };
  const errors = [];
  const prepared = [];
  for (const { row, frozen, changed = false, movedIn = false } of rooms) {
    const roomParts = frozen ? { settings: frozen.settings, layers: frozen.layers, prefs } : parts;
    const loaded = roomFromDocument(row.document, row.schema_version, roomParts.settings);
    if (!loaded.ok) {
      errors.push(`${row.name}: ${loaded.message}`);
      continue;
    }
    const room = { ...loaded.room, id: row.room_id, name: row.name };
    const missing = frozen ? [] : [
      ['door designs', missingDoorDesigns(room, settings.doorDesigns)],
      ['pulls', missingPulls(room, settings, layers)],
      ['slides', missingSlides(room, settings, layers)],
      ['accessories', missingAccessories(room, settings)],
    ].filter(([, entries]) => entries.length).map(([kind]) => kind);
    if (missing.length) {
      errors.push(`${row.name}: uses deleted ${missing.join(', ')} — open it to pick replacements`);
      continue;
    }
    const synced = syncRoom(room, effectiveSettings(roomParts, room));
    prepared.push({ room: synced, settings: effectiveSettings(roomParts, synced), changed, movedIn });
  }
  if (errors.length) return { ok: false, message: `Can't print sheets:\n${errors.join('\n')}` };
  return {
    ok: true,
    payload: {
      payloadVersion: DRAWING_PAYLOAD_VERSION,
      units: 'in',
      plotScale: plotScale(phaseSettings),
      paperSize: 'archD',
      ...(assignment ? { assignment: { format: 1, pages: assignment.pages.map(({ page, roomIds }) => ({ page, roomIds })) } } : {}),
      ...(printPages !== null ? { printPages } : {}),
      ...(Object.keys(pageRevisions).length ? { pageRevisions } : {}),
      sheet: {
        jobName: (project?.name ?? '').trim().slice(0, 80),
        ...sheetTitle(project, date),
        revisions,
        ...(typeof logoSvg === 'string' && logoSvg.length > 0 && logoSvg.length <= 500000 ? { logoSvg } : {}),
      },
      rooms: prepared.map(({ room, settings: roomSettings, changed, movedIn }) => {
        const p = toDrawingPayload(room, roomSettings);
        return { room: p.room, plan: p.plan, elevations: p.elevations, spec: sheetSpec(room, roomSettings), changed, movedIn };
      }),
    },
    names: Object.fromEntries(liveRooms.map(({ room_id, name }) => [room_id, name])),
  };
}

/** Human-readable results; notes contains ids of rooms whose last issue was unreadable. */
export function sheetPrintSummary({ zipName, pages, flags, names, notes = [], stale = [], issued = null }) {
  const name = (id) => names[id] ?? id;
  const pageCount = `${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`;
  return [
    ...(issued ? [{
      text: `Issued ${issued.label} — ${pageCount}; ${issued.roomIds.length
        ? `new room versions: ${issued.roomIds.map(name).join(', ')}` : 'no room changes'}`,
      warn: false,
    }] : []),
    { text: `Saved ${zipName} — ${pageCount}`, warn: false },
    ...pages.map(({ page, roomIds }) => ({ text: `Page ${page}: ${roomIds.map(name).join(', ')}`, warn: false })),
    ...flags.map(({ roomId, page, kind, from }) => ({
      text: kind === 'tooBig' ? `${name(roomId)} is bigger than a page (page ${page})`
        : kind === 'moved' ? `${name(roomId)} moved from page ${from} to page ${page}`
          : kind === 'emptyPage' ? `Page ${page} is empty; it won't print until Repack`
            : `${name(roomId)}: ${kind} (page ${page})`,
      warn: true,
    })),
    ...notes.map((id) => ({ text: `${name(id)}: its last issue couldn't be read, so it prints from the current drawing.`, warn: true })),
    ...stale.map(({ page, file }) => ({ text: `Delete the old page ${page} files: ${file}.dxf and ${file}.pdf`, warn: true })),
  ];
}
