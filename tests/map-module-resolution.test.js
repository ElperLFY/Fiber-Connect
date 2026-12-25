import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const mapController = await readFile(new URL('../src/map/MapController.js', import.meta.url), 'utf8');

test('OpenLayers imports use browser-resolvable ESM CDN URLs', () => {
  const openLayersImports = [...mapController.matchAll(/from\\s+['"](https:\\/\\/[^'"]+)['"]/g)]
    .map(([, specifier]) => specifier)
    .filter(specifier => specifier.includes('/ol@10.11.0/'));

  assert.ok(openLayersImports.length > 0, 'Expected OpenLayers imports in MapController');
  assert.ok(
    openLayersImports.every(specifier => specifier.startsWith('https://esm.sh/ol@10.11.0/')),
    'All OpenLayers imports must use the pinned esm.sh module endpoint',
  );
  assert.doesNotMatch(
    mapController,
    /cdn\\.jsdelivr\\.net\\/npm\\/ol@10\\.11\\.0\\//,
    'Do not load raw OpenLayers npm modules from jsDelivr in native browser ESM',
  );
});
