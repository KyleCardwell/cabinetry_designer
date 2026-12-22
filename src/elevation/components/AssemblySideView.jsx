import { useMemo } from 'react';
import { Button, Card } from '../../ui/index.js';
import EndViewCanvas from './EndViewCanvas.jsx';
import usePanelState from './panel/usePanelState.js';

export default function AssemblySideView({ room, wall, run, settings, selectedRegionId }) {
  const [open, setOpen] = usePanelState('assemblySideView', true);
  const endView = useMemo(() => ({ key: `assembly:${wall.id}:${run.id}`, assembly: { wall, run } }), [wall, run]);

  return (
    <div className="absolute right-3 top-3 z-10">
      {open ? (
        <Card title="Side view" className="w-80 shadow-lg"
          actions={<Button size="sm" aria-label="Collapse side view" aria-expanded={open}
            onClick={() => setOpen(false)}>−</Button>}>
          <div className="h-64">
            <EndViewCanvas room={room} endView={endView} settings={settings} selectedRegionId={selectedRegionId} />
          </div>
        </Card>
      ) : (
        <Button size="sm" aria-expanded={open} onClick={() => setOpen(true)}>Side view</Button>
      )}
    </div>
  );
}
