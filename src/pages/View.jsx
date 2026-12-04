import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import Studio from '../components/Studio';
import { CornerLink, Footer, Nav } from '../components/Chrome';
import { getRecording, getAnalysis } from '../lib/db';
import { decodeBlob } from '../lib/audio';
import { Player } from '../lib/player';

// Read-only replay of a saved listening.
export default function View() {
  const { id } = useParams();
  const [state, setState] = useState({ loading: true });
  const [player, setPlayer] = useState(null);

  useEffect(() => {
    let alive = true, pl = null;
    (async () => {
      const [rec, a] = await Promise.all([getRecording(id), getAnalysis(id)]);
      if (!alive) return;
      if (!rec || !a) { setState({ missing: true }); return; }
      const analysis = { ...a, meta: { ...a.meta, name: rec.name, environment: rec.environmentType || a.meta.environment } };
      setState({ rec, analysis });
      if (rec.audioBlob) {
        try { const buf = await decodeBlob(rec.audioBlob); if (alive) { pl = new Player(buf); setPlayer(pl); } } catch { /* audio unreadable: painting still shows */ }
      }
    })().catch((e) => alive && setState({ error: e.message }));
    return () => { alive = false; pl?.dispose(); };
  }, [id]);

  return (
    <main className="page view">
      <CornerLink />
      <Nav />
      {state.loading && <p className="hand big center">Unpinning the painting…</p>}
      {state.missing && <p className="hand big center">This listening is not in the library. <Link to="/library">Back to the library</Link></p>}
      {state.error && <p className="reason center">{state.error}</p>}
      {state.analysis && (
        <>
          <header className="studio-head">
            <Link to="/library" className="brand">← Library</Link>
            <h1 className="hand">{state.rec.name}</h1>
            <span className="note">Saved {new Date(state.rec.createdAt).toLocaleString()}. Read-only.</span>
          </header>
          <Studio analysis={state.analysis} player={player} classified ready readOnly />
        </>
      )}
      <Footer />
    </main>
  );
}
