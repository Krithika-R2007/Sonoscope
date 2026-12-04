import { useEffect, useRef, useState } from 'react';
import { startRecording } from '../lib/audio';

const MAX = 5 * 60;

// The recording strip that slides up from the bottom of the landing page.
export default function Recorder({ onDone, onClose }) {
  const [state, setState] = useState('asking'); // asking | recording | stopped | denied
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const [level, setLevel] = useState(null);
  const [silent, setSilent] = useState(false);
  const rec = useRef(null);
  const blob = useRef(null);
  const cv = useRef(null);

  useEffect(() => {
    let raf, timer, alive = true;
    startRecording().then((r) => {
      if (!alive) { r.cancel(); return; }
      rec.current = r;
      setState('recording');
      const data = new Uint8Array(r.analyser.fftSize);
      const fl = new Float32Array(r.analyser.fftSize);
      let silentSince = null, lastLevel = 0;
      const draw = () => {
        // Input level and a check for pure silence (a blocked or muted microphone).
        r.analyser.getFloatTimeDomainData(fl);
        let pk = 0, s = 0;
        for (let i = 0; i < fl.length; i++) { const v = Math.abs(fl[i]); if (v > pk) pk = v; s += fl[i] * fl[i]; }
        const now = performance.now();
        silentSince = pk < 3e-5 ? (silentSince ?? now) : null;
        if (now - lastLevel > 250) {
          lastLevel = now;
          const rms = Math.sqrt(s / fl.length);
          setLevel(rms > 0 ? Math.round(20 * Math.log10(rms)) : null);
          setSilent(silentSince != null && now - silentSince > 3000);
        }
        const c = cv.current?.getContext('2d');
        if (c) {
          const { width: W, height: H } = c.canvas;
          r.analyser.getByteTimeDomainData(data);
          c.clearRect(0, 0, W, H);
          c.strokeStyle = 'rgba(36,26,18,0.85)';
          c.lineWidth = 1.4;
          c.beginPath();
          for (let i = 0; i < data.length; i += 4) {
            const x = (i / data.length) * W, y = (data[i] / 255) * H;
            if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
          }
          c.stroke();
        }
        raf = requestAnimationFrame(draw);
      };
      draw();
      timer = setInterval(() => {
        const s = (Date.now() - r.startedAt) / 1000;
        setElapsed(s);
        if (s >= MAX) stop();
      }, 200);
    }).catch((e) => {
      setState('denied');
      setError(e?.name === 'NotAllowedError' ? 'Microphone permission was not granted.' : `The microphone could not be opened (${e?.message || e}).`);
    });
    return () => { alive = false; cancelAnimationFrame(raf); clearInterval(timer); rec.current?.cancel(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function stop() {
    if (!rec.current) return;
    const r = rec.current;
    rec.current = null;
    blob.current = await r.stop();
    setState('stopped');
  }

  const mm = `${Math.floor(elapsed / 60)}:${String(Math.floor(elapsed % 60)).padStart(2, '0')}`;
  return (
    <div className="recorder" role="region" aria-label="Recording a listening">
      <span className={`rec-dot ${state === 'recording' ? 'on' : ''}`} aria-hidden="true" />
      {state === 'asking' && <span className="hand">Waiting for the microphone…</span>}
      {state === 'denied' && <span className="hand">{error}</span>}
      {(state === 'recording' || state === 'stopped') && (
        <>
          <canvas ref={cv} width="360" height="44" className="rec-wave" aria-hidden="true" />
          <span className="rec-time" aria-live="off">{mm}</span>
          {state === 'recording' && <span className="small">{level != null ? `${level} dBFS` : 'silence'}</span>}
        </>
      )}
      {state === 'recording' && silent && (
        <p className="reason rec-warn" role="alert">
          The microphone is sending pure silence. On Windows, check Settings › Privacy &amp; security › Microphone (turn on microphone access and “Let desktop apps access your microphone”), any mute switch or key, and the input device in Settings › System › Sound.
        </p>
      )}
      {state === 'recording' && <button className="stamp small" onClick={stop}>Stop</button>}
      {state === 'stopped' && (
        <button className="stamp small" onClick={() => onDone(blob.current, elapsed)}>Save and read it</button>
      )}
      <button className="stamp small ghost" onClick={onClose}>{state === 'stopped' ? 'Discard' : 'Cancel'}</button>
      {state === 'recording' && <span className="sr-only" role="status">Recording. Up to five minutes.</span>}
    </div>
  );
}
