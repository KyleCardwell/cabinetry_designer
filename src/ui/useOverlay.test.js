import { expect, it } from 'vitest';
import { addOverlay, handleOverlayKeyDown, removeOverlay } from './useOverlay.js';

it('sends Escape only to the top overlay until it closes (UI10)', () => {
  const closed = [];
  const stack = [];
  const lower = { options: { current: { onClose: () => closed.push('drawer'), drawer: true } } };
  const upper = { options: { current: { onClose: () => {
    closed.push('dialog');
    removeOverlay(stack, upper);
  } } } };
  addOverlay(stack, lower);
  addOverlay(stack, upper);
  const escape = { key: 'Escape', preventDefault() {}, stopPropagation() {} };
  handleOverlayKeyDown(stack, escape);
  expect(closed).toEqual(['dialog']);
  expect(stack).toEqual([lower]);
  handleOverlayKeyDown(stack, escape);
  expect(closed).toEqual(['dialog', 'drawer']);
});
