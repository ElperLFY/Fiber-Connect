import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeature, createProject, createRelationship } from '../src/core/schema.js';
import { validateProject } from '../src/network/validation.js';
import { findPath } from '../src/network/graph.js';

const point = (lon = 12.5, lat = 41.9) => ({ type: 'Point', coordinates: [lon, lat] });
const line = () => ({ type: 'LineString', coordinates: [[12.5, 41.9], [12.501, 41.901]] });

test('empty project has no structural validation findings', () => {
  assert.deepEqual(validateProject(createProject()), []);
});

test('valid cable geometry and fibre count pass structural validation', () => {
  const project = createProject();
  project.features.push(createFeature('cable', line(), { attributes: { fiberCount: 48 } }));
  assert.deepEqual(validateProject(project), []);
});

test('invalid cable fibre count is reported as an error', () => {
  const project = createProject();
  project.features.push(createFeature('cable', line(), { attributes: { fiberCount: 0 } }));
  assert.ok(validateProject(project).some(issue => issue.code === 'INVALID_FIBRE_COUNT' && issue.severity === 'error'));
});

test('point asset with line geometry is rejected', () => {
  const project = createProject();
  project.features.push(createFeature('chamber', line()));
  assert.ok(validateProject(project).some(issue => issue.code === 'GEOMETRY_MISMATCH'));
});

test('road centre-lines and closed building footprints pass geometry validation', () => {
  const project = createProject();
  const polygon = {
    type: 'Polygon',
    coordinates: [[[13.35, 38.12], [13.351, 38.12], [13.351, 38.121], [13.35, 38.121], [13.35, 38.12]]],
  };
  project.features.push(createFeature('road', line()), createFeature('building_footprint', polygon));
  assert.deepEqual(validateProject(project), []);
});

test('open building polygon ring is rejected', () => {
  const project = createProject();
  const polygon = {
    type: 'Polygon',
    coordinates: [[[13.35, 38.12], [13.351, 38.12], [13.351, 38.121], [13.35, 38.121]]],
  };
  project.features.push(createFeature('building_footprint', polygon));
  assert.ok(validateProject(project).some(issue => issue.code === 'GEOMETRY_MISMATCH'));
});

test('broken relationship endpoint is reported', () => {
  const project = createProject();
  const chamber = createFeature('chamber', point());
  project.features.push(chamber);
  project.relationships.push(createRelationship(chamber.id, 'missing-asset', 'connected'));
  assert.ok(validateProject(project).some(issue => issue.code === 'BROKEN_REFERENCE'));
});

test('optical graph finds a path through explicitly connected assets', () => {
  const project = createProject();
  const olt = createFeature('olt', point());
  const splitter = createFeature('splitter', point());
  const pte = createFeature('pte', point());
  project.features.push(olt, splitter, pte);
  project.relationships.push(createRelationship(olt.id, splitter.id, 'feeds'));
  project.relationships.push(createRelationship(splitter.id, pte.id, 'terminates_at'));
  assert.deepEqual(findPath(project, olt.id, pte.id), [olt.id, splitter.id, pte.id]);
});

test('declared duct capacity is checked against contains relationships', () => {
  const project = createProject();
  const duct = createFeature('duct', line(), { attributes: { capacity: 1 } });
  const cableA = createFeature('cable', line(), { attributes: { fiberCount: 24 } });
  const cableB = createFeature('cable', line(), { attributes: { fiberCount: 24 } });
  project.features.push(duct, cableA, cableB);
  project.relationships.push(createRelationship(cableA.id, duct.id, 'contains'));
  project.relationships.push(createRelationship(cableB.id, duct.id, 'contains'));
  assert.ok(validateProject(project).some(issue => issue.code === 'CAPACITY_EXCEEDED'));
});


test('an optical splice joins two separate cable sections through one closure', () => {
  const project = createProject();
  const cableA = createFeature('cable', line(), { attributes: { fiberCount: 48 } });
  const cableB = createFeature('cable', {
    type: 'LineString',
    coordinates: [[12.501, 41.901], [12.502, 41.902]],
  }, { attributes: { fiberCount: 48 } });
  const closure = createFeature('splice_closure', point(12.501, 41.901));
  project.features.push(cableA, cableB, closure);
  project.relationships.push(
    createRelationship(cableA.id, closure.id, 'spliced_to'),
    createRelationship(closure.id, cableB.id, 'spliced_to'),
  );

  assert.deepEqual(validateProject(project), []);
  assert.deepEqual(findPath(project, cableA.id, cableB.id), [cableA.id, closure.id, cableB.id]);
});

test('a splice relation must connect a cable and an optical splice closure', () => {
  const project = createProject();
  const cable = createFeature('cable', line(), { attributes: { fiberCount: 48 } });
  const pte = createFeature('pte', point());
  project.features.push(cable, pte);
  project.relationships.push(createRelationship(cable.id, pte.id, 'spliced_to'));
  assert.ok(validateProject(project).some(issue =>
    issue.code === 'INVALID_SPLICE_ENDPOINTS' && issue.severity === 'error'
  ));
});

test('a splice closure with fewer than two cable sections is reported as incomplete, not as a hard error', () => {
  const project = createProject();
  const cable = createFeature('cable', line(), { attributes: { fiberCount: 48 } });
  const closure = createFeature('splice_closure', point());
  project.features.push(cable, closure);
  project.relationships.push(createRelationship(cable.id, closure.id, 'spliced_to'));

  const findings = validateProject(project);
  assert.ok(findings.some(issue =>
    issue.code === 'INCOMPLETE_OPTICAL_SPLICE' && issue.severity === 'warning'
  ));
  assert.equal(findings.some(issue => issue.severity === 'error'), false);
});


test('contains selection stores the cable as the source and the selected duct as the container', async () => {
  const { orientRelationshipEndpoints } = await import('../src/network/graph.js');
  const project = createProject();
  const duct = createFeature('duct', line(), { attributes: { capacity: 1 } });
  const cableA = createFeature('cable', line(), { attributes: { fiberCount: 24 } });
  const cableB = createFeature('cable', line(), { attributes: { fiberCount: 24 } });
  project.features.push(duct, cableA, cableB);

  for (const cable of [cableA, cableB]) {
    const endpoints = orientRelationshipEndpoints(duct, cable, 'contains');
    project.relationships.push(createRelationship(endpoints.from, endpoints.to, 'contains'));
  }

  const findings = validateProject(project);
  assert.ok(findings.some(issue => issue.code === 'CAPACITY_EXCEEDED'));
  assert.equal(findings.some(issue => issue.code === 'CONTAINS_TARGET_TYPE'), false);
});

test('a splitter with an incoming feeds relation is connected without making feeds bidirectional', () => {
  const project = createProject();
  const olt = createFeature('olt', point());
  const splitter = createFeature('splitter', point());
  project.features.push(olt, splitter);
  project.relationships.push(createRelationship(olt.id, splitter.id, 'feeds'));

  assert.equal(validateProject(project).some(issue =>
    issue.code === 'UNCONNECTED_SPLITTER' && issue.featureId === splitter.id
  ), false);
  assert.deepEqual(findPath(project, olt.id, splitter.id), [olt.id, splitter.id]);
  assert.equal(findPath(project, splitter.id, olt.id), null);
});
