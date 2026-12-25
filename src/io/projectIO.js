import { normalizeProject } from '../core/schema.js';

export function exportProjectFile(project) {
  const payload = JSON.stringify(project, null, 2);
  downloadBlob(new Blob([payload], { type: 'application/json' }), `${safeName(project.name)}.fiber-connect.json`);
}

export async function importProjectFile(file) {
  if (!file) throw new Error('Nessun file selezionato.');
  if (file.size > 25 * 1024 * 1024) throw new Error('Questa versione non accetta progetti più grandi di 25 MB.');
  let parsed;
  try { parsed = JSON.parse(await file.text()); }
  catch { throw new Error('Il file selezionato non contiene JSON valido.'); }
  return normalizeProject(parsed);
}

export function buildAssetCsv(project) {
  const rows = [
    ['id', 'tipo', 'nome', 'stato', 'tipo_geometria', 'longitudine_riferimento', 'latitudine_riferimento', 'geometria_geojson', 'attributi_json', 'note'],
    ...project.features.map(feature => {
      const [longitude, latitude] = geometryReferenceCoordinate(feature.geometry);
      const statusLabels = { planned: 'Pianificato', surveyed: 'Rilevato', designed: 'Progettato', installed: 'Installato', verified: 'Verificato', blocked: 'Bloccato' };
      return [
        feature.id,
        feature.type,
        feature.properties.label,
        statusLabels[feature.properties.status] || feature.properties.status,
        feature.geometry?.type || '',
        longitude ?? '',
        latitude ?? '',
        JSON.stringify(feature.geometry ?? null),
        JSON.stringify(feature.properties.attributes || {}),
        feature.properties.notes || '',
      ];
    }),
  ];
    const csv = rows.map(row => row.map(csvCell).join(',')).join('\r\n');
  return `\uFEFF${csv}`;
}

export function exportAssetCsv(project) {
  const csv = buildAssetCsv(project);
  downloadBlob(new Blob([csv], { type: 'text/csv;charset=utf-8' }), `${safeName(project.name)}-elementi.csv`);
}

function geometryReferenceCoordinate(geometry) {
  if (!geometry || !Array.isArray(geometry.coordinates)) return [null, null];
  if (geometry.type === 'Point') return geometry.coordinates.slice(0, 2);

  if (geometry.type === 'Polygon') {
    const ring = geometry.coordinates[0] || [];
    const points = ring.length > 1
      && ring[0][0] === ring.at(-1)[0]
      && ring[0][1] === ring.at(-1)[1]
      ? ring.slice(0, -1)
      : ring;
    if (points.length < 3) return averageCoordinate(points);

    let areaTwice = 0;
    let centroidX = 0;
    let centroidY = 0;
    for (let index = 0; index < points.length; index += 1) {
      const current = points[index];
      const next = points[(index + 1) % points.length];
      const cross = current[0] * next[1] - next[0] * current[1];
      areaTwice += cross;
      centroidX += (current[0] + next[0]) * cross;
      centroidY += (current[1] + next[1]) * cross;
    }
    if (Math.abs(areaTwice) > 1e-12) {
      return [centroidX / (3 * areaTwice), centroidY / (3 * areaTwice)];
    }
    return averageCoordinate(points);
  }

  if (geometry.type === 'LineString') return averageCoordinate(geometry.coordinates);
  return [null, null];
}

function averageCoordinate(points) {
  const valid = Array.isArray(points)
    ? points.filter(point => Array.isArray(point) && Number.isFinite(point[0]) && Number.isFinite(point[1]))
    : [];
  if (!valid.length) return [null, null];
  return [
    valid.reduce((total, point) => total + point[0], 0) / valid.length,
    valid.reduce((total, point) => total + point[1], 0) / valid.length,
  ];
}

export function sanitizeCsvValue(value) {
  if (typeof value !== 'string') return value == null ? '' : String(value);
  // Neutralize spreadsheet formulas even when preceded by whitespace/control characters.
  return /^[\u0000-\u0020\u007f]*[=+@-]/.test(value) ? `'${value}` : value;
}

function csvCell(value) {
  const text = sanitizeCsvValue(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}
function safeName(value) { return String(value || 'project').toLowerCase().replace(/[^a-z0-9-_]+/g, '-').replace(/^-|-$/g, '') || 'project'; }
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
