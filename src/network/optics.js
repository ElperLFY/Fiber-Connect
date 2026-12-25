import { createId } from '../core/schema.js';

function getSplitterOutputCount(ratio) {
  const match = /^1:(\d+)$/.exec(String(ratio || ''));
  if (!match) return 0;
  const count = Number(match[1]);
  return Number.isInteger(count) && count > 0 && count <= 256 ? count : 0;
}

function upsertPort(project, assetId, portNumber, direction, label) {
  const existing = project.opticalPorts.find(port =>
    port.assetId === assetId && port.portNumber === portNumber && port.direction === direction
  );
  if (existing) return existing;
  const port = {
    id: createId('port'),
    assetId,
    portNumber,
    direction,
    label,
    status: 'planned',
  };
  project.opticalPorts.push(port);
  return port;
}

export function ensureOpticalInventory(project) {
  project.fiberEntities ||= [];
  project.opticalPorts ||= [];
  project.fiberLinks ||= [];

  for (const feature of project.features || []) {
    const attributes = feature.properties?.attributes || {};
    if (feature.type === 'cable') {
      const count = Number(attributes.fiberCount);
      if (!Number.isInteger(count) || count < 0 || count > 4096) continue;
      for (let number = 1; number <= count; number += 1) {
        const exists = project.fiberEntities.some(fiber =>
          fiber.cableId === feature.id && fiber.fiberNumber === number
        );
        if (!exists) {
          project.fiberEntities.push({
            id: createId('fiber'),
            cableId: feature.id,
            fiberNumber: number,
            label: 'Fibra ' + number,
            status: 'planned',
          });
        }
      }
    }

    if (feature.type === 'splitter') {
      const outputs = getSplitterOutputCount(attributes.splitterRatio);
      if (!outputs) continue;
      upsertPort(project, feature.id, 1, 'input', 'Ingresso');
      for (let number = 1; number <= outputs; number += 1) {
        upsertPort(project, feature.id, number, 'output', 'Uscita ' + number);
      }
    }

    if (feature.type === 'pte') {
      const count = Math.max(0, Math.min(256, Math.floor(Number(attributes.portCount) || 0)));
      for (let number = 1; number <= count; number += 1) {
        upsertPort(project, feature.id, number, 'customer', 'Porta utente ' + number);
      }
    }

    if (feature.type === 'olt') {
      const count = Math.max(0, Math.min(256, Math.floor(Number(attributes.ponPorts) || 0)));
      for (let number = 1; number <= count; number += 1) {
        upsertPort(project, feature.id, number, 'pon', 'Porta PON ' + number);
      }
    }
  }

  return {
    fibers: project.fiberEntities.length,
    ports: project.opticalPorts.length,
    links: project.fiberLinks.length,
  };
}

export function connectOpticalEntities(project, fromId, toId, kind = 'splice') {
  if (fromId === toId) throw new Error('Una connessione ottica non può collegare un’entità a sé stessa.');
  const entities = [
    ...(project.fiberEntities || []).map(item => ({ ...item, entityType: 'fiber' })),
    ...(project.opticalPorts || []).map(item => ({ ...item, entityType: 'port' })),
  ];
  const from = entities.find(item => item.id === fromId);
  const to = entities.find(item => item.id === toId);
  if (!from || !to) throw new Error('Una delle fibre o porte selezionate non esiste più.');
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

export function validateOpticalInventory(project) {
  const issues = [];
  const featureIds = new Set((project.features || []).map(feature => feature.id));
  const entityIds = new Set();
  for (const fiber of project.fiberEntities || []) {
    if (!fiber.id || entityIds.has(fiber.id)) {
      issues.push({ code: 'DUPLICATE_FIBER_ID', featureId: fiber.cableId || null });
    }
    entityIds.add(fiber.id);
    if (!featureIds.has(fiber.cableId)) issues.push({ code: 'ORPHAN_FIBER', featureId: fiber.cableId || null });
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
