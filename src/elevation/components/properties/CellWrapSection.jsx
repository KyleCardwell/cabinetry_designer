import { Button } from '../../../ui/index.js';
import PanelSection from '../panel/PanelSection.jsx';
import { useState } from 'react';
import { useDispatch } from 'react-redux';
import { wrapCell } from '../../store/elevationSlice.js';

export default function CellWrapSection({ wall, run, cellId }) {
  const dispatch = useDispatch();
  const [bottom, setBottom] = useState(false);
  const wrap = (through) => dispatch(wrapCell({
    wallId: wall.id,
    runId: run.id,
    cellId,
    through,
    bottom,
  }));

  return (
    <PanelSection id="piece.wrap" title="Wrap">
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-2 text-xs text-gray-300">
            <input
              type="checkbox"
              checked={bottom}
              onChange={(event) => setBottom(event.target.checked)}
            />
            Bottom panel
          </label>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" onClick={() => wrap('sides')} size="sm">
            Sides through
          </Button>
          <Button type="button" onClick={() => wrap('top')} size="sm">
            Top through
          </Button>
        </div>
      </div>
    </PanelSection>
  );
}
