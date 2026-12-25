import { ASSET_TYPES, RELATIONSHIP_TYPES, createFeature, createProject, createRelationship, normalizeProject } from './core/schema.js';
import { saveProject, loadProject, listProjects } from './core/store.js';
import { MapController } from './map/MapController.js';
import { exportAssetCsv, exportProjectFile, importProjectFile } from './io/projectIO.js';
import { validateProject } from './network/validation.js';
import { getRelationshipsFor, findPath } from './network/graph.js';

const $ = selector => document.querySelector(selector);
const $$ = selector => [...document.querySelectorAll(selector)];
const state = { project: null, selectedId: null, drawingType: null, activeMode: 'select', saveTimer: null, lastValidation: [], dirty: false };
const map = new MapController({
  target: 'map',
  onDrawEnd: handleDrawEnd,
  onSelect: renderInspector,
  onPointerMove: coordinate => { $('#coordinate-readout').textContent = `Lon ${coordinate[0].toFixed(5)} · Lat ${coordinate[1].toFixed(5)}`; },
  onViewChange: zoom => { $('#zoom-readout').textContent = `Zoom ${Number(zoom).toFixed(1)}`; },
});

function setStatus(message) { $('#status-message').textContent = message; }
function toast(message, type = '') {
  const item = document.createElement('div'); item.className = `toast ${type}`; item.textContent = message;
  $('#toast-region').append(item); setTimeout(() => item.remove(), 3400);
}
function setSaveState(text, tone = 'normal') {
  $('#save-state').innerHTML = `<span class="state-dot"></span>${text}`;
  $('#save-state').style.color = tone === 'error' ? 'var(--red)' : tone === 'saving' ? 'var(--orange)' : 'var(--muted)';
}
function markDirty(message = 'Changes pending') {
  if (!state.project) return;
  state.dirty = true;
  state.project.updatedAt = new Date().toISOString();
  state.project.settings.map = map.getProjectView();
  setSaveState('Unsaved changes', 'saving');
  setStatus(message);
  clearTimeout(state.saveTimer);
  state.saveTimer = setTimeout(persistProject, 700);
  renderStats();
}
async function persistProject() {
  if (!state.project) return;
  try {
    state.project.settings.map = map.getProjectView();
    await saveProject(state.project);
    state.dirty = false;
    setSaveState('Saved locally');
    setStatus('All changes saved locally');
  } catch (error) {
    console.error(error); setSaveState('Storage error', 'error'); setStatus('Local storage unavailable');
    toast(`Could not save locally: ${error.message}`, 'error');
  }
}

async function boot() {
  try {
    const projects = await listProjects();
    const previousId = localStorage.getItem('fiber-connect-current-project');
    state.project = (previousId && await loadProject(previousId)) || projects[0] || createProject('Untitled FTTH project');
    state.project = normalizeProject(state.project);
    map.loadProject(state.project); map.setProjectView(state.project.settings.map);
    await persistProject();
  } catch (error) {
    console.warn('Using an in-memory project because local persistence is unavailable.', error);
    state.project = createProject('Untitled FTTH project');
    map.loadProject(state.project);
    setSaveState('Session only', 'error');
  }
  localStorage.setItem('fiber-connect-current-project', state.project.id);
  renderAll();
  setStatus('Ready · Select an asset or start drawing');
}

function renderAll() { renderProjectName(); renderStats(); renderAssetCounts(); renderInspector(state.selectedId); updateEmptyHint(); }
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
  $('#stat-buildings').textContent = features.filter(item => item.type === 'building').length;
  $('#feature-count-status').textContent = `${features.length} map feature${features.length === 1 ? '' : 's'}`;
}
function renderAssetCounts() {
  const counts = { civil: 0, optical: 0, buildings: 0, functional: 0 };
  for (const feature of state.project.features) counts[ASSET_TYPES[feature.type]?.layer || 'civil']++;
  for (const [layer, count] of Object.entries(counts)) $(`#layer-count-${layer}`).textContent = count;
}
function updateEmptyHint() { $('#empty-map-hint').classList.toggle('hidden', state.project.features.length > 0); }

function handleDrawEnd(drawn) {
  const feature = createFeature(drawn.type, drawn.geometry, { attributes: defaultAttributes(drawn.type) });
  state.project.features.push(feature);
  state.drawingType = null; map.stopDrawing(); map.loadProject(state.project); map.selectById(feature.id);
  finishDrawingUI(); markDirty(`Added ${ASSET_TYPES[feature.type].label.toLowerCase()}`); renderAll();
  toast(`${ASSET_TYPES[feature.type].label} added`, 'success');
}
function defaultAttributes(type) {
  if (type === 'cable') return { fiberCount: 48, cableCategory: 'distribution', installation: 'underground' };
  if (type === 'duct') return { capacity: 4, material: 'HDPE', diameterMm: null };
  if (type === 'chamber') return { capacity: 8, chamberType: 'handhole' };
  if (type === 'splitter') return { splitterRatio: '1:16', technology: 'passive' };
  if (type === 'cabinet') return { capacity: 288, cabinetType: 'distribution' };
  return {};
}
function startDrawing(type) {
  if (!state.project) return;
  state.drawingType = type; state.activeMode = 'draw';
  map.startDrawing(type);
  $('#drawing-banner-text').textContent = `Drawing ${ASSET_TYPES[type].label.toLowerCase()} · ${ASSET_TYPES[type].geometry === 'Point' ? 'click to place' : 'click to add vertices, double-click to finish'}`;
  $('#drawing-banner').classList.remove('hidden'); $('#cancel-draw-button').disabled = false;
  $('#draw-hint').textContent = ASSET_TYPES[type].geometry === 'Point' ? 'Click the map to place the asset.' : 'Click to add route vertices. Double-click or press Finish to complete.';
  $$('.asset-button').forEach(button => button.classList.toggle('active', button.dataset.drawType === type));
  setStatus(`Drawing ${ASSET_TYPES[type].label.toLowerCase()}`);
}
function finishDrawingUI() {
  $('#drawing-banner').classList.add('hidden'); $('#cancel-draw-button').disabled = true;
  $('#draw-hint').textContent = 'Choose an asset, then click the map. Route assets require at least two clicks; double-click to finish.';
  $$('.asset-button').forEach(button => button.classList.remove('active'));
}
function cancelDrawing() { state.drawingType = null; map.stopDrawing(); finishDrawingUI(); setStatus('Drawing cancelled'); }

function renderInspector(id) {
  state.selectedId = id;
  const feature = state.project?.features.find(item => item.id === id);
  $('#inspector-empty').classList.toggle('hidden', Boolean(feature));
  $('#inspector-form').classList.toggle('hidden', !feature);
  if (!feature) { $('#inspector-title').textContent = 'Properties'; return; }
  const definition = ASSET_TYPES[feature.type];
  $('#inspector-title').textContent = definition.label;
  $('#selected-type-name').textContent = definition.label;
  $('#selected-type-icon').textContent = definition.symbol;
  $('#selected-asset-id').textContent = feature.id;
  $('#selected-status-pill').textContent = feature.properties.status || 'planned';
  $('#feature-label').value = feature.properties.label || '';
  $('#feature-status').value = feature.properties.status || 'planned';
  $('#feature-notes').value = feature.properties.notes || '';
  renderDynamicAttributes(feature);
  const geometry = feature.geometry;
  const coordinates = geometry.type === 'Point' ? geometry.coordinates.map(value => Number(value).toFixed(6)).join(', ') : `${geometry.coordinates.length} vertices`;
  $('#geometry-meta').textContent = `${geometry.type} · ${coordinates}`;
  renderFeatureRelationships(feature.id);
}
function renderDynamicAttributes(feature) {
  const container = $('#dynamic-attributes'); container.replaceChildren();
  const attributes = feature.properties.attributes || {};
  const fields = attributeDefinitions(feature.type);
  if (!fields.length) return;
  const title = document.createElement('div'); title.className = 'section-heading'; title.style.margin = '15px 0 6px'; title.textContent = 'ENGINEERING ATTRIBUTES'; container.append(title);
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
      { key: 'fiberCount', label: 'Fibre count', type: 'number', min: 1, default: 48 },
      { key: 'cableCategory', label: 'Cable role', options: [{ value: 'feeder', label: 'Feeder' }, { value: 'distribution', label: 'Distribution' }, { value: 'drop', label: 'Drop' }, { value: 'backbone', label: 'Backbone' }] },
      { key: 'installation', label: 'Installation method', options: [{ value: 'underground', label: 'Underground' }, { value: 'aerial', label: 'Aerial' }, { value: 'indoor', label: 'Indoor' }] },
    ],
    duct: [{ key: 'capacity', label: 'Cable slots (declared)', type: 'number', min: 0, default: 4 }, { key: 'material', label: 'Material', type: 'text', default: 'HDPE' }, { key: 'diameterMm', label: 'Internal diameter (mm)', type: 'number', min: 0, step: 0.1 }],
    chamber: [{ key: 'capacity', label: 'Asset capacity (declared)', type: 'number', min: 0, default: 8 }, { key: 'chamberType', label: 'Chamber type', options: [{ value: 'handhole', label: 'Handhole' }, { value: 'manhole', label: 'Manhole' }, { value: 'joint-box', label: 'Joint box' }] }],
    cabinet: [{ key: 'capacity', label: 'Fibre / port capacity (declared)', type: 'number', min: 0, default: 288 }, { key: 'cabinetType', label: 'Cabinet role', options: [{ value: 'distribution', label: 'Distribution' }, { value: 'aggregation', label: 'Aggregation' }, { value: 'cross-connect', label: 'Cross-connect' }] }],
    splitter: [{ key: 'splitterRatio', label: 'Split ratio', options: ['1:2', '1:4', '1:8', '1:16', '1:32', '1:64'].map(value => ({ value, label: value })) }, { key: 'technology', label: 'Component', type: 'text', default: 'passive' }],
    pte: [{ key: 'portCount', label: 'Termination ports', type: 'number', min: 1, default: 16 }],
    olt: [{ key: 'ponPorts', label: 'PON ports', type: 'number', min: 1 }],
  };
  return definitions[type] || [];
}
function renderFeatureRelationships(id) {
  const relationships = getRelationshipsFor(state.project, id);
  $('#relationship-count').textContent = relationships.length;
  const container = $('#feature-relationships'); container.replaceChildren();
  if (!relationships.length) { const empty = document.createElement('span'); empty.className = 'muted-small'; empty.textContent = 'No relationships recorded.'; container.append(empty); return; }
  for (const relation of relationships) {
    const row = document.createElement('div'); row.className = 'relationship-item';
    row.textContent = `${relation.label}: ${relation.counterpart?.properties?.label || 'Missing asset'}`;
    container.append(row);
  }
}

$('#inspector-form').addEventListener('submit', event => {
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
  feature.updatedAt = new Date().toISOString(); map.updateFeature(feature); renderInspector(feature.id); markDirty('Asset properties updated'); toast('Asset properties saved', 'success');
});
$('#delete-feature-button').addEventListener('click', () => {
  const feature = state.project.features.find(item => item.id === state.selectedId); if (!feature) return;
  if (!confirm(`Delete “${feature.properties.label}” and its relationships? This cannot be undone.`)) return;
  const id = feature.id;
  state.project.features = state.project.features.filter(item => item.id !== id);
  state.project.relationships = state.project.relationships.filter(item => item.from !== id && item.to !== id);
  state.selectedId = null; map.loadProject(state.project); renderAll(); markDirty('Asset deleted'); toast('Asset deleted');
});
$('#clear-selection-button').addEventListener('click', () => map.clearSelection());

$$('[data-draw-type]').forEach(button => button.addEventListener('click', () => startDrawing(button.dataset.drawType)));
$('#cancel-draw-button').addEventListener('click', cancelDrawing);
$('#drawing-cancel-small').addEventListener('click', cancelDrawing);
$('#finish-draw-button').addEventListener('click', () => {
  if (state.drawingType && ASSET_TYPES[state.drawingType].geometry === 'LineString') {
    map.finishDrawing();
    if (state.drawingType) { state.drawingType = null; finishDrawingUI(); }
  }
});
document.addEventListener('keydown', event => { if (event.key === 'Escape' && state.drawingType) cancelDrawing(); });

$$('[data-map-mode]').forEach(button => button.addEventListener('click', () => {
  if (state.drawingType) cancelDrawing();
  state.activeMode = button.dataset.mapMode; map.setMode(state.activeMode);
  $$('[data-map-mode]').forEach(item => item.classList.toggle('active', item === button));
  setStatus(state.activeMode === 'pan' ? 'Pan mode · drag the map' : 'Select mode · click an asset');
}));
$$('[data-layer]').forEach(input => input.addEventListener('change', () => map.setLayerVisibility(input.dataset.layer, input.checked)));
$('#all-layers-button').addEventListener('click', () => $$('[data-layer]').forEach(input => { input.checked = true; map.setLayerVisibility(input.dataset.layer, true); }));
$('#zoom-in-button').addEventListener('click', () => map.zoomBy(1));
$('#zoom-out-button').addEventListener('click', () => map.zoomBy(-1));
$('#north-button').addEventListener('click', () => map.resetNorth());
$('#fit-button').addEventListener('click', () => { map.fitProject(); setStatus('Map fitted to project assets'); });

$('#export-project-button').addEventListener('click', () => { exportProjectFile(state.project); setStatus('Project JSON exported'); toast('Project exported'); });
$('#export-csv-button').addEventListener('click', () => { exportAssetCsv(state.project); toast('Asset register exported'); });
$('#open-project-button').addEventListener('click', () => $('#project-file-input').click());
$('#project-file-input').addEventListener('change', async event => {
  const file = event.target.files?.[0]; if (!file) return;
  try {
    const imported = await importProjectFile(file);
    if (!confirm(`Import “${imported.name}” as the current project? Your current project is saved locally and will remain in the project list.`)) return;
    state.project = imported; state.selectedId = null; map.loadProject(imported); map.setProjectView(imported.settings.map);
    localStorage.setItem('fiber-connect-current-project', imported.id); await persistProject(); renderAll(); toast('Project imported', 'success');
  } catch (error) { toast(error.message, 'error'); }
  finally { event.target.value = ''; }
});

function openModal({ eyebrow = 'PROJECT', title, body, buttons = [] }) {
  $('#modal-eyebrow').textContent = eyebrow; $('#modal-title').textContent = title;
  $('#modal-body').replaceChildren(); $('#modal-footer').replaceChildren();
  if (typeof body === 'string') { const p = document.createElement('p'); p.className = 'modal-copy'; p.textContent = body; $('#modal-body').append(p); }
  else $('#modal-body').append(body);
  for (const item of buttons) {
    const button = document.createElement('button'); button.className = `button ${item.primary ? 'button-primary' : 'button-quiet'}`; button.textContent = item.label;
    button.addEventListener('click', () => { item.action?.(); if (item.close !== false) $('#modal-dialog').close(); }); $('#modal-footer').append(button);
  }
  $('#modal-dialog').showModal();
}
$('#modal-close-button').addEventListener('click', () => $('#modal-dialog').close());
$('#new-project-button').addEventListener('click', () => {
  const wrap = document.createElement('div'); wrap.className = 'modal-field';
  const label = document.createElement('label'); label.textContent = 'Project name';
  const input = document.createElement('input'); input.className = 'text-input'; input.id = 'new-project-name'; input.value = 'New FTTH project'; input.maxLength = 120; label.htmlFor = input.id; wrap.append(label, input);
  openModal({ title: 'Create project', body: wrap, buttons: [
    { label: 'Cancel' },
    { label: 'Create project', primary: true, action: async () => {
      await persistProject(); const project = createProject(input.value); state.project = project; state.selectedId = null;
      map.loadProject(project); map.setProjectView(project.settings.map); localStorage.setItem('fiber-connect-current-project', project.id); await persistProject(); renderAll(); toast('New project created', 'success');
    } },
  ] });
  input.focus(); input.select();
});
$('#rename-project-button').addEventListener('click', () => {
  const wrap = document.createElement('div'); wrap.className = 'modal-field'; const label = document.createElement('label'); label.textContent = 'Project name';
  const input = document.createElement('input'); input.className = 'text-input'; input.value = state.project.name; input.maxLength = 120; wrap.append(label, input);
  openModal({ title: 'Rename project', body: wrap, buttons: [{ label: 'Cancel' }, { label: 'Save name', primary: true, action: () => { state.project.name = input.value.trim() || 'Untitled project'; renderProjectName(); markDirty('Project renamed'); } }] });
});

$('#validate-button').addEventListener('click', runValidation);
$('#open-validation-button').addEventListener('click', runValidation);
function runValidation() {
  state.lastValidation = validateProject(state.project);
  const counts = { error: 0, warning: 0, info: 0 }; state.lastValidation.forEach(issue => counts[issue.severity]++);
  const body = document.createElement('div');
  const summary = document.createElement('p'); summary.className = 'modal-copy';
  summary.textContent = `${state.lastValidation.length} finding(s): ${counts.error} errors, ${counts.warning} warnings, ${counts.info} informational.`; body.append(summary);
  const list = document.createElement('div'); list.className = 'issue-list';
  if (!state.lastValidation.length) { const okay = document.createElement('div'); okay.className = 'issue-row'; okay.innerHTML = '<span class="issue-mark">✓</span><div><strong>No structural issues detected</strong><p>This is a structural check only, not a construction or optical acceptance certificate.</p></div>'; list.append(okay); }
  for (const issue of state.lastValidation) {
    const row = document.createElement('div'); row.className = 'issue-row';
    const mark = document.createElement('span'); mark.className = `issue-mark ${issue.severity}`; mark.textContent = issue.severity.toUpperCase();
    const copy = document.createElement('div'); const title = document.createElement('strong'); title.textContent = issue.title;
    const description = document.createElement('p'); description.textContent = `${issue.code} · ${issue.message}`; copy.append(title, description); row.append(mark, copy);
    if (issue.featureId) row.addEventListener('click', () => { $('#modal-dialog').close(); map.selectById(issue.featureId); });
    list.append(row);
  }
  body.append(list); openModal({ eyebrow: 'ENGINEERING CHECKS', title: 'Validation report', body, buttons: [{ label: 'Close', primary: true }] });
  setStatus(`Validation complete · ${counts.error} errors, ${counts.warning} warnings`);
}

$('#open-asset-list-button').addEventListener('click', () => {
  const body = document.createElement('div');
  const table = document.createElement('table'); table.className = 'modal-table';
  const head = document.createElement('thead'); head.innerHTML = '<tr><th>ASSET</th><th>TYPE</th><th>STATUS</th></tr>'; table.append(head);
  const tbody = document.createElement('tbody');
  for (const feature of state.project.features) {
    const tr = document.createElement('tr'); const name = document.createElement('td'); name.textContent = feature.properties.label;
    const type = document.createElement('td'); type.textContent = ASSET_TYPES[feature.type].label;
    const status = document.createElement('td'); status.textContent = feature.properties.status; tr.append(name, type, status);
    tr.style.cursor = 'pointer'; tr.addEventListener('click', () => { $('#modal-dialog').close(); map.selectById(feature.id); }); tbody.append(tr);
  }
  if (!state.project.features.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 3; td.textContent = 'No assets in this project yet.'; tr.append(td); tbody.append(tr); }
  table.append(tbody); body.append(table); openModal({ title: 'Asset register', body, buttons: [{ label: 'Export CSV', action: () => exportAssetCsv(state.project) }, { label: 'Close', primary: true }] });
});
$('#open-relations-button').addEventListener('click', () => {
  const body = document.createElement('div'); const table = document.createElement('table'); table.className = 'modal-table';
  table.innerHTML = '<thead><tr><th>FROM</th><th>RELATION</th><th>TO</th></tr></thead>';
  const tbody = document.createElement('tbody'); const byId = new Map(state.project.features.map(feature => [feature.id, feature]));
  for (const relation of state.project.relationships) {
    const tr = document.createElement('tr'); for (const value of [byId.get(relation.from)?.properties.label || 'Missing asset', RELATIONSHIP_TYPES[relation.kind], byId.get(relation.to)?.properties.label || 'Missing asset']) { const td = document.createElement('td'); td.textContent = value; tr.append(td); } tbody.append(tr);
  }
  if (!state.project.relationships.length) { const tr = document.createElement('tr'); const td = document.createElement('td'); td.colSpan = 3; td.textContent = 'No relationships recorded yet.'; tr.append(td); tbody.append(tr); }
  table.append(tbody); body.append(table); openModal({ title: 'Network relationships', body, buttons: [{ label: 'Close', primary: true }] });
});

$('#add-relationship-button').addEventListener('click', () => {
  if (!state.selectedId) return;
  const candidates = state.project.features.filter(feature => feature.id !== state.selectedId);
  if (!candidates.length) { toast('Add another asset before creating a relationship.'); return; }
  const wrap = document.createElement('div');
  const nodeLabel = document.createElement('label'); nodeLabel.className = 'field-label'; nodeLabel.textContent = 'Related asset';
  const node = document.createElement('select'); node.className = 'text-input'; candidates.forEach(feature => { const option = document.createElement('option'); option.value = feature.id; option.textContent = `${feature.properties.label} (${ASSET_TYPES[feature.type].label})`; node.append(option); });
  const kindLabel = document.createElement('label'); kindLabel.className = 'field-label'; kindLabel.textContent = 'Relationship';
  const kind = document.createElement('select'); kind.className = 'text-input';
  for (const [value, label] of Object.entries(RELATIONSHIP_TYPES)) { const option = document.createElement('option'); option.value = value; option.textContent = label; kind.append(option); }
  wrap.append(nodeLabel, node, kindLabel, kind);
  openModal({ title: 'Add relationship', body: wrap, buttons: [{ label: 'Cancel' }, { label: 'Create relationship', primary: true, action: () => {
    const existing = state.project.relationships.some(item => item.from === state.selectedId && item.to === node.value && item.kind === kind.value);
    if (existing) { toast('This relationship already exists.'); return; }
    state.project.relationships.push(createRelationship(state.selectedId, node.value, kind.value)); renderFeatureRelationships(state.selectedId); markDirty('Network relationship added'); toast('Relationship added', 'success');
  } }] });
});

// Keep a compact route query helper available to the first engineering tools.
window.FiberConnect = Object.freeze({
  getProject: () => structuredClone(state.project),
  validate: () => validateProject(state.project),
  findOpticalPath: (from, to) => findPath(state.project, from, to, { opticalOnly: true }),
});

window.addEventListener('beforeunload', event => { if (state.dirty) { event.preventDefault(); event.returnValue = ''; } });
boot();
