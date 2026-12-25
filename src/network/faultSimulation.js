import { findPath } from './graph.js';

function reachableFromAny(project, starts, targetId, excludedFeatureIds = []) {
  return starts.some(startId => findPath(project, startId, targetId, {
    opticalOnly: true,
    excludedFeatureIds,
  }) !== null);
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
  const servedBuildings = buildings.filter(building =>
    baselinePtes.some(pteId => findPath(project, pteId, building.id, { opticalOnly: true }) !== null)
  );
  const affectedBuildings = servedBuildings.filter(building =>
    !baselinePtes.some(pteId =>
      findPath(project, pteId, building.id, { opticalOnly: true, excludedFeatureIds: [cableId] }) !== null
    )
  );

  return {
    cableId,
    cableLabel: cable.properties?.label || cableId,
    baselinePteCount: baselinePtes.length,
    affectedPtes: affectedPtes.map(id => project.features.find(feature => feature.id === id)).filter(Boolean)
      .map(feature => ({ id: feature.id, label: feature.properties?.label || feature.id })),
    servedBuildingCount: servedBuildings.length,
    affectedBuildings: affectedBuildings.map(feature => ({ id: feature.id, label: feature.properties?.label || feature.id })),
    serviceCoverageKnown: servedBuildings.length > 0,
    note: servedBuildings.length
      ? 'Gli edifici sono conteggiati solo se esiste un percorso esplicito PTE → edificio (relazione “Serve”).'
      : 'Copertura edificio non determinabile: collega esplicitamente i PTE agli edifici con la relazione “Serve”.',
  };
}
