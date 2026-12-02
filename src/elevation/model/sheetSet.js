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

/** One revision line per label, ordered by its earliest issue across the phase. */
export function sheetRevisions(versionLists) {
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

/** Build saved rooms as the editor would, without changing the open workspace. */
export function phaseSheetSet({ project, phaseName, rooms, settings, prefs, layers, date, logoSvg }) {
  if (!rooms.length) return { ok: false, message: `No rooms to print in ${phaseName}.` };
  if (rooms.length > 40) return { ok: false, message: `${phaseName} has ${rooms.length} rooms; sheets print at most 40.` };
  const parts = { settings, prefs, layers };
  const phaseSettings = effectiveSettings(parts, null);
  if (paperSize(phaseSettings) !== 'archD') return { ok: false, message: 'Sheets print on Arch D only for now.' };
  const errors = [];
  const prepared = [];
  for (const { row } of rooms) {
    const loaded = roomFromDocument(row.document, row.schema_version, settings);
    if (!loaded.ok) {
      errors.push(`${row.name}: ${loaded.message}`);
      continue;
    }
    const room = { ...loaded.room, id: row.room_id, name: row.name };
    const missing = [
      ['door designs', missingDoorDesigns(room, settings.doorDesigns)],
      ['pulls', missingPulls(room, settings, layers)],
      ['slides', missingSlides(room, settings, layers)],
      ['accessories', missingAccessories(room, settings)],
    ].filter(([, entries]) => entries.length).map(([kind]) => kind);
    if (missing.length) {
      errors.push(`${row.name}: uses deleted ${missing.join(', ')} — open it to pick replacements`);
      continue;
    }
    const synced = syncRoom(room, effectiveSettings(parts, room));
    prepared.push({ room: synced, settings: effectiveSettings(parts, synced) });
  }
  if (errors.length) return { ok: false, message: `Can't print sheets:\n${errors.join('\n')}` };
  return {
    ok: true,
    payload: {
      payloadVersion: DRAWING_PAYLOAD_VERSION,
      units: 'in',
      plotScale: plotScale(phaseSettings),
      paperSize: 'archD',
      sheet: {
        jobName: (project?.name ?? '').trim().slice(0, 80),
        ...sheetTitle(project, date),
        revisions: [],
        ...(typeof logoSvg === 'string' && logoSvg.length > 0 && logoSvg.length <= 500000 ? { logoSvg } : {}),
      },
      rooms: prepared.map(({ room, settings: roomSettings }) => {
        const p = toDrawingPayload(room, roomSettings);
        return { room: p.room, plan: p.plan, elevations: p.elevations, spec: sheetSpec(room, roomSettings) };
      }),
    },
    names: Object.fromEntries(rooms.map(({ row }) => [row.room_id, row.name])),
  };
}

/** Human-readable download, page and layout results in the service's order. */
export function sheetPrintSummary({ zipName, pages, flags, names, revisionsIncomplete }) {
  const name = (id) => names[id] ?? id;
  return [
    `Saved ${zipName} — ${pages.length} ${pages.length === 1 ? 'page' : 'pages'}`,
    ...pages.map(({ page, roomIds }) => `Page ${page}: ${roomIds.map(name).join(', ')}`),
    ...flags.map(({ roomId, page, kind }) => kind === 'tooBig'
      ? `${name(roomId)} is bigger than a page (page ${page})`
      : `${name(roomId)}: ${kind} (page ${page})`),
    ...(revisionsIncomplete ? ['Revision lines may be incomplete.'] : []),
  ];
}
