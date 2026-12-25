export const PROJECT_SCHEMA_VERSION = 1;
export const APP_VERSION = '0.1.0';

export const ASSET_TYPES = Object.freeze({
  chamber: { label: 'Chamber', geometry: 'Point', layer: 'civil', symbol: '▦' },
  cabinet: { label: 'Cabinet', geometry: 'Point', layer: 'civil', symbol: '▤' },
  building: { label: 'Building', geometry: 'Point', layer: 'buildings', symbol: '▥' },
  pole: { label: 'Pole', geometry: 'Point', layer: 'civil', symbol: '⊥' },
  duct: { label: 'Duct route', geometry: 'LineString', layer: 'civil', symbol: '━' },
  cable: { label: 'Optical cable', geometry: 'LineString', layer: 'optical', symbol: '〰' },
  splice_closure: { label: 'Splice closure', geometry: 'Point', layer: 'optical', symbol: '◉' },
  splitter: { label: 'Splitter', geometry: 'Point', layer: 'optical', symbol: '⑂' },
  pte: { label: 'PTE / ROE', geometry: 'Point', layer: 'optical', symbol: '▣' },
  olt: { label: 'OLT / POP', geometry: 'Point', layer: 'functional', symbol: '▥' },
});

export const RELATIONSHIP_TYPES = Object.freeze({
  contains: 'Contains',
  routes_through: 'Routes through',
  connected: 'Connected to',
  spliced_to: 'Spliced to',
  terminates_at: 'Terminates at',
  feeds: 'Feeds',
  serves: 'Serves',
});

export function createId(prefix = 'fc') {
  const random = globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  return `${prefix}_${random}`;
}

export function createProject(name = 'Untitled project') {
  const now = new Date().toISOString();
  return {
    schemaVersion: PROJECT_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    id: createId('project'),
    name: String(name).trim() || 'Untitled project',
    description: '',
    createdAt: now,
    updatedAt: now,
    settings: {
      coordinateReferenceSystem: 'EPSG:4326',
      map: { center: [12.4964, 41.9028], zoom: 6 },
      architectureProfile: 'generic-ftth',
      units: 'metric',
    },
    features: [],
    relationships: [],
    metadata: { source: 'Fiber-Connect', notes: '' },
  };
}

export function createFeature(type, geometry, properties = {}) {
  const definition = ASSET_TYPES[type];
  if (!definition) throw new Error(`Unsupported asset type: ${type}`);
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
  if (!RELATIONSHIP_TYPES[kind]) throw new Error(`Unsupported relationship type: ${kind}`);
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
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('The selected file is not a valid project object.');
  if (input.schemaVersion !== PROJECT_SCHEMA_VERSION) {
    throw new Error(`Unsupported project schema version: ${input.schemaVersion ?? 'missing'}. This build supports version ${PROJECT_SCHEMA_VERSION}.`);
  }
  if (!Array.isArray(input.features) || !Array.isArray(input.relationships)) throw new Error('Project is missing its features or relationships arrays.');
  const project = structuredClone(input);
  project.id ||= createId('project');
  project.name = String(project.name || 'Imported project').slice(0, 120);
  project.settings ||= createProject().settings;
  project.settings.map ||= { center: [12.4964, 41.9028], zoom: 6 };
  project.metadata ||= { source: 'Imported project', notes: '' };
  for (const feature of project.features) {
    if (!feature || typeof feature.id !== 'string' || !ASSET_TYPES[feature.type] || !feature.geometry || !feature.properties) {
      throw new Error('Project contains a malformed or unsupported asset record.');
    }
    feature.properties.attributes ||= {};
    feature.properties.status ||= 'planned';
    feature.properties.label ||= ASSET_TYPES[feature.type].label;
    feature.properties.notes ||= '';
  }
  for (const relationship of project.relationships) {
    if (!relationship || typeof relationship.id !== 'string' || !RELATIONSHIP_TYPES[relationship.kind]) {
      throw new Error('Project contains a malformed or unsupported relationship record.');
    }
  }
  project.updatedAt = new Date().toISOString();
  return project;
}
