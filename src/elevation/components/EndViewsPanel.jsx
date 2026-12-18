import { useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Button, Select } from '../../ui/index.js';
import { endViewLetters, endViews, endViewTitle } from '../model/endViews.js';
import { elevationLetters } from '../model/topology.js';
import { setActiveEndView, setEndView } from '../store/elevationSlice.js';
import PanelSection from './panel/PanelSection.jsx';

const REASONS = {
  sheet: 'Plain sheet panel',
  closed: 'Next to other cabinets or a wall',
  plain: 'No end panel',
};

export default function EndViewsPanel({ room, settings, readOnly = false }) {
  const dispatch = useDispatch();
  const activeEndView = useSelector((state) => state.elevation.activeEndView);
  const views = useMemo(() => room ? endViews(room, settings) : [], [room, settings]);
  const letters = useMemo(() => room ? endViewLetters(room, settings) : new Map(), [room, settings]);
  const wallLetters = useMemo(() => elevationLetters(room), [room]);
  if (!views.length) return null;

  const reasonText = (view) => {
    if (view.reason === 'drawn') {
      const wallLetter = wallLetters.get(view.in);
      if (wallLetter) return `Already on Elevation ${wallLetter}`;
      const letter = letters.get(view.in);
      return letter ? `Already on ${endViewTitle(letter)}` : null;
    }
    if (view.reason === 'match') {
      const match = views.find(({ key }) => key === view.in);
      return match ? `Matches ${match.label}` : null;
    }
    return REASONS[view.reason] ?? null;
  };

  return (
    <PanelSection id="left.endViews" title="End views" defaultOpen={false} badge={String(letters.size)}>
      <div className="space-y-2">
        {views.map((view) => {
          const reason = !view.shown && reasonText(view);
          return (
            <div key={view.key}>
              <div className="flex items-center gap-2">
                <Button
                  size="sm"
                  disabled={!view.shown}
                  aria-pressed={activeEndView === view.key}
                  onClick={() => dispatch(setActiveEndView(view.key))}
                  className={`flex min-w-0 flex-1 items-center gap-2 text-left ${activeEndView === view.key ? 'bg-blue-900' : ''}`}
                >
                  <span className="w-5 shrink-0 text-center text-amber-300">{letters.get(view.key) ?? ''}</span>
                  <span className="truncate">{view.label}</span>
                </Button>
                <Select
                  aria-label={`${view.label} visibility`}
                  value={view.choice}
                  disabled={readOnly}
                  className="w-20 shrink-0 text-xs"
                  onChange={(event) => dispatch(setEndView({ roomId: room.id, key: view.key, choice: event.target.value }))}
                >
                  <option value="auto">Auto</option>
                  <option value="on">On</option>
                  <option value="off">Off</option>
                </Select>
              </div>
              {reason && <p className="mt-1 pl-9 text-[11px] text-gray-500">{reason}</p>}
            </div>
          );
        })}
      </div>
    </PanelSection>
  );
}
