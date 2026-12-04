// Exports: CSV of detections and PNG paintings. PDFs are built in report-pdf.js, loaded on demand.
import { paintingCanvas, canvasBlob } from './paint.js';

export function download(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = filename;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export const slug = (s) => String(s || 'listening').replace(/\.[a-z0-9]+$/i, '').replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'listening';

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};
export function detectionsCsv(events) {
  const rows = [['start', 'end', 'label', 'confidence', 'dominant_hz', 'category']];
  for (const e of events) rows.push([e.start.toFixed(2), e.end.toFixed(2), e.label, e.confidence.toFixed(3), Math.round(e.dominantHz || 0), e.category]);
  return new Blob([rows.map((r) => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' });
}

export const sceneOf = (a) => ({ duration: a.meta.duration, events: a.events, noise: a.noise });

export async function paintingPng(a, W = 1600, H = 900, opts) {
  return canvasBlob(paintingCanvas(sceneOf(a), W, H, opts));
}
export const thumbnailPng = (a) => paintingPng(a, 320, 180);

export const reportPdf = async (a) => (await import('./report-pdf.js')).reportPdf(a);
export const comparisonPdf = async (o) => (await import('./report-pdf.js')).comparisonPdf(o);
