import { v4 as uuid } from 'uuid';

function rectangle(left, bottom, right, top) {
  return { points: [[left, bottom], [right, bottom], [right, top], [left, top]] };
}

function circle(radius) {
  return {
    points: [[radius, 0], [-radius, 0]],
    arcs: {
      0: { center: [0, 0], ccw: true },
      1: { center: [0, 0], ccw: true },
    },
  };
}

/** Closed paths, with optional arcs keyed by their starting point's index. */
function view(...paths) {
  const points = {};
  const loops = paths.map((path, loopIndex) => {
    const ids = path.points.map((point, index) => {
      const id = `l${loopIndex}p${index}`;
      points[id] = point;
      return id;
    });
    return {
      id: `l${loopIndex}`, closed: true,
      segs: ids.map((from, index) => ({
        type: path.arcs?.[index] ? 'arc' : 'line',
        from, to: ids[(index + 1) % ids.length],
        ...path.arcs?.[index],
      })),
    };
  });
  return { units: 'in', points, loops };
}

function fixture(name, box, views) {
  return { id: uuid(), name, version: 1, archived: false, kind: 'fixture', box, views, stretch: {} };
}

/** Editable team-library starters; y points back toward the wall in every view. */
export function starterFixtureShapes() {
  return [
    fixture('Kitchen faucet', { x: -1.25, y: -8.625, z: 0, w: 2.5, d: 9.875, h: 15 }, {
      front: view({
        points: [[-1.25, 0], [1.25, 0], [1.25, 1.5], [0.625, 1.5], [0.625, 14.375],
          [-0.625, 14.375], [-0.625, 1.5], [-1.25, 1.5]],
        arcs: { 4: { center: [0, 14.375], ccw: true } },
      }),
      side: view({
        points: [[-1.25, 0], [1.25, 0], [1.25, 1.5], [0.625, 1.5], [0.625, 10.375],
          [-8.625, 10.375], [-8.625, 8.5], [-7.375, 8.5], [-7.375, 10.375],
          [-0.625, 10.375], [-0.625, 1.5], [-1.25, 1.5]],
        arcs: {
          4: { center: [-4, 10.375], ccw: true },
          8: { center: [-4, 10.375], ccw: false },
        },
      }),
      plan: view(circle(1.25), rectangle(-0.625, -8.625, 0.625, -1.25)),
    }),
    fixture('Bath faucet', { x: -1, y: -5, z: 0, w: 2, d: 6, h: 7 }, {
      front: view({
        points: [[-1, 0], [1, 0], [1, 1], [0.5, 1], [0.5, 6.5], [-0.5, 6.5], [-0.5, 1], [-1, 1]],
        arcs: { 4: { center: [0, 6.5], ccw: true } },
      }),
      side: view({
        points: [[-1, 0], [1, 0], [1, 1], [0.5, 1], [0.5, 7], [-4.5, 7], [-5, 6.5],
          [-5, 5.75], [-4.25, 5.75], [-4.25, 6.25], [-0.5, 6.25], [-0.5, 1], [-1, 1]],
      }),
      plan: view(circle(1), rectangle(-0.375, -5, 0.375, -1)),
    }),
    fixture('Wall-mount bath faucet', { x: -1.5, y: -8, z: -1.5, w: 3, d: 8, h: 3 }, {
      front: view(circle(1.5), circle(0.375)),
      side: view({
        points: [[0, -1.5], [0, 1.5], [-0.5, 1.5], [-0.5, 0.375], [-8, 0.375],
          [-8, -1], [-7.25, -1], [-7.25, -0.375], [-0.5, -0.375], [-0.5, -1.5]],
      }),
      plan: view(rectangle(-1.5, -0.5, 1.5, 0), rectangle(-0.375, -8, 0.375, -0.5)),
    }),
    fixture('Toilet', { x: -10, y: -28, z: 0, w: 20, d: 28, h: 30 }, {
      front: view(rectangle(-10, 15, 10, 30), {
        points: [[-4.5, 0], [4.5, 0], [4.5, 8], [7, 10], [7, 15], [-7, 15], [-7, 10], [-4.5, 8]],
      }),
      side: view(rectangle(-8, 15, 0, 30), {
        points: [[-6, 0], [-20, 0], [-26, 10], [-28, 15], [-6, 15]],
      }),
      plan: view(rectangle(-10, -8, 10, 0), {
        points: [[-7, -8], [7, -8], [7, -21], [-7, -21]],
        arcs: { 2: { center: [0, -21], ccw: false } },
      }),
    }),
  ];
}
