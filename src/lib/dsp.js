// Spectral features, levels and acoustic indices. Pure functions so they run in a worker or in Node.
import { FFT, hann } from './fft.js';

export const N_FFT = 2048; // 64 ms at 32 kHz
export const HOP = 1024; // 50% overlap
export const ROWS = 96; // log-frequency rows in the stored spectrogram
export const F_MIN = 50;
export const F_MAX = 16000;
export const DB_FLOOR = -110;
export const OCTAVES = [63, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];

export const rowFreqs = () => {
  const f = new Float32Array(ROWS);
  for (let r = 0; r < ROWS; r++) f[r] = F_MIN * (F_MAX / F_MIN) ** ((r + 0.5) / ROWS);
  return f;
};
const rowEdge = (r) => F_MIN * (F_MAX / F_MIN) ** (r / ROWS);
export const octaveEdges = (fc) => [fc / Math.SQRT2, Math.min(F_MAX, fc * Math.SQRT2)];

// IEC 61672 A-weighting, as a power gain.
export function aWeightPower(f) {
  if (f <= 0) return 0;
  const f2 = f * f;
  const ra = (12194 ** 2 * f2 * f2) / ((f2 + 20.6 ** 2) * Math.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2));
  const g = ra * 10 ** (2.0 / 20);
  return g * g;
}

const median = (arr) => {
  const a = Array.from(arr).sort((x, y) => x - y);
  return a.length ? a[a.length >> 1] : 0;
};

/**
 * x: peak-normalized mono at `rate` (32 kHz). Calls onProgress(fraction).
 * Returns spectrogram, band energies, levels, waveform summary and acoustic indices.
 */
export function analyzeSignal(x, rate, onProgress = () => {}) {
  const fft = new FFT(N_FFT);
  const win = hann(N_FFT);
  const nb = N_FFT / 2 + 1;
  const binHz = rate / N_FFT;
  const frames = Math.max(1, Math.floor((Math.max(x.length, N_FFT) - N_FFT) / HOP) + 1);
  const duration = x.length / rate;

  // Normalize power so a full-scale sine peaks at 0 dB: |X| = A * sum(w) / 2 = A * N / 4.
  const norm = 1 / (N_FFT / 4) ** 2;

  // Row -> bin ranges (at least one bin per row).
  const rowLo = new Int32Array(ROWS), rowHi = new Int32Array(ROWS);
  for (let r = 0; r < ROWS; r++) {
    let lo = Math.floor(rowEdge(r) / binHz), hi = Math.floor(rowEdge(r + 1) / binHz);
    lo = Math.min(Math.max(1, lo), nb - 1); hi = Math.min(Math.max(lo, hi), nb - 1);
    rowLo[r] = lo; rowHi[r] = hi;
  }
  const octBins = OCTAVES.map((fc) => octaveEdges(fc).map((e) => Math.min(nb - 1, Math.max(1, Math.round(e / binHz)))));
  const adiBins = Array.from({ length: 16 }, (_, i) => [Math.max(1, Math.round((i * 1000) / binHz)), Math.min(nb - 1, Math.round(((i + 1) * 1000) / binHz))]);
  const bioB = [Math.round(2000 / binHz), Math.round(8000 / binHz)];
  const antB = [Math.round(200 / binHz), Math.round(2000 / binHz)];
  const aw = new Float64Array(nb);
  for (let k = 0; k < nb; k++) aw[k] = aWeightPower(k * binHz);

  const spec = new Uint8Array(frames * ROWS);
  const frameTime = (f) => (f * HOP + N_FFT / 2) / rate;
  const seconds = Math.max(1, Math.ceil(duration));
  const bandSum = OCTAVES.map(() => new Float64Array(seconds));
  const bandCnt = new Float64Array(seconds);
  const bandTotal = new Float64Array(OCTAVES.length);
  const aciNum = new Float64Array(nb), aciDen = new Float64Array(nb);
  let prevAmp = null;
  let adiSum = 0, adiFrames = 0, bio = 0, ant = 0, totalP = 0, totalA = 0;

  const frame = new Float64Array(N_FFT);
  const P = new Float64Array(nb);
  const amp = new Float64Array(nb);
  for (let f = 0; f < frames; f++) {
    const off = f * HOP;
    for (let i = 0; i < N_FFT; i++) frame[i] = (x[off + i] || 0) * win[i];
    fft.power(frame, P);
    for (let k = 0; k < nb; k++) { P[k] *= norm; amp[k] = Math.sqrt(P[k]); }

    for (let r = 0; r < ROWS; r++) {
      let s = 0;
      for (let k = rowLo[r]; k <= rowHi[r]; k++) s += P[k];
      const db = 10 * Math.log10(s / (rowHi[r] - rowLo[r] + 1) + 1e-14);
      spec[f * ROWS + r] = Math.max(0, Math.min(255, Math.round(((db - DB_FLOOR) / -DB_FLOOR) * 255)));
    }

    const sec = Math.min(seconds - 1, Math.floor(frameTime(f)));
    bandCnt[sec]++;
    octBins.forEach(([lo, hi], b) => {
      let s = 0;
      for (let k = lo; k <= hi; k++) s += P[k];
      bandSum[b][sec] += s; bandTotal[b] += s;
    });

    // ACI: per bin, sum |a(t+1) - a(t)| / sum a(t)
    if (prevAmp) for (let k = 1; k < nb; k++) aciNum[k] += Math.abs(amp[k] - prevAmp[k]);
    for (let k = 1; k < nb; k++) aciDen[k] += amp[k];
    prevAmp = prevAmp || new Float64Array(nb);
    prevAmp.set(amp);

    // ADI: Shannon entropy across 1 kHz bands above -50 dBFS
    const kept = [];
    for (const [lo, hi] of adiBins) {
      let s = 0;
      for (let k = lo; k <= hi; k++) s += P[k];
      if (10 * Math.log10(s + 1e-14) > -50) kept.push(s);
    }
    if (kept.length) {
      const t = kept.reduce((a, b) => a + b, 0);
      let h = 0;
      for (const s of kept) { const p = s / t; if (p > 0) h -= p * Math.log(p); }
      adiSum += h; adiFrames++;
    }

    for (let k = bioB[0]; k <= bioB[1]; k++) bio += P[k];
    for (let k = antB[0]; k <= antB[1]; k++) ant += P[k];
    for (let k = 1; k < nb; k++) { totalP += P[k]; totalA += P[k] * aw[k]; }

    if (f % 200 === 0) onProgress((f / frames) * 0.9);
  }

  // Levels from 100 ms RMS windows, AES17 convention (full-scale sine = 0 dBFS).
  const wn = Math.round(rate * 0.1);
  const nw = Math.max(1, Math.ceil(x.length / wn));
  const levels = new Float32Array(nw);
  let eSum = 0;
  const energies = new Float64Array(nw);
  for (let w = 0; w < nw; w++) {
    let s = 0, c = 0;
    for (let i = w * wn; i < Math.min(x.length, (w + 1) * wn); i++) { s += x[i] * x[i]; c++; }
    const ms = (s / Math.max(1, c)) * 2;
    energies[w] = ms; eSum += ms;
    levels[w] = Math.max(-120, 10 * Math.log10(ms + 1e-14));
  }
  const audible = Array.from(levels).filter((v) => v > -120);
  const leq = 10 * Math.log10(eSum / nw + 1e-14);
  const laeq = totalP > 0 ? leq + 10 * Math.log10(totalA / totalP + 1e-14) : leq;

  // Temporal entropy of the energy envelope, normalized to 0..1
  let ht = 0;
  if (eSum > 0 && nw > 1) {
    for (const e of energies) { const p = e / eSum; if (p > 0) ht -= p * Math.log(p); }
    ht /= Math.log(nw);
  }

  let aci = 0, aciBins = 0;
  for (let k = 1; k < nb; k++) if (aciDen[k] > 0) { aci += aciNum[k] / aciDen[k]; aciBins++; }

  // Background profile: per-row median level across frames (sampled).
  const step = Math.max(1, Math.floor(frames / 1500));
  const bg = new Float32Array(ROWS);
  for (let r = 0; r < ROWS; r++) {
    const vals = [];
    for (let f = 0; f < frames; f += step) vals.push(spec[f * ROWS + r]);
    bg[r] = median(vals);
  }

  // Waveform summary: min/max per bucket.
  const buckets = 1600;
  const wave = new Float32Array(buckets * 2);
  const per = x.length / buckets;
  for (let b = 0; b < buckets; b++) {
    let mn = 0, mx = 0;
    for (let i = Math.floor(b * per); i < Math.min(x.length, Math.floor((b + 1) * per)); i++) {
      if (x[i] < mn) mn = x[i]; if (x[i] > mx) mx = x[i];
    }
    wave[b * 2] = mn; wave[b * 2 + 1] = mx;
  }

  const bandEnergy = bandSum.map((arr) => Float32Array.from(arr, (s, i) => (bandCnt[i] ? s / bandCnt[i] : 0)));
  const allBand = bandTotal.reduce((a, b) => a + b, 0) || 1;
  onProgress(1);

  return {
    duration,
    spec: { data: spec, frames, rows: ROWS, hopSec: HOP / rate, firstSec: N_FFT / 2 / rate, fMin: F_MIN, fMax: F_MAX, dbFloor: DB_FLOOR, background: bg },
    bands: { centers: OCTAVES, energy: bandEnergy, share: Array.from(bandTotal, (b) => b / allBand) },
    levels: {
      series: levels, winSec: 0.1, leq, laeq,
      lmax: audible.length ? Math.max(...audible) : -120,
      lmin: audible.length ? Math.min(...audible) : -120,
    },
    indices: {
      aci: aciBins ? aci / aciBins : 0,
      adi: adiFrames ? adiSum / adiFrames : 0,
      adiMax: Math.log(16),
      ndsi: bio + ant > 0 ? (bio - ant) / (bio + ant) : 0,
      ht,
    },
    waveform: wave,
  };
}

// dB value of a stored spectrogram cell.
export const cellDb = (byte) => DB_FLOOR + (byte / 255) * -DB_FLOOR;
