import { useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Button } from '../../ui/index.js';
import { sectionNumbers } from '../model/sections.js';
import { wallLabel } from '../model/topology.js';
import { formatInches } from '../model/units.js';
import { setActiveEndView } from '../store/elevationSlice.js';
import PanelSection from './panel/PanelSection.jsx';

export default function SectionsPanel({ room }) {
  const dispatch = useDispatch();
  const activeEndView = useSelector((state) => state.elevation.activeEndView);
  const numbers = useMemo(() => sectionNumbers(room), [room]);
  if (!numbers.size) return null;
  const sections = [...room.sections].sort((a, b) => numbers.get(a.id) - numbers.get(b.id));
  return (
    <PanelSection id="left.sections" title="Sections" defaultOpen={false} badge={String(numbers.size)}>
      <div className="space-y-2">
        {sections.map((section) => {
          const key = `section:${section.id}`;
          const wall = room.walls.find(({ id }) => id === section.wallId);
          return (
            <Button key={key} size="sm" aria-pressed={activeEndView === key}
              onClick={() => dispatch(setActiveEndView(key))}
              className={`flex w-full items-center gap-2 text-left ${activeEndView === key ? 'bg-blue-900' : ''}`}>
              <span className="w-5 shrink-0 text-center text-amber-300">{numbers.get(section.id)}</span>
              <span className="min-w-0 flex-1 truncate">{wallLabel(room, wall)}</span>
              <span className="shrink-0 text-gray-400">{formatInches(section.value)} from {section.from}</span>
            </Button>
          );
        })}
      </div>
    </PanelSection>
  );
}
