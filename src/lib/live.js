// Microphone capture for live listening: an AudioWorklet tap feeding two rolling buffers
// (32 kHz for spectra and saving, 16 kHz for the classifier). Nothing is stored unless saved.
import { SPEC_RATE, MODEL_RATE } from './audio.js';

export const WINDOW_SEC = 30;

// Fixed-capacity ring of samples with an absolute sample counter.
export class Ring {
  constructor(capacity) { this.buf = new Float32Array(capacity); this.total = 0; }
  push(x) {
    const cap = this.buf.length;
    for (let i = 0; i < x.length; i++) this.buf[(this.total + i) % cap] = x[i];
    this.total += x.length;
  }
  // The most recent n samples, oldest first.
  latest(n) {
    const cap = this.buf.length;
    n = Math.min(n, this.total, cap);
    const out = new Float32Array(n);
    const start = this.total - n;
    for (let i = 0; i < n; i++) out[i] = this.buf[(start + i) % cap];
    return out;
  }
  // Samples between absolute indices [a, b).
  range(a, b) {
    const cap = this.buf.length;
    a = Math.max(a, this.total - cap, 0); b = Math.min(b, this.total);
    const out = new Float32Array(Math.max(0, b - a));
    for (let i = 0; i < out.length; i++) out[i] = this.buf[(a + i) % cap];
    return out;
  }
}

// Streaming resampler: two RBJ low-pass biquads before linear interpolation when downsampling.
export class Resampler {
  constructor(from, to) {
    this.from = from; this.to = to; this.step = from / to; this.pos = 0; this.prev = 0;
    this.down = to < from;
    if (this.down) {
      const fc = 0.45 * to, w = (2 * Math.PI * fc) / from, q = Math.SQRT1_2;
      const a = Math.sin(w) / (2 * q), cw = Math.cos(w), a0 = 1 + a;
      this.k = { b0: (1 - cw) / 2 / a0, b1: (1 - cw) / a0, b2: (1 - cw) / 2 / a0, a1: (-2 * cw) / a0, a2: (1 - a) / a0 };
      this.s = [[0, 0, 0, 0], [0, 0, 0, 0]];
    }
  }
  filter(x) {
    const { b0, b1, b2, a1, a2 } = this.k;
    const y = Float32Array.from(x);
    for (const s of this.s) {
      for (let i = 0; i < y.length; i++) {
        const v = b0 * y[i] + b1 * s[0] + b2 * s[1] - a1 * s[2] - a2 * s[3];
        s[1] = s[0]; s[0] = y[i]; s[3] = s[2]; s[2] = v; y[i] = v;
      }
    }
    return y;
  }
  process(input) {
    if (this.from === this.to) return input.slice();
    const x = this.down ? this.filter(input) : input;
    const out = [];
    // pos is measured from the sample before x[0] (this.prev)
    while (this.pos < x.length) {
      const i = Math.floor(this.pos), f = this.pos - i;
      const a = i === 0 ? this.prev : x[i - 1], b = x[i];
      out.push(a + (b - a) * f);
      this.pos += this.step;
    }
    this.pos -= x.length;
    this.prev = x[x.length - 1];
    return Float32Array.from(out);
  }
}

const WORKLET = `
class Tap extends AudioWorkletProcessor {
  constructor() { super(); this.buf = new Float32Array(2048); this.n = 0; }
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) for (let i = 0; i < ch.length; i++) {
      this.buf[this.n++] = ch[i];
      if (this.n === this.buf.length) { this.port.postMessage(this.buf, [this.buf.buffer]); this.buf = new Float32Array(2048); this.n = 0; }
    }
    return true;
  }
}
registerProcessor('sonoscope-tap', Tap);
`;

// Software gain for the classifier and spectra. The browser's own gain control is off (it pumps and
// colours environmental sound), so quiet microphones are lifted here instead, towards a -6 dBFS peak,
// following the loudest moment of the last few seconds. Capped so silence is not turned into noise.
// A long memory keeps the gain from rising in short pauses and turning background hiss into "sounds".
export const MAX_GAIN_DB = 36;
const TARGET_PEAK = 0.5;
const PEAK_MEMORY_MS = 20000;

export const dbfs = (x) => (x > 0 ? 20 * Math.log10(x) : -Infinity);

export async function listInputs() {
  try {
    return (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audioinput');
  } catch { return []; }
}

/**
 * Opens the microphone. Returns { ctx, rate, ring32, ring16, now(), stop(), setPaused(), level(), gain() }.
 * now() is seconds of audio captured, interpolated with the audio clock for smooth drawing.
 */
export async function openMic(deviceId) {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: {
      echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1,
      ...(deviceId ? { deviceId: { exact: deviceId } } : {}),
    },
  });
  const track = stream.getAudioTracks()[0];
  const AC = window.AudioContext || window.webkitAudioContext;
  let ctx, src;
  try {
    ctx = new AC({ sampleRate: SPEC_RATE });
    src = ctx.createMediaStreamSource(stream);
  } catch {
    // Some browsers cannot connect a microphone to a context at a different rate.
    try { ctx?.close(); } catch { /* ignore */ }
    ctx = new AC();
    src = ctx.createMediaStreamSource(stream);
  }
  const rate = ctx.sampleRate;
  const ring32 = new Ring(SPEC_RATE * (WINDOW_SEC + 2));
  const ring16 = new Ring(MODEL_RATE * 4);
  const r32 = new Resampler(rate, SPEC_RATE);
  const r16 = new Resampler(rate, MODEL_RATE);
  let paused = false;
  let lastChunkAt = performance.now();
  let chunks = 0;
  const meter = { rms: 0, peak: 0 };
  const peaks = []; // [time, peak] of recent chunks, for the software gain

  const onChunk = (x) => {
    let s = 0, pk = 0;
    for (let i = 0; i < x.length; i++) { const v = Math.abs(x[i]); s += x[i] * x[i]; if (v > pk) pk = v; }
    meter.rms = Math.sqrt(s / x.length);
    meter.peak = pk;
    chunks++;
    lastChunkAt = performance.now();
    peaks.push([lastChunkAt, pk]);
    while (peaks.length && peaks[0][0] < lastChunkAt - PEAK_MEMORY_MS) peaks.shift();
    if (paused) return;
    ring32.push(r32.process(x));
    ring16.push(r16.process(x));
  };

  let tap;
  const mute = ctx.createGain();
  mute.gain.value = 0;
  if (ctx.audioWorklet && window.AudioWorkletNode) {
    const url = URL.createObjectURL(new Blob([WORKLET], { type: 'application/javascript' }));
    await ctx.audioWorklet.addModule(url);
    URL.revokeObjectURL(url);
    tap = new AudioWorkletNode(ctx, 'sonoscope-tap', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit' });
    tap.port.onmessage = (e) => onChunk(e.data);
  } else {
    tap = ctx.createScriptProcessor(4096, 1, 1);
    tap.onaudioprocess = (e) => onChunk(e.inputBuffer.getChannelData(0));
  }
  src.connect(tap).connect(mute).connect(ctx.destination);
  if (ctx.state === 'suspended') await ctx.resume();

  const settings = track?.getSettings?.() || {};
  return {
    ctx, rate, ring32, ring16,
    deviceId: settings.deviceId || deviceId || '',
    deviceLabel: track?.label || 'Default microphone',
    trackState: () => (track ? `${track.readyState}${track.muted ? ', muted by the system' : ''}` : 'none'),
    // Current input level, for the meter and the diagnostics.
    level: () => ({ rms: meter.rms, peak: meter.peak, chunks, msSinceChunk: performance.now() - lastChunkAt, state: ctx.state, muted: !!track?.muted }),
    // Linear gain applied before classification and spectra.
    gain() {
      const pk = peaks.reduce((m, [, p]) => Math.max(m, p), 0);
      const max = 10 ** (MAX_GAIN_DB / 20);
      return pk > 0 ? Math.max(1, Math.min(max, TARGET_PEAK / pk)) : max;
    },
    resume: () => ctx.resume(),
    now() {
      const base = ring32.total / SPEC_RATE;
      return paused ? base : base + Math.min(0.15, (performance.now() - lastChunkAt) / 1000);
    },
    setPaused(p) { paused = p; },
    get paused() { return paused; },
    stop() {
      try { src.disconnect(); tap.disconnect(); } catch { /* ignore */ }
      stream.getTracks().forEach((t) => t.stop());
      ctx.close().catch(() => {});
    },
    // Plays a slice of the captured audio (absolute seconds), Hann fades at both ends.
    play(t0, t1, onEnd) {
      const x = ring32.range(Math.floor(t0 * SPEC_RATE), Math.floor(t1 * SPEC_RATE));
      if (!x.length) { onEnd?.(); return; }
      const buf = ctx.createBuffer(1, x.length, SPEC_RATE);
      buf.copyToChannel(x, 0);
      const node = ctx.createBufferSource();
      node.buffer = buf;
      const g = ctx.createGain();
      const len = x.length / SPEC_RATE, f = Math.min(0.2, len / 2), now = ctx.currentTime;
      const curve = (up) => Float32Array.from({ length: 32 }, (_, i) => { const v = 0.5 - 0.5 * Math.cos((Math.PI * i) / 31); return up ? v : 1 - v; });
      g.gain.setValueAtTime(0, now);
      g.gain.setValueCurveAtTime(curve(true), now, f);
      g.gain.setValueCurveAtTime(curve(false), now + len - f, f);
      node.connect(g).connect(ctx.destination);
      node.onended = () => onEnd?.();
      node.start();
    },
  };
}
