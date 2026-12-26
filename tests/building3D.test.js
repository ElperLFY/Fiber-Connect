import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeature, createProject } from '../src/core/schema.js';
import {
  createBuildingPlanProjection,
  createVerticalProfileMetadata,
  deriveBuilding3DProfile,
} from '../src/network/building3D.js';

function makeBuilding(attributes = {}) {
  return createFeature('building_footprint', {
    type: 'Polygon',
    coordinates: [[
      [13.35, 38.12],
      [13.3502, 38.12],
      [13.3502, 38.1201],
      [13.35, 38.1201],
      [13.35, 38.12],
    ]],
  }, { label: 'Edificio test', attributes });
}

test('the 3D profile derives metric footprint dimensions and per-floor elevation from declared height and levels', () => {
  const building = makeBuilding({ levels: 5, heightM: 15 });
  const profile = deriveBuilding3DProfile(building);

  assert.equal(profile.levels, 5);
  assert.equal(profile.heightM, 15);
  assert.equal(profile.floorHeightM, 3);
  assert.ok(profile.widthM > 15 && profile.widthM < 20);
  assert.ok(profile.depthM > 10 && profile.depthM < 13);
  assert.equal(profile.estimatedHeight, false);
  assert.equal(profile.estimatedLevels, false);
  assert.ok(Number.isFinite(profile.anchorCoordinates[0]));
  assert.ok(Number.isFinite(profile.anchorCoordinates[1]));
});

test('missing height is estimated at three metres per floor and explicitly flagged', () => {
  const profile = deriveBuilding3DProfile(makeBuilding({ levels: 4 }));
  assert.equal(profile.levels, 4);
  assert.equal(profile.heightM, 12);
  assert.equal(profile.floorHeightM, 3);
  assert.equal(profile.estimatedHeight, true);
});

test('missing floor count is estimated from declared height and explicitly flagged', () => {
  const profile = deriveBuilding3DProfile(makeBuilding({ heightM: 18 }));
  assert.equal(profile.levels, 6);
  assert.equal(profile.heightM, 18);
  assert.equal(profile.estimatedLevels, true);
});

test('a building without levels or height is rejected instead of inventing a model', () => {
  assert.throws(() => deriveBuilding3DProfile(makeBuilding({})), /non ha piani né altezza/);
});

test('unreasonable average floor heights are rejected', () => {
  assert.throws(() => deriveBuilding3DProfile(makeBuilding({ levels: 2, heightM: 30 })), /Altezza media del piano/);
});

test('the saved 2D cable projection runs from its associated PTE to the vertical riser anchor', () => {
  const project = createProject();
  const building = makeBuilding({ levels: 5, heightM: 15 });
  const pte = createFeature('pte', { type: 'Point', coordinates: [13.35001, 38.12005] });
  project.features.push(building, pte);
  const projection = createBuildingPlanProjection(project, building);

  assert.equal(projection.type, 'LineString');
  assert.equal(projection.coordinates.length, 2);
  assert.deepEqual(projection.coordinates[0], pte.geometry.coordinates);
  assert.notDeepEqual(projection.coordinates[0], projection.coordinates[1]);
});

test('without an associated PTE the plan projection runs from the nearest facade to the riser anchor', () => {
  const project = createProject();
  const building = makeBuilding({ levels: 4, heightM: 12 });
  project.features.push(building);
  const projection = createBuildingPlanProjection(project, building);

  assert.equal(projection.type, 'LineString');
  assert.equal(projection.coordinates.length, 2);
  assert.notDeepEqual(projection.coordinates[0], projection.coordinates[1]);
});

test('vertical cable metadata stores one elevation stop per reached floor and retains the 2D projection mode', () => {
  const profile = deriveBuilding3DProfile(makeBuilding({ levels: 5, heightM: 15 }));
  const metadata = createVerticalProfileMetadata(profile, 3);

  assert.equal(metadata.schemaVersion, 1);
  assert.equal(metadata.floorCount, 5);
  assert.equal(metadata.floorStops.length, 4);
  assert.deepEqual(metadata.floorStops.map(item => item.floor), [0, 1, 2, 3]);
  assert.deepEqual(metadata.floorStops.map(item => item.elevationM), [0, 3, 6, 9]);
  assert.equal(metadata.verticalLengthM, 9);
  assert.equal(metadata.projection, 'planimetric-2d-line-plus-vertical-profile');
});
