import { ASSET_TYPES } from '../core/schema.js';
import { featureStyle } from './styles.js';

// Use one pinned OpenLayers build for map, layer, source, interaction and style classes.
// The view is supplied as Promise<ViewOptions>, so Map creates it with its own internal View class.
const ol = globalThis.ol;
if (
  !ol?.Map ||
  !ol?.layer?.Tile || !ol?.layer?.Vector ||
  !ol?.source?.OSM || !ol?.source?.XYZ || !ol?.source?.Vector ||
  !ol?.format?.GeoJSON || !ol?.Overlay ||
  !ol?.interaction?.Draw || !ol?.interaction?.Select ||
  !ol?.events?.condition?.click ||
  !ol?.proj?.transform ||
  !ol?.style?.Style || !ol?.style?.Fill || !ol?.style?.Stroke
) {
  throw new Error('OpenLayers 10.11.0 non è stato caricato correttamente.');
}

const Map = ol.Map;
const TileLayer = ol.layer.Tile;
const VectorLayer = ol.layer.Vector;
const OSM = ol.source.OSM;
const XYZ = ol.source.XYZ;
const VectorSource = ol.source.Vector;
const GeoJSON = ol.format.GeoJSON;
const Overlay = ol.Overlay;
const Draw = ol.interaction.Draw;
const Select = ol.interaction.Select;
const click = ol.events.condition.click;
const transform = ol.proj.transform;
const { Style, Fill, Stroke } = ol.style;

const format = new GeoJSON();
const layerForType = type => ASSET_TYPES[type]?.layer || 'civil';

export class MapController {
  constructor({ target, onDrawEnd, onSelect, onPointerMove, onViewChange, onBasemapChange, onBasemapError }) {
    this.source = new VectorSource();
    this.osmSource = new OSM();
    this.baseLayer = new TileLayer({ source: this.osmSource, properties: { title: 'OpenStreetMap' } });
    this.satelliteSource = new XYZ({
      url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
      attributions: 'Source: Esri, Vantor, Earthstar Geographics, and the GIS User Community',
      attributionsCollapsible: false,
      maxZoom: 23,
      crossOrigin: 'anonymous',
    });
    this.satelliteLayer = new TileLayer({
      source: this.satelliteSource,
      visible: false,
      properties: { title: 'Esri World Imagery' },
    });
    this.vectorLayer = new VectorLayer({
      source: this.source,
      style: feature => featureStyle(feature, feature.get('selected') === true),
    });
    // OpenLayers 10.11 checks options.view with instanceof against its internal View
    // constructor. The standalone CDN build can expose a different constructor identity,
    // so pass the documented Promise<ViewOptions> form and let Map create its own View.
    this.map = new Map({
      target,
      layers: [this.baseLayer, this.satelliteLayer, this.vectorLayer],
      view: Promise.resolve({
        center: transform([13.35712, 38.12016], 'EPSG:4326', 'EPSG:3857'),
        zoom: 17,
        minZoom: 2,
        maxZoom: 22,
      }),
      controls: [],
    });
    this.onDrawEnd = onDrawEnd;
    this.onSelect = onSelect;
    this.onPointerMove = onPointerMove;
    this.onViewChange = onViewChange;
    this.onBasemapChange = onBasemapChange;
    this.onBasemapError = onBasemapError;
    this.basemap = 'streets';
    this.osmSource.on('tileloaderror', () => this.onBasemapError?.('streets'));
    this.satelliteSource.on('tileloaderror', () => this.onBasemapError?.('satellite'));
    this.activeDraw = null;
    this.activeDrawingType = null;
    this.roadStartCoordinate = null;
    this.roadAnchorElement = document.createElement('div');
    this.roadAnchorElement.className = 'road-anchor-marker';
    this.roadAnchorElement.textContent = 'A';
    this.roadAnchorElement.hidden = true;
    this.roadAnchorOverlay = new Overlay({
      element: this.roadAnchorElement,
      positioning: 'bottom-center',
      offset: [0, -12],
      stopEvent: false,
    });
    this.map.addOverlay(this.roadAnchorOverlay);
    this.selectedFeature = null;
    this.visibleLayers = { civil: true, optical: true, buildings: true, functional: true };
    this.selectInteraction = new Select({
      condition: click,
      layers: [this.vectorLayer],
      style: feature => featureStyle(feature, true),
    });
    this.selectInteraction.on('select', event => {
      const feature = event.selected[0] || null;
      this.selectedFeature = feature;
      this.onSelect?.(feature?.get('assetId') || null);
    });
    this.map.addInteraction(this.selectInteraction);
    this.map.on('pointermove', event => {
      if (event.dragging) return;
      const lonLat = transform(event.coordinate, 'EPSG:3857', 'EPSG:4326');
      this.onPointerMove?.(lonLat);
    });
    const watchViewResolution = view => {
      if (!view) return;
      view.on('change:resolution', () => this.onViewChange?.(view.getZoom()));
      this.onViewChange?.(view.getZoom());
    };
    // The Promise<ViewOptions> is resolved after Map's constructor returns. Rebind
    // the zoom listener when OpenLayers installs the resolved internal View.
    this.map.on('change:view', () => watchViewResolution(this.map.getView()));
    watchViewResolution(this.map.getView());
  }

  loadProject(project) {
    this.source.clear();
    for (const asset of project.features) {
      try {
        const feature = format.readFeature({ type: 'Feature', id: asset.id, geometry: asset.geometry, properties: {} }, {
          dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857',
        });
        feature.setProperties({ assetId: asset.id, assetType: asset.type, label: asset.properties.label, layer: layerForType(asset.type) });
        feature.setStyle(undefined);
        this.source.addFeature(feature);
      } catch (error) {
        console.warn(`Could not display asset ${asset.id}`, error);
      }
    }
    this.applyLayerVisibility();
    this.clearSelection();
  }

  startDrawing(type) {
    this.stopDrawing();
    const definition = ASSET_TYPES[type];
    if (!definition) throw new Error(`Unknown asset type: ${type}`);
    this.activeDrawingType = type;

    // Roads use a fixed screen-centre reticle and two explicit anchor captures.
    // No Draw interaction is installed, so the map remains draggable while aiming.
    if (type === 'road') {
      this.selectInteraction.setActive(false);
      this.map.getViewport().style.cursor = 'grab';
      return definition;
    }

    const drawOptions = {
      source: this.source,
      type: definition.geometry,
      freehand: false,
    };
    const interaction = new Draw(drawOptions);
    interaction.on('drawend', event => {
      const geojson = format.writeFeatureObject(event.feature, { featureProjection: 'EPSG:3857', dataProjection: 'EPSG:4326' });
      const feature = { type, geometry: geojson.geometry, coordinates: geojson.geometry.coordinates };
      queueMicrotask(() => this.onDrawEnd?.(feature));
    });
    this.activeDraw = interaction;
    this.map.addInteraction(interaction);
    this.selectInteraction.setActive(false);
    return definition;
  }

  captureRoadAnchor() {
    if (this.activeDrawingType !== 'road') throw new Error('La modalità di posizionamento strada non è attiva.');
    const center = this.map.getView().getCenter();
    if (!Array.isArray(center) || center.length < 2 || !center.every(Number.isFinite)) {
      throw new Error('Impossibile leggere il centro corrente della mappa.');
    }

    if (!this.roadStartCoordinate) {
      this.roadStartCoordinate = center.slice();
      this.roadAnchorOverlay.setPosition(this.roadStartCoordinate);
      this.roadAnchorElement.hidden = false;
      return 'A';
    }

    const end = center.slice();
    const distance = Math.hypot(end[0] - this.roadStartCoordinate[0], end[1] - this.roadStartCoordinate[1]);
    if (distance < 0.5) throw new Error('Il punto B è troppo vicino al punto A. Sposta la mappa e riprova.');

    const coordinates = [this.roadStartCoordinate, end]
      .map(coordinate => transform(coordinate, 'EPSG:3857', 'EPSG:4326'));
    const geometry = { type: 'LineString', coordinates };
    this.roadStartCoordinate = null;
    this.roadAnchorOverlay.setPosition(undefined);
    this.roadAnchorElement.hidden = true;
    queueMicrotask(() => this.onDrawEnd?.({ type: 'road', geometry, coordinates }));
    return 'B';
  }

  finishDrawing() {
    if (this.activeDraw && typeof this.activeDraw.finishDrawing === 'function') {
      this.activeDraw.finishDrawing();
      this.stopDrawing();
    }
  }

  stopDrawing() {
    if (this.activeDraw) this.map.removeInteraction(this.activeDraw);
    this.activeDraw = null;
    this.activeDrawingType = null;
    this.roadStartCoordinate = null;
    this.roadAnchorOverlay.setPosition(undefined);
    this.roadAnchorElement.hidden = true;
    this.map.getViewport().style.cursor = '';
    this.selectInteraction.setActive(true);
  }

  setMode(mode) {
    if (mode === 'pan') {
      this.stopDrawing();
      this.selectInteraction.setActive(false);
      this.map.getViewport().style.cursor = 'grab';
    } else {
      this.selectInteraction.setActive(true);
      this.map.getViewport().style.cursor = '';
    }
  }

  setLayerVisibility(layer, visible) {
    this.visibleLayers[layer] = Boolean(visible);
    this.applyLayerVisibility();
  }

  applyLayerVisibility() {
    for (const feature of this.source.getFeatures()) {
      const layer = feature.get('layer') || layerForType(feature.get('assetType'));
      feature.set('hiddenByLayer', !this.visibleLayers[layer]);
    }
    this.vectorLayer.setStyle(feature => feature.get('hiddenByLayer') ? new Style({ fill: new Fill({ color: 'rgba(0,0,0,0)' }), stroke: new Stroke({ color: 'rgba(0,0,0,0)', width: 0 }), image: undefined }) : featureStyle(feature, feature.get('assetId') === this.selectedFeature?.get('assetId')));
  }

  updateFeature(asset) {
    const existing = this.source.getFeatures().find(feature => feature.get('assetId') === asset.id);
    if (!existing) return;
    existing.set('label', asset.properties.label);
    existing.changed();
  }

  removeFeature(id) {
    const feature = this.source.getFeatures().find(item => item.get('assetId') === id);
    if (feature) this.source.removeFeature(feature);
    if (this.selectedFeature?.get('assetId') === id) this.clearSelection();
  }

  clearSelection() {
    this.selectInteraction.getFeatures().clear();
    this.selectedFeature = null;
    this.onSelect?.(null);
  }

  selectById(id) {
    const feature = this.source.getFeatures().find(item => item.get('assetId') === id);
    if (!feature) return false;
    this.selectInteraction.getFeatures().clear();
    this.selectInteraction.getFeatures().push(feature);
    this.selectedFeature = feature;
    this.onSelect?.(id);
    return true;
  }

  setProjectView(mapSettings) {
    const center = mapSettings?.center;
    if (Array.isArray(center) && center.length >= 2) {
      const projected = format.readGeometry({ type: 'Point', coordinates: center }, { dataProjection: 'EPSG:4326', featureProjection: 'EPSG:3857' }).getCoordinates();
      this.map.getView().setCenter(projected);
    }
    if (Number.isFinite(mapSettings?.zoom)) this.map.getView().setZoom(mapSettings.zoom);
    this.setBasemap(mapSettings?.basemap || 'streets');
  }

  getProjectView() {
    const center = this.map.getView().getCenter() || [0, 0];
    const coordinate = transform(center, 'EPSG:3857', 'EPSG:4326');
    return { center: coordinate, zoom: this.map.getView().getZoom(), basemap: this.basemap };
  }

  fitProject() {
    const extent = this.source.getExtent();
    if (extent.every(Number.isFinite)) this.map.getView().fit(extent, { padding: [80, 90, 80, 90], maxZoom: 18, duration: 350 });
  }

  setBasemap(mode) {
    this.basemap = mode === 'satellite' ? 'satellite' : 'streets';
    this.baseLayer.setVisible(this.basemap === 'streets');
    this.satelliteLayer.setVisible(this.basemap === 'satellite');
    this.onBasemapChange?.(this.basemap);
  }

  getBasemap() { return this.basemap; }

  zoomBy(delta) { this.map.getView().animate({ zoom: this.map.getView().getZoom() + delta, duration: 180 }); }
  resetNorth() { this.map.getView().animate({ rotation: 0, duration: 180 }); }
  updateSize() { this.map.updateSize(); }
  getResolution() { return this.map.getView().getResolution(); }
}
