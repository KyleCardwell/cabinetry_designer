import apiClient from './apiClient.js';

/** POST a drawing payload to the API; resolves the zip as a Blob (SPEC-40). */
export async function requestRoomDrawings(payload) {
  const { data } = await apiClient.post('/api/drawings/preview', payload, {
    responseType: 'blob',
  });
  return data;
}

/** POST a phase sheet set and read the geometry service's page and flag lists. */
export async function requestPhaseSheets(payload) {
  const { data, headers } = await apiClient.post('/api/drawings/sheets', payload, {
    responseType: 'blob',
  });
  const read = (name) => {
    try {
      return JSON.parse(headers?.[name]);
    } catch {
      return null;
    }
  };
  const list = (name) => {
    const value = read(name);
    return Array.isArray(value) ? value : [];
  };
  const saved = read('x-sheet-assignment');
  const assignment = saved?.format === 1 && Array.isArray(saved.pages) && saved.pages.every((entry) =>
    Number.isInteger(entry?.page) && entry.page > 0 && Array.isArray(entry.roomIds)
    && entry.roomIds.every((id) => typeof id === 'string')) ? saved : null;
  const pages = list('x-sheet-pages').map((entry) => {
    if (typeof entry.file !== 'string') return entry;
    try {
      return { ...entry, file: decodeURIComponent(entry.file) };
    } catch {
      return entry;
    }
  });
  return { blob: data, pages, flags: list('x-sheet-flags'), assignment };
}

/** POST shop drawings and read the page count per copy and layout notes. */
export async function requestShopDrawings(payload) {
  const { data, headers } = await apiClient.post('/api/drawings/shop', payload, {
    responseType: 'blob',
  });
  const pages = Number(headers?.['x-shop-pages']);
  let notes;
  try {
    notes = JSON.parse(headers?.['x-shop-notes']);
  } catch { /* Missing or malformed notes are an empty list. */ }
  return { blob: data, pages: Number.isInteger(pages) && pages > 0 ? pages : 0,
    notes: Array.isArray(notes) ? notes : [] };
}

/** Read the API's JSON error from a Blob, or describe a connection failure. */
export async function drawingErrorMessage(error) {
  if (!error.response) {
    return `Could not reach the API at ${apiClient.defaults.baseURL}`;
  }

  try {
    const data = error.response.data;
    const body = data instanceof Blob ? JSON.parse(await data.text()) : data;
    if (typeof body?.error === 'string' && body.error) return body.error;
  } catch {
    // A non-JSON response still gets a readable fallback below.
  }

  return error.message || `Request failed (${error.response.status})`;
}

/** Save a Blob as a download via a temporary object URL and <a download>. */
export function saveBlob(blob, fileName) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  try {
    link.click();
  } finally {
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  }
}
