import { useSelector } from 'react-redux';
import { Link } from 'react-router-dom';
import { Button } from '../../../ui/index.js';
import { BAND_SETTING_KEYS } from '../../model/heightBands.js';
import { matchingSections, sectionCounts, settingSections } from '../../model/settingSections.js';
import { selectSettings } from '../../store/selectors.js';
import LayerBoxMaterialField from '../LayerBoxMaterialField.jsx';
import LayerDoorStylesSection from '../LayerDoorStylesSection.jsx';
import LayerFinishGroupsSection from '../LayerFinishGroupsSection.jsx';
import LayerHeightsPanel from '../LayerHeightsPanel.jsx';
import SettingGroups from '../SettingGroups.jsx';
import ShopHeightsPanel from '../ShopHeightsPanel.jsx';
import VendorsSection from '../VendorsSection.jsx';
import VendorRulesTable from '../VendorRulesTable.jsx';
import ViewPrefsFields from '../ViewPrefsFields.jsx';
import usePanelState from '../panel/usePanelState.js';

export default function SettingsView({ level, disabled = false, query = '', onlySet = false, onClearFilters }) {
  const shop = level === 'team';
  const values = useSelector((state) => shop ? state.elevation.settings : state.elevation.layers[level]?.values);
  const settings = useSelector((state) => shop ? state.elevation.settings : selectSettings(state));
  const [remembered, setSection] = usePanelState('settings.section', 'finishes');
  const filtering = query.trim().length > 0 || (!shop && onlySet);
  const sections = filtering ? matchingSections(level, { query, onlySet, values, settings }) : settingSections(level);
  const active = sections.find(({ id }) => id === remembered) ?? sections[0];
  const counts = shop ? {} : sectionCounts(level, values);
  const visible = filtering ? sections : active ? [active] : [];

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      <nav aria-label="Settings sections" className="w-[190px] shrink-0 space-y-2 overflow-y-auto border-r border-gray-700 p-3">
        {sections.map(({ id, label }) => (
          <Button
            key={id}
            aria-current={!filtering && active?.id === id ? 'true' : undefined}
            onClick={() => {
              onClearFilters?.();
              setSection(id);
            }}
            className={`flex w-full items-center justify-between gap-2 text-left ${!filtering && active?.id === id ? 'border-teal-500 bg-gray-700' : ''}`}
          >
            <span>{label}</span>
            {counts[id] > 0 && <span className="text-teal-400">{counts[id]}</span>}
          </Button>
        ))}
      </nav>
      <div className="min-w-0 flex-1 space-y-8 overflow-y-auto p-4">
        {visible.map((section) => (
          <fieldset key={`${level}.${section.id}`} disabled={disabled} aria-label={section.label} className="min-w-0 max-w-[640px] space-y-6">
            {filtering && <legend className="mb-4 text-base font-semibold">{section.label}</legend>}
            {section.blocks.map((block) => {
              if (block.type === 'doorStyles') return <LayerDoorStylesSection key={block.type} level={level} />;
              if (block.type === 'finishGroups') return <LayerFinishGroupsSection key={block.type} level={level} />;
              if (block.type === 'boxes') return <LayerBoxMaterialField key={block.type} level={level} />;
              if (block.type === 'heights') return shop
                ? <ShopHeightsPanel key={block.type} query={block.query} />
                : <LayerHeightsPanel key={block.type} level={level} fields={block.fields} filtering={filtering} />;
              if (block.type === 'vendors') return <div key={block.type} className="space-y-6"><VendorsSection /><VendorRulesTable /></div>;
              if (block.type === 'view') return <ViewPrefsFields key={block.type} query={block.query} />;
              if (block.type === 'doorStyleLink') return (
                <p key={block.type} className="text-xs text-gray-500">
                  Door thickness is on the team door style —{' '}
                  <Link to="/library/door-style" className="text-blue-400 hover:underline">Library</Link>
                </p>
              );
              return (
                <SettingGroups
                  key={block.groupId}
                  scope={level}
                  groupIds={[block.groupId]}
                  keys={block.keys}
                  exclude={BAND_SETTING_KEYS}
                  collapsible={false}
                />
              );
            })}
          </fieldset>
        ))}
        {filtering && !sections.length && <p role="status" className="text-sm text-gray-400">
          {query.trim() ? `No settings match "${query}".` : `Nothing is set on this ${level}.`}
        </p>}
      </div>
    </div>
  );
}
