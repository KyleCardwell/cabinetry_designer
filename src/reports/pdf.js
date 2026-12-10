/** Load the PDF engine and its default Roboto fonts only when a report is built. */
async function loadEngine() {
  const [{ default: pdfMake }, fontsModule] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  pdfMake.vfs = fontsModule.default || fontsModule;
  return pdfMake;
}

export async function downloadPdf(definition, fileName) {
  const pdfMake = await loadEngine();
  await new Promise((resolve) => {
    pdfMake.createPdf(definition).download(fileName, resolve);
  });
}

/** One report definition as PDF bytes, for merging into a packet (Kyle 2026-12-10). */
export async function pdfBytes(definition) {
  const pdfMake = await loadEngine();
  return new Promise((resolve, reject) => {
    try {
      pdfMake.createPdf(definition).getBuffer((buffer) => resolve(new Uint8Array(buffer)));
    } catch (error) {
      reject(error);
    }
  });
}

/** Join PDFs page for page, in the order given. */
export async function mergePdfs(parts) {
  const { PDFDocument } = await import('pdf-lib');
  const merged = await PDFDocument.create();
  for (const bytes of parts) {
    const source = await PDFDocument.load(bytes);
    for (const page of await merged.copyPages(source, source.getPageIndices())) merged.addPage(page);
  }
  return merged.save();
}
