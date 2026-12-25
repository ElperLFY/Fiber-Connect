import { normalizeProject } from '../core/schema.js';

export function exportProjectFile(project) {
  const payload = JSON.stringify(project, null, 2);
  downloadBlob(new Blob([payload], { type: 'application/json' }), `${safeName(project.name)}.fiber-connect.json`);
}

export async function importProjectFile(file) {
  if (!file) throw new Error('No file selected.');
  if (file.size > 25 * 1024 * 1024) throw new Error('Project files larger than 25 MB are not accepted by this build.');
  let parsed;
  try { parsed = JSON.parse(await file.text()); }
  catch { throw new Error('The selected file is not valid JSON.'); }
  return normalizeProject(parsed);
}

export function exportAssetCsv(project) {
  const rows = [
    ['id', 'type', 'label', 'status', 'geometry_type', 'longitude', 'latitude', 'notes'],
    ...project.features.map(feature => {
      const coordinates = feature.geometry?.type === 'Point' ? feature.geometry.coordinates : [];
      return [feature.id, feature.type, feature.properties.label, feature.properties.status, feature.geometry?.type || '', coordinates[0] ?? '', coordinates[1] ?? '', feature.properties.notes || ''];
    }),
  ];
  const csv = rows.map(row => row.map(csvCell).join(',')).join('\r\n');
  downloadBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `${safeName(project.name)}-assets.csv`);
}

function csvCell(value) {
  const text = String(value ?? '');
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
