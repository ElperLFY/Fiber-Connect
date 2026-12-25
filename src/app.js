import { ASSET_TYPES, RELATIONSHIP_TYPES, createFeature, createProject, createRelationship, createId, normalizeProject } from './core/schema.js';
import { saveProject, loadProject, listProjects, deleteProject } from './core/store.js';
import { exportAssetCsv, exportProjectFile, importProjectFile } from './io/projectIO.js';
import { validateProject } from './network/validation.js';
import { getRelationshipsFor, findPath, orientRelationshipEndpoints } from './network/graph.js';
import { evaluateChallenge, getChallengeHints, measureProject, updateChallengeRating } from './network/challenge.js?v=20261225-hint-candidate-fix-01';
import { PALERMO_CENTRO_SCENARIO, loadPalermoCentroScenario } from './scenarios/palermoCentro.js';
import { createEventBindings } from './ui/events.js';
import { ensureOpticalInventory, connectOpticalEntities, removeOpticalInventoryForAsset } from './network/optics.js';
import { buildMaterialTakeoff } from './network/engineering.js';
import { loadOpticalProfile, calculateOpticalBudget } from './network/opticalBudget.js';
import { simulateCableCut } from './network/faultSimulation.js';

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
    const { MapController } = await import('./map/MapController.js?v=20261225-editor-history-01');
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
    onSelect: renderInspector,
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
  if (type === 'building_footprint') return { source: 'manual', buildingType: 'residential', levels: null, heightM: null, buildingUse: '', addressStreet: '', addressNumber: '', material: '' };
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
    ? 'Tocca per posizionare. Vicino a un Cavo ottico visibile, il punto si aggancia al centro della linea.'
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

function renderInspector(id) {
  state.selectedId = id;
  if (id && window.matchMedia('(max-width: 900px)').matches) setMobilePanel('inspector');
  const feature = state.project?.features.find(item => item.id === id);
  $('#inspector-empty').classList.toggle('hidden', Boolean(feature));
  $('#inspector-form').classList.toggle('hidden', !feature);
  const modifyButton = $('#modify-geometry-button');
  if (modifyButton) {
    modifyButton.disabled = !feature;
    modifyButton.classList.toggle('active', Boolean(map?.geometryEditing && feature));
  }
  if (!feature) { $('#inspector-title').textContent = 'Proprietà'; return; }
  const definition = ASSET_TYPES[feature.type];
  $('#inspector-title').textContent = definition.label;
  $('#selected-type-name').textContent = definition.label;
  $('#selected-type-icon').textContent = definition.symbol;
  $('#selected-asset-id').textContent = feature.id;
  $('#selected-status-pill').textContent = statusLabel(feature.properties.status || 'planned');
  $('#feature-label').value = feature.properties.label || '';
  $('#feature-status').value = feature.properties.status || 'planned';
  $('#feature-notes').value = feature.properties.notes || '';
  renderDynamicAttributes(feature);
  const geometry = feature.geometry;
  const geometryLabels = { Point: 'Punto', LineString: 'Linea', Polygon: 'Poligono' };
  let coordinates;
  if (geometry.type === 'Point') {
    coordinates = geometry.coordinates.map(value => Number(value).toFixed(6)).join(', ');
  } else if (geometry.type === 'Polygon') {
    const outerRing = geometry.coordinates[0] || [];
    const outerVertices = outerRing.length > 1 ? outerRing.length - 1 : outerRing.length;
    coordinates = `${outerVertices} vertici esterni · ${geometry.coordinates.length} anelli`;
  } else {
    coordinates = `${geometry.coordinates.length} vertici`;
  }
  $('#geometry-meta').textContent = `${geometryLabels[geometry.type] || geometry.type} · ${coordinates}`;
  renderFeatureRelationships(feature.id);
}
function renderDynamicAttributes(feature) {
  const container = $('#dynamic-attributes'); container.replaceChildren();
  const attributes = feature.properties.attributes || {};
  const fields = attributeDefinitions(feature.type);
  if (!fields.length) return;
  const title = document.createElement('div'); title.className = 'section-heading'; title.style.margin = '15px 0 6px'; title.textContent = 'ATTRIBUTI TECNICI'; container.append(title);
  for (const field of fields) {
    const label = document.createElement('label'); label.className = 'field-label'; label.textContent = field.label; label.htmlFor = `attribute-${field.key}`; container.append(label);
    let input;
    if (field.options) {
      input = document.createElement('select'); input.className = 'text-input';
      for (const option of field.options) { const opt = document.createElement('option'); opt.value = option.value; opt.textContent = option.label; input.append(opt); }
    } else {
      input = document.createElement('input'); input.className = 'text-input'; input.type = field.type || 'text';
      if (field.type === 'number') { input.min = field.min ?? 0; input.step = field.step ?? 1; }
    }
    input.id = `attribute-${field.key}`; input.dataset.attribute = field.key; input.value = attributes[field.key] ?? field.default ?? '';
    container.append(input);
  }
}
function attributeDefinitions(type) {
  const common = { status: [] };
  const definitions = {
    cable: [
      { key: 'fiberCount', label: 'Numero di fibre', type: 'number', min: 1, default: 48 },
      { key: 'cableCategory', label: 'Tipologia cavo', options: [{ value: 'feeder', label: 'Primario (feeder)' }, { value: 'distribution', label: 'Distribuzione' }, { value: 'drop', label: 'Derivazione utente' }, { value: 'backbone', label: 'Dorsale' }] },
      { key: 'installation', label: 'Modalità di posa', options: [{ value: 'underground', label: 'Interrata' }, { value: 'aerial', label: 'Aerea' }, { value: 'indoor', label: 'Interna' }] },
    ],
    duct: [{ key: 'capacity', label: 'Posti cavo disponibili (dichiarati)', type: 'number', min: 0, default: 4 }, { key: 'material', label: 'Materiale', type: 'text', default: 'HDPE' }, { key: 'diameterMm', label: 'Diametro interno (mm)', type: 'number', min: 0, step: 0.1 }],
    chamber: [{ key: 'capacity', label: 'Capacità elemento (dichiarata)', type: 'number', min: 0, default: 8 }, { key: 'chamberType', label: 'Tipo di cameretta', options: [{ value: 'handhole', label: 'Pozzetto' }, { value: 'manhole', label: 'Cameretta ispezionabile' }, { value: 'joint-box', label: 'Cassetta di giunzione' }] }],
    cabinet: [{ key: 'capacity', label: 'Capacità fibre / porte (dichiarata)', type: 'number', min: 0, default: 288 }, { key: 'cabinetType', label: 'Funzione armadio', options: [{ value: 'distribution', label: 'Distribuzione' }, { value: 'aggregation', label: 'Aggregazione' }, { value: 'cross-connect', label: 'Permutazione' }] }],
    splitter: [{ key: 'splitterRatio', label: 'Rapporto di divisione', options: ['1:2', '1:4', '1:8', '1:16', '1:32', '1:64'].map(value => ({ value, label: value })) }, { key: 'technology', label: 'Componente', type: 'text', default: 'passive' }],
    pte: [{ key: 'portCount', label: 'Porte di terminazione', type: 'number', min: 1, default: 16 }],
    pcn: [{ key: 'serviceArea', label: 'Area servita', type: 'text' }, { key: 'handoffCapacity', label: 'Capacità di consegna', type: 'number', min: 0 }],
    olt: [{ key: 'ponPorts', label: 'Porte PON', type: 'number', min: 1 }],
    road: [
      { key: 'roadClass', label: 'Classe stradale / tag highway', type: 'text' },
      { key: 'surface', label: 'Pavimentazione', type: 'text' },
      { key: 'lanes', label: 'Numero corsie', type: 'number', min: 1 },
      { key: 'maxspeed', label: 'Limite di velocità', type: 'text' },
      { key: 'widthM', label: 'Larghezza (m)', type: 'number', min: 0, step: 0.1 },
    ],
    building_footprint: [
      { key: 'buildingType', label: 'Tipologia edificio', type: 'text' },
      { key: 'buildingUse', label: 'Destinazione d’uso', type: 'text' },
      { key: 'levels', label: 'Numero piani', type: 'number', min: 0 },
      { key: 'heightM', label: 'Altezza (m)', type: 'number', min: 0, step: 0.1 },
      { key: 'addressStreet', label: 'Via', type: 'text' },
      { key: 'addressNumber', label: 'Numero civico', type: 'text' },
      { key: 'material', label: 'Materiale', type: 'text' },
    ],
  };
  return definitions[type] || [];
}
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

async function loadPalermoScenario() {
  if (!map) { toast('Scenario non caricabile: la mappa non è stata caricata.', 'error'); return; }
  const button = $('#load-palermo-scenario-button');
  if (button?.disabled) return;
  if (button) { button.disabled = true; button.textContent = 'Caricamento dati…'; }
  setStatus('Importazione edifici e strade dall’area attualmente visibile…');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 60000);
  try {
    const result = await loadPalermoCentroScenario({ signal: controller.signal, bounds: map.getCurrentExtent4326() });
    const existing = new Set(state.project.features.map(feature => feature.properties?.attributes?.osmRef).filter(Boolean));
    const additions = result.features.filter(feature => !existing.has(feature.properties.attributes.osmRef));
    if (!additions.length) {
      setStatus('Area già importata: le geometrie OSM presenti sono state conservate.');
      map.updateSize();
      setMobilePanel('map');
      markDirty('Scenario di Palermo già presente: inquadratura ripristinata');
      toast('Lo scenario è già presente. Ho ripristinato la vista dell’area.', 'success');
      return;
    }
    state.project.features.push(...additions);
    state.project.settings.map = map.getProjectView();
    state.project.metadata.source = 'Fiber-Connect / OpenStreetMap';
    state.project.metadata.notes = `Geometrie OSM importate dall’area visibile: ${result.bounds.west.toFixed(5)}, ${result.bounds.south.toFixed(5)} – ${result.bounds.east.toFixed(5)}, ${result.bounds.north.toFixed(5)}. Dati non verificati sul campo.`;
    map.loadProject(state.project);
    map.setProjectView(state.project.settings.map);
    map.setBasemap('satellite');
    map.updateSize();
    renderAll();
    setMobilePanel('map');
    markDirty(`Scenario Palermo caricato · ${additions.filter(item => item.type === 'building_footprint').length} edifici e ${additions.filter(item => item.type === 'road').length} strade aggiunti`);
    toast(`Importati ${additions.filter(item => item.type === 'building_footprint').length} edifici e ${additions.filter(item => item.type === 'road').length} strade da OpenStreetMap.`, 'success');
  } catch (error) {
    toast(error.message || 'Impossibile importare l’area visibile.', 'error');
    setStatus('Caricamento scenario non riuscito');
  } finally {
    clearTimeout(timeout);
    if (button) { button.disabled = false; button.textContent = 'Importa OSM nell’area visibile'; }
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

async function activateImportedProject(project, { overwrite = false } = {}) {
  await persistProject();
  await saveProject(project, { overwrite });
  state.project = normalizeProject(project);
  ensureOpticalInventory(state.project);
  state.selectedId = null;
  state.dirty = false;
  setStoredProjectId(state.project.id);
  if (map) { map.loadProject(state.project); map.setProjectView(state.project.settings.map); }
  renderAll();
  setSaveState('Salvato in locale');
  setStatus('Progetto importato e salvato localmente');
  toast(overwrite ? 'Progetto locale sostituito dopo conferma' : 'Progetto importato senza sovrascrivere dati locali', 'success');
}

async function switchToStoredProject(id) {
  await persistProject();
  const project = await loadProject(id);
  if (!project) throw new Error('Il progetto selezionato non esiste più nell’archivio locale.');
  state.project = normalizeProject(project);
  ensureOpticalInventory(state.project);
  state.selectedId = null;
  state.dirty = false;
  setStoredProjectId(state.project.id);
  if (map) { map.loadProject(state.project); map.setProjectView(state.project.settings.map); }
  renderAll();
  setSaveState('Salvato in locale');
  setStatus('Progetto aperto · ' + state.project.name);
  toast('Aperto “' + state.project.name + '”', 'success');
}

async function removeStoredProject(id) {
  const target = await loadProject(id);
  if (!target) { toast('Il progetto è già stato eliminato.', 'error'); return; }
  if (!confirm('Eliminare definitivamente “' + target.name + '” dall’archivio di questo browser? Questa operazione non può essere annullata.')) return;
  const wasActive = state.project?.id === id;
  if (wasActive) await persistProject();
  await deleteProject(id);
  if (wasActive) {
    const remaining = await listProjects();
    state.project = remaining[0] ? normalizeProject(remaining[0]) : createProject('Nuovo progetto FTTH');
    state.selectedId = null;
    setStoredProjectId(state.project.id);
    if (map) { map.loadProject(state.project); map.setProjectView(state.project.settings.map); }
    await saveProject(state.project, { overwrite: true });
    state.dirty = false;
    renderAll();
  }
  toast('Progetto eliminato', 'success');
  if ($('#modal-dialog').open) $('#modal-dialog').close();
  await openProjectLibrary();
}

async function openProjectLibrary() {
  const projects = await listProjects();
  const body = document.createElement('div');
  body.className = 'project-library';
  if (!projects.length) {
    const empty = document.createElement('p');
    empty.className = 'modal-copy';
    empty.textContent = 'Nessun progetto salvato in questo browser.';
    body.append(empty);
  }
  for (const project of projects) {
    const row = document.createElement('div');
    row.className = 'project-library-row';
    const copy = document.createElement('div');
    copy.className = 'project-library-copy';
    const title = document.createElement('strong');
    title.textContent = project.name || 'Progetto senza titolo';
    const meta = document.createElement('small');
    const changed = project.updatedAt ? new Date(project.updatedAt).toLocaleString('it-IT') : 'data non disponibile';
    meta.textContent = (project.features?.length || 0) + ' elementi · ultima modifica ' + changed + (project.id === state.project?.id ? ' · APERTO' : '');
    copy.append(title, meta);
    const actions = document.createElement('div');
    actions.className = 'project-library-actions';
    const open = document.createElement('button');
    open.className = 'button button-primary';
    open.type = 'button';
    open.textContent = project.id === state.project?.id ? 'Attivo' : 'Apri';
    open.disabled = project.id === state.project?.id;
    open.addEventListener('click', async () => {
      try { await switchToStoredProject(project.id); $('#modal-dialog').close(); }
      catch (error) { toast(error.message, 'error'); }
    });
    const remove = document.createElement('button');
    remove.className = 'button button-danger-quiet';
    remove.type = 'button';
    remove.textContent = 'Elimina';
    remove.addEventListener('click', () => removeStoredProject(project.id).catch(error => toast(error.message, 'error')));
    actions.append(open, remove);
    row.append(copy, actions);
    body.append(row);
  }
  openModal({ eyebrow: 'ARCHIVIO LOCALE', title: 'Progetti salvati', body, buttons: [{ label: 'Chiudi', primary: true }] });
}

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
      ['Cavi ottici', totals.cableKm.toFixed(3), 'km'],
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
  reportSection(body, 'Cavi per categoria e fibre', ['Categoria', 'Fibre', 'Tratte', 'Lunghezza', 'Fibra-km'],
    report.cableGroups.map(item => [item.category, item.fibres, item.count, item.lengthKm.toFixed(3) + ' km', item.fibreKm.toFixed(3)]));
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
    ...(state.project.fiberTerminations || []).map(termination => {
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

function openModal({ eyebrow = 'PROGETTO', title, body, buttons = [] }) {
  $('#modal-eyebrow').textContent = eyebrow; $('#modal-title').textContent = title;
  $('#modal-body').replaceChildren(); $('#modal-footer').replaceChildren();
  if (typeof body === 'string') { const p = document.createElement('p'); p.className = 'modal-copy'; p.textContent = body; $('#modal-body').append(p); }
  else $('#modal-body').append(body);
  for (const item of buttons) {
    const button = document.createElement('button'); button.className = `button ${item.primary ? 'button-primary' : 'button-quiet'}`; button.textContent = item.label;
    button.addEventListener('click', async () => {
      button.disabled = true;
      try {
        await item.action?.();
        if (item.close !== false && $('#modal-dialog').open) $('#modal-dialog').close();
      } catch (error) {
        toast(error?.message || 'Operazione non riuscita.', 'error');
      } finally {
        button.disabled = false;
      }
    });
    $('#modal-footer').append(button);
  }
  $('#modal-dialog').showModal();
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
