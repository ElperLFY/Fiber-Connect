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
