import { useDispatch, useSelector } from 'react-redux';
import { Button, Input, Select } from '../../../ui/index.js';
import { wallLength } from '../../model/geometry.js';
import { sectionColumns, sectionX } from '../../model/sections.js';
import { wallSideOf } from '../../model/wallSides.js';
import { deleteSection, updateSection } from '../../store/elevationSlice.js';
import InchInput from '../InchInput.jsx';
import Field from './Field.jsx';

const cellKey = ({ runId, itemId }) => JSON.stringify([runId, itemId]);

export default function SectionProperties({ room, section, settings }) {
  const dispatch = useDispatch();
  const readOnly = useSelector((state) => Boolean(state.elevation.cloud?.room?.readOnly)
    || state.elevation.source === 'version');
  const wall = room.walls.find(({ id }) => id === section.wallId);
  const base = { roomId: room.id, sectionId: section.id };
  const update = (changes) => { if (!readOnly) dispatch(updateSection({ ...base, ...changes })); };
  const x = sectionX(section, wallLength(wall));
  const columns = sectionColumns(room, wall, wallSideOf(section), settings);
  const choices = columns.filter((column) => (x >= column.x && x <= column.x + column.width)
    || (section.cell && cellKey(section.cell) === cellKey(column)));
  return (
    <fieldset disabled={readOnly} className="space-y-4">
      <Field label="Measured from">
        <Select aria-label="Section measured from" value={section.from}
          onChange={(event) => update({ from: event.target.value })}>
          <option value="left">Left end</option>
          <option value="right">Right end</option>
        </Select>
      </Field>
      <Field label="Distance">
        <InchInput aria-label="Section distance" value={section.value} readOnly={readOnly}
          onCommit={(value) => {
            if (value < 0 || value > wallLength(wall)) return false;
            update({ value });
            return true;
          }} />
      </Field>
      <Field label="Looks">
        <Select aria-label="Section looks" value={section.look}
          onChange={(event) => update({ look: event.target.value })}>
          <option value="left">Left</option>
          <option value="right">Right</option>
        </Select>
      </Field>
      <label className="flex items-center justify-between gap-3 text-sm text-gray-300">
        Show beyond the cut
        <Input type="checkbox" aria-label="Show beyond the cut" checked={section.beyond !== false}
          onChange={(event) => update({ beyond: event.target.checked })}
          className="!h-4 !w-4 !p-0 rounded border-gray-600 bg-gray-900 text-blue-600 focus:ring-blue-500" />
      </label>
      <Field label="Attached to">
        <Select aria-label="Section attached to" value={section.cell ? cellKey(section.cell) : ''}
          onChange={(event) => {
            const column = choices.find((column) => cellKey(column) === event.target.value);
            update({ cell: column ? { runId: column.runId, itemId: column.itemId, at: 'center', offset: 0 } : null });
          }}>
          <option value="">None</option>
          {choices.map((column) => <option key={cellKey(column)} value={cellKey(column)}>
            {column.label}{columns.filter(({ label }) => label === column.label).length > 1
              ? ` ${columns.filter(({ label }) => label === column.label).findIndex((item) => cellKey(item) === cellKey(column)) + 1}` : ''}
          </option>)}
        </Select>
      </Field>
      {section.cell && <>
        <Field label="Follows">
          <Select aria-label="Section follows" value={section.cell.at}
            onChange={(event) => update({ cell: { ...section.cell, at: event.target.value } })}>
            <option value="left">Left edge</option>
            <option value="center">Center</option>
            <option value="right">Right edge</option>
          </Select>
        </Field>
        <Field label="Offset (+ = right)">
          <InchInput aria-label="Section offset" value={section.cell.offset} readOnly={readOnly}
            onCommit={(offset) => { update({ cell: { ...section.cell, offset } }); return true; }} />
        </Field>
      </>}
      <Button variant="danger" size="sm" onClick={() => dispatch(deleteSection(base))}>Delete</Button>
    </fieldset>
  );
}
