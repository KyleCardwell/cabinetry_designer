import { expect, it, vi } from 'vitest';
import apiClient from '../apiClient.js';
import { requestPhaseSheets } from '../drawings.js';

vi.mock('../apiClient.js', () => ({ default: { post: vi.fn() } }));

it.each([
  [JSON.stringify({ format: 1, pages: [{ page: 1, roomIds: ['pantry'] }] }), { format: 1, pages: [{ page: 1, roomIds: ['pantry'] }] }],
  [undefined, null], ['{bad', null], ['[]', null], ['{}', null],
  [JSON.stringify({ format: 1, pages: [{ page: 1, roomIds: 'pantry' }] }), null],
])('reads returned sheet assignments and decodes file names (SL6.3)', async (header, assignment) => {
  apiClient.post.mockResolvedValue({ data: 'zip', headers: {
    'x-sheet-assignment': header,
    'x-sheet-pages': JSON.stringify([{ page: 1, file: 'Tingey_1_Pantry%20%26%20Laundry', roomIds: ['pantry'] }]),
    'x-sheet-flags': JSON.stringify([{ page: 2, kind: 'emptyPage' }]),
  } });
  expect(await requestPhaseSheets({ units: 'in' })).toEqual({ blob: 'zip', assignment,
    pages: [{ page: 1, file: 'Tingey_1_Pantry & Laundry', roomIds: ['pantry'] }], flags: [{ page: 2, kind: 'emptyPage' }],
  });
  expect(apiClient.post).toHaveBeenLastCalledWith('/api/drawings/sheets', { units: 'in' }, { responseType: 'blob' });
});
