import { useCallback, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { accessoryText } from '../elevation/model/accessories.js';
import { effectText } from '../elevation/model/accessoryEffects.js';
import { formatPrice, PRICING_UNIT_LABELS } from '../elevation/model/libraryPricing.js';
import { formatInches } from '../elevation/model/units.js';
import { addAccessory, deleteAccessory } from '../elevation/store/elevationSlice.js';
import AccessoryEditor from './AccessoryEditor.jsx';
import LibraryPage from './LibraryPage.jsx';
import LibraryTable from './LibraryTable.jsx';
import { useLibrarySelection } from './LibrarySelection.jsx';

function openingText(accessory) {
  return [['width', 'W'], ['depth', 'D'], ['height', 'H']]
    .filter(([key]) => accessory.minOpening[key] !== null)
    .map(([key, label]) => `${formatInches(accessory.minOpening[key])} ${label}`)
    .join(' · ') || '—';
}

function sizeText(accessory) {
  return [['width', 'W'], ['height', 'H'], ['depth', 'D']]
    .filter(([key]) => accessory.size[key] !== null)
    .map(([key, label]) => accessory.size[key] === 'section' ? 'section W' : `${formatInches(accessory.size[key])} ${label}`)
    .join(' · ') || '—';
}

export default function AccessoriesPage() {
  const dispatch = useDispatch();
  const { settings, source, teamServices = [] } = useSelector((state) => state.elevation);
  const shopData = source === 'cloud';
  const accessories = settings.accessories ?? [];
  const selection = useLibrarySelection(accessories);
  const [editingId, setEditingId] = useState(null);
  const closeEditor = useCallback(() => setEditingId(null), []);
  const editingAccessory = accessories.find((accessory) => accessory.id === editingId);

  const add = () => {
    const action = addAccessory();
    dispatch(action);
    setEditingId(action.payload.id);
  };

  return (
    <LibraryPage
      title="Accessories"
      text="Organizers, inserts and other parts placed in cabinet interiors."
      newLabel="New accessory"
      onNew={add}
      listKey="accessories"
      selection={selection}
    >
      <LibraryTable
        rows={accessories}
        columns={[
          { heading: 'Name', render: (accessory) => (
            <span className="font-medium text-gray-100">{accessory.name}</span>
          ) },
          { heading: 'Goes in', render: (accessory) => (
            <>
              {accessory.attachesTo === 'section' ? 'Section' : 'Drawer box'}{accessory.wholeSection ? ' · whole section' : ''}
              {accessory.effects.length > 0 && (
                <div className="mt-1 text-xs text-gray-400">{accessory.effects.map((effect) => effectText(effect, settings.slides)).join(' · ')}</div>
              )}
            </>
          ) },
          { heading: 'Min opening', render: (accessory) => openingText(accessory) },
          { heading: 'Size', render: (accessory) => (
            <>
              {sizeText(accessory)}
              {accessory.lengthDeduction !== null && (
                <div className="mt-1 text-xs text-gray-400">
                  {accessory.lengthDeduction === 0 ? 'ordered at section width' : `ordered at section − ${formatInches(accessory.lengthDeduction)}`}
                </div>
              )}
            </>
          ) },
          { heading: 'Report text', render: (accessory) => (
            <span className={accessory.reportText ? undefined : 'text-gray-500'}>{accessoryText(accessory)}</span>
          ) },
          { heading: 'Price', render: (accessory) => formatPrice(accessory.price, PRICING_UNIT_LABELS[accessory.pricing]) },
        ]}
        selection={selection}
        shopData={shopData}
        onEdit={(accessory) => setEditingId(accessory.id)}
        onCopy={(accessory) => dispatch(addAccessory({ baseId: accessory.id }))}
        onDelete={(accessory) => dispatch(deleteAccessory({ accessoryId: accessory.id }))}
        confirmNote="Rooms that use it will ask for a replacement when opened."
      />
      {!accessories.length && <p className="text-sm text-gray-400">No accessories yet. Add the ones the shop uses with New accessory.</p>}
      {editingAccessory && <AccessoryEditor key={editingAccessory.id} accessory={editingAccessory} accessories={accessories} slides={settings.slides} services={teamServices} onClose={closeEditor} />}
    </LibraryPage>
  );
}
