import { findPath } from './graph.js';
import { traceOpticalPortPath } from './optics.js';

function reachableFromAny(project, starts, targetId, excludedFeatureIds = []) {
  return starts.some(startId => findPath(project, startId, targetId, {
    opticalOnly: true,
    excludedFeatureIds,
  }) !== null);
}

function getConnectedPtePorts(project, oltPorts, pte) {
  const customerPorts = (project.opticalPorts || []).filter(port =>
    port.assetId === pte.id && port.direction === 'customer' && port.status !== 'retired'
  );
  return customerPorts.filter(customerPort => oltPorts.some(oltPort =>
    traceOpticalPortPath(project, oltPort.id, customerPort.id) !== null
  ));
}

function getFiberLevelImpact(project, cableId) {
  const olts = project.features.filter(feature => feature.type === 'olt');
  const ptes = project.features.filter(feature => feature.type === 'pte');
  const oltPorts = (project.opticalPorts || []).filter(port =>
    olts.some(olt => olt.id === port.assetId) && port.direction === 'pon' && port.status !== 'retired'
  );
  if (!oltPorts.length || !ptes.length) {
    return {
      available: false,
      affectedPtes: [],
      baselineConnectedPtes: 0,
      note: 'Inventario porte incompleto: genera porte PON sugli OLT e porte utente sui PTE.',
    };
  }

  const baseline = ptes.map(pte => ({
    pte,
    connectedPorts: getConnectedPtePorts(project, oltPorts, pte),
  })).filter(item => item.connectedPorts.length > 0);

  const afterCut = baseline.map(item => ({
    ...item,
    connectedAfter: item.connectedPorts.filter(customerPort => oltPorts.some(oltPort =>
      traceOpticalPortPath(project, oltPort.id, customerPort.id, { excludedCableIds: [cableId] }) !== null
    )),
  }));

  const affected = afterCut.filter(item => item.connectedAfter.length === 0);
  return {
    available: baseline.length > 0,
    baselineConnectedPtes: baseline.length,
    affectedPtes: affected.map(item => ({
      id: item.pte.id,
      label: item.pte.properties?.label || item.pte.id,
      connectedPortsBefore: item.connectedPorts.length,
    })),
    note: baseline.length
      ? 'Analisi per porta PON → terminazioni delle singole fibre → porte splitter → porte utente PTE.'
      : 'Nessun percorso fibra-per-fibra esplicito tra porte PON e porte utente. Collega le terminazioni delle fibre alle porte apparato per abilitare questa analisi.',
  };
}

export function simulateCableCut(project, cableId) {
  const cable = project.features.find(feature => feature.id === cableId && feature.type === 'cable');
  if (!cable) throw new Error('Seleziona un cavo ottico valido da interrompere.');
  const olts = project.features.filter(feature => feature.type === 'olt').map(feature => feature.id);
  const ptes = project.features.filter(feature => feature.type === 'pte').map(feature => feature.id);
  const buildings = project.features.filter(feature => feature.type === 'building' || feature.type === 'building_footprint');

  if (!olts.length) throw new Error('Il progetto non contiene una centrale OLT.');
  if (!ptes.length) throw new Error('Il progetto non contiene PTE/ROE da analizzare.');

  const baselinePtes = ptes.filter(id => reachableFromAny(project, olts, id));
  const affectedPtes = baselinePtes.filter(id =>
    !reachableFromAny(project, olts, id, [cableId])
  );
  const servedPtesByBuilding = new Map();
  for (const building of buildings) {
    const servingPtes = baselinePtes.filter(pteId =>
      findPath(project, pteId, building.id, { opticalOnly: true }) !== null
    );
    if (servingPtes.length) servedPtesByBuilding.set(building.id, servingPtes);
  }
  const servedBuildings = buildings.filter(building => servedPtesByBuilding.has(building.id));
  const affectedBuildings = servedBuildings.filter(building => {
    const servingPtes = servedPtesByBuilding.get(building.id) || [];
    // A PTE only keeps the building in service if it remains reachable from at least one OLT.
    return !servingPtes.some(pteId => reachableFromAny(project, olts, pteId, [cableId]));
  });
  const fiberImpact = getFiberLevelImpact(project, cableId);

  return {
    cableId,
    cableLabel: cable.properties?.label || cableId,
    baselinePteCount: baselinePtes.length,
    affectedPtes: affectedPtes.map(id => project.features.find(feature => feature.id === id)).filter(Boolean)
      .map(feature => ({ id: feature.id, label: feature.properties?.label || feature.id })),
    servedBuildingCount: servedBuildings.length,
    affectedBuildings: affectedBuildings.map(feature => ({ id: feature.id, label: feature.properties?.label || feature.id })),
    serviceCoverageKnown: servedBuildings.length > 0,
    fiberImpact,
    note: servedBuildings.length
      ? 'Gli edifici sono conteggiati solo se esiste un percorso esplicito PTE → edificio (relazione “Serve”).'
      : 'Copertura edificio non determinabile: collega esplicitamente i PTE agli edifici con la relazione “Serve”.',
  };
}
