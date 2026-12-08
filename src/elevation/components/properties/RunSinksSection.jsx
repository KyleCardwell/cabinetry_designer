import { resolveProfile } from '../../model/profile.js';
import { runScene } from '../../model/runScene.js';
import { runSinks } from '../../model/sinks.js';
import { isCountertop, runTop } from '../../model/tops.js';
import PanelSection from '../panel/PanelSection.jsx';
import AddSinkButton, { isSinkCell } from './AddSinkButton.jsx';
import SinkRow from './SinkRow.jsx';
import WarningsList from './WarningsList.jsx';

export default function RunSinksSection({ room, wall, run, settings, piece }) {
  const sinks = run.sinks ?? [];
  const countertop = isCountertop(runTop(wall, run, resolveProfile(settings, room, wall)).kind);
  if (!sinks.length && !countertop) return null;
  if (piece && !isSinkCell(piece)) return null;
  const displayed = piece ? sinks.filter(({ from, to }) => from === piece.id || to === piece.id) : sinks;
  if (piece && !displayed.length && !countertop) return null;
  const cells = runScene(room, wall, run, settings).cells.pieces.filter(isSinkCell)
    .sort((a, b) => a.x - b.x || a.z - b.z);
  const warnings = runSinks(room, wall, run, settings).warnings
    .filter(({ sinkId }) => displayed.some(({ id }) => id === sinkId));

  return (
    <PanelSection id={piece ? 'piece.sinks' : 'run.sinks'} title="Sinks">
      <div className="space-y-3">
        {!piece && !sinks.length && <p className="text-xs text-gray-500">Select a cabinet or open cell to add a sink.</p>}
        {displayed.map((sink) => (
          <SinkRow key={sink.id} wall={wall} run={run} sink={sink} index={sinks.indexOf(sink)} cells={cells} />
        ))}
        {piece && <AddSinkButton room={room} wall={wall} run={run} piece={piece} settings={settings} />}
        {warnings.length > 0 && <WarningsList room={room} layout={{ errors: [], warnings }} />}
      </div>
    </PanelSection>
  );
}
