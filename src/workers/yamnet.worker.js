// YAMNet (TensorFlow.js) in a worker. Loads from IndexedDB when cached, otherwise from TF Hub.
import * as tf from '@tensorflow/tfjs';

const HUB = 'https://tfhub.dev/google/tfjs-model/yamnet/tfjs/1';
const CACHE = 'indexeddb://sonoscope-yamnet-v1';
const FRAME_HOP = 0.48;
let model = null;

async function pickBackend() {
  try { if (await tf.setBackend('webgl')) { await tf.ready(); return 'webgl'; } } catch { /* fall through */ }
  await tf.setBackend('cpu');
  await tf.ready();
  return 'cpu';
}

// The first inference compiles GPU shaders and can take many seconds; pay it once, up front.
async function warmUp() {
  const t0 = performance.now();
  const x = tf.zeros([15680]);
  const out = model.predict(x);
  await (Array.isArray(out) ? out[0] : out).data();
  tf.dispose([x, out]);
  return performance.now() - t0;
}

async function load({ warm = false } = {}) {
  const backend = await pickBackend();
  let source = 'cache';
  try {
    model = await tf.loadGraphModel(CACHE);
  } catch {
    model = await tf.loadGraphModel(HUB, {
      fromTFHub: true,
      onProgress: (p) => self.postMessage({ type: 'download', value: p }),
    });
    try { await model.save(CACHE); } catch { /* storage full or unavailable: fetch again next time */ }
    source = 'network';
  }
  // Only live listening warms up; batch analysis pays the cost on its first chunk.
  if (!warm) return { source, backend };
  self.postMessage({ type: 'warming' });
  const warmMs = await warmUp();
  return { source, backend, warmMs };
}

async function run({ id, samples, offset, keepFrom, keepTo }) {
  const input = tf.tensor1d(samples);
  const out = model.predict(input);
  const scoresT = Array.isArray(out) ? out[0] : out;
  const [n, c] = scoresT.shape;
  const data = await scoresT.data();
  tf.dispose([input, out]);
  const times = [];
  const kept = [];
  for (let i = 0; i < n; i++) {
    const start = offset + i * FRAME_HOP;
    const centre = start + FRAME_HOP;
    if (centre < keepFrom || centre >= keepTo) continue;
    times.push(start);
    kept.push(data.subarray(i * c, (i + 1) * c));
  }
  const scores = new Float32Array(kept.length * c);
  kept.forEach((row, i) => scores.set(row, i * c));
  const t = Float32Array.from(times);
  self.postMessage({ type: 'chunk', id, times: t, scores, classes: c }, [t.buffer, scores.buffer]);
}

// Streaming path for live listening: one 0.96 s window in, one frame of 521 scores out, with timing.
async function stream({ id, samples, offset }) {
  const t0 = performance.now();
  const input = tf.tensor1d(samples);
  const out = model.predict(input);
  const scoresT = Array.isArray(out) ? out[0] : out;
  const c = scoresT.shape[1];
  const data = await scoresT.data();
  tf.dispose([input, out]);
  const scores = data.slice(0, c);
  self.postMessage({ type: 'frame', id, t: offset, scores, ms: performance.now() - t0, backend: tf.getBackend() }, [scores.buffer]);
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    if (msg.type === 'load') self.postMessage({ type: 'loaded', ...(await load(msg)) });
    else if (msg.type === 'stream') await stream(msg);
    else if (msg.type === 'run') await run(msg);
  } catch (err) {
    self.postMessage({ type: 'error', id: msg.id, message: String(err?.message || err) });
  }
};
