import { Select } from '../../../ui/index.js';
import Field from './Field.jsx';
import PanelSection from '../panel/PanelSection.jsx';
import { useDispatch } from 'react-redux';
import { CABINET_TYPE_IDS, isInsetStyle, resolveStyle } from '../../model/index.js';
import { setRunFaceOptions, setRunStyle } from '../../store/elevationSlice.js';
import StyleFields from './StyleFields.jsx';

const UPPER_BOTTOM_LABELS = {
  overhang: 'Overhang (doors below box)',
  counter: 'Flush (on counter / nothing below)',
};

export default function RunStyleFields({ room, wall, run, settings }) {
  const dispatch = useDispatch();
  const at = { wallId: wall.id, runId: run.id };

  const overrideCount = Object.values(run.style ?? {}).filter((value) => value != null).length
    + Number(run.hanging === true) + Number(run.upperBottom != null && run.upperBottom !== 'overhang');

  return (
    <PanelSection id="run.style" title="Cabinet style" badge={overrideCount}>
      <div className="space-y-3">
        <StyleFields
          label="Run"
          level="Run"
          inheritedFrom="Room"
          value={run.style}
          inherited={resolveStyle(settings, room)}
          onChange={(style) => dispatch(setRunStyle({ ...at, style }))}
        />

        {run.cabinetTypeId === CABINET_TYPE_IDS.BASE && isInsetStyle(resolveStyle(settings, room, run)) && (
          <label className="flex items-center gap-2 text-xs text-gray-300">
            <input
              type="checkbox"
              checked={run.hanging === true}
              onChange={(event) => dispatch(setRunFaceOptions({ ...at, hanging: event.target.checked }))}
              aria-label="Hanging base"
            />
            Hanging (bottom rail hangs below the box)
          </label>
        )}

        {run.cabinetTypeId === CABINET_TYPE_IDS.UPPER && (
          !(run.bottom?.length) ? (
            <Field label="Bottom">
              <Select
                value={run.upperBottom === 'flush' ? 'counter' : (run.upperBottom ?? 'overhang')}
                onChange={(event) => dispatch(setRunFaceOptions({ ...at, upperBottom: event.target.value }))}
                aria-label="Upper bottom"
              >
                {Object.entries(UPPER_BOTTOM_LABELS).map(([value, text]) => (
                  <option key={value} value={value}>{text}</option>
                ))}
              </Select>
            </Field>
          ) : (
            <p className="text-xs text-gray-500">Bottom: set by Below the run</p>
          )
        )}
      </div>
    </PanelSection>
  );
}
