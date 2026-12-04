// PDF report and comparison plates. Loaded on demand (pdf-lib and fontkit are large).
import fontRegular from '@fontsource/eb-garamond/files/eb-garamond-latin-400-normal.woff?url';
import fontItalic from '@fontsource/eb-garamond/files/eb-garamond-latin-400-italic.woff?url';
import { makeDoc, writer, loadFonts } from './pdf.js';
import { paintingCanvas, canvasBlob } from './paint.js';
import { drawSpectrogram, drawWaveform } from './spectro.js';
import { CATS, CAT_ORDER } from './categories.js';
import { fmtTime, fmtHz, fmtBand } from './events.js';
import { CANNOT_TELL } from './rules.js';
import { OCTAVES, octaveEdges } from './dsp.js';

const sceneOf = (a) => ({ duration: a.meta.duration, events: a.events, noise: a.noise });

function soot(a, W = 1400, H = 300) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  drawSpectrogram(cv.getContext('2d'), a.dsp.spec, { w: W, h: H, map: 'soot' });
  return cv;
}
function wave(a, W = 1400, H = 140) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = '#f7f0e2'; c.fillRect(0, 0, W, H);
  drawWaveform(c, a.dsp.waveform, { w: W, h: H });
  return cv;
}
const bytes = async (cv) => new Uint8Array(await (await canvasBlob(cv)).arrayBuffer());
const fonts = () => loadFonts([fontRegular, fontItalic]);
const db = (v) => (Number.isFinite(v) ? `${v.toFixed(1)} dBFS` : '—');

export async function reportPdf(a) {
  const ctx = await makeDoc(await fonts());
  const name = a.meta.name;
  const w = writer(ctx, { title: `SONOSCOPE — ${name}` });
  w.title('SONOSCOPE', 'A field report. Sound leaves a mark. We read it.');

  w.heading('I. Recording');
  w.table([{ label: 'Property', w: 0.35 }, { label: 'Value', w: 0.65 }], [
    ['Name', name],
    ['Duration', `${fmtTime(a.meta.duration)} (${a.meta.duration.toFixed(1)} s)`],
    ['Original sample rate', `${a.meta.sampleRate} Hz, ${a.meta.channels} channel${a.meta.channels === 1 ? '' : 's'}`],
    ['Analysis rates', '16 kHz (classifier), 32 kHz (spectral analysis)'],
    ['Environment', a.meta.environment || 'Not specified'],
    ['Recorded', a.meta.recordedAt ? new Date(a.meta.recordedAt).toLocaleString() : 'Unknown'],
  ]);

  w.heading('II. Acoustic fingerprint');
  await w.image(await bytes(wave(a)), { maxH: 70, caption: 'Waveform, peak-normalized.' });
  await w.image(await bytes(soot(a)), { maxH: 150, caption: 'Spectrogram, 50 Hz to 16 kHz on a logarithmic axis. Darker is louder.' });
  await w.image(await bytes(paintingCanvas(sceneOf(a), 1600, 900)), { maxH: 300, caption: 'The soundscape painting. Height is frequency, left to right is time.' });

  w.heading('III. Sound identification');
  const counts = CAT_ORDER.map((c) => [CATS[c].name, a.events.filter((e) => e.category === c).length]).filter(([, n]) => n);
  w.text(counts.length ? counts.map(([n, k]) => `${n}: ${k}`).join(' · ') : 'No sound events above the confidence threshold.');
  w.space(4);
  if (a.events.length) {
    w.table(
      [{ label: 'Start', w: 0.09 }, { label: 'End', w: 0.09 }, { label: 'Family', w: 0.14 }, { label: 'Label', w: 0.34 }, { label: 'Confidence', w: 0.13 }, { label: 'Dominant', w: 0.21 }],
      a.events.map((e) => [fmtTime(e.start), fmtTime(e.end), CATS[e.category].one, e.label, `${Math.round(e.confidence * 100)}%`, e.dominantHz ? fmtHz(e.dominantHz) : '—']),
    );
  }

  w.heading('IV. Measurements');
  const L = a.dsp.levels, I = a.dsp.indices;
  w.table([{ label: 'Relative level (dBFS, peak-normalized)', w: 0.6 }, { label: 'Value', w: 0.4 }], [
    ['Lmax (100 ms windows)', db(L.lmax)], ['Lmin (100 ms windows)', db(L.lmin)], ['Leq', db(L.leq)],
    ['A-weighted relative level', db(L.laeq)], ['Original file peak', db(a.meta.peakDb)],
  ]);
  w.table([{ label: 'Octave band', w: 0.6 }, { label: 'Share of energy', w: 0.4 }],
    OCTAVES.map((fc, i) => { const [lo, hi] = octaveEdges(fc); return [fmtBand(lo, hi), `${(a.dsp.bands.share[i] * 100).toFixed(1)}%`]; }));
  w.table([{ label: 'Index', w: 0.3 }, { label: 'Value', w: 0.15 }, { label: 'What it measures', w: 0.55 }], [
    ['ACI', I.aci.toFixed(3), 'Variation over time within each frequency bin, averaged across bins. Steady noise scores low.'],
    ['ADI', `${I.adi.toFixed(2)} of ${I.adiMax.toFixed(2)}`, 'Evenness of energy across 1 kHz bands louder than -50 dBFS.'],
    ['NDSI', I.ndsi.toFixed(2), 'Balance of 2–8 kHz (biophony) against 0.2–2 kHz (anthrophony). From -1 to +1.'],
    ['H (temporal)', I.ht.toFixed(2), 'Evenness of sound energy over time. 0 to 1.'],
  ]);
  w.text('Levels follow the AES17 convention: a full-scale sine reads 0 dBFS. They are not dB SPL.', { size: 8.5, font: ctx.italic });

  w.heading('V. Pattern notes');
  for (const n of a.notes) w.text(`• ${n}`, { indent: 4 });

  w.heading('VI. What this cannot tell you');
  for (const n of CANNOT_TELL) w.text(`• ${n}`, { indent: 4 });
  w.space(10);
  w.text('Audio was processed on the device that made this report.', { size: 8.5, font: ctx.italic });
  return new Blob([await ctx.doc.save()], { type: 'application/pdf' });
}

export async function comparisonPdf({ png, left, right, notes, warnings }) {
  const ctx = await makeDoc(await fonts());
  const w = writer(ctx, { title: 'SONOSCOPE — comparison' });
  w.title('SONOSCOPE', 'Two listenings, side by side.');
  w.text(`Left: ${left.meta.name} (${fmtTime(left.meta.duration)}). Right: ${right.meta.name} (${fmtTime(right.meta.duration)}).`);
  await w.image(new Uint8Array(await png.arrayBuffer()), { maxH: 330, caption: 'Left painting, difference wash, right painting. Time is shown as a proportion of each recording.' });
  if (warnings.length) {
    w.heading('Conditions');
    w.text(`These recordings were not made under standardized conditions: ${warnings.join('; ')}. Differences may reflect recording conditions rather than environmental change.`);
  }
  w.heading('Summary');
  for (const n of notes) w.text(`• ${n}`, { indent: 4 });
  w.heading('Limitations');
  w.text('The comparison is by proportion of each recording, not absolute time. Energy is relative to each file\'s own peak. A difference between two moments is not evidence of a trend.');
  return new Blob([await ctx.doc.save()], { type: 'application/pdf' });
}
