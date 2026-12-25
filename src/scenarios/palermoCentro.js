import { createFeature } from '../core/schema.js';

export const PALERMO_CENTRO_SCENARIO = Object.freeze({
  id: 'palermo-teatro-massimo',
  name: 'Palermo · Teatro Massimo',
  subtitle: 'Piazza Giuseppe Verdi e isolati circostanti',
  center: [13.35712, 38.12016],
  zoom: 17,
  bounds: { south: 38.1187, west: 13.3555, north: 38.1217, east: 13.3592 },
  location: 'Piazza Giuseppe Verdi, Palermo, Italia',
});

const OVERPASS_ENDPOINTS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

export function buildPalermoOverpassQuery(bounds = PALERMO_CENTRO_SCENARIO.bounds) {
  const { south, west, north, east } = bounds;
  const bbox = [south, west, north, east].join(',');
  return [
    '[out:json][timeout:25];',
    '(',
    `way["building"](${bbox});`,
    `way["highway"](${bbox});`,
    ');',
    'out tags geom;',
  ].join('\n');
}

function validWayGeometry(geometry) {
  return Array.isArray(geometry)
    ? geometry.filter(point => Number.isFinite(point?.lat) && Number.isFinite(point?.lon))
      .map(point => [point.lon, point.lat])
    : [];
}

function samePosition(a, b) {
  return Array.isArray(a) && Array.isArray(b) && a[0] === b[0] && a[1] === b[1];
}

function numericTag(value) {
  if (value == null || value === '') return null;
  const parsed = Number.parseFloat(String(value).replace(',', '.'));
  return Number.isFinite(parsed) ? parsed : null;
}

function streetTypeLabel(value) {
  const labels = {
    motorway: 'Autostrada', trunk: 'Strada principale', primary: 'Strada primaria',
    secondary: 'Strada secondaria', tertiary: 'Strada locale', residential: 'Via residenziale',
    living_street: 'Area residenziale', pedestrian: 'Area pedonale', footway: 'Percorso pedonale',
    path: 'Sentiero', cycleway: 'Pista ciclabile', service: 'Strada di servizio',
    unclassified: 'Strada locale',
  };
  return labels[value] || 'Strada';
}

export function parseOverpassScenario(payload) {
  if (!payload || !Array.isArray(payload.elements)) {
    throw new Error('La risposta OpenStreetMap non contiene un elenco di elementi valido.');
  }

  const features = [];
  const seen = new Set();

  for (const element of payload.elements) {
    if (element?.type !== 'way' || !Number.isInteger(element.id) || seen.has(element.id)) continue;
    const tags = element.tags || {};
    const coordinates = validWayGeometry(element.geometry);
    if (coordinates.length < 2) continue;

    const osmRef = `way/${element.id}`;
    const common = {
      status: 'planned',
      notes: 'Geometria cartografica importata da OpenStreetMap; non verificata sul campo. Controllare confini e posizione prima della progettazione esecutiva.',
      attributes: { source: 'OpenStreetMap', osmRef, osmTags: tags },
    };

    if (tags.building && coordinates.length >= 4) {
      if (!samePosition(coordinates[0], coordinates[coordinates.length - 1])) {
        coordinates.push([...coordinates[0]]);
      }
      if (coordinates.length < 4) continue;
      const street = tags['addr:street'] || '';
      const houseNumber = tags['addr:housenumber'] || '';
      const address = [street, houseNumber].filter(Boolean).join(' ');
      const label = tags.name || address || `Edificio OSM · ${element.id}`;
      const attributes = {
        ...common.attributes,
        buildingType: tags.building || '',
        buildingUse: tags['building:use'] || tags.use || tags.amenity || '',
        levels: numericTag(tags['building:levels']),
        heightM: numericTag(tags.height),
        addressStreet: street,
        addressNumber: houseNumber,
        material: tags['building:material'] || tags.material || '',
      };
      features.push(createFeature('building_footprint', {
        type: 'Polygon',
        coordinates: [coordinates],
      }, { ...common, attributes, label }));
      seen.add(element.id);
      continue;
    }

    if (tags.highway) {
      const label = tags.name || `${streetTypeLabel(tags.highway)} · OSM ${element.id}`;
      const attributes = {
        ...common.attributes,
        roadClass: tags.highway || '',
        surface: tags.surface || '',
        lanes: numericTag(tags.lanes),
        maxspeed: tags.maxspeed || '',
        widthM: numericTag(tags.width),
      };
      features.push(createFeature('road', {
        type: 'LineString',
        coordinates,
      }, { ...common, attributes, label }));
      seen.add(element.id);
    }
  }

  return features;
}

const OVERPASS_ATTEMPT_TIMEOUT_MS = 25_000;

export async function loadPalermoCentroScenario({
  fetchImpl = globalThis.fetch,
  signal,
  timeoutMs = OVERPASS_ATTEMPT_TIMEOUT_MS,
  bounds = PALERMO_CENTRO_SCENARIO.bounds,
} = {}) {
  if (typeof fetchImpl !== 'function') {
    throw new Error('Il browser non supporta il caricamento dei dati cartografici.');
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new Error('Il timeout dei server Overpass deve essere un numero positivo.');
  }

  if (!bounds || !['south', 'west', 'north', 'east'].every(key => Number.isFinite(bounds[key]))
      || bounds.south >= bounds.north || bounds.west >= bounds.east) {
    throw new Error('L’area visibile della mappa non ha un riquadro geografico valido.');
  }
  if ((bounds.north - bounds.south) > 0.06 || (bounds.east - bounds.west) > 0.06) {
    throw new Error('L’area visibile è troppo estesa per una singola richiesta Overpass. Ingrandisci la mappa e riprova.');
  }
  const query = buildPalermoOverpassQuery(bounds);
  const errors = [];

  for (const endpoint of OVERPASS_ENDPOINTS) {
    if (signal?.aborted) throw new Error('Caricamento dello scenario annullato.');

    const attemptController = new AbortController();
    let timedOut = false;
    const abortFromCaller = () => attemptController.abort(signal.reason);
    if (signal) {
      signal.addEventListener('abort', abortFromCaller, { once: true });
      if (signal.aborted) abortFromCaller();
    }
    const timeout = setTimeout(() => {
      timedOut = true;
      attemptController.abort();
    }, timeoutMs);

    try {
      const response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8' },
        body: new URLSearchParams({ data: query }),
        signal: attemptController.signal,
      });
      if (!response.ok) throw new Error(`Risposta HTTP ${response.status}`);
      const payload = await response.json();
      const features = parseOverpassScenario(payload);
      if (!features.length) throw new Error('Nessuna sagoma di edificio o strada trovata nell’area selezionata.');
      return {
        features,
        source: 'OpenStreetMap',
        location: 'Area visibile della mappa',
        bounds: { ...bounds },
      };
    } catch (error) {
      if (signal?.aborted) throw new Error('Caricamento dello scenario annullato.');
      errors.push(timedOut
        ? `Timeout dopo ${timeoutMs} ms su ${endpoint}`
        : (error?.message || String(error)));
    } finally {
      clearTimeout(timeout);
      signal?.removeEventListener('abort', abortFromCaller);
    }
  }

  throw new Error(`Impossibile caricare lo scenario di Palermo dai server OpenStreetMap. ${errors.join(' · ')}`);
}
