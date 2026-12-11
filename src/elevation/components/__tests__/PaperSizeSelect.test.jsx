import { expect, it, vi } from 'vitest';
import { useDispatch, useSelector } from 'react-redux';
import PaperSizeSelect from '../PaperSizeSelect.jsx';
import { setPref } from '../../store/elevationSlice.js';

vi.mock('react-redux', () => ({ useDispatch: vi.fn(), useSelector: vi.fn() }));

it('shows the PDF paper pref and saves a pick before telling the caller (Kyle 2026-12-10)', () => {
  const dispatch = vi.fn();
  const onChanged = vi.fn();
  useDispatch.mockReturnValue(dispatch);
  useSelector.mockImplementation((select) => select({ elevation: { prefs: { paperSize: 'ledger' } } }));
  const select = PaperSizeSelect({ onChanged }).props.children[1];
  expect(select.props.value).toBe('ledger');
  select.props.onChange({ target: { value: 'letter' } });
  expect(dispatch).toHaveBeenCalledWith(setPref({ key: 'paperSize', value: 'letter' }));
  expect(onChanged).toHaveBeenCalledWith('letter');
  expect(PaperSizeSelect({ value: 'archD' }).props.children[1].props.value).toBe('archD');
});
