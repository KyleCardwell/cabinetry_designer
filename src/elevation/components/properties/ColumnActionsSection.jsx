import { Button } from '../../../ui/index.js';
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { columnLayoutOf, findCell } from '../../model/cellTree.js';
import { isNestedGrid } from '../../model/grid.js';
import {
  applyColumnToRun,
  pasteColumn,
  removeColumn,
  setClipboard,
} from '../../store/elevationSlice.js';
import PanelSection from '../panel/PanelSection.jsx';

// cellId names the root column, including when a nested leaf is selected.
export default function ColumnActionsSection({ wall, run, cellId }) {
  const dispatch = useDispatch();
  const clipboard = useSelector((state) => state.elevation.clipboard);
  const [copied, setCopied] = useState(false);
  const copyTimer = useRef(null);
  useEffect(() => {
    setCopied(false);
    return () => clearTimeout(copyTimer.current);
  }, [wall.id, run.id, cellId]);

  const node = run.grid && findCell(run.grid, cellId)?.cell.node;
  if (!node) return null;
  const targetable = isNestedGrid(node) || node.kind === 'cabinet';
  const actionBase = { wallId: wall.id, runId: run.id, cellId };

  return (
    <PanelSection id="piece.column" title="Column">
      <div className="grid grid-cols-2 gap-2">
        <Button
          type="button"
          onClick={() => {
            dispatch(setClipboard({ kind: 'columnLayout', data: columnLayoutOf(run.grid, cellId) }));
            setCopied(true);
            clearTimeout(copyTimer.current);
            copyTimer.current = setTimeout(() => setCopied(false), 1500);
          }}
          size="sm"
        >
          {copied ? 'Copied' : 'Copy column'}
        </Button>
        {targetable && clipboard?.kind === 'columnLayout' && (
          <Button type="button" onClick={() => dispatch(pasteColumn(actionBase))} size="sm">
            Paste column
          </Button>
        )}
        {targetable && (
          <Button type="button" onClick={() => dispatch(applyColumnToRun(actionBase))} size="sm">
            Apply to all columns
          </Button>
        )}
        <Button type="button" onClick={() => dispatch(removeColumn(actionBase))} variant="danger" size="sm">
          Remove column
        </Button>
      </div>
    </PanelSection>
  );
}
