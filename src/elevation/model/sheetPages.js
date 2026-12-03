/** List each page's live rooms in liveRoomIds order, keeping saved page numbers and empty pages. */
export function liveAssignment(sheetPages, liveRoomIds) {
  if (!Array.isArray(sheetPages?.pages)) return { assignment: null, movedIn: [], paperSize: null };
  const live = new Set(liveRoomIds);
  return {
    paperSize: sheetPages.paperSize ?? 'archD',
    assignment: {
      format: 1,
      pages: sheetPages.pages.map(({ page, roomIds }) => {
        const assigned = new Set(roomIds);
        return { page, roomIds: liveRoomIds.filter((id) => assigned.has(id)) };
      }),
    },
    movedIn: [...new Set(sheetPages.movedIn ?? [])].filter((id) => live.has(id)),
  };
}

/** The caller treats unreadable issued documents as changed too. */
export function roomChanged(listedRoom, lastVersionRow) {
  const issuedVersion = lastVersionRow?.settings_snapshot?.issuedFrom?.roomVersion;
  return issuedVersion == null || issuedVersion !== listedRoom.version;
}

const orderedIssues = (issues) => [...issues].sort((a, b) => a.seq - b.seq);
const latestRepackSeq = (issues) => Math.max(0, ...issues.filter((issue) => issue.repack).map((issue) => issue.seq));

/** Page history starts afresh at the latest repack, carrying its full base history. */
export function revisionLines(issues, page) {
  const repackSeq = latestRepackSeq(issues);
  return orderedIssues(issues).filter((issue) => issue.seq <= repackSeq
    || (page != null && issue.pages.some((entry) => entry.page === page))).map((issue) => issue.label);
}

export function allRevisionLines(issues) {
  return orderedIssues(issues).map((issue) => issue.label);
}

function lastSentPages(issues) {
  const repackSeq = latestRepackSeq(issues);
  const sent = new Map();
  for (const issue of orderedIssues(issues)) {
    if (issue.seq < repackSeq) continue;
    for (const entry of issue.pages) sent.set(entry.page, entry);
  }
  return sent;
}

export function changedPages({ assignment, changedIds, issues }) {
  const sent = lastSentPages(issues);
  return (assignment?.pages ?? []).filter(({ page, roomIds }) => {
    if (!roomIds.length) return false;
    const previous = sent.get(page);
    if (!previous || roomIds.some((id) => changedIds.has(id))) return true;
    if (!Array.isArray(previous.roomIds)) return false;
    const before = new Set(previous.roomIds);
    const now = new Set(roomIds);
    return before.size !== now.size || [...now].some((id) => !before.has(id));
  }).map(({ page }) => page).sort((a, b) => a - b);
}

const revisionTail = (lines, last) => [...lines, last].map((line) => line.slice(0, 80)).slice(-50);

/** Select complete saved pages, plus the last page and new rooms for geometry's fit check. */
export function sheetRequest({ assignment, movedIn = [], liveRoomIds, changedIds, issues, mode, picked = [], repack = false, issueLabel = null }) {
  const active = repack ? null : assignment ?? null;
  const pages = active?.pages ?? [];
  const assigned = new Set((assignment?.pages ?? []).flatMap(({ roomIds }) => roomIds));
  const newIds = liveRoomIds.filter((id) => !assigned.has(id));
  const printPages = !active || mode === 'all' ? null
    : mode === 'changed' ? changedPages({ assignment: active, changedIds, issues })
      : [...new Set(picked)].sort((a, b) => a - b);
  if (active && mode === 'changed' && !printPages.length && !newIds.length) return { nothing: true };
  const selected = new Set(printPages);
  const highestPage = Math.max(0, ...pages.map(({ page }) => page));
  const send = new Set(!active ? liveRoomIds : pages.filter(({ page }) => printPages === null || selected.has(page)
    || (newIds.length && page === highestPage)).flatMap(({ roomIds }) => roomIds));
  for (const id of newIds) send.add(id);
  const sendIds = liveRoomIds.filter((id) => send.has(id));
  const moved = new Set(movedIn);
  const newRooms = new Set(newIds);
  return {
    assignment: active,
    printPages,
    sendIds,
    roomFlags: Object.fromEntries(sendIds.map((id) => [id, {
      changed: changedIds.has(id) || newRooms.has(id), movedIn: moved.has(id),
    }])),
    revisions: revisionTail(active ? revisionLines(issues, null) : allRevisionLines(issues), issueLabel ?? 'DRAFT'),
    pageRevisions: Object.fromEntries(pages.filter(({ roomIds }) => roomIds.some((id) => send.has(id)))
      .map(({ page }) => [page, revisionTail(revisionLines(issues, page), issueLabel ?? 'DRAFT')])),
  };
}

/** Only changed rooms on printed pages receive a new version, in live-room order. */
export function issuedRoomIds({ printed, changedIds, liveRoomIds }) {
  const sent = new Set(printed.flatMap(({ roomIds }) => roomIds));
  return liveRoomIds.filter((id) => changedIds.has(id) && sent.has(id));
}

/** Save the returned layout without Move-to-page marks or geometry-only fields. */
export function sheetIssueInput({ printed, assignment, repack, paperSize }) {
  return {
    repack,
    pages: printed.map(({ page, file, roomIds }) => ({ page, file, roomIds: [...roomIds] })).sort((a, b) => a.page - b.page),
    assignment: { format: 1, paperSize, pages: assignment.pages.map(({ page, roomIds }) => ({ page, roomIds: [...roomIds] })) },
  };
}

/** Files superseded by this result, limited to page numbers since the latest repack. */
export function staleFiles({ issues, printed, assignment, repack = false }) {
  const sent = lastSentPages(issues);
  const printedByPage = new Map(printed.map(({ page, file }) => [page, file]));
  const newFiles = new Set(printed.map(({ file }) => file));
  const occupied = new Set((assignment?.pages ?? []).filter(({ roomIds }) => roomIds.length).map(({ page }) => page));
  return [...sent.values()].filter(({ page, file }) => file && (repack ? !newFiles.has(file)
    : !occupied.has(page) || (printedByPage.has(page) && printedByPage.get(page) !== file)))
    .map(({ page, file }) => ({ page, file })).sort((a, b) => a.page - b.page);
}

/** Return a new saved shape; an empty source page keeps its number. */
export function moveRoomToPage(sheetPages, roomId, target) {
  if (!Array.isArray(sheetPages?.pages)) return null;
  const targetPage = target === 'new' ? Math.max(0, ...sheetPages.pages.map(({ page }) => page)) + 1 : target;
  const destination = sheetPages.pages.find(({ page }) => page === targetPage);
  if ((!destination && target !== 'new') || destination?.roomIds.includes(roomId)) return null;
  const pages = sheetPages.pages.map(({ page, roomIds }) => ({ page, roomIds: roomIds.filter((id) => id !== roomId) }));
  if (target === 'new') pages.push({ page: targetPage, roomIds: [roomId] });
  else pages.find(({ page }) => page === targetPage).roomIds.push(roomId);
  return { ...sheetPages, format: 1, pages, movedIn: [...new Set([...(sheetPages.movedIn ?? []), roomId])] };
}

/** Presentation data uses the same change and last-sent rules as the print request. */
export function sheetPagesView({ assignment, movedIn = [], liveRooms, changedIds, issues }) {
  const changed = changedPages({ assignment, changedIds, issues });
  const changedSet = new Set(changed);
  const sent = lastSentPages(issues);
  const moved = new Set(movedIn);
  const byId = new Map(liveRooms.map(({ room_id, name }) => [room_id, name]));
  const assigned = new Set((assignment?.pages ?? []).flatMap(({ roomIds }) => roomIds));
  return {
    pages: (assignment?.pages ?? []).map(({ page, roomIds }) => ({
      page,
      rooms: roomIds.map((id) => ({ id, name: byId.get(id), changed: changedIds.has(id), movedIn: moved.has(id) })),
      changed: changedSet.has(page), sent: sent.has(page), empty: roomIds.length === 0,
    })),
    newRooms: liveRooms.filter(({ room_id }) => !assigned.has(room_id)).map(({ room_id, name }) => ({ id: room_id, name })),
    changedPages: changed,
  };
}
