import { useCallback, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { BUILT_IN_PULL_IDS } from '../elevation/model/pulls.js';
import { formatPrice } from '../elevation/model/libraryPricing.js';
import { formatInches } from '../elevation/model/units.js';
import { addPull, deletePull } from '../elevation/store/elevationSlice.js';
import PullEditor from './PullEditor.jsx';
import LibraryPage from './LibraryPage.jsx';
import LibraryTable from './LibraryTable.jsx';
import { useLibrarySelection } from './LibrarySelection.jsx';

const KIND_LABELS = { pull: 'Pull', knob: 'Knob', tab: 'Tab' };

function sizeText(pull) {
  if (pull.kind === 'knob') return `${formatInches(pull.diameter)} dia.`;
  const length = `${formatInches(pull.length)} long`;
  if (pull.kind === 'tab') return `${length} · ${formatInches(pull.height)} tall`;
  return pull.centers === undefined ? length : `${length} · ${formatInches(pull.centers)} centers`;
}

export default function PullsPage() {
  const dispatch = useDispatch();
  const { settings, source, teamServices } = useSelector((state) => state.elevation);
  const shopData = source === 'cloud';
  const pulls = settings.pulls;
  const selection = useLibrarySelection(pulls);
  const [editingId, setEditingId] = useState(null);
  const closeEditor = useCallback(() => setEditingId(null), []);
  const editingPull = pulls.find((pull) => pull.id === editingId);

  const add = () => {
    const action = addPull();
    dispatch(action);
    setEditingId(action.payload.id);
  };

  return (
    <LibraryPage
      title="Pulls"
      text="Pulls, knobs and tab pulls drawn on doors and drawer fronts. Never on reports."
      newLabel="New pull"
      onNew={add}
      listKey="pulls"
      selection={selection}
    >
      <LibraryTable
        rows={pulls}
        columns={[
          { heading: 'Name', render: (pull) => (
            <span className="font-medium text-gray-100">{pull.name}</span>
          ) },
          { heading: 'Kind', render: (pull) => KIND_LABELS[pull.kind] },
          { heading: 'Size', render: (pull) => sizeText(pull) },
          { heading: 'Projection', render: (pull) => formatInches(pull.projection) },
          { heading: 'Price', render: (pull) => formatPrice(pull.price, 'each') },
        ]}
        selection={selection}
        builtInIds={BUILT_IN_PULL_IDS}
        shopData={shopData}
        onEdit={(pull) => setEditingId(pull.id)}
        onCopy={(pull) => dispatch(addPull({ baseId: pull.id }))}
        onDelete={(pull) => dispatch(deletePull({ pullId: pull.id }))}
        confirmNote="Rooms that use it will ask for a replacement when opened."
      />
      {editingPull && <PullEditor key={editingPull.id} pull={editingPull} pulls={pulls} services={teamServices} onClose={closeEditor} />}
    </LibraryPage>
  );
}
