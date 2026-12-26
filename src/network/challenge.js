import { validateProject } from './validation.js';

const EARTH_RADIUS_M = 6_371_008.8;
const toRadians = degrees => degrees * Math.PI / 180;

function haversineKm(a, b) {
  const lat1 = toRadians(a[1]);
  const lat2 = toRadians(b[1]);
  const deltaLat = lat2 - lat1;
  const deltaLon = toRadians(b[0] - a[0]);
  const h = Math.sin(deltaLat / 2) ** 2
    + Math.cos(lat1) * Math.cos(lat2) * Math.sin(deltaLon / 2) ** 2;
  return (2 * EARTH_RADIUS_M * Math.asin(Math.sqrt(Math.min(1, h)))) / 1000;
}

export function lineLengthKm(geometry) {
  if (geometry?.type !== 'LineString' || !Array.isArray(geometry.coordinates)) return 0;
  let length = 0;
  for (let index = 1; index < geometry.coordinates.length; index += 1) {
    const previous = geometry.coordinates[index - 1];
    const current = geometry.coordinates[index];
    if (
      Array.isArray(previous) && Array.isArray(current)
      && Number.isFinite(previous[0]) && Number.isFinite(previous[1])
      && Number.isFinite(current[0]) && Number.isFinite(current[1])
    ) {
      length += haversineKm(previous, current);
    }
  }
  return length;
}

export function cableLengthKm(feature) {
  const planLengthKm = lineLengthKm(feature?.geometry);
  const profile = feature?.properties?.attributes?.verticalProfile3D;
  const storedVerticalLengthM = Number(profile?.verticalLengthM);
  const floorStops = Array.isArray(profile?.floorStops) ? profile.floorStops : [];
  const fallbackVerticalLengthM = floorStops.length > 1
    ? Math.max(...floorStops.map(stop => Number(stop.elevationM) || 0))
      - Math.min(...floorStops.map(stop => Number(stop.elevationM) || 0))
    : 0;
  const verticalLengthKm = Number.isFinite(storedVerticalLengthM) && storedVerticalLengthM >= 0
    ? storedVerticalLengthM / 1000
    : fallbackVerticalLengthM / 1000;
  return planLengthKm + verticalLengthKm;
}

export function measureProject(project) {
  const totals = { roadKm: 0, cableKm: 0, ductKm: 0 };
  for (const feature of project?.features || []) {
    const length = lineLengthKm(feature.geometry);
    if (feature.type === 'road') totals.roadKm += length;
    if (feature.type === 'cable') totals.cableKm += cableLengthKm(feature);
    if (feature.type === 'duct') totals.ductKm += length;
  }
  totals.totalKm = totals.roadKm + totals.cableKm + totals.ductKm;
  return totals;
}

const cableCategory = feature => String(feature?.properties?.attributes?.cableCategory || '').toLowerCase();
const isType = type => feature => feature?.type === type;
const isCable = category => feature => feature?.type === 'cable' && cableCategory(feature) === category;

function buildFeedAdjacency(project) {
  const features = project?.features || [];
  const byId = new Map(features.map(feature => [feature.id, feature]));
  const adjacency = new Map(features.map(feature => [feature.id, []]));
  for (const relation of project?.relationships || []) {
    if (!adjacency.has(relation.from) || !adjacency.has(relation.to)) continue;
    if (relation.kind === 'feeds') {
      adjacency.get(relation.from).push(relation.to);
      continue;
    }
    if (relation.kind !== 'spliced_to') continue;
    const from = byId.get(relation.from);
    const to = byId.get(relation.to);
    const cableToClosure = from?.type === 'cable' && to?.type === 'splice_closure';
    const closureToCable = from?.type === 'splice_closure' && to?.type === 'cable';
    if (!cableToClosure && !closureToCable) continue;
    // A splice closure is a passive, bidirectional continuity node between cable sections.
    adjacency.get(relation.from).push(relation.to);
    adjacency.get(relation.to).push(relation.from);
  }
  return adjacency;
}

function reachableFrom(adjacency, startId) {
  const visited = new Set([startId]);
  const queue = [startId];
  while (queue.length) {
    const current = queue.shift();
    for (const next of adjacency.get(current) || []) {
      if (visited.has(next)) continue;
      visited.add(next);
      queue.push(next);
    }
  }
  return visited;
}

function hasFeedSequence(project, roleMatchers) {
  const features = project?.features || [];
  const adjacency = buildFeedAdjacency(project);
  let frontier = features.filter(roleMatchers[0]);
  if (!frontier.length) return false;

  for (const matcher of roleMatchers.slice(1)) {
    const candidates = features.filter(matcher);
    const next = new Map();
    for (const current of frontier) {
      const reachable = reachableFrom(adjacency, current.id);
      for (const candidate of candidates) {
        if (reachable.has(candidate.id)) next.set(candidate.id, candidate);
      }
    }
    frontier = [...next.values()];
    if (!frontier.length) return false;
  }
  return true;
}

function networkStage(feature) {
  if (feature?.type === 'olt') return 0;
  if (feature?.type === 'cable' && cableCategory(feature) === 'feeder') return 1;
  if (feature?.type === 'cabinet') return 2;
  if (feature?.type === 'splitter') return 3;
  if (feature?.type === 'cable' && cableCategory(feature) === 'distribution') return 4;
  if (feature?.type === 'pte') return 5;
  if (feature?.type === 'cable' && cableCategory(feature) === 'drop') return 6;
  if (feature?.type === 'building') return 7;
  return null;
}

const FEEDER_SETUP_HINT = 'Crea un Cavo ottico, imposta Tipologia cavo = “Primario (feeder)” e collega OLT → cavo → Armadio con “Alimenta”.';

const ERROR_PENALTIES = Object.freeze({
  DUPLICATE_OR_MISSING_ID: 15,
  DUPLICATE_RELATIONSHIP_ID: 15,
  UNKNOWN_ASSET_TYPE: 15,
  GEOMETRY_MISMATCH: 10,
  INVALID_FIBRE_COUNT: 10,
  INVALID_SPLITTER_RATIO: 10,
  BROKEN_REFERENCE: 15,
  CAPACITY_EXCEEDED: 10,
  UNKNOWN_RELATIONSHIP: 10,
  INVALID_SPLICE_ENDPOINTS: 10,
});

const VALIDATION_HINTS = Object.freeze({
  DUPLICATE_OR_MISSING_ID: 'Ogni elemento deve avere un ID univoco. Elimina o ricrea l’elemento duplicato, senza riutilizzare identificativi.',
  DUPLICATE_RELATIONSHIP_ID: 'Controlla le relazioni duplicate o prive di ID e ricreale tramite Aggiungi relazione.',
  UNKNOWN_ASSET_TYPE: 'Sostituisci l’elemento con uno dei tipi infrastrutturali disponibili nel pannello Aggiungi.',
  GEOMETRY_MISMATCH: 'La geometria deve corrispondere al tipo: i nodi usano un Punto, cavi/strade/cavidotti una LineString e gli edifici una Sagoma poligonale chiusa.',
  INVALID_FIBRE_COUNT: 'Seleziona il cavo, apri gli attributi tecnici e imposta Numero di fibre a un intero positivo.',
  INVALID_SPLITTER_RATIO: 'Apri gli attributi dello splitter e usa un rapporto nel formato 1:4, 1:8, 1:16 o un altro rapporto previsto dal componente.',
  BROKEN_REFERENCE: 'Apri Relazioni e ricrea il collegamento usando due elementi che esistono ancora nel progetto.',
  CAPACITY_EXCEEDED: 'Verifica la capacità dichiarata del cavidotto/cameretta e riduci gli elementi contenuti oppure correggi la capacità sulla base dei dati tecnici.',
  UNKNOWN_RELATIONSHIP: 'Ricrea il collegamento scegliendo una relazione disponibile: Contiene, Connesso a, Giuntato a, Termina in, Alimenta o Serve.',
  INVALID_SPLICE_ENDPOINTS: 'Per Giuntato a seleziona un Cavo ottico e un Giunto ottico. Collega ogni tratta che deve proseguire allo stesso giunto.',
});

export function evaluateChallenge(project) {
  const features = project?.features || [];
  const relationships = project?.relationships || [];
  const metrics = measureProject(project);
  const pcnFeatures = features.filter(isType('pcn'));
  const oltFeatures = features.filter(isType('olt'));
  const pcnLinked = pcnFeatures.some(pcn => oltFeatures.some(olt =>
    relationships.some(relation => relation.kind === 'connected'
      && ((relation.from === pcn.id && relation.to === olt.id)
        || (relation.from === olt.id && relation.to === pcn.id)))
  ));

  const objectives = [
    {
      id: 'road_base',
      title: 'Base stradale disponibile',
      detail: 'Almeno un asse stradale è presente come riferimento del tracciato.',
      points: 5,
      complete: features.some(feature => feature.type === 'road' && lineLengthKm(feature.geometry) > 0),
    },
    {
      id: 'feeder_segment',
      title: 'Tratta primaria: OLT → feeder → armadio',
      detail: 'Collega in sequenza la centrale OLT, un cavo di categoria Primario e un armadio usando relazioni Alimenta.',
      points: 20,
      complete: hasFeedSequence(project, [isType('olt'), isCable('feeder'), isType('cabinet')]),
    },
    {
      id: 'distribution_segment',
      title: 'Distribuzione: armadio → splitter → distribuzione → PTE',
      detail: 'Realizza la catena dal nodo di distribuzione allo splitter, al cavo di distribuzione e al PTE/ROE.',
      points: 20,
      complete: hasFeedSequence(project, [isType('cabinet'), isType('splitter'), isCable('distribution'), isType('pte')]),
    },
    {
      id: 'drop_segment',
      title: 'Derivazione utente: PTE → drop → edificio',
      detail: 'Collega il PTE all’accesso edificio tramite un cavo di categoria Derivazione utente.',
      points: 15,
      complete: hasFeedSequence(project, [isType('pte'), isCable('drop'), isType('building')]),
    },
    {
      id: 'end_to_end',
      title: 'Percorso ottico completo',
      detail: 'Esiste un percorso diretto e ordinato dalla centrale fino all’accesso dell’edificio, con tutti i segmenti richiesti.',
      points: 30,
      complete: hasFeedSequence(project, [
        isType('olt'),
        isCable('feeder'),
        isType('cabinet'),
        isType('splitter'),
        isCable('distribution'),
        isType('pte'),
        isCable('drop'),
        isType('building'),
      ]),
    },
    {
      id: 'duct_containment',
      title: 'Cavo instradato in un cavidotto',
      detail: 'Almeno un cavo ottico è associato al cavidotto tramite la relazione Contiene (cavo → cavidotto).',
      points: 5,
      complete: relationships.some(relation => relation.kind === 'contains'
        && features.some(feature => feature.id === relation.from && feature.type === 'cable')
        && features.some(feature => feature.id === relation.to && feature.type === 'duct')),
    },
    {
      id: 'pcn_handoff',
      title: 'PCN collegato alla centrale OLT',
      detail: 'Obiettivo facoltativo: se inserisci un PCN, collegalo alla centrale con una relazione Connesso a.',
      points: 5,
      complete: pcnLinked,
      optional: true,
      available: pcnFeatures.length > 0,
    },
  ];

  const mistakes = validateProject(project).filter(issue => issue.severity === 'error').map(issue => ({
    id: `validation:${issue.code}:${issue.featureId || 'project'}`,
    code: issue.code,
    title: issue.title,
    detail: issue.message,
    points: ERROR_PENALTIES[issue.code] ?? 8,
    hint: VALIDATION_HINTS[issue.code] || 'Apri l’elemento interessato e confronta geometria, attributi e relazioni con le regole del manuale.',
    featureId: issue.featureId || null,
  }));

  const byId = new Map(features.map(feature => [feature.id, feature]));
  const expectedNextStage = new Map([[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]]);
  const stageLabels = [
    'Centrale OLT',
    'cavo Primario (feeder)',
    'Armadio',
    'Splitter',
    'cavo Distribuzione',
    'PTE / ROE',
    'cavo Derivazione utente',
    'Accesso edificio',
  ];
  const compliantFeedLinks = [];

  for (const relation of relationships.filter(item => item.kind === 'feeds')) {
    const fromFeature = byId.get(relation.from);
    const toFeature = byId.get(relation.to);
    const from = networkStage(fromFeature);
    const to = networkStage(toFeature);
    if (from === null || to === null) continue;

    if (expectedNextStage.get(from) === to) {
      compliantFeedLinks.push({
        id: `manual-feed:${relation.id}`,
        title: `Manuale rispettato: ${stageLabels[from]} → ${stageLabels[to]}`,
        detail: 'Collegamento Alimenta nel verso e nell’ordine previsti dalla catena FTTH descritta nel manuale.',
        points: 5,
        relationshipId: relation.id,
      });
      continue;
    }

    const reversed = from > to;
    const expectedIndex = expectedNextStage.get(from);
    const expected = stageLabels[expectedIndex] || 'nessun collegamento diretto previsto';
    const nextAfterTargetIndex = expectedNextStage.get(to);
    mistakes.push({
      id: `feed-sequence:${relation.id}`,
      code: reversed ? 'FEED_DIRECTION' : 'MANUAL_SEQUENCE',
      title: reversed ? 'Direzione di alimentazione invertita' : 'Sequenza FTTH non conforme al manuale',
      detail: reversed
        ? `La relazione Alimenta va nel verso opposto. Verifica che il flusso proceda dalla centrale verso l’utente; da “${stageLabels[from]}” il passaggio previsto è “${expected}”.`
        : `Dopo “${stageLabels[from]}” il manuale prevede “${expected}”, non “${stageLabels[to]}”. Inserisci l’elemento intermedio corretto e collega i due tratti in sequenza.`,
      hint: reversed
        ? `La relazione è invertita: controlla il verso e ricrea Alimenta dalla tappa più vicina alla centrale verso quella successiva. Dopo “${stageLabels[to]}” la tappa ammessa è “${stageLabels[nextAfterTargetIndex] || 'nessuna tappa diretta'}”.${nextAfterTargetIndex === 1 ? ` ${FEEDER_SETUP_HINT}` : ''}`
        : expectedIndex === 1
          ? FEEDER_SETUP_HINT
          : `Come indicato dal manuale, la prossima tappa dopo “${stageLabels[from]}” è “${expected}”. Aggiungila e collega prima l’origine alla tappa prevista.`,
      points: 10,
      featureId: relation.from,
    });
  }

  if (pcnFeatures.length && !pcnLinked) {
    mistakes.push({
      id: 'pcn-unlinked',
      code: 'PCN_NOT_CONNECTED',
      title: 'PCN non collegato alla centrale',
      detail: 'Il PCN inserito nella missione deve avere una relazione Connesso a con il nodo OLT.',
      hint: 'Seleziona il PCN, premi Aggiungi relazione, scegli la centrale OLT e imposta Connesso a. Non usare Alimenta per questo collegamento.',
      points: 5,
      featureId: pcnFeatures[0].id,
    });
  }

  return { objectives, mistakes, metrics, compliantFeedLinks };
}

export function getChallengeHints(project) {
  const evaluation = evaluateChallenge(project);
  const features = project?.features || [];
  const relationships = project?.relationships || [];
  const hints = [];
  const byId = new Map(features.map(feature => [feature.id, feature]));
  const add = (title, detail, kind = 'next') => {
    if (hints.length < 3) hints.push({ title, detail, kind });
  };

  for (const mistake of evaluation.mistakes) {
    add(`Correggi: ${mistake.title}`, mistake.hint || mistake.detail, 'correction');
  }
  if (hints.length) return hints;

  const getAll = predicate => features.filter(predicate);
  const opticalContinuity = buildFeedAdjacency(project);
  const hasFeedBetween = (sources, targets) => sources.some(source => {
    const reachable = reachableFrom(opticalContinuity, source.id);
    return targets.some(target => reachable.has(target.id));
  });
  const olts = getAll(feature => feature.type === 'olt');
  if (!olts.length) {
    add('Posiziona la centrale TLC / OLT', 'Aggiungi il nodo Centrale TLC / POP (OLT): è il punto di origine della rete nell’esercitazione.');
  } else {
    const feeders = getAll(feature => feature.type === 'cable' && cableCategory(feature) === 'feeder');
    const cabinets = getAll(feature => feature.type === 'cabinet');
    const splitters = getAll(feature => feature.type === 'splitter');
    const distributions = getAll(feature => feature.type === 'cable' && cableCategory(feature) === 'distribution');
    const ptes = getAll(feature => feature.type === 'pte');
    const drops = getAll(feature => feature.type === 'cable' && cableCategory(feature) === 'drop');
    const buildings = getAll(feature => feature.type === 'building');

    if (!feeders.length) {
      add('Crea la tratta primaria', FEEDER_SETUP_HINT);
    } else if (!hasFeedBetween(olts, feeders)) {
      add('Collega la centrale al feeder', 'Seleziona la centrale OLT → Aggiungi relazione → seleziona il cavo Primario → Alimenta.');
    } else if (!cabinets.length) {
      add('Inserisci l’armadio', 'Aggiungi un Armadio di distribuzione dopo il feeder e collegalo con Alimenta dal cavo Primario verso l’armadio.');
    } else if (!hasFeedBetween(feeders, cabinets)) {
      add('Completa la tratta primaria', 'Crea la relazione Alimenta dal cavo Primario verso l’armadio. Il cavo deve essere un elemento intermedio, non solo una linea vicina al nodo.');
    }

    if (!splitters.length) {
      add('Aggiungi lo splitter', 'Dopo l’armadio inserisci uno Splitter passivo. Scegli un rapporto previsto dal componente, per esempio 1:8 o 1:16.');
    } else if (cabinets.length && !hasFeedBetween(cabinets, splitters)) {
      add('Collega armadio e splitter', 'Crea la relazione Alimenta dall’Armadio allo Splitter: non invertire origine e destinazione.');
    }

    if (!distributions.length) {
      add('Disegna il cavo di distribuzione', 'Aggiungi un Cavo ottico e imposta Tipologia cavo = Distribuzione. La catena prosegue dallo splitter.');
    } else if (splitters.length && !hasFeedBetween(splitters, distributions)) {
      add('Collega lo splitter al cavo', 'Crea Alimenta dallo Splitter al cavo con categoria Distribuzione.');
    }

    if (!ptes.length) {
      add('Posiziona il PTE / ROE', 'Aggiungi il PTE / ROE come punto terminale della distribuzione, poi collegalo al cavo Distribuzione con Alimenta.');
    } else if (distributions.length && !hasFeedBetween(distributions, ptes)) {
      add('Termina la distribuzione al PTE', 'Crea la relazione Alimenta dal cavo Distribuzione al PTE / ROE.');
    }

    if (!drops.length) {
      add('Aggiungi il cavo di derivazione', 'Disegna un Cavo ottico e imposta Tipologia cavo = Derivazione utente (drop).');
    } else if (ptes.length && !hasFeedBetween(ptes, drops)) {
      add('Collega il PTE al drop', 'Crea la relazione Alimenta dal PTE / ROE al cavo di Derivazione utente.');
    }

    if (!buildings.length) {
      add('Aggiungi l’accesso edificio', 'Posiziona il punto Accesso edificio. Non basta la sagoma poligonale: serve il punto d’ingresso della rete.');
    } else if (drops.length && !hasFeedBetween(drops, buildings)) {
      add('Completa il collegamento edificio', 'Crea Alimenta dal cavo di Derivazione utente verso l’Accesso edificio.');
    }
  }

  if (!features.some(feature => feature.type === 'road' && lineLengthKm(feature.geometry) > 0)) {
    add('Aggiungi un riferimento stradale', 'Disegna almeno un asse Strada: il manuale lo usa come base geografica per leggere e pianificare i percorsi.');
  }

  const cables = features.filter(feature => feature.type === 'cable');
  const ducts = features.filter(feature => feature.type === 'duct');
  const hasContainment = relationships.some(relation => relation.kind === 'contains'
    && byId.get(relation.from)?.type === 'cable'
    && byId.get(relation.to)?.type === 'duct');
  if (!hasContainment && cables.length && ducts.length) {
    add('Associa il cavo al cavidotto', 'Seleziona il cavo → Aggiungi relazione → scegli il cavidotto → Contiene. Il verso corretto è cavo → cavidotto.');
  } else if (!hasContainment && cables.length && !ducts.length) {
    add('Modella la posa civile', 'Aggiungi un Percorso cavidotto e collega il cavo al cavidotto con la relazione Contiene per documentare il contenimento.');
  }

  const pcns = features.filter(feature => feature.type === 'pcn');
  const connectedPcn = pcns.some(pcn => features.some(oltFeature => oltFeature.type === 'olt'
    && relationships.some(relation => relation.kind === 'connected'
      && ((relation.from === pcn.id && relation.to === oltFeature.id)
        || (relation.from === oltFeature.id && relation.to === pcn.id)))));
  if (pcns.length && !connectedPcn) {
    add('Collega il PCN', 'Seleziona il PCN → Aggiungi relazione → seleziona il nodo OLT → Connesso a.');
  }

  if (!hints.length) add('Progetto completato', 'La catena principale è completa e non risultano violazioni attive delle regole controllate. Ricontrolla i dati sul campo prima di considerare il progetto esecutivo.', 'complete');
  return hints.slice(0, 3);
}

function pushScoreEvent(session, delta, title, detail) {
  session.events ||= [];
  session.events.unshift({
    id: `event-${Date.now()}-${session.events.length}`,
    delta,
    title,
    detail,
    createdAt: new Date().toISOString(),
  });
  session.events = session.events.slice(0, 30);
}

export function updateChallengeRating(session, evaluation) {
  if (!session || !evaluation) throw new Error('Sessione o valutazione dell’esercitazione non valida.');
  const previousRules = session.ruleStates || {};
  const nextRules = {};
  for (const objective of evaluation.objectives || []) {
    nextRules[objective.id] = objective.complete;
    if (objective.complete && previousRules[objective.id] !== true) {
      pushScoreEvent(session, objective.points, objective.title, objective.detail);
    } else if (!objective.complete && previousRules[objective.id] === true) {
      pushScoreEvent(session, -objective.points, `Obiettivo non più soddisfatto: ${objective.title}`, 'Il punteggio riflette nuovamente lo stato attuale del progetto.');
    }
  }

  const currentManualLinks = evaluation.compliantFeedLinks || [];
  const currentManualIds = new Set(currentManualLinks.map(item => item.id));
  const previousManualIds = new Set(session.activeManualLinks || []);
  for (const reward of currentManualLinks) {
    if (!previousManualIds.has(reward.id)) {
      pushScoreEvent(session, reward.points, reward.title, reward.detail);
    }
  }
  for (const previousId of previousManualIds) {
    if (!currentManualIds.has(previousId)) {
      pushScoreEvent(session, -5, 'Collegamento conforme al manuale rimosso o modificato', 'Il bonus del collegamento corretto viene tolto perché la relazione non rispetta più la sequenza FTTH prevista.');
    }
  }

  const previousMistakes = session.activeMistakes || [];
  const currentMistakes = evaluation.mistakes || [];
  const currentIds = new Set(currentMistakes.map(item => item.id));
  const previousIds = new Set(previousMistakes.map(item => item.id));
  for (const mistake of currentMistakes) {
    if (!previousIds.has(mistake.id)) {
      pushScoreEvent(session, -mistake.points, mistake.title, mistake.detail);
    }
  }

  session.resolvedMistakes ||= [];
  for (const previous of previousMistakes) {
    if (currentIds.has(previous.id)) continue;
    if (session.resolvedMistakes.some(item => item.id === previous.id)) continue;
    const repairBonus = 5;
    session.resolvedMistakes.push({ id: previous.id, recovered: previous.points, bonus: repairBonus });
    pushScoreEvent(session, previous.points + repairBonus, `Errore corretto: ${previous.title}`, `Penalità recuperata (+${previous.points}) e bonus correzione (+${repairBonus}).`);
  }

  const completedPoints = (evaluation.objectives || [])
    .filter(item => item.complete)
    .reduce((sum, item) => sum + item.points, 0);
  const activePenalties = currentMistakes.reduce((sum, item) => sum + item.points, 0);
  const repairBonuses = session.resolvedMistakes.reduce((sum, item) => sum + item.bonus, 0);
  const manualCompliancePoints = currentManualLinks.reduce((sum, item) => sum + item.points, 0);

  session.score = completedPoints + manualCompliancePoints - activePenalties + repairBonuses;
  session.ruleStates = nextRules;
  session.activeMistakes = currentMistakes.map(item => ({ ...item }));
  session.activeManualLinks = [...currentManualIds];
  session.metrics = evaluation.metrics;
  session.updatedAt = new Date().toISOString();
  return session.score;
}
