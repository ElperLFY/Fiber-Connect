import { cableLengthKm, lineLengthKm } from './challenge.js';

const round = value => Math.round((Number(value) + Number.EPSILON) * 1000) / 1000;

export function buildMaterialTakeoff(project) {
  const groups = {
    cables: new Map(),
    ducts: new Map(),
  };
  const totals = {
    roadKm: 0,
    cableKm: 0,
    verticalCableKm: 0,
    ductKm: 0,
    fibreKm: 0,
    cableCount: 0,
    ductCount: 0,
    spliceClosures: 0,
    splitters: 0,
    ptes: 0,
    chambers: 0,
  };

  for (const feature of project?.features || []) {
    const attributes = feature.properties?.attributes || {};
    const lengthKm = lineLengthKm(feature.geometry);

    if (feature.type === 'road') totals.roadKm += lengthKm;
    if (feature.type === 'cable') {
      const cableLength = cableLengthKm(feature);
      const verticalLengthKm = Number(attributes.verticalProfile3D?.verticalLengthM) > 0
        ? Number(attributes.verticalProfile3D.verticalLengthM) / 1000 : 0;
      totals.cableKm += cableLength;
      totals.verticalCableKm += verticalLengthKm;
      totals.cableCount += 1;
      const fibres = Number(attributes.fiberCount) || 0;
      totals.fibreKm += lengthKm * fibres;
      const category = String(attributes.cableCategory || 'non specificato');
      const key = category + ' · ' + fibres + 'F';
      const current = groups.cables.get(key) || { category, fibres, count: 0, lengthKm: 0, fibreKm: 0 };
      current.count += 1;
      current.lengthKm += cableLength;
      current.verticalLengthKm = (current.verticalLengthKm || 0) + verticalLengthKm;
      current.fibreKm += cableLength * fibres;
      groups.cables.set(key, current);
    }
    if (feature.type === 'duct') {
      totals.ductKm += lengthKm;
      totals.ductCount += 1;
      const material = String(attributes.material || 'non specificato');
      const diameter = attributes.diameterMm == null ? 'diametro n.d.' : Number(attributes.diameterMm) + ' mm';
      const key = material + ' · ' + diameter;
      const current = groups.ducts.get(key) || { material, diameter, count: 0, lengthKm: 0 };
      current.count += 1;
      current.lengthKm += lengthKm;
      groups.ducts.set(key, current);
    }
    if (feature.type === 'splice_closure') totals.spliceClosures += 1;
    if (feature.type === 'splitter') totals.splitters += 1;
    if (feature.type === 'pte') totals.ptes += 1;
    if (feature.type === 'chamber') totals.chambers += 1;
  }

  return {
    totals: Object.fromEntries(Object.entries(totals).map(([key, value]) => [key, round(value)])),
    cableGroups: [...groups.cables.values()].map(item => ({
      ...item,
      lengthKm: round(item.lengthKm),
      verticalLengthKm: round(item.verticalLengthKm || 0),
      fibreKm: round(item.fibreKm),
    })),
    ductGroups: [...groups.ducts.values()].map(item => ({ ...item, lengthKm: round(item.lengthKm) })),
    note: 'Le lunghezze dei cavi sommano la proiezione planimetrica e gli eventuali montanti verticali 3D dichiarati. Non includono scorte, sfridi, riserve, sovrappassi o maggiorazioni di posa.',
  };
}
