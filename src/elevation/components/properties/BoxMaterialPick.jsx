import { Select } from '../../../ui/index.js';
import { useEffect, useState } from 'react';
import { roomFinish } from '../../model/boxMaterials.js';
import { findMaterial, isMelamine } from '../../model/materials.js';
import { controlBorder } from '../overrideHelpers.js';
import Field from './Field.jsx';

export function boxFinishPlaceholder(value, settings, room) {
  const material = findMaterial(settings.materials, value?.materialId);
  if (isMelamine(material)) return 'Melamine color';
  if (!material?.needsFinish) return null;
  const finish = roomFinish(room, settings);
  return finish ? `Room finish (${finish})` : 'Stain / paint';
}

const INPUT_CLASS = 'w-full rounded border bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none';

export default function BoxMaterialPick({ label = 'Boxes', value, choices, finishPlaceholder, onChange, mixed = false }) {
  const [finish, setFinish] = useState(value?.finish ?? '');
  useEffect(() => setFinish(value?.finish ?? ''), [value?.materialId, value?.finishGroupId, value?.finish, mixed]);
  const choice = choices.options.find((option) => option.value.materialId === value?.materialId
    && option.value.finishGroupId === value?.finishGroupId);
  const pick = mixed ? '__mixed__' : JSON.stringify(choice?.value ?? value ?? null);
  const overridden = !mixed && value != null;
  const missing = overridden && !choice;
  const showFinish = !mixed && value?.materialId && finishPlaceholder != null;
  const commitFinish = () => {
    const trimmed = finish.trim();
    if (trimmed !== (value?.finish ?? '')) {
      onChange({ materialId: value.materialId, ...(trimmed ? { finish: trimmed } : {}) });
    }
    setFinish(trimmed);
  };

  return (
    <div className="flex items-end gap-2">
      <div className="min-w-0 flex-1">
        <Field label={label}>
          <Select
            aria-label={label}
            value={pick}
            onChange={(event) => onChange(JSON.parse(event.target.value))}
            overridden={overridden}
          >
            {mixed && <option value="__mixed__" disabled>Mixed</option>}
            <option value={JSON.stringify(choices.inherit.value)}>{choices.inherit.text}</option>
            {missing && <option value={pick} disabled>{value.finishGroupId != null ? 'Missing group' : 'Missing material'}</option>}
            {choices.options.map((option) => {
              const key = JSON.stringify(option.value);
              return <option key={key} value={key}>{option.text}</option>;
            })}
          </Select>
        </Field>
      </div>
      {showFinish && <div className="min-w-0 flex-1">
        <Field label="Finish">
          <input type="text" value={finish} maxLength={60} placeholder={finishPlaceholder}
            onChange={(event) => setFinish(event.target.value)} onBlur={commitFinish}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                commitFinish();
              }
              if (event.key === 'Escape') {
                event.preventDefault();
                setFinish(value?.finish ?? '');
              }
            }} className={`${INPUT_CLASS} ${controlBorder(Boolean(value?.finish))}`} />
        </Field>
      </div>}
    </div>
  );
}
