import Style from 'https://cdn.jsdelivr.net/npm/ol@10.11.0/style/Style.js';
import CircleStyle from 'https://cdn.jsdelivr.net/npm/ol@10.11.0/style/Circle.js';
import Fill from 'https://cdn.jsdelivr.net/npm/ol@10.11.0/style/Fill.js';
import Stroke from 'https://cdn.jsdelivr.net/npm/ol@10.11.0/style/Stroke.js';
import Text from 'https://cdn.jsdelivr.net/npm/ol@10.11.0/style/Text.js';

const palette = {
  chamber: '#bd914c',
  cabinet: '#b9853e',
  pole: '#a97736',
  duct: '#9a753d',
  road: '#899a98',
  building: '#568ebc',
  building_footprint: '#568ebc',
  cable: '#139d92',
  splice_closure: '#0d897f',
  splitter: '#2ab7a8',
  pte: '#4e789f',
  olt: '#7563a8',
};

export function featureStyle(feature, selected = false) {
  const type = feature.get('assetType');
  const color = palette[type] || '#5de0c0';
  const geometryType = feature.getGeometry()?.getType();
  const label = feature.get('label') || '';
  const width = selected ? 4 : 2.5;
  if (geometryType === 'Polygon' || geometryType === 'MultiPolygon') {
    return new Style({
      fill: new Fill({ color: selected ? 'rgba(38,183,167,.34)' : 'rgba(75,145,185,.22)' }),
      stroke: new Stroke({ color: selected ? '#087c71' : (palette[type] || '#568ebc'), width: selected ? 3 : 1.8 }),
      text: new Text({
        text: label,
        font: '600 10px system-ui, sans-serif',
        fill: new Fill({ color: '#143d39' }),
        stroke: new Stroke({ color: 'rgba(255,255,255,.92)', width: 3 }),
        overflow: true,
      }),
    });
  }
  if (geometryType === 'LineString') {
    return [
      new Style({ stroke: new Stroke({ color: selected ? '#123f3b' : 'rgba(255,255,255,.96)', width: selected ? 8 : 6, lineCap: 'round', lineJoin: 'round' }) }),
      new Style({ stroke: new Stroke({ color, width: selected ? 4 : 2.5, lineCap: 'round', lineJoin: 'round' }) }),
    ];
  }
  return new Style({
    image: new CircleStyle({
      radius: selected ? 9 : 7,
      fill: new Fill({ color }),
      stroke: new Stroke({ color: selected ? '#123f3b' : '#f6fffd', width }),
    }),
    text: new Text({
      text: label,
      offsetY: -17,
      font: '600 11px "DM Sans", sans-serif',
      fill: new Fill({ color: '#153c39' }),
      stroke: new Stroke({ color: 'rgba(255,255,255,.92)', width: 3 }),
      overflow: true,
    }),
  });
}

export function getAssetColor(type) { return palette[type] || '#5de0c0'; }
