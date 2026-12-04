import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import Phonautograph from '../components/Phonautograph';
import Recorder from '../components/Recorder';
import Thumb from '../components/Thumb';
import { Stamp, CornerLink, Footer } from '../components/Chrome';
import { ACCEPT, validateFile } from '../lib/audio';
import { setPending } from '../lib/settings';
import { listRecordings } from '../lib/db';

export default function Landing() {
  const navigate = useNavigate();
  const fileRef = useRef(null);
  const [drag, setDrag] = useState(false);
  const [recording, setRecording] = useState(false);
  const [error, setError] = useState('');
  const [library, setLibrary] = useState([]);

  useEffect(() => { listRecordings().then((l) => setLibrary(l.slice(0, 8))).catch(() => {}); }, []);

  async function feed(file) {
    if (!file) return;
    setError('');
    try {
      await validateFile(file);
    } catch (e) {
      setError(e.reason || e.message);
      return;
    }
    setPending({ file, name: file.name, source: 'file', recordedAt: file.lastModified ? new Date(file.lastModified).toISOString() : null });
    navigate('/analyze');
  }

  function recorded(blob, seconds) {
    const now = new Date();
    const name = `Listening, ${now.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })} ${now.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
    const ext = blob.type.includes('mp4') ? 'm4a' : blob.type.includes('ogg') ? 'ogg' : 'webm';
    const file = new File([blob], `${name}.${ext}`, { type: blob.type });
    setPending({ file, name, source: 'mic', recordedAt: new Date(now.getTime() - seconds * 1000).toISOString() });
    navigate('/analyze');
  }

  return (
    <main className="page landing">
      <CornerLink />
      <div
        className={`hero ${drag ? 'drag' : ''}`}
        onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => { e.preventDefault(); setDrag(false); feed(e.dataTransfer.files?.[0]); }}
      >
        <Phonautograph className="hero-phono" />
        {drag && <span className="drop-note hand">Let it fall into the horn</span>}
      </div>
      <h1 className="title">SONOSCOPE</h1>
      <p className="tagline">Sound leaves a mark. We read it.</p>
      <div className="stamps">
        <Stamp tilt={-2.2} className="s1" onClick={() => fileRef.current?.click()}>Feed the horn</Stamp>
        <Stamp tilt={1.6} className="s2" onClick={() => setRecording(true)}>Record a listening</Stamp>
        <Stamp tilt={-1.1} className="s2b" to="/analyze?mode=live">Listen live</Stamp>
        <Stamp tilt={-0.8} small className="s3 ghost" to="/history">About the instrument</Stamp>
      </div>
      <input ref={fileRef} type="file" accept={ACCEPT} hidden onChange={(e) => { feed(e.target.files?.[0]); e.target.value = ''; }} />
      <p className="drop-hint small">WAV, MP3, FLAC, OGG or M4A. You can also drop a file on the horn.</p>
      {error && <p className="reason" role="alert">{error}</p>}

      {library.length > 0 && (
        <section className="lib-strip" aria-label="Recent listenings">
          <h2 className="hand">From the field library</h2>
          <ul>
            {library.map((r) => (
              <li key={r.id}>
                <Link to={`/library/${r.id}`}>
                  <Thumb blob={r.thumbnailBlob} alt={`Painting of ${r.name}`} />
                  <span className="hand">{r.name}</span>
                </Link>
              </li>
            ))}
          </ul>
          <Link to="/library" className="ink-link">The whole library →</Link>
        </section>
      )}

      <Footer />
      {recording && <Recorder onDone={recorded} onClose={() => setRecording(false)} />}
    </main>
  );
}
