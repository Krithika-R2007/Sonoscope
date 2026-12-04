// Spectrogram and waveform drawing. Magma for evidence crops (perceptually uniform), soot for the report.
import { cellDb } from './dsp.js';

// Polynomial fit of matplotlib's magma colormap.
const MAGMA = [
  [-0.002136485053939582, -0.000749655052795221, -0.005386127855323933],
  [0.2516605407371642, 0.6775232436837668, 2.494026599312351],
  [8.353717279216625, -3.577719514958484, 0.3144679030132573],
  [-27.66873308576866, 14.26473078096533, -13.64921318813922],
  [52.17613981234068, -27.94360607168351, 12.94416944238394],
  [-50.76852536473588, 29.04658282127291, 4.23415299384598],
  [18.65570506591883, -11.48977351997711, -5.601961508734096],
];
const LUT = (() => {
  const m = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    for (let ch = 0; ch < 3; ch++) {
      let v = 0;
      for (let k = MAGMA.length - 1; k >= 0; k--) v = v * t + MAGMA[k][ch];
      m[i * 3 + ch] = Math.round(Math.max(0, Math.min(1, v)) * 255);
    }
  }
  return m;
})();

/**
 * Draws spec over [t0, t1] into (x, y, w, h). map: 'magma' | 'soot'.
 * Levels between lo and hi dB are mapped to the colour range.
 */
export function drawSpectrogram(c, spec, { t0 = 0, t1, x = 0, y = 0, w, h, map = 'magma', lo = -100, hi = -25 }) {
  const W = Math.max(1, Math.round(w)), H = Math.max(1, Math.round(h));
  const img = c.createImageData(W, H);
  const end = t1 ?? spec.firstSec + spec.frames * spec.hopSec;
  const lut = new Uint8ClampedArray(256);
  for (let b = 0; b < 256; b++) lut[b] = Math.round(Math.max(0, Math.min(1, (cellDb(b) - lo) / (hi - lo))) * 255);
  for (let px = 0; px < W; px++) {
    const t = t0 + ((px + 0.5) / W) * (end - t0);
    const f = Math.max(0, Math.min(spec.frames - 1, Math.round((t - spec.firstSec) / spec.hopSec)));
    for (let py = 0; py < H; py++) {
      const r = Math.max(0, Math.min(spec.rows - 1, Math.floor((1 - (py + 0.5) / H) * spec.rows)));
      const v = lut[spec.data[f * spec.rows + r]];
      const o = (py * W + px) * 4;
      if (map === 'magma') {
        img.data[o] = LUT[v * 3]; img.data[o + 1] = LUT[v * 3 + 1]; img.data[o + 2] = LUT[v * 3 + 2];
      } else {
        // soot on paper: darker where there is more energy
        const k = v / 255;
        img.data[o] = 247 - k * 215; img.data[o + 1] = 240 - k * 212; img.data[o + 2] = 226 - k * 202;
      }
      img.data[o + 3] = 255;
    }
  }
  c.putImageData(img, Math.round(x), Math.round(y));
}

export function drawWaveform(c, wave, { x = 0, y = 0, w, h, color = 'rgba(30,24,20,0.85)', from = 0, to = 1 }) {
  const n = wave.length / 2;
  const b0 = Math.floor(from * n), b1 = Math.max(b0 + 1, Math.ceil(to * n));
  c.strokeStyle = color;
  c.lineWidth = 1;
  c.beginPath();
  const mid = y + h / 2;
  for (let px = 0; px < w; px++) {
    const b = Math.min(n - 1, b0 + Math.floor((px / w) * (b1 - b0)));
    c.moveTo(x + px + 0.5, mid - wave[b * 2 + 1] * (h / 2));
    c.lineTo(x + px + 0.5, mid - wave[b * 2] * (h / 2) + 0.5);
  }
  c.stroke();
}
