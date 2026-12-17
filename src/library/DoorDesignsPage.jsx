import { useCallback, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { SEEDED_DESIGN_IDS } from '../elevation/model/doorDesigns.js';
import { addDoorDesign, deleteDoorDesign } from '../elevation/store/elevationSlice.js';
import DoorDesignEditor from './DoorDesignEditor.jsx';
import LibraryPage from './LibraryPage.jsx';
import LibraryTable from './LibraryTable.jsx';
import { useLibrarySelection } from './LibrarySelection.jsx';

const CONSTRUCTION_LABELS = {
  five_piece: '5-piece',
  slab: 'Slab',
};

function railsText(design) {
  const top = design.topRail.shape;
  const bottom = design.bottomRail.shape;
  if (top === 'flat' && bottom === 'flat') return 'Flat';
  return `${top[0].toUpperCase()}${top.slice(1)} top / ${bottom} bottom`;
}

export default function DoorDesignsPage() {
  const dispatch = useDispatch();
  const { settings, source } = useSelector((state) => state.elevation);
  // Shop data: library items are archived, never deleted (DB8).
  const shopData = source === 'cloud';
  const designs = settings.doorDesigns;
  const selection = useLibrarySelection(designs);
  const [editingId, setEditingId] = useState(null);
  const closeEditor = useCallback(() => setEditingId(null), []);
  const editingDesign = designs.find((design) => design.id === editingId);

  const addDesign = () => {
    const action = addDoorDesign();
    dispatch(action);
    setEditingId(action.payload.id);
  };

  return (
    <LibraryPage
      title="Door designs"
      text="How doors are built — your vendor&apos;s codes. Each room&apos;s door styles pick one."
      newLabel="New design"
      onNew={addDesign}
      listKey="doorDesigns"
      selection={selection}
    >
      <LibraryTable
        rows={designs}
        columns={[
          { heading: 'Code', render: (design) => (
            <span className="font-medium text-gray-100">{design.code}</span>
          ) },
          { heading: 'Vendor', render: (design) => design.vendor ?? '—' },
          { heading: 'Description', render: (design) => design.description },
          { heading: 'Construction', render: (design) => (
            <>
              {CONSTRUCTION_LABELS[design.construction]}
              {design.construction === 'slab' && ` · ${design.slabCore === 'mdf' ? 'MDF core' : 'Hardwood'}`}
            </>
          ) },
          { heading: 'Rails', render: (design) => railsText(design) },
        ]}
        selection={selection}
        builtInIds={SEEDED_DESIGN_IDS}
        shopData={shopData}
        onEdit={(design) => setEditingId(design.id)}
        onCopy={(design) => dispatch(addDoorDesign({ baseId: design.id }))}
        onDelete={(design) => dispatch(deleteDoorDesign({ designId: design.id }))}
        confirmNote="Rooms that use it will ask for a replacement when opened."
        deleteBlocked={(design) => settings.teamDoorStyle?.designId === design.id
          ? 'The team door style uses this design. Change it in Library → Team door style first.' : null}
      />
      <p className="text-xs text-gray-500">Arched rails are recorded now and drawn flat until arched rails are added. Profile slots follow the construction. The library is saved in this browser with the Elevation Lab drawings until it moves to the team&apos;s account.</p>
      {editingDesign && <DoorDesignEditor key={editingDesign.id} design={editingDesign} designs={designs} onClose={closeEditor} />}
    </LibraryPage>
  );
}
