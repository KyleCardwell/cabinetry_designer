import { Shape } from 'react-konva';
import { pullOutlines } from '../model/pullLayouts.js';
import { outlineGeometry } from './outlinePath.js';

export default function Pulls({ pulls, transform, stroke = '#f1f5f9', strokeWidth = 1 }) {
  return pulls.flatMap((entry) => (entry.outlines ?? pullOutlines(entry)).map((outline, index) => (
    <Shape
      key={`${entry.partId}:${index}`}
      {...outlineGeometry(outline, transform)}
      stroke={stroke}
      strokeWidth={strokeWidth}
      fillEnabled={false}
      listening={false}
    />
  )));
}
