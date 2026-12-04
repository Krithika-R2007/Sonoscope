// Deterministic plain-language notes. Each sentence comes from a rule that fires on measured facts.
import { CATS } from './categories.js';
import { fmtTime } from './events.js';
import { OCTAVES, octaveEdges } from './dsp.js';

const by = (events, cat) => events.filter((e) => e.category === cat);
const span = (list) => [Math.min(...list.map((e) => e.start)), Math.max(...list.map((e) => e.end))];
const total = (list) => list.reduce((s, e) => s + (e.end - e.start), 0);
const words = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten'];
const count = (n) => (n <= 10 ? words[n] : String(n));
const kHz = (hz) => (hz >= 1000 ? `${(hz / 1000).toFixed(hz >= 10000 ? 0 : 1).replace(/\.0$/, '')} kHz` : `${Math.round(hz)} Hz`);
const pct = (arr, q) => { const a = [...arr].sort((x, y) => x - y); return a[Math.min(a.length - 1, Math.floor(q * a.length))]; };

function when(list, dur) {
  const [a, b] = span(list);
  if (list.length >= 3 && a < dur * 0.2 && b > dur * 0.8) return 'throughout the recording';
  if (list.length === 1) return `from ${fmtTime(a)} to ${fmtTime(b)}`;
  return `in ${count(list.length).toLowerCase()} separate events between ${fmtTime(a)} and ${fmtTime(b)}`;
}

export const REPORT_RULES = [
  {
    condition: ({ events, silent }) => silent,
    template: () => 'The recording is close to silent; measurements below describe a very low signal.',
  },
  {
    condition: ({ events, classified }) => classified && events.length === 0,
    template: () => 'No sound events were identified above the confidence threshold.',
  },
  {
    condition: ({ events }) => by(events, 'bird').length > 0,
    template: ({ events, duration }) => {
      const b = by(events, 'bird');
      const lo = pct(b.map((e) => e.lowHz ?? e.dominantHz ?? 2000), 0.1), hi = pct(b.map((e) => e.highHz ?? e.dominantHz ?? 8000), 0.9);
      return `Bird vocalizations were detected ${when(b, duration)}, concentrated in the ${kHz(lo)}–${kHz(hi)} band.`;
    },
  },
  {
    condition: ({ events }) => by(events, 'bird').length > 0 && !events.some((e) => e.category === 'machinery'),
    template: () => 'Bird vocalizations were detected; no continuous machinery was identified.',
  },
  {
    condition: ({ events }) => by(events, 'insect').length > 0,
    template: ({ events, duration }) => `Insect activity was present ${when(by(events, 'insect'), duration)}.`,
  },
  {
    condition: ({ events }) => by(events, 'amphibian').length > 0,
    template: ({ events, duration }) => `Frog or toad calls were detected ${when(by(events, 'amphibian'), duration)}.`,
  },
  {
    condition: ({ events }) => by(events, 'human').length > 0,
    template: ({ events }) => {
      const h = by(events, 'human');
      const low = h.filter((e) => (e.dominantHz ?? 1000) < 500).length;
      const n = count(h.length);
      return `${n} human-generated sound event${h.length === 1 ? ' was' : 's were'} identified${low ? `, ${low === h.length ? (h.length === 1 ? 'below' : 'all below') : `${count(low).toLowerCase()} of them below`} 500 Hz` : ''}.`;
    },
  },
  {
    condition: ({ events }) => events.some((e) => e.category === 'human' && /speech|conversation|narration|child speech|whisper|shout/i.test(e.label)),
    template: () => 'Speech was detected. The recording may contain identifiable voices.',
  },
  {
    condition: ({ events }) => by(events, 'machinery').some((e) => e.end - e.start >= 10),
    template: ({ events }) => {
      const long = by(events, 'machinery').filter((e) => e.end - e.start >= 10);
      return long.map((e) => `Continuous machinery (${e.label.toLowerCase()}) was detected from ${fmtTime(e.start)} to ${fmtTime(e.end)}.`).join(' ');
    },
  },
  {
    condition: ({ events }) => by(events, 'machinery').length > 0 && !by(events, 'machinery').some((e) => e.end - e.start >= 10),
    template: ({ events }) => `${count(by(events, 'machinery').length)} short machinery event${by(events, 'machinery').length === 1 ? ' was' : 's were'} detected.`,
  },
  {
    condition: ({ events }) => by(events, 'vehicle').length > 0,
    template: ({ events }) => {
      const v = by(events, 'vehicle');
      return `Vehicle sound was detected in ${count(v.length).toLowerCase()} event${v.length === 1 ? '' : 's'}, ${Math.round(total(v))} seconds in total.`;
    },
  },
  {
    condition: ({ events }) => by(events, 'weather').length > 0,
    template: ({ events, duration }) => {
      const w = by(events, 'weather');
      const labels = [...new Set(w.map((e) => e.label.toLowerCase()))].slice(0, 2).join(' and ');
      return `Weather sound (${labels}) was present ${when(w, duration)}.`;
    },
  },
  {
    condition: ({ events }) => by(events, 'water').length > 0,
    template: ({ events, duration }) => {
      const w = by(events, 'water');
      const labels = [...new Set(w.map((e) => e.label.toLowerCase()))].slice(0, 2).join(' and ');
      return `Water sound (${labels}) was present ${when(w, duration)}.`;
    },
  },
  {
    condition: ({ indices }) => indices && indices.ndsi > 0.5,
    template: ({ indices }) => `Energy between 2 and 8 kHz exceeded energy between 0.2 and 2 kHz (NDSI ${indices.ndsi.toFixed(2)}).`,
  },
  {
    condition: ({ indices }) => indices && indices.ndsi < -0.5,
    template: ({ indices }) => `Energy between 0.2 and 2 kHz exceeded energy between 2 and 8 kHz (NDSI ${indices.ndsi.toFixed(2)}).`,
  },
  {
    condition: ({ bandShare }) => bandShare && bandShare.length > 0,
    template: ({ bandShare }) => {
      const i = bandShare.indexOf(Math.max(...bandShare));
      const [a, b] = octaveEdges(OCTAVES[i]);
      return `Most of the recorded energy (${Math.round(bandShare[i] * 100)}%) fell in the ${kHz(a)}–${kHz(b)} octave band.`;
    },
  },
  {
    condition: ({ noiseMedianDb }) => noiseMedianDb != null && noiseMedianDb > -60,
    template: ({ noiseMedianDb }) => `A broadband background was present outside the detected events, at a median of ${Math.round(noiseMedianDb)} dBFS per frequency row.`,
  },
];

export function patternNotes(facts) {
  const out = [];
  for (const r of REPORT_RULES) {
    try { if (r.condition(facts)) out.push(r.template(facts)); } catch { /* rule could not evaluate on partial data */ }
  }
  return [...new Set(out)];
}

export const CANNOT_TELL = [
  'Levels are relative (dBFS), not calibrated dB SPL. A phone microphone cannot measure absolute sound pressure.',
  'A single recording is a sample of one moment. It is not a biodiversity survey.',
  'Acoustic indices are indirect indicators. More sound does not mean more species.',
  'Identification is probabilistic. See the confidence scores, and verify by ear or with an expert where it matters.',
  'Recording conditions (equipment, distance, wind, time of day) affect every measurement.',
  'Species are not identified in this build. Bird detections are sound classes, such as "Chirp, tweet", not species.',
];

// ---------- comparison ----------
export const coverage = (events, cat, dur) => Math.min(1, total(by(events, cat)) / Math.max(dur, 1e-6));
const delta = (l, r) => (r - l) / (r + l + 1e-9);

export function compareNotes(L, R) {
  const s = [];
  const bird = delta(coverage(L.events, 'bird', L.duration), coverage(R.events, 'bird', R.duration));
  if (bird < -0.3) s.push('Bird activity is lower in the second recording.');
  if (bird > 0.3) s.push('Bird activity is higher in the second recording.');
  const lowE = (a) => a.bands.energy.slice(0, 3).reduce((x, arr) => x + arr.reduce((p, v) => p + v, 0) / Math.max(1, arr.length), 0);
  const anthro = delta(lowE(L) + coverage(L.events, 'human', L.duration), lowE(R) + coverage(R.events, 'human', R.duration));
  if (anthro > 0.3) s.push('Human-generated sound below 500 Hz is higher in the second recording.');
  if (anthro < -0.3) s.push('Human-generated sound below 500 Hz is lower in the second recording.');
  const mach = delta(coverage(L.events, 'machinery', L.duration) + coverage(L.events, 'vehicle', L.duration),
    coverage(R.events, 'machinery', R.duration) + coverage(R.events, 'vehicle', R.duration));
  if (mach > 0.3) s.push('Machinery and vehicle sound occupy more of the second recording.');
  if (mach < -0.3) s.push('Machinery and vehicle sound occupy less of the second recording.');
  if (s.length === 0) s.push('The two recordings show no large difference in bird, human or machinery activity.');
  s.push('Further recordings and field observation are needed to establish the cause.');
  return s;
}

export function comparisonWarnings(L, R) {
  const w = [];
  if (L.sampleRate !== R.sampleRate) w.push(`sample rates differ (${L.sampleRate} Hz and ${R.sampleRate} Hz)`);
  const ratio = Math.max(L.duration, R.duration) / Math.max(1e-6, Math.min(L.duration, R.duration));
  if (ratio > 2) w.push(`durations differ by more than 2× (${Math.round(L.duration)} s and ${Math.round(R.duration)} s)`);
  if (L.recordedAt && R.recordedAt) {
    const h = (d) => new Date(d).getHours() + new Date(d).getMinutes() / 60;
    let diff = Math.abs(h(L.recordedAt) - h(R.recordedAt));
    diff = Math.min(diff, 24 - diff);
    if (diff > 3) w.push('they were made at different times of day');
  }
  if (L.environment && R.environment && L.environment !== R.environment) w.push(`environments differ (${L.environment} and ${R.environment})`);
  return w;
}

export const catName = (c) => CATS[c].name;
