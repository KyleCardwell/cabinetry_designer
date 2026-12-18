import { useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { selectSettings } from '../store/selectors.js';
import { MOLDING_LABELS, partNumbers } from '../model/partNumbers.js';
import { finishGroupText, itemFinishGroup } from '../model/finishGroups.js';
import { roomVendors } from '../model/vendorRules.js';
import { setPartFinishGroup, setReportPartField, setRoomPartNumberStart, setRoomReportNote } from '../store/elevationSlice.js';
import { partFinishOptions, ReportTextField } from './properties/PartReportFields.jsx';
import FinishGroupPick from './properties/FinishGroupPick.jsx';
import VendorPick from './properties/VendorPick.jsx';

export default function RoomPartNumbersPanel() {
  const dispatch = useDispatch();
  const { rooms, activeRoomId } = useSelector((state) => state.elevation);
  const settings = useSelector(selectSettings);
  const room = rooms.find((candidate) => candidate.id === activeRoomId) ?? null;
  const numbers = useMemo(() => partNumbers(room, settings), [room, settings]);
  const vendors = useMemo(() => room && roomVendors(room, settings), [room, settings]);

  if (!room) return null;

  return (
    <div>
      <label className="block text-xs text-gray-400">
        Start number
        <input
          type="number"
          min="1"
          step="1"
          value={room.partNumberStart ?? 1}
          onChange={(event) => {
            const value = event.target.value;
            dispatch(setRoomPartNumberStart({
              roomId: room.id,
              value: value === '' ? 1 : Number(value),
            }));
          }}
          aria-label="Part number start"
          className="mt-1 w-full rounded border border-gray-600 bg-gray-900 px-2.5 py-1.5 text-sm text-gray-100 focus:border-blue-500 focus:outline-none"
        />
      </label>
      <div className="mt-4 space-y-2">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-gray-400">Report notes</h4>
        <ReportTextField
          key={room.id}
          label="Room note"
          value={room.reportNote ?? ''}
          maxLength={400}
          multiline
          onCommit={(value) => dispatch(setRoomReportNote({ roomId: room.id, value }))}
        />
        {numbers.parts.filter(({ kind }) => kind === 'molding').map((part) => {
          const options = partFinishOptions(room, settings, part.key, part.kind);
          const multiple = numbers.parts.filter((item) => item.molding === part.molding).length > 1;
          const { group } = itemFinishGroup(room, settings, part);
          const groupText = group ? finishGroupText(group, settings.materials) : 'No finish group';
          return (
            <div key={`${room.id}:${part.key}`} className="space-y-2">
              <p className="pt-2 text-xs font-medium text-gray-300">
                {MOLDING_LABELS[part.molding]} #{part.number}{multiple ? ` · ${groupText}` : ''}
              </p>
              {options.options.length > 0 && (
                <FinishGroupPick
                  value={room.reportParts?.[part.key]?.finishGroupId}
                  options={options}
                  onChange={(groupId) => dispatch(setPartFinishGroup({ roomId: room.id, key: part.key, groupId }))}
                />
              )}
              <VendorPick
                value={room.reportParts?.[part.key]?.vendorId}
                vendors={settings.vendors}
                forms={vendors.part(part.key)?.forms}
                ruleText={vendors.part(part.key)?.byRule?.name}
                onChange={(value) => dispatch(setReportPartField({
                  roomId: room.id, key: part.key, field: 'vendorId', value,
                }))}
              />
              <ReportTextField
                label={`${MOLDING_LABELS[part.molding]} #${part.number} note`}
                value={room.reportParts?.[part.key]?.note ?? ''}
                maxLength={200}
                onCommit={(value) => dispatch(setReportPartField({
                  roomId: room.id, key: part.key, field: 'note', value,
                }))}
              />
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-xs text-gray-500">
        {numbers.parts.length} numbered parts
      </p>
      {numbers.warnings.map((warning) => (
        <p key={warning.number} className="mt-1 text-xs text-amber-500/80">
          Number {warning.number} is used by {warning.keys.length} parts.
        </p>
      ))}
    </div>
  );
}
