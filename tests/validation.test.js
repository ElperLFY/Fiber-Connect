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
