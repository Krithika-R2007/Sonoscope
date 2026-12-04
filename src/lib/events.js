// Turning per-frame YAMNet scores into sound events, then placing them in frequency.
import { LABELS, CLASS_CAT, CATS, CAT_ORDER, GENERIC, ENV_CLASSES } from './categories.js';
import { cellDb, ROWS, F_MIN, F_MAX, rowFreqs } from './dsp.js';

export const FRAME_LEN = 0.96;
export const MERGE_GAP = 0.5;

const CLASSES_BY_CAT = (() => {
  const m = Object.fromEntries(CAT_ORDER.map((c) => [c, []]));
  CLASS_CAT.forEach((c, i) => { if (c) m[c].push(i); });
  return m;
})();

/**
 * frames: { times: Float32Array, scores: Float32Array (n x 521) }, sorted by time.
 * Per category: frames whose best class in that category reaches the threshold are grouped;
 * runs separated by less than MERGE_GAP seconds merge. The event label is the class with the
 * highest mean score over the event (a specific class beats its generic parent when within 60%).
 * Confidence = mean of the label's per-frame scores (conservative, per the spec).
 */
export function buildEvents(frames) {
  const { times, scores } = frames;
  const n = times.length, C = LABELS.length;
  const events = [];
  for (const cat of CAT_ORDER) {
    const cls = CLASSES_BY_CAT[cat];
    const thr = CATS[cat].thr;
    let run = null;
    const close = () => {
      if (!run) return;
      const idx = run.frames;
      const means = cls.map((c) => {
        let s = 0;
        for (const f of idx) s += scores[f * C + c];
        return [c, s / idx.length];
      }).sort((a, b) => b[1] - a[1]);
      let [label, conf] = means[0];
      if (GENERIC.has(label)) {
        const specific = means.find(([c]) => !GENERIC.has(c));
        if (specific && specific[1] >= conf * 0.6 && specific[1] >= thr * 0.6) [label, conf] = specific;
      }
      let peak = 0;
      for (const f of idx) peak = Math.max(peak, scores[f * C + label]);
      events.push({
        id: `${cat}-${run.start.toFixed(2)}`,
        category: cat,
        classIndex: label,
        label: LABELS[label],
        start: run.start,
        end: run.end,
        confidence: conf,
        peak,
        frames: idx.length,
        alternatives: means.filter(([c]) => c !== label).slice(0, 3).filter(([, s]) => s >= 0.02)
          .map(([c, s]) => ({ label: LABELS[c], confidence: s })),
      });
      run = null;
    };
    for (let f = 0; f < n; f++) {
      let best = 0;
      for (const c of cls) { const s = scores[f * C + c]; if (s > best) best = s; }
      if (best < thr) continue;
      const t = times[f];
      if (run && t - run.end < MERGE_GAP) { run.end = t + FRAME_LEN; run.frames.push(f); }
      else { close(); run = { start: t, end: t + FRAME_LEN, frames: [f] }; }
    }
    close();
  }
  return events.sort((a, b) => a.start - b.start);
}

// Most likely recording environment from YAMNet's scene classes (500-504).
export function inferEnvironment(frames) {
  const { times, scores } = frames;
  const C = LABELS.length, n = times.length;
  if (!n) return null;
  const mean = (cs) => {
    let s = 0;
    for (let f = 0; f < n; f++) { let m = 0; for (const c of cs) m = Math.max(m, scores[f * C + c]); s += m; }
    return s / n;
  };
  const opts = [['Indoor', mean(ENV_CLASSES.indoor)], ['Urban', mean(ENV_CLASSES.urban)], ['Rural', mean(ENV_CLASSES.rural)]]
    .sort((a, b) => b[1] - a[1]);
  return opts[0][1] >= 0.05 ? { label: opts[0][0], score: opts[0][1] } : null;
}

const FREQS = rowFreqs();
const rowOf = (hz) => Math.max(0, Math.min(ROWS - 1, Math.floor((Math.log(hz / F_MIN) / Math.log(F_MAX / F_MIN)) * ROWS)));
const frameOf = (spec, t) => Math.max(0, Math.min(spec.frames - 1, Math.round((t - spec.firstSec) / spec.hopSec)));

// Mean foreground spectrum (dB above the row's background median) over [t0, t1].
export function foreground(spec, t0, t1) {
  const f0 = frameOf(spec, t0), f1 = Math.max(f0, frameOf(spec, t1));
  const out = new Float32Array(ROWS);
  for (let r = 0; r < ROWS; r++) {
    let s = 0;
    for (let f = f0; f <= f1; f++) s += 10 ** (cellDb(spec.data[f * ROWS + r]) / 10);
    const db = 10 * Math.log10(s / (f1 - f0 + 1) + 1e-14);
    out[r] = db - cellDb(spec.background[r]);
  }
  return out;
}

/**
 * Adds dominantHz, lowHz, highHz and amplitude (0..1) to each event.
 * Dominant frequency = the row with the most energy above background, searched inside the
 * category's plausible range. The band is the contiguous run of rows within 10 dB of that peak.
 */
export function placeEvents(events, dsp) {
  const { spec, levels } = dsp;
  return events.map((e) => {
    const fg = foreground(spec, e.start, e.end);
    const [lo, hi] = CATS[e.category].range;
    const r0 = rowOf(lo), r1 = rowOf(Math.min(hi, F_MAX - 1));
    let best = r0;
    for (let r = r0; r <= r1; r++) if (fg[r] > fg[best]) best = r;
    let a = best, b = best;
    while (a > 0 && fg[a - 1] >= fg[best] - 10 && a > r0 - 4) a--;
    while (b < ROWS - 1 && fg[b + 1] >= fg[best] - 10 && b < r1 + 4) b++;
    const w0 = Math.floor(e.start / levels.winSec), w1 = Math.max(w0 + 1, Math.ceil(e.end / levels.winSec));
    let s = 0, c = 0;
    for (let w = w0; w < Math.min(levels.series.length, w1); w++) { s += 10 ** (levels.series[w] / 10); c++; }
    const lvl = c ? 10 * Math.log10(s / c + 1e-14) : -120;
    return {
      ...e,
      dominantHz: FREQS[best],
      lowHz: FREQS[a] / (F_MAX / F_MIN) ** (0.5 / ROWS),
      highHz: FREQS[b] * (F_MAX / F_MIN) ** (0.5 / ROWS),
      levelDb: lvl,
      amplitude: Math.max(0, Math.min(1, (lvl + 60) / 60)),
    };
  });
}

/**
 * Broadband noise floor per spectrogram frame: total energy minus the energy inside the frequency
 * bands of detections active at that frame. Returned in dB, lightly smoothed (~0.5 s).
 */
export function noiseFloor(dsp, events) {
  const { spec } = dsp;
  const out = new Float32Array(spec.frames);
  const pow = new Float64Array(ROWS);
  for (let f = 0; f < spec.frames; f++) {
    const t = spec.firstSec + f * spec.hopSec;
    for (let r = 0; r < ROWS; r++) pow[r] = 10 ** (cellDb(spec.data[f * ROWS + r]) / 10);
    let total = 0;
    for (let r = 0; r < ROWS; r++) total += pow[r];
    for (const e of events) {
      if (t < e.start || t > e.end || e.lowHz == null) continue;
      for (let r = rowOf(e.lowHz); r <= rowOf(e.highHz); r++) { total -= pow[r]; pow[r] = 0; }
    }
    out[f] = 10 * Math.log10(Math.max(total, 1e-14) / ROWS);
  }
  const k = Math.max(1, Math.round(0.25 / spec.hopSec));
  const sm = new Float32Array(out.length);
  for (let f = 0; f < out.length; f++) {
    let s = 0, c = 0;
    for (let j = Math.max(0, f - k); j <= Math.min(out.length - 1, f + k); j++) { s += out[j]; c++; }
    sm[f] = s / c;
  }
  return sm;
}

// Merge chunk results into one time-sorted frame table.
export function mergeFrames(chunks) {
  const all = [];
  for (const ch of chunks) for (let i = 0; i < ch.times.length; i++) all.push([ch.times[i], ch, i]);
  all.sort((a, b) => a[0] - b[0]);
  const C = LABELS.length;
  const times = new Float32Array(all.length);
  const scores = new Float32Array(all.length * C);
  all.forEach(([t, ch, i], k) => { times[k] = t; scores.set(ch.scores.subarray(i * C, (i + 1) * C), k * C); });
  return { times, scores };
}

export const fmtTime = (s) => {
  const m = Math.floor(s / 60), r = Math.floor(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
};
export const fmtHz = (hz) => (hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1)} kHz` : `${Math.round(hz)} Hz`);
export const fmtBand = (lo, hi) => {
  const k = (v) => (v >= 1000 ? (v / 1000).toFixed(1) : String(Math.round(v)));
  const unit = hi >= 1000 ? (lo >= 1000 ? ' kHz' : '') : ' Hz';
  if (hi >= 1000 && lo < 1000) return `${Math.round(lo)} Hz–${k(hi)} kHz`;
  return `${k(lo)}–${k(hi)}${unit}`;
};
