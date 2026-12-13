/** Load report fonts lazily; standard Type 1 metrics live beside Roboto in the vfs. */
async function loadEngine() {
  const [{ default: pdfMake }, fontsModule, times, helvetica, helveticaBold] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
    import('@foliojs-fork/pdfkit/js/data/Times-Roman.afm?raw'),
    import('@foliojs-fork/pdfkit/js/data/Helvetica.afm?raw'),
    import('@foliojs-fork/pdfkit/js/data/Helvetica-Bold.afm?raw'),
  ]);
  const vfs = { ...(fontsModule.default || fontsModule),
    'data/Times-Roman.afm': times.default,
    'data/Helvetica.afm': helvetica.default,
    'data/Helvetica-Bold.afm': helveticaBold.default,
  };
  const fonts = {
    Roboto: { normal: 'Roboto-Regular.ttf', bold: 'Roboto-Medium.ttf',
      italics: 'Roboto-Italic.ttf', bolditalics: 'Roboto-MediumItalic.ttf' },
    Times: { normal: 'Times-Roman', bold: 'Times-Roman', italics: 'Times-Roman', bolditalics: 'Times-Roman' },
    Helvetica: { normal: 'Helvetica', bold: 'Helvetica-Bold', italics: 'Helvetica', bolditalics: 'Helvetica-Bold' },
  };
  return { pdfMake, fonts, vfs };
}

export async function downloadPdf(definition, fileName) {
  const { pdfMake, fonts, vfs } = await loadEngine();
  await new Promise((resolve) => {
    pdfMake.createPdf(definition, null, fonts, vfs).download(fileName, resolve);
  });
}

/** One report definition as PDF bytes, for merging into a packet (Kyle 2026-12-10). */
export async function pdfBytes(definition) {
  const { pdfMake, fonts, vfs } = await loadEngine();
  return new Promise((resolve, reject) => {
    try {
      pdfMake.createPdf(definition, null, fonts, vfs).getBuffer((buffer) => resolve(new Uint8Array(buffer)));
    } catch (error) {
      reject(error);
    }
  });
}

/** Copy pages and their optional-content catalog through the same reference map. */
async function appendPages(target, source, indices) {
  const { PDFArray, PDFDict, PDFName, PDFObjectCopier, PDFPage } = await import('pdf-lib');
  await source.flush();
  const copier = PDFObjectCopier.for(source.context, target.context);
  const pages = source.getPages();
  for (const index of indices) {
    const node = copier.copy(pages[index].node);
    target.addPage(PDFPage.of(node, target.context.register(node), target));
  }

  const properties = source.catalog.lookupMaybe(PDFName.of('OCProperties'), PDFDict);
  if (!properties) return;
  // copyPages creates its own copier; using it here would disconnect the catalog's OCGs
  // from the OCG references in the copied pages' resources.
  const copied = copier.copy(properties);
  let combined = target.catalog.lookupMaybe(PDFName.of('OCProperties'), PDFDict);
  if (!combined) {
    combined = target.context.obj({ OCGs: [], D: { ON: [], Order: [] } });
    target.catalog.set(PDFName.of('OCProperties'), combined);
  }
  const append = (from, to, key, fallback) => {
    const entries = from?.lookupMaybe(PDFName.of(key), PDFArray) ?? fallback;
    const destination = to.lookup(PDFName.of(key), PDFArray);
    for (const entry of entries?.asArray() ?? []) destination.push(entry);
  };
  const groups = copied.lookupMaybe(PDFName.of('OCGs'), PDFArray);
  append(copied, combined, 'OCGs');
  const defaults = copied.lookupMaybe(PDFName.of('D'), PDFDict);
  const combinedDefaults = combined.lookup(PDFName.of('D'), PDFDict);
  append(defaults, combinedDefaults, 'ON', groups);
  append(defaults, combinedDefaults, 'Order', groups);
}

/** Join PDFs page for page, keeping layers available in the viewer. */
export async function mergePdfs(parts) {
  const { PDFDocument } = await import('pdf-lib');
  const merged = await PDFDocument.create();
  for (const bytes of parts) {
    const source = await PDFDocument.load(bytes);
    await appendPages(merged, source, source.getPageIndices());
  }
  return merged.save();
}

/** Extract a zero-based page range, keeping its optional-content layer references. */
export async function splitPdf(bytes, start, count) {
  const { PDFDocument } = await import('pdf-lib');
  const source = await PDFDocument.load(bytes);
  const split = await PDFDocument.create();
  await appendPages(split, source, Array.from({ length: count }, (_, index) => start + index));
  return split.save();
}

export function warningMessage(warning) {
  if (warning.kind === 'underFloor') return `${warning.view} prints at ${warning.percent}% (under 70%)`;
  if (warning.code === 'report-part-unnumbered') return `Part ? : a door or panel has no part number (${warning.key})`;
  if (warning.code === 'report-profile-missing') return `Profile missing: ${warning.id} (${warning.slot})`;
  return warning.message || warning.code;
}
