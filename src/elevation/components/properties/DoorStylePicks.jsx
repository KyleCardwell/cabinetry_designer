import Field from './Field.jsx';
import { pickOptions } from '../../model/doorStyleEdits.js';
import { Select } from '../../../ui/index.js';

const PICKS = [
  { text: 'Doors', partType: 'door', key: 'doorStyleId' },
  { text: 'Drawer fronts', partType: 'drawer_front', key: 'drawerFrontStyleId' },
  { text: 'Panels', partType: 'panel', key: 'panelStyleId' },
];

export default function DoorStylePicks({ room, settings, levelsAbove, node, label, onChange, optionsFor = pickOptions, columns = 1 }) {
  return (
    <div className={columns === 3 ? 'grid grid-cols-3 gap-3' : 'space-y-2'}>
      {PICKS.map(({ text, partType, key }) => {
        const { inherit, options } = optionsFor(room, settings, partType, levelsAbove, node ?? {});
        const value = node?.[key] ?? '';
        const missing = value !== '' && !options.some((option) => option.id === value);

        return (
          <Field key={key} label={text}>
            <Select
              value={value}
              onChange={(event) => onChange(key, event.target.value || null)}
              aria-label={`${label} ${text.toLowerCase()} style`}
            >
              <option value="">{inherit.text}</option>
              {options.map((option) => (
                <option key={option.id} value={option.id}>{option.text}</option>
              ))}
              {missing && <option value={value}>Missing ({value})</option>}
            </Select>
          </Field>
        );
      })}
    </div>
  );
}
