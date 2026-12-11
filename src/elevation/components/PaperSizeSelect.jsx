import { useDispatch, useSelector } from 'react-redux';
import { PAPER_SIZES, paperSize } from '../model/drawingScale.js';
import { setPref } from '../store/elevationSlice.js';

/**
 * The PDF paper pref, picked where you print (Kyle 2026-12-10): room Export DXF and the phase print panel.
 * `value` shows what a caller has loaded; `onChanged` runs after the pref is saved.
 */
export default function PaperSizeSelect({ value, disabled = false, onChanged }) {
  const dispatch = useDispatch();
  const prefs = useSelector((state) => state.elevation?.prefs);
  return <label className="inline-flex items-center gap-2 text-sm text-gray-300">
    Paper
    <select aria-label="Paper" value={value ?? paperSize(prefs)} disabled={disabled}
      onChange={(event) => {
        dispatch(setPref({ key: 'paperSize', value: event.target.value }));
        onChanged?.(event.target.value);
      }}
      className="rounded border border-gray-600 bg-gray-900 px-2 py-1 text-sm text-gray-100 focus:border-blue-500 focus:outline-none disabled:opacity-50">
      {PAPER_SIZES.map(([size, label]) => <option key={size} value={size}>{label}</option>)}
    </select>
  </label>;
}
