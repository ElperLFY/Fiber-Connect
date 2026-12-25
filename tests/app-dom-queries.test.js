import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('le iterazioni su collezioni DOM usano querySelectorAll', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');

  assert.equal(app.includes('$$$('), false, 'non deve esistere un helper $$$');
  const requiredCollectionBindings = [
    "$$('.mobile-nav-button').forEach",
    "$$('.asset-button').forEach",
    "$$('[data-draw-type]').forEach",
    "$$('[data-map-mode]').forEach",
    "$$('[data-layer]').forEach",
  ];
  for (const binding of requiredCollectionBindings) {
    assert.ok(app.includes(binding), 'binding mancante o errato: ' + binding);
  }

  const lines = app.split(String.fromCharCode(10));
  const invalidLoops = lines.filter(line =>
    line.includes('querySelector(') && line.includes('.forEach(')
  );
  assert.deepEqual(invalidLoops, [], 'querySelector non può essere usato come collezione');
});

test('gli eventi del menu progetto e dello scenario sono collegati', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes("$('#rename-project-button').addEventListener('click'"));
  assert.ok(app.includes("$('#load-palermo-scenario-button').addEventListener('click'"));
});


test('la barra mobile presenta le cinque sezioni italiane e instrada i tocchi', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const css = await readFile(new URL('../styles/aqua.css', import.meta.url), 'utf8');
  const navStart = html.indexOf('<nav class="mobile-nav"');
  const navEnd = html.indexOf('</nav>', navStart);
  const nav = navStart >= 0 && navEnd >= 0 ? html.slice(navStart, navEnd + 6) : '';
  const labels = nav.split('<small>').slice(1).map(fragment => fragment.split('</small>')[0]);

  assert.deepEqual(labels, ['Mappa', 'Aggiungi', 'Livelli', 'Dettagli', 'Esporta']);
  assert.ok(nav.includes('data-mobile-panel="data"'));
  assert.ok(nav.includes('aria-controls="mobile-export-panel"'));
  assert.ok(app.includes("document.addEventListener('click', event =>"));
  assert.ok(app.includes("event.target?.closest?.('.mobile-nav-button')"));
  const panelFunction = app.slice(app.indexOf('function setMobilePanel'), app.indexOf('const map = new MapController'));
  const selectorLoop = panelFunction.split(String.fromCharCode(10)).find(line => line.includes('.mobile-nav-button') && line.includes('.forEach'));
  assert.ok(selectorLoop?.trim().startsWith("$$("), 'la funzione deve usare querySelectorAll');
  assert.ok(css.includes('.workspace[data-mobile-panel="data"] .left-panel'));
  assert.ok(css.includes('.workspace[data-mobile-panel="data"] .left-panel [data-mobile-section="data"]'));
  assert.ok(css.includes('.mobile-nav{position:relative;z-index:40;'));
  assert.ok(html.includes('lang="it"'));
});
