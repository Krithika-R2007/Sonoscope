// Reading and preparing audio. Everything here runs in the browser; nothing is uploaded.

export const ACCEPT = '.wav,.mp3,.flac,.ogg,.oga,.opus,.m4a,.mp4,.aac,.webm,audio/*';
export const MODEL_RATE = 16000; // YAMNet input rate
export const SPEC_RATE = 32000; // spectral analysis rate (frequency axis up to 16 kHz)
export const MAX_SECONDS = 30 * 60;
export const CHUNK_NOTE_SECONDS = 5 * 60;

export class AudioError extends Error {
  constructor(reason) { super(reason); this.reason = reason; }
}

const hex = (b) => Array.from(b.slice(0, 4), (x) => x.toString(16).padStart(2, '0')).join(' ');

// Magic-byte check on the first bytes of the file.
export function sniff(bytes) {
  const b = new Uint8Array(bytes);
  const s = (o, t) => [...t].every((c, i) => b[o + i] === c.charCodeAt(0));
  if (s(0, 'RIFF') && s(8, 'WAVE')) return 'WAV';
  if (s(0, 'ID3')) return 'MP3';
  if (b[0] === 0xff && (b[1] & 0xe0) === 0xe0) return (b[1] & 0x06) === 0 ? 'AAC' : 'MP3';
  if (s(0, 'fLaC')) return 'FLAC';
  if (s(0, 'OggS')) return 'OGG';
  if (s(4, 'ftyp')) return 'M4A';
  if (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3) return 'WebM';
  return null;
}

// The browser resamples while decoding, so read the original rate from the header where we can.
const MP3_RATES = { 3: [44100, 48000, 32000], 2: [22050, 24000, 16000], 0: [11025, 12000, 8000] };
export function headerRate(buf, kind) {
  const b = new Uint8Array(buf), v = new DataView(buf);
  const find = (t, from = 0, to = b.length) => {
    outer: for (let i = from; i < Math.min(to, b.length - t.length); i++) {
      for (let k = 0; k < t.length; k++) if (b[i + k] !== t.charCodeAt(k)) continue outer;
      return i;
    }
    return -1;
  };
  try {
    if (kind === 'WAV') { const i = find('fmt '); return i >= 0 ? v.getUint32(i + 12, true) : null; }
    if (kind === 'FLAC') return (b[18] << 12) | (b[19] << 4) | (b[20] >> 4);
    if (kind === 'OGG') {
      const vb = find('\x01vorbis', 0, 4096);
      if (vb >= 0) return v.getUint32(vb + 12, true);
      const op = find('OpusHead', 0, 4096);
      if (op >= 0) return v.getUint32(op + 12, true) || 48000;
    }
    if (kind === 'MP3') {
      let i = 0;
      if (b[0] === 0x49 && b[1] === 0x44 && b[2] === 0x33) i = 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]);
      for (; i < Math.min(b.length - 4, i + 65536); i++) {
        if (b[i] === 0xff && (b[i + 1] & 0xe0) === 0xe0) {
          const ver = (b[i + 1] >> 3) & 3, idx = (b[i + 2] >> 2) & 3;
          if (ver !== 1 && idx !== 3) return MP3_RATES[ver][idx];
        }
      }
    }
  } catch { /* unreadable header */ }
  return null;
}

export async function validateFile(file) {
  if (!file || !file.size) throw new AudioError('The file is empty.');
  const head = await file.slice(0, 16).arrayBuffer();
  const kind = sniff(head);
  if (!kind) {
    throw new AudioError(
      `This does not look like a WAV, MP3, FLAC, OGG or M4A recording. Its first bytes are ${hex(new Uint8Array(head)) || 'missing'}.`,
    );
  }
  return kind;
}

async function decode(arrayBuffer) {
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new Ctx(1, 1, 44100);
  try {
    return await ctx.decodeAudioData(arrayBuffer);
  } catch (e) {
    throw new AudioError(`The browser could not decode the audio (${e?.message || 'unsupported codec or damaged file'}).`);
  }
}

// Average channels to mono: sample[i] = (L[i] + R[i]) / 2
export function downmix(buf) {
  const n = buf.length, ch = buf.numberOfChannels;
  const out = new Float32Array(n);
  for (let c = 0; c < ch; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) out[i] += d[i];
  }
  if (ch > 1) for (let i = 0; i < n; i++) out[i] /= ch;
  return out;
}

// Resample by rendering through an OfflineAudioContext at the target rate.
export async function resample(mono, fromRate, toRate) {
  if (fromRate === toRate) return mono.slice();
  const len = Math.max(1, Math.ceil((mono.length * toRate) / fromRate));
  const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
  const ctx = new Ctx(1, len, toRate);
  const src = ctx.createBuffer(1, mono.length, fromRate);
  src.copyToChannel(mono, 0);
  const node = ctx.createBufferSource();
  node.buffer = src;
  node.connect(ctx.destination);
  node.start();
  const rendered = await ctx.startRendering();
  return rendered.getChannelData(0).slice();
}

export function peakOf(x) {
  let m = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]); if (a > m) m = a; }
  return m;
}

export function scale(x, k) { for (let i = 0; i < x.length; i++) x[i] *= k; return x; }

// RMS per 100 ms window.
export function rmsWindows(x, rate, win = 0.1) {
  const n = Math.max(1, Math.round(rate * win));
  const out = new Float32Array(Math.ceil(x.length / n));
  for (let w = 0; w < out.length; w++) {
    let s = 0, c = 0;
    for (let i = w * n; i < Math.min(x.length, (w + 1) * n); i++) { s += x[i] * x[i]; c++; }
    out[w] = Math.sqrt(s / Math.max(1, c));
  }
  return out;
}

const SILENT_RMS = 10 ** (-70 / 20);

// Decode, downmix, resample, normalize, check for silence. onStep(label, fraction).
export async function preprocess(file, onStep = () => {}) {
  onStep('Reading the file', 0.05);
  const kind = await validateFile(file);
  const bytes = await file.arrayBuffer(); // detached by decodeAudioData below
  const originalRate = headerRate(bytes.slice(0, 131072), kind);
  onStep('Decoding', 0.15);
  const buffer = await decode(bytes);
  const duration = buffer.duration;
  if (!duration || !buffer.length) throw new AudioError('The recording has no audio samples.');
  if (duration > MAX_SECONDS) throw new AudioError(`The recording is ${Math.round(duration / 60)} minutes long. The limit is ${MAX_SECONDS / 60} minutes.`);
  onStep('Mixing channels to mono', 0.35);
  const mono = downmix(buffer);
  const peak = peakOf(mono);
  const silent = peak < SILENT_RMS || rmsWindows(mono, buffer.sampleRate).every((r) => r < SILENT_RMS);
  onStep(`Resampling to ${MODEL_RATE / 1000} kHz`, 0.5);
  const mono16 = await resample(mono, buffer.sampleRate, MODEL_RATE);
  onStep(`Resampling to ${SPEC_RATE / 1000} kHz`, 0.7);
  const mono32 = await resample(mono, buffer.sampleRate, SPEC_RATE);
  onStep('Normalizing', 0.9);
  // Peak normalization: scale by 1 / max|sample|.
  const k = peak > 0 ? 1 / peak : 1;
  scale(mono16, k);
  scale(mono32, k);
  onStep('Ready', 1);
  return {
    buffer, mono16, mono32, duration,
    sampleRate: originalRate || buffer.sampleRate, sampleRateKnown: !!originalRate, decodeRate: buffer.sampleRate,
    channels: buffer.numberOfChannels,
    peakDb: peak > 0 ? 20 * Math.log10(peak) : -Infinity,
    silent, kind,
  };
}

// Recording from the microphone. Returns a controller.
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
  });
  const ctx = new (window.AudioContext || window.webkitAudioContext)();
  const src = ctx.createMediaStreamSource(stream);
  const analyser = ctx.createAnalyser();
  analyser.fftSize = 2048;
  src.connect(analyser);
  // A suspended context would show a flat meter even though recording works.
  if (ctx.state === 'suspended') await ctx.resume().catch(() => {});
  const types = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  const mimeType = types.find((t) => window.MediaRecorder?.isTypeSupported?.(t)) || '';
  const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
  const parts = [];
  rec.ondataavailable = (e) => { if (e.data?.size) parts.push(e.data); };
  rec.start(500);
  const startedAt = Date.now();
  const cleanup = () => { stream.getTracks().forEach((t) => t.stop()); ctx.close().catch(() => {}); };
  return {
    analyser, startedAt,
    stop: () => new Promise((resolve) => {
      rec.onstop = () => { cleanup(); resolve(new Blob(parts, { type: rec.mimeType || mimeType || 'audio/webm' })); };
      rec.stop();
    }),
    cancel: () => { try { rec.stop(); } catch { /* ignore */ } cleanup(); },
  };
}

// 16-bit PCM WAV, used when a mono copy is needed.
export function encodeWav(samples, rate) {
  const buf = new ArrayBuffer(44 + samples.length * 2);
  const v = new DataView(buf);
  const w = (o, s) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, 'RIFF'); v.setUint32(4, 36 + samples.length * 2, true); w(8, 'WAVE');
  w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, 'data'); v.setUint32(40, samples.length * 2, true);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    v.setInt16(44 + i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buf], { type: 'audio/wav' });
}

export async function decodeBlob(blob) {
  return decode(await blob.arrayBuffer());
}
