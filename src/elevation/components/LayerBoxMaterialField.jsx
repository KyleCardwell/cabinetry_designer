import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { boxMaterialOptions, isMelamine } from '../model/boxMaterials.js';
import { findMaterial } from '../model/materials.js';
import { setLayerBoxMaterial } from '../store/elevationSlice.js';
import { selectSettings } from '../store/selectors.js';
import { controlBorder } from './overrideHelpers.js';
import Field from './properties/Field.jsx';

const INPUT_CLASS = 'w-full rounded border bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';

export function BoxMaterialPick({ label = 'Boxes', value, options, materials = [], mixed = false, onChange }) {
  const [color, setColor] = useState(value?.color ?? '');
  useEffect(() => setColor(value?.color ?? ''), [value?.materialId, value?.color, mixed]);
  const catalogLoaded = materials.length > 0;
  const pick = !catalogLoaded ? '' : mixed ? '__mixed__' : value?.materialId ?? '';
  const overridden = !mixed && pick !== '';
  const missing = overridden && !options.options.some((option) => option.id === pick);
  const showColor = !mixed && isMelamine(findMaterial(materials, value?.materialId));
  const commitColor = () => {
    const trimmed = color.trim();
    if (trimmed !== (value?.color ?? '')) onChange({ materialId: value.materialId, color: trimmed });
    setColor(trimmed);
  };

  return <div className="space-y-1">
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <Field label={label}>
          <select aria-label={label} value={pick}
            onChange={(event) => onChange({ materialId: event.target.value || null })}
            className={`${INPUT_CLASS} ${controlBorder(overridden)}`}>
            {catalogLoaded && mixed && <option value="__mixed__" disabled>Mixed</option>}
            <option value="">{options.inherit.text}</option>
            {missing && <option value={pick} disabled>Missing material</option>}
            {options.options.map((option) => <option key={option.id} value={option.id}>{option.text}</option>)}
          </select>
        </Field>
      </div>
      {showColor && <div className="min-w-0 flex-1">
        <Field label="Color">
          <input type="text" value={color} maxLength={60} placeholder="Manufacturer color"
            onChange={(event) => setColor(event.target.value)} onBlur={commitColor}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitColor();
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                setColor(value?.color ?? '');
              }
            }} className={`${INPUT_CLASS} border-gray-600`} />
        </Field>
      </div>}
    </div>
    {!catalogLoaded && <p className="text-xs text-gray-500">The shop&apos;s materials aren&apos;t loaded.</p>}
  </div>;
}

export default function LayerBoxMaterialField({ level }) {
  const dispatch = useDispatch();
  const settings = useSelector(selectSettings);
  const value = useSelector((state) => state.elevation.layers[level]?.values?.boxMaterial);

  return <BoxMaterialPick label="Box material" value={value} materials={settings.materials}
    options={boxMaterialOptions(settings, level)}
    onChange={(pick) => dispatch(setLayerBoxMaterial({ level, ...pick }))} />;
}
