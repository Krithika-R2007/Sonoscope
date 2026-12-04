import { useEffect, useMemo, useRef, useState } from 'react';
import { CATS, CAT_ORDER } from '../lib/categories';
import { fmtTime, fmtHz, fmtBand } from '../lib/events';
import { iconUrl } from '../lib/paint';
import { drawSpectrogram } from '../lib/spectro';

function Crop({ spec, e }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!spec || !ref.current) return;
    const c = ref.current.getContext('2d');
    const t0 = Math.max(0, e.start - 0.5), t1 = e.end + 0.5;
    const W = ref.current.width, H = ref.current.height;
    drawSpectrogram(c, spec, { t0, t1, w: W, h: H, map: 'magma' });
    // band and time markers
    const y = (hz) => H * (1 - Math.log(hz / spec.fMin) / Math.log(spec.fMax / spec.fMin));
    const x = (t) => ((t - t0) / (t1 - t0)) * W;
    c.strokeStyle = 'rgba(255,248,230,0.85)';
    c.setLineDash([3, 3]);
    c.strokeRect(x(e.start), y(e.highHz || spec.fMax), x(e.end) - x(e.start), y(e.lowHz || spec.fMin) - y(e.highHz || spec.fMax));
    c.setLineDash([]);
  }, [spec, e]);
  return (
    <figure className="crop">
      <canvas ref={ref} width="300" height="120"
        aria-label={`Spectrogram from ${fmtTime(Math.max(0, e.start - 0.5))} to ${fmtTime(e.end + 0.5)}, 50 Hz to 16 kHz. The dashed box marks the detected band.`} role="img" />
      <figcaption>Spectrogram, 50 Hz–16 kHz (log). Magma colormap: brighter is louder.</figcaption>
    </figure>
  );
}

const defaultSpan = (e) => `${fmtTime(e.start)} – ${fmtTime(e.end)}`;

function Entry({ e, spec, active, onSelect, onHear, onHover, registerRef, span = defaultSpan }) {
  const [open, setOpen] = useState(false);
  const C = CATS[e.category];
  return (
    <li ref={(el) => registerRef(e.id, el)} className={`entry ${active ? 'active' : ''}`}
      onMouseEnter={() => onHover(e.id)} onMouseLeave={() => onHover(null)}>
      <button className="entry-main" onClick={() => onSelect(e)} aria-label={`${C.one}: ${e.label}, ${Math.round(e.confidence * 100)} percent, ${span(e)}. Select and play.`}>
        <img src={iconUrl(e.category)} alt="" width="26" height="26" />
        <span className="entry-title">
          <span className="cat">{C.one}</span> — {e.label}
          {e.category === 'bird' && <span className="cand"> (sound class, not species)</span>}
        </span>
        <span className="pct">{Math.round(e.confidence * 100)}%</span>
      </button>
      <div className="entry-meta">
        {span(e)}
        {e.dominantHz ? <> · {fmtHz(e.dominantHz)} dominant · {fmtBand(e.lowHz, e.highHz)}</> : <> · placing in frequency…</>}
      </div>
      <div className="entry-actions">
        <button className="ink-link" onClick={() => onHear(e)}>▸ hear the segment</button>
        <button className="ink-link" aria-expanded={open} onClick={() => setOpen((o) => !o)}>▸ why this identification?</button>
      </div>
      {open && (
        <div className="evidence">
          {spec ? <Crop spec={spec} e={e} /> : <p className="hand">The spectrogram is still being drawn.</p>}
          <p><strong>Classifier:</strong> YAMNet, 521 AudioSet sound classes. Mean score {Math.round(e.confidence * 100)}% over {e.frames} frame{e.frames === 1 ? '' : 's'} of 0.96 s; peak {Math.round(e.peak * 100)}%.</p>
          <p><strong>Alternatives in this family:</strong>{' '}
            {e.alternatives?.length ? e.alternatives.map((a) => `${a.label} (${Math.round(a.confidence * 100)}%)`).join(', ') : 'none above 2%'}.
          </p>
          <p><strong>Priors:</strong> no geographic or seasonal prior was applied. YAMNet does not use location or date{e.category === 'bird' ? ', and it does not identify bird species' : ''}.</p>
          <p className="caveat">Identification is probabilistic. Verify by ear or with an expert where it matters.</p>
        </div>
      )}
    </li>
  );
}

export default function Notebook({ events, spec, hoverId, selectedId, onHover, onSelect, onHear, pending, formatSpan, emptyText, title = 'Field notebook' }) {
  const [filters, setFilters] = useState(() => new Set(CAT_ORDER));
  const [sort, setSort] = useState('time');
  const refs = useRef(new Map());
  const listRef = useRef(null);
  const registerRef = (id, el) => { if (el) refs.current.set(id, el); else refs.current.delete(id); };

  const shown = useMemo(() => {
    const l = events.filter((e) => filters.has(e.category));
    if (sort === 'confidence') l.sort((a, b) => b.confidence - a.confidence);
    else if (sort === 'frequency') l.sort((a, b) => (b.dominantHz || 0) - (a.dominantHz || 0));
    else l.sort((a, b) => a.start - b.start);
    return l;
  }, [events, filters, sort]);

  // Hovering a creature on the canvas scrolls the notebook to its entry.
  useEffect(() => {
    const el = hoverId && refs.current.get(hoverId);
    if (el && listRef.current) {
      const box = listRef.current;
      const top = el.offsetTop - box.offsetTop;
      if (top < box.scrollTop || top > box.scrollTop + box.clientHeight - el.clientHeight) {
        box.scrollTo({ top: top - 40, behavior: document.documentElement.classList.contains('reduced') ? 'auto' : 'smooth' });
      }
    }
  }, [hoverId]);

  const counts = Object.fromEntries(CAT_ORDER.map((c) => [c, events.filter((e) => e.category === c).length]));
  const toggle = (c) => setFilters((f) => { const n = new Set(f); if (n.has(c)) n.delete(c); else n.add(c); return n; });

  return (
    <aside className="notebook" aria-label="Field notebook">
      <h2 className="nb-title">{title}</h2>
      <fieldset className="filters">
        <legend className="sr-only">Show families</legend>
        {CAT_ORDER.map((c) => (
          <label key={c} className={`chk ${counts[c] ? '' : 'empty'}`}>
            <input type="checkbox" checked={filters.has(c)} onChange={() => toggle(c)} />
            <span className="box" aria-hidden="true" />{CATS[c].name}{counts[c] ? ` (${counts[c]})` : ''}
          </label>
        ))}
      </fieldset>
      <label className="sortby">Sort by{' '}
        <select value={sort} onChange={(e) => setSort(e.target.value)}>
          <option value="time">time</option>
          <option value="confidence">confidence</option>
          <option value="frequency">frequency band</option>
        </select>
      </label>
      <div className="nb-scroll" ref={listRef}>
        {shown.length === 0 && (
          <p className="hand nb-empty">{events.length ? 'No entries in the selected families.' : emptyText || (pending ? 'Listening… entries appear here as the classifier reads the recording.' : 'Nothing was identified above the confidence threshold.')}</p>
        )}
        <ul className="entries" aria-live="polite">
          {shown.map((e) => (
            <Entry key={e.id} e={e} spec={spec} active={e.id === selectedId || e.id === hoverId}
              onSelect={onSelect} onHear={onHear} onHover={onHover} registerRef={registerRef} span={formatSpan} />
          ))}
        </ul>
      </div>
    </aside>
  );
}
