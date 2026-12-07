import { expect, it } from 'vitest';
import { room } from '../../../test/builders.js';
import { countOverrides, layerProfileCount } from '../../components/SettingGroups.jsx';
import { bandFieldsFor } from '../../model/heightBands.js';
import { cleanOverrides, resolveSetting } from '../../model/settingsResolve.js';
import elevationReducer, { createInitialElevationState, setLayerSetting } from '../elevationSlice.js';
import { inheritedChain, selectSettings } from '../selectors.js';

it.each([
  { phase: {}, profile: {}, value: 100, level: 'project' },
  { phase: { crownTop: 102 }, profile: {}, value: 102, level: 'phase' },
  { phase: { crownTop: 102 }, profile: { crownTop: 98 }, value: 98, level: 'room' },
])('resolves crown top $value from $level (ML1)', ({ phase, profile, value, level }) => {
  const state = createInitialElevationState(null);
  state.rooms = [room({ profile })];
  state.activeRoomId = state.rooms[0].id;
  state.settings.defaultProfile.crownTop = 96;
  state.layers = {
    project: { values: { defaultProfile: { crownTop: 100 } } },
    phase: { values: { defaultProfile: phase } },
  };
  const chain = [...inheritedChain(state, 'room'), { level: 'room', values: { defaultProfile: profile } }];
  expect(resolveSetting('defaultProfile.crownTop', chain)).toEqual({ value, source: { level } });
  expect(selectSettings({ elevation: state }).defaultProfile.crownTop).toBe(value);
});

it('pins Plain, Square and None on layers and clears picks back to inheritance (ML1)', () => {
  let state = createInitialElevationState(null);
  state.rooms = [room()];
  state.activeRoomId = state.rooms[0].id;
  state.settings.defaultProfile.furnitureBaseProfileId = 'fb1';
  state.layers = {
    project: { values: { defaultProfile: { crownProfileId: 'cr45' } } },
    phase: { values: {} },
  };
  for (const leaf of ['furnitureBaseProfileId', 'baseCutoutProfileId', 'nosingProfileId']) {
    const key = `defaultProfile.${leaf}`;
    state = elevationReducer(state, setLayerSetting({ level: 'phase', key, value: null }));
    expect(state.layers.phase.values).toEqual({ defaultProfile: { [leaf]: null } });
    expect(resolveSetting(key, inheritedChain(state, 'room')))
      .toEqual({ value: null, source: { level: 'phase' } });
    expect(selectSettings({ elevation: state }).defaultProfile[leaf]).toBeNull();
    expect(cleanOverrides(state.layers.phase.values, 'phase')).toEqual({ defaultProfile: { [leaf]: null } });
    expect(layerProfileCount(state.layers.phase.values)).toBe(1);
    expect(countOverrides([key], state.layers.phase.values)).toBe(1);

    state = elevationReducer(state, setLayerSetting({ level: 'phase', key, value: undefined }));
    expect(state.layers.phase.values).toEqual({});
    expect(layerProfileCount(state.layers.phase.values)).toBe(0);
    if (leaf === 'furnitureBaseProfileId') {
      expect(resolveSetting(key, inheritedChain(state, 'room')))
        .toEqual({ value: 'fb1', source: { level: 'team' } });
      expect(selectSettings({ elevation: state }).defaultProfile[leaf]).toBe('fb1');
    }
  }
  expect(layerProfileCount({ defaultProfile: { crownTop: 100, crownProfileId: 'cr45', crownHeight: undefined } })).toBe(2);
  state = elevationReducer(state, setLayerSetting({ level: 'project', key: 'defaultProfile.crownProfileId', value: null }));
  expect(state.layers.project.values).toEqual({});
});

it('offers the room height bands and rows at project and phase levels (ML1)', () => {
  for (const furnitureBase of [false, true]) {
    const options = { furnitureBase };
    const expected = bandFieldsFor('room', options);
    for (const level of ['project', 'phase']) {
      expect(bandFieldsFor(level, options)).toEqual(expected);
    }
  }
});

it('removes the verify flag when clearing its layer pick (DT4.1)', () => {
  const state = createInitialElevationState(null);
  state.layers = { phase: { values: {
    defaultProfile: { crownProfileId: 'cr45', crownVerify: true },
  } } };
  const next = elevationReducer(state, setLayerSetting({
    level: 'phase', key: 'defaultProfile.crownProfileId', value: undefined,
  }));
  expect(next.layers.phase.values.defaultProfile ?? {}).not.toHaveProperty('crownProfileId');
  expect(next.layers.phase.values.defaultProfile ?? {}).not.toHaveProperty('crownVerify');
});

it('sets and removes a layer verify flag without counting it as a profile override (DT4.1)', () => {
  let state = createInitialElevationState(null);
  state.layers = { project: { values: {} } };
  const key = 'defaultProfile.crownVerify';
  state = elevationReducer(state, setLayerSetting({ level: 'project', key, value: true }));
  expect(state.layers.project.values.defaultProfile.crownVerify).toBe(true);
  expect(layerProfileCount(state.layers.project.values)).toBe(0);
  state = elevationReducer(state, setLayerSetting({ level: 'project', key, value: undefined }));
  expect(state.layers.project.values.defaultProfile ?? {}).not.toHaveProperty('crownVerify');
  expect(layerProfileCount(state.layers.project.values)).toBe(0);
});
