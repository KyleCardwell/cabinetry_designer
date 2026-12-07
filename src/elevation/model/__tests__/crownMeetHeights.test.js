import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { room, run, wall } from '../../../test/builders.js';
import { bandPaths, moldingMismatches } from '../bandPaths.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../constants.js';
import { frontDepth, runBackOffset } from '../corners.js';
import { moldingPast, moldingProfiles } from '../moldingProfiles.js';
import { shippingMoldings } from '../items/bandItems.js';
import { resolveProfile } from '../profile.js';
import { resolveWall, syncRoom } from '../room.js';
import { runBands } from '../runBands.js';
import { runScene } from '../runScene.js';
import { roomDiagnostics } from '../roomSync.js';
import { cove35 } from './fixtures/cove35.js';

const { profiles } = JSON.parse(readFileSync(new URL('./fixtures/sectionProfiles.json', import.meta.url), 'utf8'));
const tm3 = profiles.find(({ id }) => id === 'tm3');
const tmDeep = { ...tm3, id: 'tm-deep', geometry: { ...tm3.geometry,
  points: Object.fromEntries(Object.entries(tm3.geometry.points).map(([id, [x, y]]) => [id, [x + 1, y]])) } };
const settings = {
  ...DEFAULT_SETTINGS,
  defaultProfile: { ...DEFAULT_SETTINGS.defaultProfile, crownProfileId: 'cr45', topMoldProfileId: 'tm3' },
  sectionProfiles: [...profiles, cove35, tmDeep],
};

function meetingRoom({ corner = false, straight = false, aLine = 'main', bLine = 'L2', bProfile = {} } = {}) {
  const twoWalls = corner || straight;
  const a = run({ id: 'A', cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto',
    crownLineId: aLine, depth: 12, width: 48, x: twoWalls ? 96 : 0,
    anchors: { left: false, right: twoWalls }, cornerClearance: { right: 0 } });
  const b = run({ id: 'B', cabinetTypeId: CABINET_TYPE_IDS.UPPER, heightMode: 'auto',
    crownLineId: bLine, depth: 12, width: 48, x: twoWalls ? 0 : 48,
    anchors: { left: twoWalls, right: false } });
  const first = wall({ id: 'w1', profile: { wallHeight: 108 }, runs: twoWalls ? [a] : [a, b] });
  const walls = [first];
  if (twoWalls) {
    first.connections = { end: { wallId: 'w2', endpoint: 'start' } };
    walls.push(wall({ id: 'w2', x1: 144, y1: 0, x2: straight ? 288 : 144, y2: straight ? 0 : 144,
      profile: { wallHeight: 108, ...bProfile }, runs: [b],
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

describe('molding profile mismatch warnings', () => {
  it.each([
    { label: 'different crowns at one crown top', bLine: 'main', bProfile: { crownProfileId: 'cove35' }, bands: ['crown'] },
    { label: 'different top molds at one crown top', bLine: 'main', bProfile: { topMoldProfileId: 'tm-deep' }, bands: ['topMold'] },
    { label: 'matching profiles', bLine: 'main', bands: [] },
    { label: 'a crown that is not drawn', bLine: 'main', bProfile: { crownProfileId: 'none' }, bands: [] },
    { label: 'different crown tops', bLine: 'L2', bProfile: { crownProfileId: 'cove35', topMoldProfileId: 'tm-deep' }, bands: [] },
  ])('reports profile mismatches for $label (ML3)', ({ bands, ...input }) => {
    const subject = meetingRoom({ corner: true, ...input });
    const expected = bands.flatMap((band) => [
      { runId: 'A', otherRunId: 'B', band }, { runId: 'B', otherRunId: 'A', band },
    ]);
    expect(moldingMismatches(subject, settings)).toEqual(expected);
    const diagnostics = roomDiagnostics(subject, settings);
    for (const runId of ['A', 'B']) {
      expect(diagnostics[runId].warnings.filter(({ code }) => code === 'molding-profile-mismatch'))
        .toEqual(expected.filter((entry) => entry.runId === runId)
          .map(({ band, otherRunId }) => ({ code: 'molding-profile-mismatch', band, otherRunId })));
    }
  });

  it('warns both touching runs across a straight wall join (ML3)', () => {
    const subject = meetingRoom({ straight: true, bLine: 'main', bProfile: { crownProfileId: 'cove35' } });
    expect(moldingMismatches(subject, settings)).toEqual([
      { runId: 'A', otherRunId: 'B', band: 'crown' },
      { runId: 'B', otherRunId: 'A', band: 'crown' },
    ]);
    const diagnostics = roomDiagnostics(subject, settings);
    expect(diagnostics.A.warnings).toContainEqual({ code: 'molding-profile-mismatch', band: 'crown', otherRunId: 'B' });
    expect(diagnostics.B.warnings).toContainEqual({ code: 'molding-profile-mismatch', band: 'crown', otherRunId: 'A' });
  });
});
