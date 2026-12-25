import test from 'node:test';
import assert from 'node:assert/strict';
import { buildPalermoOverpassQuery, parseOverpassScenario } from '../src/scenarios/palermoCentro.js';

test('lo scenario di Palermo interroga edifici e strade nel riquadro configurato', () => {
  const query = buildPalermoOverpassQuery();
  assert.match(query, /way\["building"\]/);
  assert.match(query, /way\["highway"\]/);
  assert.match(query, /38\.1187,13\.3555,38\.1217,13\.3592/);
  assert.match(query, /out tags geom/);
});

test('la conversione OSM crea sagome poligonali e strade lineari', () => {
  const payload = { elements: [
    { type: 'way', id: 100, tags: { building: 'yes', name: 'Edificio di prova' }, geometry: [
      { lat: 38.12, lon: 13.357 }, { lat: 38.12, lon: 13.358 },
      { lat: 38.121, lon: 13.358 }, { lat: 38.121, lon: 13.357 },
    ] },
    { type: 'way', id: 200, tags: { highway: 'residential', name: 'Via di prova' }, geometry: [
      { lat: 38.12, lon: 13.356 }, { lat: 38.121, lon: 13.357 },
    ] },
  ] };
  const features = parseOverpassScenario(payload);
  assert.equal(features.length, 2);
  const building = features.find(feature => feature.type === 'building_footprint');
  assert.equal(building.geometry.type, 'Polygon');
  assert.deepEqual(building.geometry.coordinates[0][0], building.geometry.coordinates[0].at(-1));
  assert.equal(building.properties.label, 'Edificio di prova');
  const road = features.find(feature => feature.type === 'road');
  assert.equal(road.geometry.type, 'LineString');
  assert.equal(road.properties.label, 'Via di prova');
  assert.equal(road.properties.attributes.osmRef, 'way/200');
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
