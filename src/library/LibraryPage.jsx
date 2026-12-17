import { Button } from '../ui/index.js';
import LibraryTransfer from './LibraryTransfer.jsx';

export default function LibraryPage({ title, text, newLabel, onNew, newDisabled, actions, listKey, selection, children }) {
  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-gray-100">{title}</h1>
          <p className="mt-1 text-sm text-gray-400">{text}</p>
        </div>
        <div className="flex shrink-0 flex-wrap items-start gap-2">
          <Button className="shrink-0" onClick={onNew} disabled={newDisabled}>{newLabel}</Button>
          {actions}
          <LibraryTransfer listKey={listKey} selectedIds={selection.selectedIds} />
        </div>
      </div>
      {children}
    </div>
  );
}
