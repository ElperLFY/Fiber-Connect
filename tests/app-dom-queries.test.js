import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

test('le iterazioni su collezioni DOM usano querySelectorAll e non querySelector', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.doesNotMatch(app, /(?<!\$)\$\([^)]*\)\.forEach/);
});
