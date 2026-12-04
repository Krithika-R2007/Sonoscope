import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Thumb from '../components/Thumb';
import { CornerLink, Footer, Nav, Dialog, Stamp } from '../components/Chrome';
import { listRecordings, search, updateRecording, deleteRecording, getAnalysis } from '../lib/db';
import { download, reportPdf, slug } from '../lib/export';
import { fmtTime } from '../lib/events';
import { phonautogramPng } from '../lib/phonautogram';

export const DRAG_TYPE = 'application/x-sonoscope-id';

function ContextMenu({ menu, onAction, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!menu) return undefined;
    ref.current?.querySelector('button')?.focus();
    const close = (e) => { if (!ref.current?.contains(e.target)) onClose(); };
    const key = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('pointerdown', close);
    window.addEventListener('keydown', key);
    return () => { window.removeEventListener('pointerdown', close); window.removeEventListener('keydown', key); };
  }, [menu, onClose]);
  if (!menu) return null;
  return (
    <div ref={ref} className="ctx" role="menu" style={{ left: Math.min(menu.x, window.innerWidth - 220), top: Math.min(menu.y, window.innerHeight - 260) }}>
      {[['rename', 'Rename'], ['delete', 'Delete'], ['painting', 'Export painting'], ['phono', 'Export phonautogram'], ['report', 'Export report'], ['collection', 'Move to collection'], ['compare', 'Compare…']].map(([k, l]) => (
        <button key={k} role="menuitem" onClick={() => onAction(k, menu.rec)}>{l}</button>
      ))}
    </div>
  );
}

export default function Library() {
  const navigate = useNavigate();
  const [all, setAll] = useState(null);
  const [q, setQ] = useState('');
  const [hits, setHits] = useState(null);
  const [env, setEnv] = useState('');
  const [coll, setColl] = useState('');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [flags, setFlags] = useState({ bird: false, human: false, machinery: false });
  const [sort, setSort] = useState('date');
  const [menu, setMenu] = useState(null);
  const [dialog, setDialog] = useState(null); // {kind, rec, value}
  const [tray, setTray] = useState({ left: null, right: null });
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState('');
  const press = useRef(null);

  const reload = () => listRecordings().then(setAll).catch(() => setAll([]));
  useEffect(() => { reload(); }, []);
  useEffect(() => {
    let live = true;
    search(q).then((s) => live && setHits(s));
    return () => { live = false; };
  }, [q, all]);

  const shown = useMemo(() => {
    if (!all) return [];
    let l = all.filter((r) => (hits ? hits.has(r.id) : true));
    if (env) l = l.filter((r) => r.environmentType === env);
    if (coll) l = l.filter((r) => (r.collection || '') === coll);
    if (from) l = l.filter((r) => (r.recordedAt || r.createdAt) >= from);
    if (to) l = l.filter((r) => (r.recordedAt || r.createdAt).slice(0, 10) <= to);
    if (flags.bird) l = l.filter((r) => r.categories?.includes('bird'));
    if (flags.human) l = l.filter((r) => r.categories?.includes('human'));
    if (flags.machinery) l = l.filter((r) => r.categories?.some((c) => c === 'machinery' || c === 'vehicle'));
    const key = { date: (r) => r.recordedAt || r.createdAt, detections: (r) => r.eventCount, duration: (r) => r.duration }[sort];
    return [...l].sort((a, b) => (key(a) < key(b) ? 1 : key(a) > key(b) ? -1 : 0));
  }, [all, hits, env, coll, from, to, flags, sort]);

  const envs = [...new Set((all || []).map((r) => r.environmentType).filter(Boolean))];
  const colls = [...new Set((all || []).map((r) => r.collection).filter(Boolean))];
  const stats = useMemo(() => {
    const l = all || [];
    const labels = new Set(l.flatMap((r) => (r.categories?.includes('bird') ? (r.labels || []) : [])));
    return { n: l.length, secs: l.reduce((s, r) => s + (r.duration || 0), 0), birdLabels: labels.size };
  }, [all]);

  async function action(kind, rec) {
    setMenu(null);
    if (kind === 'rename') setDialog({ kind, rec, value: rec.name });
    if (kind === 'collection') setDialog({ kind, rec, value: rec.collection || '' });
    if (kind === 'delete') setDialog({ kind, rec });
    if (kind === 'compare') setTray((t) => (t.left ? { ...t, right: rec } : { ...t, left: rec }));
    if (kind === 'painting') {
      const a = await getAnalysis(rec.id);
      if (a?.paintingBlob) download(a.paintingBlob, `${slug(rec.name)}-painting.png`);
    }
    if (kind === 'phono') {
      const a = await getAnalysis(rec.id);
      if (a) download(await phonautogramPng({ ...a, meta: { ...a.meta, name: rec.name } }), `${slug(rec.name)}-phonautogram.png`);
    }
    if (kind === 'report') {
      setBusy(rec.id);
      try { const a = await getAnalysis(rec.id); if (a) download(await reportPdf({ ...a, meta: { ...a.meta, name: rec.name, environment: rec.environmentType } }), `${slug(rec.name)}-sonoscope-report.pdf`); }
      finally { setBusy(''); }
    }
  }

  async function confirmDialog(e) {
    e.preventDefault();
    const d = dialog;
    setDialog(null);
    if (d.kind === 'rename' && d.value.trim()) await updateRecording(d.rec.id, { name: d.value.trim() });
    if (d.kind === 'collection') await updateRecording(d.rec.id, { collection: d.value.trim() });
    if (d.kind === 'delete') await deleteRecording(d.rec.id);
    reload();
  }

  const longPress = (rec) => ({
    onPointerDown: (e) => {
      if (e.pointerType !== 'touch') return;
      const { clientX: x, clientY: y } = e;
      press.current = setTimeout(() => setMenu({ x, y, rec }), 550);
    },
    onPointerUp: () => clearTimeout(press.current),
    onPointerMove: () => clearTimeout(press.current),
  });

  const dropOn = (side) => ({
    onDragOver: (e) => { if (e.dataTransfer.types.includes(DRAG_TYPE)) e.preventDefault(); },
    onDrop: (e) => {
      e.preventDefault();
      const id = e.dataTransfer.getData(DRAG_TYPE);
      const rec = all.find((r) => r.id === id);
      if (rec) setTray((t) => ({ ...t, [side]: rec }));
    },
  });

  return (
    <main className="page library">
      <CornerLink />
      <Nav />
      <header className="lib-head">
        <h1>The field library</h1>
        {all && (
          <p className="stats hand">
            {stats.n} listening{stats.n === 1 ? '' : 's'} · {fmtTime(stats.secs)} of sound · {stats.birdLabels} distinct bird sound classes
            <span className="note"> (sound classes, not species)</span>
          </p>
        )}
      </header>

      <div className="lib-tools">
        <label className="searchbox">
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><circle cx="10" cy="10" r="6.5" fill="none" stroke="currentColor" strokeWidth="1.6" /><path d="M15 15 L21 21.5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" /></svg>
          <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names, places, sounds" aria-label="Search the library" />
        </label>
        <div className="chips">
          <label className="chip">Environment
            <select value={env} onChange={(e) => setEnv(e.target.value)}><option value="">any</option>{envs.map((x) => <option key={x}>{x}</option>)}</select>
          </label>
          {colls.length > 0 && (
            <label className="chip">Collection
              <select value={coll} onChange={(e) => setColl(e.target.value)}><option value="">any</option>{colls.map((x) => <option key={x}>{x}</option>)}</select>
            </label>
          )}
          <label className="chip">From <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
          <label className="chip">To <input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
          {[['bird', 'Has birds'], ['human', 'Has human noise'], ['machinery', 'Has machinery']].map(([k, l]) => (
            <label key={k} className={`chip toggle ${flags[k] ? 'on' : ''}`}>
              <input type="checkbox" checked={flags[k]} onChange={() => setFlags((f) => ({ ...f, [k]: !f[k] }))} />{l}
            </label>
          ))}
          <label className="chip">Sort
            <select value={sort} onChange={(e) => setSort(e.target.value)}>
              <option value="date">date</option><option value="detections">detection count</option><option value="duration">duration</option>
            </select>
          </label>
        </div>
      </div>

      {all && all.length === 0 && (
        <div className="lib-empty">
          <p className="hand big">The board is bare.</p>
          <p>Saved listenings are pinned here. Everything stays in this browser.</p>
          <Stamp to="/" tilt={-1}>Feed the horn</Stamp>
        </div>
      )}

      <ul className="cork">
        {shown.map((r, i) => (
          <li key={r.id} className="card" style={{ '--r': `${((i * 37) % 7) - 3}deg` }}
            draggable onDragStart={(e) => { e.dataTransfer.setData(DRAG_TYPE, r.id); e.dataTransfer.effectAllowed = 'copy'; setDragging(true); }}
            onDragEnd={() => setDragging(false)}
            onContextMenu={(e) => { e.preventDefault(); setMenu({ x: e.clientX, y: e.clientY, rec: r }); }}
            {...longPress(r)}>
            <i className="pin tl" aria-hidden="true" /><i className="pin tr" aria-hidden="true" />
            <Link to={`/library/${r.id}`} draggable="false">
              <Thumb blob={r.thumbnailBlob} alt={`Painting of ${r.name}`} />
            </Link>
            <div className="caption hand">
              <strong>{r.name}</strong>
              <span>{new Date(r.recordedAt || r.createdAt).toLocaleDateString()} · {r.environmentType || 'environment not set'} · {r.eventCount} detection{r.eventCount === 1 ? '' : 's'}{r.collection ? ` · ${r.collection}` : ''}</span>
            </div>
            <button className="more" aria-label={`Actions for ${r.name}`} onClick={(e) => { const b = e.currentTarget.getBoundingClientRect(); setMenu({ x: b.left, y: b.bottom, rec: r }); }}>⋯</button>
            {busy === r.id && <span className="busy hand">setting type…</span>}
          </li>
        ))}
      </ul>

      {all && all.length > 1 && (
        <div className={`tray ${dragging ? 'live' : ''}`} aria-label="Compare tray">
          <span className="hand">Compare:</span>
          {['left', 'right'].map((side) => (
            <div key={side} className={`slot ${tray[side] ? 'full' : ''}`} {...dropOn(side)}>
              {tray[side] ? <>{tray[side].name} <button className="x" aria-label={`Clear ${side}`} onClick={() => setTray((t) => ({ ...t, [side]: null }))}>×</button></> : `drop a painting (${side})`}
            </div>
          ))}
          <button className="stamp small" disabled={!tray.left || !tray.right}
            onClick={() => navigate(`/compare?left=${tray.left.id}&right=${tray.right.id}`)}>Compare</button>
        </div>
      )}

      <ContextMenu menu={menu} onAction={action} onClose={() => setMenu(null)} />
      <Dialog open={!!dialog} title={dialog?.kind === 'delete' ? 'Delete this listening?' : dialog?.kind === 'rename' ? 'Rename' : 'Move to collection'} onClose={() => setDialog(null)}>
        {dialog && (
          <form onSubmit={confirmDialog}>
            {dialog.kind === 'delete' ? (
              <p>“{dialog.rec.name}” and its analysis will be removed from this browser.</p>
            ) : (
              <input autoFocus value={dialog.value} onChange={(e) => setDialog({ ...dialog, value: e.target.value })}
                placeholder={dialog.kind === 'collection' ? 'Collection name (empty to remove)' : 'Name'} aria-label={dialog.kind === 'rename' ? 'New name' : 'Collection name'} />
            )}
            <div className="row">
              <button type="submit" className="stamp small">{dialog.kind === 'delete' ? 'Delete' : 'Save'}</button>
              <button type="button" className="stamp small ghost" onClick={() => setDialog(null)}>Cancel</button>
            </div>
          </form>
        )}
      </Dialog>
      <Footer />
    </main>
  );
}
