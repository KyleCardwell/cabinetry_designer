import { useDispatch } from 'react-redux';
import { ITEM_KINDS } from '../../model/constants.js';
import { removeWallItem, setSelection, updateWallItem } from '../../store/elevationSlice.js';
import { linesOn, lineX } from '../../model/layoutLines.js';
import { wallItems } from '../../model/wallItems.js';
import { wallSideFrame, wallSideOf } from '../../model/wallSides.js';
import InchInput from '../InchInput.jsx';
import Field from './Field.jsx';
import { LEG_SELECT_CLASS } from './LegFields.jsx';
import WarningsList from './WarningsList.jsx';

export function WallItemFields({ room, wall, item, shapes, settings, onUpdate, onRemove }) {
  const side = wallSideOf(item);
  const length = wallSideFrame(room, wall, side).length;
  const lines = linesOn(wall, side);
  const line = lines.find(({ id }) => id === item.attach?.lineId);
  const current = settings.shapes?.find(({ id }) => id === item.shapeId);
  const unavailable = !shapes.some(({ id }) => id === item.shapeId);
  const update = (patch) => onUpdate(item.id, patch);
  const select = (label, value, choices, onChange) => (
    <Field label={label}>
      <select aria-label={`Wall item ${item.id} ${label}`} value={value} className={LEG_SELECT_CLASS}
        onChange={(event) => onChange(event.target.value)}>
        {choices.map(([id, name, disabled]) => <option key={id} value={id} disabled={disabled}>{name}</option>)}
      </select>
    </Field>
  );
  const inches = (label, value, onCommit, props = {}) => (
    <Field label={label} tag={label === 'Centreline' ? line?.label : undefined}>
      <InchInput aria-label={`Wall item ${item.id} ${label}`} value={value} onCommit={onCommit} {...props} />
    </Field>
  );
  const dimension = (key) => (value) => {
    if (!Number.isFinite(value) || (key !== 'x' && value < 0)) return false;
    update({ [key]: value });
    return true;
  };
  return (
    <div className="rounded border border-gray-700 bg-gray-900/45 px-3 py-2">
      <div className="grid grid-cols-2 gap-2.5">
        {select('Shape', item.shapeId, [
          ...shapes.map(({ id, name }) => [id, name]),
          ...(unavailable ? [[item.shapeId, `${current?.name ?? 'Missing shape'} (archived)`]] : []),
        ], (shapeId) => update({ shapeId }))}
        {select('Face', side, [['front', 'Front'], ['back', 'Back']], (next) => {
          if (next !== side) update({ wallSide: next === 'back' ? 'back' : undefined, attach: undefined });
        })}
        {select('Layout line', item.attach?.lineId ?? '', [
          ['', 'None'],
          ...lines.filter((candidate) => candidate.square !== false || candidate.id === item.attach?.lineId)
            .map(({ id, label, roomLine }) => [id, `${label}${roomLine ? ' (room)' : ''}`]),
        ], (lineId) => {
          const target = lines.find(({ id }) => id === lineId);
          update({ attach: target ? {
            lineId, at: 'center',
            offset: (item.from === 'left' ? item.x : length - item.x) - lineX(target, length),
          } : undefined });
        })}
        {item.attach && inches('Offset', item.attach.offset, (offset) => {
          if (!Number.isFinite(offset)) return false;
          update({ attach: { ...item.attach, offset } });
          return true;
        })}
        {select('Measure from', item.from, [['left', 'Left'], ['right', 'Right']], (from) => {
          if (from !== item.from) update({ from, x: length - item.x });
        })}
        {inches('Centreline', item.x, dimension('x'), { readOnly: Boolean(item.attach) })}
        {select('Height from', item.zFrom ?? 'floor', [
          ['floor', 'Floor', item.zFrom === 'ceiling' && wall.height - item.z < 0],
          ['ceiling', 'Ceiling', !item.zFrom && wall.height - item.z < 0],
        ], (from) => {
          if (from !== (item.zFrom ?? 'floor')) update({
            zFrom: from === 'ceiling' ? 'ceiling' : undefined, z: wall.height - item.z,
          });
        })}
        {inches('Height', item.z, dimension('z'))}
        {inches('Gap from wall', item.gap, dimension('gap'))}
      </div>
      <button type="button" aria-label={`Delete wall item ${item.id}`} onClick={() => onRemove(item.id)}
        className="mt-2 rounded bg-red-900/70 px-2.5 py-1.5 text-xs text-red-100 hover:bg-red-800">
        Delete
      </button>
    </div>
  );
}

export default function WallItemProperties({ room, wall, item, settings }) {
  const dispatch = useDispatch();
  const source = wall.sideSource ?? wall;
  const shapes = (settings.shapes ?? []).filter((shape) => ITEM_KINDS.includes(shape.kind) && !shape.archived);
  const warnings = wallItems(room, source, wallSideOf(item), settings).warnings
    .filter((warning) => warning.itemId === item.id);
  return (
    <div className="space-y-5">
      <WallItemFields room={room} wall={source} item={item} shapes={shapes} settings={settings}
        onUpdate={(itemId, patch) => {
          dispatch(updateWallItem({ wallId: wall.id, itemId, patch }));
          if (Object.hasOwn(patch, 'wallSide')) dispatch(setSelection({ itemId }));
        }}
        onRemove={(itemId) => {
          dispatch(removeWallItem({ wallId: wall.id, itemId }));
          dispatch(setSelection({}));
        }} />
      {warnings.length > 0 && <WarningsList layout={{ errors: [], warnings }} room={room} />}
    </div>
  );
}
