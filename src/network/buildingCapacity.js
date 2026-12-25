const EARTH_RADIUS_M = 6_371_008.8;
const RAD = Math.PI / 180;

function positiveInteger(value) {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
}

function pointOnSegment(point, start, end) {
  const cross = (point[1] - start[1]) * (end[0] - start[0])
    - (point[0] - start[0]) * (end[1] - start[1]);
  if (Math.abs(cross) > 1e-10) return false;
  const lengthSquared = (end[0] - start[0]) ** 2 + (end[1] - start[1]) ** 2;
  if (lengthSquared <= 1e-20) {
    return Math.hypot(point[0] - start[0], point[1] - start[1]) <= 1e-10;
  }
  const dot = (point[0] - start[0]) * (end[0] - start[0])
    + (point[1] - start[1]) * (end[1] - start[1]);
  if (dot < -1e-10) return false;
  return dot <= lengthSquared + 1e-10;
}

function ringContainsPoint(point, ring) {
  if (!Array.isArray(ring) || ring.length < 4) return false;
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index, index += 1) {
    const a = ring[previous];
    const b = ring[index];
    if (!Array.isArray(a) || !Array.isArray(b)) continue;
    if (pointOnSegment(point, a, b)) return true;
    const crosses = (b[1] > point[1]) !== (a[1] > point[1]);
    if (crosses) {
      const intersectionLon = ((a[0] - b[0]) * (point[1] - b[1])) / (a[1] - b[1]) + b[0];
      if (point[0] < intersectionLon) inside = !inside;
    }
  }
  return inside;
}

function polygonsFromGeometry(geometry) {
  if (geometry?.type === 'Polygon') return [geometry.coordinates || []];
  if (geometry?.type === 'MultiPolygon') return geometry.coordinates || [];
  return [];
}

function polygonContainsPoint(point, polygon) {
  const [outer, ...holes] = polygon;
  if (!ringContainsPoint(point, outer)) return false;
  return !holes.some(ring => ringContainsPoint(point, ring));
}

function localMeters(point, coordinate) {
  const latitude = point[1] * RAD;
  return [
    (coordinate[0] - point[0]) * RAD * EARTH_RADIUS_M * Math.cos(latitude),
    (coordinate[1] - point[1]) * RAD * EARTH_RADIUS_M,
  ];
}

function pointToSegmentDistanceMeters(point, start, end) {
  const a = localMeters(point, start);
  const b = localMeters(point, end);
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (!lengthSquared) return Math.hypot(a[0], a[1]);
  const projection = Math.max(0, Math.min(1, -(a[0] * dx + a[1] * dy) / lengthSquared));
  return Math.hypot(a[0] + projection * dx, a[1] + projection * dy);
}

function distanceToPolygonMeters(point, polygon) {
  if (polygonContainsPoint(point, polygon)) return 0;
  let minimum = Infinity;
  for (const ring of polygon) {
    if (!Array.isArray(ring)) continue;
    for (let index = 1; index < ring.length; index += 1) {
      const distance = pointToSegmentDistanceMeters(point, ring[index - 1], ring[index]);
      if (distance < minimum) minimum = distance;
    }
  }
  return minimum;
}

function approximatePolygonArea(polygon) {
  const ring = polygon?.[0];
  if (!Array.isArray(ring) || ring.length < 4) return Infinity;
  const latitude = ring.reduce((sum, point) => sum + Number(point[1] || 0), 0) / ring.length * RAD;
  const scaleX = EARTH_RADIUS_M * Math.cos(latitude) * RAD;
  const scaleY = EARTH_RADIUS_M * RAD;
  let twiceArea = 0;
  for (let index = 0; index < ring.length - 1; index += 1) {
    const a = ring[index];
    const b = ring[index + 1];
    twiceArea += (a[0] * scaleX) * (b[1] * scaleY) - (b[0] * scaleX) * (a[1] * scaleY);
  }
  return Math.abs(twiceArea) / 2;
}

/**
 * Associates a PTE with a building footprint.
 * Exact containment wins; otherwise the nearest footprint is accepted only
 * within maxDistanceM to accommodate PTEs drawn on an exterior wall.
 */
export function findBuildingForPte(project, pte, { maxDistanceM = 15 } = {}) {
  const point = pte?.geometry?.type === 'Point' ? pte.geometry.coordinates : null;
  if (pte?.type !== 'pte' || !Array.isArray(point) || point.length < 2
      || !point.every(Number.isFinite)) return null;

  const candidates = [];
  for (const building of project?.features || []) {
    if (building.type !== 'building_footprint') continue;
    const polygons = polygonsFromGeometry(building.geometry);
    if (!polygons.length) continue;
    let contains = false;
    let distanceM = Infinity;
    let areaM2 = Infinity;
    for (const polygon of polygons) {
      if (polygonContainsPoint(point, polygon)) contains = true;
      distanceM = Math.min(distanceM, distanceToPolygonMeters(point, polygon));
      areaM2 = Math.min(areaM2, approximatePolygonArea(polygon));
    }
    candidates.push({ building, contains, distanceM, areaM2 });
  }

  const contained = candidates.filter(item => item.contains)
    .sort((a, b) => a.areaM2 - b.areaM2);
  if (contained.length) {
    const selected = contained[0];
    return {
      building: selected.building,
      method: 'inside',
      distanceM: 0,
      overlappingCandidates: contained.length,
    };
  }

  const nearby = candidates.filter(item => item.distanceM <= maxDistanceM)
    .sort((a, b) => a.distanceM - b.distanceM || a.areaM2 - b.areaM2);
  if (!nearby.length) return null;
  return {
    building: nearby[0].building,
    method: 'near',
    distanceM: Math.round(nearby[0].distanceM * 10) / 10,
    overlappingCandidates: nearby.length,
  };
}

export function estimateBuildingUnits(building) {
  if (building?.type !== 'building_footprint') return null;
  const attributes = building.properties?.attributes || {};
  const declaredUnits = positiveInteger(attributes.residentialUnits);
  const levels = positiveInteger(attributes.levels);
  const unitsPerFloor = positiveInteger(attributes.unitsPerFloor);
  const source = attributes.unitEstimateSource || 'manual';

  if (declaredUnits) {
    return { unitCount: declaredUnits, levels, unitsPerFloor, source, method: 'declared-total' };
  }
  if (levels && unitsPerFloor) {
    return {
      unitCount: levels * unitsPerFloor,
      levels,
      unitsPerFloor,
      source,
      method: 'floors-times-units',
    };
  }
  return null;
}

function randomInteger(random, minimum, maximum) {
  const sample = Number(random());
  const normalized = Number.isFinite(sample) ? Math.min(0.999999999, Math.max(0, sample)) : 0.5;
  return minimum + Math.floor(normalized * (maximum - minimum + 1));
}

/**
 * Returns synthetic values for a building. Existing OSM floor counts are
 * preserved; missing floors and units-per-floor are generated in stated ranges.
 */
export function randomizeBuildingUnits(building, {
  random = Math.random,
  minimumFloors = 1,
  maximumFloors = 8,
  minimumUnitsPerFloor = 1,
  maximumUnitsPerFloor = 6,
} = {}) {
  if (building?.type !== 'building_footprint') return null;
  const attributes = building.properties?.attributes || {};
  const knownFloors = positiveInteger(attributes.levels);
  const levels = knownFloors || randomInteger(random, minimumFloors, maximumFloors);
  const unitsPerFloor = randomInteger(random, minimumUnitsPerFloor, maximumUnitsPerFloor);
  return {
    levels,
    unitsPerFloor,
    residentialUnits: null,
    unitEstimateSource: 'random',
    unitCount: levels * unitsPerFloor,
  };
}

export function assessPteCapacity(project, pte, options) {
  const match = findBuildingForPte(project, pte, options);
  if (!match) return { status: 'no-building' };
  const estimate = estimateBuildingUnits(match.building);
  if (!estimate) return { status: 'missing-unit-data', ...match };
  const currentPorts = positiveInteger(pte?.properties?.attributes?.portCount) || 0;
  const requiredPorts = estimate.unitCount;
  return {
    status: currentPorts >= requiredPorts ? 'adequate' : 'insufficient',
    ...match,
    ...estimate,
    currentPorts,
    requiredPorts,
    shortfall: Math.max(0, requiredPorts - currentPorts),
    sparePorts: Math.max(0, currentPorts - requiredPorts),
    pointToPointFibreEquivalents: requiredPorts,
  };
}
