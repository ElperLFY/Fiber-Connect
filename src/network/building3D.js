import { findBuildingForPte } from './buildingCapacity.js';

const EARTH_METERS_PER_DEGREE = 111_320;
const positiveInteger = value => Number.isInteger(Number(value)) && Number(value) > 0
  ? Math.min(80, Number(value))
  : null;

function localPoint(coordinate, origin) {
  const latitudeScale = Math.cos(origin[1] * Math.PI / 180);
  return {
    x: (coordinate[0] - origin[0]) * EARTH_METERS_PER_DEGREE * latitudeScale,
    z: (coordinate[1] - origin[1]) * EARTH_METERS_PER_DEGREE,
  };
}

function geographicPoint(local, origin) {
  const latitudeScale = Math.cos(origin[1] * Math.PI / 180) || 1;
  return [
    origin[0] + local.x / (EARTH_METERS_PER_DEGREE * latitudeScale),
    origin[1] + local.z / EARTH_METERS_PER_DEGREE,
  ];
}

function polygonCentroid(points) {
  let twiceArea = 0;
  let x = 0;
  let z = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = points[index];
    const next = points[(index + 1) % points.length];
    const cross = current.x * next.z - next.x * current.z;
    twiceArea += cross;
    x += (current.x + next.x) * cross;
    z += (current.z + next.z) * cross;
  }
  if (Math.abs(twiceArea) < 1e-8) {
    return points.reduce((sum, point) => ({ x: sum.x + point.x / points.length, z: sum.z + point.z / points.length }), { x: 0, z: 0 });
  }
  return { x: x / (3 * twiceArea), z: z / (3 * twiceArea) };
}

function closestPointOnBoundary(point, ring) {
  let closest = null;
  let minimum = Infinity;
  for (let index = 0; index < ring.length; index += 1) {
    const start = ring[index];
    const end = ring[(index + 1) % ring.length];
    const dx = end.x - start.x;
    const dz = end.z - start.z;
    const lengthSquared = dx * dx + dz * dz;
    const t = lengthSquared
      ? Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.z - start.z) * dz) / lengthSquared))
      : 0;
    const candidate = { x: start.x + t * dx, z: start.z + t * dz };
    const distance = Math.hypot(candidate.x - point.x, candidate.z - point.z);
    if (distance < minimum) {
      minimum = distance;
      closest = candidate;
    }
  }
  return closest;
}

function cleanRing(coordinates) {
  if (!Array.isArray(coordinates)) return [];
  const points = coordinates.filter(point => Array.isArray(point)
    && Number.isFinite(point[0]) && Number.isFinite(point[1]));
  if (points.length > 1) {
    const first = points[0];
    const last = points[points.length - 1];
    if (first[0] === last[0] && first[1] === last[1]) points.pop();
  }
  return points.length >= 3 ? points : [];
}

/**
 * Converts a 2D building footprint and its declared levels/height into a local
 * metric model suitable for the 3D editor. Missing height is estimated at 3 m
 * per floor and is explicitly flagged in the returned profile.
 */
export function deriveBuilding3DProfile(building) {
  if (building?.type !== 'building_footprint' || building.geometry?.type !== 'Polygon') {
    throw new Error('Seleziona una Sagoma edificio con geometria poligonale.');
  }
  const rings = building.geometry.coordinates || [];
  const geographicOuter = cleanRing(rings[0]);
  if (geographicOuter.length < 3) throw new Error('La sagoma edificio non contiene un perimetro valido.');

  const origin = [
    geographicOuter.reduce((sum, point) => sum + point[0], 0) / geographicOuter.length,
    geographicOuter.reduce((sum, point) => sum + point[1], 0) / geographicOuter.length,
  ];
  const outer = geographicOuter.map(point => localPoint(point, origin));
  const holes = rings.slice(1).map(cleanRing).filter(ring => ring.length >= 3)
    .map(ring => ring.map(point => localPoint(point, origin)));
  const anchorLocal = polygonCentroid(outer);
  const xValues = outer.map(point => point.x);
  const zValues = outer.map(point => point.z);
  const widthM = Math.max(...xValues) - Math.min(...xValues);
  const depthM = Math.max(...zValues) - Math.min(...zValues);
  const heightDeclared = Number(building.properties?.attributes?.heightM);
  const heightAvailable = Number.isFinite(heightDeclared) && heightDeclared > 0;
  let levels = positiveInteger(building.properties?.attributes?.levels);
  let heightM = heightAvailable ? heightDeclared : null;
  let estimatedLevels = false;
  let estimatedHeight = false;

  if (!levels && heightAvailable) {
    levels = Math.max(1, Math.min(80, Math.round(heightM / 3)));
    estimatedLevels = true;
  }
  if (!levels) throw new Error('La sagoma non ha piani né altezza. Inserisci almeno il numero di piani nelle proprietà dell’edificio.');
  if (!heightAvailable) {
    heightM = levels * 3;
    estimatedHeight = true;
  }
  const floorHeightM = heightM / levels;
  if (!Number.isFinite(floorHeightM) || floorHeightM < 1.8 || floorHeightM > 8) {
    throw new Error('Altezza media del piano non plausibile. Controlla altezza totale e numero di piani dell’edificio.');
  }

  return {
    buildingId: building.id,
    buildingLabel: building.properties?.label || 'Edificio',
    origin,
    outer,
    holes,
    anchorLocal,
    widthM,
    depthM,
    anchorCoordinates: geographicPoint(anchorLocal, origin),
    levels,
    heightM,
    floorHeightM,
    estimatedLevels,
    estimatedHeight,
  };
}

/**
 * Projects a vertical riser into a useful 2D LineString: preferably from the
 * nearest PTE associated with this footprint to the riser shaft; otherwise
 * from the nearest facade point to the shaft. Its vertical Z profile remains
 * separately stored in cable attributes.
 */
export function createBuildingPlanProjection(project, building, profile = deriveBuilding3DProfile(building)) {
  const associatedPtes = (project?.features || [])
    .filter(feature => feature.type === 'pte')
    .map(pte => {
      const match = findBuildingForPte(project, pte, { maxDistanceM: 15 });
      if (match?.building?.id !== building.id) return null;
      const distance = Math.hypot(
        (pte.geometry.coordinates[0] - profile.anchorCoordinates[0])
          * EARTH_METERS_PER_DEGREE * Math.cos(profile.origin[1] * Math.PI / 180),
        (pte.geometry.coordinates[1] - profile.anchorCoordinates[1]) * EARTH_METERS_PER_DEGREE,
      );
      return { pte, distance };
    })
    .filter(Boolean)
    .sort((a, b) => a.distance - b.distance);

  let start = associatedPtes[0]?.pte.geometry.coordinates;
  if (!start) {
    const boundary = closestPointOnBoundary(profile.anchorLocal, profile.outer);
    start = geographicPoint(boundary || profile.anchorLocal, profile.origin);
  }
  let end = profile.anchorCoordinates;
  const distance = Math.hypot(
    (start[0] - end[0]) * EARTH_METERS_PER_DEGREE * Math.cos(profile.origin[1] * Math.PI / 180),
    (start[1] - end[1]) * EARTH_METERS_PER_DEGREE,
  );
  if (distance < 0.15) {
    const boundary = closestPointOnBoundary(profile.anchorLocal, profile.outer);
    start = geographicPoint(boundary || { x: profile.anchorLocal.x - 0.5, z: profile.anchorLocal.z }, profile.origin);
  }
  return { type: 'LineString', coordinates: [start, end] };
}

export function createVerticalProfileMetadata(profile, topFloor) {
  const lastFloor = Math.max(0, Math.min(profile.levels - 1, Math.floor(Number(topFloor) || 0)));
  return {
    schemaVersion: 1,
    buildingId: profile.buildingId,
    buildingLabel: profile.buildingLabel,
    floorCount: profile.levels,
    buildingHeightM: profile.heightM,
    floorHeightM: profile.floorHeightM,
    verticalLengthM: Number((lastFloor * profile.floorHeightM).toFixed(3)),
    heightEstimated: profile.estimatedHeight,
    levelsEstimated: profile.estimatedLevels,
    anchorCoordinates: [...profile.anchorCoordinates],
    floorStops: Array.from({ length: lastFloor + 1 }, (_, floor) => ({
      floor,
      elevationM: Number((floor * profile.floorHeightM).toFixed(3)),
    })),
    projection: 'planimetric-2d-line-plus-vertical-profile',
  };
}
