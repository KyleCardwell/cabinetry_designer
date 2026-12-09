import { useDispatch } from 'react-redux';
import { formatInches, formatInchesInput, resolveSink, runScene, runSinks, sinkRoomKind } from '../../model/index.js';
import { gridLeaves } from '../../model/grid.js';
import { setCellSink } from '../../store/elevationSlice.js';
import InchInput from '../InchInput.jsx';
import PanelSection from '../panel/PanelSection.jsx';
import Field from './Field.jsx';
import SinkFaucetFields from './SinkFaucetFields.jsx';
import WarningsList from './WarningsList.jsx';

const SELECT_CLASS = 'w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';

export default function CellSinkSection({ room, wall, run, piece, item, settings }) {
  const dispatch = useDispatch();
  if (!['cabinet', 'void'].includes(item.kind) || item.purpose !== 'sink') return null;

  const placed = runSinks(room, wall, run, settings);
  const pieces = new Map(runScene(room, wall, run, settings).cells.pieces.map((cell) => [cell.id, cell]));
  const label = (id) => {
    const cell = pieces.get(id);
    return cell ? `${cell.kind === 'void' ? 'Open' : 'Cabinet'} ${formatInches(cell.width)}` : 'Missing cell';
  };
  const owner = placed.find(({ covers }) => covers.includes(item.id));
  if (owner) {
    return (
      <PanelSection id="piece.sink" title="Sink">
        <p className="text-xs text-gray-400">Part of the sink on {label(owner.cellId)}</p>
      </PanelSection>
    );
  }

  const candidates = gridLeaves(run.grid)
    .filter((cell) => cell.purpose === 'sink' && cell.id !== item.id && pieces.has(cell.id))
    .sort((a, b) => pieces.get(a.id).x - pieces.get(b.id).x);
  const stored = item.sink ?? {};
  const sink = placed.find(({ cellId }) => cellId === item.id)?.sink
    ?? resolveSink(stored, sinkRoomKind(room.name), piece.width);
  const warnings = placed.warnings.filter(({ cellId }) => cellId === item.id);
  const patch = (key, value) => dispatch(setCellSink({
    wallId: wall.id, runId: run.id, cellId: item.id, patch: { [key]: value },
  }));
  const inchField = (key, title) => (
    <Field label={title}>
      <InchInput
        value={stored[key]}
        placeholder={formatInchesInput(sink[key])}
        allowBlank
        onCommit={(value) => {
          if (value !== null && (!Number.isFinite(value)
            || (['width', 'depth', 'height'].includes(key) && value <= 0)
            || (['radius', 'setback'].includes(key) && value < 0))) return false;
          patch(key, value ?? undefined);
        }}
        aria-label={`Sink ${title.toLowerCase()}`}
      />
    </Field>
  );

  return (
    <PanelSection id="piece.sink" title="Sink">
      <div className="space-y-2.5">
        <Field label="Spans to">
          <select
            value={stored.spanTo ?? ''}
            onChange={(event) => patch('spanTo', event.target.value || undefined)}
            aria-label="Sink spans to"
            className={SELECT_CLASS}
          >
            <option value="">None</option>
            {stored.spanTo && !candidates.some(({ id }) => id === stored.spanTo) && (
              <option value={stored.spanTo}>Missing cell</option>
            )}
            {candidates.map(({ id }) => <option key={id} value={id}>{label(id)}</option>)}
          </select>
        </Field>
        <Field label="Shape">
          <select value={sink.shape} onChange={(event) => patch('shape', event.target.value)} aria-label="Sink shape" className={SELECT_CLASS}>
            <option value="oval">Oval</option>
            <option value="round">Round</option>
            <option value="rectangle">Rectangle</option>
          </select>
        </Field>
        {inchField('width', 'Width')}
        {sink.shape !== 'round' && inchField('depth', 'Depth')}
        {sink.shape === 'rectangle' && inchField('radius', 'Corner radius')}
        <Field label="Mount">
          <select value={sink.mount} onChange={(event) => patch('mount', event.target.value)} aria-label="Sink mount" className={SELECT_CLASS}>
            <option value="undermount">Undermount</option>
            <option value="drop_in">Drop-in</option>
            <option value="vessel">Vessel</option>
          </select>
        </Field>
        {sink.mount === 'vessel' && inchField('height', 'Height')}
        {inchField('setback', 'Setback')}
        {inchField('offset', 'Offset')}
        <SinkFaucetFields settings={settings} value={stored.faucet} onChange={(faucet) => patch('faucet', faucet)} />
        {warnings.length > 0 && <WarningsList layout={{ errors: [], warnings }} room={room} />}
      </div>
    </PanelSection>
  );
}
