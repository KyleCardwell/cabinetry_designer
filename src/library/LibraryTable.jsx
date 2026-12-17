import { useState } from 'react';
import { Button } from '../ui/index.js';
import { LibrarySelectAll, LibrarySelectRow } from './LibrarySelection.jsx';

const CELL_CLASS = 'px-3 py-3 align-top';

export default function LibraryTable({
  rows, columns, selection, builtInIds = [], shopData, onEdit, onCopy, onDelete,
  confirmNote, deleteBlocked,
}) {
  const [deleting, setDeleting] = useState(null);

  return (
    <div className="overflow-x-auto rounded border border-gray-700">
      <table className="w-full text-left text-sm text-gray-300">
        <thead className="bg-gray-800 text-xs text-gray-400">
          <tr>
            <th scope="col" className="px-3 py-2"><LibrarySelectAll selection={selection} /></th>
            {[...columns.map(({ heading }) => heading), 'Actions'].map((heading) => (
              <th key={heading} scope="col" className="px-3 py-2 font-medium">{heading}</th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-gray-700">
          {rows.map((row) => {
            const builtIn = builtInIds.includes(row.id);
            const deletingThis = deleting === row.id;
            const blockedReason = deleteBlocked?.(row);
            return (
              <tr key={row.id}>
                <th scope="row" className={CELL_CLASS}><LibrarySelectRow row={row} selection={selection} /></th>
                {columns.map(({ heading, render }, index) => (
                  <td key={heading} className={CELL_CLASS}>
                    {render(row)}
                    {index === 0 && builtIn && <span className="ml-2 rounded bg-gray-700 px-1.5 py-0.5 text-xs text-gray-400">built-in</span>}
                  </td>
                ))}
                <td className={CELL_CLASS}>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button onClick={() => onEdit(row)}>Edit</Button>
                    <Button onClick={() => onCopy(row)}>Copy</Button>
                    {!builtIn && (
                      <Button
                        disabled={Boolean(blockedReason)}
                        title={blockedReason ?? undefined}
                        onClick={() => {
                          if (deletingThis) {
                            onDelete(row);
                            setDeleting(null);
                          } else {
                            setDeleting(row.id);
                          }
                        }}
                      >
                        {deletingThis ? (shopData ? 'Confirm archive' : 'Confirm delete') : (shopData ? 'Archive' : 'Delete')}
                      </Button>
                    )}
                    {deletingThis && !blockedReason && (
                      <>
                        <span className="text-sm text-gray-400">{confirmNote}</span>
                        <Button onClick={() => setDeleting(null)}>Cancel</Button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
