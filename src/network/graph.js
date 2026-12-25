import { RELATIONSHIP_TYPES } from '../core/schema.js';

const OPTICAL_RELATIONSHIPS = new Set(['connected', 'spliced_to', 'terminates_at', 'feeds', 'serves']);
const CONTAINMENT_HOST_TYPES = new Set(['duct', 'chamber']);

export function orientRelationshipEndpoints(selectedFeature, targetFeature, kind) {
  if (!selectedFeature?.id || !targetFeature?.id) {
    throw new Error('Per creare una relazione servono due elementi validi.');
  }

  if (kind === 'contains'
      && CONTAINMENT_HOST_TYPES.has(selectedFeature.type)
      && !CONTAINMENT_HOST_TYPES.has(targetFeature.type)) {
    return { from: targetFeature.id, to: selectedFeature.id };
  }

  return { from: selectedFeature.id, to: targetFeature.id };
}

export function buildAdjacency(project, { opticalOnly = false, excludedFeatureIds = [] } = {}) {
  const excluded = new Set(excludedFeatureIds);
  const byId = new Map(project.features.map(feature => [feature.id, feature]));
  const adjacency = new Map(project.features.filter(feature => !excluded.has(feature.id)).map(feature => [feature.id, []]));
  for (const relation of project.relationships) {
    if (opticalOnly && !OPTICAL_RELATIONSHIPS.has(relation.kind)) continue;
    if (!adjacency.has(relation.from) || !adjacency.has(relation.to)) continue;
    if (excluded.has(relation.from) || excluded.has(relation.to)) continue;
    if (relation.kind === 'spliced_to') {
      const from = byId.get(relation.from);
      const to = byId.get(relation.to);
      const cableToClosure = from?.type === 'cable' && to?.type === 'splice_closure';
      const closureToCable = from?.type === 'splice_closure' && to?.type === 'cable';
      if (!cableToClosure && !closureToCable) continue;
    }
    adjacency.get(relation.from).push({ id: relation.to, relationship: relation });
    if (relation.kind !== 'feeds' && relation.kind !== 'serves') {
      adjacency.get(relation.to).push({ id: relation.from, relationship: relation });
    }
  }
  return adjacency;
}

export function findPath(project, startId, endId, { opticalOnly = true, excludedFeatureIds = [] } = {}) {
  if (excludedFeatureIds.includes(startId) || excludedFeatureIds.includes(endId)) return null;
  if (startId === endId) return [startId];
  const adjacency = buildAdjacency(project, { opticalOnly, excludedFeatureIds });
  if (!adjacency.has(startId) || !adjacency.has(endId)) return null;
  const queue = [startId];
  const previous = new Map([[startId, null]]);
  while (queue.length) {
    const current = queue.shift();
    for (const neighbour of adjacency.get(current)) {
      if (previous.has(neighbour.id)) continue;
      previous.set(neighbour.id, current);
      if (neighbour.id === endId) {
        const path = [endId];
        let cursor = current;
        while (cursor) { path.unshift(cursor); cursor = previous.get(cursor); }
        return path;
      }
      queue.push(neighbour.id);
    }
  }
  return null;
}

export function getRelationshipsFor(project, featureId) {
  const names = new Map(Object.entries(RELATIONSHIP_TYPES));
  const byId = new Map(project.features.map(feature => [feature.id, feature]));
  return project.relationships
    .filter(relation => relation.from === featureId || relation.to === featureId)
    .map(relation => ({
      ...relation,
      label: names.get(relation.kind),
      counterpart: byId.get(relation.from === featureId ? relation.to : relation.from) || null,
    }));
}
