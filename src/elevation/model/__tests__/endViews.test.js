import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { room as buildRoom, run, wall as buildWall } from '../../../test/builders.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { endViewDrawing } from '../endViews.js';
import { syncRoom } from '../room.js';

const stored = JSON.parse(readFileSync(new URL('./fixtures/room9b.json', import.meta.url), 'utf8'));
const settings = { ...DEFAULT_SETTINGS, ...stored.settingsOverrides };
const synced = syncRoom(stored, settings);
const peninsula = synced.walls.find(({ name }) => name === 'Wall 4');
const span = ({ x, width }) => [x, x + width];

describe('end view of the Room 9b peninsula (EV1)', () => {
  const view = endViewDrawing(synced, { kind: 'wall', wallId: peninsula.id, endpoint: 'end' }, settings);

  it('measures the view and draws no wall outline at a free wall end', () => {
    expect(view.length).toBeCloseTo(33.3125);
    expect(view.wallPlane).toBeCloseTo(28.6875);
    expect(view.sides).toEqual({ left: false, right: false, top: false });
  });

  it('draws one wall end panel in front of every box and face, with its stiles and rails', () => {
    const panels = view.parts.filter(({ kind }) => kind === 'end_panel');
    expect(panels).toHaveLength(1);
    expect(panels[0].x).toBeCloseTo(3.8125);
    expect(panels[0].width).toBeCloseTo(25.6875);
    expect(panels[0]).toMatchObject({ z: 4, height: 24.5, panelOf: `wall:${peninsula.id}:end` });
    for (const part of view.parts.filter(({ kind }) => kind === 'profile')) {
      expect(panels[0].front).toBeGreaterThan(part.front);
    }
    const { openings } = view.doorDetails.find(({ partId }) => partId === panels[0].id);
    expect(openings[0]).toMatchObject({ x: 6.8125, z: 7, height: 18.5 });
  });

  it('puts the furniture base faces either side of the wall plane', () => {
    const bases = view.parts.filter(({ kind }) => kind === 'furniture_base').map(span).sort((a, b) => a[0] - b[0]);
    expect(bases).toEqual([[3, 28.6875], [28.6875, 30.3125]]);
  });
});

describe('end view of one run on a wall with a base and a tall run (EV1)', () => {
  const base = run({ id: 'base', x: 0, width: 60, anchors: { left: true, right: false } });
  const tall = run({ id: 'tall', cabinetTypeId: CABINET_TYPE_IDS.TALL, x: 60, width: 30, z: 0, height: 84,
    depth: 24, anchors: { left: false, right: false } });
  const room = syncRoom(buildRoom({ walls: [buildWall({ runs: [base, tall] })] }), DEFAULT_SETTINGS);
  const ids = (parts, runId) => parts.filter((part) => part.runId === runId);
  const wallId = room.walls[0].id;

  it('draws the run farther along behind the subject, farther from the viewer', () => {
    const drawn = endViewDrawing(room, { kind: 'run', wallId, runId: 'base', side: 'left' }, DEFAULT_SETTINGS);
    expect(new Set(drawn.parts.map(({ runId }) => runId))).toEqual(new Set(['base', 'tall']));
    const [tallParts, baseParts] = [ids(drawn.parts, 'tall'), ids(drawn.parts, 'base')];
    for (const near of baseParts) for (const far of tallParts) expect(far.front).toBeLessThan(near.front);
  });

  it('leaves out a run nearer the viewer than the subject\'s outer edge', () => {
    const drawn = endViewDrawing(room, { kind: 'run', wallId, runId: 'tall', side: 'left' }, DEFAULT_SETTINGS);
    expect(new Set(drawn.parts.map(({ runId }) => runId))).toEqual(new Set(['tall']));
  });

  it('puts the wall face at the edge the viewer is nearest to', () => {
    const left = endViewDrawing(room, { kind: 'run', wallId, runId: 'base', side: 'left' }, DEFAULT_SETTINGS);
    const right = endViewDrawing(room, { kind: 'run', wallId, runId: 'tall', side: 'right' }, DEFAULT_SETTINGS);
    expect(left.wallPlane).toBe(0);
    expect(left.sides).toEqual({ left: true, right: false, top: true });
    expect(right.wallPlane).toBeCloseTo(right.length);
    expect(right.sides).toEqual({ left: false, right: true, top: true });
  });
});
