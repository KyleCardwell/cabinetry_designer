import { Button, Select } from '../../../ui/index.js';
import PanelSection from '../panel/PanelSection.jsx';
import { useDispatch, useSelector } from 'react-redux';
import { selectSettings } from '../../store/selectors.js';
import {
  extendDirections, panelOrientation, panelTypes, wallSideOf,
} from '../../model/index.js';
import { ASSEMBLY_REGION_KINDS, isAssembly } from '../../model/assemblies.js';
import { panelLevels } from '../../model/doorStyleResolve.js';
import { isSheetCell } from '../../model/panelThickness.js';
import { floorOpenings } from '../../model/floorOpenings.js';
import {
  addPanel,
  setCellKind,
  setCellBaseUnder,
  setCellExtend,
  setPanelDoors,
  setPanelType,
  setPartStyle,
} from '../../store/elevationSlice.js';
import ExtendFields from './ExtendFields.jsx';
import Field from './Field.jsx';
import PartStyleFields from './PartStyleFields.jsx';

const KIND_OPTIONS = [
  ['cabinet', 'Cabinet'],
  ['panel', 'Panel'],
  ['void', 'Open (nothing)'],
  ['shelves', 'Floating shelves'],
];
const ASSEMBLY_KIND_LABELS = {
  canopy: 'Canopy', apron: 'Apron', pilaster: 'Pilaster', corbel: 'Corbel',
  panel: 'Panel', void: 'Open', cabinet: 'Cabinet',
};
const PANEL_TYPE_LABELS = {
  side: 'Side',
  top: 'Top / bottom',
  back: 'Back',
};
const PANEL_SIDES = [
  ['left', 'Left'],
  ['right', 'Right'],
  ['above', 'Above'],
  ['below', 'Below'],
];

export default function CellKindSection({ wall, run, piece, item }) {
  const dispatch = useDispatch();
  const room = useSelector((state) => state.elevation.rooms.find(
    (candidate) => candidate.id === state.elevation.activeRoomId,
  ));
  const settings = useSelector(selectSettings);
  const assembly = isAssembly(run);
  const kindOptions = assembly
    ? ASSEMBLY_REGION_KINDS.map((kind) => [kind, ASSEMBLY_KIND_LABELS[kind]]) : KIND_OPTIONS;
  const actionBase = { wallId: wall.id, runId: run.id, cellId: item.id };
  const where = { ...actionBase, part: 'panelCell' };
  const orientation = panelOrientation(piece);
  const isFloorOpening = floorOpenings(run, { pieces: [piece] }).length > 0;
  const offeredTypes = panelTypes(run.grid, item.id);
  const typeOptions = orientation && !offeredTypes.includes(orientation)
    ? [...offeredTypes, orientation]
    : offeredTypes;

  return (
    <PanelSection id="piece.kind" title="Kind">
      <div className="space-y-2">
        <Field label="Kind">
          <Select
            value={item.kind}
            onChange={(event) => dispatch(setCellKind({
              ...actionBase,
              kind: event.target.value,
            }))}
            aria-label="Cell kind"
          >
            {kindOptions.map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </Select>
        </Field>
        {!assembly && isFloorOpening && (
          <label className="flex items-center gap-2 text-xs text-gray-300">
            <input
              type="checkbox"
              checked={item.baseUnder === true}
              onChange={(event) => dispatch(setCellBaseUnder({
                ...actionBase,
                baseUnder: event.target.checked,
              }))}
            />
            Base runs under the opening
          </label>
        )}
        {!assembly && item.kind === 'panel' && (
          <Field label="Panel type">
            <Select
              value={orientation}
              onChange={(event) => dispatch(setPanelType({
                ...actionBase,
                type: event.target.value,
              }))}
              aria-label="Panel type"
            >
              {typeOptions.map((type) => (
                <option key={type} value={type}>{PANEL_TYPE_LABELS[type]}</option>
              ))}
            </Select>
          </Field>
        )}
        {!assembly && item.kind === 'panel' && (orientation === 'side' || orientation === 'top') && (
          <Field label="Doors">
            <Select
              value={item.doors ?? 'flush'}
              onChange={(event) => dispatch(setPanelDoors({
                ...actionBase,
                doors: event.target.value,
              }))}
              aria-label="Panel doors"
            >
              <option value="flush">Flush — panel to door face</option>
              <option value="cover">Cover — doors lap over</option>
            </Select>
          </Field>
        )}
        {!assembly && item.kind === 'panel' && extendDirections(piece).length > 0 && (
          <ExtendFields
            directions={extendDirections(piece)}
            extend={item.extend}
            runs={wall.runs.filter((other) => other.id !== run.id && wallSideOf(other) === wallSideOf(run))}
            label="Panel"
            onChange={(direction, target) => dispatch(setCellExtend({
              ...actionBase, direction, target,
            }))}
          />
        )}
        {!assembly && item.kind === 'panel' && (
          <PartStyleFields
            room={room}
            settings={settings}
            partType="panel"
            part={item}
            levels={panelLevels(room, wall, run, item, { sheet: isSheetCell(item) })}
            width={orientation === 'side' ? piece.depth : piece.width}
            height={orientation === 'top' ? piece.depth : piece.height}
            label="Panel"
            onChange={(patch) => dispatch(setPartStyle({ ...where, ...patch }))}
          />
        )}
        {!assembly && <div>
          <p className="mb-1 text-xs text-gray-400">Add panel</p>
          <div className="grid grid-cols-4 gap-2">
            {PANEL_SIDES.map(([side, label]) => (
              <Button
                key={side}
                type="button"
                onClick={() => dispatch(addPanel({ ...actionBase, side }))}
                size="sm"
              >
                {label}
              </Button>
            ))}
          </div>
        </div>}
      </div>
    </PanelSection>
  );
}
