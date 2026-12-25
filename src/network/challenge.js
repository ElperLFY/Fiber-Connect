import { validateProject } from './validation.js';

const EARTH_RADIUS_M = 6_371_008.8;
const toRadians = degrees => degrees * Math.PI / 180;

function haversineKm(a, b) {
  const lat1 = toRadians(a[1]);
  const lat2 = toRadians(b[1]);
  const deltaLat = lat2 - lat1;
  const deltaLon = toRadians(b[0] - a[0]);
  const h = Math.sin(deltaLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return (2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, h)))) / 1000;
}

export function lineLengthKm(geometry) {
  if (geometry?.type !== 'LineString' || !Array.isArray(geometry.coordinates)) return 0;
  let length = 0;
  for (let index = 1; index < geometry.coordinates.length; index += 1) {
    const previous = geometry.coordinates[index - 1];
    const current = geometry.coordinates[index];
    if (
      Array.isArray(previous) && Array.isArray(current)
      && Number.isFinite(previous[0]) && Number.isFinite(previous[1])
      && Number.isFinite(current[0]) && Number.isFinite(current[1])
    ) {
      length += haversineKm(previous, current);
    }
  }
  return length;
}

export function measureProject(project) {
  const totals = { roadKm: 0, cableKm: 0, ductKm: 0 };
  for (const feature of project?.features || []) {
    const length = lineLengthKm(feature.geometry);
    if (feature.type === 'road') totals.roadKm += length;
    if (feature.type === 'cable') totals.cableKm += length;
    if (feature.type === 'duct') totals.ductKm += length;
  }
  totals.totalKm = totals.roadKm + totals.cableKm + totals.ductKm;
  return totals;
}

const cableCategory = feature => String(feature?.properties?.attributes?.cableCategory || '').toLowerCase();
const isType = type => feature => feature?.type === type;
const isCable = category => feature => feature?.type === 'cable' && cableCategory(feature) === category;

function buildFeedAdjacency(project) {
  const adjacency = new Map((project?.features || []).map(feature => [feature.id, []]));
  for (const relation of project?.relationships || []) {
    if (relation.kind !== 'feeds' || !adjacency.has(relation.from) || !adjacency.has(relation.to)) continue;
    adjacency.get(relation.from).push(relation.to);
  }
  return adjacency;
}

function reachableFrom(adjacency, startId) {
  const visited = new Set([startId]);
  const queue = [startId];
  while (queue.length) {
    const current = queue.shift();
    for (const next of adjacency.get(current) || []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return visited;
}

function hasFeedSequence(project, roleMatchers) {
  const features = project?.features || [];
  const adjacency = buildFeedAdjacency(project);
  let frontier = features.filter(roleMatchers[0]);
  if (!frontier.length) return false;

  for (const matcher of roleMatchers.slice(1)) {
    const candidates = features.filter(matcher);
    const next = new Map();
    for (const current of frontier) {
      const reachable = reachableFrom(adjacency, current.id);
      for (const candidate of candidates) {
        if (reachable.has(candidate.id)) next.set(candidate.id, candidate);
      }
    }
    frontier = [...next.values()];
    if (!frontier.length) return false;
  }
  return true;
}

function networkStage(feature) {
  if (feature?.type === 'olt') return 0;
  if (feature?.type === 'cable' && cableCategory(feature) === 'feeder') return 1;
  if (feature?.type === 'cabinet') return 2;
  if (feature?.type === 'splitter') return 3;
  if (feature?.type === 'cable' && cableCategory(feature) === 'distribution') return 4;
  if (feature?.type === 'pte') return 5;
  if (feature?.type === 'cable' && cableCategory(feature) === 'drop') return 6;
  if (feature?.type === 'building') return 7;
  return null;
}

const ERROR_PENALTIES = Object.freeze({
  DUPLICATE_OR_MISSING_ID: 15,
  DUPLICATE_RELATIONSHIP_ID: 15,
  UNKNOWN_ASSET_TYPE: 15,
  GEOMETRY_MISMATCH: 10,
  INVALID_FIBRE_COUNT: 10,
  INVALID_SPLITTER_RATIO: 10,
  BROKEN_REFERENCE: 15,
  CAPACITY_EXCEEDED: 10,
  UNKNOWN_RELATIONSHIP: 10,
});

export function evaluateChallenge(project) {
  const features = project?.features || [];
  const relationships = project?.relationships || [];
  const metrics = measureProject(project);
  const pcnFeatures = features.filter(isType('pcn'));
  const oltFeatures = features.filter(isType('olt'));
  const pcnLinked = pcnFeatures.some(pcn => oltFeatures.some(olt =>
    relationships.some(relation => relation.kind === 'connected'
      && ((relation.from === pcn.id && relation.to === olt.id)
        || (relation.from === olt.id && relation.to === pcn.id)))
  ));

  const objectives = [
    {
      id: 'road_base',
      title: 'Base stradale disponibile',
      detail: 'Almeno un asse stradale è presente come riferimento del tracciato.',
      points: 5,
      complete: features.some(feature => feature.type === 'road' && lineLengthKm(feature.geometry) > 0),
    },
    {
      id: 'feeder_segment',
      title: 'Tratta primaria: OLT → feeder → armadio',
      detail: 'Collega in sequenza la centrale OLT, un cavo di categoria Primario e un armadio usando relazioni Alimenta.',
      points: 20,
      complete: hasFeedSequence(project, [isType('olt'), isCable('feeder'), isType('cabinet')]),
    },
    {
      id: 'distribution_segment',
      title: 'Distribuzione: armadio → splitter → distribuzione → PTE',
      detail: 'Realizza la catena dal nodo di distribuzione allo splitter, al cavo di distribuzione e al PTE/ROE.',
      points: 20,
      complete: hasFeedSequence(project, [isType('cabinet'), isType('splitter'), isCable('distribution'), isType('pte')]),
    },
    {
      id: 'drop_segment',
      title: 'Derivazione utente: PTE → drop → edificio',
      detail: 'Collega il PTE all’accesso edificio tramite un cavo di categoria Derivazione utente.',
      points: 15,
      complete: hasFeedSequence(project, [isType('pte'), isCable('drop'), isType('building')]),
    },
    {
      id: 'end_to_end',
      title: 'Percorso ottico completo',
      detail: 'Esiste un percorso diretto e ordinato dalla centrale fino all’accesso dell’edificio, con tutti i segmenti richiesti.',
      points: 30,
      complete: hasFeedSequence(project, [
        isType('olt'),
        isCable('feeder'),
        isType('cabinet'),
        isType('splitter'),
        isCable('distribution'),
        isType('pte'),
        isCable('drop'),
        isType('building'),
      ]),
    },
    {
      id: 'duct_containment',
      title: 'Cavo instradato in un cavidotto',
      detail: 'Almeno un cavo ottico è associato al cavidotto tramite la relazione Contiene (cavo → cavidotto).',
      points: 5,
      complete: relationships.some(relation => relation.kind === 'contains'
        && features.some(feature => feature.id === relation.from && feature.type === 'cable')
        && features.some(feature => feature.id === relation.to && feature.type === 'duct')),
    },
    {
      id: 'pcn_handoff',
      title: 'PCN collegato alla centrale OLT',
      detail: 'Obiettivo facoltativo: se inserisci un PCN, collegalo alla centrale con una relazione Connesso a.',
      points: 5,
      complete: pcnLinked,
      optional: true,
      available: pcnFeatures.length > 0,
    },
  ];

  const mistakes = validateProject(project).filter(issue => issue.severity === 'error').map(issue => ({
    id: `validation:${issue.code}:${issue.featureId || 'project'}`,
    code: issue.code,
    title: issue.title,
    detail: issue.message,
    points: ERROR_PENALTIES[issue.code] ?? 8,
    featureId: issue.featureId || null,
  }));

  const byId = new Map(features.map(feature => [feature.id, feature]));
  for (const relation of relationships.filter(item => item.kind === 'feeds')) {
    const from = networkStage(byId.get(relation.from));
    const to = networkStage(byId.get(relation.to));
    if (from !== null && to !== null && from > to) {
      mistakes.push({
        id: `feed-direction:${relation.id}`,
        code: 'FEED_DIRECTION',
        title: 'Direzione di alimentazione invertita',
        detail: 'La relazione Alimenta procede da un elemento più a valle verso uno precedente nella catena FTTH.',
        points: 10,
        featureId: relation.from,
      });
    }
  }

  if (pcnFeatures.length && !pcnLinked) {
    mistakes.push({
      id: 'pcn-unlinked',
      code: 'PCN_NOT_CONNECTED',
      title: 'PCN non collegato alla centrale',
      detail: 'Il PCN inserito nella missione deve avere una relazione Connesso a con il nodo OLT.',
      points: 5,
      featureId: pcnFeatures[0].id,
    });
  }

  return { objectives, mistakes, metrics };
}
