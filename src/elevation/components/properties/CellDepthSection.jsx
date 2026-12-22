import { Select } from '../../../ui/index.js';
import PanelSection from '../panel/PanelSection.jsx';
import { useDispatch } from 'react-redux';
import { autoTopDepth, cellDepth, isAssembly } from '../../model/index.js';
import { faceFrontOffset, runFaceThickness } from '../../model/corners.js';
import { setCellDepth, setRegionFields } from '../../store/elevationSlice.js';
import InchInput from '../InchInput.jsx';
import { autoInchProps } from '../autoInchProps.js';
import Field from './Field.jsx';

export default function CellDepthSection({ room, wall, run, piece, item, settings }) {
  const dispatch = useDispatch();
  const assembly = isAssembly(run);
  if (item.kind === 'void') return null;

  const cellBase = { wallId: wall.id, runId: run.id, cellId: item.id };
  const sloped = assembly && item.shape?.type === 'sloped';

  return (
    <PanelSection id="piece.depth" title="Depth">
      <div className="space-y-2">
        {assembly && (
          <Field label="Shape">
            <Select value={sloped ? 'sloped' : 'square'} aria-label="Region shape"
              onChange={(event) => dispatch(setRegionFields({ ...cellBase,
                shape: event.target.value === 'sloped' ? { type: 'sloped' } : null,
              }))}>
              <option value="square">Square</option>
              <option value="sloped">Sloped</option>
            </Select>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label={sloped ? 'Depth at bottom' : 'Depth'}>
            <InchInput
              value={item.depth ?? null}
              {...autoInchProps({
                auto: assembly ? run.depth : cellDepth(piece, item, run.depth, settings, runFaceThickness(run, settings), faceFrontOffset(run, settings)),
                onCommit: (depth) => {
                  if (assembly && depth !== null && (depth <= 0 || depth > run.depth + 1e-6)) return false;
                  dispatch(setCellDepth({ ...cellBase, depth }));
                } })}
              aria-label={sloped ? 'Depth at bottom' : 'Cell depth'}
            />
          </Field>
          {sloped && (
            <Field label="Depth at top">
              <InchInput value={item.shape.topDepth ?? null}
                {...autoInchProps({
                  auto: autoTopDepth(room, wall, run, Math.min(item.depth ?? run.depth, run.depth), settings),
                  min: 'positive',
                  onCommit: (topDepth) => {
                    if (topDepth > run.depth + 1e-6) return false;
                    dispatch(setRegionFields({ ...cellBase,
                      shape: { type: 'sloped', ...(topDepth === null ? {} : { topDepth }) },
                    }));
                  },
                })}
                aria-label="Depth at top" />
            </Field>
          )}
          {!assembly && <Field label="Line up">
            <Select
              value={item.align ?? 'face'}
              onChange={(event) => dispatch(setCellDepth({ ...cellBase, align: event.target.value }))}
              aria-label="Cell align"
            >
              <option value="face">Faces</option>
              <option value="back">Backs</option>
            </Select>
          </Field>}
        </div>
      </div>
    </PanelSection>
  );
}
