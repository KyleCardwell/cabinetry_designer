import { Shape } from 'react-konva';
import { elevationToPlan } from '../model/geometry.js';
import { runSinks } from '../model/sinks.js';
import { wallItems } from '../model/wallItems.js';
import { outlineGeometry } from '../components/outlinePath.js';

const PLAN_TRANSFORM = { scale: 1, offsetX: 0, offsetY: 0, wallHeight: 0 };

export default function PlanFixtures({ room, wall, side, run, settings, frame, scale, stroke, onSelect }) {
  const orientation = Math.sign(frame.r.x * frame.n.y - frame.r.y * frame.n.x);
  const fixtures = run ? runSinks(room, wall, run, settings)
    .flatMap((sink) => [sink, ...(sink.faucet ? [sink.faucet] : [])])
    : wallItems(room, wall, side, settings).map(({ item, plan }) => ({ id: item.id, plan }));
  return fixtures
    .flatMap(({ id, plan }) => plan.loops
      .map(({ closed, points }, index) => {
        // The shared tracer expects z-up; map plan y to -z and reverse bulges for that reflection.
        const outline = points.map(([u, v, bulge = 0]) => {
          const point = elevationToPlan(frame, u, v);
          return [point.x, -point.y, -orientation * bulge];
        });
        return (
          <Shape key={`${id}:${index}`} {...outlineGeometry(outline, PLAN_TRANSFORM, { closed })}
            stroke={stroke} strokeWidth={1 / scale} fillEnabled={false} hitStrokeWidth={8 / scale}
            listening={Boolean(onSelect)} onClick={onSelect} />
        );
      }));
}
