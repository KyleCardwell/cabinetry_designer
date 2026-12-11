import { expect, it } from 'vitest';
import { PDFArray, PDFDict, PDFDocument, PDFName, PDFString } from 'pdf-lib';
import { DEFAULT_SETTINGS } from '../../elevation/model/constants.js';
import { syncRoom } from '../../elevation/model/room.js';
import { auto, room, run, wall } from '../../test/builders.js';
import { doorSpecFileName, shopDrawingsPayload } from '../shopDrawings.js';
import { mergePdfs, splitPdf } from '../pdf.js';

it('builds half-inch shop drawings with ordered copy labels and the room spec (SR4)', () => {
  const settings = { ...DEFAULT_SETTINGS, plotScale: 32 };
  const design = syncRoom(room({ walls: [wall({ runs: [run({ items: [auto('cab')] })] })] }), settings);
  const payload = shopDrawingsPayload(design, settings,
    { job: 'Cardwell', room: 'KITCHEN', revision: 'KC 12/10/26' }, ['master', 'install']);
  expect(payload.plotScale).toBe(24);
  expect(payload.elevations.length).toBeGreaterThan(0);
  expect(payload).not.toHaveProperty('sheet');
  expect(payload.room.revision).toBe('KC 12/10/26');
  expect(payload.shopDrawings).toMatchObject({ job: 'CARDWELL', room: 'KITCHEN', revision: 'KC 12/10/26',
    copies: ['MASTER COPY', 'INSTALL COPY'], spec: { wood: settings.report.wood } });
});

it.each(['door_order', 'single'])('builds an unlabeled spec-only drawing request for %s (SR6)', (packet) => {
  const settings = { ...DEFAULT_SETTINGS };
  const design = syncRoom(room({ walls: [wall({ runs: [run({ items: [auto('cab')] })] })] }), settings);
  const payload = shopDrawingsPayload(design, settings,
    { job: 'Cardwell', room: 'KITCHEN', revision: null }, [packet], { doorSpec: true });
  expect(payload.shopDrawings).toMatchObject({ views: false, copies: [null], spec: { details: [] } });
  expect(payload.shopDrawings.spec.doorDetail.length).toBeGreaterThan(0);
  expect(doorSpecFileName({ job: 'Cardwell' }, 'Kitchen')).toBe('Cardwell - Kitchen - Door Spec Page.pdf');
});

it('keeps layer references connected to page content through splitting and merging (SR4)', async () => {
  const source = await PDFDocument.create();
  const group = source.context.register(source.context.obj({ Type: 'OCG', Name: PDFString.of('Part numbers') }));
  source.catalog.set(PDFName.of('OCProperties'), source.context.obj({
    OCGs: [group], D: { ON: [group], Order: [group] },
  }));
  for (const height of [200, 300]) {
    const page = source.addPage([400, height]);
    page.node.set(PDFName.of('Resources'), source.context.obj({ Properties: { PartNumbers: group } }));
    page.node.set(PDFName.of('Contents'), source.context.register(source.context.stream(
      '/OC /PartNumbers BDC\n0 0 20 20 re f\nEMC',
    )));
  }
  const bytes = await source.save();
  const ordinary = await PDFDocument.create();
  ordinary.addPage([400, 100]);
  const plainBytes = await ordinary.save();
  for (const parts of [
    [plainBytes, bytes],
    [await splitPdf(bytes, 1, 1), plainBytes, await splitPdf(bytes, 0, 1)],
  ]) {
    const merged = await PDFDocument.load(await mergePdfs(parts));
    const layers = merged.catalog.lookup(PDFName.of('OCProperties'), PDFDict);
    const groups = layers.lookup(PDFName.of('OCGs'), PDFArray);
    const defaults = layers.lookup(PDFName.of('D'), PDFDict);
    const split = parts.length === 3;
    expect(merged.getPages().map((page) => page.getHeight())).toEqual(split ? [300, 100, 200] : [100, 200, 300]);
    expect(groups.size()).toBe(split ? 2 : 1);
    for (const key of ['ON', 'Order']) {
      expect(defaults.lookup(PDFName.of(key), PDFArray).asArray()).toEqual(groups.asArray());
    }
    for (const ref of groups.asArray()) {
      expect(merged.context.lookup(ref, PDFDict).lookup(PDFName.of('Name'), PDFString).decodeText()).toBe('Part numbers');
    }
    const layeredPages = merged.getPages().filter((page) => page.getHeight() !== 100);
    expect(layeredPages.map((page) => page.node.Resources().lookup(PDFName.of('Properties'), PDFDict)
      .get(PDFName.of('PartNumbers')))).toEqual(split ? groups.asArray() : [groups.get(0), groups.get(0)]);
  }
});
