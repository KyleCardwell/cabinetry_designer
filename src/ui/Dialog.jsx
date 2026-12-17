import { useId, useRef } from 'react';
import Button from './Button.jsx';
import useOverlay from './useOverlay.js';

const SIZES = { sm: 'w-[28rem]', md: 'w-[36rem]', lg: 'w-[42rem]', xl: 'w-[64rem]' };

export default function Dialog({ title, onClose, size = 'md', busy = false, closeOnEscape = true, closeOnBackdrop = true, footer, children, className = '', ...props }) {
  const titleId = useId();
  const panelRef = useRef(null);
  useOverlay(panelRef, { onClose, busy, closeOnEscape });
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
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
        className={`${SIZES[size]} max-w-[95vw] max-h-[90vh] flex flex-col rounded border border-gray-700 bg-gray-800 text-gray-100 ${className}`.trim()}
      >
        <div className="flex shrink-0 items-center justify-between gap-3 p-5">
          <h2 id={titleId} className="text-lg font-semibold">{title}</h2>
          {onClose && <Button onClick={onClose} disabled={busy} aria-label="Close dialog">×</Button>}
        </div>
        <div className="min-h-0 overflow-y-auto px-5 pb-5">{children}</div>
        {footer && <div className="shrink-0 border-t border-gray-700 p-5">{footer}</div>}
      </div>
    </div>
  );
}
