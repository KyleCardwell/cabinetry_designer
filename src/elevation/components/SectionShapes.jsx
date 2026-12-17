import { sectionProfileSvgPath } from '../model/sectionProfiles.js';

export default function SectionShapes({ section, maskId, bounds: { minX, maxX, minY, maxY } }) {
  return (
    <>
      <defs>
        <mask id={maskId} maskUnits="userSpaceOnUse" x={minX - 0.25} y={-maxY - 0.25} width={maxX - minX + 0.5} height={maxY - minY + 0.5}>
          <rect x={minX - 0.25} y={-maxY - 0.25} width={maxX - minX + 0.5} height={maxY - minY + 0.5} fill="white" />
          {section.cuts.map(({ slot, geometry }, index) => (
            <path
              key={`${slot}-${index}`}
              d={sectionProfileSvgPath({ geometry })}
              fill="black"
              vectorEffect="non-scaling-stroke"
              strokeLinejoin="round"
            />
          ))}
        </mask>
      </defs>
      <path
        d={sectionProfileSvgPath({ geometry: section.body })}
        className="text-gray-400"
        fill="currentColor"
        fillOpacity={0.2}
        fillRule="evenodd"
        stroke="currentColor"
        strokeOpacity={0.6}
        strokeWidth={1}
        mask={`url(#${maskId})`}
        vectorEffect="non-scaling-stroke"
        strokeLinejoin="round"
      />
      <line
        x1={minX}
        y1={0}
        x2={maxX}
        y2={0}
        className="text-gray-600"
        stroke="currentColor"
        strokeWidth={1}
        strokeDasharray="4 4"
        vectorEffect="non-scaling-stroke"
      />
      {section.placed.map(({ slot, index, side, name, geometry }) => geometry.loops.map((loop) => (
        <path
          key={`${slot}-${index ?? ''}-${side ?? ''}-${loop.id}`}
          d={sectionProfileSvgPath({ geometry: { ...geometry, loops: [loop] } })}
          className="text-blue-400"
          fill={loop.closed ? 'currentColor' : 'none'}
          fillOpacity={loop.closed ? 0.3 : undefined}
          stroke="currentColor"
          strokeWidth={loop.closed ? 1.5 : 2}
          vectorEffect="non-scaling-stroke"
          strokeLinejoin="round"
        >
          <title>{slot === 'applied' ? `Applied molding ${index + 1}: ${name}` : name}</title>
        </path>
      )))}
    </>
  );
}
