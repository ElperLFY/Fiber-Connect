import { ASSET_TYPES, RELATIONSHIP_TYPES, createFeature, createProject, createRelationship, createId, normalizeProject } from './core/schema.js';
import { saveProject, loadProject, listProjects, deleteProject } from './core/store.js';
import { exportAssetCsv, exportProjectFile, importProjectFile } from './io/projectIO.js';
import { validateProject } from './network/validation.js';
import { getRelationshipsFor, findPath, orientRelationshipEndpoints } from './network/graph.js';
import { evaluateChallenge, getChallengeHints, measureProject, updateChallengeRating } from './network/challenge.js?v=20261226-building-3d-01';
import { PALERMO_CENTRO_SCENARIO, loadPalermoCentroScenario } from './scenarios/palermoCentro.js';
import { createEventBindings } from './ui/events.js';
import { createProjectLibrary } from './ui/projectLibrary.js';
import { createInspectorController } from './ui/inspector.js?v=20261226-building-3d-01';
import { createModalController } from './ui/windows.js';
import { ensureOpticalInventory, connectOpticalEntities, removeOpticalInventoryForAsset } from './network/optics.js';
import { buildMaterialTakeoff } from './network/engineering.js';
import { loadOpticalProfile, calculateOpticalBudget } from './network/opticalBudget.js';
import { simulateCableCut } from './network/faultSimulation.js';
import {
  createBuildingPlanProjection,
  createVerticalProfileMetadata,
  deriveBuilding3DProfile,
} from './network/building3D.js?v=20261226-building-3d-03';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const { bind, delegate } = createEventBindings({
  root: document,
  onMissing: (selector, eventName) => {
    console.error(`[Fiber-Connect] Controllo ${selector} non trovato: evento ${eventName} non registrato.`);
  },
  onError: (error, context) => {
    console.error(`[Fiber-Connect] Errore durante ${context.eventName} su ${context.selector}.`, error);
    toast(`Azione non riuscita: ${error?.message || 'errore inatteso'}`, 'error');
  },
});
const state = { project: null, selectedId: null, drawingType: null, activeMode: 'select', saveTimer: null, lastValidation: [], dirty: false, mapError: null, opticalProfile: null };
let map = null;
let building3DController = null;
let building3DEditorContext = null;
let renderInspector = () => {};
const CURRENT_PROJECT_KEY = 'fiber-connect-current-project';
function getStoredProjectId() {
  try { return window.localStorage.getItem(CURRENT_PROJECT_KEY); }
  catch (error) {
    console.warn('[Fiber-Connect] Memoria locale del browser non disponibile; userò il progetto più recente.', error);
    return null;
  }
}
function setStoredProjectId(id) {
  try { window.localStorage.setItem(CURRENT_PROJECT_KEY, id); return true; }
  catch (error) {
    console.warn('[Fiber-Connect] Impossibile memorizzare il progetto corrente nel browser.', error);
    setSaveState('Solo sessione', 'error');
    return false;
  }
}
const STATUS_LABELS = Object.freeze({ planned: 'Pianificato', surveyed: 'Rilevato', designed: 'Progettato', installed: 'Installato', verified: 'Verificato', blocked: 'Bloccato' });
function statusLabel(value) { return STATUS_LABELS[value] || value || 'Non definito'; }
function setMobilePanel(panel) {
  const allowedPanels = ['map', 'assets', 'layers', 'inspector', 'data'];
  const workspace = $('.workspace');
  if (!workspace || !allowedPanels.includes(panel)) return;
  workspace.dataset.mobilePanel = panel;
  $$('.mobile-nav-button').forEach(button => {
    const active = button.dataset.mobilePanel === panel;
    button.classList.toggle('active', active);
    button.setAttribute('aria-pressed', String(active));
  });
  const refreshMap = () => {
    if (!map) return;
    try { map.updateSize(); } catch (error) { console.warn('Aggiornamento dimensioni mappa non riuscito', error); }
  };
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(refreshMap);
  else refreshMap();
}
async function initializeMapController() {
  try {
    const { MapController } = await import('./map/MapController.js?v=20261225-ftth-emulator-03');
  map = new MapController({
    target: 'map',
    onDrawEnd: handleDrawEnd,
    onGeometryChange: changes => {
      for (const change of changes) {
        const asset = state.project.features.find(feature => feature.id === change.id);
        if (!asset) continue;
        asset.geometry = change.geometry;
        asset.updatedAt = new Date().toISOString();
      }
      if (state.selectedId) renderInspector(state.selectedId);
      markDirty('Geometria aggiornata sulla mappa');
      toast('Geometria modificata', 'success');
    },
    onHistoryChange: history => {
      const undo = $('#undo-edit-button');
      const redo = $('#redo-edit-button');
      const modify = $('#modify-geometry-button');
      if (undo) undo.disabled = !history.canUndo;
      if (redo) redo.disabled = !history.canRedo;
      if (modify) modify.classList.toggle('active', history.geometryEditing);
    },
    onRoadPoint: count => {
      const label = count === 1 ? '1 punto' : `${count} punti`;
      $('#drawing-banner-text').textContent = `Strada · ${label}`;
      $('#finish-draw-button').textContent = `Termina (${count})`;
      $('#finish-draw-button').disabled = count < 2;
      $('#draw-hint').textContent = count < 2
        ? 'Trascina la mappa per mirare il punto successivo, poi tocca la mappa per aggiungerlo. Servono almeno 2 punti.'
        : `${count} punti acquisiti. Continua a toccare la mappa per aggiungere vertici; premi Termina una sola volta quando il tracciato è completo.`;
    },
    onSelect: id => renderInspector(id),
    onPointerMove: coordinate => { $('#coordinate-readout').textContent = `Lon ${coordinate[0].toFixed(5)} · Lat ${coordinate[1].toFixed(5)}`; },
    onViewChange: zoom => { $('#zoom-readout').textContent = `Scala ${Number(zoom).toFixed(1)}`; },
    onBasemapChange: mode => {
      const button = $('#basemap-toggle-button');
      const attribution = $('#map-attribution');
      if (button) {
        button.textContent = mode === 'satellite' ? 'Mappa' : 'Satellite';
        button.title = mode === 'satellite' ? 'Passa alla mappa stradale' : 'Passa alla vista satellitare';
      }
      if (attribution) {
        attribution.innerHTML = mode === 'satellite'
          ? 'Immagini: Esri, Vantor, Earthstar Geographics e GIS User Community'
          : '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>';
      }
    },
    onBasemapError: mode => {
      if (state.lastBasemapError === mode) return;
      state.lastBasemapError = mode;
      toast(mode === 'satellite'
        ? 'Immagini satellitari non disponibili: controlla la connessione o torna alla mappa stradale.'
        : 'Cartografia stradale non disponibile: controlla la connessione o prova la vista satellitare.', 'error');
    },
  });
    return true;
  } catch (error) {
    state.mapError = error;
    console.error('[Fiber-Connect] Inizializzazione della mappa non riuscita; la gestione del progetto resta disponibile.', error);
    setStatus('Mappa non disponibile · controlla la connessione e ricarica');
    toast(`Mappa non disponibile: ${error?.message || 'errore nel caricamento dei moduli cartografici'}`, 'error');
    return false;
  }
}


function setStatus(message) { $('#status-message').textContent = message; }
function toast(message, type = '') {
  const item = document.createElement('div'); item.className = `toast ${type}`; item.textContent = message;
  $('#toast-region').append(item); setTimeout(() => item.remove(), 3400);
}

const openModal = createModalController({
  dialog: $('#modal-dialog'),
  eyebrow: $('#modal-eyebrow'),
  title: $('#modal-title'),
  body: $('#modal-body'),
  footer: $('#modal-footer'),
  onError: error => toast(error?.message || 'Operazione non riuscita.', 'error'),
});
function setSaveState(text, tone = 'normal') {
  $('#save-state').innerHTML = `<span class="state-dot"></span>${text}`;
  $('#save-state').style.color = tone === 'error' ? 'var(--red)' : tone === 'saving' ? 'var(--orange)' : 'var(--muted)';
}
function markDirty(message = 'Modifiche in attesa') {
  if (!state.project) return;
  state.dirty = true;
  state.project.updatedAt = new Date().toISOString();
  if (map) state.project.settings.map = map.getProjectView();
  setSaveState('Modifiche non salvate', 'saving');
  setStatus(message);
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(persistProject, 700);
  if (state.project.settings?.challenge?.active) updateChallengeScore();
  renderStats();
}
async function persistProject() {
  if (!state.project) return;
  try {
    if (map) state.project.settings.map = map.getProjectView();
    await saveProject(state.project);
    state.dirty = false;
    setSaveState('Salvato in locale');
    setStatus('Tutte le modifiche sono state salvate in locale');
  } catch (error) {
    console.error(error); setSaveState('Errore archivio', 'error'); setStatus('Archivio locale non disponibile');
    toast(`Impossibile salvare in locale: ${error.message}`, 'error');
  }
}


const {
  activateImportedProject,
  switchToStoredProject,
  removeStoredProject,
  openProjectLibrary,
} = createProjectLibrary({
  state,
  createProject,
  normalizeProject,
  ensureOpticalInventory,
  saveProject,
  loadProject,
  listProjects,
  deleteProject,
  persistProject,
  setStoredProjectId,
  renderAll,
  setSaveState,
  setStatus,
  toast,
  openModal,
  getMap: () => map,
  $,
});

async function boot() {
  try {
    const projects = await listProjects();
    const previousId = getStoredProjectId();
    state.project = (previousId && await loadProject(previousId)) || projects[0] || createProject('Progetto FTTH senza titolo');
    state.project = normalizeProject(state.project);
    const savedMap = state.project.settings.map || {};
    const savedCenter = savedMap.center || [];
    const looksLikeOldRegionalDefault = savedMap.zoom <= 6.5
      && Math.abs((savedCenter[0] ?? 0) - 12.4964) < 0.01
      && Math.abs((savedCenter[1] ?? 0) - 41.9028) < 0.01;
    if (!state.project.features.length && (savedMap.zoom == null || looksLikeOldRegionalDefault)) {
      state.project.settings.map = {
        center: PALERMO_CENTRO_SCENARIO.center,
        zoom: PALERMO_CENTRO_SCENARIO.zoom,
        basemap: 'streets',
      };
    }
  } catch (error) {
    console.warn('Archivio locale non disponibile: verrà usato un progetto temporaneo.', error);
    state.project = createProject('Progetto FTTH senza titolo');
    setSaveState('Solo sessione', 'error');
  }

  ensureOpticalInventory(state.project);
  try {
    state.opticalProfile = await loadOpticalProfile();
    setStatus('Profilo ottico caricato · ' + (state.opticalProfile.name || state.opticalProfile.id));
  } catch (error) {
    console.warn('[Fiber-Connect] Profilo ottico non caricato: il budget ottico non sarà disponibile.', error);
    state.opticalProfile = null;
  }
  setStoredProjectId(state.project.id);
  renderAll();
  setStatus('Progetto locale pronto · inizializzazione cartografia…');

  let mapReady = await initializeMapController();
  if (map) {
    try {
      map.loadProject(state.project);
      map.setProjectView(state.project.settings.map);
      map.updateSize();
    } catch (error) {
      state.mapError = error;
      mapReady = false;
      map = null;
      console.error('[Fiber-Connect] La mappa è stata caricata ma non è stato possibile visualizzare il progetto.', error);
      toast(`Impossibile visualizzare il progetto sulla mappa: ${error.message}`, 'error');
    }
  }
  await persistProject();
  setStatus(mapReady && map ? 'Pronto · Seleziona un elemento o inizia a disegnare' : 'Progetto pronto · Mappa non disponibile');
}

function renderAll() {
  renderProjectName();
  if (state.project.settings?.challenge?.active) updateChallengeScore();
  renderStats();
  renderAssetCounts();
  renderInspector(state.selectedId);
}
function renderProjectName() {
  $('#project-name-top').textContent = state.project.name;
  $('#project-name-side').textContent = state.project.name;
  $('#project-id').textContent = state.project.id.slice(0, 25);
}
function renderStats() {
  const features = state.project.features;
  $('#stat-assets').textContent = features.length;
  $('#stat-links').textContent = state.project.relationships.length;
  $('#stat-cables').textContent = features.filter(item => item.type === 'cable').length;
  $('#stat-buildings').textContent = features.filter(item => item.type === 'building' || item.type === 'building_footprint').length;
  $('#feature-count-status').textContent = `${features.length} element${features.length === 1 ? 'o' : 'i'} in mappa`;
  renderChallengeHUD();
}
function renderChallengeHUD() {
  if (!state.project) return;
  const metrics = measureProject(state.project);
  const session = state.project.settings?.challenge;
  const score = Math.round(session?.score || 0);
  $('#challenge-score-display').textContent = session?.active
    ? `${score > 0 ? '+' : score < 0 ? '-' : ''}${Math.abs(score)} PT`
    : 'Non avviata';
  $('#road-km-display').textContent = metrics.roadKm.toFixed(3);
  $('#cable-km-display').textContent = metrics.cableKm.toFixed(3);
  $('#challenge-hud-state').textContent = session?.active ? 'Missione attiva · apri obiettivi' : 'Apri missione e punteggio';
  $('#network-hud').classList.toggle('negative', Boolean(session?.active && score < 0));

  const latest = session?.active ? session.events?.[0] : null;
  const feedback = $('#challenge-score-feedback');
  feedback.classList.toggle('hidden', !latest);
  feedback.classList.toggle('positive', Boolean(latest && latest.delta > 0));
  feedback.classList.toggle('negative', Boolean(latest && latest.delta < 0));
  $('#challenge-last-delta').textContent = latest
    ? `${latest.delta > 0 ? '+' : '-'}${Math.abs(latest.delta)} PT`
    : '—';
  $('#challenge-last-title').textContent = latest?.title || 'Le variazioni di punteggio appariranno qui';

  const hint = session?.active ? getChallengeHints(state.project)[0] : null;
  $('#challenge-hud-hint-text').textContent = hint
    ? hint.detail
    : session?.active ? 'Nessun suggerimento disponibile.' : 'Avvia la missione per ricevere suggerimenti guidati.';
}
function updateChallengeScore() {
  if (!state.project?.settings?.challenge?.active) return;
  const session = state.project.settings.challenge;
  const evaluation = evaluateChallenge(state.project);
  updateChallengeRating(session, evaluation);
}
function renderAssetCounts() {
  const counts = { civil: 0, optical: 0, buildings: 0, functional: 0 };
  for (const feature of state.project.features) counts[ASSET_TYPES[feature.type]?.layer || 'civil']++;
  for (const [layer, count] of Object.entries(counts)) $(`#layer-count-${layer}`).textContent = count;
}

function handleDrawEnd(drawn) {
  if (!map) return;
  const feature = createFeature(drawn.type, drawn.geometry, { attributes: defaultAttributes(drawn.type) });
  state.project.features.push(feature);
  ensureOpticalInventory(state.project);
  state.drawingType = null; map.stopDrawing(); map.loadProject(state.project); map.selectById(feature.id);
  finishDrawingUI(); markDirty(`${ASSET_TYPES[feature.type].label} aggiunto`); renderAll();
  toast(`${ASSET_TYPES[feature.type].label} aggiunto`, 'success');
}
function defaultAttributes(type) {
  if (type === 'cable') return { fiberCount: 48, cableCategory: 'distribution', installation: 'underground' };
  if (type === 'pte') return { portCount: 16 };
  if (type === 'olt') return { ponPorts: 16 };
  if (type === 'road') return { roadClass: 'residential', source: 'manual', lanes: null, surface: '', maxspeed: '', widthM: null };
  if (type === 'building_footprint') return { source: 'manual', buildingType: 'residential', levels: null, unitsPerFloor: null, residentialUnits: null, unitEstimateSource: null, heightM: null, buildingUse: '', addressStreet: '', addressNumber: '', material: '' };
  if (type === 'duct') return { capacity: 4, material: 'HDPE', diameterMm: null };
  if (type === 'chamber') return { capacity: 8, chamberType: 'handhole' };
  if (type === 'splitter') return { splitterRatio: '1:16', technology: 'passive' };
  if (type === 'pcn') return { serviceArea: '', handoffCapacity: null };
  if (type === 'cabinet') return { capacity: 288, cabinetType: 'distribution' };
  return {};
}
function startDrawing(type) {
  if (!state.project) return;
  if (!map) { toast('Disegno non disponibile: la mappa non è stata caricata.', 'error'); return; }
  if (window.matchMedia('(max-width: 900px)').matches) setMobilePanel('map');
  state.drawingType = type; state.activeMode = 'draw';
  $('#network-hud').classList.add('hidden');
  map.startDrawing(type);
  const isPoint = ASSET_TYPES[type].geometry === 'Point';
  const isCable = type === 'cable';
  const isRoad = type === 'road';
  $('#road-crosshair').classList.toggle('hidden', !isRoad);
  $('#finish-draw-button').classList.remove('hidden');
  $('#finish-draw-button').textContent = isRoad ? 'Termina (0)' : 'Termina';
  $('#finish-draw-button').disabled = isRoad;
  $('#undo-cable-point-button').classList.toggle('hidden', !isCable);
  $('#drawing-banner-text').textContent = isPoint
    ? `Disegno: ${ASSET_TYPES[type].label.toLowerCase()} · tocca la mappa per posizionare`
    : isRoad
      ? 'Strada · trascina per mirare, tocca per aggiungere punti'
      : `Disegno: ${ASSET_TYPES[type].label.toLowerCase()} · aggiungi punti, poi termina`;
  $('#drawing-banner').classList.remove('hidden'); $('#cancel-draw-button').disabled = false;
  $('#draw-hint').textContent = isPoint
    ? 'Tocca per posizionare. Vicino a cavi, cavidotti o camerette visibili, il punto si aggancia alla geometria più vicina.'
    : isRoad
      ? 'Il mirino resta fisso al centro: trascina la mappa per mirare un punto, poi tocca la mappa per aggiungerlo. Ripeti per A, B, C e gli altri vertici; premi Termina una sola volta per salvare un’unica strada continua.'
      : 'Tocca per aggiungere punti al percorso. Fai doppio tocco o premi Termina.';
  $$('.asset-button').forEach(button => button.classList.toggle('active', button.dataset.drawType === type));
  setStatus(isRoad ? 'Strada · inquadra il punto A al centro' : `Disegno: ${ASSET_TYPES[type].label.toLowerCase()}`);
}
function finishDrawingUI() {
  $('#network-hud').classList.remove('hidden');
  $('#drawing-banner').classList.add('hidden'); $('#cancel-draw-button').disabled = true;
  $('#undo-cable-point-button').classList.add('hidden');
  $('#road-crosshair').classList.add('hidden');
  $('#finish-draw-button').classList.remove('hidden');
  $('#finish-draw-button').disabled = false;
  $('#finish-draw-button').textContent = 'Termina';
  $('#draw-hint').textContent = 'Strada: trascina la mappa per mirare e tocca per aggiungere vertici; termina una sola volta. Cavidotti e cavi: aggiungi più punti e termina il percorso.';
  $$('.asset-button').forEach(button => button.classList.remove('active'));
}
function cancelDrawing() { state.drawingType = null; map?.stopDrawing(); finishDrawingUI(); setStatus('Disegno annullato'); }

function removeRelationshipById(id) {
  const relation = state.project.relationships.find(item => item.id === id);
  if (!relation) return false;
  const byId = new Map(state.project.features.map(feature => [feature.id, feature]));
  const fromLabel = byId.get(relation.from)?.properties?.label || 'Elemento mancante';
  const toLabel = byId.get(relation.to)?.properties?.label || 'Elemento mancante';
  const relationLabel = RELATIONSHIP_TYPES[relation.kind] || relation.kind;
  if (!window.confirm(`Eliminare la relazione “${fromLabel} — ${relationLabel} → ${toLabel}”? Gli elementi resteranno nel progetto.`)) return false;

  state.project.relationships = state.project.relationships.filter(item => item.id !== id);
  if (state.selectedId) renderFeatureRelationships(state.selectedId);
  markDirty('Relazione di rete eliminata');
  toast('Relazione eliminata', 'success');
  return true;
}

function createRelationshipDeleteButton(id, onRemoved = null) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'relationship-remove-button';
  button.textContent = '×';
  button.title = 'Elimina questa relazione';
  button.setAttribute('aria-label', 'Elimina questa relazione');
  button.addEventListener('click', event => {
    event.stopPropagation();
    if (removeRelationshipById(id)) onRemoved?.();
  });
  return button;
}

function renderFeatureRelationships(id) {
  const relationships = getRelationshipsFor(state.project, id);
  $('#relationship-count').textContent = relationships.length;
  const container = $('#feature-relationships'); container.replaceChildren();
  if (!relationships.length) { const empty = document.createElement('span'); empty.className = 'muted-small'; empty.textContent = 'Nessuna relazione registrata.'; container.append(empty); return; }
  for (const relation of relationships) {
    const row = document.createElement('div'); row.className = 'relationship-item';
    const copy = document.createElement('span');
    copy.textContent = `${relation.label}: ${relation.counterpart?.properties?.label || 'Elemento mancante'}`;
    row.append(copy, createRelationshipDeleteButton(relation.id));
    container.append(row);
  }
}

const inspectorController = createInspectorController({
  state,
  ASSET_TYPES,
  statusLabel,
  setMobilePanel,
  getMap: () => map,
  $,
  renderFeatureRelationships,
  openBuilding3D: openBuilding3DMode,
});
renderInspector = inspectorController.renderInspector;


bind('#inspector-form', 'submit', event => {
  event.preventDefault();
  const feature = state.project.features.find(item => item.id === state.selectedId); if (!feature) return;
  feature.properties.label = $('#feature-label').value.trim() || ASSET_TYPES[feature.type].label;
  feature.properties.status = $('#feature-status').value;
  feature.properties.notes = $('#feature-notes').value;
  for (const input of $$('#dynamic-attributes [data-attribute]')) {
    const field = input.dataset.attribute;
    const value = input.type === 'number' ? (input.value === '' ? null : Number(input.value)) : input.value;
    feature.properties.attributes[field] = value;
  }
  if (feature.type === 'building_footprint') {
    const estimateSource = $('#dynamic-attributes').dataset.unitEstimateSource;
    if (estimateSource) feature.properties.attributes.unitEstimateSource = estimateSource;
  }
  feature.updatedAt = new Date().toISOString();
  ensureOpticalInventory(state.project);
  map?.updateFeature(feature);
  renderInspector(feature.id);
  markDirty('Proprietà elemento aggiornate');
  toast('Proprietà salvate', 'success');
});
bind('#delete-feature-button', 'click', () => {
  const feature = state.project.features.find(item => item.id === state.selectedId); if (!feature) return;
  if (!confirm(`Eliminare “${feature.properties.label}” e le relative relazioni? L’operazione non può essere annullata.`)) return;
  const id = feature.id;
  removeOpticalInventoryForAsset(state.project, id);
  state.project.features = state.project.features.filter(item => item.id !== id);
  state.project.relationships = state.project.relationships.filter(item => item.from !== id && item.to !== id);
  state.selectedId = null; map?.loadProject(state.project); renderAll(); markDirty('Elemento eliminato'); toast('Elemento eliminato');
});
bind('#clear-selection-button', 'click', () => map?.clearSelection());

delegate('[data-draw-type]', 'click', (_event, button) => startDrawing(button.dataset.drawType));
delegate('.mobile-nav-button[data-mobile-panel]', 'click', (event, button) => {
  event.preventDefault();
  setMobilePanel(button.dataset.mobilePanel);
});
bind('#cancel-draw-button', 'click', cancelDrawing);
bind('#drawing-cancel-small', 'click', cancelDrawing);
bind('#undo-cable-point-button', 'click', () => {
  if (state.drawingType === 'cable') map?.undoLastCablePoint();
});
bind('#finish-draw-button', 'click', () => {
  if (!map || !state.drawingType || !['LineString', 'Polygon'].includes(ASSET_TYPES[state.drawingType].geometry)) return;
  if (state.drawingType === 'road' && map.getRoadVertexCount() < 2) {
    toast('Aggiungi almeno due punti prima di terminare la strada.');
    return;
  }
  const finished = map.finishDrawing();
  if (!finished && state.drawingType) toast('Non è stato possibile concludere il disegno.');
});
document.addEventListener('keydown', event => { if (event.key === 'Escape' && state.drawingType) cancelDrawing(); });

delegate('[data-map-mode]', 'click', (_event, button) => {
  if (state.drawingType) cancelDrawing();
  if (!map) { toast('Modalità mappa non disponibile: cartografia non caricata.', 'error'); return; }
  state.activeMode = button.dataset.mapMode; map.setMode(state.activeMode);
  $$('[data-map-mode]').forEach(item => item.classList.toggle('active', item === button));
  setStatus(state.activeMode === 'pan' ? 'Modalità spostamento · trascina la mappa' : 'Modalità selezione · tocca un elemento');
});
delegate('[data-layer]', 'change', (_event, input) => {
  if (map) map.setLayerVisibility(input.dataset.layer, input.checked);
  else toast('Livelli non disponibili: la mappa non è stata caricata.', 'error');
});
bind('#all-layers-button', 'click', () => $$('[data-layer]').forEach(input => { input.checked = true; if (map) map.setLayerVisibility(input.dataset.layer, true); }));
bind('#zoom-in-button', 'click', () => map ? map.zoomBy(1) : toast('Mappa non disponibile.', 'error'));
bind('#zoom-out-button', 'click', () => map ? map.zoomBy(-1) : toast('Mappa non disponibile.', 'error'));
bind('#north-button', 'click', () => map ? map.resetNorth() : toast('Mappa non disponibile.', 'error'));
bind('#fit-button', 'click', () => { if (!map) { toast('Mappa non disponibile.', 'error'); return; } map.fitProject(); setStatus('Inquadratura adattata agli elementi del progetto'); });

bind('#basemap-toggle-button', 'click', () => {
  if (!map) { toast('Mappa non disponibile.', 'error'); return; }
  const next = map.getBasemap() === 'satellite' ? 'streets' : 'satellite';
  map.setBasemap(next);
  markDirty(next === 'satellite' ? 'Vista satellitare attivata' : 'Mappa stradale attivata');
});

const BUILDING_3D_WINDOWS = [
  { panel: '#building-3d-header', restore: '#building-3d-show-header-button' },
  { panel: '#building-3d-panel', restore: '#building-3d-show-panel-button' },
  { panel: '#building-3d-camera-hint', restore: '#building-3d-show-camera-hint-button' },
];

function setBuilding3DWindow(panelSelector, restoreSelector, visible) {
  $(panelSelector)?.classList.toggle('hidden', !visible);
  $(restoreSelector)?.classList.toggle('hidden', visible);
}

function resetBuilding3DWindows() {
  for (const windowControl of BUILDING_3D_WINDOWS) {
    setBuilding3DWindow(windowControl.panel, windowControl.restore, true);
  }
}

function closeBuilding3DMode() {
  building3DController?.dispose();
  building3DController = null;
  building3DEditorContext = null;
  resetBuilding3DWindows();
  $('#building-3d-workspace').classList.add('hidden');
}

function renderBuilding3DFloorProgress() {
  if (!building3DEditorContext) return;
  const { profile, readOnly = false } = building3DEditorContext;
  const list = $('#building-3d-floor-list');
  list.replaceChildren();
  for (let floor = 0; floor < profile.levels; floor += 1) {
    const item = document.createElement('li');
    if (floor <= building3DEditorContext.reachedFloor) item.classList.add('complete');
    if (floor === building3DEditorContext.reachedFloor) item.classList.add('current');
    const label = document.createElement('span');
    label.textContent = floor === 0 ? 'Piano terra · PT' : 'Piano ' + floor;
    const elevation = document.createElement('b');
    elevation.textContent = (floor * profile.floorHeightM).toFixed(2) + ' m';
    item.append(label, elevation);
    list.append(item);
  }

  const nextFloor = building3DEditorContext.reachedFloor + 1;
  const addButton = $('#building-3d-add-floor-button');
  const saveButton = $('#building-3d-save-cable-button');
  const complete = nextFloor >= profile.levels;
  addButton.disabled = complete || readOnly;
  addButton.classList.toggle('hidden', readOnly);
  addButton.textContent = complete
    ? 'Tutti i piani sono stati aggiunti'
    : 'Aggiungi passaggio al piano ' + nextFloor;
  saveButton.disabled = building3DEditorContext.reachedFloor < 1 || readOnly;
  saveButton.classList.toggle('hidden', readOnly);
  $('#building-3d-reset-button').disabled = building3DEditorContext.reachedFloor === 0 || readOnly;
  $('#building-3d-reset-button').classList.toggle('hidden', readOnly);
  const estimationNote = profile.estimatedHeight || profile.estimatedLevels
    ? ' Attenzione: almeno un dato verticale è stato stimato.'
    : '';
  $('#building-3d-description').textContent = readOnly
    ? 'Visualizzazione del montante ottico salvato. Quote e passaggi di piano sono conservati nel profilo 3D del cavo.'
    : 'Percorso verticale: PT → '
      + (building3DEditorContext.reachedFloor > 0 ? 'Piano ' + building3DEditorContext.reachedFloor : 'nessun piano aggiunto')
      + '. Ogni passaggio corrisponde a un livello reale o stimato dell’edificio.'
      + estimationNote;
}

async function openBuilding3DMode() {
  if (!state.project || !map) { toast('La mappa non è disponibile.', 'error'); return; }
  if (state.drawingType) cancelDrawing();
  if (map.geometryEditing) map.setGeometryEditing(false);

  const selected = state.project.features.find(feature => feature.id === state.selectedId);
  const selectedVerticalProfile = selected?.type === 'cable'
    ? selected.properties?.attributes?.verticalProfile3D : null;
  const building = selected?.type === 'building_footprint'
    ? selected
    : selectedVerticalProfile
      ? state.project.features.find(feature => feature.id === selectedVerticalProfile.buildingId && feature.type === 'building_footprint')
      : null;
  if (!building) {
    toast('Seleziona una Sagoma edificio oppure un Cavo ottico con profilo verticale 3D.');
    return;
  }
  const readOnly = Boolean(selectedVerticalProfile);

  let profile;
  try {
    profile = deriveBuilding3DProfile(building);
  } catch (error) {
    toast(error.message, 'error');
    return;
  }

  closeBuilding3DMode();
  $('#building-3d-workspace').classList.remove('hidden');
  resetBuilding3DWindows();
  $('#building-3d-building-name').textContent = building.properties?.label || 'Edificio selezionato';
  $('#building-3d-stats').replaceChildren();
  $('#building-3d-description').textContent = 'Caricamento della camera 3D…';
  $('#building-3d-add-floor-button').disabled = true;
  $('#building-3d-save-cable-button').disabled = true;
  $('#building-3d-reset-button').disabled = true;
  const stats = [
    ['Piani', String(profile.levels)],
    ['Altezza', profile.heightM.toFixed(2) + ' m' + (profile.estimatedHeight ? ' · stimata' : '')],
    ['Piano medio', profile.floorHeightM.toFixed(2) + ' m'],
    ['Impronta', profile.widthM.toFixed(1) + ' × ' + profile.depthM.toFixed(1) + ' m'],
  ];
  for (const [label, value] of stats) {
    const tile = document.createElement('div');
    tile.className = 'building-3d-stat';
    const number = document.createElement('strong');
    number.textContent = value;
    const caption = document.createElement('span');
    caption.textContent = label;
    tile.append(number, caption);
    $('#building-3d-stats').append(tile);
  }
  if (profile.estimatedHeight || profile.estimatedLevels) {
    $('#building-3d-description').textContent = 'Attenzione: '
      + (profile.estimatedHeight ? 'altezza stimata a 3 m per piano' : 'numero piani derivato dall’altezza')
      + '. Correggi i dati nella sagoma se conosci i valori reali.';
  }

  try {
    const { Building3DController } = await import('./map/Building3DController.js?v=20261226-touch-controls-03');
    const existingCables = state.project.features.filter(feature =>
      feature.type === 'cable' && feature.properties?.attributes?.verticalProfile3D?.buildingId === building.id);
    const planProjection = readOnly ? null : createBuildingPlanProjection(state.project, building, profile);
    building3DController = new Building3DController({
      canvas: $('#building-3d-canvas'),
      profile,
      existingCables,
      planPathCoordinates: planProjection?.coordinates || [],
    });
    const existingTopFloor = readOnly && Array.isArray(selectedVerticalProfile.floorStops)
      ? Math.max(0, ...selectedVerticalProfile.floorStops.map(item => Number(item.floor) || 0))
      : 0;
    building3DEditorContext = { building, profile, planProjection, reachedFloor: existingTopFloor, readOnly };
    if (readOnly) {
      $('#building-3d-add-floor-button').classList.add('hidden');
      $('#building-3d-save-cable-button').classList.add('hidden');
      $('#building-3d-reset-button').classList.add('hidden');
    } else {
      $('#building-3d-add-floor-button').classList.remove('hidden');
      $('#building-3d-save-cable-button').classList.remove('hidden');
      $('#building-3d-reset-button').classList.remove('hidden');
    }
    renderBuilding3DFloorProgress();
  } catch (error) {
    closeBuilding3DMode();
    console.error('[Fiber-Connect] Inizializzazione camera 3D non riuscita.', error);
    toast('Impossibile avviare la camera 3D: ' + (error.message || 'WebGL o Three.js non disponibile.'), 'error');
  }
}

bind('#building-3d-open-button', 'click', openBuilding3DMode);
bind('#building-3d-close-button', 'click', closeBuilding3DMode);
bind('#building-3d-heading-hide-button', 'click', () => {
  setBuilding3DWindow('#building-3d-header', '#building-3d-show-header-button', false);
});
bind('#building-3d-panel-close-button', 'click', () => {
  setBuilding3DWindow('#building-3d-panel', '#building-3d-show-panel-button', false);
});
bind('#building-3d-camera-hint-close-button', 'click', () => {
  setBuilding3DWindow('#building-3d-camera-hint', '#building-3d-show-camera-hint-button', false);
});
bind('#building-3d-show-header-button', 'click', () => {
  setBuilding3DWindow('#building-3d-header', '#building-3d-show-header-button', true);
});
bind('#building-3d-show-panel-button', 'click', () => {
  setBuilding3DWindow('#building-3d-panel', '#building-3d-show-panel-button', true);
});
bind('#building-3d-show-camera-hint-button', 'click', () => {
  setBuilding3DWindow('#building-3d-camera-hint', '#building-3d-show-camera-hint-button', true);
});
bind('#building-3d-add-floor-button', 'click', () => {
  if (!building3DEditorContext || !building3DController) return;
  const nextFloor = building3DEditorContext.reachedFloor + 1;
  if (nextFloor >= building3DEditorContext.profile.levels) return;
  building3DEditorContext.reachedFloor = nextFloor;
  building3DController.setReachedFloor(nextFloor);
  renderBuilding3DFloorProgress();
});
bind('#building-3d-reset-button', 'click', () => {
  if (!building3DEditorContext || !building3DController) return;
  building3DEditorContext.reachedFloor = 0;
  building3DController.setReachedFloor(0);
  renderBuilding3DFloorProgress();
});
bind('#building-3d-save-cable-button', 'click', () => {
  if (!building3DEditorContext || !map || building3DEditorContext.reachedFloor < 1) return;
  const { building, profile, reachedFloor } = building3DEditorContext;
  try {
    const geometry = building3DEditorContext.planProjection;
    const verticalProfile3D = createVerticalProfileMetadata(profile, reachedFloor);
    const cable = createFeature('cable', geometry, {
      label: 'Montante ottico · ' + (building.properties?.label || 'Edificio'),
      attributes: {
        fiberCount: 1,
        cableCategory: 'drop',
        installation: 'indoor',
        verticalProfile3D,
      },
      notes: 'Montante verticale creato nella camera 3D edificio. La geometria cartografica è la proiezione planimetrica; quote e passaggi di piano sono in verticalProfile3D.',
    });
    state.project.features.push(cable);
    ensureOpticalInventory(state.project);
    closeBuilding3DMode();
    map.loadProject(state.project);
    map.selectById(cable.id);
    state.selectedId = cable.id;
    renderAll();
    markDirty('Montante ottico 3D salvato come Cavo ottico 2D');
    toast('Montante ottico salvato. In 2D è visibile come normale Cavo ottico.', 'success');
  } catch (error) {
    toast(error.message || 'Impossibile salvare il montante ottico.', 'error');
  }
});

async function loadPalermoScenario() {
  if (!map) { toast('Scenario non caricabile: la mappa non è stata caricata.', 'error'); return; }
  const button = $('#load-palermo-scenario-button');
  if (button?.disabled) return;
  if (button) { button.disabled = true; button.textContent = 'Caricamento dati…'; }
  setStatus('Rilevamento edifici e strade OSM nell’area visibile…');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const result = await loadPalermoCentroScenario({ signal: controller.signal, bounds: map.getCurrentExtent4326() });
    const existing = new Set(state.project.features.map(feature => feature.properties?.attributes?.osmRef).filter(Boolean));
    const additions = result.features.filter(feature => !existing.has(feature.properties.attributes.osmRef));
    if (!additions.length) {
      setStatus('Nessuna nuova geometria: gli elementi OSM già presenti sono stati conservati.');
      map.updateSize();
      setMobilePanel('map');
      markDirty('Rilevamento OSM già eseguito: inquadratura ripristinata');
      toast('Le geometrie OSM sono già presenti. Ho ripristinato la vista dell’area.', 'success');
      return;
    }
    state.project.features.push(...additions);
    state.project.settings.map = map.getProjectView();
    state.project.metadata.source = 'Fiber-Connect / OpenStreetMap';
    state.project.metadata.notes = `Geometrie OSM importate dall’area visibile: ${result.bounds.west.toFixed(5)}, ${result.bounds.south.toFixed(5)} – ${result.bounds.east.toFixed(5)}, ${result.bounds.north.toFixed(5)}. Dati non verificati sul campo.`;
    map.loadProject(state.project);
    map.setProjectView(state.project.settings.map);
    // Keep the basemap selected by the user; OSM import only adds vector features.
    map.updateSize();
    renderAll();
    setMobilePanel('map');
    markDirty(`Rilevamento OSM · ${additions.filter(item => item.type === 'building_footprint').length} edifici e ${additions.filter(item => item.type === 'road').length} strade aggiunti`);
    toast(`Rilevate ${additions.filter(item => item.type === 'building_footprint').length} sagome edificio e ${additions.filter(item => item.type === 'road').length} strade da OpenStreetMap.`, 'success');
  } catch (error) {
    toast(error.message || 'Impossibile importare l’area visibile.', 'error');
    setStatus('Rilevamento OSM non riuscito');
  } finally {
    clearTimeout(timeout);
    if (button) { button.disabled = false; button.textContent = 'Rileva edifici + strade (OSM)'; }
  }
}

bind('#load-palermo-scenario-button', 'click', loadPalermoScenario);
bind('#mobile-new-project-button', 'click', () => $('#new-project-button').click());
bind('#project-library-button', 'click', openProjectLibrary);
bind('#mobile-project-library-button', 'click', openProjectLibrary);
bind('#mobile-open-project-button', 'click', () => $('#open-project-button').click());
bind('#mobile-export-project-button', 'click', () => $('#export-project-button').click());
bind('#mobile-export-csv-button', 'click', () => $('#export-csv-button').click());

bind('#export-project-button', 'click', () => { exportProjectFile(state.project); setStatus('Progetto JSON esportato'); toast('Progetto esportato'); });
bind('#export-csv-button', 'click', () => { exportAssetCsv(state.project); toast('Registro elementi esportato'); });
bind('#open-project-button', 'click', () => $('#project-file-input').click());
bind('#project-file-input', 'change', async event => {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    const imported = await importProjectFile(file);
    const collision = await loadProject(imported.id);
    openModal({
      eyebrow: 'IMPORTAZIONE JSON',
      title: collision ? 'ID progetto già esistente' : 'Conferma importazione',
      body: collision
        ? 'Questo ID è già presente nell’archivio. Puoi importare come copia o sostituire esplicitamente il progetto locale.'
        : 'Il progetto corrente resterà salvato nell’archivio locale.',
      buttons: collision
        ? [
          { label: 'Annulla' },
          { label: 'Importa come copia', primary: true, action: () => activateImportedProject({ ...imported, id: createId('project'), createdAt: new Date().toISOString() }, { overwrite: false }) },
          { label: 'Sostituisci progetto locale', action: () => activateImportedProject(imported, { overwrite: true }) },
        ]
        : [
          { label: 'Annulla' },
          { label: 'Importa progetto', primary: true, action: () => activateImportedProject(imported, { overwrite: false }) },
        ],
    });
  } catch (error) { toast(error.message, 'error'); }
  finally { event.target.value = ''; }
});

function reportTable(headers, rows) {
  const table = document.createElement('table');
  table.className = 'modal-table';
  const thead = document.createElement('thead');
  const headRow = document.createElement('tr');
  for (const header of headers) {
    const cell = document.createElement('th');
    cell.textContent = header;
    headRow.append(cell);
  }
  thead.append(headRow);
  table.append(thead);
  const tbody = document.createElement('tbody');
  for (const values of rows) {
    const row = document.createElement('tr');
    for (const value of values) {
      const cell = document.createElement('td');
      cell.textContent = String(value ?? '—');
      row.append(cell);
    }
    tbody.append(row);
  }
  table.append(tbody);
  return table;
}

function reportSection(parent, title, headers, rows, emptyMessage = 'Nessun dato disponibile.') {
  const heading = document.createElement('h3');
  heading.className = 'challenge-section-title';
  heading.textContent = title;
  parent.append(heading);
  if (!rows.length) {
    const empty = document.createElement('p');
    empty.className = 'modal-copy';
    empty.textContent = emptyMessage;
    parent.append(empty);
  } else {
    parent.append(reportTable(headers, rows));
  }
}

function openMaterialReport() {
  const report = buildMaterialTakeoff(state.project);
  const totals = report.totals;
  const body = document.createElement('div');
  body.append(reportTable(
    ['Voce', 'Quantità', 'Unità'],
    [
      ['Strade', totals.roadKm.toFixed(3), 'km'],
      ['Cavi ottici (incl. montanti 3D)', totals.cableKm.toFixed(3), 'km'],
      ['di cui montanti verticali 3D', totals.verticalCableKm.toFixed(3), 'km'],
      ['Cavidotti', totals.ductKm.toFixed(3), 'km'],
      ['Capacità fibra posata', totals.fibreKm.toFixed(3), 'fibra-km'],
      ['Cavi', totals.cableCount, 'pezzi'],
      ['Cavidotti', totals.ductCount, 'tratte'],
      ['Camerette', totals.chambers, 'pezzi'],
      ['Giunti ottici', totals.spliceClosures, 'pezzi'],
      ['Splitter', totals.splitters, 'pezzi'],
      ['PTE / ROE', totals.ptes, 'pezzi'],
    ],
  ));
  reportSection(body, 'Cavi per categoria e fibre', ['Categoria', 'Fibre', 'Tratte', 'Lunghezza totale', 'di cui verticale 3D', 'Fibra-km'],
    report.cableGroups.map(item => [
      item.category, item.fibres, item.count, item.lengthKm.toFixed(3) + ' km',
      item.verticalLengthKm.toFixed(3) + ' km', item.fibreKm.toFixed(3),
    ]));
  reportSection(body, 'Cavidotti per materiale e diametro', ['Materiale', 'Diametro', 'Tratte', 'Lunghezza'],
    report.ductGroups.map(item => [item.material, item.diameter, item.count, item.lengthKm.toFixed(3) + ' km']));
  const note = document.createElement('p');
  note.className = 'modal-copy';
  note.textContent = report.note + ' Le lunghezze sono calcolate geodeticamente sulle geometrie disegnate/importate; non sono quantità esecutive certificate.';
  body.append(note);
  openModal({ eyebrow: 'DISTINTA PRELIMINARE', title: 'Computo materiali e lunghezze', body, buttons: [{ label: 'Chiudi', primary: true }] });
}

function getOpticalEntities() {
  ensureOpticalInventory(state.project);
  const featureById = new Map(state.project.features.map(feature => [feature.id, feature]));
  const fiberById = new Map((state.project.fiberEntities || []).map(fiber => [fiber.id, fiber]));
  const entities = [
    ...(state.project.fiberTerminations || []).filter(termination => termination.status !== 'out-of-service').map(termination => {
      const fiber = fiberById.get(termination.fiberId);
      const cable = featureById.get(termination.cableId);
      return {
        id: termination.id,
        label: (cable?.properties?.label || termination.cableId) + ' · Fibra ' + (fiber?.fiberNumber || '?') + ' · Estremità ' + termination.end,
        type: 'Terminazione fibra',
        status: termination.status || 'planned',
      };
    }),
    ...(state.project.opticalPorts || []).filter(port => port.status !== 'retired').map(port => {
      const asset = featureById.get(port.assetId);
      return {
        id: port.id,
        label: (asset?.properties?.label || port.assetId) + ' · ' + port.label,
        type: 'Porta apparato',
        status: port.status || 'planned',
      };
    }),
  ];
  return { entities, featureById };
}

function openOpticalInventory() {
  const before = [
    state.project.fiberEntities?.length || 0,
    state.project.fiberTerminations?.length || 0,
    state.project.opticalPorts?.length || 0,
  ].join(':');
  const { entities } = getOpticalEntities();
  const after = [
    state.project.fiberEntities.length,
    state.project.fiberTerminations.length,
    state.project.opticalPorts.length,
  ].join(':');
  if (after !== before) markDirty('Inventario di fibre e porte generato');
  const body = document.createElement('div');
  const summary = document.createElement('p');
  summary.className = 'modal-copy';
  summary.textContent = state.project.fiberEntities.filter(item => item.status !== 'out-of-service').length + ' fibre · '
    + state.project.fiberTerminations.filter(item => item.status !== 'out-of-service').length + ' terminazioni · '
    + state.project.opticalPorts.filter(item => item.status !== 'retired').length + ' porte apparato · '
    + state.project.fiberLinks.length + ' collegamenti espliciti.';
  body.append(summary);

  const form = document.createElement('div');
  form.className = 'modal-field';
  const fromLabel = document.createElement('label');
  fromLabel.textContent = 'Entità ottica di origine';
  const from = document.createElement('select');
  from.className = 'text-input';
  const toLabel = document.createElement('label');
  toLabel.textContent = 'Entità ottica di destinazione';
  const to = document.createElement('select');
  to.className = 'text-input';
  for (const entity of entities) {
    for (const select of [from, to]) {
      const option = document.createElement('option');
      option.value = entity.id;
      option.textContent = entity.type + ' · ' + entity.label;
      select.append(option);
    }
  }
  const kindLabel = document.createElement('label');
  kindLabel.textContent = 'Tipo di collegamento';
  const kind = document.createElement('select');
  kind.className = 'text-input';
  for (const [value, label] of [['splice', 'Giunzione / fusione'], ['connector', 'Connettore'], ['patch', 'Permutazione / patch'], ['feeds', 'Alimentazione direzionale']]) {
    const option = document.createElement('option');
    option.value = value;
    option.textContent = label;
    kind.append(option);
  }
  fromLabel.htmlFor = 'fiber-link-from';
  from.id = 'fiber-link-from';
  toLabel.htmlFor = 'fiber-link-to';
  to.id = 'fiber-link-to';
  kindLabel.htmlFor = 'fiber-link-kind';
  kind.id = 'fiber-link-kind';
  const connect = document.createElement('button');
  connect.type = 'button';
  connect.className = 'button button-primary';
  connect.textContent = 'Registra collegamento';
  const result = document.createElement('p');
  result.className = 'modal-copy';
  if (!entities.length) result.textContent = 'Disegna prima un cavo, uno splitter, un OLT o un PTE per generare fibre, terminazioni e porte.';
  connect.disabled = entities.length < 2;
  connect.addEventListener('click', () => {
    try {
      connectOpticalEntities(state.project, from.value, to.value, kind.value);
      markDirty('Collegamento fibra/porta registrato');
      result.textContent = 'Collegamento ottico salvato. Totale: ' + state.project.fiberLinks.length + '.';
      toast('Collegamento ottico registrato', 'success');
    } catch (error) {
      result.textContent = error.message;
      toast(error.message, 'error');
    }
  });
  form.append(fromLabel, from, toLabel, to, kindLabel, kind, connect, result);
  body.append(form);

  const linkRows = state.project.fiberLinks.slice(-30).reverse().map(link => {
    const fromEntity = entities.find(entity => entity.id === link.fromId);
    const toEntity = entities.find(entity => entity.id === link.toId);
    return [fromEntity?.label || link.fromId, link.kind, toEntity?.label || link.toId];
  });
  reportSection(body, 'Ultimi collegamenti ottici', ['Da', 'Relazione', 'A'], linkRows, 'Nessun collegamento fibra/porta registrato.');
  const caveat = document.createElement('p');
  caveat.className = 'modal-copy';
  caveat.textContent = 'Ogni fibra è rappresentata come segmento con estremità A e B. Collega le terminazioni alle porte PON, agli ingressi/uscite splitter e alle porte utente PTE per abilitare i percorsi fibra-per-fibra nel budget ottico e nella simulazione dei guasti.';
  body.append(caveat);
  openModal({ eyebrow: 'INVENTARIO OTTICO', title: 'Fibre e porte', body, buttons: [{ label: 'Chiudi', primary: true }] });
}

function openOpticalBudget() {
  if (!state.opticalProfile) {
    toast('Profilo generic-ftth.json non caricato: controlla che il file sia pubblicato.', 'error');
    return;
  }
  const olts = state.project.features.filter(feature => feature.type === 'olt');
  const ptes = state.project.features.filter(feature => feature.type === 'pte');
  const body = document.createElement('div');
  const intro = document.createElement('p');
  intro.className = 'modal-copy';
  intro.textContent = 'Profilo: ' + (state.opticalProfile.name || state.opticalProfile.id)
    + '. Valori didattici, da sostituire con quelli dei componenti reali.';
  body.append(intro);
  const form = document.createElement('div');
  form.className = 'modal-field';
  const oltLabel = document.createElement('label');
  oltLabel.textContent = 'Centrale OLT';
  const olt = document.createElement('select');
  olt.className = 'text-input';
  const pteLabel = document.createElement('label');
  pteLabel.textContent = 'PTE / ROE';
  const pte = document.createElement('select');
  pte.className = 'text-input';
  for (const [features, select] of [[olts, olt], [ptes, pte]]) {
    for (const feature of features) {
      const option = document.createElement('option');
      option.value = feature.id;
      option.textContent = feature.properties?.label || feature.id;
      select.append(option);
    }
  }
  oltLabel.htmlFor = 'budget-olt';
  olt.id = 'budget-olt';
  pteLabel.htmlFor = 'budget-pte';
  pte.id = 'budget-pte';
  const calculate = document.createElement('button');
  calculate.type = 'button';
  calculate.className = 'button button-primary';
  calculate.textContent = 'Calcola budget';
  calculate.disabled = !olts.length || !ptes.length;
  const output = document.createElement('div');
  output.className = 'issue-list';
  calculate.addEventListener('click', () => {
    output.replaceChildren();
    try {
      const result = calculateOpticalBudget(state.project, olt.value, pte.value, state.opticalProfile);
      if (!result.reachable) {
        const warning = document.createElement('p');
        warning.className = 'modal-copy';
        warning.textContent = result.reason;
        output.append(warning);
        return;
      }
      const status = document.createElement('p');
      status.className = 'modal-copy';
      status.textContent = (result.acceptable ? 'Entro la soglia del profilo' : 'Fuori soglia o dati incompleti')
        + ' · perdita stimata ' + result.totalLossDb.toFixed(2) + ' dB / limite '
        + result.maxLossDb.toFixed(2) + ' dB · margine ' + result.marginDb.toFixed(2) + ' dB.'
        + (result.fiberRouteUsed ? ' · percorso fibra-per-fibra attivo.' : ' · stima dal grafo degli apparati.');
      output.append(status);
      reportSection(output, 'Percorso ottico', ['Ordine', 'Elemento'], result.pathLabels.map((label, index) => [index + 1, label]));
      if (result.fiberRoute) {
        reportSection(output, 'Tracciato delle fibre e porte', ['Ordine', 'Entità'], result.fiberRoute.fiberRouteLabels.map((label, index) => [index + 1, label]));
      }
      reportSection(output, 'Componenti del budget', ['Componente', 'Quantità', 'Perdita'],
        [
          ['Fibra', result.cableKm.toFixed(3) + ' km', result.fiberLossDb.toFixed(2) + ' dB'],
          ['Giunti attraversati', result.spliceCount, result.spliceLossDb.toFixed(2) + ' dB'],
          ['Connettori (assunti se non specificati)', result.connectorCount, result.connectorLossDb.toFixed(2) + ' dB'],
          ['Splitter', result.splitterBreakdown.length, result.splitterLossDb.toFixed(2) + ' dB'],
        ]);
      if (result.unknownSplitters.length) {
        const unknown = document.createElement('p');
        unknown.className = 'modal-copy';
        unknown.textContent = 'Splitter senza perdita definita nel profilo: ' + result.unknownSplitters.map(item => item.label + ' (' + item.ratio + ')').join(', ');
        output.append(unknown);
      }
      const note = document.createElement('p');
      note.className = 'modal-copy';
      note.textContent = result.note;
      output.append(note);
    } catch (error) {
      const message = document.createElement('p');
      message.className = 'modal-copy';
      message.textContent = error.message;
      output.append(message);
    }
  });
  if (!olts.length || !ptes.length) {
    const missing = document.createElement('p');
    missing.className = 'modal-copy';
    missing.textContent = 'Aggiungi almeno una centrale OLT e un PTE / ROE.';
    output.append(missing);
  }
  form.append(oltLabel, olt, pteLabel, pte, calculate);
  body.append(form, output);
  openModal({ eyebrow: 'CALCOLO OTTICO', title: 'Budget OLT → PTE', body, buttons: [{ label: 'Chiudi', primary: true }] });
}

function openCableCutSimulation() {
  const cables = state.project.features.filter(feature => feature.type === 'cable');
  const body = document.createElement('div');
  const intro = document.createElement('p');
  intro.className = 'modal-copy';
  intro.textContent = 'La simulazione rimuove un cavo dal grafo ottico e confronta i PTE raggiungibili prima e dopo il guasto.';
  const select = document.createElement('select');
  select.className = 'text-input';
  for (const cable of cables) {
    const option = document.createElement('option');
    option.value = cable.id;
    option.textContent = cable.properties?.label || cable.id;
    select.append(option);
  }
  const run = document.createElement('button');
  run.type = 'button';
  run.className = 'button button-primary';
  run.textContent = 'Simula interruzione';
  run.disabled = !cables.length;
  const output = document.createElement('div');
  output.className = 'issue-list';
  run.addEventListener('click', () => {
    output.replaceChildren();
    try {
      const result = simulateCableCut(state.project, select.value);
      const summary = document.createElement('p');
      summary.className = 'modal-copy';
      summary.textContent = 'PTE raggiungibili prima (grafo apparati): ' + result.baselinePteCount
        + ' · PTE isolati dopo il taglio: ' + result.affectedPtes.length
        + ' · edifici sicuramente coinvolti: ' + result.affectedBuildings.length
        + (result.fiberImpact.available ? ' · PTE senza percorso fibra-per-fibra: ' + result.fiberImpact.affectedPtes.length : ' · inventario fibra-per-fibra non ancora collegato') + '.';
      output.append(summary);
      reportSection(output, 'PTE che perdono il percorso nel grafo apparati', ['PTE'], result.affectedPtes.map(item => [item.label]));
      reportSection(output, 'PTE che perdono la continuità fibra-per-fibra', ['PTE'], result.fiberImpact.affectedPtes.map(item => [item.label]));
      reportSection(output, 'Edifici coinvolti', ['Edificio'], result.affectedBuildings.map(item => [item.label]));
      const fiberNote = document.createElement('p');
      fiberNote.className = 'modal-copy';
      fiberNote.textContent = result.fiberImpact.note;
      output.append(fiberNote);
      const note = document.createElement('p');
      note.className = 'modal-copy';
      note.textContent = result.note;
      output.append(note);
    } catch (error) {
      const message = document.createElement('p');
      message.className = 'modal-copy';
      message.textContent = error.message;
      output.append(message);
    }
  });
  if (!cables.length) {
    const empty = document.createElement('p');
    empty.className = 'modal-copy';
    empty.textContent = 'Il progetto non contiene cavi ottici da interrompere.';
    output.append(empty);
  }
  body.append(intro, select, run, output);
  openModal({ eyebrow: 'SIMULAZIONE GUASTI', title: 'Interruzione di un cavo ottico', body, buttons: [{ label: 'Chiudi', primary: true }] });
}


function startFtthChallenge() {
  if (!map || !state.project) {
    toast('Impossibile avviare l’esercitazione: la mappa non è disponibile.', 'error');
    return;
  }
  let source = state.project.features.find(feature => feature.type === 'olt');
  if (!source) {
    const center = map.getProjectView().center;
    source = createFeature('olt', { type: 'Point', coordinates: center }, {
      label: 'Centrale TLC / POP · OLT — Origine esercitazione',
      notes: 'Nodo sintetico inserito per l’esercitazione FTTH. Non rappresenta una centrale reale o una posizione verificata sul campo.',
      attributes: { ponPorts: 16, exerciseAnchor: true },
    });
    state.project.features.push(source);
  }
  ensureOpticalInventory(state.project);
  state.project.settings.challenge = {
    active: true,
    score: 0,
    ruleStates: {},
    activeMistakes: [],
    resolvedMistakes: [],
    events: [],
    startedAt: new Date().toISOString(),
  };
  map.loadProject(state.project);
  map.selectById(source.id);
  setMobilePanel('map');
  renderAll();
  markDirty('Esercitazione FTTH avviata · collega la centrale alla rete di accesso');
  toast('Esercitazione FTTH avviata. La centrale iniziale è pronta.', 'success');
}

function openChallengeModal() {
  if (!state.project) return;
  if (state.project.settings?.challenge?.active) updateChallengeScore();
  const session = state.project.settings?.challenge;
  const active = Boolean(session?.active);
  const evaluation = evaluateChallenge(state.project);
  const metrics = measureProject(state.project);
  const body = document.createElement('div');

  const summary = document.createElement('div');
  summary.className = 'challenge-summary';
  const score = document.createElement('strong');
  score.className = 'challenge-summary-score';
  const totalScore = Math.round(session?.score || 0);
  score.textContent = active ? `${totalScore > 0 ? '+' : totalScore < 0 ? '-' : ''}${Math.abs(totalScore)} PT` : '—';
  if (active && session.score < 0) score.classList.add('negative');
  const copy = document.createElement('div');
  const title = document.createElement('strong');
  title.textContent = active ? 'Punteggio missione' : 'Missione non avviata';
  const description = document.createElement('p');
  description.textContent = active
    ? 'Il punteggio combina obiettivi completati, errori tecnici attivi e bonus per le correzioni.'
    : 'Avvia una simulazione di progettazione FTTH: verrà inserito un nodo centrale didattico al centro della mappa corrente.';
  copy.append(title, description);
  summary.append(score, copy);
  body.append(summary);

  const distances = document.createElement('div');
  distances.className = 'challenge-distance-grid';
  for (const [label, value] of [
    ['Strade', metrics.roadKm],
    ['Cavi ottici', metrics.cableKm],
    ['Cavidotti', metrics.ductKm],
  ]) {
    const item = document.createElement('div');
    item.className = 'challenge-distance';
    const number = document.createElement('strong');
    number.textContent = `${value.toFixed(3)} km`;
    const caption = document.createElement('span');
    caption.textContent = label;
    item.append(number, caption);
    distances.append(item);
  }
  body.append(distances);

  const explanation = document.createElement('p');
  explanation.className = 'challenge-copy';
  explanation.textContent = 'Catena richiesta: Centrale OLT → cavo Primario → Armadio → Splitter → cavo Distribuzione → PTE/ROE → cavo Derivazione utente → Accesso edificio. Ogni freccia va registrata con la relazione “Alimenta” nel verso indicato.';
  body.append(explanation);

  const hintsHeading = document.createElement('div');
  hintsHeading.className = 'challenge-section-title';
  hintsHeading.textContent = 'SUGGERIMENTI OPERATIVI';
  body.append(hintsHeading);
  const hintsList = document.createElement('div');
  hintsList.className = 'challenge-hint-list';
  const hints = active ? getChallengeHints(state.project) : [{
    title: 'Prima inquadra l’area di progetto',
    detail: 'Sposta e ingrandisci la mappa sulla zona di lavoro, poi avvia l’esercitazione: verrà collocata una Centrale TLC / OLT didattica al centro della vista.',
    kind: 'next',
  }];
  for (const hint of hints) {
    const row = document.createElement('div');
    row.className = `challenge-hint ${hint.kind || 'next'}`;
    const marker = document.createElement('b');
    marker.textContent = hint.kind === 'correction' ? 'FIX' : hint.kind === 'complete' ? 'OK' : 'HINT';
    const text = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = hint.title;
    const detail = document.createElement('p');
    detail.textContent = hint.detail;
    text.append(title, detail);
    row.append(marker, text);
    hintsList.append(row);
  }
  body.append(hintsList);

  if (active) {
    const objectivesHeading = document.createElement('div');
    objectivesHeading.className = 'challenge-section-title';
    objectivesHeading.textContent = 'OBIETTIVI E PUNTEGGIO';
    body.append(objectivesHeading);
    const objectiveList = document.createElement('div');
    objectiveList.className = 'challenge-objective-list';
    for (const objective of evaluation.objectives) {
      const row = document.createElement('div');
      row.className = `challenge-objective ${objective.complete ? 'complete' : objective.optional ? 'optional' : 'pending'}`;
      const marker = document.createElement('span');
      marker.className = 'challenge-objective-marker';
      marker.textContent = objective.complete ? '✓' : objective.optional ? '○' : '·';
      const text = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = objective.title;
      const detail = document.createElement('p');
      detail.textContent = objective.detail;
      text.append(name, detail);
      const points = document.createElement('b');
      points.textContent = objective.complete ? `+${objective.points} PT` : objective.available === false ? 'FACOLTATIVO' : `+${objective.points} PT`;
      row.append(marker, text, points);
      objectiveList.append(row);
    }
    body.append(objectiveList);

    const mistakesHeading = document.createElement('div');
    mistakesHeading.className = 'challenge-section-title';
    mistakesHeading.textContent = `ERRORI TECNICI · ${evaluation.mistakes.length}`;
    body.append(mistakesHeading);
    const mistakesList = document.createElement('div');
    mistakesList.className = 'challenge-mistake-list';
    if (!evaluation.mistakes.length) {
      const okay = document.createElement('p');
      okay.className = 'challenge-empty';
      okay.textContent = 'Nessun errore tecnico attivo.';
      mistakesList.append(okay);
    }
    for (const mistake of evaluation.mistakes) {
      const row = document.createElement('div');
      row.className = 'challenge-mistake';
      const points = document.createElement('b');
      points.textContent = `-${mistake.points} PT`;
      const text = document.createElement('div');
      const name = document.createElement('strong');
      name.textContent = mistake.title;
      const detail = document.createElement('p');
      detail.textContent = mistake.detail;
      text.append(name, detail);
      row.append(points, text);
      if (mistake.featureId) row.addEventListener('click', () => {
        $('#modal-dialog').close();
        map?.selectById(mistake.featureId);
      });
      mistakesList.append(row);
    }
    body.append(mistakesList);

    const eventsHeading = document.createElement('div');
    eventsHeading.className = 'challenge-section-title';
    eventsHeading.textContent = 'REGISTRO PUNTI';
    body.append(eventsHeading);
    const eventsList = document.createElement('div');
    eventsList.className = 'challenge-event-list';
    const events = (session.events || []).slice(0, 8);
    if (!events.length) {
      const empty = document.createElement('p');
      empty.className = 'challenge-empty';
      empty.textContent = 'Completa il primo obiettivo per registrare i punti.';
      eventsList.append(empty);
    }
    for (const event of events) {
      const row = document.createElement('div');
      row.className = `challenge-event ${event.delta >= 0 ? 'positive' : 'negative'}`;
      const points = document.createElement('b');
      points.textContent = `${event.delta > 0 ? '+' : '-'}${Math.abs(event.delta)} PT`;
      const text = document.createElement('div');
      text.className = 'challenge-event-copy';
      const title = document.createElement('strong');
      title.textContent = event.title;
      const detail = document.createElement('small');
      detail.textContent = event.detail || '';
      text.append(title, detail);
      row.append(points, text);
      eventsList.append(row);
    }
    body.append(eventsList);
  } else {
    const startNote = document.createElement('p');
    startNote.className = 'challenge-copy';
    startNote.textContent = 'Prima di avviare, sposta e ingrandisci la mappa sull’area in cui vuoi collocare il nodo iniziale: il punto didattico verrà inserito al centro della vista. Puoi usare lo scenario OSM di Palermo o disegnare una tua base cartografica.';
    body.append(startNote);
  }

  const manual = document.createElement('a');
  manual.className = 'challenge-manual-link';
  manual.href = 'https://github.com/ElperLFY/Fiber-Connect/blob/Major-Fix/docs/manuale-utente.md';
  manual.target = '_blank';
  manual.rel = 'noopener';
  manual.textContent = 'Apri il manuale completo di Fiber-Connect ↗';
  body.append(manual);

  openModal({
    eyebrow: 'FTTH LAB · PIANIFICAZIONE RETE',
    title: 'Esercitazione FTTH',
    body,
    buttons: active
      ? [{ label: 'Chiudi', primary: true }]
      : [{ label: 'Avvia esercitazione', primary: true, action: startFtthChallenge }, { label: 'Chiudi' }],
  });
}
bind('#open-challenge-button', 'click', openChallengeModal);
bind('#challenge-hint-button', 'click', openChallengeModal);

bind('#modal-close-button', 'click', () => $('#modal-dialog').close());
bind('#new-project-button', 'click', () => {
  const wrap = document.createElement('div'); wrap.className = 'modal-field';
  const label = document.createElement('label'); label.textContent = 'Nome progetto';
  const input = document.createElement('input'); input.className = 'text-input'; input.id = 'new-project-name'; input.value = 'Nuovo progetto FTTH'; input.maxLength = 120; label.htmlFor = input.id; wrap.append(label, input);
  openModal({ title: 'Crea progetto', body: wrap, buttons: [
    { label: 'Annulla' },
    { label: 'Crea progetto', primary: true, action: async () => {
      await persistProject(); const project = createProject(input.value); state.project = project; state.selectedId = null;
      if (map) { map.loadProject(project); map.setProjectView(project.settings.map); } setStoredProjectId(project.id); await persistProject(); renderAll(); toast('Nuovo progetto creato', 'success');
    } },
  ] });
  input.focus(); input.select();
});
bind('#rename-project-button', 'click', () => {
  const wrap = document.createElement('div'); wrap.className = 'modal-field'; const label = document.createElement('label'); label.textContent = 'Nome progetto';
  const input = document.createElement('input'); input.className = 'text-input'; input.value = state.project.name; input.maxLength = 120; wrap.append(label, input);
  openModal({ title: 'Rinomina progetto', body: wrap, buttons: [{ label: 'Annulla' }, { label: 'Salva nome', primary: true, action: () => { state.project.name = input.value.trim() || 'Progetto senza titolo'; renderProjectName(); markDirty('Progetto rinominato'); } }] });
});

bind('#modify-geometry-button', 'click', () => {
  if (!map || !state.selectedId) { toast('Seleziona prima un elemento da modificare.'); return; }
  const enabled = !map.geometryEditing;
  if (!map.setGeometryEditing(enabled)) {
    toast('Impossibile attivare la modifica: seleziona un elemento visibile.', 'error');
    return;
  }
  $('#modify-geometry-button').classList.toggle('active', enabled);
  setStatus(enabled ? 'Modifica geometria attiva · trascina i vertici' : 'Modifica geometria terminata');
});
bind('#undo-edit-button', 'click', () => {
  if (map?.undoGeometry()) setStatus('Ultima modifica geometrica annullata');
});
bind('#redo-edit-button', 'click', () => {
  if (map?.redoGeometry()) setStatus('Modifica geometrica ripristinata');
});
bind('#open-material-report-button', 'click', openMaterialReport);
bind('#open-optical-inventory-button', 'click', openOpticalInventory);
bind('#open-optical-budget-button', 'click', openOpticalBudget);
bind('#open-cable-cut-button', 'click', openCableCutSimulation);
bind('#validate-button', 'click', runValidation);
bind('#open-validation-button', 'click', runValidation);
function runValidation() {
  state.lastValidation = validateProject(state.project);
  const counts = { error: 0, warning: 0, info: 0 }; state.lastValidation.forEach(issue => counts[issue.severity]++);
  const body = document.createElement('div');
  const summary = document.createElement('p'); summary.className = 'modal-copy';
  summary.textContent = `${state.lastValidation.length} segnalazioni: ${counts.error} errori, ${counts.warning} avvisi, ${counts.info} informative.`; body.append(summary);
  const list = document.createElement('div'); list.className = 'issue-list';
  if (!state.lastValidation.length) { const okay = document.createElement('div'); okay.className = 'issue-row'; okay.innerHTML = '<span class="issue-mark">✓</span><div><strong>Nessun problema strutturale rilevato</strong><p>È un controllo strutturale, non un certificato di conformità ottica o un’autorizzazione alla costruzione.</p></div>'; list.append(okay); }
  for (const issue of state.lastValidation) {
    const row = document.createElement('div'); row.className = 'issue-row';
    const mark = document.createElement('span'); mark.className = `issue-mark ${issue.severity}`; mark.textContent = issue.severity.toUpperCase();
    const copy = document.createElement('div'); const title = document.createElement('strong'); title.textContent = issue.title;
    const description = document.createElement('p'); description.textContent = `${issue.code} · ${issue.message}`; copy.append(title, description); row.append(mark, copy);
    if (issue.featureId) row.addEventListener('click', () => { $('#modal-dialog').close(); if (map) map.selectById(issue.featureId); else toast('Mappa non disponibile.', 'error'); });
    list.append(row);
  }
  body.append(list); openModal({ eyebrow: 'CONTROLLI TECNICI', title: 'Rapporto di verifica', body, buttons: [{ label: 'Chiudi', primary: true }] });
  setStatus(`Verifica completata · ${counts.error} errori, ${counts.warning} avvisi`);
}

bind('#open-asset-list-button', 'click', () => {
  const body = document.createElement('div');
  const table = document.createElement('table'); table.className = 'modal-table';
  const head = document.createElement('thead'); head.innerHTML = '<tr><th>ELEMENTO</th><th>TIPO</th><th>STATO</th></tr>'; table.append(head);
  const tbody = document.createElement('tbody');
  for (const feature of state.project.features) {
    const tr = document.createElement('tr'); const name = document.createElement('td'); name.textContent = feature.properties.label;
    const type = document.createElement('td'); type.textContent = ASSET_TYPES[feature.type].label;
    const status = document.createElement('td'); status.textContent = statusLabel(feature.properties.status); tr.append(name, type, status);
    tr.style.cursor = 'pointer'; tr.addEventListener('click', () => { $('#modal-dialog').close(); if (map) map.selectById(feature.id); else toast('Mappa non disponibile.', 'error'); }); tbody.append(tr);
  }
  if (!state.project.features.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 3; td.textContent = 'Il progetto non contiene ancora elementi.'; tr.append(td); tbody.append(tr); }
  table.append(tbody); body.append(table); openModal({ title: 'Registro elementi', body, buttons: [{ label: 'Esporta CSV', action: () => exportAssetCsv(state.project) }, { label: 'Chiudi', primary: true }] });
});
bind('#open-relations-button', 'click', () => {
  const body = document.createElement('div'); const table = document.createElement('table'); table.className = 'modal-table';
  table.innerHTML = '<thead><tr><th>DA</th><th>RELAZIONE</th><th>A</th><th>AZIONI</th></tr></thead>';
  const tbody = document.createElement('tbody');
  const byId = new Map(state.project.features.map(feature => [feature.id, feature]));
  for (const relation of state.project.relationships) {
    const tr = document.createElement('tr');
    for (const value of [
      byId.get(relation.from)?.properties.label || 'Elemento mancante',
      RELATIONSHIP_TYPES[relation.kind] || relation.kind,
      byId.get(relation.to)?.properties.label || 'Elemento mancante',
    ]) {
      const td = document.createElement('td'); td.textContent = value; tr.append(td);
    }
    const actions = document.createElement('td');
    actions.append(createRelationshipDeleteButton(relation.id, () => {
      tr.remove();
      if (!state.project.relationships.length) {
        const emptyRow = document.createElement('tr');
        const emptyCell = document.createElement('td');
        emptyCell.colSpan = 4;
        emptyCell.textContent = 'Nessuna relazione registrata.';
        emptyRow.append(emptyCell);
        tbody.append(emptyRow);
      }
    }));
    tr.append(actions);
    tbody.append(tr);
  }
  if (!state.project.relationships.length) {
    const tr = document.createElement('tr');
    const td = document.createElement('td'); td.colSpan = 4;
    td.textContent = 'Nessuna relazione registrata.';
    tr.append(td); tbody.append(tr);
  }
  table.append(tbody); body.append(table);
  openModal({ title: 'Relazioni di rete', body, buttons: [{ label: 'Chiudi', primary: true }] });
});

bind('#add-relationship-button', 'click', () => {
  if (!state.selectedId) return;
  const selectedFeature = state.project.features.find(feature => feature.id === state.selectedId);
  if (!selectedFeature) return;
  const candidates = state.project.features.filter(feature => feature.id !== state.selectedId);
  if (!candidates.length) { toast('Aggiungi un altro elemento prima di creare una relazione.'); return; }
  const wrap = document.createElement('div');
  const nodeLabel = document.createElement('label'); nodeLabel.className = 'field-label'; nodeLabel.textContent = 'Elemento collegato';
  const node = document.createElement('select'); node.className = 'text-input'; candidates.forEach(feature => { const option = document.createElement('option'); option.value = feature.id; option.textContent = `${feature.properties.label} (${ASSET_TYPES[feature.type].label})`; node.append(option); });
  const kindLabel = document.createElement('label'); kindLabel.className = 'field-label'; kindLabel.textContent = 'Tipo di relazione';
  const kind = document.createElement('select'); kind.className = 'text-input';
  for (const [value, label] of Object.entries(RELATIONSHIP_TYPES)) { const option = document.createElement('option'); option.value = value; option.textContent = label; kind.append(option); }
  const relationHint = document.createElement('p');
  relationHint.className = 'modal-copy';
  const isContainmentHost = feature => feature?.type === 'duct' || feature?.type === 'chamber';
  const updateRelationHint = () => {
    const targetFeature = candidates.find(feature => feature.id === node.value);
    relationHint.textContent = kind.value === 'spliced_to'
      ? 'Giunzione ottica: collega un Cavo ottico a un Giunto ottico con “Giuntato a”. Ripeti per ogni tratta che entra nel giunto: il percorso ottico potrà proseguire da un cavo all’altro attraverso il giunto.'
      : kind.value === 'feeds'
        ? 'Alimenta è direzionale: l’origine deve essere l’elemento a monte e la destinazione quello a valle.'
        : kind.value === 'contains' && isContainmentHost(selectedFeature) && !isContainmentHost(targetFeature)
          ? 'Il cavidotto o la cameretta selezionati conterranno l’elemento scelto. La relazione sarà registrata dal contenuto verso il contenitore.'
          : kind.value === 'contains' && isContainmentHost(targetFeature) && !isContainmentHost(selectedFeature)
            ? 'L’elemento selezionato sarà contenuto nel cavidotto o nella cameretta scelti. La relazione sarà registrata dal contenuto verso il contenitore.'
            : kind.value === 'contains'
              ? '“Contiene” viene registrato dal contenuto verso il contenitore: scegli un cavo e un cavidotto o una cameretta.'
              : 'La relazione registra un collegamento esplicito tra i due elementi; la sola vicinanza sulla mappa non basta.';
  };
  kind.addEventListener('change', updateRelationHint);
  node.addEventListener('change', updateRelationHint);
  wrap.append(nodeLabel, node, kindLabel, kind, relationHint);
  updateRelationHint();
  openModal({ title: 'Aggiungi relazione', body: wrap, buttons: [{ label: 'Annulla' }, { label: 'Crea relazione', primary: true, action: () => {
    const targetFeature = candidates.find(feature => feature.id === node.value);
    if (!targetFeature) { toast('Elemento collegato non più disponibile.', 'error'); return; }
    const endpoints = orientRelationshipEndpoints(selectedFeature, targetFeature, kind.value);
    const existing = state.project.relationships.some(item => item.from === endpoints.from && item.to === endpoints.to && item.kind === kind.value);
    if (existing) { toast('Questa relazione esiste già.'); return; }
    state.project.relationships.push(createRelationship(endpoints.from, endpoints.to, kind.value)); renderFeatureRelationships(state.selectedId); markDirty('Relazione di rete aggiunta'); toast('Relazione aggiunta', 'success');
  } }] });
});

// Keep a compact route query helper available to the first engineering tools.
window.FiberConnect = Object.freeze({
  getProject: () => structuredClone(state.project),
  validate: () => validateProject(state.project),
  findOpticalPath: (from, to) => findPath(state.project, from, to, { opticalOnly: true }),
});

window.addEventListener('resize', () => map?.updateSize());
window.addEventListener('beforeunload', event => { if (state.dirty) { event.preventDefault(); event.returnValue = ''; } });
boot();
