import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const appJs = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
const mapController = await readFile(new URL('../src/map/MapController.js', import.meta.url), 'utf8');

test('OpenLayers full build loads before the application and assets are cache-busted', () => {
  const vendorScript = indexHtml.indexOf(
    '<script src="https://cdn.jsdelivr.net/npm/ol@10.11.0/dist/ol.js?v=20261225-view-promise-fix-01"></script>',
  );
  const appModule = indexHtml.indexOf(
    '<script type="module" src="./src/app.js?v=20261225-road-crosshair-manual-01"></script>',
  );

  assert.notEqual(vendorScript, -1, 'Expected the pinned OpenLayers full build');
  assert.notEqual(appModule, -1, 'Expected the application entry module');
  assert.ok(vendorScript < appModule, 'OpenLayers must execute before the application module');
  assert.match(appJs, /import\('\.\/map\/MapController\.js\?v=20261225-road-crosshair-manual-01'\)/);
});

test('Map receives Promise<ViewOptions>, allowing its own internal View constructor', () => {
  assert.match(mapController, /view:\s*Promise\.resolve\(\{/);
  assert.match(mapController, /center:\s*transform\(\[13\.35712, 38\.12016\]/);
  assert.match(mapController, /zoom:\s*17/);
  assert.doesNotMatch(mapController, /new View\s*\(/);
  assert.doesNotMatch(mapController, /const View = ol\.View/);
  assert.match(mapController, /const Map = ol\.Map/);
  assert.match(mapController, /import \{ ASSET_TYPES \} from ['"]\.\.\/core\/schema\.js['"];/);
  assert.match(mapController, /import \{ featureStyle \} from ['"]\.\/styles\.js['"];/);
});

test('roads use the fixed map-centre reticle and capture two geographic anchors', () => {
  assert.match(mapController, /const Overlay = ol\.Overlay/);
  assert.match(mapController, /this\.roadAnchorOverlay = new Overlay/);
  assert.match(mapController, /captureRoadAnchor\(\)/);
  assert.match(mapController, /this\.map\.getView\(\)\.getCenter\(\)/);
  assert.match(mapController, /type: 'LineString', coordinates/);
  assert.match(mapController, /transform\(coordinate, 'EPSG:3857', 'EPSG:4326'\)/);
  assert.match(mapController, /distance < 0\.5/);
  assert.match(indexHtml, /id="road-crosshair"/);
  assert.match(indexHtml, /id="road-anchor-button"/);
  assert.doesNotMatch(mapController, /drawOptions\.maxPoints/);
});
