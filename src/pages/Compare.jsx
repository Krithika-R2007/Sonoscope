import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import Soundscape from '../components/Soundscape';
import Thumb from '../components/Thumb';
import { CornerLink, Footer, Nav, Stamp } from '../components/Chrome';
import { listRecordings, getAnalysis } from '../lib/db';
import { OCTAVES, octaveEdges } from '../lib/dsp';
import { plot, yOfHz, paintingCanvas, canvasBlob } from '../lib/paint';
import { compareNotes, comparisonWarnings } from '../lib/rules';
import { comparisonPdf, download, sceneOf } from '../lib/export';
import { fmtTime, fmtBand } from '../lib/events';
import { useSettings } from '../lib/settings';
import { DRAG_TYPE } from './Library';

const BINS = 20;
const EPS = 1e-12;

// Band energy resampled onto 0-100% of the recording's duration (no padding, no interpolation).
function proportional(energy) {
  return Array.from({ length: BINS }, (_, b) => {
    const n = energy.length;
    const i0 = Math.floor((b / BINS) * n), i1 = Math.max(i0 + 1, Math.floor(((b + 1) / BINS) * n));
    let s = 0;
    for (let i = i0; i < Math.min(n, i1); i++) s += energy[i];
    return s / Math.max(1, Math.min(n, i1) - i0);
  });
}

export function deltas(L, R) {
  return OCTAVES.map((_, k) => {
    const l = proportional(L.dsp.bands.energy[k]), r = proportional(R.dsp.bands.energy[k]);
    return l.map((v, i) => Math.max(-0.8, Math.min(0.8, (r[i] - v) / (r[i] + v + EPS))));
  });
}

// The wash: cells are painted small, then scaled up smoothly and softened so they bleed like ink.
function drawStrip(c, W, H, d) {
  const p = plot(W, H);
  c.fillStyle = '#ece1cb';
  c.fillRect(0, 0, W, H);
  const cells = document.createElement('canvas');
  cells.width = W; cells.height = H;
  const g = cells.getContext('2d');
  OCTAVES.forEach((fc, k) => {
    const [lo, hi] = octaveEdges(fc);
    const y0 = yOfHz(hi, { ...p, x: 0, w: W }), y1 = yOfHz(lo, { ...p, x: 0, w: W });
    d[k].forEach((v, i) => {
      g.fillStyle = v >= 0 ? `rgba(44,32,24,${v * 0.6})` : `rgba(255,253,247,${-v * 0.8})`;
      g.fillRect((i / BINS) * W, y0, W / BINS + 0.5, y1 - y0);
    });
  });
  c.save();
  c.filter = `blur(${Math.max(4, W / 12)}px)`;
  c.drawImage(cells, 0, 0);
  c.restore();
  if (c.filter === undefined || c.filter === 'none') c.drawImage(cells, 0, 0); // no canvas filter support
  c.strokeStyle = 'rgba(80,60,40,0.25)';
  c.strokeRect(0.5, p.y, W - 1, p.h);
}

function Strip({ d }) {
  const ref = useRef(null);
  const wrap = useRef(null);
  const [h, setH] = useState(0);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setH(Math.round(e.contentRect.height)));
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);
  useEffect(() => {
    if (!d || !h) return;
    const cv = ref.current;
    cv.width = 80; cv.height = h;
    drawStrip(cv.getContext('2d'), 80, h, d);
  }, [d, h]);
  return (
    <div className="diff" ref={wrap}>
      <canvas ref={ref} role="img" aria-label="Difference wash. Darker bands mean the right recording has more energy in that band at that point; lighter bands mean less. Left to right is 0 to 100 percent of each recording." />
    </div>
  );
}

function Picker({ side, list, value, onChange }) {
  return (
    <label className="picker">
      <span className="sr-only">{side} recording</span>
      <select value={value || ''} onChange={(e) => onChange(e.target.value)}>
        <option value="">Choose the {side} recording…</option>
        {list.map((r) => <option key={r.id} value={r.id}>{r.name} — {new Date(r.recordedAt || r.createdAt).toLocaleDateString()}</option>)}
      </select>
    </label>
  );
}

export default function Compare() {
  const settings = useSettings();
  const [params, setParams] = useSearchParams();
  const [list, setList] = useState(null);
  const [data, setData] = useState({});
  const [band, setBand] = useState(null);
  const [busy, setBusy] = useState('');
  const left = params.get('left'), right = params.get('right');

  useEffect(() => { listRecordings().then(setList).catch(() => setList([])); }, []);
  useEffect(() => {
    for (const id of [left, right]) {
      if (id && !data[id]) {
        Promise.all([getAnalysis(id), listRecordings()]).then(([a, l]) => {
          const rec = l.find((r) => r.id === id);
          if (a && rec) setData((d) => ({ ...d, [id]: { ...a, rec, meta: { ...a.meta, name: rec.name, environment: rec.environmentType } } }));
        });
      }
    }
  }, [left, right, data]);

  const set = (side, id) => { const p = new URLSearchParams(params); if (id) p.set(side, id); else p.delete(side); setParams(p); };
  const L = left && data[left], R = right && data[right];
  const d = useMemo(() => (L && R ? deltas(L, R) : null), [L, R]);
  const facts = (a) => ({ events: a.events, duration: a.meta.duration, bands: a.dsp.bands, sampleRate: a.meta.sampleRate, recordedAt: a.meta.recordedAt, environment: a.meta.environment });
  const notes = L && R ? compareNotes(facts(L), facts(R)) : [];
  const warnings = L && R ? comparisonWarnings(facts(L), facts(R)) : [];

  const bandInfo = useMemo(() => {
    if (!band || !L || !R) return null;
    const k = OCTAVES.findIndex((fc) => { const [lo, hi] = octaveEdges(fc); return band >= lo && band < hi; });
    if (k < 0) return null;
    const mean = (a) => { const e = a.dsp.bands.energy[k]; return e.reduce((s, v) => s + v, 0) / Math.max(1, e.length); };
    const el = mean(L), er = mean(R);
    const [lo, hi] = octaveEdges(OCTAVES[k]);
    const pct = el > EPS ? Math.round(((er - el) / el) * 100) : null;
    return pct == null ? `${fmtBand(lo, hi)}: the left recording has no energy here.`
      : `${fmtBand(lo, hi)}: right recording has ${Math.abs(pct)}% ${pct >= 0 ? 'more' : 'less'} energy than left.`;
  }, [band, L, R]);

  async function exportIt(kind) {
    setBusy(kind);
    try {
      const W = 1800, H = 640, pw = 810, sw = 180;
      const cv = document.createElement('canvas');
      cv.width = W; cv.height = H;
      const c = cv.getContext('2d');
      c.fillStyle = '#f4ede0'; c.fillRect(0, 0, W, H);
      c.drawImage(paintingCanvas(sceneOf(L), pw, H - 40), 0, 0);
      const strip = document.createElement('canvas');
      strip.width = sw; strip.height = H - 40;
      drawStrip(strip.getContext('2d'), sw, H - 40, d);
      c.drawImage(strip, pw, 0);
      c.drawImage(paintingCanvas(sceneOf(R), pw, H - 40), pw + sw, 0);
      c.fillStyle = '#2b2018'; c.font = '20px "EB Garamond", serif';
      c.fillText(`Left: ${L.meta.name}`, 16, H - 12);
      c.textAlign = 'right'; c.fillText(`Right: ${R.meta.name}`, W - 16, H - 12);
      const png = await canvasBlob(cv);
      if (kind === 'png') download(png, 'sonoscope-comparison.png');
      else download(await comparisonPdf({ png, left: L, right: R, notes, warnings }), 'sonoscope-comparison.pdf');
    } finally { setBusy(''); }
  }

  const drop = (side) => ({
    onDragOver: (e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) e.preventDefault(); },
    onDrop: (e) => { e.preventDefault(); const id = e.dataTransfer.getData(DRAG_TYPE); if (id) set(side, id); },
  });

  const card = (a, side) => (
    <div className="cmp-card" {...drop(side)}>
      <Picker side={side} list={list || []} value={side === 'left' ? left : right} onChange={(id) => set(side, id)} />
      {a ? (
        <div className="cmp-meta">
          <Thumb blob={a.rec.thumbnailBlob} alt="" className="mini" />
          <div><strong className="hand">{a.meta.name}</strong>
            <span>{new Date(a.meta.recordedAt || a.rec.createdAt).toLocaleString()} · {a.meta.environment || 'environment not set'} · {fmtTime(a.meta.duration)}</span></div>
        </div>
      ) : <p className="hand">…or drag a painting here.</p>}
    </div>
  );

  return (
    <main className="page compare">
      <CornerLink />
      <Nav />
      <h1>Compare two listenings</h1>
      {list && list.length < 2 && (
        <div className="lib-empty">
          <p className="hand big">Comparison needs two saved listenings.</p>
          <p>You have {list.length}. <Link to="/">Feed the horn</Link> and save another.</p>
        </div>
      )}
      {list && list.length >= 2 && (
        <>
          {warnings.length > 0 && (
            <p className="warning" role="note">These recordings were not made under standardized conditions: {warnings.join('; ')}. Differences may reflect recording conditions rather than environmental change.</p>
          )}
          <div className="cmp-cards">{card(L, 'left')}{card(R, 'right')}</div>
          <div className="cmp-actions">
            <button className="stamp small ghost" onClick={() => { const p = new URLSearchParams(); if (right) p.set('left', right); if (left) p.set('right', left); setParams(p); }} disabled={!left && !right}>Swap sides</button>
            <button className="stamp small" disabled={!L || !R || !!busy} onClick={() => exportIt('png')}>Export PNG</button>
            <button className="stamp small" disabled={!L || !R || !!busy} onClick={() => exportIt('pdf')}>Export PDF</button>
          </div>
          <div className="cmp-canvases">
            <div className="cmp-side" {...drop('left')}>
              {L ? <Soundscape scene={sceneOf(L)} getTime={() => L.meta.duration} instant playhead={false} contrast={settings.contrast} onBandHover={setBand} /> : <div className="cmp-blank hand">left</div>}
            </div>
            {d ? <Strip d={d} /> : <div className="diff blank" />}
            <div className="cmp-side" {...drop('right')}>
              {R ? <Soundscape scene={sceneOf(R)} getTime={() => R.meta.duration} instant playhead={false} contrast={settings.contrast} onBandHover={setBand} /> : <div className="cmp-blank hand">right</div>}
            </div>
          </div>
          <p className="band-readout hand" aria-live="polite">{bandInfo || (L && R ? 'Hover a height on either painting to compare that band.' : '')}</p>
          {L && R && (
            <section className="cmp-summary plate">
              <h2>What differs</h2>
              <ul>{notes.map((n) => <li key={n}>{n}</li>)}</ul>
              <p className="note">Both recordings are mapped to 0–100% of their own duration, so the comparison is by proportion, not absolute time. Energy is relative to each file’s own peak. Darker in the middle strip means more energy on the right; lighter means less.</p>
            </section>
          )}
          {list.length > 0 && (
            <section className="mini-lib" aria-label="Drag a painting onto either side">
              <h2 className="hand">Drag from the library</h2>
              <ul>
                {list.map((r) => (
                  <li key={r.id} draggable onDragStart={(e) => e.dataTransfer.setData(DRAG_TYPE, r.id)}>
                    <Thumb blob={r.thumbnailBlob} alt={`Painting of ${r.name}`} className="mini" />
                    <span className="hand">{r.name}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
      <Footer />
    </main>
  );
}
