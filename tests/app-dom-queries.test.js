import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('le iterazioni sulle collezioni DOM usano querySelectorAll', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');

  assert.equal(app.includes('$$$('), false, 'non deve esistere un helper $$$');
  const requiredCollectionBindings = [
    "$$('.mobile-nav-button').forEach",
    "$$('.asset-button').forEach",
    "$$('[data-map-mode]').forEach",
    "$$('[data-layer]').forEach",
  ];
  for (const binding of requiredCollectionBindings) {
    assert.ok(app.includes(binding), 'binding mancante o errato: ' + binding);
  }
  assert.ok(app.includes("delegate('[data-draw-type]', 'click'"), 'gli elementi disegnabili devono usare event delegation');
  assert.ok(app.includes("delegate('[data-map-mode]', 'click'"), 'le modalità mappa devono usare event delegation');
  assert.ok(app.includes("delegate('[data-layer]', 'change'"), 'i livelli devono usare event delegation');

  const lines = app.split(String.fromCharCode(10));
  const invalidLoops = lines.filter(line =>
    line.includes('querySelector(') && line.includes('.forEach(')
  );
  assert.deepEqual(invalidLoops, [], 'querySelector non può essere usato come collezione');
});

test('ogni associazione statica è protetta da bind e punta a un elemento esistente', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const htmlIds = new Set([...html.matchAll(/\bid="([^"]+)"/g)].map(match => match[1]));
  const boundIds = [...app.matchAll(/bind\('#([^']+)'/g)].map(match => match[1]);
  const missingIds = [...new Set(boundIds.filter(id => !htmlIds.has(id)))];

  assert.ok(app.includes('function bind(selector, eventName, handler)'));
  assert.ok(app.includes('if (!element) {'));
  assert.deepEqual(missingIds, [], 'un binding punta a un id che non esiste in index.html');
  assert.equal(/\$\(['"]#[^'"]+['"]\)\.addEventListener/.test(app), false,
    'i listener statici non devono agganciarsi direttamente a un elemento nullable');
  assert.ok(app.lastIndexOf('boot();') > app.indexOf("bind('#add-relationship-button'"),
    'i listener devono essere registrati prima dell’avvio asincrono');
});

test('il caricamento OpenLayers non può impedire la registrazione dei pulsanti', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');

  assert.equal(app.includes("import { MapController } from './map/MapController.js'"), false,
    'MapController non deve essere una dipendenza statica del modulo principale');
  assert.ok(app.includes("await import('./map/MapController.js')"),
    'MapController deve essere caricato in modo dinamico');
  assert.ok(app.includes('catch (error) {'));
  assert.ok(app.includes('state.mapError = error'));
  assert.ok(app.includes('Progetto pronto · Mappa non disponibile'));
  assert.ok(html.includes('<script type="module" src="./src/app.js?v=major-fix-20261225"></script>'));
  assert.ok(app.indexOf("bind('#add-relationship-button'") < app.lastIndexOf('boot();'));
});

test('la barra mobile ha cinque schede e resta disponibile anche senza cartografia', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../styles/aqua.css', import.meta.url), 'utf8');
  const navStart = html.indexOf('<nav class="mobile-nav"');
  const navEnd = html.indexOf('</nav>', navStart);
  const nav = navStart >= 0 && navEnd >= 0 ? html.slice(navStart, navEnd + 6) : '';
  const labels = nav.split('<small>').slice(1).map(fragment => fragment.split('</small>')[0]);
  const panelStart = app.indexOf('function setMobilePanel');
  const panelEnd = app.indexOf('async function initializeMapController', panelStart);
  const panelFunction = app.slice(panelStart, panelEnd);

  assert.deepEqual(labels, ['Mappa', 'Aggiungi', 'Livelli', 'Dettagli', 'Esporta']);
  assert.ok(nav.includes('data-mobile-panel="data"'));
  assert.ok(nav.includes('aria-controls="mobile-export-panel"'));
  assert.ok(app.includes("delegate('.mobile-nav-button[data-mobile-panel]', 'click'"));
  assert.ok(app.includes('function delegate(selector, eventName, handler)'));
  assert.ok(app.includes('event.target?.closest?.(selector)'));
  assert.ok(panelFunction.includes("workspace.dataset.mobilePanel = panel"));
  assert.ok(panelFunction.includes("if (!map) return"));
  assert.ok(css.includes('@media(max-width:900px)'));
  assert.ok(css.includes('.workspace[data-mobile-panel="data"] .left-panel'));
  assert.ok(css.includes('.workspace[data-mobile-panel="data"] .left-panel [data-mobile-section="data"]'));
  assert.ok(css.includes('.mobile-nav{position:relative;z-index:40;'));
  assert.ok(css.includes('pointer-events:auto;touch-action:manipulation'));
  assert.ok(html.includes('lang="it"'));
});

test('un errore di localStorage non blocca il rendering iniziale', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('function getStoredProjectId()'));
  assert.ok(app.includes('function setStoredProjectId(id)'));
  assert.ok(app.includes('try { window.localStorage.getItem(CURRENT_PROJECT_KEY); }'));
  assert.ok(app.includes('try { window.localStorage.setItem(CURRENT_PROJECT_KEY, id); return true; }'));
  assert.equal(app.includes("localStorage.setItem('fiber-connect-current-project'"), false);
  assert.ok(app.includes('renderAll();\n  setStatus(\'Progetto locale pronto'));
  assert.ok(app.includes('mapReady = false;'));
});

test('gli eventi delegati centralizzano gli errori dei controlli ripetuti', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('function invokeHandler(selector, eventName, handler, event, element)'));
  assert.ok(app.includes('function delegate(selector, eventName, handler)'));
  assert.ok(app.includes("delegate('[data-draw-type]', 'click'"));
  assert.ok(app.includes("delegate('[data-map-mode]', 'click'"));
  assert.ok(app.includes("delegate('[data-layer]', 'change'"));
  assert.equal(app.split(String.fromCharCode(10)).filter(line => line.includes('.forEach(') && line.includes('addEventListener')).length, 0);
});
