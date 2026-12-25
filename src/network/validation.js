import { ASSET_TYPES, RELATIONSHIP_TYPES } from '../core/schema.js';
import { validateOpticalInventory } from './optics.js';
const ISSUE = (severity, code, title, message, featureId = null) => ({ severity, code, title, message, featureId });
const isNumber = value => typeof value === 'number' && Number.isFinite(value);

function validGeometry(geometry, expectedType) {
  if (!geometry || geometry.type !== expectedType || !Array.isArray(geometry.coordinates)) return false;
  const isPosition = value => Array.isArray(value)
    && value.length >= 2 && isNumber(value[0]) && isNumber(value[1]);

  if (expectedType === 'Point') return isPosition(geometry.coordinates);
  if (expectedType === 'LineString') {
    return geometry.coordinates.length >= 2 && geometry.coordinates.every(isPosition);
  }
  if (expectedType === 'Polygon') {
    return geometry.coordinates.length > 0 && geometry.coordinates.every(ring =>
      Array.isArray(ring) && ring.length >= 4
      && ring.every(isPosition)
      && ring[0][0] === ring.at(-1)[0]
      && ring[0][1] === ring.at(-1)[1]
    );
  }
  return false;
}

export function validateProject(project) {
  const issues = [];
  if (!project || !Array.isArray(project.features) || !Array.isArray(project.relationships)) {
    return [ISSUE('error', 'PROJECT_SHAPE', 'Struttura del progetto non valida', 'Il progetto deve contenere gli elenchi degli elementi e delle relazioni.')];
  }

  const ids = new Set();
  const byId = new Map();
  for (const feature of project.features) {
    if (!feature?.id || ids.has(feature.id)) {
      issues.push(ISSUE('error', 'DUPLICATE_OR_MISSING_ID', 'Identificativo elemento duplicato o mancante', 'Ogni elemento deve avere un identificativo univoco e non vuoto.', feature?.id || null));
      continue;
    }
    ids.add(feature.id);
    byId.set(feature.id, feature);
    const definition = ASSET_TYPES[feature.type];
    if (!definition) {
      issues.push(ISSUE('error', 'UNKNOWN_ASSET_TYPE', 'Tipo di elemento sconosciuto', `Asset type “${feature.type}” non è supportato da questa applicazione.`, feature.id));
      continue;
    }
    if (!validGeometry(feature.geometry, definition.geometry)) {
      issues.push(ISSUE('error', 'GEOMETRY_MISMATCH', 'La geometria non corrisponde al tipo di elemento', `${definition.label} deve avere una geometria ${definition.geometry} con coordinate valide.`, feature.id));
    }
    if (!String(feature.properties?.label || '').trim()) {
      issues.push(ISSUE('warning', 'MISSING_LABEL', 'Elemento senza nome', 'Assegna un nome significativo da utilizzare nei disegni e nei rapporti.', feature.id));
    }
    if (feature.type === 'cable') {
      const fibres = Number(feature.properties?.attributes?.fiberCount);
      if (!Number.isInteger(fibres) || fibres <= 0) {
        issues.push(ISSUE('error', 'INVALID_FIBRE_COUNT', 'Numero di fibre non valido', 'Un cavo ottico deve avere un numero intero positivo di fibre.', feature.id));
      }
    }
    if (feature.type === 'splitter') {
      const ratio = String(feature.properties?.attributes?.splitterRatio || '');
      if (ratio && !/^1:\d+$/.test(ratio)) {
        issues.push(ISSUE('error', 'INVALID_SPLITTER_RATIO', 'Rapporto di divisione non valido', 'Usa un rapporto come 1:4, 1:8, 1:16 o 1:32.', feature.id));
      }
    }
  }

  const relationshipIds = new Set();
  for (const relation of project.relationships) {
    if (!relation?.id || relationshipIds.has(relation.id)) {
      issues.push(ISSUE('error', 'DUPLICATE_RELATIONSHIP_ID', 'Identificativo relazione duplicato o mancante', 'Ogni relazione deve avere un identificativo univoco e non vuoto.'));
      continue;
    }
    relationshipIds.add(relation.id);
    if (!RELATIONSHIP_TYPES[relation.kind]) {
      issues.push(ISSUE('error', 'UNKNOWN_RELATIONSHIP', 'Tipo di relazione sconosciuto', `Il tipo di relazione “${relation.kind}” non è supportato.`));
    }
    if (!byId.has(relation.from) || !byId.has(relation.to)) {
      issues.push(ISSUE('error', 'BROKEN_REFERENCE', 'La relazione fa riferimento a un elemento mancante', 'Entrambi gli estremi di ogni relazione devono fare riferimento a elementi esistenti.'));
    }
    if (relation.from === relation.to) {
      issues.push(ISSUE('warning', 'SELF_RELATIONSHIP', 'Elemento collegato a sé stesso', 'Verifica la relazione: i collegamenti a sé stessi sono raramente intenzionali.', relation.from));
    }
    if (relation.kind === 'contains') {
      const host = byId.get(relation.to);
      const contained = byId.get(relation.from);
      if (host?.type !== 'duct' && host?.type !== 'chamber') {
        issues.push(ISSUE('warning', 'CONTAINS_TARGET_TYPE', 'Destinazione di contenimento insolita', 'Una relazione “contiene” normalmente collega un elemento a un cavidotto o a una cameretta.', relation.from));
      }
      if (contained?.type === 'building' && host?.type === 'duct') {
        issues.push(ISSUE('warning', 'BUILDING_IN_DUCT', 'Edificio assegnato direttamente a un cavidotto', 'Verifica se l’edificio debba essere collegato tramite un punto di accesso o un percorso di derivazione.', contained.id));
      }
    }
    if (relation.kind === 'spliced_to') {
      const from = byId.get(relation.from);
      const to = byId.get(relation.to);
      if (from && to) {
        const cableToClosure = from.type === 'cable' && to.type === 'splice_closure';
        const closureToCable = from.type === 'splice_closure' && to.type === 'cable';
        if (!cableToClosure && !closureToCable) {
          issues.push(ISSUE(
            'error',
            'INVALID_SPLICE_ENDPOINTS',
            'Estremi della giunzione ottica non validi',
            '“Giuntato a” deve collegare un Cavo ottico a un Giunto ottico. Per unire due tratte, collega entrambe al medesimo giunto.',
            relation.from,
          ));
        }
      }
    }
  }

  for (const closure of project.features.filter(feature => feature.type === 'splice_closure')) {
    const connectedCables = new Set();
    for (const relation of project.relationships.filter(item => item.kind === 'spliced_to')) {
      if (relation.from === closure.id && byId.get(relation.to)?.type === 'cable') connectedCables.add(relation.to);
      if (relation.to === closure.id && byId.get(relation.from)?.type === 'cable') connectedCables.add(relation.from);
    }
    if (connectedCables.size < 2) {
      issues.push(ISSUE(
        'warning',
        'INCOMPLETE_OPTICAL_SPLICE',
        'Giunto ottico senza continuità tra due cavi',
        'Per creare un passaggio ottico attraverso il giunto, collega almeno due Cavi ottici distinti usando “Giuntato a”.',
        closure.id,
      ));
    }
  }

  // Capacity check: each host may optionally define attributes.capacity, expressed as cable slots.
  const occupancy = new Map();
  for (const relation of project.relationships.filter(item => item.kind === 'contains')) {
    if (!occupancy.has(relation.to)) occupancy.set(relation.to, new Set());
    occupancy.get(relation.to).add(relation.from);
  }
  for (const [hostId, containedIds] of occupancy) {
    const host = byId.get(hostId);
    const capacity = Number(host?.properties?.attributes?.capacity);
    if (Number.isFinite(capacity) && capacity >= 0 && containedIds.size > capacity) {
      issues.push(ISSUE('error', 'CAPACITY_EXCEEDED', 'Capacità dell’infrastruttura superata', `Gli elementi assegnati (${containedIds.size}) superano la capacità dichiarata (${capacity}).`, hostId));
    }
  }

  const opticalRelationshipKinds = new Set(['connected', 'spliced_to', 'terminates_at', 'feeds', 'serves']);
  for (const feature of project.features) {
    if (feature.type !== 'splitter') continue;
    const hasOpticalConnection = project.relationships.some(relation => {
      if (!opticalRelationshipKinds.has(relation.kind)
          || (relation.from !== feature.id && relation.to !== feature.id)) return false;
      const from = byId.get(relation.from);
      const to = byId.get(relation.to);
      if (!from || !to) return false;
      if (relation.kind === 'spliced_to') {
        return (from.type === 'cable' && to.type === 'splice_closure')
          || (from.type === 'splice_closure' && to.type === 'cable');
      }
      return true;
    });
    if (!hasOpticalConnection) {
      issues.push(ISSUE('info', 'UNCONNECTED_SPLITTER', 'Splitter senza connessioni ottiche', 'Collega le porte di ingresso e uscita dello splitter quando il progetto ottico sarà definito.', feature.id));
    }
  }

  const inventoryLabels = {
    DUPLICATE_FIBER_ID: ['Identificativo fibra duplicato', 'Ogni fibra deve avere un identificativo univoco.'],
    DUPLICATE_OPTICAL_ENTITY_ID: ['Identificativo porta duplicato', 'Ogni porta ottica deve avere un identificativo univoco.'],
    ORPHAN_FIBER: ['Fibra senza cavo proprietario', 'La fibra fa riferimento a un cavo che non esiste nel progetto.'],
    ORPHAN_FIBER_TERMINATION: ['Terminazione senza fibra proprietaria', 'La terminazione fa riferimento a una fibra che non esiste nell’inventario.'],
    ORPHAN_OPTICAL_PORT: ['Porta senza apparato proprietario', 'La porta fa riferimento a un apparato che non esiste nel progetto.'],
    BROKEN_FIBER_LINK: ['Connessione ottica non valida', 'La connessione fa riferimento a un’entità fibra/porta non presente nell’inventario.'],
  };
  for (const inventoryIssue of validateOpticalInventory(project)) {
    const [title, message] = inventoryLabels[inventoryIssue.code] || ['Inventario ottico non valido', 'Verifica fibre, porte e collegamenti.'];
    issues.push(ISSUE('error', inventoryIssue.code, title, message, inventoryIssue.featureId));
  }

  const rank = { error: 0, warning: 1, info: 2 };
  return issues.sort((a, b) => rank[a.severity] - rank[b.severity] || a.code.localeCompare(b.code));
}
