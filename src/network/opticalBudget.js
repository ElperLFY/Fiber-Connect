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

export function calculateOpticalBudget(project, oltId, pteId, profile) {
  if (!profile) throw new Error('Carica prima un profilo ottico.');
  const path = findPath(project, oltId, pteId, { opticalOnly: true });
  if (!path) return { reachable: false, path: null, acceptable: false, reason: 'Nessun percorso ottico esplicito tra OLT e PTE.' };

  const byId = new Map(project.features.map(feature => [feature.id, feature]));
  const pathFeatures = path.map(id => byId.get(id)).filter(Boolean);
  const cableFeatures = pathFeatures.filter(feature => feature.type === 'cable');
  const splitterFeatures = pathFeatures.filter(feature => feature.type === 'splitter');
  const assetCableKm = cableFeatures.reduce((total, feature) => total + lineLengthKm(feature.geometry), 0);

  const oltPorts = (project.opticalPorts || []).filter(port =>
    port.assetId === oltId && port.direction === 'pon' && port.status !== 'retired'
  );
  const ptePorts = (project.opticalPorts || []).filter(port =>
    port.assetId === pteId && port.direction === 'customer' && port.status !== 'retired'
  );
  const fibreRoutes = [];
  for (const oltPort of oltPorts) {
    for (const ptePort of ptePorts) {
      const route = traceOpticalPortPath(project, oltPort.id, ptePort.id);
      if (route) fibreRoutes.push({ oltPort, ptePort, route });
    }
  }
  const fibreRoute = fibreRoutes.sort((a, b) => a.route.fibers.length - b.route.fibers.length)[0] || null;
  const fibreCableIds = fibreRoute
    ? [...new Set(fibreRoute.route.fibers.map(item => item.cableId))]
    : [];
  const cableKm = fibreRoute
    ? fibreCableIds.reduce((total, id) => {
      const feature = byId.get(id);
      return total + (feature ? lineLengthKm(feature.geometry) : 0);
    }, 0)
    : assetCableKm;

  const splitterIds = fibreRoute
    ? fibreRoute.route.splitters
    : splitterFeatures.map(feature => feature.id);
  const budgetSplitters = splitterIds.map(id => byId.get(id)).filter(Boolean);
  const spliceCount = fibreRoute
    ? fibreRoute.route.edges.filter(edge => edge.kind === 'splice').length
    : pathFeatures.filter(feature => feature.type === 'splice_closure').length;
  const splitterBreakdown = budgetSplitters.map(feature => {
    const ratio = String(feature.properties?.attributes?.splitterRatio || '');
    return {
      assetId: feature.id,
      label: feature.properties?.label || feature.id,
      ratio,
      lossDb: Number(profile.splitterInsertionLossDb[ratio]),
    };
  });
  const unknownSplitters = splitterBreakdown.filter(item => !Number.isFinite(item.lossDb));
  const explicitConnectors = pathFeatures.reduce((total, feature) => {
    const count = Number(feature.properties?.attributes?.connectorCount);
    return total + (Number.isInteger(count) && count >= 0 ? count : 0);
  }, 0);
  const connectorCount = explicitConnectors || Number(profile.assumedConnectorCount || 0);
  const fiberLossDb = cableKm * profile.attenuationDbPerKm;
  const spliceLossDb = spliceCount * profile.spliceLossDb;
  const connectorLossDb = connectorCount * profile.connectorLossDb;
  const splitterLossDb = splitterBreakdown.reduce((total, item) => total + (Number.isFinite(item.lossDb) ? item.lossDb : 0), 0);
  const totalLossDb = fiberLossDb + spliceLossDb + connectorLossDb + splitterLossDb;
  const marginDb = profile.maxLossDb - totalLossDb;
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
      fiberRouteLabels: fibreRoute.route.path.map(id => {
        const port = (project.opticalPorts || []).find(item => item.id === id);
        if (port) return port.label;
        const termination = (project.fiberTerminations || []).find(item => item.id === id);
        if (!termination) return id;
        const fiber = (project.fiberEntities || []).find(item => item.id === termination.fiberId);
        return (byId.get(termination.cableId)?.properties?.label || termination.cableId) + ' · Fibra ' + (fiber?.fiberNumber || '?') + ' ' + termination.end;
      }),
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
      ? 'Percorso fibra-per-fibra tracciato tra una porta PON OLT e una porta utente PTE.'
      : 'Percorso stimato usando le relazioni tra apparati; non è stata trovata una connessione esplicita tra singole porte e fibre.')
      + ' Connettori assunti dal profilo se non specificati. Perdite e soglia devono essere sostituite con i dati dei componenti reali.',
  };
}
