// Combines DSP and classifier results into one analysis object.
import { buildEvents, placeEvents, noiseFloor, inferEnvironment } from './events.js';
import { patternNotes } from './rules.js';

export function assemble(meta, dsp, frames, { classified = false } = {}) {
  let events = frames ? buildEvents(frames) : [];
  if (dsp) events = placeEvents(events, dsp);
  const inferred = frames ? inferEnvironment(frames) : null;
  const noise = dsp ? { db: noiseFloor(dsp, events), hop: dsp.spec.hopSec, first: dsp.spec.firstSec } : null;
  let noiseMedianDb = null;
  if (noise) {
    const s = Array.from(noise.db).sort((a, b) => a - b);
    noiseMedianDb = s[s.length >> 1];
  }
  const m = { ...meta, inferredEnvironment: inferred };
  const notes = dsp ? patternNotes({
    events, duration: meta.duration, indices: dsp.indices, bandShare: dsp.bands.share,
    silent: meta.silent, classified, noiseMedianDb,
  }) : [];
  return { meta: m, dsp, events, noise, notes };
}
