import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { MissingDoorDesignRow } from '../elevation/components/MissingDoorDesignsNotice.jsx';
import { missingDoorDesigns } from '../elevation/model/doorDesigns.js';
import { MissingPullRow } from '../elevation/components/MissingPullsNotice.jsx';
import { missingPulls } from '../elevation/model/pulls.js';
import { MissingSlideRow } from '../elevation/components/MissingSlidesNotice.jsx';
import { missingSlides } from '../elevation/model/slides.js';
import { MissingAccessoryRow } from '../elevation/components/MissingAccessoriesNotice.jsx';
import { missingAccessories } from '../elevation/model/accessories.js';
import { Button, Dialog } from '../ui/index.js';

// RoomPage keys this by cloud room id and readOnly, so Edit anyway asks again.
export default function MissingDesignsDialog() {
  const { rooms, settings, layers, cloud } = useSelector((state) => state.elevation);
  const room = rooms.find((candidate) => candidate.id === cloud.room?.id);
  const missing = room ? missingDoorDesigns(room, settings.doorDesigns) : [];
  const pulls = room ? missingPulls(room, settings, layers) : [];
  const slides = room ? missingSlides(room, settings, layers) : [];
  const accessories = room ? missingAccessories(room, settings) : [];
  const count = missing.length + pulls.length + slides.length + accessories.length;
  const [dismissed, setDismissed] = useState(() => count === 0);

  useEffect(() => {
    if (count === 0) setDismissed(true);
  }, [count]);

  if (!room || cloud.room.readOnly || dismissed || count === 0) return null;
  const names = [missing.length && 'door designs', pulls.length && 'pulls', slides.length && 'slides', accessories.length && 'accessories'].filter(Boolean);
  const kinds = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];

  return <Dialog closeOnBackdrop={false} title={<>This room uses {kinds} that aren&apos;t in the Library</>} onClose={() => setDismissed(true)} size="lg" closeOnEscape={false} onKeyDown={(event) => { if (event.key !== 'Tab') event.stopPropagation(); }}>
    <div className="space-y-4">
      {missing.map(({ designId, styles }) => (
        <MissingDoorDesignRow key={designId} room={room} designId={designId} styles={styles} readOnly={false} />
      ))}
      {pulls.map((row) => <MissingPullRow key={row.pullId} room={room} {...row} readOnly={false} />)}
      {slides.map((row) => <MissingSlideRow key={row.slideId} room={room} {...row} readOnly={false} />)}
      {accessories.map((row) => <MissingAccessoryRow key={`${row.accessoryId}:${row.place}`} room={room} {...row} readOnly={false} />)}
      <Button autoFocus onClick={() => setDismissed(true)}>Not now</Button>
    </div>
  </Dialog>;
}
