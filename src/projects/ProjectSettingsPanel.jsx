import { useState } from 'react';
import { useSelector } from 'react-redux';
import { groupsFor } from '../elevation/model/settingGroups.js';
import { countOverrides, layerProfileCount } from '../elevation/model/settingSections.js';
import SettingGroups from '../elevation/components/SettingGroups.jsx';
import { selectDesignPermissions } from '../store/permissions.js';
import LayerDoorStylesSection from '../elevation/components/LayerDoorStylesSection.jsx';
import LayerFinishGroupsSection from '../elevation/components/LayerFinishGroupsSection.jsx';
import LayerBoxMaterialField from '../elevation/components/LayerBoxMaterialField.jsx';
import LayerHeightsPanel from '../elevation/components/LayerHeightsPanel.jsx';
import PanelSection from '../elevation/components/panel/PanelSection.jsx';

export default function ProjectSettingsPanel({ level }) {
  const [open, setOpen] = useState(false);
  const layer = useSelector((state) => state.elevation.layers[level]);
  const { edit } = useSelector(selectDesignPermissions);
  const count = countOverrides(groupsFor(level).flatMap(({ keys }) => keys), layer?.values)
    + layerProfileCount(layer?.values);

  return <section className="rounded border border-gray-700 p-4">
    <button
      type="button"
      aria-expanded={open}
      onClick={() => setOpen((current) => !current)}
      className="flex w-full items-center justify-between gap-2 text-sm font-semibold text-gray-300"
    >
      <span>{level === 'project' ? 'Project settings' : 'Phase settings'}</span>
      <span className="text-teal-400">{count} overridden</span>
      <span className="text-gray-500" aria-hidden="true">{open ? '−' : '+'}</span>
    </button>
    {open && <fieldset disabled={!edit} className="mt-3 space-y-4">
      <PanelSection id={`${level}.heights`} title="Heights & moldings" level={2}>
        <LayerHeightsPanel level={level} />
      </PanelSection>
      <SettingGroups scope={level} />
      <LayerDoorStylesSection level={level} />
      <LayerBoxMaterialField level={level} />
      <LayerFinishGroupsSection level={level} />
    </fieldset>}
  </section>;
}
