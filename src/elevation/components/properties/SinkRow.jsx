import { useDispatch } from 'react-redux';
import { sinkCentre } from '../../model/sinks.js';
import { formatInches } from '../../model/units.js';
import { removeSink, updateSink } from '../../store/elevationSlice.js';
import InchInput from '../InchInput.jsx';
import Field from './Field.jsx';

const SELECT_CLASS = 'w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';

export function sinkTargetPatch(sink, run, cells, key, cellId) {
  if (cellId === '') {
    const { u } = sinkCentre(sink, run, cells);
    if (!Number.isFinite(u)) return null;
    // Fold the offset into the typed centre so changing modes cannot move the bowl.
    return { from: undefined, to: undefined, at: { from: 'left', x: u - run.x }, offset: undefined };
  }
  return sink.at
    ? { at: undefined, from: cellId, to: cellId }
    : { [key]: cellId };
}

export default function SinkRow({ wall, run, sink, index, cells }) {
  const dispatch = useDispatch();
  const actionBase = { wallId: wall.id, runId: run.id, sinkId: sink.id };
  const update = (patch) => dispatch(updateSink({ ...actionBase, patch }));
  const label = (field) => `Sink ${index + 1} ${field}`;
  const canType = Number.isFinite(sinkCentre(sink, run, cells).u);
  const dimension = (field, key, value, minimum = 'positive') => (
    <Field label={field}>
      <InchInput
        aria-label={label(field)}
        value={value}
        onCommit={(next) => {
          if (!Number.isFinite(next) || (minimum === 'positive' ? next <= 0 : next < 0)) return false;
          update({ [key]: next, ...(key === 'width' && sink.shape === 'round' ? { depth: next } : {}) });
          return true;
        }}
      />
    </Field>
  );

  return (
    <div aria-label={`Sink ${index + 1}`} className="rounded border border-gray-700 bg-gray-900/45 p-3">
      <p className="mb-2 text-xs text-gray-300">Sink {index + 1}</p>
      <p className="mb-1 text-xs text-gray-400">Centre over</p>
      <div className="grid grid-cols-2 gap-2">
        {['from', 'to'].map((key) => (
          <Field key={key} label={key === 'from' ? 'From' : 'To'}>
            <select
              aria-label={label(key === 'from' ? 'From' : 'To')}
              value={sink.at ? '' : sink[key]}
              onChange={(event) => {
                const patch = sinkTargetPatch(sink, run, cells, key, event.target.value);
                if (patch) update(patch);
              }}
              className={SELECT_CLASS}
            >
              {!sink.at && !cells.some(({ id }) => id === sink[key])
                && <option value={sink[key]} disabled>Missing cabinet</option>}
              {cells.map((cell) => (
                <option key={cell.id} value={cell.id}>
                  {cell.kind === 'void' ? 'Open' : 'Cabinet'} {formatInches(cell.width)}
                </option>
              ))}
              <option value="" disabled={!canType}>Typed position</option>
            </select>
          </Field>
        ))}
        {sink.at && (
          <>
            <Field label="Measure from">
              <select
                aria-label={label('Measure from')}
                value={sink.at.from}
                onChange={(event) => {
                  const from = event.target.value;
                  update({ at: { from, x: from === sink.at.from ? sink.at.x : run.width - sink.at.x } });
                }}
                className={SELECT_CLASS}
              >
                <option value="left">Left</option>
                <option value="right">Right</option>
              </select>
            </Field>
            <Field label="Centre at">
              <InchInput
                aria-label={label('Centre at')}
                value={sink.at.x}
                onCommit={(x) => {
                  if (!Number.isFinite(x)) return false;
                  update({ at: { ...sink.at, x } });
                  return true;
                }}
              />
            </Field>
          </>
        )}
        <Field label="Offset (+ right)">
          <InchInput
            aria-label={label('Offset')}
            value={sink.offset}
            allowBlank
            placeholder="0"
            onCommit={(offset) => {
              if (offset !== null && !Number.isFinite(offset)) return false;
              update({ offset: offset ?? undefined });
              return true;
            }}
          />
        </Field>
        <Field label="Shape">
          <select
            aria-label={label('Shape')}
            value={sink.shape}
            onChange={(event) => {
              const shape = event.target.value;
              update({ shape, ...(shape === 'round' ? { depth: sink.width } : {}),
                ...(shape === 'rectangle' && sink.radius === undefined ? { radius: 1 } : {}) });
            }}
            className={SELECT_CLASS}
          >
            <option value="oval">Oval</option>
            <option value="round">Round</option>
            <option value="rectangle">Rectangle</option>
          </select>
        </Field>
        {dimension('Width', 'width', sink.width)}
        {sink.shape !== 'round' && dimension('Depth', 'depth', sink.depth)}
        {sink.shape === 'rectangle' && dimension('Corner radius', 'radius', sink.radius ?? 0, 'nonNegative')}
        <Field label="Mount">
          <select
            aria-label={label('Mount')}
            value={sink.mount}
            onChange={(event) => {
              const mount = event.target.value;
              update({ mount, ...(mount === 'vessel' && sink.height === undefined ? { height: 5 } : {}) });
            }}
            className={SELECT_CLASS}
          >
            <option value="undermount">Undermount</option>
            <option value="drop_in">Drop-in</option>
            <option value="vessel">Vessel</option>
          </select>
        </Field>
        {sink.mount === 'vessel' && dimension('Height', 'height', sink.height ?? 5)}
        {dimension('Setback', 'setback', sink.setback, 'nonNegative')}
      </div>
      <button
        type="button"
        aria-label={`Remove sink ${index + 1}`}
        onClick={() => dispatch(removeSink(actionBase))}
        className="mt-2 text-sm text-red-300 hover:text-red-200"
      >Remove</button>
    </div>
  );
}
