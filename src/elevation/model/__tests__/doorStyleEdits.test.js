import { describe, expect, it } from 'vitest';
import { DEFAULT_DOOR_STYLE, DOOR_DESIGNS, isDoorStyle } from '../doorStyles.js';
import { addAppliedMolding, applyDesignDefaults, doorStyleUses, layerPickOptions, layerStyleUses, newDoorStyle, nextDoorStyleLabel, pickOptions, reassignDoorStyle, removeAppliedMolding, updateAppliedMolding } from '../doorStyleEdits.js';
import { gridLeaves } from '../grid.js';
import { effectiveSettings } from '../effectiveSettings.js';
import { room as buildRoom, run, wall } from '../../../test/builders.js';

const A = { ...DEFAULT_DOOR_STYLE, id: 'ds-a', label: 'A' };
const B = { ...DEFAULT_DOOR_STYLE, id: 'ds-b', label: 'B', thickness: 1 };
const { name, ...UNNAMED } = DEFAULT_DOOR_STYLE;
void name;

it.each(['project', 'phase'])('groups own and inherited part picks by style at %s level (UI13)', (level) => {
  const project = {
    doorStyles: [
      { ...DEFAULT_DOOR_STYLE, id: 'a', label: 'A' },
      { ...DEFAULT_DOOR_STYLE, id: 'b', label: 'B', designId: 'slab' },
    ],
    doorStyleId: 'a',
    drawerFrontStyleId: 'b',
  };
  const phase = {};
  const settings = effectiveSettings({
    settings: { doorDesigns: [{ ...DOOR_DESIGNS[0], code: '110' }, DOOR_DESIGNS[1]] },
    layers: { project: { values: project }, phase: { values: phase } },
  }, buildRoom());

  expect(layerStyleUses(settings, level, level === 'project' ? project : phase))
    .toEqual({ a: ['door', 'panel'], b: ['drawer_front'] });
});

it('names inherited layer defaults and lists styles visible to each level (PS1)', () => {
  const project = { ...A, id: 'P1' };
  const phase = { ...A, id: 'H1' };
  const document = buildRoom({ doorStyles: [A] });
  const settings = effectiveSettings({ settings: { doorDesigns: [{ ...DOOR_DESIGNS[0], code: '110' }] }, layers: {
    project: { values: { doorStyles: [project], doorStyleId: 'P1' } },
    phase: { values: { doorStyles: [phase], doorStyleId: 'H1', drawerFrontStyleId: 'H1' } },
  } }, document);
  const options = pickOptions(document, settings, 'door', []);
  expect(options.inherit).toEqual({ id: 'H1', text: 'Phase default (Phase A · 110 · 13/16")' });
  expect(options.options.map(({ id }) => id)).toEqual(['default', 'P1', 'H1', 'ds-a']);
  expect(options.options.slice(1).map(({ text }) => text))
    .toEqual(['Proj A · 110 · 13/16"', 'Phase A · 110 · 13/16"', 'A · 110 · 13/16"']);
  expect(pickOptions(document, settings, 'drawer_front', []).inherit.text)
    .toBe('Phase default (Phase A · 110 · 13/16")');
  expect(pickOptions(document, settings, 'panel', []).inherit.text)
    .toBe('Same as doors (Phase A · 110 · 13/16")');
  expect(pickOptions(document, settings, 'panel', []).options.map(({ id }) => id))
    .toEqual(['default', 'sheet', 'P1', 'H1', 'ds-a']);
  const phasePicker = layerPickOptions(settings, 'phase', 'door');
  expect(phasePicker.inherit).toEqual({ id: 'P1', text: 'Project default (Proj A · 110 · 13/16")' });
  expect(phasePicker.options.map(({ id }) => id)).toEqual(['default', 'P1', 'H1']);
  const projectPicker = layerPickOptions(settings, 'project', 'panel');
  expect(projectPicker.inherit.text).toBe('Same as doors (Proj A · 110 · 13/16")');
  expect(layerPickOptions(settings, 'project', 'door').inherit.text).toBe('Inherit (Std · 110 · 13/16")');
  expect(layerPickOptions(settings, 'phase', 'drawer_front').inherit.text)
    .toBe('Same as doors (Phase A · 110 · 13/16")');
  expect(projectPicker.options.map(({ id }) => id)).toEqual(['default', 'sheet', 'P1']);
});

describe('door style material (RP1)', () => {
  it('keeps material when copying team or room styles and changing designs', () => {
    for (const base of [DEFAULT_DOOR_STYLE, A]) {
      const original = { ...base, material: 'MAPLE/MDF' };
      const copy = newDoorStyle([A, B], original, 'ds-c');
      expect(copy).toEqual({ ...original, id: 'ds-c', label: 'C', name: undefined });
      expect(copy).not.toHaveProperty('name');
      expect(copy).not.toBe(original);
      expect(isDoorStyle(copy)).toBe(true);
      const changed = applyDesignDefaults(copy, DOOR_DESIGNS[0], DOOR_DESIGNS[1]);
      expect(changed.material).toBe('MAPLE/MDF');
      expect(original).toEqual({ ...base, material: 'MAPLE/MDF' });
    }
  });
});

describe('Step 484 applied molding edits', () => {
  it('adds, edits and removes by index on copies, retaining other style fields and molding order', () => {
    const original = structuredClone(DEFAULT_DOOR_STYLE);
    const added = addAppliedMolding(addAppliedMolding(original));
    const picked = updateAppliedMolding(added, 0, { profileId: 'am1', offset: -0.25 });
    const offset = updateAppliedMolding(picked, 1, { offset: 1.5 });
    expect(offset.appliedMoldings).toEqual([{ profileId: 'am1', offset: -0.25 }, { profileId: null, offset: 1.5 }]);
    expect(removeAppliedMolding(offset, 0)).toEqual({ ...original, appliedMoldings: [{ profileId: null, offset: 1.5 }] });
    expect(updateAppliedMolding(offset, 0, { profileId: null }).appliedMoldings[0])
      .toEqual({ profileId: null, offset: -0.25 });
    expect(original.appliedMoldings).toEqual([]);
    expect(added.appliedMoldings).toEqual([{ profileId: null, offset: 0 }, { profileId: null, offset: 0 }]);
    expect(offset.appliedMoldings[0]).toBe(picked.appliedMoldings[0]);
    expect(offset.profiles).toBe(original.profiles);
    const { appliedMoldings, ...withoutList } = original;
    void appliedMoldings;
    expect(addAppliedMolding(withoutList).appliedMoldings).toEqual([{ profileId: null, offset: 0 }]);
  });

  it('enforces the six-entry limit and rejects invalid indices, profiles and nonfinite offsets', () => {
    const full = { ...DEFAULT_DOOR_STYLE, appliedMoldings: Array.from({ length: 6 }, () => ({ profileId: null, offset: 0 })) };
    expect(addAppliedMolding(full)).toBe(full);
    for (const index of [-1, 6, 0.5, NaN]) {
      expect(updateAppliedMolding(full, index, { offset: 1 })).toBe(full);
      expect(removeAppliedMolding(full, index)).toBe(full);
    }
    for (const offset of [Infinity, -Infinity, NaN, null, '1.5']) {
      expect(updateAppliedMolding(full, 0, { offset })).toBe(full);
    }
    for (const profileId of ['', ' ', undefined, 3]) {
      expect(updateAppliedMolding(full, 0, { profileId })).toBe(full);
    }
    for (const offset of [-100, 0, 0.123, 100]) {
      expect(updateAppliedMolding(full, 0, { offset }).appliedMoldings[0].offset).toBe(offset);
    }
    expect(addAppliedMolding(removeAppliedMolding(full, 0)).appliedMoldings).toHaveLength(6);
    expect(removeAppliedMolding(DEFAULT_DOOR_STYLE, 0)).toBe(DEFAULT_DOOR_STYLE);
  });
});

/** A room picking A and B at every level that can pick a style. */
function room() {
  return buildRoom({
    id: 'room-1',
    doorStyles: [A, B],
    doorStyleId: 'ds-a',
    panelStyleId: 'ds-b',
    walls: [wall({
      id: 'w1',
      doorStyleId: 'ds-b',
      endPanels: { start: { width: null, styleId: 'ds-a' }, end: null },
      runs: [run({
        id: 'r1',
        drawerFrontStyleId: 'ds-a',
        ends: {
          left: { type: 'end_panel', width: null, styleId: 'ds-a', sizes: { stiles: { left: 3.5 } } },
          right: { type: 'filler', width: null },
        },
        items: [
          {
            id: 'c1',
            kind: 'cabinet',
            width: null,
            doorStyleId: 'ds-b',
            face: {
              direction: 'vertical',
              size: null,
              children: [{ type: 'drawer_front', size: 6, styleId: 'ds-a' }, { type: 'door', size: null, styleId: 'ds-b' }],
            },
          },
          { id: 'c2', kind: 'cabinet', width: null },
          { id: 'p1', kind: 'panel', width: 0.75, styleId: 'ds-a' },
        ],
      })],
    })],
  });
}

describe('SPEC-46.1 the room\'s door style list', () => {
  it('labels a new style with the first free letter, then numbers', () => {
    const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map((label) => ({ label }));
    expect([[], [A, B], [B], letters, [...letters, { label: '1' }]].map((styles) => nextDoorStyleLabel(styles)))
      .toEqual(['A', 'C', 'A', '1', '2']);
  });

  it('copies a style as a new one: new id and label, no name, nothing shared', () => {
    expect(newDoorStyle([A, B], DEFAULT_DOOR_STYLE, 'ds-new')).toEqual({ ...UNNAMED, id: 'ds-new', label: 'C' });
    const named = { ...B, name: 'Kitchen', appliedMoldings: [{ profileId: 'am1', offset: -0.5 }] };
    const copy = newDoorStyle([A, named], named, 'ds-c');
    expect([copy.thickness, copy.label, 'name' in copy, copy.stiles === named.stiles, isDoorStyle(copy)])
      .toEqual([1, 'C', false, false, true]);
    expect(copy.appliedMoldings).toEqual(named.appliedMoldings);
    expect(copy.appliedMoldings).not.toBe(named.appliedMoldings);
    expect(copy.appliedMoldings[0]).not.toBe(named.appliedMoldings[0]);
  });

  it('lists every place a style is picked, room to face', () => {
    const at = { wallId: 'w1', runId: 'r1' };
    expect(doorStyleUses(room(), 'ds-a')).toEqual([
      { level: 'room', key: 'doorStyleId' },
      { level: 'wallEndPanel', wallId: 'w1', endpoint: 'start' },
      { level: 'run', ...at, key: 'drawerFrontStyleId' },
      { level: 'runEnd', ...at, side: 'left' },
      { level: 'face', ...at, itemId: 'c1', path: 'r.0' },
      { level: 'panelCell', ...at, cellId: 'p1' },
    ]);
    expect(doorStyleUses(room(), 'ds-b')).toEqual([
      { level: 'room', key: 'panelStyleId' },
      { level: 'wall', wallId: 'w1', key: 'doorStyleId' },
      { level: 'cabinet', ...at, itemId: 'c1', key: 'doorStyleId' },
      { level: 'face', ...at, itemId: 'c1', path: 'r.1' },
    ]);
    expect([doorStyleUses(room(), 'ds-x'), doorStyleUses({ walls: [] }, 'ds-a')]).toEqual([[], []]);
  });

  it('moves every use to another style, or clears it, on a copy', () => {
    const before = room();
    const moved = reassignDoorStyle(before, 'ds-a', 'ds-b');
    expect([doorStyleUses(moved, 'ds-a'), doorStyleUses(moved, 'ds-b').length]).toEqual([[], 10]);
    expect(moved.walls[0].runs[0].ends.left).toEqual({
      type: 'end_panel', width: null, styleId: 'ds-b', sizes: { stiles: { left: 3.5 } },
    });
    expect(doorStyleUses(before, 'ds-a').length).toBe(6);

    const cleared = reassignDoorStyle(before, 'ds-a', null);
    const run = cleared.walls[0].runs[0];
    const leaf = (id) => gridLeaves(run.grid).find((node) => node.id === id);
    expect([
      'doorStyleId' in cleared,
      cleared.walls[0].endPanels.start,
      'drawerFrontStyleId' in run,
      run.ends.left,
      leaf('c1').face.children[0],
      'styleId' in leaf('p1'),
      cleared.doorStyles,
    ]).toEqual([
      false,
      { width: null },
      false,
      { type: 'end_panel', width: null, sizes: { stiles: { left: 3.5 } } },
      { type: 'drawer_front', size: 6 },
      false,
      [A, B],
    ]);
  });
});


describe('Step 527 design defaults', () => {
  const [five, slab, mdf] = DOOR_DESIGNS;
  it('sets MDF thickness and restores hardwood thickness without clearing other dimensions', () => {
    const toMdf = applyDesignDefaults(DEFAULT_DOOR_STYLE, five, mdf);
    expect(toMdf).toEqual({ ...DEFAULT_DOOR_STYLE, designId: 'slab-mdf', thickness: 0.75 });
    expect([toMdf.stiles, toMdf.rails, toMdf.panel.thickness, toMdf.shortFace.slabBelow])
      .toEqual([{ left: 3, right: 3 }, { top: 3, bottom: 3 }, 0.5, 4.8125]);
    expect(applyDesignDefaults(toMdf, mdf, slab)).toEqual({ ...DEFAULT_DOOR_STYLE, designId: 'slab', thickness: 0.8125 });
  });

  it('preserves hand-typed values for absent or equal defaults', () => {
    const typed = { ...DEFAULT_DOOR_STYLE, thickness: 1 };
    const custom = { ...five, id: 'd1', defaults: {} };
    expect(applyDesignDefaults(typed, five, custom)).toEqual({ ...typed, designId: 'd1' });
    expect(applyDesignDefaults(typed, five, slab)).toEqual({ ...typed, designId: 'slab' });
    expect(typed).toEqual({ ...DEFAULT_DOOR_STYLE, thickness: 1 });
  });

  it('applies each changed default on copies, retaining other nested fields', () => {
    const target = { ...five, id: 'd1', defaults: { thickness: 1, stileWidth: 2, panelThickness: 0.625, slabBelow: 5 } };
    const next = applyDesignDefaults(DEFAULT_DOOR_STYLE, five, target);
    expect(next).toEqual({ ...DEFAULT_DOOR_STYLE, designId: 'd1', thickness: 1,
      stiles: { left: 2, right: 2 }, rails: { top: 2, bottom: 2 },
      panel: { type: 'flat', thickness: 0.625 }, shortFace: { ...DEFAULT_DOOR_STYLE.shortFace, slabBelow: 5 } });
    expect(isDoorStyle(next)).toBe(true);
    expect(DEFAULT_DOOR_STYLE.stiles.left).toBe(3);
    expect(applyDesignDefaults(DEFAULT_DOOR_STYLE, { defaults: {} }, five)).toEqual(DEFAULT_DOOR_STYLE);
  });
});
