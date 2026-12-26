import { assessPteCapacity, randomizeBuildingUnits, findBuildingForPte } from '../network/buildingCapacity.js?v=20261225-building-capacity-02';

export function createInspectorController({
  state,
  ASSET_TYPES,
  statusLabel,
  setMobilePanel,
  getMap,
  $,
  renderFeatureRelationships,
  openBuilding3D = null,
}) {
  function attributeDefinitions(type) {
    const definitions = {
      cable: [
        { key: 'fiberCount', label: 'Numero di fibre', type: 'number', min: 1, default: 48 },
        {
          key: 'cableCategory',
          label: 'Tipologia cavo',
          options: [
            { value: 'feeder', label: 'Primario (feeder)' },
            { value: 'distribution', label: 'Distribuzione' },
            { value: 'drop', label: 'Derivazione utente' },
            { value: 'backbone', label: 'Dorsale' },
          ],
        },
        {
          key: 'installation',
          label: 'Modalità di posa',
          options: [
            { value: 'underground', label: 'Interrata' },
            { value: 'aerial', label: 'Aerea' },
            { value: 'indoor', label: 'Interna' },
          ],
        },
      ],
      duct: [
        { key: 'capacity', label: 'Posti cavo disponibili (dichiarati)', type: 'number', min: 0, default: 4 },
        { key: 'material', label: 'Materiale', type: 'text', default: 'HDPE' },
        { key: 'diameterMm', label: 'Diametro interno (mm)', type: 'number', min: 0, step: 0.1 },
      ],
      chamber: [
        { key: 'capacity', label: 'Capacità elemento (dichiarata)', type: 'number', min: 0, default: 8 },
        {
          key: 'chamberType',
          label: 'Tipo di cameretta',
          options: [
            { value: 'handhole', label: 'Pozzetto' },
            { value: 'manhole', label: 'Cameretta ispezionabile' },
            { value: 'joint-box', label: 'Cassetta di giunzione' },
          ],
        },
      ],
      cabinet: [
        { key: 'capacity', label: 'Capacità fibre / porte (dichiarata)', type: 'number', min: 0, default: 288 },
        {
          key: 'cabinetType',
          label: 'Funzione armadio',
          options: [
            { value: 'distribution', label: 'Distribuzione' },
            { value: 'aggregation', label: 'Aggregazione' },
            { value: 'cross-connect', label: 'Permutazione' },
          ],
        },
      ],
      splitter: [
        {
          key: 'splitterRatio',
          label: 'Rapporto di divisione',
          options: ['1:2', '1:4', '1:8', '1:16', '1:32', '1:64'].map(value => ({ value, label: value })),
        },
        { key: 'technology', label: 'Componente', type: 'text', default: 'passive' },
      ],
      pte: [{ key: 'portCount', label: 'Porte di terminazione', type: 'number', min: 1, default: 16 }],
      pcn: [
        { key: 'serviceArea', label: 'Area servita', type: 'text' },
        { key: 'handoffCapacity', label: 'Capacità di consegna', type: 'number', min: 0 },
      ],
      olt: [{ key: 'ponPorts', label: 'Porte PON', type: 'number', min: 1 }],
      road: [
        { key: 'roadClass', label: 'Classe stradale / tag highway', type: 'text' },
        { key: 'surface', label: 'Pavimentazione', type: 'text' },
        { key: 'lanes', label: 'Numero corsie', type: 'number', min: 1 },
        { key: 'maxspeed', label: 'Limite di velocità', type: 'text' },
        { key: 'widthM', label: 'Larghezza (m)', type: 'number', min: 0, step: 0.1 },
      ],
      building_footprint: [
        { key: 'buildingType', label: 'Tipologia edificio', type: 'text' },
        { key: 'buildingUse', label: 'Destinazione d’uso', type: 'text' },
        { key: 'levels', label: 'Numero piani', type: 'number', min: 0 },
        { key: 'unitsPerFloor', label: 'Unità immobiliari per piano', type: 'number', min: 0 },
        { key: 'residentialUnits', label: 'Unità immobiliari totali (dato rilevato)', type: 'number', min: 0 },
        { key: 'heightM', label: 'Altezza (m)', type: 'number', min: 0, step: 0.1 },
        { key: 'addressStreet', label: 'Via', type: 'text' },
        { key: 'addressNumber', label: 'Numero civico', type: 'text' },
        { key: 'material', label: 'Materiale', type: 'text' },
      ],
    };
    return definitions[type] || [];
  }

  function renderDynamicAttributes(feature) {
    const container = $('#dynamic-attributes');
    container.replaceChildren();
    container.dataset.unitEstimateSource = feature.properties.attributes?.unitEstimateSource || '';
    const attributes = feature.properties.attributes || {};
    const fields = attributeDefinitions(feature.type);
    if (!fields.length) return;

    const title = document.createElement('div');
    title.className = 'section-heading';
    title.style.margin = '15px 0 6px';
    title.textContent = 'ATTRIBUTI TECNICI';
    container.append(title);

    for (const field of fields) {
      const label = document.createElement('label');
      label.className = 'field-label';
      label.textContent = field.label;
      label.htmlFor = 'attribute-' + field.key;
      container.append(label);

      let input;
      if (field.options) {
        input = document.createElement('select');
        input.className = 'text-input';
        for (const option of field.options) {
          const opt = document.createElement('option');
          opt.value = option.value;
          opt.textContent = option.label;
          input.append(opt);
        }
      } else {
        input = document.createElement('input');
        input.className = 'text-input';
        input.type = field.type || 'text';
        if (field.type === 'number') {
          input.min = field.min ?? 0;
          input.step = field.step ?? 1;
        }
      }
      input.id = 'attribute-' + field.key;
      input.dataset.attribute = field.key;
      input.value = attributes[field.key] ?? field.default ?? '';
      if (feature.type === 'building_footprint' && ['levels', 'unitsPerFloor', 'residentialUnits'].includes(field.key)) {
        input.addEventListener('change', () => { container.dataset.unitEstimateSource = 'manual'; });
      }
      container.append(input);
    }

    if (feature.type === 'cable' && attributes.verticalProfile3D) {
      const profile = attributes.verticalProfile3D;
      const panel = document.createElement('div');
      panel.className = 'building-estimate-tools';
      const title = document.createElement('strong');
      title.textContent = 'Montante verticale 3D';
      const detail = document.createElement('p');
      detail.className = 'building-estimate-note';
      const floorStops = Array.isArray(profile.floorStops) ? profile.floorStops.length : 0;
      detail.textContent = floorStops + ' livelli · '
        + Number(profile.verticalLengthM || 0).toFixed(2) + ' m verticali · '
        + (profile.buildingLabel || 'Edificio');
      const open = document.createElement('button');
      open.type = 'button';
      open.className = 'button button-outline button-full';
      open.textContent = 'Apri camera 3D';
      open.disabled = typeof openBuilding3D !== 'function';
      open.addEventListener('click', () => openBuilding3D?.());
      panel.append(title, detail, open);
      container.append(panel);
    }

    if (feature.type === 'building_footprint') {
      const tools = document.createElement('div');
      tools.className = 'building-estimate-tools';
      const randomize = document.createElement('button');
      randomize.type = 'button';
      randomize.className = 'button button-outline button-full randomize-building-button';
      randomize.textContent = '🎲 Randomizza unità';
      const note = document.createElement('p');
      note.className = 'building-estimate-note';
      note.textContent = 'Genera una simulazione: conserva i piani già rilevati e assegna 1–6 unità per piano. I valori non sono dati reali.';
      randomize.addEventListener('click', () => {
        const current = { ...attributes };
        for (const input of container.querySelectorAll('[data-attribute]')) {
          current[input.dataset.attribute] = input.value === '' ? null
            : input.type === 'number' ? Number(input.value) : input.value;
        }
        const result = randomizeBuildingUnits({
          ...feature,
          properties: { ...feature.properties, attributes: current },
        });
        if (!result) return;
        container.querySelector('[data-attribute="levels"]').value = result.levels;
        container.querySelector('[data-attribute="unitsPerFloor"]').value = result.unitsPerFloor;
        container.querySelector('[data-attribute="residentialUnits"]').value = '';
        container.dataset.unitEstimateSource = 'random';
        note.textContent = 'Stima casuale: ' + result.levels + ' piani × ' + result.unitsPerFloor
          + ' UI/piano = ' + result.unitCount + ' UI. Premi “Salva proprietà” per conservarla.';
      });
      tools.append(randomize, note);
      container.append(tools);
    }
  }

  function renderPteCapacity(feature) {
    const panel = document.createElement('section');
    panel.className = 'pte-capacity-panel';
    const heading = document.createElement('div');
    heading.className = 'section-heading';
    heading.textContent = 'DIMENSIONAMENTO DAL FABBRICATO';
    panel.append(heading);

    const assessment = assessPteCapacity(state.project, feature, { maxDistanceM: 15 });
    if (assessment.status === 'no-building') {
      const note = document.createElement('p');
      note.className = 'pte-capacity-note';
      note.textContent = 'Nessuna sagoma edificio rilevata entro 15 m. Importa gli edifici OSM nell’area visibile oppure disegna una Sagoma edificio.';
      panel.append(note);
      return panel;
    }

    const building = assessment.building;
    const match = document.createElement('p');
    match.className = 'pte-capacity-note';
    match.textContent = 'Fabbricato associato: ' + (building.properties?.label || 'Sagoma edificio')
      + (assessment.method === 'inside'
        ? ' · PTE all’interno della sagoma.'
        : ' · associazione per prossimità (' + assessment.distanceM + ' m): da verificare sul posto.');
    panel.append(match);

    const openBuilding = document.createElement('button');
    openBuilding.type = 'button';
    openBuilding.className = 'text-button pte-open-building';
    openBuilding.textContent = 'Apri proprietà del fabbricato';
    openBuilding.addEventListener('click', () => getMap()?.selectById(building.id));
    panel.append(openBuilding);

    if (assessment.status === 'missing-unit-data') {
      const missing = document.createElement('p');
      missing.className = 'pte-capacity-note';
      missing.textContent = 'Numero di unità non determinabile: inserisci le UI totali o i valori di piani e UI per piano. Puoi usare il randomizer nella sagoma per una simulazione.';
      panel.append(missing);
      return panel;
    }

    const details = document.createElement('div');
    details.className = 'pte-capacity-values';
    const sourceLabel = assessment.source === 'random' ? 'stima casuale' : 'dato inserito';
    const values = [
      ['Unità immobiliari stimate', assessment.unitCount + ' UI · ' + sourceLabel],
      ['Porte utente PTE necessarie', String(assessment.requiredPorts)],
      ['Porte attualmente dichiarate', String(assessment.currentPorts)],
      ['Fibre equivalenti P2P', String(assessment.pointToPointFibreEquivalents)],
    ];
    for (const [label, value] of values) {
      const row = document.createElement('div');
      row.className = 'pte-capacity-row';
      const key = document.createElement('span');
      key.textContent = label;
      const number = document.createElement('strong');
      number.textContent = value;
      row.append(key, number);
      details.append(row);
    }
    panel.append(details);

    const status = document.createElement('p');
    status.className = 'pte-capacity-status ' + (assessment.status === 'adequate' ? 'adequate' : 'insufficient');
    status.textContent = assessment.status === 'adequate'
      ? 'Capacità sufficiente · margine di ' + assessment.sparePorts + ' porte.'
      : 'Capacità insufficiente · mancano ' + assessment.shortfall + ' porte.';
    panel.append(status);

    const otherPtes = state.project.features.filter(item => item.type === 'pte'
      && findBuildingForPte(state.project, item, { maxDistanceM: 15 })?.building.id === building.id);
    if (otherPtes.length > 1) {
      const multiple = document.createElement('p');
      multiple.className = 'pte-capacity-note';
      multiple.textContent = 'Attenzione: ' + otherPtes.length + ' PTE sono associati allo stesso fabbricato. La stima considera tutte le UI per ciascun PTE e non le ripartisce automaticamente.';
      panel.append(multiple);
    }

    const apply = document.createElement('button');
    apply.type = 'button';
    apply.className = 'button button-outline button-full pte-apply-capacity';
    apply.textContent = 'Imposta ' + assessment.requiredPorts + ' porte sul PTE';
    apply.disabled = assessment.currentPorts === assessment.requiredPorts;
    apply.addEventListener('click', () => {
      const portInput = containerInput('portCount');
      if (portInput) portInput.value = String(assessment.requiredPorts);
      apply.textContent = 'Valore impostato · premi Salva proprietà';
      apply.disabled = true;
    });
    function containerInput(field) {
      return $('#dynamic-attributes')?.querySelector('[data-attribute="' + field + '"]') || null;
    }
    panel.append(apply);

    const caveat = document.createElement('p');
    caveat.className = 'pte-capacity-note';
    caveat.textContent = 'Le porte utente sono dimensionate sulle UI stimate. Le fibre equivalenti P2P (1 per UI) non sono il numero di fibre fisiche richieste a monte in una rete PON: gli splitter condividono la fibra di distribuzione.';
    panel.append(caveat);
    return panel;
  }

  function renderInspector(id) {
    state.selectedId = id;
    if (id && window.matchMedia('(max-width: 900px)').matches) setMobilePanel('inspector');
    const feature = state.project?.features.find(item => item.id === id);
    $('#inspector-empty').classList.toggle('hidden', Boolean(feature));
    $('#inspector-form').classList.toggle('hidden', !feature);

    const modifyButton = $('#modify-geometry-button');
    if (modifyButton) {
      const map = getMap();
      modifyButton.disabled = !feature;
      modifyButton.classList.toggle('active', Boolean(map?.geometryEditing && feature));
    }
    if (!feature) {
      $('#inspector-title').textContent = 'Proprietà';
      return;
    }

    const definition = ASSET_TYPES[feature.type];
    $('#inspector-title').textContent = definition.label;
    $('#selected-type-name').textContent = definition.label;
    $('#selected-type-icon').textContent = definition.symbol;
    $('#selected-asset-id').textContent = feature.id;
    $('#selected-status-pill').textContent = statusLabel(feature.properties.status || 'planned');
    $('#feature-label').value = feature.properties.label || '';
    $('#feature-status').value = feature.properties.status || 'planned';
    $('#feature-notes').value = feature.properties.notes || '';
    renderDynamicAttributes(feature);
    if (feature.type === 'pte') $('#dynamic-attributes').append(renderPteCapacity(feature));

    const geometry = feature.geometry;
    const geometryLabels = { Point: 'Punto', LineString: 'Linea', Polygon: 'Poligono' };
    let coordinates;
    if (geometry.type === 'Point') {
      coordinates = geometry.coordinates.map(value => Number(value).toFixed(6)).join(', ');
    } else if (geometry.type === 'Polygon') {
      const outerRing = geometry.coordinates[0] || [];
      const outerVertices = outerRing.length > 1 ? outerRing.length - 1 : outerRing.length;
      coordinates = outerVertices + ' vertici esterni · ' + geometry.coordinates.length + ' anelli';
    } else {
      coordinates = geometry.coordinates.length + ' vertici';
    }
    $('#geometry-meta').textContent = (geometryLabels[geometry.type] || geometry.type) + ' · ' + coordinates;
    renderFeatureRelationships(feature.id);
  }

  return { renderInspector };
}
