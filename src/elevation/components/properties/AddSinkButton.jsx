import { useDispatch } from 'react-redux';
import { v4 as uuid } from 'uuid';
import { resolveProfile } from '../../model/profile.js';
import { isCountertop, runTop } from '../../model/tops.js';
import { addSink } from '../../store/elevationSlice.js';

// The same cell rule used by Center over, including nested cabinet and open cells.
export function isSinkCell(piece) {
  return ['cabinet', 'void'].includes(piece?.kind) && !String(piece.role ?? '').startsWith('end');
}

function canAddSink({ room, wall, run, piece, settings }) {
  return isSinkCell(piece) && isCountertop(runTop(wall, run, resolveProfile(settings, room, wall)).kind);
}

export function addSinkOnCell(dispatch, props) {
  if (!canAddSink(props)) return;
  const { wall, run, piece } = props;
  dispatch(addSink({
    wallId: wall.id, runId: run.id,
    sink: { id: uuid(), shape: 'oval', width: 19, depth: 16, mount: 'undermount', setback: 3,
      from: piece.id, to: piece.id },
  }));
}

export default function AddSinkButton(props) {
  const dispatch = useDispatch();
  if (!canAddSink(props)) return null;

  return (
    <button
      type="button"
      onClick={() => addSinkOnCell(dispatch, props)}
      className="w-full rounded bg-gray-700 px-3 py-2 text-sm font-medium text-gray-100 hover:bg-gray-600"
    >
      Add sink
    </button>
  );
}
