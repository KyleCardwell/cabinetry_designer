import { useCallback, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { BUILT_IN_SLIDE_IDS } from '../elevation/model/slides.js';
import { formatPrice } from '../elevation/model/libraryPricing.js';
import { formatInches } from '../elevation/model/units.js';
import { addSlide, deleteSlide } from '../elevation/store/elevationSlice.js';
import SlideEditor from './SlideEditor.jsx';
import LibraryPage from './LibraryPage.jsx';
import LibraryTable from './LibraryTable.jsx';
import { useLibrarySelection } from './LibrarySelection.jsx';

const MOUNT_LABELS = { undermount: 'Undermount', side: 'Side mount' };

function lengthsText(slide) {
  const first = formatInches(slide.lengths[0].nominal);
  return slide.lengths.length === 1 ? first
    : `${first}–${formatInches(slide.lengths.at(-1).nominal)} (${slide.lengths.length})`;
}

function clearancesText(slide) {
  return `${formatInches(slide.sideClearance)} per side · ${formatInches(slide.minBelow)} below · ${formatInches(slide.minAbove)} above`;
}

export default function SlidesPage() {
  const dispatch = useDispatch();
  const { settings, source, teamServices } = useSelector((state) => state.elevation);
  const shopData = source === 'cloud';
  const slides = settings.slides;
  const selection = useLibrarySelection(slides);
  const [editingId, setEditingId] = useState(null);
  const closeEditor = useCallback(() => setEditingId(null), []);
  const editingSlide = slides.find((slide) => slide.id === editingId);

  const add = () => {
    const action = addSlide();
    dispatch(action);
    setEditingId(action.payload.id);
  };

  return (
    <LibraryPage
      title="Slides"
      text="Drawer slides for drawer boxes and roll-outs. Sizes come from the slide."
      newLabel="New slide"
      onNew={add}
      listKey="slides"
      selection={selection}
    >
      <LibraryTable
        rows={slides}
        columns={[
          { heading: 'Name', render: (slide) => (
            <span className="font-medium text-gray-100">{slide.name}</span>
          ) },
          { heading: 'Mount', render: (slide) => MOUNT_LABELS[slide.mount] },
          { heading: 'Lengths', render: (slide) => lengthsText(slide) },
          { heading: 'Clearances', render: (slide) => clearancesText(slide) },
          { heading: 'Price', render: (slide) => formatPrice(slide.price, 'pair') },
        ]}
        selection={selection}
        builtInIds={BUILT_IN_SLIDE_IDS}
        shopData={shopData}
        onEdit={(slide) => setEditingId(slide.id)}
        onCopy={(slide) => dispatch(addSlide({ baseId: slide.id }))}
        onDelete={(slide) => dispatch(deleteSlide({ slideId: slide.id }))}
        confirmNote="Rooms that use it will ask for a replacement when opened."
      />
      {editingSlide && <SlideEditor key={editingSlide.id} slide={editingSlide} slides={slides} services={teamServices} onClose={closeEditor} />}
    </LibraryPage>
  );
}
