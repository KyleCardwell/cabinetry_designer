import { expect, it } from 'vitest';
import { auto, room, run, wall } from '../../../test/builders.js';
import { withBuildCache } from '../buildCache.js';
import { DEFAULT_SETTINGS } from '../constants.js';
import { effectiveSettings } from '../effectiveSettings.js';
import { newFinishGroup } from '../finishGroups.js';
import { BUILT_IN_MATERIALS } from '../materials.js';
import { roomParts } from '../parts.js';
import { roomFinishGroups, roomFinishText } from '../roomFinishGroups.js';

const P = { ...newFinishGroup([], null, 'P'), materialId: 'mat-paint-grade', finish: 'SW Alabaster' };
const W = { ...newFinishGroup([P], null, 'W'), materialId: 'mat-walnut', finish: 'Natural' };
const E = { ...W, id: 'E', label: 'C', finish: 'Ebony' };
const N = { ...W, id: 'N', label: 'D' };

it('collects room groups in part order and joins their Wood and Finish text (MT6)', () => {
  for (const { picks, own = P.id, ids, text } of [
    { picks: [undefined, W.id], ids: [P.id, W.id], text: { wood: 'PAINT GRADE / WALNUT', finish: 'SW ALABASTER / NATURAL' } },
    { picks: [W.id, W.id], ids: [W.id], text: { wood: 'WALNUT', finish: 'NATURAL' } },
    { picks: [W.id, E.id], ids: [W.id, E.id], text: { wood: 'WALNUT', finish: 'NATURAL / EBONY' } },
    { picks: [], ids: [P.id], text: { wood: 'PAINT GRADE', finish: 'SW ALABASTER' } },
    { picks: [W.id, undefined], ids: [P.id, W.id], text: { wood: 'PAINT GRADE / WALNUT', finish: 'SW ALABASTER / NATURAL' } },
    { picks: [W.id, N.id], ids: [W.id, N.id], text: { wood: 'WALNUT', finish: 'NATURAL' } },
    { picks: [W.id, undefined], own: null, ids: [W.id, null], text: { wood: 'WALNUT', finish: 'NATURAL' } },
  ]) {
    const document = room({ ...(own ? { finishGroupId: own } : {}), walls: [wall({ runs: picks
      .map((pick, index) => run({ id: `r${index}`, x: index * 60, width: 60,
        autoCount: false, items: [auto(`cab${index}`)], top: 'none', overrides: { toeKickHeight: 0 },
        ...(pick ? { finishGroupId: pick } : {}),
      })).reverse() })] });
    const settings = effectiveSettings({ settings: { ...DEFAULT_SETTINGS, materials: BUILT_IN_MATERIALS },
      layers: { project: { values: { finishGroups: [P, W, E, N] } } } }, document);
    withBuildCache(() => {
      const groups = roomFinishGroups(document, settings);
      expect(roomFinishGroups(document, settings)).toBe(groups);
      expect(groups.map(({ id }) => id)).toEqual(ids);
      expect(groups.map(({ resolved }) => resolved.group?.id ?? null)).toEqual(ids);
      const parts = roomParts(document, settings);
      expect(parts.every(({ kind }) => kind !== 'molding')).toBe(true);
      for (const { id, partKeys } of groups) {
        expect(partKeys).toEqual(parts.filter(({ runId }) => {
          const index = Number(runId.slice(1));
          return (picks[index] ?? own ?? null) === id;
        }).map(({ key }) => key));
      }
      expect(roomFinishText(document, settings)).toEqual(text);
    }, document);
  }
});
