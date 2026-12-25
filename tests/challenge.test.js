import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeature, createProject, createRelationship } from '../src/core/schema.js';
import { evaluateChallenge, lineLengthKm, measureProject } from '../src/network/challenge.js';

const point = (lon = 13.35, lat = 38.12) => ({ type: 'Point', coordinates: [lon, lat] });
const line = (offset = 0) => ({
  type: 'LineString',
  coordinates: [[13.35 + offset, 38.12], [13.351 + offset, 38.12]],
});

function makeCompleteNetwork() {
  const project = createProject();
  const olt = createFeature('olt', point());
  const feeder = createFeature('cable', line(), { attributes: { fiberCount: 48, cableCategory: 'feeder' } });
  const cabinet = createFeature('cabinet', point(13.351, 38.12));
  const splitter = createFeature('splitter', point(13.352, 38.12), { attributes: { splitterRatio: '1:16' } });
  const distribution = createFeature('cable', line(0.002), { attributes: { fiberCount: 48, cableCategory: 'distribution' } });
  const pte = createFeature('pte', point(13.353, 38.12));
  const drop = createFeature('cable', line(0.003), { attributes: { fiberCount: 1, cableCategory: 'drop' } });
  const building = createFeature('building', point(13.354, 38.12));
  const road = createFeature('road', line(0.004));
  const duct = createFeature('duct', line(0.005), { attributes: { capacity: 4 } });
  project.features.push(olt, feeder, cabinet, splitter, distribution, pte, drop, building, road, duct);
  for (const [from, to] of [
    [olt, feeder],
    [feeder, cabinet],
    [cabinet, splitter],
    [splitter, distribution],
    [distribution, pte],
    [pte, drop],
    [drop, building],
  ]) project.relationships.push(createRelationship(from.id, to.id, 'feeds'));
  project.relationships.push(createRelationship(feeder.id, duct.id, 'contains'));
  return { project, olt, feeder, cabinet, splitter, distribution, pte, drop, building };
}

test('line length and kilometre totals use every segment of road, cable and duct geometries', () => {
  const project = createProject();
  project.features.push(
    createFeature('road', { type: 'LineString', coordinates: [[0, 0], [0, 0.01]] }),
    createFeature('cable', { type: 'LineString', coordinates: [[0, 0], [0.01, 0]] }, { attributes: { fiberCount: 12 } }),
    createFeature('duct', { type: 'LineString', coordinates: [[0, 0], [0, 0.005], [0, 0.01]] }),
  );
  assert.ok(lineLengthKm(project.features[0].geometry) > 1.10);
  assert.ok(lineLengthKm(project.features[0].geometry) < 1.12);
  const totals = measureProject(project);
  assert.ok(totals.roadKm > 1.10 && totals.roadKm < 1.12);
  assert.ok(totals.cableKm > 1.10 && totals.cableKm < 1.13);
  assert.ok(totals.ductKm > 1.10 && totals.ductKm < 1.12);
});

test('a complete directed FTTH chain satisfies the feeder, distribution, drop and end-to-end objectives', () => {
  const { project } = makeCompleteNetwork();
  const result = evaluateChallenge(project);
  const complete = new Map(result.objectives.map(item => [item.id, item.complete]));
  assert.equal(complete.get('feeder_segment'), true);
  assert.equal(complete.get('distribution_segment'), true);
  assert.equal(complete.get('drop_segment'), true);
  assert.equal(complete.get('end_to_end'), true);
  assert.equal(complete.get('duct_containment'), true);
  assert.equal(result.mistakes.length, 0);
});

test('reversing a feed relationship is a scored mistake', () => {
  const { project, cabinet, feeder } = makeCompleteNetwork();
  project.relationships = project.relationships.filter(relation => !(relation.from === feeder.id && relation.to === cabinet.id));
  project.relationships.push(createRelationship(cabinet.id, feeder.id, 'feeds'));
  const result = evaluateChallenge(project);
  assert.ok(result.mistakes.some(item => item.code === 'FEED_DIRECTION' && item.points === 10));
  assert.equal(result.objectives.find(item => item.id === 'end_to_end').complete, false);
});

test('an optional PCN earns its objective only when explicitly connected to the OLT', () => {
  const { project, olt } = makeCompleteNetwork();
  const pcn = createFeature('pcn', point(13.349, 38.12));
  project.features.push(pcn);
  assert.ok(evaluateChallenge(project).mistakes.some(item => item.code === 'PCN_NOT_CONNECTED'));
  project.relationships.push(createRelationship(pcn.id, olt.id, 'connected'));
  const result = evaluateChallenge(project);
  assert.equal(result.objectives.find(item => item.id === 'pcn_handoff').complete, true);
  assert.equal(result.mistakes.some(item => item.code === 'PCN_NOT_CONNECTED'), false);
});

test('an invalid fibre count becomes a scored technical mistake', () => {
  const project = createProject();
  project.features.push(createFeature('cable', line(), { attributes: { fiberCount: 0 } }));
  assert.ok(evaluateChallenge(project).mistakes.some(item => item.code === 'INVALID_FIBRE_COUNT' && item.points === 10));
});
