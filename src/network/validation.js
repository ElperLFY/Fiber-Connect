import { ASSET_TYPES, RELATIONSHIP_TYPES } from '../core/schema.js';
import { buildAdjacency } from './graph.js';

const ISSUE = (severity, code, title, message, featureId = null) => ({ severity, code, title, message, featureId });
const isNumber = value => typeof value === 'number' && Number.isFinite(value);

function validGeometry(geometry, expectedType) {
  if (!geometry || geometry.type !== expectedType || !Array.isArray(geometry.coordinates)) return false;
  const isPosition = value => Array.isArray(value)
    && value.length >= 2 && isNumber(value[0]) && isNumber(value[1]);

  if (expectedType === 'Point') return isPosition(geometry.coordinates);
  if (expectedType === 'LineString') {
    return geometry.coordinates.length >= 2 && geometry.coordinates.every(isPosition);
  }
  if (expectedType === 'Polygon') {
    return geometry.coordinates.length > 0 && geometry.coordinates.every(ring =>
      Array.isArray(ring) && ring.length >= 4
      && ring.every(isPosition)
      && ring[0][0] === ring.at(-1)[0]
      && ring[0][1] === ring.at(-1)[1]
    );
  }
  return false;
}

export function validateProject(project) {
  const issues = [];
  if (!project || !Array.isArray(project.features) || !Array.isArray(project.relationships)) {
    return [ISSUE('error', 'PROJECT_SHAPE', 'Invalid project structure', 'The project must contain feature and relationship arrays.')];
  }

  const ids = new Set();
  const byId = new Map();
  for (const feature of project.features) {
    if (!feature?.id || ids.has(feature.id)) {
      issues.push(ISSUE('error', 'DUPLICATE_OR_MISSING_ID', 'Duplicate or missing asset ID', 'Every asset must have a unique, non-empty identifier.', feature?.id || null));
      continue;
    }
    ids.add(feature.id);
    byId.set(feature.id, feature);
    const definition = ASSET_TYPES[feature.type];
    if (!definition) {
      issues.push(ISSUE('error', 'UNKNOWN_ASSET_TYPE', 'Unknown asset type', `Asset type “${feature.type}” is not supported by this application.`, feature.id));
      continue;
    }
    if (!validGeometry(feature.geometry, definition.geometry)) {
      issues.push(ISSUE('error', 'GEOMETRY_MISMATCH', 'Geometry does not match asset type', `${definition.label} must have ${definition.geometry} geometry with valid coordinates.`, feature.id));
    }
    if (!String(feature.properties?.label || '').trim()) {
      issues.push(ISSUE('warning', 'MISSING_LABEL', 'Asset has no name', 'Give this asset a meaningful label for plans and reports.', feature.id));
    }
    if (feature.type === 'cable') {
      const fibres = Number(feature.properties?.attributes?.fiberCount);
      if (!Number.isInteger(fibres) || fibres <= 0) {
        issues.push(ISSUE('error', 'INVALID_FIBRE_COUNT', 'Invalid fibre count', 'An optical cable must have a positive integer fibre count.', feature.id));
      }
    }
    if (feature.type === 'splitter') {
      const ratio = String(feature.properties?.attributes?.splitterRatio || '');
      if (ratio && !/^1:\d+$/.test(ratio)) {
        issues.push(ISSUE('error', 'INVALID_SPLITTER_RATIO', 'Invalid splitter ratio', 'Use a ratio such as 1:4, 1:8, 1:16 or 1:32.', feature.id));
      }
    }
  }

  const relationshipIds = new Set();
  for (const relation of project.relationships) {
    if (!relation?.id || relationshipIds.has(relation.id)) {
      issues.push(ISSUE('error', 'DUPLICATE_RELATIONSHIP_ID', 'Duplicate or missing relationship ID', 'Every relationship must have a unique, non-empty identifier.'));
      continue;
    }
    relationshipIds.add(relation.id);
    if (!RELATIONSHIP_TYPES[relation.kind]) {
      issues.push(ISSUE('error', 'UNKNOWN_RELATIONSHIP', 'Unknown relationship type', `Relationship type “${relation.kind}” is not supported.`));
    }
    if (!byId.has(relation.from) || !byId.has(relation.to)) {
      issues.push(ISSUE('error', 'BROKEN_REFERENCE', 'Relationship references a missing asset', 'Both ends of every relationship must refer to existing assets.'));
    }
    if (relation.from === relation.to) {
      issues.push(ISSUE('warning', 'SELF_RELATIONSHIP', 'Asset relates to itself', 'Review this relationship; self-links are rarely intentional.', relation.from));
    }
    if (relation.kind === 'contains') {
      const host = byId.get(relation.to);
      const contained = byId.get(relation.from);
      if (host?.type !== 'duct' && host?.type !== 'chamber') {
        issues.push(ISSUE('warning', 'CONTAINS_TARGET_TYPE', 'Unusual containment target', 'A “contains” relationship normally points from an asset to a duct or chamber.', relation.from));
      }
      if (contained?.type === 'building' && host?.type === 'duct') {
        issues.push(ISSUE('warning', 'BUILDING_IN_DUCT', 'Building assigned directly to duct', 'Confirm whether a building should instead connect through an access point or drop route.', contained.id));
      }
    }
  }

  // Capacity check: each host may optionally define attributes.capacity, expressed as cable slots.
  const occupancy = new Map();
  for (const relation of project.relationships.filter(item => item.kind === 'contains')) {
    if (!occupancy.has(relation.to)) occupancy.set(relation.to, new Set());
    occupancy.get(relation.to).add(relation.from);
  }
  for (const [hostId, containedIds] of occupancy) {
    const host = byId.get(hostId);
    const capacity = Number(host?.properties?.attributes?.capacity);
    if (Number.isFinite(capacity) && capacity >= 0 && containedIds.size > capacity) {
      issues.push(ISSUE('error', 'CAPACITY_EXCEEDED', 'Infrastructure capacity exceeded', `${containedIds.size} assigned assets exceed the declared capacity of ${capacity}.`, hostId));
    }
  }

  const optical = buildAdjacency(project, { opticalOnly: true });
  for (const feature of project.features) {
    if (feature.type === 'splitter' && !optical.get(feature.id)?.length) {
      issues.push(ISSUE('info', 'UNCONNECTED_SPLITTER', 'Splitter has no optical connections', 'Connect the splitter input and output ports when the optical design is ready.', feature.id));
    }
  }

  const rank = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => rank[a.severity] - rank[b.severity] || a.code.localeCompare(b.code));
}
