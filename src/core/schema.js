export const PROJECT_SCHEMA_VERSION = 1;
export const APP_VERSION = '0.1.0';

export const ASSET_TYPES = Object.freeze({
  chamber: { label: 'Cameretta', geometry: 'Point', layer: 'civil', symbol: '▦' },
  cabinet: { label: 'Armadio', geometry: 'Point', layer: 'civil', symbol: '▤' },
  building: { label: 'Accesso edificio', geometry: 'Point', layer: 'buildings', symbol: '▥' },
  building_footprint: { label: 'Sagoma edificio', geometry: 'Polygon', layer: 'buildings', symbol: '▧' },
  road: { label: 'Strada', geometry: 'LineString', layer: 'civil', symbol: '═' },
  pole: { label: 'Palo', geometry: 'Point', layer: 'civil', symbol: '⊥' },
  duct: { label: 'Percorso cavidotto', geometry: 'LineString', layer: 'civil', symbol: '━' },
  cable: { label: 'Cavo ottico', geometry: 'LineString', layer: 'optical', symbol: '〰' },
  splice_closure: { label: 'Giunto ottico', geometry: 'Point', layer: 'optical', symbol: '◉' },
  splitter: { label: 'Splitter', geometry: 'Point', layer: 'optical', symbol: '⑂' },
  pte: { label: 'PTE / ROE', geometry: 'Point', layer: 'optical', symbol: '▣' },
  pcn: { label: 'PCN · Punto di Consegna Neutro', geometry: 'Point', layer: 'functional', symbol: '⌖' },
  olt: { label: 'Centrale TLC / POP (OLT)', geometry: 'Point', layer: 'functional', symbol: '▥' },
});

export const RELATIONSHIP_TYPES = Object.freeze({
  contains: 'Contiene',
  routes_through: 'Passa attraverso',
  connected: 'Connesso a',
  spliced_to: 'Giuntato a',
  terminates_at: 'Termina in',
  feeds: 'Alimenta',
  serves: 'Serve',
});

export function createId(prefix = 'fc') {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

export function createProject(name = 'Progetto senza titolo') {
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    id: createId('project'),
    name: String(name).trim() || 'Progetto senza titolo',
    description: '',
    createdAt: now,
    updatedAt: now,
    settings: {
      coordinateReferenceSystem: 'EPSG:4326',
      map: { center: [13.35712, 38.12016], zoom: 17, basemap: 'streets' },
      architectureProfile: 'generic-ftth',
      units: 'metric',
    },
    features: [],
    relationships: [],
    fiberEntities: [],
    fiberTerminations: [],
    opticalPorts: [],
    fiberLinks: [],
    metadata: { source: 'Fiber-Connect', notes: '' },
  };
}

export function createFeature(type, geometry, properties = {}) {
  const definition = ASSET_TYPES[type];
  if (!definition) throw new Error(`Tipo di elemento non supportato: ${type}`);
  return {
    id: createId(type),
    type,
    geometry,
    properties: {
      label: properties.label || `${definition.label} ${new Date().toISOString().slice(0, 10)}`,
      status: properties.status || 'planned',
      notes: properties.notes || '',
      attributes: { ...(properties.attributes || {}) },
    },
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
}

export function createRelationship(from, to, kind, properties = {}) {
  if (!RELATIONSHIP_TYPES[kind]) throw new Error(`Tipo di relazione non supportato: ${kind}`);
  return {
    id: createId('rel'),
    from,
    to,
    kind,
    properties: { ...properties },
    createdAt: new Date().toISOString(),
  };
}

export function normalizeProject(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Il file selezionato non contiene un progetto valido.');
  if (input.schemaVersion !== PROJECT_SCHEMA_VERSION) {
    throw new Error(`Versione dello schema non supportata: ${input.schemaVersion ?? 'assente'}. Questa versione supporta lo schema ${PROJECT_SCHEMA_VERSION}.`);
  }
  if (!Array.isArray(input.features) || !Array.isArray(input.relationships)) throw new Error('Nel progetto mancano gli elenchi degli elementi o delle relazioni.');
  const project = structuredClone(input);
  project.id ||= createId('project');
  project.name = String(project.name || 'Progetto importato').slice(0, 120);
  project.settings ||= createProject().settings;
  project.settings.map ||= { center: [13.35712, 38.12016], zoom: 17, basemap: 'streets' };
  project.metadata ||= { source: 'Imported project', notes: '' };
  project.fiberEntities ||= [];
  project.fiberTerminations ||= [];
  project.opticalPorts ||= [];
  project.fiberLinks ||= [];
  for (const feature of project.features) {
    if (!feature || typeof feature.id !== 'string' || !ASSET_TYPES[feature.type] || !feature.geometry || !feature.properties) {
      throw new Error('Il progetto contiene un elemento non valido o non supportato.');
    }
    feature.properties.attributes ||= {};
    feature.properties.status ||= 'planned';
    feature.properties.label ||= ASSET_TYPES[feature.type].label;
    feature.properties.notes ||= '';
  }
  for (const relationship of project.relationships) {
    if (!relationship || typeof relationship.id !== 'string' || !RELATIONSHIP_TYPES[relationship.kind]) {
      throw new Error('Il progetto contiene una relazione non valida o non supportata.');
    }
  }
  project.updatedAt = new Date().toISOString();
  return project;
}
