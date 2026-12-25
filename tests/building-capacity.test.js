import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeature, createProject } from '../src/core/schema.js';
import {
  assessPteCapacity,
  estimateBuildingUnits,
  findBuildingForPte,
  randomizeBuildingUnits,
} from '../src/network/buildingCapacity.js';

const footprint = (attributes = {}, offset = 0) => createFeature('building_footprint', {
  type: 'Polygon',
  coordinates: [[
    [13.35 + offset, 38.12],
    [13.351 + offset, 38.12],
    [13.351 + offset, 38.121],
    [13.35 + offset, 38.121],
    [13.35 + offset, 38.12],
  ]],
}, { label: 'Condominio', attributes });

const pteAt = (coordinates, portCount = 16) => createFeature('pte', {
  type: 'Point',
  coordinates,
}, { label: 'PTE', attributes: { portCount } });

test('a PTE inside a building footprint is automatically associated with that building', () => {
  const project = createProject();
  const building = footprint();
  const pte = pteAt([13.3505, 38.1205]);
  project.features.push(building, pte);

  const match = findBuildingForPte(project, pte);
  assert.equal(match.building.id, building.id);
  assert.equal(match.method, 'inside');
  assert.equal(match.distanceM, 0);
});

test('a PTE just outside a facade is matched only within the configured distance', () => {
  const project = createProject();
  const building = footprint();
  const pte = pteAt([13.35105, 38.1205]);
  project.features.push(building, pte);

  const nearby = findBuildingForPte(project, pte, { maxDistanceM: 15 });
  assert.equal(nearby.building.id, building.id);
  assert.equal(nearby.method, 'near');
  assert.ok(nearby.distanceM > 0 && nearby.distanceM < 10);
  assert.equal(findBuildingForPte(project, pte, { maxDistanceM: 2 }), null);
});

test('the building estimator supports total UI override and floors multiplied by UI per floor', () => {
  const building = footprint({ levels: 5, unitsPerFloor: 4 });
  assert.deepEqual(estimateBuildingUnits(building), {
    unitCount: 20,
    levels: 5,
    unitsPerFloor: 4,
    source: 'manual',
    method: 'floors-times-units',
  });

  building.properties.attributes.residentialUnits = 23;
  assert.equal(estimateBuildingUnits(building).unitCount, 23);
  assert.equal(estimateBuildingUnits(building).method, 'declared-total');
});

test('randomizer preserves known OSM floors and produces a synthetic unit estimate', () => {
  const building = footprint({ levels: 6 });
  const result = randomizeBuildingUnits(building, { random: () => 0.5 });
  assert.equal(result.levels, 6);
  assert.equal(result.unitsPerFloor, 4);
  assert.equal(result.unitCount, 24);
  assert.equal(result.residentialUnits, null);
  assert.equal(result.unitEstimateSource, 'random');
  assert.equal(estimateBuildingUnits({
    ...building,
    properties: { ...building.properties, attributes: result },
  }).source, 'random');
});

test('randomizer generates missing floor counts inside its configured bounds', () => {
  const building = footprint();
  const result = randomizeBuildingUnits(building, {
    random: () => 0,
    minimumFloors: 2,
    maximumFloors: 7,
    minimumUnitsPerFloor: 3,
    maximumUnitsPerFloor: 5,
  });
  assert.equal(result.levels, 2);
  assert.equal(result.unitsPerFloor, 3);
  assert.equal(result.unitCount, 6);
});

test('PTE capacity reports shortage or spare ports against the detected building demand', () => {
  const project = createProject();
  const building = footprint({ levels: 5, unitsPerFloor: 4 });
  const pte = pteAt([13.3505, 38.1205], 16);
  project.features.push(building, pte);

  const result = assessPteCapacity(project, pte);
  assert.equal(result.status, 'insufficient');
  assert.equal(result.requiredPorts, 20);
  assert.equal(result.currentPorts, 16);
  assert.equal(result.shortfall, 4);
  assert.equal(result.pointToPointFibreEquivalents, 20);

  pte.properties.attributes.portCount = 24;
  const adequate = assessPteCapacity(project, pte);
  assert.equal(adequate.status, 'adequate');
  assert.equal(adequate.sparePorts, 4);
});

test('PTE capacity remains unknown when no footprint or residential unit data is available', () => {
  const project = createProject();
  const pte = pteAt([13.3505, 38.1205]);
  project.features.push(pte);
  assert.equal(assessPteCapacity(project, pte).status, 'no-building');

  const building = footprint({ levels: 4 });
  project.features.push(building);
  assert.equal(assessPteCapacity(project, pte).status, 'missing-unit-data');
});
