import { findPath } from './graph.js';
import { lineLengthKm } from './challenge.js';
import { traceOpticalPortPath } from './optics.js';

export async function loadOpticalProfile(fetchImpl = globalThis.fetch) {
  if (typeof fetchImpl !== 'function') throw new Error('Il browser non supporta il caricamento del profilo ottico.');
  const response = await fetchImpl('./profiles/generic-ftth.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error('Profilo ottico non disponibile (HTTP ' + response.status + ').');
  const profile = await response.json();
  for (const key of ['attenuationDbPerKm', 'spliceLossDb', 'connectorLossDb', 'maxLossDb']) {
    if (!Number.isFinite(profile[key]) || profile[key] < 0) throw new Error('Profilo ottico non valido: ' + key + '.');
  }
  if (!profile.splitterInsertionLossDb || typeof profile.splitterInsertionLossDb !== 'object') {
    throw new Error('Il profilo ottico non contiene le perdite degli splitter.');
  }
  return profile;
}

function getPortLevelRoute(project, oltId, pteId) {
  const oltPorts = (project.opticalPorts || []).filter(port =>
    port.assetId === oltId && port.direction === 'pon' && port.status !== 'retired'
  );
  const ptePorts = (project.opticalPorts || []).filter(port =>
    port.assetId === pteId && port.direction === 'customer' && port.status !== 'retired'
  );
  const routes = [];
  for (const oltPort of oltPorts) {
    for (const ptePort of ptePorts) {
      const route = traceOpticalPortPath(project, oltPort.id, ptePort.id);
      if (route) routes.push({ oltPort, ptePort, route });
    }
  }
  return routes.sort((a, b) => a.route.fibers.length - b.route.fibers.length)[0] || null;
}

export function calculateOpticalBudget(project, oltId, pteId, profile) {
  if (!profile) throw new Error('Carica prima un profilo ottico.');
  const byId = new Map(project.features.map(feature => [feature.id, feature]));
  const assetPath = findPath(project, oltId, pteId, { opticalOnly: true });
  const fibreRoute = getPortLevelRoute(project, oltId, pteId);
  if (!assetPath && !fibreRoute) {
    return {
      reachable: false,
      path: null,
      acceptable: false,
      reason: 'Nessun percorso ottico esplicito tra OLT e PTE. Aggiungi le relazioni tra apparati oppure collega porte e terminazioni fibra-per-fibra.',
    };
  }

  const path = assetPath || [];
  const pathFeatures = path.map(id => byId.get(id)).filter(Boolean);
  const assetCableIds = pathFeatures.filter(feature => feature.type === 'cable').map(feature => feature.id);
  const assetCableKm = pathFeatures
    .filter(feature => feature.type === 'cable')
    .reduce((total, feature) => total + lineLengthKm(feature.geometry), 0);
  const fibreCableIds = fibreRoute
    ? [...new Set(fibreRoute.route.fibers.map(item => item.cableId))]
    : [];
  const cableIds = fibreRoute ? fibreCableIds : assetCableIds;
  const cableKm = fibreRoute
    ? fibreCableIds.reduce((total, id) => {
      const feature = byId.get(id);
      return total + (feature ? lineLengthKm(feature.geometry) : 0);
    }, 0)
    : assetCableKm;

  const splitterIds = fibreRoute
    ? fibreRoute.route.splitters
    : pathFeatures.filter(feature => feature.type === 'splitter').map(feature => feature.id);
  const splitterFeatures = splitterIds.map(id => byId.get(id)).filter(Boolean);
  const splitterBreakdown = splitterFeatures.map(feature => {
    const ratio = String(feature.properties?.attributes?.splitterRatio || '');
    return {
      assetId: feature.id,
      label: feature.properties?.label || feature.id,
      ratio,
      lossDb: Number(profile.splitterInsertionLossDb[ratio]),
    };
  });
  const unknownSplitters = splitterBreakdown.filter(item => !Number.isFinite(item.lossDb));

  const explicitConnectorCount = fibreRoute
    ? fibreRoute.route.edges.filter(edge => edge.kind === 'connector' || edge.kind === 'patch').length
    : pathFeatures.reduce((total, feature) => {
      const count = Number(feature.properties?.attributes?.connectorCount);
      return total + (Number.isInteger(count) && count >= 0 ? count : 0);
    }, 0);
  const connectorCount = explicitConnectorCount || Number(profile.assumedConnectorCount || 0);
  const spliceCount = fibreRoute
    ? fibreRoute.route.edges.filter(edge => edge.kind === 'splice').length
    : pathFeatures.filter(feature => feature.type === 'splice_closure').length;

  const fiberLossDb = cableKm * profile.attenuationDbPerKm;
  const spliceLossDb = spliceCount * profile.spliceLossDb;
  const connectorLossDb = connectorCount * profile.connectorLossDb;
  const splitterLossDb = splitterBreakdown.reduce((total, item) =>
    total + (Number.isFinite(item.lossDb) ? item.lossDb : 0), 0
  );
  const totalLossDb = fiberLossDb + spliceLossDb + connectorLossDb + splitterLossDb;
  const marginDb = profile.maxLossDb - totalLossDb;

  const fibreRouteLabels = fibreRoute ? fibreRoute.route.path.map(id => {
    const port = (project.opticalPorts || []).find(item => item.id === id);
    if (port) {
      const owner = byId.get(port.assetId);
      return (owner?.properties?.label || port.assetId) + ' · ' + port.label;
    }
    const termination = (project.fiberTerminations || []).find(item => item.id === id);
    if (!termination) return id;
    const fiber = (project.fiberEntities || []).find(item => item.id === termination.fiberId);
    return (byId.get(termination.cableId)?.properties?.label || termination.cableId)
      + ' · Fibra ' + (fiber?.fiberNumber || '?') + ' ' + termination.end;
  }) : [];

  return {
    reachable: true,
    path,
    pathLabels: pathFeatures.map(feature => feature.properties?.label || feature.id),
    cableKm,
    assetCableKm,
    fiberRouteUsed: Boolean(fibreRoute),
    fiberRoute: fibreRoute ? {
      oltPort: fibreRoute.oltPort.label,
      ptePort: fibreRoute.ptePort.label,
      fiberCount: fibreRoute.route.fibers.length,
      fiberRouteLabels,
    } : null,
    spliceCount,
    connectorCount,
    splitterBreakdown,
    unknownSplitters,
    fiberLossDb,
    spliceLossDb,
    connectorLossDb,
    splitterLossDb,
    totalLossDb,
    maxLossDb: profile.maxLossDb,
    marginDb,
    acceptable: unknownSplitters.length === 0 && marginDb >= 0,
    note: (fibreRoute
      ? 'Budget calcolato sul percorso esplicito delle singole fibre e porte.'
      : 'Budget stimato sulle relazioni tra apparati: la continuità fibra-per-fibra non è ancora definita.')
      + ' Connettori assunti dal profilo se non specificati. Perdite e soglia devono essere sostituite con i dati dei componenti reali.',
  };
}
