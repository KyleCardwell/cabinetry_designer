import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { room, run, wall } from '../../../test/builders.js';
import { bandPaths } from '../bandPaths.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { frontDepth, runBackOffset } from '../corners.js';
import { moldingPast, moldingProfiles } from '../moldingProfiles.js';
import { shippingMoldings } from '../items/bandItems.js';
import { resolveProfile } from '../profile.js';
import { resolveWall, syncRoom } from '../room.js';
import { runBands } from '../runBands.js';
import { runScene } from '../runScene.js';

const { profiles } = JSON.parse(readFileSync(new URL('./fixtures/sectionProfiles.json', import.meta.url), 'utf8'));
const settings = {
  ...DEFAULT_SETTINGS,
  defaultProfile: { ...DEFAULT_SETTINGS.defaultProfile, crownProfileId: 'cr45', topMoldProfileId: 'tm3' },
  sectionProfiles: profiles,
};

function meetingRoom({ corner = false, aLine = 'main', bLine = 'L2' } = {}) {
  const a = run({ id: 'A', cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto',
    crownLineId: aLine, depth: 12, width: 48, x: corner ? 96 : 0,
    anchors: { left: false, right: corner }, cornerClearance: { right: 0 } });
  const b = run({ id: 'B', cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto',
    crownLineId: bLine, depth: 12, width: 48, x: corner ? 0 : 48,
    anchors: { left: corner, right: false } });
  const first = wall({ id: 'w1', profile: { wallHeight: 108 }, runs: corner ? [a] : [a, b] });
  const walls = [first];
  if (corner) {
    first.connections = { end: { wallId: 'w2', endpoint: 'start' } };
    walls.push(wall({ id: 'w2', x1: 144, y1: 0, x2: 144, y2: 144,
      profile: { wallHeight: 108 }, runs: [b],
      connections: { start: { wallId: 'w1', endpoint: 'end' } } }));
  }
  return syncRoom(room({ crownLines: [{ id: 'L2', height: 102 }], walls }), settings);
}

describe('moldings meeting at different heights', () => {
  it.each([
    { label: 'touching crowns', kind: 'crown', expectedA: { type: 'die-in', against: { kind: 'run', id: 'B' } }, expectedB: { type: 'return' } },
    { label: 'higher crown stopped at the other front', corner: true, kind: 'crown',
      expectedA: { type: 'die-in', against: { kind: 'run', id: 'B' } }, expectedB: { type: 'return' } },
    { label: 'higher crown reaching the wall', corner: true, aLine: 'L2', bLine: 'main', kind: 'crown',
      expectedA: { type: 'die-in', against: { kind: 'wall', id: 'w2' } }, expectedB: { type: 'die-in', against: { kind: 'run', id: 'A' } } },
    { label: 'equal-height crowns mitred at the corner', corner: true, bLine: 'main', kind: 'crown',
      expectedA: { type: 'mitre' }, expectedB: { type: 'mitre' } },
    { label: 'touching top molds', kind: 'topMold', expectedA: { type: 'die-in', against: { kind: 'run', id: 'B' } }, expectedB: { type: 'return' } },
  ])('resolves $label (ML3)', ({ kind, expectedA, expectedB, ...input }) => {
    const subject = meetingRoom(input);
    const { ends } = bandPaths(subject, settings);
    const end = (id, side) => [...ends.values()].find((entry) => entry.runId === id
      && entry.side === side && entry.pathId.startsWith(`${kind}:`));
    expect(end('A', 'right')).toMatchObject(expectedA);
    expect(end('B', 'left')).toMatchObject(expectedB);
  });

  it('includes the exposed higher crown return in shipping molding footage (ML3)', () => {
    const subject = meetingRoom({ corner: true });
    let fronts = 0;
    let returns = 0;
    let cornerReturn = 0;
    for (const stored of subject.walls) {
      const view = resolveWall(subject, stored);
      for (const current of view.runs) {
        const band = runBands(subject, view, current, settings, runScene(subject, view, current, settings)).crown;
        const length = frontDepth(current, settings) - runBackOffset(current)
          + moldingPast(moldingProfiles(resolveProfile(settings, subject, view), settings, current), 'crown', settings);
        fronts += band.width;
        returns += band.ends.filter(({ type }) => type === 'return').length * length;
        if (current.id === 'B' && band.ends[0].type === 'return') cornerReturn = length;
      }
    }
    expect(cornerReturn).toBeGreaterThan(0);
    expect(shippingMoldings(subject, settings).crown.measured).toBeCloseTo(fronts + returns);
  });
});
