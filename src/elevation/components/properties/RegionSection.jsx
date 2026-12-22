import { useDispatch } from 'react-redux';
import { Select } from '../../../ui/index.js';
import { regionFinished } from '../../model/assemblies.js';
import { setRegionFields } from '../../store/elevationSlice.js';
import PanelSection from '../panel/PanelSection.jsx';
import Field from './Field.jsx';

export default function RegionSection({ wall, run, item }) {
  const dispatch = useDispatch();
  const actionBase = { wallId: wall.id, runId: run.id, cellId: item.id };

  return (
    <PanelSection id="piece.region" title="Region">
      <div className="grid grid-cols-2 gap-2">
        <Field label="Finished sides">
          <Select
            value={item.finished ?? ''}
            onChange={(event) => dispatch(setRegionFields({
              ...actionBase, finished: event.target.value || null,
            }))}
            aria-label="Region finished sides"
          >
            <option value="">
              {`Auto (${regionFinished(null, wall) === 'four' ? '4 sides' : '3 sides'})`}
            </option>
            <option value="front">Front only</option>
            <option value="three">3 sides</option>
            <option value="four">4 sides</option>
          </Select>
        </Field>
        <Field label="Built by">
          <Select
            value={item.builtBy ?? ''}
            onChange={(event) => dispatch(setRegionFields({
              ...actionBase, builtBy: event.target.value || null,
            }))}
            aria-label="Region built by"
          >
            <option value="">Auto (Shop)</option>
            <option value="shop">Shop</option>
            <option value="stone">Stone</option>
            <option value="others">By others</option>
            <option value="drawing">Drawing only</option>
          </Select>
        </Field>
      </div>
    </PanelSection>
  );
}
