import { useEffect, useRef } from 'react';

const FIELDS = 'input:not(:disabled), select:not(:disabled), textarea:not(:disabled)';
const CONTROLS = `${FIELDS}, button:not(:disabled), a[href], [tabindex]:not([tabindex="-1"])`;
const overlays = [];

export function addOverlay(stack, overlay) {
  stack.push(overlay);
}

export function removeOverlay(stack, overlay) {
  const index = stack.indexOf(overlay);
  if (index !== -1) stack.splice(index, 1);
}

// Dispatch once to the top entry, even if closing it removes it synchronously.
export function handleOverlayKeyDown(stack, event) {
  const overlay = stack.at(-1);
  if (!overlay) return;
  const { panel, options } = overlay;
  const { onClose, busy, closeOnEscape = true, drawer = false } = options.current;
  if (event.key === 'Escape') {
    if (!closeOnEscape || (drawer && event.target?.matches('input, select, textarea'))) return;
    event.preventDefault();
    event.stopPropagation();
    if (!busy) onClose?.();
  }
  if (event.key === 'Tab') {
    const controls = [...panel.querySelectorAll(CONTROLS)]
      .filter((control) => control.tabIndex >= 0 && control.getClientRects().length > 0);
    const first = controls[0];
    const last = controls.at(-1);
    const active = panel.ownerDocument.activeElement;
    if (!first) {
      event.preventDefault();
      panel.focus();
    } else if (event.shiftKey && (active === first || !controls.includes(active))) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && (active === last || !controls.includes(active))) {
      event.preventDefault();
      first.focus();
    }
  }
}

const handleKeyDown = (event) => handleOverlayKeyDown(overlays, event);

export default function useOverlay(panelRef, config) {
  const options = useRef(config);
  options.current = config;
  useEffect(() => {
    const previousFocus = document.activeElement;
    const panel = panelRef.current;
    const overlay = { panel, options };
    const wasEmpty = overlays.length === 0;
    addOverlay(overlays, overlay);
    if (wasEmpty) document.addEventListener('keydown', handleKeyDown);
    const firstField = [...panel.querySelectorAll(FIELDS)]
      .find((field) => field.tabIndex >= 0 && field.getClientRects().length > 0);
    (firstField ?? panel).focus();
    return () => {
      const wasTop = overlays.at(-1) === overlay;
      removeOverlay(overlays, overlay);
      if (!overlays.length) document.removeEventListener('keydown', handleKeyDown);
      if (wasTop && previousFocus?.isConnected) previousFocus.focus();
    };
  }, [panelRef]);
}
