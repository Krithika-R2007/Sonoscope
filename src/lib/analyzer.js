// Runs the analysis pipeline in Web Workers and reports progress as results arrive.
import { MODEL_RATE, SPEC_RATE } from './audio.js';
import { mergeFrames } from './events.js';

export const CHUNK_SEC = 30;
export const OVERLAP_SEC = 1;

export function planChunks(duration) {
  const n = Math.max(1, Math.ceil(duration / CHUNK_SEC));
  return Array.from({ length: n }, (_, i) => {
    const own0 = i * CHUNK_SEC, own1 = Math.min(duration, (i + 1) * CHUNK_SEC);
    return {
      id: i,
      from: Math.max(0, own0 - OVERLAP_SEC),
      to: Math.min(duration, own1 + OVERLAP_SEC),
      keepFrom: own0,
      keepTo: i === n - 1 ? Infinity : own1,
    };
  });
}

export const poolSize = (chunks) => {
  if (chunks <= 1) return 1;
  const cores = navigator.hardwareConcurrency || 4;
  return Math.min(chunks, Math.max(2, Math.min(4, Math.floor(cores / 2))));
};

/**
 * pre: output of preprocess(). h: callbacks
 *   stage(key, { state: 'queued'|'running'|'done'|'error'|'skipped', progress, note })
 *   dsp(result)       spectral features and indices
 *   frames(merged)    YAMNet frames so far, time-sorted
 *   done()
 */
export function runAnalysis(pre, h) {
  let cancelled = false;
  const workers = [];
  const stage = (k, s) => { if (!cancelled) h.stage(k, s); };

  stage('features', { state: 'running', progress: 0 });
  stage('species', { state: 'skipped' });
  stage('environment', { state: 'queued', progress: 0 });
  stage('indices', { state: 'queued', progress: 0 });

  let dspDone = false, envDone = false;
  const finish = () => { if (dspDone && envDone && !cancelled) h.done(); };

  // Feature extraction and indices.
  const dsp = new Worker(new URL('../workers/dsp.worker.js', import.meta.url), { type: 'module' });
  workers.push(dsp);
  dsp.onmessage = (e) => {
    const m = e.data;
    if (m.type === 'progress') stage('features', { state: 'running', progress: m.value });
    else if (m.type === 'done') {
      stage('features', { state: 'done', progress: 1 });
      stage('indices', { state: 'done', progress: 1 });
      if (!cancelled) h.dsp(m.result);
      dspDone = true; dsp.terminate(); finish();
    } else if (m.type === 'error') {
      stage('features', { state: 'error', note: m.message });
      stage('indices', { state: 'error', note: 'needs feature extraction' });
      dspDone = true; finish();
    }
  };
  const x32 = pre.mono32.slice();
  dsp.postMessage({ samples: x32, rate: SPEC_RATE }, [x32.buffer]);

  // Environmental classification with YAMNet, chunked across a small worker pool.
  const chunks = planChunks(pre.duration);
  const size = poolSize(chunks.length);
  const results = [];
  const queue = [...chunks];
  let completed = 0;
  let failed = false;

  const fail = (msg) => {
    if (failed) return;
    failed = true;
    stage('environment', { state: 'error', note: msg });
    workers.forEach((w) => w !== dsp && w.terminate());
    envDone = true; finish();
  };

  const feed = (w) => {
    const c = queue.shift();
    if (!c) return;
    const a = Math.floor(c.from * MODEL_RATE), b = Math.floor(c.to * MODEL_RATE);
    let samples = pre.mono16.slice(a, b);
    if (samples.length < MODEL_RATE) { const p = new Float32Array(MODEL_RATE); p.set(samples); samples = p; }
    w.postMessage({ type: 'run', id: c.id, samples, offset: c.from, keepFrom: c.keepFrom, keepTo: c.keepTo }, [samples.buffer]);
  };

  const spawn = (first) => new Promise((resolve) => {
    const w = new Worker(new URL('../workers/yamnet.worker.js', import.meta.url), { type: 'module' });
    workers.push(w);
    w.onmessage = (e) => {
      const m = e.data;
      if (cancelled) return;
      if (m.type === 'download' && first) {
        stage('environment', { state: 'running', progress: 0, note: `Fetching the listening model (one-time, about 15 MB): ${Math.round(m.value * 100)}%`, download: m.value });
      } else if (m.type === 'loaded') {
        if (first) h.model?.(m);
        stage('environment', { state: 'running', progress: completed / chunks.length, note: m.backend === 'cpu' ? 'Running on the CPU (slower)' : '' });
        resolve(w);
        feed(w);
      } else if (m.type === 'chunk') {
        results.push({ times: m.times, scores: m.scores });
        completed++;
        h.frames(mergeFrames(results));
        stage('environment', { state: completed === chunks.length ? 'done' : 'running', progress: completed / chunks.length });
        if (completed === chunks.length) { envDone = true; workers.forEach((x) => x !== dsp && x.terminate()); finish(); }
        else feed(w);
      } else if (m.type === 'error') {
        fail(/fetch|network|load/i.test(m.message)
          ? `The listening model could not be fetched. Check the connection; it is stored on this device after the first download. (${m.message})`
          : m.message);
        resolve(null);
      }
    };
    w.onerror = (ev) => { fail(ev.message || 'The classifier worker stopped.'); resolve(null); };
    w.postMessage({ type: 'load' });
  });

  stage('environment', { state: 'running', progress: 0, note: 'Loading the listening model' });
  spawn(true).then((w) => {
    if (!w || cancelled) return;
    for (let i = 1; i < size; i++) spawn(false);
  });

  return {
    cancel() { cancelled = true; workers.forEach((w) => w.terminate()); },
    chunks: chunks.length,
    pool: size,
  };
}
