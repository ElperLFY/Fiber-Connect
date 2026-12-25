import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const mapController = await readFile(new URL('../src/map/MapController.js', import.meta.url), 'utf8');

test('OpenLayers is loaded once as a pinned full build before application modules', () => {
  const vendorScript = indexHtml.indexOf(
    '<script src="https://cdn.jsdelivr.net/npm/ol@10.11.0/dist/ol.js"></script>',
  );
  const appModule = indexHtml.indexOf('<script type="module" src="./src/app.js');

  assert.notEqual(vendorScript, -1, 'Expected the pinned OpenLayers full build');
  assert.notEqual(appModule, -1, 'Expected the application entry module');
  assert.ok(vendorScript < appModule, 'OpenLayers must execute before the application module');
});

test('MapController uses one OpenLayers runtime and keeps its local dependencies', () => {
  assert.match(mapController, /import \{ ASSET_TYPES \} from ['"]\.\.\/core\/schema\.js['"];/);
  assert.match(mapController, /import \{ featureStyle \} from ['"]\.\/styles\.js['"];/);
  assert.match(mapController, /const ol = globalThis\.ol;/);
  assert.match(mapController, /const Map = ol\.Map;/);
  assert.match(mapController, /const View = ol\.View;/);
  assert.match(mapController, /const TileLayer = ol\.layer\.Tile;/);
  assert.match(mapController, /const VectorLayer = ol\.layer\.Vector;/);
  assert.doesNotMatch(mapController, /from\s+['"]https:\/\/[^'"]*\/ol@/);
  assert.doesNotMatch(mapController, /esm\.sh/);
});
