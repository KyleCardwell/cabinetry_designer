import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { endViewDrawing, endViewPayload } from '../endViews.js';
import { rectangle } from '../libraryShapes.js';
import { syncRoom } from '../room.js';
import { E, S, legShape, noEnds } from './fixtures/legs.js';
import { goldenRooms } from './helpers/goldenRooms.js';
import { handFixtureShapes } from './handFixtureShapes.js';

const settings = { ...DEFAULT_SETTINGS, runFlex: 0, shapes: [legShape()] };

it.each([
  { fixture: 'faucet', side: 'left', span: [3.625, 9.625], top: 43, front: -29, pointX: 9.625 },
  { fixture: 'faucet', side: 'right', span: [19, 25], top: 43, front: 31, pointX: 19 },
  { fixture: 'vessel', side: 'left', span: [6.625, 22.625], top: 41, front: -20 },
])('places a $fixture in the $side side view (EV4)', ({ fixture, side, span, top, front, pointX }) => {
  const shapes = handFixtureShapes();
  const options = { ...DEFAULT_SETTINGS, shapes };
  const sink = { shape: 'rectangle', width: 20, depth: 16, radius: 2,
    ...(fixture === 'vessel' ? { mount: 'vessel', height: 5 }
      : { faucet: { shapeId: shapes.find(({ name }) => name === 'Bath faucet').id, mount: 'deck' } }),
  };
  const input = room({ name: 'Kitchen', walls: [wall({ runs: [run({
    x: 0, width: 60, autoCount: false, top: 'wood',
    items: [{ ...auto('C'), purpose: 'sink', sink, face: { type: 'door', size: null } }],
  })] })] });
  const synced = syncRoom(input, options);
  const end = { kind: 'run', wallId: synced.walls[0].id, runId: synced.walls[0].runs[0].id, side };
  const drawing = endViewDrawing(synced, end, options);
  const id = `${drawing.key}:sink:C${fixture === 'faucet' ? ':faucet' : ''}`;
  const parts = drawing.parts.filter(({ kind }) => kind === 'fixture');
  expect(parts).toEqual([{ id, kind: 'fixture', runId: end.runId,
    x: span[0], width: span[1] - span[0], z: 36, height: top - 36,
    front, back: fixture === 'vessel' ? -40 : side === 'left' ? -31 : 29,
    coversBoxEdges: false, opaque: false, openEdges: ['left', 'right', 'top', 'bottom'],
  }]);
  const [shape] = drawing.shapes;
  expect(drawing.shapes).toHaveLength(1);
  expect(shape).toMatchObject({ partId: id, kind: 'fixture', depth: 0, loops: [{ closed: true, points: expect.any(Array) }] });
  expect(shape).not.toHaveProperty('block');
  if (fixture === 'faucet') {
    expect(shape.loops[0].points).toContainEqual([pointX, 42.5, 0]);
    if (side === 'right') expect(drawing.length).toBe(28.625);
  } else {
    expect(shape.loops[0].points).toEqual([
      [22.625, 41, 0], [22.625, 38, -0.414214], [20.625, 36, 0],
      [8.625, 36, -0.414214], [6.625, 38, 0], [6.625, 41, 0],
    ]);
  }
  expect(endViewPayload(synced, { key: drawing.key, end, label: 'End' }, 'A1', options).shapes).toEqual(drawing.shapes);
});

it.each(['furniture base', 'run panel', 'wall panel'])('places legs and their %s in side views (EV4)', (scenario) => {
  let input;
  let options = settings;
  if (scenario === 'furniture base') {
    const loaded = goldenRooms().find(({ key }) => key === 'N2').load();
    input = loaded.room;
    options = loaded.settings;
  } else {
    input = room({ walls: [wall({ id: 'w', x2: 96, thickness: scenario === 'wall panel' ? 4.5 : 0,
      runs: [run({ id: 'R', x: scenario === 'run panel' ? 30 : 0, width: 36, ends: noEnds,
        autoCount: false, items: [auto('cabinet')],
        anchors: { left: scenario === 'wall panel', right: false },
        ...(scenario === 'run panel' ? { endLegs: { right: { legs: 'both', front: S, back: S, fit: 'between' } } } : {}),
      })], ...(scenario === 'wall panel' ? {
        endPanels: { start: { width: null }, end: null },
        endLegs: { start: { faces: { front: E }, fit: 'between', panel: {} } },
      } : {}),
    })] });
  }
  const synced = syncRoom(input, options);
  const w = scenario === 'furniture base' ? synced.walls.find(({ id }) => id === synced.wallOrder[2]) : synced.walls[0];
  const end = scenario === 'wall panel' ? { kind: 'wall', wallId: w.id, endpoint: 'start' }
    : { kind: 'run', wallId: w.id, runId: w.runs[0].id, side: 'right' };
  const drawing = endViewDrawing(synced, end, options);
  const legs = drawing.parts.filter(({ kind }) => kind === 'leg').sort((a, b) => a.x - b.x);
  const panel = drawing.parts.find(({ kind }) => kind === 'end_panel');
  const expected = {
    'furniture base': { length: 30.3125, spans: [[3, 5.5, 98.75], [27.8125, 30.3125, 100]], panel: [5.5, 30.3125, 97.5] },
    'run panel': { length: 28.625, spans: [[3.75, 7.25, 66], [25.125, 28.625, 66]], panel: [7.25, 25.125, 65.75] },
    'wall panel': { length: 36.125, spans: [[7.5, 11, 0], [29.375, 32.875, 0]], panel: [11, 29.375, -0.25] },
  }[scenario];
  expect(drawing.length).toBe(expected.length);
  const endLegs = scenario === 'furniture base' ? legs.filter(({ id }) => id.includes(':endleg:right-')) : legs;
  expect(endLegs.map(({ x, width, front }) => [x, x + width, front])).toEqual(expected.spans);
  expect([panel.x, panel.x + panel.width, panel.front]).toEqual(expected.panel);
  expect(drawing.shapes.map(({ partId }) => partId).sort()).toEqual(legs.map(({ id }) => id).sort());
  for (const shape of drawing.shapes) {
    expect(shape).toMatchObject({ kind: 'leg', depth: 0, loops: expect.any(Array) });
    expect(shape).not.toHaveProperty('block');
  }
  expect(endViewPayload(synced, { key: drawing.key, end, label: 'End' }, 'A1', options).shapes).toEqual(drawing.shapes);
  if (scenario === 'furniture base') {
    expect(drawing.wallPlane).toBe(30.3125);
    expect(drawing.parts.find(({ kind }) => kind === 'furniture_base').front).toBe(98.3125);
  } else if (scenario === 'run panel') {
    expect(panel).toMatchObject({ z: 0, height: 34.5 });
    expect(drawing.parts.filter(({ id, kind }) => id.endsWith(':box') || kind === 'toe_kick')
      .map(({ front }) => front)).toEqual([62.5, 62.5]);
    expect(drawing.doorDetails.find(({ partId }) => partId === panel.id).openings.length).toBeGreaterThan(0);
  } else {
    expect(drawing.parts.find(({ kind }) => kind === 'wing_wall').front).toBe(-1.0625);
  }
});

it('swaps distinct side and left profiles for a mirrored leg (EV4)', () => {
  const shape = { id: 'drawn', name: 'Drawn leg', kind: 'leg', version: 1, archived: false,
    box: { x: 0, y: 2, z: 0, w: 3.5, d: 3.5, h: 1 }, stretch: { z: [[0, 1]] },
    views: { front: rectangle(0, 0, 3.5, 1, 'f', 'front'),
      side: rectangle(2, 0, 1, 1, 's', 'side'), left: rectangle(2, 0, 2, 1, 'l', 'left') },
  };
  for (const mirror of [false, true]) {
    const options = { ...settings, shapes: [shape] };
    const input = room({ walls: [wall({ runs: [run({ x: 30, width: 36, ends: noEnds,
      legs: [{ ...S, id: 'hand', shapeId: shape.id, from: 'right', yFrom: 'front', ...(mirror ? { mirror: true } : {}) }],
    })] })] });
    const synced = syncRoom(input, options);
    const drawing = endViewDrawing(synced,
      { kind: 'run', wallId: synced.walls[0].id, runId: synced.walls[0].runs[0].id, side: 'right' }, options);
    const [loop] = drawing.shapes[0].loops;
    expect(loop.points).toEqual([[3.75, 0, 0], [mirror ? 5.75 : 4.75, 0, 0],
      [mirror ? 5.75 : 4.75, 34.5, 0], [3.75, 34.5, 0]]);
  }
});
