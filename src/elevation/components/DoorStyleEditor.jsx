import { useId, useState } from 'react';
import { useSelector } from 'react-redux';
import { selectSettings } from '../store/selectors.js';
import { isDoorStyle } from '../model/doorStyles.js';
import { Button, Dialog, Input } from '../../ui/index.js';
import DoorStyleFields from './DoorStyleFields.jsx';

export default function DoorStyleEditor({ styles, styleId, onSave, onClose }) {
  const settings = useSelector(selectSettings);
  const [draft, setDraft] = useState(() => structuredClone(styles.find((style) => style.id === styleId)));
  const titleId = useId();
  const duplicateLabel = styles.some((style) => style.id !== styleId && style.label === draft.label);
  const reason = duplicateLabel ? 'Label already used' : !isDoorStyle(draft) ? 'Every size must be more than 0' : '';
  const change = (key, value) => setDraft((previous) => ({ ...previous, [key]: value }));

  return (
    <Dialog
      title={`Door style ${draft.label}`}
      size="xl"
      onClose={onClose}
      footer={(
        <div className="flex justify-end gap-2">
          <Button onClick={onClose}>Cancel</Button>
          <Button
            disabled={Boolean(reason)}
            onClick={() => {
              if (reason) return;
              onSave(draft);
              onClose();
            }}
          >
            Save
          </Button>
        </div>
      )}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
          <label className="block text-xs text-gray-400">
            Label
            <Input
              required
              value={draft.label}
              onChange={(event) => change('label', event.target.value)}
              aria-label="Label"
              className="mt-1"
            />
          </label>
          <label className="block text-xs text-gray-400">
            Name
            <Input
              value={draft.name ?? ''}
              onChange={(event) => {
                const name = event.target.value;
                setDraft((previous) => {
                  const next = { ...previous };
                  if (name.trim()) next.name = name;
                  else delete next.name;
                  return next;
                });
              }}
              aria-label="Name"
              className="mt-1"
            />
          </label>
          <div className="col-span-2 self-end space-y-1 md:col-span-1">
            <label className="flex items-center gap-2 text-xs text-gray-300">
              <input
                type="checkbox"
                checked={draft.verify === true}
                onChange={(event) => {
                  const checked = event.target.checked;
                  setDraft((previous) => {
                    const next = { ...previous };
                    if (checked) next.verify = true;
                    else delete next.verify;
                    return next;
                  });
                }}
                aria-label="Unverified"
                aria-describedby={`${titleId}-verify-hint`}
              />
              Unverified
            </label>
            <p id={`${titleId}-verify-hint`} className="text-xs text-gray-400">
              Client hasn&apos;t confirmed this style; prints VERIFY on the sheets.
            </p>
          </div>
        </div>
        <DoorStyleFields
          draft={draft}
          setDraft={setDraft}
          designs={settings.doorDesigns}
        />
        {reason && <p role="status" className="text-xs text-red-400">{reason}</p>}
      </div>
    </Dialog>
  );
}
