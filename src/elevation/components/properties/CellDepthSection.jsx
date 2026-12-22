import { Select } from '../../../ui/index.js';
import PanelSection from '../panel/PanelSection.jsx';
import { useDispatch } from 'react-redux';
import { cellDepth, isAssembly } from '../../model/index.js';
import { faceFrontOffset, runFaceThickness } from '../../model/corners.js';
import { setCellDepth } from '../../store/elevationSlice.js';
import InchInput from '../InchInput.jsx';
import { autoInchProps } from '../autoInchProps.js';
import Field from './Field.jsx';

export default function CellDepthSection({ wall, run, piece, item, settings }) {
  const dispatch = useDispatch();
  const assembly = isAssembly(run);
  if (!assembly && item.kind === 'void') return null;

  const cellBase = { wallId: wall.id, runId: run.id, cellId: item.id };

  return (
    <PanelSection id="piece.depth" title="Depth">
      <div className="space-y-2">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Depth">
            <InchInput
              value={item.depth ?? null}
              {...autoInchProps({
                auto: assembly ? run.depth : cellDepth(piece, item, run.depth, settings, runFaceThickness(run, settings), faceFrontOffset(run, settings)),
                onCommit: (depth) => dispatch(setCellDepth({ ...cellBase, depth })) })}
              aria-label="Cell depth"
            />
          </Field>
          <Field label="Line up">
            <Select
              value={item.align ?? 'face'}
              onChange={(event) => dispatch(setCellDepth({ ...cellBase, align: event.target.value }))}
              aria-label="Cell align"
            >
              <option value="face">Faces</option>
              <option value="back">Backs</option>
            </Select>
          </Field>
        </div>
      </div>
    </PanelSection>
  );
}
