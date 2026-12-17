import { useId, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { doorSection } from '../model/doorSection.js';
import { sectionProfileBounds } from '../model/sectionProfiles.js';
import SectionShapes from './SectionShapes.jsx';

export default function DoorStyleThumbnail({ style, design }) {
  const maskId = useId().replace(/:/g, '');
  const profiles = useSelector((state) => state.elevation.settings.sectionProfiles);
  const drawing = useMemo(() => {
    const section = doorSection(style, design, profiles);
    if (section === null) return null;
    const bounds = [section.body, ...section.placed.map(({ geometry }) => geometry)]
      .map((geometry) => sectionProfileBounds({ geometry }));
    const minX = Math.min(...bounds.map((b) => b.minX));
    const maxX = Math.max(...bounds.map((b) => b.maxX));
    const minY = Math.min(0, ...bounds.map((b) => b.minY));
    const maxY = Math.max(0, ...bounds.map((b) => b.maxY));
    const scale = Math.min(92 / (maxX - minX), 36 / (maxY - minY));
    return { section, bounds: { minX, maxX, minY, maxY }, scale };
  }, [style, design, profiles]);

  return (
    <svg width={96} height={40} viewBox="0 0 96 40" aria-hidden="true" className="shrink-0">
      {drawing && (
        <g transform={`translate(48 20) scale(${drawing.scale}) translate(${-(drawing.bounds.minX + drawing.bounds.maxX) / 2} ${(drawing.bounds.minY + drawing.bounds.maxY) / 2})`}>
          <SectionShapes section={drawing.section} maskId={maskId} bounds={drawing.bounds} />
        </g>
      )}
    </svg>
  );
}
