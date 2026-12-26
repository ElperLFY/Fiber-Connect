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

  const events = await readFile(new URL('../src/ui/events.js', import.meta.url), 'utf8');
  assert.ok(app.includes("import { createEventBindings } from './ui/events.js'"));
  assert.ok(app.includes('createEventBindings({'));
  assert.ok(events.includes('function bind(selector, eventName, handler)'));
  assert.ok(events.includes('if (!element) {'));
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
  assert.ok(app.includes("await import('./map/MapController.js?v=20261225-ftth-emulator-03')"),
    'MapController deve essere caricato in modo dinamico e con cache-busting');
  assert.ok(app.includes('catch (error) {'));
  assert.ok(app.includes('state.mapError = error'));
  assert.ok(app.includes('Progetto pronto · Mappa non disponibile'));
  assert.ok(html.includes('<script type="module" src="./src/app.js?v=20261226-touch-controls-02"></script>'));
  const inspector = await readFile(new URL('../src/ui/inspector.js', import.meta.url), 'utf8');
  assert.ok(inspector.includes("{ value: 'feeder', label: 'Primario (feeder)' }"),
    'la categoria feeder deve essere nominata esplicitamente nel selettore del cavo');
  assert.ok(app.indexOf("bind('#add-relationship-button'") < app.lastIndexOf('boot();'));
});

test('the map workspace exposes a separate 3D building camera and floor-by-floor cable workflow', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const controller = await readFile(new URL('../src/map/Building3DController.js', import.meta.url), 'utf8');
  assert.ok(html.includes('id="building-3d-workspace"'));
  assert.ok(html.includes('id="building-3d-panel-close-button"'));
  assert.ok(html.includes('id="building-3d-heading-hide-button"'));
  assert.ok(html.includes('id="building-3d-camera-hint-close-button"'));
  assert.ok(html.includes('id="building-3d-show-panel-button"'));
  assert.ok(html.includes('id="building-3d-close-button"'));
  assert.ok(html.includes('id="building-3d-add-floor-button"'));
  assert.ok(html.includes('id="building-3d-save-cable-button"'));
  assert.ok(app.includes('createVerticalProfileMetadata'));
  assert.ok(app.includes('createBuildingPlanProjection'));
  assert.ok(app.includes('verticalProfile3D'));
  assert.ok(app.includes('building3DController.setReachedFloor(nextFloor)'));
  assert.ok(controller.includes('OrbitControls'));
  assert.ok(controller.includes('bindInvertedTouchOrbit'));
  assert.ok(controller.includes('ExtrudeGeometry'));
  const touchOrbit = await readFile(new URL('../src/map/touchOrbit.js', import.meta.url), 'utf8');
  assert.ok(touchOrbit.includes("event.pointerType !== 'touch'"));
  assert.ok(touchOrbit.includes('const reflectedPageX = startX - (event.pageX - startX)'));
  assert.ok(touchOrbit.includes('touchStartX.size !== 1'));
  assert.ok(app.includes("setBuilding3DWindow('#building-3d-panel', '#building-3d-show-panel-button', false)"));
  assert.ok(app.includes("setBuilding3DWindow('#building-3d-panel', '#building-3d-show-panel-button', true)"));
  assert.ok(controller.includes('setReachedFloor(floor)'));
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
  const events = await readFile(new URL('../src/ui/events.js', import.meta.url), 'utf8');
  assert.ok(events.includes('function delegate(selector, eventName, handler)'));
  assert.ok(events.includes('event.target?.closest?.(selector)'));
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
  assert.ok(app.includes('try { return window.localStorage.getItem(CURRENT_PROJECT_KEY); }'));
  assert.ok(app.includes('try { window.localStorage.setItem(CURRENT_PROJECT_KEY, id); return true; }'));
  assert.equal(app.includes("localStorage.setItem('fiber-connect-current-project'"), false);
  assert.ok(app.includes('renderAll();\n  setStatus(\'Progetto locale pronto'));
  assert.ok(app.includes('mapReady = false;'));
});

test('gli eventi delegati centralizzano gli errori dei controlli ripetuti', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const events = await readFile(new URL('../src/ui/events.js', import.meta.url), 'utf8');
  assert.ok(events.includes('function invoke(selector, eventName, handler, event, element)'));
  assert.ok(events.includes('function delegate(selector, eventName, handler)'));
  assert.ok(app.includes("delegate('[data-draw-type]', 'click'"));
  assert.ok(app.includes("delegate('[data-map-mode]', 'click'"));
  assert.ok(app.includes("delegate('[data-layer]', 'change'"));
  assert.equal(app.split(String.fromCharCode(10)).filter(line => line.includes('.forEach(') && line.includes('addEventListener')).length, 0);
});


test('bind registra i click, ignora controlli mancanti e segnala gli errori', async () => {
  const { createEventBindings } = await import('../src/ui/events.js');
  const handlers = new Map();
  const button = {
    addEventListener(type, handler) { handlers.set(type, handler); },
  };
  const errors = [];
  const missing = [];
  const root = {
    querySelector(selector) { return selector === '#ok' ? button : null; },
    addEventListener() {},
  };
  const bindings = createEventBindings({
    root,
    onMissing: (selector, eventName) => missing.push([selector, eventName]),
    onError: (error, context) => errors.push([error.message, context.selector, context.eventName]),
  });

  let clicked = false;
  assert.equal(bindings.bind('#ok', 'click', (_event, target) => { clicked = target === button; }), true);
  handlers.get('click')({ type: 'click', target: button });
  assert.equal(clicked, true);

  assert.equal(bindings.bind('#missing', 'click', () => {}), false);
  assert.deepEqual(missing, [['#missing', 'click']]);

  bindings.bind('#ok', 'click', () => { throw new Error('handler failure'); });
  handlers.get('click')({ type: 'click', target: button });
  assert.deepEqual(errors, [['handler failure', '#ok', 'click']]);
});

test('bind intercetta anche gli errori asincroni dei gestori', async () => {
  const { createEventBindings } = await import('../src/ui/events.js');
  let clickHandler;
  const errors = [];
  const button = { addEventListener(_type, handler) { clickHandler = handler; } };
  const root = { querySelector: () => button, addEventListener() {} };
  const { bind } = createEventBindings({
    root,
    onError: (error, context) => errors.push([error.message, context.selector]),
  });

  bind('#async', 'click', async () => { throw new Error('async failure'); });
  clickHandler({ type: 'click', target: button });
  await new Promise(resolve => setImmediate(resolve));
  assert.deepEqual(errors, [['async failure', '#async']]);
});

test('delegate raggiunge il pulsante anche quando il click parte da un figlio', async () => {
  const { createEventBindings } = await import('../src/ui/events.js');
  const listeners = new Map();
  const root = {
    querySelector: () => null,
    addEventListener(type, handler) { listeners.set(type, handler); },
  };
  const button = { dataset: { mobilePanel: 'assets' } };
  const icon = {
    closest(selector) { return selector === '.mobile-nav-button' ? button : null; },
  };
  const errors = [];
  const { delegate } = createEventBindings({
    root,
    onError: error => errors.push(error.message),
  });

  let selected = null;
  delegate('.mobile-nav-button', 'click', (_event, element) => { selected = element.dataset.mobilePanel; });
  listeners.get('click')({ type: 'click', target: icon });
  assert.equal(selected, 'assets');

  selected = null;
  listeners.get('click')({ type: 'click', target: { closest: () => null } });
  assert.equal(selected, null);
  assert.deepEqual(errors, []);
});

test('la mappa vuota non mostra più un riquadro centrale che blocca l’area di lavoro', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const mainCss = await readFile(new URL('../styles/main.css', import.meta.url), 'utf8');
  const aquaCss = await readFile(new URL('../styles/aqua.css', import.meta.url), 'utf8');

  assert.equal(html.includes('empty-map-hint'), false);
  assert.equal(app.includes('empty-map-hint'), false);
  assert.equal(app.includes('updateEmptyHint'), false);
  assert.equal(mainCss.includes('.empty-map-hint'), false);
  assert.equal(aquaCss.includes('.empty-map-hint'), false);
});

test('le strade si disegnano con tap continui e un solo comando finale con conteggio', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const mainCss = await readFile(new URL('../styles/main.css', import.meta.url), 'utf8');

  assert.ok(html.includes('id="road-crosshair"'));
  assert.ok(html.includes('id="finish-draw-button"'));
  assert.equal(html.includes('road-anchor-button'), false);
  assert.ok(app.includes("map.getRoadVertexCount() < 2"));
  assert.ok(app.includes("$('#finish-draw-button').textContent = `Termina (${count})`"));
  assert.ok(app.includes('tocca la mappa per aggiungerlo'));
  assert.ok(app.includes('un’unica strada continua'));
  assert.ok(mainCss.includes('.road-crosshair{'));
  assert.ok(mainCss.includes('.road-vertex-marker{'));
});


test('la UI include il mission HUD, il manuale, il PCN e gli indicatori di lunghezza', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const schema = await readFile(new URL('../src/core/schema.js', import.meta.url), 'utf8');
  const manual = await readFile(new URL('../docs/manuale-utente.md', import.meta.url), 'utf8');
  const challenge = await readFile(new URL('../src/network/challenge.js', import.meta.url), 'utf8');

  assert.ok(html.includes('id="open-challenge-button"'));
  assert.ok(html.includes('id="challenge-score-display"'));
  assert.ok(html.includes('id="road-km-display"'));
  assert.ok(html.includes('id="cable-km-display"'));
  assert.ok(html.includes('data-draw-type="pcn"'));
  assert.ok(html.includes('docs/manuale-utente.md'));
  assert.ok(app.includes('function startFtthChallenge()'));
  assert.ok(app.includes('function updateChallengeScore()'));
  assert.ok(challenge.includes('Errore corretto'));
  assert.ok(schema.includes("pcn: { label: 'PCN"));
  assert.ok(manual.includes('## 7. Esercitazione FTTH, punteggio e chilometraggi'));
  assert.ok(manual.includes('Derivazione utente'));
});


test('the FTTH HUD exposes signed score changes, a positive/negative history and operational hints', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const challenge = await readFile(new URL('../src/network/challenge.js', import.meta.url), 'utf8');
  const mainCss = await readFile(new URL('../styles/main.css', import.meta.url), 'utf8');
  const aquaCss = await readFile(new URL('../styles/aqua.css', import.meta.url), 'utf8');

  assert.ok(html.includes('id="challenge-score-feedback"'));
  assert.ok(html.includes('id="challenge-last-delta"'));
  assert.ok(html.includes('id="challenge-last-title"'));
  assert.ok(html.includes('id="challenge-hint-button"'));
  assert.ok(html.includes('id="challenge-hud-hint-text"'));
  assert.ok(app.includes("import { evaluateChallenge, getChallengeHints, measureProject, updateChallengeRating }"));
  assert.ok(app.includes("latest.delta > 0 ? '+' : '-'"));
  assert.ok(app.includes("event.delta > 0 ? '+' : '-'"));
  assert.ok(challenge.includes('manualCompliancePoints'));
  assert.ok(app.includes("bind('#challenge-hint-button', 'click', openChallengeModal)"));
  assert.ok(app.includes('SUGGERIMENTI OPERATIVI'));
  assert.ok(challenge.includes('MANUAL_SEQUENCE'));
  assert.ok(challenge.includes('function getChallengeHints(project)'));
  assert.ok(mainCss.includes('.network-hud-feedback.positive'));
  assert.ok(mainCss.includes('.network-hud-feedback.negative'));
  assert.ok(mainCss.includes('.challenge-hint.correction'));
  assert.ok(aquaCss.includes('.network-hud-feedback.positive'));
});


test('il banner di disegno offre Indietro soltanto per il cavo ottico', async () => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.ok(html.includes('id="undo-cable-point-button"'));
  assert.ok(html.includes('↶ Indietro'));
  assert.ok(app.includes("$('#undo-cable-point-button').classList.toggle('hidden', !isCable)"));
  assert.ok(app.includes("bind('#undo-cable-point-button', 'click'"));
  assert.ok(app.includes('map?.undoLastCablePoint()'));
});

test('le relazioni possono essere eliminate singolarmente senza cancellare gli elementi', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  assert.ok(app.includes('function removeRelationshipById(id)'));
  assert.ok(app.includes('state.project.relationships = state.project.relationships.filter(item => item.id !== id)'));
  assert.ok(app.includes('Gli elementi resteranno nel progetto'));
  assert.ok(app.includes('createRelationshipDeleteButton(relation.id)'));
  assert.ok(app.includes("bind('#open-relations-button', 'click'"));
  assert.ok(app.includes('Giunzione ottica: collega un Cavo ottico a un Giunto ottico'));
});

 
test('the project library can open existing local projects and remove them', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const library = await readFile(new URL('../src/ui/projectLibrary.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  assert.ok(library.includes('async function openProjectLibrary()'));
  assert.ok(library.includes('async function switchToStoredProject(id)'));
  assert.ok(library.includes('await deleteProject(id)'));
  assert.ok(app.includes('createProjectLibrary({'));
  assert.ok(html.includes('id="project-library-button"'));
  assert.ok(html.includes('id="mobile-project-library-button"'));
});

test('importing an existing project ID offers copy, explicit replacement and cancel', async () => {
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');
  const library = await readFile(new URL('../src/ui/projectLibrary.js', import.meta.url), 'utf8');
  assert.ok(app.includes('const collision = await loadProject(imported.id)'));
  assert.ok(app.includes('Importa come copia'));
  assert.ok(app.includes('Sostituisci progetto locale'));
  assert.ok(library.includes('await saveProject(importedProject, { overwrite })'));
});


test('the inspector exposes building unit randomization and PTE-to-building capacity estimates', async () => {
  const inspector = await readFile(new URL('../src/ui/inspector.js', import.meta.url), 'utf8');
  const capacity = await readFile(new URL('../src/network/buildingCapacity.js', import.meta.url), 'utf8');
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const app = await readFile(new URL('../src/app.js', import.meta.url), 'utf8');

  assert.ok(inspector.includes('Randomizza unità'));
  assert.ok(inspector.includes('assessPteCapacity'));
  assert.ok(inspector.includes('Fibre equivalenti P2P'));
  assert.ok(inspector.includes('Imposta '));
  assert.ok(capacity.includes('findBuildingForPte'));
  assert.ok(capacity.includes('maxDistanceM = 15'));
  assert.ok(capacity.includes('randomizeBuildingUnits'));
  assert.ok(html.includes('Rileva edifici + strade (OSM)'));
  assert.ok(app.includes('unitsPerFloor: null'));
  assert.ok(app.includes('unitEstimateSource = estimateSource'));
});
