import { finishSuffix, materialText, roomBoxMaterial, roomFinish } from '../elevation/model/boxMaterials.js';
import { roomFinishText } from '../elevation/model/roomFinishGroups.js';
import { finishWarnings } from './finishWarnings.js';
import { DEFAULT_SETTINGS } from '../elevation/model/constants.js';
import { VENDOR_FORMS, vendorForForm } from '../elevation/model/vendors.js';

/** Build shared report labels from the room's effective settings. */
export function reportHeader({ project, room, settings, revision, date = new Date() }) {
  const report = settings.report;
  const { material, finish } = roomBoxMaterial(room, settings);
  const finishText = roomFinishText(room, settings);
  const jobNumber = report.jobNumber.trim();
  const faceFrame = [14, 15].includes(settings.defaultStyle.cabinetStyleId);
  const roomName = room.name.toUpperCase() + (faceFrame ? ' - FACE FRAME' : '');
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  return {
    job: project?.name ?? '',
    jobNumber,
    address: project?.address ?? '',
    room: roomName,
    faceFrame,
    vendorNames: Object.fromEntries(VENDOR_FORMS.map((form) => [form, vendorForForm(settings.vendors, form)?.name ?? null])),
    drawerBoxOrder: { ...DEFAULT_SETTINGS.drawerBoxOrder, ...settings.drawerBoxOrder },
    orderRoom: jobNumber ? `${jobNumber} ${roomName}` : roomName,
    ...finishText,
    warnings: finishWarnings(room, settings),
    boxes: (materialText(material, finish) + finishSuffix(finish, material, roomFinish(room, settings))).toUpperCase(),
    boxMaterial: material,
    edgebandAlert: report.edgebandAlert.trim() || null,
    company: {
      name: report.companyName,
      address: report.companyAddress,
      city: report.companyCity,
      state: report.companyState,
      zip: report.companyZip,
      phone: report.companyPhone,
      fax: report.companyFax,
      cell: report.companyCell,
      email: report.companyEmail,
      contact: report.companyContact,
    },
    // Alpha's customer setup for this room's style (AO-D19); blank falls back to the company name.
    alphaAccount: (faceFrame ? report.alphaFaceFrameName : report.alphaEuroName)?.trim() || report.companyName,
    shipping: {
      to: report.shipTo,
      contact: report.shipContact,
      cell: report.shipCell,
      address: report.shipAddress,
      city: report.shipCity,
      state: report.shipState,
      zip: report.shipZip,
      residential: report.residentialDelivery,
      liftGate: report.liftGate,
      willCall: report.willCall,
    },
    date: `${month}/${day}/${date.getFullYear()}`,
    revision,
  };
}
