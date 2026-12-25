import { ASSET_TYPES } from '../core/schema.js';
import { featureStyle } from './styles.js';

// Use one pinned OpenLayers build for map, layer, source, interaction and style classes.
// The view is supplied as Promise<ViewOptions>, so Map creates it with its own internal View class.
const ol = globalThis.ol;
if (
  !ol?.Map ||
  !ol?.layer?.Tile || !ol?.layer?.Vector ||
  !ol?.source?.OSM || !ol?.source?.XYZ || !ol?.source?.Vector ||
  !ol?.format?.GeoJSON || !ol?.Overlay || !ol?.Feature || !ol?.geom?.LineString ||
  !ol?.interaction?.Draw || !ol?.interaction?.Select || !ol?.interaction?.Snap ||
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
const Feature = ol.Feature;
const LineString = ol.geom.LineString;
const Draw = ol.interaction.Draw;
const Select = ol.interaction.Select;
const Snap = ol.interaction.Snap;
const click = ol.events.condition.click;
const transform = ol.proj.transform;
const { Style, Fill, Stroke } = ol.style;

const format = new GeoJSON();
const layerForType = type => ASSET_TYPES[type]?.layer || 'civil';

export class MapController {
  constructor({ target, onDrawEnd, onRoadPoint, onSelect, onPointerMove, onViewChange, onBasemapChange, onBasemapError }) {
    this.source = new VectorSource();
    // Snapping is restricted to optical cable LineStrings in this dedicated source.
    this.cableSnapSource = new VectorSource();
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
    this.roadDraftSource = new VectorSource();
    this.roadDraftLayer = new VectorLayer({
      source: this.roadDraftSource,
      style: [
        new Style({ stroke: new Stroke({ color: '#ffffff', width: 7, lineCap: 'round', lineJoin: 'round' }) }),
        new Style({ stroke: new Stroke({ color: '#087f72', width: 4, lineCap: 'round', lineJoin: 'round' }) }),
      ],
    });
    // OpenLayers 10.11 checks options.view with instanceof against its internal View
    // constructor. The standalone CDN build can expose a different constructor identity,
    // so pass the documented Promise<ViewOptions> form and let Map create its own View.
    this.map = new Map({
      target,
      layers: [this.baseLayer, this.satelliteLayer, this.vectorLayer, this.roadDraftLayer],
      view: Promise.resolve({
        center: transform([13.35712, 38.12016], 'EPSG:4326', 'EPSG:3857'),
        zoom: 17,
        minZoom: 2,
        maxZoom: 22,
      }),
      controls: [],
    });
    this.onDrawEnd = onDrawEnd;
    this.onRoadPoint = onRoadPoint;
    this.onSelect = onSelect;
    this.onPointerMove = onPointerMove;
    this.onViewChange = onViewChange;
    this.onBasemapChange = onBasemapChange;
    this.onBasemapError = onBasemapError;
    this.basemap = 'streets';
    this.osmSource.on('tileloaderror', () => this.onBasemapError?.('streets'));
    this.satelliteSource.on('tileloaderror', () => this.onBasemapError?.('satellite'));
    this.activeDraw = null;
    this.snapInteraction = null;
    this.activeDrawingType = null;
    this.roadCoordinates = [];
    this.roadVertexOverlays = [];
    this.roadDraftFeature = null;
    this.selectedFeature = null;
    this.visibleLayers = { civil: true, optical: true, buildings: true, functional: true };
    this.selectInteraction = new Select({
      condition: click,
      layers: [this.vectorLayer],
      filter: feature => !feature.get('hiddenByLayer'),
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
    // While drawing a road, every map tap captures the geographic coordinate
    // under the fixed centre reticle. Map drags do not emit click events.
    this.map.on('click', () => {
      if (this.activeDrawingType !== 'road') return;
      const size = this.map.getSize();
      if (!size || !size[0] || !size[1]) return;
      const centerCoordinate = this.map.getCoordinateFromPixel([size[0] / 2, size[1] / 2]);
      this.addRoadVertex(centerCoordinate);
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

    // Roads are a continuous multi-vertex line: taps add vertices while
    // the map-centre reticle is used to aim by dragging the map underneath it.
    if (type === 'road') {
      this.roadCoordinates = [];
      this.roadVertexOverlays = [];
      this.roadDraftSource.clear();
      this.roadDraftFeature = null;
      this.selectInteraction.setActive(false);
      this.map.getViewport().style.cursor = 'grab';
      this.onRoadPoint?.(0);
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

    // Point assets snap to the nearest location along an existing cable centre line.
    // Add Snap after Draw so the drawing interaction receives adjusted map coordinates.
    if (definition.geometry === 'Point' && this.cableSnapSource.getFeatures().length) {
      this.snapInteraction = new Snap({
        source: this.cableSnapSource,
        pixelTolerance: 18,
        vertex: false,
        edge: true,
      });
      this.map.addInteraction(this.snapInteraction);
    }

    this.selectInteraction.setActive(false);
    return definition;
  }

  addRoadVertex(coordinate) {
    if (this.activeDrawingType !== 'road') return false;
    if (!Array.isArray(coordinate) || coordinate.length < 2 || !coordinate.every(Number.isFinite)) return false;

    const point = coordinate.slice();
    const previous = this.roadCoordinates[this.roadCoordinates.length - 1];
    if (previous && Math.hypot(point[0] - previous[0], point[1] - previous[1]) < 0.05) return false;

    const index = this.roadCoordinates.push(point) - 1;
    const element = document.createElement('div');
    element.className = 'road-vertex-marker';
    element.textContent = index < 26 ? String.fromCharCode(65 + index) : String(index + 1);
    element.setAttribute('aria-hidden', 'true');
    const overlay = new Overlay({
      element,
      positioning: 'bottom-center',
      offset: [0, -10],
      stopEvent: false,
    });
    overlay.setPosition(point);
    this.map.addOverlay(overlay);
    this.roadVertexOverlays.push(overlay);

    if (this.roadCoordinates.length >= 2) {
      if (!this.roadDraftFeature) {
        this.roadDraftFeature = new Feature({ geometry: new LineString(this.roadCoordinates) });
        this.roadDraftSource.addFeature(this.roadDraftFeature);
      } else {
        this.roadDraftFeature.getGeometry().setCoordinates(this.roadCoordinates);
      }
    }

    this.onRoadPoint?.(this.roadCoordinates.length);
    return true;
  }

  getRoadVertexCount() {
    return this.roadCoordinates.length;
  }

  undoLastCablePoint() {
    if (this.activeDrawingType !== 'cable' || !this.activeDraw || typeof this.activeDraw.removeLastPoint !== 'function') return false;
    this.activeDraw.removeLastPoint();
    return true;
  }

  clearRoadDraft() {
    this.roadDraftSource.clear();
    this.roadDraftFeature = null;
    for (const overlay of this.roadVertexOverlays) this.map.removeOverlay(overlay);
    this.roadVertexOverlays = [];
    this.roadCoordinates = [];
    this.onRoadPoint?.(0);
  }

  finishDrawing() {
    if (this.activeDrawingType === 'road') {
      if (this.roadCoordinates.length < 2) return false;
      const coordinates = this.roadCoordinates
        .map(coordinate => transform(coordinate, 'EPSG:3857', 'EPSG:4326'));
      const geometry = { type: 'LineString', coordinates };
      this.stopDrawing();
      queueMicrotask(() => this.onDrawEnd?.({ type: 'road', geometry, coordinates }));
      return true;
    }

    if (this.activeDraw && typeof this.activeDraw.finishDrawing === 'function') {
      this.activeDraw.finishDrawing();
      this.stopDrawing();
      return true;
    }
    return false;
  }

  stopDrawing() {
    if (this.activeDraw) this.map.removeInteraction(this.activeDraw);
    if (this.snapInteraction) this.map.removeInteraction(this.snapInteraction);
    this.activeDraw = null;
    this.snapInteraction = null;
    this.activeDrawingType = null;
    this.clearRoadDraft();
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

  syncCableSnapSource() {
    this.cableSnapSource.clear();
    const snapTypes = new Set(['cable', 'duct', 'chamber']);

    for (const feature of this.source.getFeatures()) {
      const type = feature.get('assetType');
      const layer = feature.get('layer') || layerForType(type);
      if (!snapTypes.has(type) || !this.visibleLayers[layer]) continue;
      const geometry = feature.getGeometry();
      if (!['LineString', 'Point'].includes(geometry?.getType())) continue;
      this.cableSnapSource.addFeature(new Feature({ geometry: geometry.clone() }));
    }
  }

  applyLayerVisibility() {
    for (const feature of this.source.getFeatures()) {
      const layer = feature.get('layer') || layerForType(feature.get('assetType'));
      feature.set('hiddenByLayer', !this.visibleLayers[layer]);
    }
    this.vectorLayer.setStyle(feature => feature.get('hiddenByLayer') ? null : featureStyle(feature, feature.get('assetId') === this.selectedFeature?.get('assetId')));
    this.syncCableSnapSource();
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
