import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPalermoOverpassQuery, parseOverpassScenario, loadPalermoCentroScenario } from '../src/scenarios/palermoCentro.js';

test('lo scenario di Palermo interroga edifici e strade nel riquadro configurato', () => {
  const query = buildPalermoOverpassQuery();
  assert.match(query, /way\["building"\]/);
  assert.match(query, /way\["highway"\]/);
  assert.match(query, /38\.1187,13\.3555,38\.1217,13\.3592/);
  assert.match(query, /out tags geom/);
});

test('la conversione OSM crea sagome poligonali e strade lineari', () => {
  const payload = { elements: [
    { type: 'way', id: 100, tags: { building: 'residential', name: 'Edificio di prova', 'building:levels': '3', height: '10', 'addr:street': 'Via di prova', 'addr:housenumber': '4' }, geometry: [
      { lat: 38.12, lon: 13.357 }, { lat: 38.12, lon: 13.358 },
      { lat: 38.121, lon: 13.358 }, { lat: 38.121, lon: 13.357 },
    ] },
    { type: 'way', id: 200, tags: { highway: 'residential', name: 'Via di prova', lanes: '2', surface: 'asphalt', width: '7.5' }, geometry: [
      { lat: 38.12, lon: 13.356 }, { lat: 38.121, lon: 13.357 },
    ] },
  ] };
  const features = parseOverpassScenario(payload);
  assert.equal(features.length, 2);
  const building = features.find(feature => feature.type === 'building_footprint');
  assert.equal(building.geometry.type, 'Polygon');
  assert.deepEqual(building.geometry.coordinates[0][0], building.geometry.coordinates[0].at(-1));
  assert.equal(building.properties.label, 'Edificio di prova');
  assert.equal(building.properties.attributes.levels, 3);
  assert.equal(building.properties.attributes.heightM, 10);
  assert.equal(building.properties.attributes.addressNumber, '4');
  const road = features.find(feature => feature.type === 'road');
  assert.equal(road.geometry.type, 'LineString');
  assert.equal(road.properties.label, 'Via di prova');
  assert.equal(road.properties.attributes.osmRef, 'way/200');
  assert.equal(road.properties.attributes.lanes, 2);
  assert.equal(road.properties.attributes.surface, 'asphalt');
  assert.equal(road.properties.attributes.widthM, 7.5);
});

test('la conversione ignora elementi non validi e geometrie non compatibili', () => {
  const payload = { elements: [
    { type: 'node', id: 1, tags: { highway: 'traffic_signals' }, lat: 38.12, lon: 13.357 },
    { type: 'way', id: 2, tags: { building: 'yes' }, geometry: [{ lat: 38.12, lon: 13.357 }, { lat: 38.12, lon: 13.358 }] },
    { type: 'way', id: 3, tags: { highway: 'residential' }, geometry: [{ lat: 38.12, lon: 13.357 }] },
  ] };
  assert.deepEqual(parseOverpassScenario(payload), []);
});

test('la conversione rifiuta una risposta Overpass malformata', () => {
  assert.throws(() => parseOverpassScenario({}), /non contiene un elenco/);
});

test('il caricamento scenario usa POST e ripiega sul secondo endpoint se il primo fallisce', async () => {
  const calls = [];
  const payload = { elements: [
    { type: 'way', id: 700, tags: { building: 'yes', name: 'Edificio mock' }, geometry: [
      { lat: 38.12, lon: 13.357 }, { lat: 38.12, lon: 13.358 },
      { lat: 38.121, lon: 13.358 }, { lat: 38.121, lon: 13.357 },
    ] },
    { type: 'way', id: 701, tags: { highway: 'residential', name: 'Via mock' }, geometry: [
      { lat: 38.12, lon: 13.356 }, { lat: 38.121, lon: 13.357 },
    ] },
  ] };

  const fetchImpl = async (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) return { ok: false, status: 503 };
    return { ok: true, json: async () => payload };
  };

  const result = await loadPalermoCentroScenario({ fetchImpl });
  assert.equal(calls.length, 2);
  assert.ok(calls[0].url.includes('overpass-api.de'));
  assert.ok(calls[1].url.includes('overpass.private.coffee'));
  assert.equal(calls[1].options.method, 'POST');
  assert.equal(result.source, 'OpenStreetMap');
  assert.deepEqual(result.features.map(feature => feature.type), ['building_footprint', 'road']);
});


test('un timeout su un endpoint Overpass non impedisce il failover sul secondo', async () => {
  const calls = [];
  const payload = { elements: [{
    type: 'way',
    id: 702,
    tags: { building: 'yes', name: 'Edificio dopo timeout' },
    geometry: [
      { lat: 38.12, lon: 13.357 }, { lat: 38.12, lon: 13.358 },
      { lat: 38.121, lon: 13.358 }, { lat: 38.121, lon: 13.357 },
    ],
  }] };
  const fetchImpl = (url, options) => {
    calls.push({ url, options });
    if (calls.length === 1) {
      return new Promise((resolve, reject) => {
        options.signal.addEventListener('abort', () => {
          reject(new DOMException('Request timed out', 'AbortError'));
        }, { once: true });
      });
    }
    return Promise.resolve({ ok: true, json: async () => payload });
  };

  const result = await loadPalermoCentroScenario({ fetchImpl, timeoutMs: 5 });
  assert.equal(calls.length, 2);
  assert.ok(calls[0].options.signal !== calls[1].options.signal);
  assert.equal(result.features.length, 1);
  assert.equal(result.features[0].properties.label, 'Edificio dopo timeout');
});

test('due timeout Overpass sono riportati come timeout, non come annullamento utente', async () => {
  const calls = [];
  const fetchImpl = (url, options) => {
    calls.push({ url, options });
    return new Promise((resolve, reject) => {
      options.signal.addEventListener('abort', () => {
        reject(new DOMException('Request timed out', 'AbortError'));
      }, { once: true });
    });
  };

  await assert.rejects(
    loadPalermoCentroScenario({ fetchImpl, timeoutMs: 5 }),
    error => /Timeout dopo 5 ms/.test(error.message) && !/annullato/i.test(error.message),
  );
  assert.equal(calls.length, 2);
});

test('un annullamento esterno ferma il caricamento senza tentare il secondo endpoint', async () => {
  const controller = new AbortController();
  const calls = [];
  const fetchImpl = (url, options) => {
    calls.push({ url, options });
    controller.abort();
    return new Promise((resolve, reject) => {
      const rejectOnAbort = () => reject(new DOMException('Request aborted', 'AbortError'));
      if (options.signal.aborted) rejectOnAbort();
      else options.signal.addEventListener('abort', rejectOnAbort, { once: true });
    });
  };

  await assert.rejects(
    loadPalermoCentroScenario({ fetchImpl, signal: controller.signal, timeoutMs: 100 }),
    /Caricamento dello scenario annullato/,
  );
  assert.equal(calls.length, 1);
});
