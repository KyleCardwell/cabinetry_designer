import { useState } from 'react';
import { Button, Dialog, Input, Select } from '../ui/index.js';
import { useDispatch } from 'react-redux';
import { PROFILE_KINDS } from '../elevation/model/sectionProfiles.js';
import { setProfileKind } from '../elevation/model/profileEditing.js';
import { updateSectionProfile } from '../elevation/store/elevationSlice.js';

export default function ProfileDetailsDialog({ profile, onClose, showKind = true }) {
  const dispatch = useDispatch();
  const [name, setName] = useState(profile.name);
  const [kind, setKind] = useState(profile.kind);
  const reason = !name.trim() ? 'Name is required' : '';

  return (
    <Dialog title="Profile details" onClose={onClose} closeOnBackdrop={false}>
      <div className="space-y-4">
        <label className="block text-xs text-gray-400">
          Name
          <Input required value={name} onChange={(event) => setName(event.target.value)} aria-label="Name" className="mt-1" />
        </label>
        {showKind && (
          <>
            <label className="block text-xs text-gray-400">
              Kind
              <Select value={kind} onChange={(event) => setKind(event.target.value)} aria-label="Kind" className="mt-1">
                {Object.entries(PROFILE_KINDS).map(([key, { label }]) => (
                  <option key={key} value={key}>{label}</option>
                ))}
              </Select>
            </label>
            <p className="text-xs text-gray-500">The kind sets which way the shape is drawn and what 0, 0 means. To use the same shape as another kind, Copy it and change the copy&apos;s kind.</p>
          </>
        )}
        <p className="text-xs text-gray-500">Version {profile.version} · {Object.keys(profile.geometry.points).length} points · {profile.geometry.loops.length} loops</p>
        <p className="text-xs text-gray-500">{PROFILE_KINDS[kind].origin ? `0, 0 is ${PROFILE_KINDS[kind].origin}.` : "Other profiles aren't used by doors or runs yet."}</p>
        <p className="text-xs text-gray-500">The shape and drawn points are edited with Edit shape.</p>
        {reason && <p role="status" className="text-xs text-red-400">{reason}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" onClick={onClose}>Cancel</Button>
          <Button
            type="button"
            disabled={Boolean(reason)}
            onClick={() => {
              if (reason) return;
              const base = { ...profile, name: name.trim() };
              const next = showKind ? setProfileKind(base, kind) : base;
              if (next !== null) {
                dispatch(updateSectionProfile({ profileId: profile.id, profile: next }));
                onClose();
              }
            }}
          >
            Save
          </Button>
        </div>
      </div>
    </Dialog>
  );
}
