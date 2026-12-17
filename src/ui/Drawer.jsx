import { useId, useRef } from 'react';
import Button from './Button.jsx';
import useOverlay from './useOverlay.js';

export default function Drawer({ title, header, actions, onClose, busy = false, closeOnBackdrop = true, closeLabel = 'Close drawer', children, className = '', ...props }) {
  const titleId = useId();
  const panelRef = useRef(null);
  useOverlay(panelRef, { onClose, busy, drawer: true });
  return (
    <div
      className="fixed inset-0 z-40 flex justify-end bg-black/40"
      onClick={(event) => { if (closeOnBackdrop && event.target === event.currentTarget && !busy) onClose?.(); }}
    >
      <div
        {...props}
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-busy={busy || undefined}
        tabIndex={-1}
        className={`flex h-full w-[860px] max-w-full flex-col bg-gray-900 text-gray-100 ${className}`.trim()}
      >
        <div className="shrink-0 bg-gray-800 p-4">
          <div className="flex items-center gap-3">
            <h2 id={titleId} className="flex-1 text-lg font-semibold">{title}</h2>
            {actions}
            <Button onClick={onClose} disabled={busy} aria-label={closeLabel}>×</Button>
          </div>
          {header && <div className="mt-3">{header}</div>}
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">{children}</div>
      </div>
    </div>
  );
}
