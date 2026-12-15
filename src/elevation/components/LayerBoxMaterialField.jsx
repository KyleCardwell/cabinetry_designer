import { useDispatch, useSelector } from 'react-redux';
import { boxPickOptions } from '../model/boxMaterials.js';
import { setLayerBoxMaterial } from '../store/elevationSlice.js';
import { selectSettings } from '../store/selectors.js';
import BoxMaterialPick, { boxFinishPlaceholder } from './properties/BoxMaterialPick.jsx';

export default function LayerBoxMaterialField({ level }) {
  const dispatch = useDispatch();
  const settings = useSelector(selectSettings);
  const value = useSelector((state) => state.elevation.layers[level]?.values?.boxMaterial);

  return <BoxMaterialPick value={value} choices={boxPickOptions(settings, level)}
    finishPlaceholder={boxFinishPlaceholder(value, settings)}
    onChange={(pick) => dispatch(setLayerBoxMaterial({ level, pick }))} />;
}
