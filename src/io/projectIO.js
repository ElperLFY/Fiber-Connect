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

export function exportAssetCsv(project) {
  const rows = [
    ['id', 'tipo', 'nome', 'stato', 'tipo_geometria', 'longitudine', 'latitudine', 'note'],
    ...project.features.map(feature => {
      const coordinates = feature.geometry?.type === 'Point' ? feature.geometry.coordinates : [];
      const statusLabels = { planned: 'Pianificato', surveyed: 'Rilevato', designed: 'Progettato', installed: 'Installato', verified: 'Verificato', blocked: 'Bloccato' };
      return [feature.id, feature.type, feature.properties.label, statusLabels[feature.properties.status] || feature.properties.status, feature.geometry?.type || '', coordinates[0] ?? '', coordinates[1] ?? '', feature.properties.notes || ''];
    }),
  ];
  const csv = rows.map(row => row.map(csvCell).join(',')).join('\r\n');
  downloadBlob(new Blob([`\uFEFF${csv}`], { type: 'text/csv;charset=utf-8' }), `${safeName(project.name)}-elementi.csv`);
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
