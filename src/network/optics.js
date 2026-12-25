import { createId } from '../core/schema.js';

function getSplitterOutputCount(ratio) {
  const match = /^1:(\d+)$/.exec(String(ratio || ''));
  if (!match) return 0;
  const count = Number(match[1]);
  return Number.isInteger(count) && count > 0 && count <= 256 ? count : 0;
}

function upsertPort(project, assetId, portNumber, direction, label) {
  let port = project.opticalPorts.find(item =>
    item.assetId === assetId && item.portNumber === portNumber && item.direction === direction
  );
  if (!port) {
    port = {
      id: createId('port'),
      assetId,
      portNumber,
      direction,
      label,
      status: 'planned',
    };
    project.opticalPorts.push(port);
  } else {
    port.label = label;
    if (port.status === 'retired') port.status = 'planned';
  }
  return port;
}

function upsertFiberTermination(project, fiber, end) {
  let termination = project.fiberTerminations.find(item => item.fiberId === fiber.id && item.end === end);
  if (!termination) {
    termination = {
      id: createId('fiber-end'),
      fiberId: fiber.id,
      cableId: fiber.cableId,
      end,
      label: 'Fibra ' + fiber.fiberNumber + ' · ' + end,
      status: fiber.status || 'planned',
    };
    project.fiberTerminations.push(termination);
  } else {
    termination.cableId = fiber.cableId;
    termination.label = 'Fibra ' + fiber.fiberNumber + ' · ' + end;
    termination.status = fiber.status || 'planned';
  }
  return termination;
}

export function ensureOpticalInventory(project) {
  project.fiberEntities ||= [];
  project.fiberTerminations ||= [];
  project.opticalPorts ||= [];
  project.fiberLinks ||= [];

  for (const feature of project.features || []) {
    const attributes = feature.properties?.attributes || {};

    if (feature.type === 'cable') {
      const count = Number(attributes.fiberCount);
      if (!Number.isInteger(count) || count < 0 || count > 4096) continue;
      const fibres = project.fiberEntities.filter(item => item.cableId === feature.id);
      for (const fiber of fibres) {
        fiber.status = fiber.fiberNumber <= count ? 'planned' : 'out-of-service';
        upsertFiberTermination(project, fiber, 'A').status = fiber.status;
        upsertFiberTermination(project, fiber, 'B').status = fiber.status;
      }
      for (let number = 1; number <= count; number += 1) {
        let fiber = project.fiberEntities.find(item => item.cableId === feature.id && item.fiberNumber === number);
        if (!fiber) {
          fiber = {
            id: createId('fiber'),
            cableId: feature.id,
            fiberNumber: number,
            label: 'Fibra ' + number,
            status: 'planned',
          };
          project.fiberEntities.push(fiber);
        }
        fiber.endAId = upsertFiberTermination(project, fiber, 'A').id;
        fiber.endBId = upsertFiberTermination(project, fiber, 'B').id;
      }
    }

    if (feature.type === 'splitter') {
      const outputs = getSplitterOutputCount(attributes.splitterRatio);
      if (!outputs) continue;
      const input = upsertPort(project, feature.id, 1, 'input', 'Ingresso');
      input.status = 'planned';
      for (const port of project.opticalPorts.filter(item => item.assetId === feature.id && item.direction === 'output')) {
        port.status = port.portNumber <= outputs ? 'planned' : 'retired';
      }
      for (let number = 1; number <= outputs; number += 1) {
        upsertPort(project, feature.id, number, 'output', 'Uscita ' + number);
      }
    }

    if (feature.type === 'pte') {
      const count = Math.max(0, Math.min(256, Math.floor(Number(attributes.portCount) || 0)));
      for (const port of project.opticalPorts.filter(item => item.assetId === feature.id)) {
        if (port.direction === 'customer') port.status = port.portNumber <= count ? 'planned' : 'retired';
      }
      for (let number = 1; number <= count; number += 1) {
        upsertPort(project, feature.id, number, 'customer', 'Porta utente ' + number);
      }
    }

    if (feature.type === 'olt') {
      const count = Math.max(0, Math.min(256, Math.floor(Number(attributes.ponPorts) || 0)));
      for (const port of project.opticalPorts.filter(item => item.assetId === feature.id)) {
        if (port.direction === 'pon') port.status = port.portNumber <= count ? 'planned' : 'retired';
      }
      for (let number = 1; number <= count; number += 1) {
        upsertPort(project, feature.id, number, 'pon', 'Porta PON ' + number);
      }
    }
  }

  return {
    fibers: project.fiberEntities.filter(item => item.status !== 'out-of-service').length,
    terminations: project.fiberTerminations.filter(item => item.status !== 'out-of-service').length,
    ports: project.opticalPorts.filter(item => item.status !== 'retired').length,
    links: project.fiberLinks.length,
  };
}

function getOpticalEntities(project) {
  return [
    ...(project.fiberTerminations || []).filter(item => item.status !== 'out-of-service')
      .map(item => ({ ...item, entityType: 'fiber_termination' })),
    ...(project.opticalPorts || []).filter(item => item.status !== 'retired')
      .map(item => ({ ...item, entityType: 'port' })),
  ];
}

export function connectOpticalEntities(project, fromId, toId, kind = 'splice') {
  if (fromId === toId) throw new Error('Una connessione ottica non può collegare un’entità a sé stessa.');
  const entities = getOpticalEntities(project);
  const from = entities.find(item => item.id === fromId && item.status !== 'out-of-service');
  const to = entities.find(item => item.id === toId && item.status !== 'out-of-service');
  if (!from || !to) throw new Error('Una delle terminazioni o porte selezionate non esiste più o non è attiva.');
  if (!['splice', 'connector', 'patch', 'feeds'].includes(kind)) {
    throw new Error('Tipo di collegamento ottico non supportato.');
  }
  const existing = (project.fiberLinks || []).some(link =>
    link.fromId === fromId && link.toId === toId && link.kind === kind
  );
  if (existing) throw new Error('Questa connessione ottica esiste già.');
  const link = {
    id: createId('fiber-link'),
    fromId,
    fromType: from.entityType,
    toId,
    toType: to.entityType,
    kind,
    createdAt: new Date().toISOString(),
  };
  project.fiberLinks ||= [];
  project.fiberLinks.push(link);
  return link;
}

export function traceOpticalPortPath(project, startId, endId, { excludedCableIds = [] } = {}) {
  const excludedCables = new Set(excludedCableIds);
  const entities = getOpticalEntities(project);
  const byId = new Map(entities.map(item => [item.id, item]));
  const adjacency = new Map(entities.map(item => [item.id, []]));
  const addEdge = (fromId, toId, edge, bidirectional = true) => {
    if (!adjacency.has(fromId) || !adjacency.has(toId)) return;
    adjacency.get(fromId).push({ id: toId, edge });
    if (bidirectional) adjacency.get(toId).push({ id: fromId, edge });
  };

  if (!adjacency.has(startId) || !adjacency.has(endId)) return null;

  // A single fibre is a bidirectional optical segment between its A and B ends.
  for (const fiber of project.fiberEntities || []) {
    if (fiber.status === 'out-of-service' || excludedCables.has(fiber.cableId)) continue;
    addEdge(fiber.endAId, fiber.endBId, {
      kind: 'fiber',
      fiberId: fiber.id,
      cableId: fiber.cableId,
      fiberNumber: fiber.fiberNumber,
    });
  }

  // Fusion splices, connectors and patching join endpoints; feeds remains directional.
  for (const link of project.fiberLinks || []) {
    if (!byId.has(link.fromId) || !byId.has(link.toId)) continue;
    const ownerIds = [byId.get(link.fromId), byId.get(link.toId)]
      .map(item => item.cableId || item.assetId)
      .filter(Boolean);
    if (ownerIds.some(ownerId => excludedCables.has(ownerId))) continue;
    addEdge(link.fromId, link.toId, { kind: link.kind, linkId: link.id }, link.kind !== 'feeds');
  }

  // A passive splitter forwards downstream signal from its input port to each output.
  for (const splitter of (project.features || []).filter(item => item.type === 'splitter')) {
    const ports = project.opticalPorts.filter(port => port.assetId === splitter.id && port.status !== 'retired');
    const input = ports.find(port => port.direction === 'input');
    if (!input) continue;
    for (const output of ports.filter(port => port.direction === 'output')) {
      addEdge(input.id, output.id, { kind: 'splitter', splitterId: splitter.id }, false);
    }
  }

  const queue = [startId];
  const previous = new Map([[startId, null]]);
  const edgeByNode = new Map();
  while (queue.length) {
    const current = queue.shift();
    if (current === endId) break;
    for (const neighbour of adjacency.get(current) || []) {
      if (previous.has(neighbour.id)) continue;
      previous.set(neighbour.id, current);
      edgeByNode.set(neighbour.id, neighbour.edge);
      queue.push(neighbour.id);
    }
  }
  if (!previous.has(endId)) return null;

  const path = [];
  const edges = [];
  let cursor = endId;
  while (cursor !== null) {
    path.unshift(cursor);
    const edge = edgeByNode.get(cursor);
    if (edge) edges.unshift(edge);
    cursor = previous.get(cursor);
  }
  return {
    path,
    edges,
    fibers: edges.filter(edge => edge.kind === 'fiber'),
    splitters: [...new Set(edges.filter(edge => edge.kind === 'splitter').map(edge => edge.splitterId))],
  };
}

export function removeOpticalInventoryForAsset(project, assetId) {
  const fibersToRemove = new Set((project.fiberEntities || [])
    .filter(fiber => fiber.cableId === assetId)
    .map(fiber => fiber.id));
  const terminationsToRemove = new Set((project.fiberTerminations || [])
    .filter(termination => termination.cableId === assetId || fibersToRemove.has(termination.fiberId))
    .map(termination => termination.id));
  const portsToRemove = new Set((project.opticalPorts || [])
    .filter(port => port.assetId === assetId)
    .map(port => port.id));

  project.fiberEntities = (project.fiberEntities || []).filter(fiber => !fibersToRemove.has(fiber.id));
  project.fiberTerminations = (project.fiberTerminations || []).filter(item => !terminationsToRemove.has(item.id));
  project.opticalPorts = (project.opticalPorts || []).filter(port => !portsToRemove.has(port.id));
  const removed = new Set([...fibersToRemove, ...terminationsToRemove, ...portsToRemove]);
  project.fiberLinks = (project.fiberLinks || []).filter(link => !removed.has(link.fromId) && !removed.has(link.toId));
  return { fibers: fibersToRemove.size, terminations: terminationsToRemove.size, ports: portsToRemove.size };
}

export function validateOpticalInventory(project) {
  const issues = [];
  const featureIds = new Set((project.features || []).map(feature => feature.id));
  const fiberIds = new Set();
  const entityIds = new Set();

  for (const fiber of project.fiberEntities || []) {
    if (!fiber.id || fiberIds.has(fiber.id) || entityIds.has(fiber.id)) {
      issues.push({ code: 'DUPLICATE_FIBER_ID', featureId: fiber.cableId || null });
    }
    fiberIds.add(fiber.id);
    entityIds.add(fiber.id);
    if (!featureIds.has(fiber.cableId)) issues.push({ code: 'ORPHAN_FIBER', featureId: fiber.cableId || null });
  }

  for (const termination of project.fiberTerminations || []) {
    if (!termination.id || entityIds.has(termination.id)) {
      issues.push({ code: 'DUPLICATE_OPTICAL_ENTITY_ID', featureId: termination.cableId || null });
    }
    entityIds.add(termination.id);
    if (!fiberIds.has(termination.fiberId)) issues.push({ code: 'ORPHAN_FIBER_TERMINATION', featureId: termination.cableId || null });
  }

  for (const port of project.opticalPorts || []) {
    if (!port.id || entityIds.has(port.id)) {
      issues.push({ code: 'DUPLICATE_OPTICAL_ENTITY_ID', featureId: port.assetId || null });
    }
    entityIds.add(port.id);
    if (!featureIds.has(port.assetId)) issues.push({ code: 'ORPHAN_OPTICAL_PORT', featureId: port.assetId || null });
  }

  for (const link of project.fiberLinks || []) {
    if (!entityIds.has(link.fromId) || !entityIds.has(link.toId)) {
      issues.push({ code: 'BROKEN_FIBER_LINK', featureId: null });
    }
  }
  return issues;
}
