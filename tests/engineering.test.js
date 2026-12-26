import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeature, createProject, createRelationship } from '../src/core/schema.js';
import { ensureOpticalInventory, connectOpticalEntities, traceOpticalPortPath } from '../src/network/optics.js';
import { buildMaterialTakeoff } from '../src/network/engineering.js';
import { lineLengthKm, measureProject } from '../src/network/challenge.js';
import { calculateOpticalBudget, loadOpticalProfile } from '../src/network/opticalBudget.js';
import { simulateCableCut } from '../src/network/faultSimulation.js';

const point = (lon = 13.35, lat = 38.12) => ({ type: 'Point', coordinates: [lon, lat] });
const line = (length = 0.001) => ({
  type: 'LineString',
  coordinates: [[13.35, 38.12], [13.35 + length, 38.12]],
});

function makeNetwork() {
  const project = createProject('Laboratorio fibra-per-fibra');
  const olt = createFeature('olt', point(), { label: 'OLT', attributes: { ponPorts: 4 } });
  const feeder = createFeature('cable', line(0.01), {
    label: 'Feeder 48F',
    attributes: { fiberCount: 48, cableCategory: 'feeder' },
  });
  const splitter = createFeature('splitter', point(13.36, 38.12), {
    label: 'Splitter 1:4',
    attributes: { splitterRatio: '1:4' },
  });
  const distribution = createFeature('cable', line(0.02), {
    label: 'Distribuzione 24F',
    attributes: { fiberCount: 24, cableCategory: 'distribution' },
  });
  const pte = createFeature('pte', point(13.37, 38.12), {
    label: 'PTE edificio',
    attributes: { portCount: 8 },
  });
  const building = createFeature('building', point(13.371, 38.12), { label: 'Edificio 1' });

  project.features.push(olt, feeder, splitter, distribution, pte, building);
  project.relationships.push(
    createRelationship(olt.id, feeder.id, 'feeds'),
    createRelationship(feeder.id, splitter.id, 'feeds'),
    createRelationship(splitter.id, distribution.id, 'feeds'),
    createRelationship(distribution.id, pte.id, 'terminates_at'),
    createRelationship(pte.id, building.id, 'serves'),
  );
  ensureOpticalInventory(project);

  const oltPort = project.opticalPorts.find(port => port.assetId === olt.id && port.direction === 'pon');
  const splitterInput = project.opticalPorts.find(port => port.assetId === splitter.id && port.direction === 'input');
  const splitterOutput = project.opticalPorts.find(port => port.assetId === splitter.id && port.direction === 'output');
  const ptePort = project.opticalPorts.find(port => port.assetId === pte.id && port.direction === 'customer');
  const feederFiber = project.fiberEntities.find(fiber => fiber.cableId === feeder.id && fiber.fiberNumber === 1);
  const distributionFiber = project.fiberEntities.find(fiber => fiber.cableId === distribution.id && fiber.fiberNumber === 1);
  const end = fiber => ({
    a: project.fiberTerminations.find(item => item.id === fiber.endAId),
    b: project.fiberTerminations.find(item => item.id === fiber.endBId),
  });

  connectOpticalEntities(project, oltPort.id, end(feederFiber).a.id, 'connector');
  connectOpticalEntities(project, end(feederFiber).b.id, splitterInput.id, 'splice');
  connectOpticalEntities(project, splitterOutput.id, end(distributionFiber).a.id, 'connector');
  connectOpticalEntities(project, end(distributionFiber).b.id, ptePort.id, 'connector');

  return { project, olt, feeder, splitter, distribution, pte, building, oltPort, ptePort };
}

test('the inventory creates one fibre entity and two end terminations per cable fibre', () => {
  const { project, feeder } = makeNetwork();
  const fibres = project.fiberEntities.filter(item => item.cableId === feeder.id);
  const terminations = project.fiberTerminations.filter(item => item.cableId === feeder.id);
  assert.equal(fibres.length, 48);
  assert.equal(terminations.length, 96);
  assert.ok(fibres.every(item => item.endAId && item.endBId));
  assert.equal(new Set(terminations.map(item => item.id)).size, 96);
});

test('optical port routing traverses cable fibres and the splitter in the downstream direction', () => {
  const { project, oltPort, ptePort } = makeNetwork();
  const route = traceOpticalPortPath(project, oltPort.id, ptePort.id);
  assert.ok(route);
  assert.equal(route.fibers.length, 2);
  assert.equal(route.splitters.length, 1);
  assert.equal(traceOpticalPortPath(project, ptePort.id, oltPort.id), null);
});

test('excluding a cut cable removes its fibre-level route', () => {
  const { project, feeder, oltPort, ptePort } = makeNetwork();
  assert.ok(traceOpticalPortPath(project, oltPort.id, ptePort.id));
  assert.equal(traceOpticalPortPath(project, oltPort.id, ptePort.id, { excludedCableIds: [feeder.id] }), null);
});

test('optical budget uses the fibre and port route where it is explicitly connected', () => {
  const { project, olt, pte } = makeNetwork();
  const profile = {
    attenuationDbPerKm: 0.35,
    spliceLossDb: 0.1,
    connectorLossDb: 0.3,
    assumedConnectorCount: 2,
    splitterInsertionLossDb: { '1:4': 7.2 },
    maxLossDb: 28,
  };
  const result = calculateOpticalBudget(project, olt.id, pte.id, profile);
  assert.equal(result.reachable, true);
  assert.equal(result.fiberRouteUsed, true);
  assert.equal(result.connectorCount, 3);
  assert.equal(result.spliceCount, 1);
  assert.equal(result.splitterBreakdown.length, 1);
  assert.ok(result.totalLossDb > 7.2);
});

test('the generic optical profile loader reads and validates the profile JSON', async () => {
  const profile = {
    id: 'generic-ftth',
    attenuationDbPerKm: 0.35,
    spliceLossDb: 0.1,
    connectorLossDb: 0.3,
    assumedConnectorCount: 2,
    splitterInsertionLossDb: { '1:8': 10.5 },
    maxLossDb: 28,
  };
  let requested = '';
  const loaded = await loadOpticalProfile(async url => {
    requested = url;
    return { ok: true, json: async () => profile };
  });
  assert.equal(requested, './profiles/generic-ftth.json');
  assert.equal(loaded.id, 'generic-ftth');
  await assert.rejects(loadOpticalProfile(async () => ({ ok: false, status: 404 })), /HTTP 404/);
});

test('a cable cut reports equipment-level and fibre-level losses of service', () => {
  const { project, feeder, pte, building } = makeNetwork();
  const result = simulateCableCut(project, feeder.id);
  assert.equal(result.baselinePteCount, 1);
  assert.equal(result.affectedPtes[0].id, pte.id);
  assert.equal(result.affectedBuildings[0].id, building.id);
  assert.equal(result.fiberImpact.available, true);
  assert.equal(result.fiberImpact.affectedPtes[0].id, pte.id);
});

test('vertical 3D cable profiles contribute their riser length to cable and fibre kilometres', () => {
  const project = createProject('Montante 3D');
  const cable = createFeature('cable', line(0.001), {
    attributes: {
      fiberCount: 1,
      cableCategory: 'drop',
      verticalProfile3D: {
        verticalLengthM: 12,
        floorStops: [{ floor: 0, elevationM: 0 }, { floor: 1, elevationM: 3 }, { floor: 2, elevationM: 6 }, { floor: 3, elevationM: 9 }, { floor: 4, elevationM: 12 }],
      },
    },
  });
  project.features.push(cable);

  const expected = lineLengthKm(cable.geometry) + 0.012;
  const report = buildMaterialTakeoff(project);
  const metrics = measureProject(project);
  assert.equal(report.totals.verticalCableKm, 0.012);
  assert.ok(Math.abs(report.totals.cableKm - Number(expected.toFixed(3))) < 0.001);
  assert.ok(Math.abs(metrics.cableKm - expected) < 1e-9);
  assert.equal(report.cableGroups[0].verticalLengthKm, 0.012);
  assert.ok(report.totals.fibreKm > 0);
});

test('material takeoff totals road, duct, cable and fibre-kilometres', () => {
  const project = createProject('Computo');
  project.features.push(
    createFeature('road', line(0.01), { label: 'Via', attributes: {} }),
    createFeature('duct', line(0.02), { label: 'Cavidotto', attributes: { material: 'HDPE', diameterMm: 40 } }),
    createFeature('cable', line(0.03), { label: 'Feeder', attributes: { fiberCount: 24, cableCategory: 'feeder' } }),
  );
  const report = buildMaterialTakeoff(project);
  assert.equal(report.totals.cableCount, 1);
  assert.equal(report.totals.ductCount, 1);
  assert.equal(report.totals.fibreKm, report.cableGroups[0].fibreKm,
    'fibre-km uses unrounded geometry length, not rounded display kilometres');
  assert.equal(report.cableGroups[0].category, 'feeder');
  assert.equal(report.ductGroups[0].material, 'HDPE');
});
