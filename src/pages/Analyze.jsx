import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import Phonautograph from '../components/Phonautograph';
import Live from './Live';
import Studio from '../components/Studio';
import { Stamp, CornerLink, Footer } from '../components/Chrome';
import { preprocess, ACCEPT, CHUNK_NOTE_SECONDS } from '../lib/audio';
import { runAnalysis } from '../lib/analyzer';
import { assemble } from '../lib/assemble';
import { Player } from '../lib/player';
import { peekPending, setPending, useReducedMotion, getSettings } from '../lib/settings';
import { saveListening, newId } from '../lib/db';
import { thumbnailPng, paintingPng } from '../lib/export';
import { cloudConfigured, uploadListening } from '../lib/cloud';

function envelopePath(x, n = 280, w = 1000, h = 120) {
  const per = Math.max(1, Math.floor(x.length / n));
  let top = `M 0 ${h / 2}`, bot = '';
  const pts = [];
  for (let i = 0; i < n; i++) {
    let m = 0;
    for (let j = i * per; j < Math.min(x.length, (i + 1) * per); j += 4) m = Math.max(m, Math.abs(x[j]));
    pts.push(m);
  }
  pts.forEach((m, i) => { top += ` L ${((i / (n - 1)) * w).toFixed(1)} ${(h / 2 - m * h * 0.46).toFixed(1)}`; });
  for (let i = n - 1; i >= 0; i--) bot += ` L ${((i / (n - 1)) * w).toFixed(1)} ${(h / 2 + pts[i] * h * 0.46).toFixed(1)}`;
  return `${top}${bot} Z`;
}

// The stylus trace lifts off the drum and becomes the waveform.
function Flight({ from, path, onDone }) {
  const [go, setGo] = useState(false);
  useEffect(() => {
    const a = requestAnimationFrame(() => requestAnimationFrame(() => setGo(true)));
    const t = setTimeout(onDone, 2600);
    return () => { cancelAnimationFrame(a); clearTimeout(t); };
  }, [onDone]);
  const target = { left: window.innerWidth * 0.12, top: window.innerHeight * 0.32, width: window.innerWidth * 0.76, height: 120 };
  const r = go ? target : { left: from.left, top: from.top - 10, width: from.width, height: 20 };
  return (
    <svg className={`flight ${go ? 'go' : ''}`} viewBox="0 0 1000 120" preserveAspectRatio="none" aria-hidden="true"
      style={{ left: r.left, top: r.top, width: r.width, height: r.height }}>
      <path d={path} />
    </svg>
  );
}

// /analyze?mode=live is live listening; otherwise analyze the file handed over from the landing page.
export default function Analyze() {
  const [params] = useSearchParams();
  const location = useLocation();
  return params.get('mode') === 'live' ? <Live key={location.key} /> : <FileAnalyze key={location.key} />;
}

function FileAnalyze() {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  // Peek rather than take: StrictMode runs initializers twice in development.
  const [input, setInput] = useState(() => peekPending());
  const [phase, setPhase] = useState(input ? 'ritual' : 'empty');
  const [step, setStep] = useState({ label: 'Feeding the horn', value: 0 });
  const [error, setError] = useState(null);
  const [pre, setPre] = useState(null);
  const [player, setPlayer] = useState(null);
  const [dsp, setDsp] = useState(null);
  const [frames, setFrames] = useState(null);
  const [stages, setStages] = useState({ pre: { state: 'running', progress: 0 } });
  const [classified, setClassified] = useState(false);
  const [finished, setFinished] = useState(false);
  const [environment, setEnvironment] = useState('');
  const [saved, setSaved] = useState(null); // null | 'saving' | {id} | {error}
  const [flightFrom, setFlightFrom] = useState(null);
  const traceRef = useRef(null);
  const fileRef = useRef(null);
  const job = useRef(null);

  useEffect(() => {
    if (!input) return undefined;
    let alive = true;
    setPhase('ritual'); setError(null); setPre(null); setDsp(null); setFrames(null); setClassified(false); setFinished(false); setSaved(null);
    setStages({ pre: { state: 'running', progress: 0 } });
    preprocess(input.file, (label, value) => {
      if (!alive) return;
      setStep({ label, value });
      setStages((s) => ({ ...s, pre: { state: 'running', progress: value } }));
    }).then((p) => {
      if (!alive) return;
      setPre(p);
      setStages((s) => ({
        ...s,
        pre: { state: 'done', progress: 1, note: p.silent ? 'The recording appears silent.' : p.duration > CHUNK_NOTE_SECONDS ? `Long recording: processed in ${Math.ceil(p.duration / 30)} chunks.` : '' },
      }));
      const pl = new Player(p.buffer);
      setPlayer(pl);
      job.current = runAnalysis(p, {
        stage: (k, v) => alive && setStages((s) => ({ ...s, [k]: v })),
        dsp: (r) => alive && setDsp(r),
        frames: (f) => alive && setFrames(f),
        done: () => { if (alive) setFinished(true); },
      });
      const rect = traceRef.current?.getBoundingClientRect();
      if (rect && !reduced) setFlightFrom(rect);
      else setTimeout(() => alive && setPhase('studio'), reduced ? 300 : 0);
    }).catch((e) => {
      if (!alive) return;
      setError(e?.reason || e?.message || String(e));
      setPhase('error');
    });
    return () => { alive = false; job.current?.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [input]);

  useEffect(() => () => player?.dispose(), [player]);
  useEffect(() => { if (stages.environment?.state === 'done') setClassified(true); }, [stages.environment?.state]);

  const meta = useMemo(() => pre && ({
    name: input?.name || 'Untitled listening',
    duration: pre.duration,
    sampleRate: pre.sampleRate,
    sampleRateKnown: pre.sampleRateKnown,
    channels: pre.channels,
    kind: pre.kind,
    peakDb: pre.peakDb,
    silent: pre.silent,
    recordedAt: input?.recordedAt || null,
    recordedAtSource: input?.source === 'mic' ? 'mic' : 'file',
    environment,
  }), [pre, input, environment]);

  const analysis = useMemo(() => (meta ? assemble(meta, dsp, frames, { classified }) : null), [meta, dsp, frames, classified]);
  const ready = !!dsp && finished;

  const onFile = (f) => {
    if (!f) return;
    setPending(null);
    setInput({ file: f, name: f.name, source: 'file', recordedAt: f.lastModified ? new Date(f.lastModified).toISOString() : null });
  };

  async function save() {
    setSaved('saving');
    try {
      const id = newId();
      const [thumb, painting] = await Promise.all([thumbnailPng(analysis), paintingPng(analysis)]);
      const rec = {
        id,
        name: meta.name,
        createdAt: new Date().toISOString(),
        recordedAt: meta.recordedAt,
        duration: meta.duration,
        sampleRate: meta.sampleRate,
        environmentType: meta.environment || meta.inferredEnvironment?.label || '',
        collection: '',
        audioBlob: input.file,
        audioType: input.file.type || '',
        thumbnailBlob: thumb,
        eventCount: analysis.events.length,
        categories: [...new Set(analysis.events.map((e) => e.category))],
        labels: [...new Set(analysis.events.map((e) => e.label))],
      };
      await saveListening(rec, { ...analysis, paintingBlob: painting, savedAt: rec.createdAt });
      let cloud = null;
      if (getSettings().cloudSync && cloudConfigured) {
        try { await uploadListening(rec, analysis, painting); cloud = 'ok'; } catch (e) { cloud = e.message; }
      }
      setSaved({ id, cloud });
    } catch (e) {
      setSaved({ error: e?.message || String(e) });
    }
  }

  function letGo() {
    setPending(null);
    job.current?.cancel();
    player?.dispose();
    navigate('/');
  }

  if (phase === 'empty') {
    return (
      <main className="page analyze-empty">
        <CornerLink />
        <Phonautograph className="small-hero" />
        <p className="hand big">The horn is empty.</p>
        <p>Recordings are held in memory only, so a reload clears them. Feed the horn again.</p>
        <Stamp to="/" tilt={-1.5}>Back to the horn</Stamp>
        <Footer />
      </main>
    );
  }

  return (
    <main className={`page analyze phase-${phase}`}>
      <CornerLink />
      {(phase === 'ritual' || phase === 'error') && (
        <section className="ritual" aria-live="polite">
          <div className="ritual-art">
            <Phonautograph trace={phase === 'error' ? Math.min(step.value, 0.5) : step.value} blot={phase === 'error'} traceRef={traceRef} className="ritual-phono" />
            <p className="filename hand">{input?.name}</p>
          </div>
          <div className="ritual-text">
            {phase === 'ritual' ? (
              <>
                <h1 className="hand">Feeding the horn…</h1>
                <p className="step">{step.label}</p>
                <p className="small">Decoding, mixing to mono, resampling and normalizing on this device.</p>
              </>
            ) : (
              <>
                <h1 className="hand">The horn could not read this recording.</h1>
                <p className="reason">{error}</p>
                <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => onFile(e.target.files?.[0])} />
                <Stamp tilt={-1} onClick={() => fileRef.current?.click()}>Try another</Stamp>
                <Link to="/" className="ink-link">Back to the horn</Link>
              </>
            )}
          </div>
        </section>
      )}

      {flightFrom && pre && phase === 'ritual' && (
        <Flight from={flightFrom} path={envelopePath(pre.mono16)} onDone={() => { setFlightFrom(null); setPhase('studio'); }} />
      )}

      {phase === 'studio' && analysis && (
        <div className="studio-wrap">
          <header className="studio-head">
            <Link to="/" className="brand">SONOSCOPE</Link>
            <h1 className="hand">{meta.name}</h1>
          </header>
          <Studio analysis={analysis} player={player} stages={stages} classified={classified} ready={ready}
            pending={!finished} onEnvironment={setEnvironment}>
            <section className="keep" aria-label="Keep this listening?">
              {!saved && (
                <>
                  <p className="hand big">Keep this listening?</p>
                  <Stamp tilt={-1.2} onClick={save} disabled={!ready}>{ready ? 'Save to field library' : 'Save (waiting for the analysis)'}</Stamp>
                  <Stamp tilt={1.4} onClick={letGo} className="ghost">Let it go</Stamp>
                  <p className="small">Saving stores the audio, the analysis and the painting in this browser. Letting go discards everything.</p>
                </>
              )}
              {saved === 'saving' && <p className="hand big">Pinning it to the board…</p>}
              {saved?.id && (
                <>
                  <p className="hand big">Saved to the field library.</p>
                  {saved.cloud && <p className="small">{saved.cloud === 'ok' ? 'A copy of the analysis (not the audio) was sent to your cloud library.' : `Cloud copy failed: ${saved.cloud}`}</p>}
                  <Stamp to="/library" tilt={-1}>Open the library</Stamp>
                  <Stamp to="/" tilt={1} className="ghost">Feed the horn again</Stamp>
                </>
              )}
              {saved?.error && <p className="reason">Could not save: {saved.error}</p>}
            </section>
          </Studio>
          <Footer />
        </div>
      )}
    </main>
  );
}
