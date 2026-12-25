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
    '<script type="module" src="./src/app.js?v=20261225-road-ab-overlay-cleanup-01"></script>',
  );

  assert.notEqual(vendorScript, -1, 'Expected the pinned OpenLayers full build');
  assert.notEqual(appModule, -1, 'Expected the application entry module');
  assert.ok(vendorScript < appModule, 'OpenLayers must execute before the application module');
  assert.match(appJs, /import\('\.\/map\/MapController\.js\?v=20261225-road-ab-overlay-cleanup-01'\)/);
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

test('manual roads are limited to two points and cannot enter freehand mode', () => {
  assert.match(mapController, /freehand:\s*false/);
  assert.match(mapController, /if \(type === 'road'\) \{\s*drawOptions\.minPoints = 2;\s*drawOptions\.maxPoints = 2;\s*\}/);
  assert.match(mapController, /new Draw\(drawOptions\)/);
  assert.doesNotMatch(mapController, /maxPoints\s*:\s*2/);
});
