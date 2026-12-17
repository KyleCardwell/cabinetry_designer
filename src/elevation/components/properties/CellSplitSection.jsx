import { Button } from '../../../ui/index.js';
import PanelSection from '../panel/PanelSection.jsx';
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { CELL_DIRECTIONS, MAX_CELL_SPLIT } from '../../model/index.js';
import {
  equalizeCells,
  removeCell,
  splitCell,
  unsplitCell,
} from '../../store/elevationSlice.js';
const NUMBER_CLASS = 'w-16 rounded border border-gray-600 bg-gray-900 px-2 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';

export default function CellSplitSection({
  wall, run, cellId, nested, removable = nested, canSplit = true, directions = CELL_DIRECTIONS,
}) {
  const dispatch = useDispatch();
  const [count, setCount] = useState(2);
  const actionBase = { wallId: wall.id, runId: run.id, cellId };
  const split = (direction) => dispatch(splitCell({
    ...actionBase,
    direction,
    count: Number(count),
  }));

  if (!canSplit && !nested && !removable) return null;

  return (
    <PanelSection id="piece.split" title="Split">
      <div className="space-y-2">
        {canSplit && (
          <div className="flex items-center justify-between">
            <label className="flex items-center gap-2 text-xs text-gray-300">
              Cells
              <input
                type="number"
                min={2}
                max={MAX_CELL_SPLIT}
                value={count}
                onChange={(event) => setCount(event.target.value)}
                onBlur={() => {
                  const value = Math.round(Number(count));
                  setCount(Number.isFinite(value)
                    ? Math.min(MAX_CELL_SPLIT, Math.max(2, value))
                    : 2);
                }}
                className={NUMBER_CLASS}
              />
            </label>
          </div>
        )}
        {canSplit && (
          <div className="grid grid-cols-2 gap-2">
            {directions.includes('across') && (
              <Button type="button" onClick={() => split('across')} size="sm">
                Split across
              </Button>
            )}
            {directions.includes('down') && (
              <Button type="button" onClick={() => split('down')} size="sm">
                Split down
              </Button>
            )}
          </div>
        )}
        {(nested || removable) && (
          <div className="grid grid-cols-3 gap-2">
            {nested && (
              <Button
                type="button"
                onClick={() => dispatch(equalizeCells(actionBase))}
                size="sm"
              >
                Make equal
              </Button>
            )}
            {nested && (
              <Button
                type="button"
                onClick={() => dispatch(unsplitCell(actionBase))}
                size="sm"
              >
                Unsplit
              </Button>
            )}
            {removable && (
              <Button
                type="button"
                onClick={() => dispatch(removeCell(actionBase))}
                variant="danger" size="sm"
              >
                Remove cell
              </Button>
            )}
          </div>
        )}
      </div>
    </PanelSection>
  );
}
