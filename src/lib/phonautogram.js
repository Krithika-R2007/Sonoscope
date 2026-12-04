// The phonautogram: the same recording drawn in 1857's visual language. Black on white, one stylus
// line, no colour. The trace wraps into rows the way Scott's drum turned under the stylus, and
// detections are written in by hand above the line.
import { CATS } from './categories.js';
import { canvasBlob } from './paint.js';

const INK = '#141110';

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const rowsFor = (duration) => Math.max(4, Math.min(10, Math.ceil(duration / 8)));

/**
 * a: analysis ({ meta, dsp: { waveform }, events }). Returns a canvas.
 * waveform holds min/max pairs per bucket; the stylus visits max then min of each bucket,
 * so the line is a single continuous scratch through the envelope of the sound.
 */
export function phonautogramCanvas(a, W = 2400, H = 1500) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  const r = mulberry(1857);
  const dur = a.meta.duration;
  const wave = a.dsp.waveform;
  const nb = wave.length / 2;

  // paper with a few specks of soot
  c.fillStyle = '#fdfcf8';
  c.fillRect(0, 0, W, H);
  for (let i = 0; i < 2200; i++) {
    c.fillStyle = `rgba(20,17,16,${0.02 + r() * 0.06})`;
    const s = r() < 0.92 ? 1 : 2;
    c.fillRect(r() * W, r() * H, s, s);
  }

  const M = 110, top = 210, bottom = 150;
  c.strokeStyle = INK; c.lineWidth = 2;
  c.strokeRect(M * 0.5, M * 0.5, W - M, H - M);
  c.lineWidth = 0.8;
  c.strokeRect(M * 0.5 + 9, M * 0.5 + 9, W - M - 18, H - M - 18);

  c.fillStyle = INK;
  c.textBaseline = 'alphabetic';
  c.font = 'italic 46px "EB Garamond", Garamond, serif';
  c.fillText('Phonautogramme', M, 130);
  c.font = '30px "EB Garamond", Garamond, serif';
  const title = a.meta.name.length > 60 ? `${a.meta.name.slice(0, 57)}…` : a.meta.name;
  c.fillText(title, M + 360, 128);
  c.textAlign = 'right';
  c.font = 'italic 24px "EB Garamond", Garamond, serif';
  c.fillText('SONOSCOPE, after É.-L. Scott de Martinville, 1857', W - M, 128);
  const when = a.meta.recordedAt ? new Date(a.meta.recordedAt) : new Date();
  c.fillText(when.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' }), W - M, 162);
  c.textAlign = 'left';

  const rows = rowsFor(dur);
  const rowSec = dur / rows;
  const rowH = (H - top - bottom) / rows;
  const x0 = M, x1 = W - M, w = x1 - x0;
  const xOf = (t) => x0 + ((t % rowSec) / rowSec) * w;
  const rowOf = (t) => Math.min(rows - 1, Math.floor(t / rowSec));

  for (let row = 0; row < rows; row++) {
    const base = top + row * rowH + rowH * 0.62;
    const amp = rowH * 0.3;
    // faint guide, as if ruled by the drum's screw
    c.strokeStyle = 'rgba(20,17,16,0.12)';
    c.lineWidth = 1;
    c.beginPath(); c.moveTo(x0, base); c.lineTo(x1, base + 3); c.stroke();
    // the stylus line
    const b0 = Math.floor((row / rows) * nb), b1 = Math.floor(((row + 1) / rows) * nb);
    c.strokeStyle = INK;
    c.lineWidth = 1.6;
    c.lineJoin = 'round';
    c.beginPath();
    for (let b = b0; b < b1; b++) {
      const u = (b - b0) / Math.max(1, b1 - b0);
      const x = x0 + u * w, drift = u * 3 + Math.sin(u * 9 + row) * 0.6;
      const yMax = base + drift - wave[b * 2 + 1] * amp, yMin = base + drift - wave[b * 2] * amp;
      if (b === b0) c.moveTo(x, yMax); else c.lineTo(x, yMax);
      c.lineTo(x + w / (b1 - b0) / 2, yMin);
    }
    c.stroke();
    // time marks, one per second, numbered every five
    c.font = '18px "EB Garamond", Garamond, serif';
    c.fillStyle = 'rgba(20,17,16,0.6)';
    c.strokeStyle = 'rgba(20,17,16,0.45)';
    c.lineWidth = 1;
    for (let s = Math.ceil(row * rowSec); s < (row + 1) * rowSec; s++) {
      const x = xOf(s);
      const long = s % 5 === 0;
      c.beginPath(); c.moveTo(x, base + amp + 10); c.lineTo(x, base + amp + (long ? 24 : 16)); c.stroke();
      if (long) c.fillText(`${s}″`, x + 4, base + amp + 26);
    }
  }

  // detections, written in by hand above the trace
  c.font = '26px Caveat, cursive';
  const lanes = Array.from({ length: rows }, () => [0, 0]);
  for (const e of [...a.events].sort((p, q) => p.start - q.start)) {
    // Events can run past the end of the file (a frame lasts 0.96 s), so clamp, and step by row index.
    const start = Math.max(0, Math.min(dur, e.start)), end = Math.max(start, Math.min(dur, e.end));
    let first = true;
    for (let row = rowOf(start); row <= rowOf(Math.max(start, end - 1e-6)); row++) {
      const rowStart = row * rowSec, rowEnd = (row + 1) * rowSec;
      const t = Math.max(start, rowStart);
      const segEnd = Math.min(end, rowEnd);
      const xa = x0 + ((t - rowStart) / rowSec) * w;
      const xb = x0 + ((segEnd - rowStart) / rowSec) * w;
      // Two lanes of labels per row; when both are taken, use the one that frees up first.
      const lane = lanes[row][0] <= xa ? 0 : lanes[row][1] <= xa ? 1 : lanes[row][0] <= lanes[row][1] ? 0 : 1;
      const y = top + row * rowH + 26 + lane * 30;
      c.strokeStyle = 'rgba(20,17,16,0.75)';
      c.lineWidth = 1.2;
      c.beginPath();
      c.moveTo(xa, y + 8); c.lineTo(xa, y); c.lineTo(Math.max(xa + 6, xb), y); if (segEnd >= end) c.lineTo(Math.max(xa + 6, xb), y + 8);
      c.stroke();
      if (first) {
        const label = `${CATS[e.category].one.toLowerCase()} · ${e.label.split(',')[0].toLowerCase()} · ${Math.round(e.confidence * 100)}%`;
        const tw = c.measureText(label).width;
        // Start after any label still occupying the lane. If neither lane has room before the plate's
        // edge, draw only the bracket (every detection is still in the notebook and the CSV).
        const fits = (ln) => lanes[row][ln] + 8 <= x1 - tw;
        const ln = fits(lane) ? lane : fits(1 - lane) ? 1 - lane : -1;
        if (ln >= 0) {
          const ly = top + row * rowH + 26 + ln * 30;
          const tx = Math.max(x0, Math.min(Math.max(xa + 4, lanes[row][ln] + 8), x1 - tw));
          c.fillStyle = INK;
          c.fillText(label, tx, ly - 6);
          lanes[row][ln] = tx + tw + 16; // lanes track label text only; brackets may run underneath
        }
      }
      first = false;
    }
  }

  c.font = 'italic 22px "EB Garamond", Garamond, serif';
  c.fillStyle = 'rgba(20,17,16,0.75)';
  c.fillText(
    `Stylus trace of the waveform (peak-normalized), wound into ${rows} lines of ${rowSec.toFixed(1)} s. Marks every second. Written labels are the detections, with their confidence.`,
    M, H - 92,
  );
  return cv;
}

export const phonautogramPng = (a) => canvasBlob(phonautogramCanvas(a));
