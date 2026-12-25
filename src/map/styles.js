import Style from 'https://cdn.jsdelivr.net/npm/ol@10.11.0/style/Style.js';
import CircleStyle from 'https://cdn.jsdelivr.net/npm/ol@10.11.0/style/Circle.js';
import Fill from 'https://cdn.jsdelivr.net/npm/ol@10.11.0/style/Fill.js';
import Stroke from 'https://cdn.jsdelivr.net/npm/ol@10.11.0/style/Stroke.js';
import Text from 'https://cdn.jsdelivr.net/npm/ol@10.11.0/style/Text.js';

const palette = {
  chamber: '#e5a95e', cabinet: '#e5a95e', pole: '#e5a95e', duct: '#c28e49',
  building: '#6daeff', cable: '#42cdb1', splice_closure: '#42cdb1', splitter: '#73dec5',
  pte: '#b99af7', olt: '#e58db6',
};

export function featureStyle(feature, selected = false) {
  const type = feature.get('assetType');
  const color = palette[type] || '#5de0c0';
  const geometryType = feature.getGeometry()?.getType();
  const label = feature.get('label') || '';
  const width = selected ? 4 : 2.5;
  if (geometryType === 'LineString') {
    return [
      new Style({ stroke: new Stroke({ color: selected ? '#0d3a35' : 'rgba(255,255,255,.92)', width: selected ? 8 : 6, lineCap: 'round', lineJoin: 'round' }) }),
      new Style({ stroke: new Stroke({ color, width: selected ? 4 : 2.5, lineCap: 'round', lineJoin: 'round' }) }),
    ];
  }
  return new Style({
    image: new CircleStyle({
      radius: selected ? 9 : 7,
      fill: new Fill({ color }),
      stroke: new Stroke({ color: selected ? '#103d37' : '#f4fbfa', width }),
    }),
    text: new Text({
      text: label,
      offsetY: -17,
      font: '600 11px "DM Sans", sans-serif',
      fill: new Fill({ color: '#15252c' }),
      stroke: new Stroke({ color: 'rgba(255,255,255,.92)', width: 3 }),
      overflow: true,
    }),
  });
}

export function getAssetColor(type) { return palette[type] || '#5de0c0'; }
