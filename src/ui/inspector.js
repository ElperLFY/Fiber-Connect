export function createInspectorController({
  state,
  ASSET_TYPES,
  statusLabel,
  setMobilePanel,
  getMap,
  $,
  renderFeatureRelationships,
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
      container.append(input);
    }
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
