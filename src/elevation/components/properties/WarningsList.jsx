import { formatRunWarning } from '../../properties/helpers.js';
import { wallLabel } from '../../model/topology.js';
import { wallSideOf, wallSideView } from '../../model/wallSides.js';

const ERROR_MESSAGES = {
  'over-constrained': 'Fixed widths exceed the run width.',
  'does-not-fill': 'The fixed pieces do not fill the run.',
  'pin-gap': 'The space between pinned cabinets is not filled.',
  'no-room-for-box': 'The height profile leaves no room for this cabinet box.',
  'anchor-opening-missing': 'The anchored opening no longer exists.',
  'anchor-recess-missing': 'The anchored recess no longer exists.',
  'anchor-opening-overlap': 'The run anchor datums cross.',
};

const WARNING_MESSAGES = {
  'recess-overflow': 'Runs past its recess. Keep it inside, or set it on the wall face.',
  'projection-conflict': 'Runs into a projection. Set it on the projection, or out past its face.',
  'mixed-counter-heights': 'The runs below this one have different top heights.',
  'crown-above-ceiling': 'The crown profile extends above the wall height.',
  'soffit-conflict': "Runs into a soffit — anchor it to the soffit's side or split it.",
};

function moldingMessage(warning, room) {
  if (warning.code !== 'molding-profile-mismatch') return null;
  const source = room?.walls.find((wall) => wall.runs.some((run) => run.id === warning.otherRunId));
  const other = source?.runs.find((run) => run.id === warning.otherRunId);
  const view = source && wallSideView(source, wallSideOf(other));
  const label = view ? `${wallLabel(room, view)}${view.side === 'back' ? ' · Back' : ''} · Run ${
    view.runs.findIndex((run) => run.id === warning.otherRunId) + 1}` : warning.otherRunId;
  const band = warning.band === 'crown' ? 'crown' : 'top mold';
  return `${band === 'crown' ? 'Crown' : 'Top mold'} meets a different ${band} at the same height (${label}). They can't miter: change one ${band}${warning.band === 'crown' ? ' or its crown line' : ''}.`;
}

export default function WarningsList({ layout, room }) {
  const warnings = layout.warnings.filter((warning) => warning.code !== 'overhang');
  const hasOverhang = warnings.length !== layout.warnings.length;
  const hasIssues = warnings.length > 0 || layout.errors.length > 0;

  return (
    <section>
      <h3 className="text-xs font-semibold uppercase tracking-wide text-gray-400">
        Warnings &amp; errors
      </h3>
      {!hasIssues ? (
        <p className="mt-2 text-xs text-gray-500">
          {hasOverhang ? 'No other warnings or errors.' : 'No warnings or errors.'}
        </p>
      ) : (
        <ul className="mt-2 space-y-2 text-xs">
          {layout.errors.map((error, index) => (
            <li
              key={`${error.code}-${index}`}
              className="rounded border border-red-900/80 bg-red-950/45 px-2.5 py-2 text-red-300"
            >
              {ERROR_MESSAGES[error.code] ?? error.code}
            </li>
          ))}
          {warnings.map((warning, index) => (
            <li
              key={`${warning.code}-${warning.pieceId}-${index}`}
              className="rounded border border-amber-900/80 bg-amber-950/35 px-2.5 py-2 text-amber-300"
            >
              {moldingMessage(warning, room) ?? formatRunWarning(warning) ?? WARNING_MESSAGES[warning.code] ?? warning.message ?? warning.code}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
