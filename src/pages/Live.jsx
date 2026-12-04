import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Soundscape from '../components/Soundscape';
import Notebook from '../components/Notebook';
import { Stamp, CornerLink, Footer } from '../components/Chrome';
import { openMic, listInputs, dbfs, WINDOW_SEC } from '../lib/live';
import { assemble } from '../lib/assemble';
import { encodeWav, MODEL_RATE, SPEC_RATE } from '../lib/audio';
import { LABELS } from '../lib/categories';
import { setPending, useReducedMotion, useSettings } from '../lib/settings';

const WIN16 = Math.round(0.98 * MODEL_RATE); // one YAMNet window (0.96 s) plus a little margin
const C = LABELS.length;
const EDGE_FADE = 4; // seconds over which blooms fade as they leave the window

const ago = (s) => Math.max(0, Math.round(s));

// Apply the software input gain, clipping at full scale.
function amplify(x, g) {
  if (g === 1) return x;
  for (let i = 0; i < x.length; i++) x[i] = Math.max(-1, Math.min(1, x[i] * g));
  return x;
}

// Plain-language diagnosis of the microphone, from the meter and the audio engine.
function diagnose(lv, quietFor, silentFor) {
  if (!lv) return null;
  if (lv.state !== 'running') return { kind: 'suspended', text: 'The browser has paused the audio engine, so no sound is coming in.' };
  if (lv.chunks === 0 || lv.msSinceChunk > 2000) return { kind: 'nodata', text: 'No audio is reaching the page from the microphone.' };
  if (lv.muted) return { kind: 'muted', text: 'The system has muted this microphone.' };
  if (silentFor > 3000) {
    return {
      kind: 'silent',
      text: 'The microphone is sending pure silence. This usually means the system is blocking it, a mute switch or key is on, or the wrong input is selected.',
      help: 'On Windows: Settings › Privacy & security › Microphone, turn on “Microphone access” and “Let desktop apps access your microphone”. Then check the input device below, and the input level in Settings › System › Sound.',
    };
  }
  if (quietFor > 5000) return { kind: 'quiet', text: 'The input is very quiet. SONOSCOPE is lifting it, but moving closer or raising the input level in your sound settings will help.' };
  return null;
}

function Meter({ lv, gainDb }) {
  const rms = dbfs(lv?.rms || 0), peak = dbfs(lv?.peak || 0);
  const pos = (d) => `${Math.max(0, Math.min(100, ((Number.isFinite(d) ? d : -90) + 90) / 90 * 100))}%`;
  return (
    <div className="meter" role="meter" aria-label="Microphone input level" aria-valuemin={-90} aria-valuemax={0}
      aria-valuenow={Number.isFinite(rms) ? Math.round(rms) : -90}
      aria-valuetext={Number.isFinite(rms) ? `${Math.round(rms)} dBFS` : 'silence'}>
      <span className="meter-label hand">input</span>
      <span className="meter-bar"><i style={{ width: pos(rms) }} /><b style={{ left: pos(peak) }} /></span>
      <span className="meter-val">{Number.isFinite(rms) ? `${Math.round(rms)} dBFS` : 'silence'}</span>
      <span className="meter-gain small">gain +{Math.round(gainDb)} dB</span>
    </div>
  );
}

export default function Live() {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const settings = useSettings();
  const [phase, setPhase] = useState('intro'); // intro | opening | listening | denied | error
  const [error, setError] = useState('');
  const [model, setModel] = useState({ state: 'loading', progress: 0 });
  const [timing, setTiming] = useState({ cadence: 1, last: null, avg: null, backend: '' });
  const [live, setLive] = useState(null);
  const [paused, setPaused] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [hoverId, setHoverId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const [, setTick] = useState(0);

  const mic = useRef(null);
  const yam = useRef(null);
  const dsp = useRef(null);
  const frames = useRef([]); // { t (absolute s), scores }
  const dspState = useRef(null); // { result, bufStart }
  const liveRef = useRef(null);
  const firstSeen = useRef(new Map());
  const flags = useRef({ busyY: false, busyD: false, lastRun: 0, sentAt: 0, ms: [], ready: false, dspBufStart: 0 });
  const steppedNow = useRef(0);
  const quiet = useRef({});
  const [devices, setDevices] = useState([]);
  const [heard, setHeard] = useState(null);
  const timer = useRef(null);
  const cadence = useRef(1);

  const recompute = useCallback(() => {
    const m = mic.current;
    if (!m) return;
    const d = dspState.current;
    const now = m.now();
    const bufStart = d ? d.bufStart : Math.max(0, now - WINDOW_SEC);
    const duration = d ? d.result.duration : Math.min(WINDOW_SEC, now);
    const keep = frames.current.filter((f) => f.t >= bufStart - 0.96);
    const times = Float32Array.from(keep, (f) => f.t - bufStart);
    const scores = new Float32Array(keep.length * C);
    keep.forEach((f, i) => scores.set(f.scores, i * C));
    const a = assemble(
      { name: 'Live listening', duration: Math.max(duration, 1), sampleRate: SPEC_RATE, channels: 1, silent: false },
      d ? d.result : null, { times, scores }, { classified: true },
    );
    // Stable identities in absolute time, so blooms and selection survive the rolling window.
    a.events = a.events.map((e) => {
      const absStart = e.start + bufStart, absEnd = e.end + bufStart;
      const id = `${e.category}-${absStart.toFixed(1)}`;
      if (!firstSeen.current.has(id)) firstSeen.current.set(id, performance.now());
      return { ...e, id, absStart, absEnd };
    });
    a.bufStart = bufStart;
    liveRef.current = a;
    steppedNow.current = now;
    setLive(a);
  }, []);

  const tick = useCallback(() => {
    const m = mic.current, f = flags.current;
    if (!m || m.paused || f.playing) return;
    const now = performance.now();
    if (f.ready && !f.busyY && now - f.lastRun >= cadence.current * 1000 && m.ring16.total >= WIN16) {
      const samples = amplify(m.ring16.latest(WIN16), m.gain());
      const offset = m.ring16.total / MODEL_RATE - WIN16 / MODEL_RATE;
      f.busyY = true; f.lastRun = now;
      yam.current.postMessage({ type: 'stream', id: offset, samples, offset }, [samples.buffer]);
    }
    if (!f.busyD && now - f.sentAt >= cadence.current * 1000 && m.ring32.total > SPEC_RATE * 0.3) {
      const len = Math.min(WINDOW_SEC * SPEC_RATE, m.ring32.total);
      const x = amplify(m.ring32.latest(len), m.gain());
      f.busyD = true; f.sentAt = now;
      f.dspBufStart = (m.ring32.total - len) / SPEC_RATE;
      dsp.current.postMessage({ samples: x, rate: SPEC_RATE }, [x.buffer]);
    }
  }, []);

  const stopAll = useCallback(() => {
    clearInterval(timer.current);
    yam.current?.terminate(); dsp.current?.terminate();
    mic.current?.stop();
    yam.current = dsp.current = mic.current = null;
  }, []);
  useEffect(() => stopAll, [stopAll]);

  async function open() {
    setPhase('opening'); setError('');
    try {
      mic.current = await openMic();
      // If the browser kept the audio engine paused, resume it while we still have the click.
      if (mic.current.ctx.state !== 'running') await mic.current.resume().catch(() => {});
    } catch (e) {
      setPhase(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'denied' : 'error');
      setError(e?.message || String(e));
      return;
    }
    const y = new Worker(new URL('../workers/yamnet.worker.js', import.meta.url), { type: 'module' });
    yam.current = y;
    y.onmessage = (ev) => {
      const msg = ev.data;
      if (msg.type === 'download') setModel({ state: 'download', progress: msg.value });
      else if (msg.type === 'warming') setModel({ state: 'warming' });
      else if (msg.type === 'loaded') { flags.current.ready = true; setModel({ state: 'ready', backend: msg.backend }); }
      else if (msg.type === 'frame') {
        const f = flags.current;
        f.busyY = false;
        frames.current.push({ t: msg.t, scores: msg.scores });
        // What the classifier heard in the latest second, even below the reporting threshold.
        setHeard(Array.from(msg.scores, (s, i) => [i, s]).sort((p, q) => q[1] - p[1]).slice(0, 3)
          .map(([i, s]) => ({ label: LABELS[i], score: s })));
        const cutoff = (mic.current?.now() ?? msg.t) - WINDOW_SEC - 2;
        frames.current = frames.current.filter((x) => x.t >= cutoff);
        // Skip the first timing: it can still include one-off GPU set-up.
        f.seen = (f.seen || 0) + 1;
        if (f.seen === 2) f.ms = [];
        f.ms = [...f.ms.slice(-4), msg.ms];
        const avg = f.ms.reduce((s, v) => s + v, 0) / f.ms.length;
        // Keep a 1-second refresh when the device can; slow down in 0.5 s steps when it cannot.
        cadence.current = Math.max(1, Math.ceil((avg * 1.25) / 500) * 0.5);
        setTiming({ cadence: cadence.current, last: msg.ms, avg, backend: msg.backend });
        recompute();
      } else if (msg.type === 'error') {
        flags.current.busyY = false;
        setModel({ state: 'error', message: msg.message });
      }
    };
    y.postMessage({ type: 'load', warm: true });
    const d = new Worker(new URL('../workers/dsp.worker.js', import.meta.url), { type: 'module' });
    dsp.current = d;
    d.onmessage = (ev) => {
      if (ev.data.type === 'done') {
        dspState.current = { result: ev.data.result, bufStart: flags.current.dspBufStart };
        flags.current.busyD = false;
        recompute();
      } else if (ev.data.type === 'error') flags.current.busyD = false;
    };
    timer.current = setInterval(() => {
      tick();
      // Track how long the input has been silent or very quiet, for the diagnostics.
      const lv = mic.current?.level();
      const now = performance.now(), q = quiet.current;
      if (lv) {
        q.silentSince = lv.peak < 3e-5 ? (q.silentSince ?? now) : null; // below -90 dBFS: digital silence
        q.quietSince = lv.peak < 0.003 ? (q.quietSince ?? now) : null; // below -50 dBFS
      }
      setTick((n) => (n + 1) % 1e6);
    }, 200);
    setPhase('listening');
    listInputs().then(setDevices);
  }

  // Switch microphones without reloading the model.
  async function switchDevice(id) {
    const old = mic.current;
    mic.current = null;
    old?.stop();
    try {
      mic.current = await openMic(id);
    } catch (e) {
      setError(`That microphone could not be opened (${e?.message || e}).`);
      mic.current = await openMic().catch(() => null);
    }
    frames.current = [];
    dspState.current = null;
    liveRef.current = null;
    quiet.current = {};
    Object.assign(flags.current, { busyY: false, busyD: false, lastRun: 0, sentAt: 0 });
    setLive(null);
    setPaused(false);
    listInputs().then(setDevices);
  }

  const togglePause = () => {
    const m = mic.current;
    if (!m) return;
    m.setPaused(!m.paused);
    setPaused(m.paused);
  };

  const hear = (e) => {
    const m = mic.current;
    if (!m) return;
    setSelectedId(e.id);
    flags.current.playing = true;
    setPlaying(true);
    m.play(e.absStart, e.absEnd, () => { flags.current.playing = false; setPlaying(false); });
  };

  function save() {
    const m = mic.current;
    if (!m) return;
    const len = Math.min(WINDOW_SEC * SPEC_RATE, m.ring32.total);
    const blob = encodeWav(m.ring32.latest(len), SPEC_RATE);
    const now = new Date();
    const name = `Live listening, ${now.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} ${now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
    setPending({ file: new File([blob], `${name}.wav`, { type: 'audio/wav' }), name, source: 'mic', recordedAt: new Date(now.getTime() - (len / SPEC_RATE) * 1000).toISOString() });
    stopAll();
    navigate('/analyze', { replace: true });
  }

  // A fresh scene every frame: events shifted so the right edge is "now".
  const frame = useCallback(() => {
    const a = liveRef.current, m = mic.current;
    const now = m ? (reduced ? steppedNow.current : m.now()) : 0;
    const winStart = now - WINDOW_SEC;
    if (!a) return { scene: { duration: WINDOW_SEC, events: [], noise: null }, t: WINDOW_SEC };
    const shift = a.bufStart - winStart;
    const events = a.events.map((e) => ({ ...e, start: e.start + shift, end: e.end + shift }));
    const noise = a.noise ? { ...a.noise, first: a.noise.first + shift } : null;
    return {
      scene: { duration: WINDOW_SEC, events, noise },
      t: WINDOW_SEC,
      edgeFade: EDGE_FADE,
      bloomOf: (e) => (reduced ? 1 : Math.min(1, (performance.now() - (firstSeen.current.get(e.id) ?? 0)) / 800)),
    };
  }, [reduced]);

  const nowSec = mic.current?.now() ?? 0;
  const span = (e) => {
    const a = ago(nowSec - e.absStart), b = ago(nowSec - e.absEnd);
    return b < 1 ? `${a} s ago to now` : `${a}–${b} s ago`;
  };
  const elapsed = Math.floor(nowSec);
  const lv = mic.current?.level();
  const tNow = performance.now();
  const diag = diagnose(lv, quiet.current.quietSince ? tNow - quiet.current.quietSince : 0, quiet.current.silentSince ? tNow - quiet.current.silentSince : 0);
  const gainDb = mic.current ? 20 * Math.log10(mic.current.gain()) : 0;
  const status = model.state === 'ready'
    ? (timing.last == null ? 'Listening for the first second…'
      : `Refresh every ${timing.cadence.toFixed(1)} s · last classification ${Math.round(timing.last)} ms (${timing.backend === 'webgl' ? 'GPU' : 'CPU'}) · window: last ${WINDOW_SEC} s`)
    : model.state === 'download' ? `Fetching the listening model (one-time, about 15 MB): ${Math.round(model.progress * 100)}%`
      : model.state === 'warming' ? 'Preparing the classifier (the first run compiles it for this device)…'
      : model.state === 'error' ? `The listening model could not load: ${model.message}`
        : 'Loading the listening model…';

  if (phase !== 'listening') {
    return (
      <main className="page live-intro">
        <CornerLink />
        <div className="column">
          <p><Link to="/" className="brand">SONOSCOPE</Link></p>
          <h1>Live Listening <span className="hand">(1-second refresh)</span></h1>
          <p>The microphone stays open and the painting blooms as the world makes sound. About once a second, SONOSCOPE classifies the second it has just heard. The canvas shows a rolling {WINDOW_SEC}-second window, and older blooms fade as it moves.</p>
          <p>This is not real time. Each update describes the second just heard, so a bloom arrives about a second after the sound. On a slower device the refresh stretches, and the page shows by how much.</p>
          <p className="small">Audio stays on this device. Nothing is kept unless you press “Save this listening”. Replaying a segment through speakers will be heard by the microphone, so listening pauses while a segment plays.</p>
          {phase === 'denied' && <p className="reason" role="alert">Microphone permission was not granted. Allow it in this site’s settings, then try again.</p>}
          {phase === 'error' && <p className="reason" role="alert">The microphone could not be opened ({error}).</p>}
          <Stamp tilt={-1.4} onClick={open} disabled={phase === 'opening'}>{phase === 'opening' ? 'Opening…' : phase === 'intro' ? 'Open the microphone' : 'Try again'}</Stamp>
          <Stamp to="/" tilt={1} className="ghost">Back to the horn</Stamp>
        </div>
        <Footer />
      </main>
    );
  }

  return (
    <main className="page analyze live">
      <CornerLink />
      <div className="studio-wrap">
        <header className="studio-head">
          <Link to="/" className="brand">SONOSCOPE</Link>
          <h1 className="hand">Live Listening <small>(1-second refresh)</small></h1>
          <span className={`live-dot ${paused ? '' : 'on'}`} aria-hidden="true" />
          <span className="hand">{paused ? 'paused' : 'listening'} · {Math.floor(elapsed / 60)}:{String(elapsed % 60).padStart(2, '0')}</span>
        </header>
        <div className="studio">
          <div className="studio-main">
            <div className="canvas-col">
              <div className="mic-bar">
                <Meter lv={lv} gainDb={gainDb} />
                <label className="mic-pick small">Microphone{' '}
                  <select value={mic.current?.deviceId || ''} onChange={(e) => switchDevice(e.target.value)} aria-label="Choose a microphone">
                    {!devices.some((d) => d.deviceId === mic.current?.deviceId) && <option value={mic.current?.deviceId || ''}>{mic.current?.deviceLabel || 'Default microphone'}</option>}
                    {devices.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
                  </select>
                </label>
                <p className="heard hand" aria-live="polite">
                  {heard ? <>Last second: {heard.map((h) => `${h.label} ${Math.round(h.score * 100)}%`).join(' · ')}</> : 'Last second: waiting for the classifier…'}
                </p>
                {diag && (
                  <div className={`mic-diag ${diag.kind}`} role="alert">
                    <p>{diag.text}</p>
                    {diag.help && <p className="small">{diag.help}</p>}
                    {diag.kind === 'suspended' && <button className="stamp small" onClick={() => mic.current?.resume()}>Start the audio</button>}
                    {(diag.kind === 'nodata' || diag.kind === 'silent' || diag.kind === 'muted') && (
                      <button className="stamp small ghost" onClick={() => switchDevice(mic.current?.deviceId || '')}>Reopen the microphone</button>
                    )}
                  </div>
                )}
                {error && <p className="reason">{error}</p>}
              </div>
              <Soundscape
                scene={{ duration: WINDOW_SEC, events: [], noise: null }}
                getTime={() => WINDOW_SEC}
                live={frame}
                contrast={settings.contrast}
                hoverId={hoverId}
                selectedId={selectedId}
                onHover={setHoverId}
                onPick={(e) => hear(e)}
                playhead={false}
                className="main-canvas"
                label={`Live soundscape of the last ${WINDOW_SEC} seconds. ${live?.events.length || 0} sound events in the window. The notebook lists them.`}
              />
              <div className="live-axis hand" aria-hidden="true"><span>{WINDOW_SEC} s ago</span><span>now</span></div>
              <div className="under-canvas">
                <button className="stamp small" onClick={togglePause}>{paused ? 'Resume listening' : 'Pause'}</button>
                <button className="stamp small" onClick={save} disabled={!mic.current || mic.current.ring32.total < SPEC_RATE}>Save this listening</button>
                <button className="stamp small ghost" onClick={() => { stopAll(); navigate('/'); }}>Stop</button>
              </div>
              <p className="live-status" role="status">{status}</p>
              {timing.cadence > 1 && <p className="small">This device needs about {Math.round(timing.avg)} ms per classification, so updates come every {timing.cadence.toFixed(1)} s, and only the second before each update is classified. Sounds in between can be missed; “Save this listening” analyzes all of it.</p>}
              {playing && <p className="small">Listening is paused while the segment plays, so the microphone does not hear the speaker.</p>}
              <p className="small">“Save this listening” keeps the last {WINDOW_SEC} seconds (32 kHz mono WAV) and runs the full analysis on it, which you can then save to the library.</p>
            </div>
            <Notebook
              title="The last 30 seconds"
              events={(live?.events || []).filter((e) => e.absEnd >= nowSec - WINDOW_SEC)}
              spec={live?.dsp?.spec}
              hoverId={hoverId}
              selectedId={selectedId}
              onHover={setHoverId}
              onSelect={(e) => { setSelectedId(e.id); if (settings.autoplay) hear(e); }}
              onHear={hear}
              formatSpan={span}
              emptyText={model.state === 'ready' ? 'Nothing above the confidence threshold in the last 30 seconds.' : 'Waiting for the listening model.'}
            />
          </div>
        </div>
      </div>
      <Footer />
    </main>
  );
}
