import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const indexHtml = await readFile(new URL('../index.html', import.meta.url), 'utf8');
const appJs = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
const mapController = await readFile(new URL('../src/map/MapController.js', import.meta.url), 'utf8');
const building3DController = await readFile(new URL('../src/map/Building3DController.js', import.meta.url), 'utf8');

test('OpenLayers full build loads before the application and assets are cache-busted', () => {
  const vendorScript = indexHtml.indexOf(
    '<script src="https://cdn.jsdelivr.net/npm/ol@10.11.0/dist/ol.js?v=20261225-view-promise-fix-01"></script>',
  );
  const appModule = indexHtml.indexOf(
    '<script type="module" src="./src/app.js?v=20261226-touch-controls-02"></script>',
  );

  assert.notEqual(vendorScript, -1, 'Expected the pinned OpenLayers full build');
  assert.notEqual(appModule, -1, 'Expected the application entry module');
  assert.ok(vendorScript < appModule, 'OpenLayers must execute before the application module');
  assert.match(appJs, /import\('\.\/map\/MapController\.js\?v=20261225-ftth-emulator-03'\)/);
});

test('the 3D building editor uses the documented Three.js module and addon import map', () => {
  assert.match(indexHtml, /type="importmap"/);
  assert.match(indexHtml, /three@0\.188\.0\/build\/three\.module\.js/);
  assert.match(indexHtml, /three@0\.188\.0\/examples\/jsm\//);
  assert.match(indexHtml, /id="building-3d-canvas"/);
  assert.match(indexHtml, /id="building-3d-open-button"/);
  assert.match(appJs, /deriveBuilding3DProfile/);
  assert.match(appJs, /Building3DController\.js\?v=20261226-touch-controls-03/);
  assert.match(building3DController, /touchOrbit\.js\?v=20261226-touch-controls-03/);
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

test('roads collect continuous map-centre vertices and finish as one LineString', () => {
  assert.match(mapController, /this\.map\.on\('click'/);
  assert.match(mapController, /getCoordinateFromPixel\(\[size\[0\] \/ 2, size\[1\] \/ 2\]\)/);
  assert.match(mapController, /addRoadVertex\(centerCoordinate\)/);
  assert.match(mapController, /this\.roadCoordinates\.push\(point\)/);
  assert.match(mapController, /this\.roadDraftFeature\.getGeometry\(\)\.setCoordinates\(this\.roadCoordinates\)/);
  assert.match(mapController, /getRoadVertexCount\(\)/);
  assert.match(mapController, /this\.roadCoordinates\.length < 2/);
  assert.match(mapController, /type: 'LineString', coordinates/);
  assert.match(mapController, /onRoadPoint\?\.\(this\.roadCoordinates\.length\)/);
  assert.match(indexHtml, /id="road-crosshair"/);
  assert.doesNotMatch(indexHtml, /road-anchor-button/);
  assert.doesNotMatch(mapController, /captureRoadAnchor/);
});


test('the optical cable draw interaction can remove only its last in-progress vertex', () => {
  assert.match(mapController, /undoLastCablePoint\(\)/);
  assert.match(mapController, /this\.activeDrawingType !== 'cable'/);
  assert.match(mapController, /this\.activeDraw\.removeLastPoint\(\)/);
});

test('snap includes cables, ducts and chambers for points and line vertices', () => {
  assert.match(mapController, /const Snap = ol\.interaction\.Snap/);
  assert.match(mapController, /this\.cableSnapSource = new VectorSource\(\)/);
  assert.match(mapController, /new Set\(\['cable', 'duct', 'chamber'\]\)/);
  assert.match(mapController, /geometry\.clone\(\)/);
  assert.match(mapController, /pixelTolerance: 18/);
  assert.match(mapController, /vertex: true/);
  assert.match(mapController, /edge: true/);
  assert.match(mapController, /this\.map\.addInteraction\(this\.snapInteraction\)/);
  assert.match(mapController, /this\.syncCableSnapSource\(\)/);
  assert.ok(
    mapController.indexOf('this.map.addInteraction(interaction)') < mapController.indexOf('this.map.addInteraction(this.snapInteraction)'),
    'Snap must be added after Draw to adjust its pointer coordinates first',
  );
});

 
test('the editor exposes OpenLayers Modify with separate geometry undo and redo history', async () => {
  const mapController = await readFile(new URL('../src/map/MapController.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(mapController, /const Modify = ol\.interaction\.Modify/);
  assert.match(mapController, /new Modify\(/);
  assert.match(mapController, /geometryHistory = \[\]/);
  assert.match(mapController, /undoGeometry\(\)/);
  assert.match(mapController, /redoGeometry\(\)/);
  assert.match(mapController, /getCurrentExtent4326\(\)/);
  assert.match(html, /id="modify-geometry-button"/);
  assert.match(html, /id="undo-edit-button"/);
  assert.match(html, /id="redo-edit-button"/);
});

test('snap targets include cables, ducts and chambers, and hidden layers are not selectable', async () => {
  const mapController = await readFile(new URL('../src/map/MapController.js', import.meta.url), 'utf8');
  assert.match(mapController, /new Set\(\['cable', 'duct', 'chamber'\]\)/);
  assert.match(mapController, /feature\.get\('hiddenByLayer'\) \? null/);
  assert.match(mapController, /filter: feature => !feature\.get\('hiddenByLayer'\)/);
});
