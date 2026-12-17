import { useSelector } from 'react-redux';
import { VENDOR_RULES } from '../model/vendorRules.js';
import { SHOP_VENDOR, vendorForForm } from '../model/vendors.js';

const ROW_LABELS = {
  solid: '5-piece or hardwood slab',
  melamine: 'Slab: melamine',
  veneer: 'Slab: veneer',
  mdf: 'Slab: MDF (paint grade)',
};
const COLUMNS = [
  ['fronts', 'Doors & DFs'], ['panels', 'Panels'], ['fillers', 'Fillers'],
  ['shelves', 'Floating shelves'], ['toeKick', 'Toe kick'], ['topMold', 'Top mold'],
];
const JOB_FORMS = { doors: 'doorOrder', slab: 'cabinetOrder' };

export default function VendorRulesTable() {
  const vendors = useSelector((state) => state.elevation.settings.vendors);
  const vendorName = (job) => job === 'shop' ? SHOP_VENDOR.name
    : vendorForForm(vendors, JOB_FORMS[job])?.name ?? 'none';

  return (
    <section className="mt-6 space-y-3" aria-labelledby="vendor-rules-heading">
      <h3 id="vendor-rules-heading" className="text-sm font-semibold text-gray-300">Where to order</h3>
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs text-gray-400">
          <thead>
            <tr>
              <th scope="col" className="px-2 pb-2 font-medium">When</th>
              {COLUMNS.map(([column, label]) => <th key={column} scope="col" className="px-2 pb-2 font-medium">{label}</th>)}
            </tr>
          </thead>
          <tbody>
            {Object.entries(VENDOR_RULES).map(([row, rules]) => (
              <tr key={row} className="border-t border-gray-700 align-top">
                <th scope="row" className="px-2 py-2 font-medium text-gray-300">{ROW_LABELS[row]}</th>
                {COLUMNS.map(([column]) => (
                  <td key={column} className="px-2 py-2">
                    {vendorName(rules[column])}
                    {['toeKick', 'topMold'].includes(column) && rules[column] !== 'shop' && ' (rips)'}
                    {row === 'mdf' && column === 'panels' && `; with nosing → ${SHOP_VENDOR.name}`}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs italic text-gray-500">
        Stock hardwood: fillers, toe kick and top mold are shop-built (fillers stay with the slab vendor on horizontal grain). Editing comes later.
      </p>
    </section>
  );
}
