import { analyzeSignal } from '../lib/dsp.js';

self.onmessage = (e) => {
  const { samples, rate } = e.data;
  try {
    const r = analyzeSignal(samples, rate, (p) => self.postMessage({ type: 'progress', value: p }));
    const transfer = [r.spec.data.buffer, r.waveform.buffer, r.levels.series.buffer, ...r.bands.energy.map((a) => a.buffer)];
    self.postMessage({ type: 'done', result: r }, transfer);
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err?.message || err) });
  }
};
