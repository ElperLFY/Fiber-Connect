import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeature, createProject } from '../src/core/schema.js';
import { buildAssetCsv } from '../src/io/projectIO.js';

test('il CSV mantiene la geometria di sagome edificio e strade', () => {
  const project = createProject('Progetto CSV');
  const footprint = createFeature('building_footprint', {
    type: 'Polygon',
    coordinates: [[
      [13.35, 38.12],
      [13.351, 38.12],
      [13.351, 38.121],
      [13.35, 38.121],
      [13.35, 38.12],
    ]],
  }, {
    label: 'Edificio di prova',
    attributes: { source: 'OpenStreetMap', osmRef: 'way/123' },
  });
  const road = createFeature('road', {
    type: 'LineString',
    coordinates: [[13.36, 38.12], [13.362, 38.122]],
  }, {
    label: 'Via di prova',
    attributes: { roadClass: 'residential', surface: 'asphalt' },
  });
  project.features.push(footprint, road);

  const csv = buildAssetCsv(project);
  assert.ok(csv.includes('geometria_geojson'));
  assert.ok(csv.includes('attributi_json'));
  assert.ok(csv.includes('building_footprint'));
  assert.ok(csv.includes('road'));
  assert.ok(csv.includes('Polygon'));
  assert.ok(csv.includes('LineString'));
  assert.ok(csv.includes('13.3505'));
  assert.ok(csv.includes('38.1205'));
  assert.ok(csv.includes('way/123'));
  assert.ok(csv.includes('asphalt'));
});

 
test('CSV formula-like names are neutralized for spreadsheet applications', async () => {
  const { sanitizeCsvValue } = await import('../src/io/projectIO.js');
  assert.equal(sanitizeCsvValue('=1+1'), "'=1+1");
  assert.equal(sanitizeCsvValue('  +SUM(A1:A2)'), "'  +SUM(A1:A2)");
  assert.equal(sanitizeCsvValue('@HYPERLINK("https://example.test")'), String.fromCharCode(39) + '@HYPERLINK("https://example.test")');
  assert.equal(sanitizeCsvValue('Nome normale'), 'Nome normale');
  assert.equal(sanitizeCsvValue(42), '42');
});

test('exported OSM names cannot inject spreadsheet formulas', () => {
  const project = createProject('OSM');
  project.features.push(createFeature('building_footprint', {
    type: 'Polygon',
    coordinates: [[[13.35, 38.12], [13.351, 38.12], [13.351, 38.121], [13.35, 38.121], [13.35, 38.12]]],
  }, { label: '=HYPERLINK("https://example.test","open")', attributes: { source: 'OpenStreetMap' } }));
  const csv = buildAssetCsv(project);
  assert.ok(csv.includes(String.fromCharCode(39) + '=HYPERLINK'));
});
