import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { frontDepth } from '../corners.js';
import { horizontalChains, openingChain, openingClearances } from '../dimensions.js';
import { layoutRun, runFaceLayouts } from '../faceLayouts.js';
import { partNumbers } from '../partNumbers.js';
import { planClearances } from '../clearances.js';
import { planRunPieces } from '../planPieces.js';
import { resolveWall, roomDiagnostics, syncRoom } from '../room.js';
import { wallFaceSegments } from '../wallFaceRow.js';
import { WALL_SIDES } from '../wallSides.js';
import { normalizeElevationDocument } from '../../store/persistence.js';

// Anything that creates an id while deriving gets a predictable one.
vi.mock('uuid', () => {
  let count = 0;
  return { v4: () => `golden-${(count += 1)}` };
});

const NAMES = [
  'G1 Euro kitchen', 'G2 Face frame kitchen', 'G3 Bath alcove',
  'G4 T-filler run', 'G5 Recess room', 'G6 Stacked runs',
];
const fixture = JSON.parse(readFileSync(new URL('./fixtures/golden.json', import.meta.url), 'utf8'));
const document = normalizeElevationDocument(fixture);
// DM4: explicit rectangle picks replace Plain bands without moving boxes or front projections.
// RF3: legacy documents inherit the enabled default, including in the golden layouts.
const { settings } = document;

/** The part fields that exist today; step 298 adds more, and the snapshot mustn't notice. */
function partsOf({ parts }) {
  return parts.map(({ key, kind, wallId, side, runId, pieceId, molding, width, number }) => ({
    key, kind, wallId, side, runId, pieceId, molding, width, number,
  }));
}

function derived(room) {
  const synced = syncRoom(room, settings);
  // RP2 adds report metadata without changing the historical drawing comparison.
  const { reportParts, reportNote, ...drawingRoom } = synced;
  expect({ reportParts, reportNote }).toEqual({ reportParts: {}, reportNote: '' });
  return {
    // DB1 e changes profile storage only; derive from the migrated room while
    // keeping the fixture's historical storage shape in the golden comparison.
    room: {
      ...drawingRoom,
      profile: fixture.rooms.find(({ id }) => id === room.id).profile,
      // UI9d adds override storage; keep comparing the historical wall shape and derived thickness.
      walls: drawingRoom.walls.map(({ thicknessOverride, ...wall }) => {
        void thicknessOverride;
        // FX8 adds a derived choice without changing the historical drawing comparison.
        return {
          ...wall,
          runs: wall.runs.map(({ _tFiller, _crownTop, ...run }) => {
            void _tFiller;
            void _crownTop;
            return run;
          }),
        };
      }),
    },
    diagnostics: roomDiagnostics(room, settings),
    parts: partsOf(partNumbers(synced, settings)),
    clearances: planClearances(synced, settings),
    walls: synced.walls.map((wall) => ({
      id: wall.id,
      faceRows: Object.fromEntries(WALL_SIDES.map((side) => [
        side, wallFaceSegments(synced, wall, side, settings),
      ])),
      sides: Object.fromEntries(WALL_SIDES.map((side) => {
        const view = resolveWall(synced, wall, side);
        return [side, {
          lower: horizontalChains(synced, view, 'lower', settings),
          upper: horizontalChains(synced, view, 'upper', settings),
          wallRow: openingChain(synced, view, settings),
          clearanceRow: openingClearances(synced, view, settings),
          runs: view.runs.map((run) => {
            const layout = layoutRun(synced, view, run, settings);
            return {
              id: run.id,
              frontDepth: frontDepth(run, settings),
              layout,
              plan: planRunPieces(synced, view, run, settings, layout,
                runFaceLayouts(synced, view, run, settings, layout)),
            };
          }),
        }];
      })),
    })),
  };
}

describe('C1 golden rooms', () => {
  it('holds the six rooms', () => {
    expect(document.rooms.map(({ name }) => name)).toEqual(NAMES);
  });

  for (const name of NAMES) {
    it(`${name} derives exactly what it did`, () => {
      // FL2 expands G1's 434f1164 right filler and G2's 4b49c071 left filler by 13/16".
      // FL2.1 b moves only their inner corner-gap/filler (G1 upper) or stile (G2 lower)
      // boundary toward the run by 13/16"; overall chains and physical pieces stay the same.
      // FX5 g adds only derived _panelMiters on G2's single-panel back run; geometry is unchanged.
      // FX4 adds G6's wood top as part 10 and shifts each later G6 part number by one.
      // FX9 a brings G4's Euro T face fronts in by 1/16" to line up with the Ts.
      const room = document.rooms.find((candidate) => candidate.name === name);
      expect(derived(room)).toMatchSnapshot();
    });
  }
});
