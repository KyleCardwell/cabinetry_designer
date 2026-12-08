import { expect, it } from 'vitest';
import { configureStore } from '@reduxjs/toolkit';
import { Provider } from 'react-redux';
import { renderToStaticMarkup } from 'react-dom/server';
import RoomHeightsPanel from '../RoomHeightsPanel.jsx';
import RunBottomSection, { LightRailFields } from '../properties/RunBottomSection.jsx';
import elevationReducer, { createInitialElevationState, updateRoomProfile } from '../../store/elevationSlice.js';
import { CABINET_TYPE_IDS, DEFAULT_SETTINGS } from '../../model/constants.js';
import { resolveProfile } from '../../model/profile.js';
import { newSectionProfile } from '../../model/sectionProfiles.js';
import { room, run, wall } from '../../../test/builders.js';

const nodes = (tree) => Array.isArray(tree) ? tree.flatMap(nodes)
  : tree && typeof tree === 'object' ? [tree, ...nodes(tree.props?.children)] : [];
const control = (tree, label) => nodes(tree).find(({ props }) => props['aria-label'] === label);
const inputTag = (html, label) => html.match(new RegExp(`<input[^>]*aria-label="${label}"[^>]*>`))?.[0];

it('shows the room light rail band with inherited Standard and Verify on a pick (DT6)', () => {
  const state = createInitialElevationState(null);
  const currentRoom = room({ walls: [] });
  state.rooms = [currentRoom];
  state.activeRoomId = currentRoom.id;
  const store = configureStore({ reducer: { elevation: elevationReducer }, preloadedState: { elevation: state } });
  const render = () => renderToStaticMarkup(<Provider store={store}><RoomHeightsPanel query="Light rail" /></Provider>);

  const inherited = render();
  expect(inherited).toContain('data-height-band="lightRail"');
  expect(inherited).toContain('Inherit (Standard)');
  expect(inputTag(inherited, 'Room Light rail profile verify')).toContain('disabled');

  store.dispatch(updateRoomProfile({ roomId: currentRoom.id, key: 'lightRailProfileId', value: null }));
  expect(inputTag(render(), 'Room Light rail profile verify')).not.toContain('disabled');
  store.dispatch(updateRoomProfile({ roomId: currentRoom.id, key: 'lightRailVerify', value: true }));
  expect(inputTag(render(), 'Room Light rail profile verify')).toContain('checked');
});

it('hides light rail Doors at Faces and writes Standard or removes the inherited pick (DT6)', () => {
  const settings = { ...DEFAULT_SETTINGS, sectionProfiles: [newSectionProfile([], 'lr1', null, 'light_rail')] };
  const profile = resolveProfile(settings);
  let part = { id: 'rail', kind: 'light_rail', doors: 'cover', front: 'box' };
  const currentRun = run({ cabinetTypeId: CABINET_TYPE_IDS.UPPER, bottom: [part] });
  const currentWall = wall({ runs: [currentRun] });
  const currentRoom = room({ walls: [currentWall] });
  const state = createInitialElevationState(null);
  const store = configureStore({ reducer: { elevation: elevationReducer }, preloadedState: { elevation: state } });
  const card = renderToStaticMarkup(<Provider store={store}><RunBottomSection
    room={currentRoom} run={currentRun} settings={settings}
    actionBase={{ wallId: currentWall.id, runId: currentRun.id }}
  /></Provider>);
  expect(card).toContain('aria-label="Light rail front"');
  expect(card).toContain('aria-label="Light rail doors"');

  // These fields are pure: invoke their actual callbacks without mocking React hooks.
  const fields = () => LightRailFields({ part, run: currentRun, profile, settings, frame: false, onChange: (next) => { part = next; } });
  const choose = (label, value) => control(fields(), label).props.onChange({ target: { value } });
  choose('Light rail front', 'faces');
  expect(control(fields(), 'Light rail doors')).toBeUndefined();
  choose('Light rail profile', 'plain');
  expect(part).toHaveProperty('profileId', null);
  expect(inputTag(renderToStaticMarkup(fields()), 'Light rail profile verify')).not.toContain('disabled');
  choose('Light rail profile', 'lr1');
  expect(control(fields(), 'Light rail height').props).toMatchObject({ disabled: true, title: 'Set by the profile' });
  choose('Light rail profile', '');
  expect(part).not.toHaveProperty('profileId');
  expect(control(fields(), 'Light rail height').props.disabled).toBe(false);
});
