import { useDispatch, useSelector } from 'react-redux';
import { boxPickOptions } from '../model/boxMaterials.js';
import { setLayerBoxMaterial } from '../store/elevationSlice.js';
import { selectSettings } from '../store/selectors.js';
import BoxMaterialPick, { boxFinishPlaceholder } from './properties/BoxMaterialPick.jsx';

export default function LayerBoxMaterialField({ level }) {
  const dispatch = useDispatch();
  const settings = useSelector(selectSettings);
  const value = useSelector((state) => state.elevation.layers[level]?.values?.boxMaterial);

  const finishPlaceholder = boxFinishPlaceholder(value, settings);
  const showFinish = value?.materialId && finishPlaceholder != null;

  return <div className={showFinish ? '' : 'w-1/2 pr-1'}>
    <BoxMaterialPick value={value} choices={boxPickOptions(settings, level)}
      finishPlaceholder={finishPlaceholder}
      onChange={(pick) => dispatch(setLayerBoxMaterial({ level, pick }))} />
  </div>;
}
