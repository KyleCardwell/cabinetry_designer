import { useSelector } from 'react-redux';
import { Button } from '../../../ui/index.js';
import { BAND_SETTING_KEYS } from '../../model/heightBands.js';
import { sectionCounts, settingSections } from '../../model/settingSections.js';
import LayerBoxMaterialField from '../LayerBoxMaterialField.jsx';
import LayerDoorStylesSection from '../LayerDoorStylesSection.jsx';
import LayerFinishGroupsSection from '../LayerFinishGroupsSection.jsx';
import LayerHeightsPanel from '../LayerHeightsPanel.jsx';
import SettingGroups from '../SettingGroups.jsx';
import usePanelState from '../panel/usePanelState.js';

export default function SettingsView({ level, disabled = false }) {
  const values = useSelector((state) => state.elevation.layers[level]?.values);
  const [remembered, setSection] = usePanelState('settings.section', 'finishes');
  const sections = settingSections(level);
  const active = sections.find(({ id }) => id === remembered) ?? sections[0];
  const counts = sectionCounts(level, values);

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      <nav aria-label="Settings sections" className="w-[190px] shrink-0 space-y-2 overflow-y-auto border-r border-gray-700 p-3">
        {sections.map(({ id, label }) => (
          <Button
            key={id}
            aria-current={active?.id === id ? 'true' : undefined}
            onClick={() => setSection(id)}
            className={`flex w-full items-center justify-between gap-2 text-left ${active?.id === id ? 'border-teal-500 bg-gray-700' : ''}`}
          >
            <span>{label}</span>
            {counts[id] > 0 && <span className="text-teal-400">{counts[id]}</span>}
          </Button>
        ))}
      </nav>
      <div className="min-w-0 flex-1 overflow-y-auto p-4">
        {active && (
          <fieldset key={`${level}.${active.id}`} disabled={disabled} aria-label={active.label} className="min-w-0 max-w-[640px] space-y-6">
            {active.blocks.map((block) => {
              if (block.type === 'doorStyles') return <LayerDoorStylesSection key={block.type} level={level} />;
              if (block.type === 'finishGroups') return <LayerFinishGroupsSection key={block.type} level={level} />;
              if (block.type === 'boxes') return <LayerBoxMaterialField key={block.type} level={level} />;
              if (block.type === 'heights') return <LayerHeightsPanel key={block.type} level={level} />;
              return (
                <SettingGroups
                  key={block.groupId}
                  scope={level}
                  groupIds={[block.groupId]}
                  exclude={BAND_SETTING_KEYS}
                  collapsible={false}
                />
              );
            })}
          </fieldset>
        )}
      </div>
    </div>
  );
}
