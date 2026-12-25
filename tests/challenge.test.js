import test from 'node:test';
import assert from 'node:assert/strict';
import { createFeature, createProject, createRelationship } from '../src/core/schema.js';
import { evaluateChallenge, getChallengeHints, lineLengthKm, measureProject, updateChallengeRating } from '../src/network/challenge.js';
import { findPath } from '../src/network/graph.js';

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


test('each correctly ordered Alimenta relation earns a manual-compliance bonus', () => {
  const { project } = makeCompleteNetwork();
  const result = evaluateChallenge(project);
  assert.equal(result.compliantFeedLinks.length, 7);
  assert.equal(result.compliantFeedLinks.reduce((sum, item) => sum + item.points, 0), 35);
  assert.ok(result.compliantFeedLinks.every(item => item.title.includes('Manuale rispettato')));
});

test('a forward link that skips a required FTTH stage is penalised as a manual violation', () => {
  const { project, feeder, pte } = makeCompleteNetwork();
  project.relationships = project.relationships.filter(relation => !(relation.from === feeder.id && relation.to === pte.id));
  project.relationships.push(createRelationship(feeder.id, pte.id, 'feeds'));
  const result = evaluateChallenge(project);
  const mistake = result.mistakes.find(item => item.code === 'MANUAL_SEQUENCE');
  assert.ok(mistake);
  assert.equal(mistake.points, 10);
  assert.ok(mistake.hint.includes('manuale'));
});

test('hints recognise completed FTTH stages among duplicate unconnected assets', () => {
  const { project, feeder, cabinet, splitter, distribution, pte, drop, building } = makeCompleteNetwork();
  const duplicates = [
    [feeder, createFeature('cable', line(0.006), { attributes: { fiberCount: 48, cableCategory: 'feeder' } })],
    [cabinet, createFeature('cabinet', point(13.356, 38.12))],
    [splitter, createFeature('splitter', point(13.357, 38.12), { attributes: { splitterRatio: '1:8' } })],
    [distribution, createFeature('cable', line(0.007), { attributes: { fiberCount: 48, cableCategory: 'distribution' } })],
    [pte, createFeature('pte', point(13.358, 38.12))],
    [drop, createFeature('cable', line(0.008), { attributes: { fiberCount: 1, cableCategory: 'drop' } })],
    [building, createFeature('building', point(13.359, 38.12))],
  ];
  for (const [original, duplicate] of duplicates) {
    project.features.splice(project.features.indexOf(original), 0, duplicate);
  }

  const evaluation = evaluateChallenge(project);
  assert.ok(evaluation.compliantFeedLinks.some(item => item.title.includes('Splitter → cavo Distribuzione')));
  const hints = getChallengeHints(project);
  const completedStagePrompts = [
    'Collega la centrale al feeder',
    'Completa la tratta primaria',
    'Collega armadio e splitter',
    'Collega lo splitter al cavo',
    'Termina la distribuzione al PTE',
    'Collega il PTE al drop',
    'Completa il collegamento edificio',
  ];
  for (const prompt of completedStagePrompts) {
    assert.equal(hints.some(item => item.title.includes(prompt)), false, `non deve riproporre: ${prompt}`);
  }
});

test('hints accept any connected PCN when the project contains multiple PCN assets', () => {
  const { project, olt } = makeCompleteNetwork();
  const unconnectedPcn = createFeature('pcn', point(13.349, 38.12));
  const connectedPcn = createFeature('pcn', point(13.348, 38.12));
  project.features.push(unconnectedPcn, connectedPcn);
  project.relationships.push(createRelationship(connectedPcn.id, olt.id, 'connected'));

  const hints = getChallengeHints(project);
  assert.equal(hints.some(item => item.title === 'Collega il PCN'), false);
});

test('hints guide an OLT-only project to create the feeder stage first', async () => {
  const { getChallengeHints } = await import('../src/network/challenge.js');
  const project = createProject();
  project.features.push(createFeature('olt', point()));
  const hints = getChallengeHints(project);
  assert.ok(hints.length > 0);
  assert.match(hints[0].title, /tratta primaria/i);
  assert.match(hints[0].detail, /Cavo ottico/);
  assert.ok(hints[0].detail.includes('Primario (feeder)'));
  assert.match(hints[0].detail, /OLT → cavo → Armadio/);
  assert.ok(hints[0].detail.length < 150, 'il suggerimento deve restare breve e operativo');
});

test('a skipped OLT-to-cabinet link explains that feeder is a cable category, not a separate asset', async () => {
  const { getChallengeHints } = await import('../src/network/challenge.js');
  const project = createProject();
  const olt = createFeature('olt', point());
  const cabinet = createFeature('cabinet', point(13.351, 38.12));
  project.features.push(olt, cabinet);
  project.relationships.push(createRelationship(olt.id, cabinet.id, 'feeds'));

  const mistake = evaluateChallenge(project).mistakes.find(item => item.code === 'MANUAL_SEQUENCE');
  assert.ok(mistake);
  assert.match(mistake.hint, /Cavo ottico/);
  assert.ok(mistake.hint.includes('Primario (feeder)'));
  assert.match(mistake.hint, /OLT → cavo → Armadio/);
  assert.ok(mistake.hint.length < 150, 'anche l’hint di correzione deve restare breve');

  const hints = getChallengeHints(project);
  assert.equal(hints[0].kind, 'correction');
  assert.ok(hints[0].detail.includes('Primario (feeder)'));
});

test('hints prioritise correcting a broken manual sequence', async () => {
  const { getChallengeHints } = await import('../src/network/challenge.js');
  const { project, feeder, pte } = makeCompleteNetwork();
  project.relationships = project.relationships.filter(relation => !(relation.from === feeder.id && relation.to === pte.id));
  project.relationships.push(createRelationship(feeder.id, pte.id, 'feeds'));
  const hints = getChallengeHints(project);
  assert.equal(hints[0].kind, 'correction');
  assert.match(hints[0].title, /Sequenza FTTH non conforme/);
  assert.match(hints[0].detail, /prossima tappa/i);
});

test('technical validation errors include a practical corrective hint', async () => {
  const { getChallengeHints } = await import('../src/network/challenge.js');
  const project = createProject();
  project.features.push(createFeature('cable', line(), { attributes: { fiberCount: 0 } }));
  const hints = getChallengeHints(project);
  assert.equal(hints[0].kind, 'correction');
  assert.match(hints[0].detail, /Numero di fibre/);
});


test('the rating ledger shows -XX for a manual violation and +XX when it is corrected', () => {
  const project = createProject();
  const olt = createFeature('olt', point());
  const feeder = createFeature('cable', line(), { attributes: { fiberCount: 48, cableCategory: 'feeder' } });
  const pte = createFeature('pte', point(13.352, 38.12));
  project.features.push(olt, feeder, pte);
  project.relationships.push(createRelationship(olt.id, feeder.id, 'feeds'));

  const session = {
    ruleStates: {},
    activeMistakes: [],
    activeManualLinks: [],
    resolvedMistakes: [],
    events: [],
  };

  assert.equal(updateChallengeRating(session, evaluateChallenge(project)), 5);
  assert.equal(session.events[0].delta, 5);
  assert.match(session.events[0].title, /Manuale rispettato/);

  project.relationships = [createRelationship(olt.id, pte.id, 'feeds')];
  assert.equal(updateChallengeRating(session, evaluateChallenge(project)), -10);
  assert.equal(session.events[0].delta, -10);
  assert.match(session.events[0].title, /Sequenza FTTH non conforme/);

  project.relationships = [createRelationship(olt.id, feeder.id, 'feeds')];
  assert.equal(updateChallengeRating(session, evaluateChallenge(project)), 10);
  assert.equal(session.events[0].delta, 15);
  assert.match(session.events[0].title, /Errore corretto/);
});

test('the rating ledger reverses an earlier manual bonus when a compliant link is removed', () => {
  const project = createProject();
  const olt = createFeature('olt', point());
  const feeder = createFeature('cable', line(), { attributes: { fiberCount: 48, cableCategory: 'feeder' } });
  project.features.push(olt, feeder);
  project.relationships.push(createRelationship(olt.id, feeder.id, 'feeds'));
  const session = { ruleStates: {}, activeMistakes: [], activeManualLinks: [], resolvedMistakes: [], events: [] };

  assert.equal(updateChallengeRating(session, evaluateChallenge(project)), 5);
  project.relationships = [];
  assert.equal(updateChallengeRating(session, evaluateChallenge(project)), 0);
  assert.equal(session.events[0].delta, -5);
  assert.match(session.events[0].title, /rimosso o modificato/);
});


test('an optical splice closure carries the FTTH path transparently between separate feeder cable sections', () => {
  const { project, olt, feeder, cabinet, building } = makeCompleteNetwork();
  const secondFeeder = createFeature('cable', line(0.001), {
    attributes: { fiberCount: 48, cableCategory: 'feeder' },
  });
  const closure = createFeature('splice_closure', point(13.351, 38.12));
  project.features.push(closure, secondFeeder);
  project.relationships = project.relationships.filter(relation =>
    !(relation.from === feeder.id && relation.to === cabinet.id)
  );
  project.relationships.push(
    createRelationship(feeder.id, closure.id, 'spliced_to'),
    createRelationship(closure.id, secondFeeder.id, 'spliced_to'),
    createRelationship(secondFeeder.id, cabinet.id, 'feeds'),
  );

  const result = evaluateChallenge(project);
  assert.equal(result.objectives.find(item => item.id === 'feeder_segment').complete, true);
  assert.equal(result.objectives.find(item => item.id === 'end_to_end').complete, true);
  assert.equal(result.mistakes.length, 0);

  const path = findPath(project, olt.id, building.id);
  assert.ok(path);
  assert.ok(path.includes(feeder.id));
  assert.ok(path.includes(closure.id));
  assert.ok(path.includes(secondFeeder.id));
});
