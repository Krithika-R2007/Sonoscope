import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Footer, Nav } from '../components/Chrome';
import { useSettings, setSettings } from '../lib/settings';
import { deleteDatabase } from '../lib/db';
import { cloudConfigured, currentUser, sendMagicLink, signOut, markAllForDeletion } from '../lib/cloud';

function Toggle({ label, checked, onChange, disabled, hint }) {
  return (
    <label className={`setting ${disabled ? 'disabled' : ''}`}>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} disabled={disabled} />
      <span className="box" aria-hidden="true" />
      <span>{label}{hint && <small> {hint}</small>}</span>
    </label>
  );
}

function CloudSync() {
  const s = useSettings();
  const [user, setUser] = useState(null);
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  useEffect(() => { currentUser().then(setUser).catch(() => {}); }, []);

  const toggle = async (on) => {
    if (!on && user) {
      try { const n = await markAllForDeletion(); setMsg(`${n} cloud cop${n === 1 ? 'y was' : 'ies were'} marked for deletion.`); } catch (e) { setMsg(e.message); }
    }
    setSettings({ cloudSync: on });
  };

  if (!cloudConfigured) {
    return (
      <>
        <Toggle label="Cloud sync" checked={false} disabled onChange={() => {}} hint="(not available in this build)" />
        <p className="small">This build has no Supabase project configured, so nothing can leave the device. To enable it, set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY and run supabase.sql in your project.</p>
      </>
    );
  }
  return (
    <>
      <Toggle label="Cloud sync" checked={s.cloudSync} onChange={toggle} hint="(off by default; sends the analysis and painting, never the audio)" />
      {s.cloudSync && !user && (
        <form className="row" onSubmit={async (e) => { e.preventDefault(); try { await sendMagicLink(email); setMsg('Check your email for a sign-in link.'); } catch (err) { setMsg(err.message); } }}>
          <input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="email for a sign-in link" aria-label="Email" />
          <button className="stamp small" type="submit">Send link</button>
        </form>
      )}
      {user && <p className="small">Signed in as {user.email}. <button className="ink-link" onClick={async () => { await signOut(); setUser(null); }}>Sign out</button></p>}
      {msg && <p className="small" role="status">{msg}</p>}
    </>
  );
}

function DeleteAll() {
  const navigate = useNavigate();
  const [step, setStep] = useState(0);
  const [typed, setTyped] = useState('');
  const [done, setDone] = useState('');
  async function go() {
    const results = await Promise.all([deleteDatabase(), deleteDatabase('tensorflowjs')]);
    try { localStorage.clear(); } catch { /* ignore */ }
    try { for (const k of await caches.keys()) await caches.delete(k); } catch { /* no caches */ }
    setDone(results[0] ? 'Everything stored by SONOSCOPE in this browser has been deleted.' : 'Deleted. Close other SONOSCOPE tabs to finish removing the library.');
    setTimeout(() => navigate('/'), 2500);
  }
  if (done) return <p className="hand big" role="status">{done}</p>;
  return (
    <div className="delete-all">
      {step === 0 && <button className="stamp danger" onClick={() => setStep(1)}>Delete all data</button>}
      {step === 1 && (
        <>
          <p>This deletes every saved recording, analysis and painting, your settings, and the cached listening model. It cannot be undone. Type <strong>DELETE</strong> to confirm.</p>
          <div className="row">
            <input value={typed} onChange={(e) => setTyped(e.target.value)} aria-label="Type DELETE to confirm" autoComplete="off" />
            <button className="stamp danger" disabled={typed !== 'DELETE'} onClick={go}>Delete everything</button>
            <button className="stamp small ghost" onClick={() => { setStep(0); setTyped(''); }}>Cancel</button>
          </div>
        </>
      )}
    </div>
  );
}

export default function About() {
  const s = useSettings();
  return (
    <main className="page about">
      <Nav />
      <article className="column">
        <h1>About SONOSCOPE</h1>

        <h2>What this is</h2>
        <p>A field-accessible, first-pass reading of environmental sound. It draws a recording as a watercolor on a frequency axis, names the sounds it recognises, measures relative levels and acoustic indices, and writes a short report you can keep.</p>

        <h2>What this is not</h2>
        <ul>
          <li>Not a calibrated measurement. Levels are dBFS, relative to the file, not dB SPL.</li>
          <li>Not a biodiversity survey. One recording is one moment in one place.</li>
          <li>Not a species identifier, in this build. Bird detections are sound classes such as “Chirp, tweet”. BirdNET is not included.</li>
          <li>Not a substitute for expert assessment. Where it matters, listen yourself or ask someone who knows.</li>
        </ul>

        <h2>How it works</h2>
        <p><strong>Preparation.</strong> The browser decodes the file, averages the channels to mono, resamples it (16 kHz for the classifier, 32 kHz for spectra) and scales it so its loudest sample reaches full scale.</p>
        <p><strong>Spectra.</strong> A short-time Fourier transform with 64 ms Hann windows and 50% overlap gives energy over time and frequency. From it come the spectrogram, octave-band energy, relative levels, and four acoustic indices (ACI, ADI, NDSI and temporal entropy).</p>
        <p><strong>Classification.</strong> <a href="https://www.kaggle.com/models/google/yamnet" target="_blank" rel="noreferrer">YAMNet</a>, a Google model trained on AudioSet, scores 521 sound classes for every 0.96 s window, 0.48 s apart. Scores of 15% or more (25% for miscellaneous sounds) are grouped into events per family; gaps under 0.5 s are joined. An event’s confidence is the mean of its label’s scores. The model (about 15 MB) is fetched once and kept on this device.</p>
        <p><strong>The painting.</strong> Height is frequency on a logarithmic axis, from 50 Hz to 16 kHz. Each event sits at its dominant frequency: the band with the most energy above the recording’s background, within the range typical for that family. Size follows loudness, opacity follows confidence, and softer edges mean lower confidence. The dark wash along the bottom is the energy left over outside the detected events.</p>
        <p><strong>The notes.</strong> Report sentences come from fixed rules over the measurements. No language model writes them.</p>

        <h2>Privacy</h2>
        <p>Audio is processed on your device. Nothing is uploaded unless you switch on cloud sync below, and even then only the analysis and the painting are sent, never the audio. Recordings can contain human speech, including other people’s; think about who is within earshot before you record or save. You can delete everything at the bottom of this page.</p>

        <h2>Credits and sources</h2>
        <ul>
          <li>YAMNet, Google (Apache 2.0), trained on <a href="https://research.google.com/audioset/" target="_blank" rel="noreferrer">AudioSet</a>.</li>
          <li><a href="https://birdnet.cornell.edu/" target="_blank" rel="noreferrer">BirdNET</a> (Cornell Lab of Ornithology and Chemnitz University of Technology): planned for species identification, not included in this build.</li>
          <li><a href="https://github.com/karolpiczak/ESC-50" target="_blank" rel="noreferrer">ESC-50</a> and <a href="https://xeno-canto.org/" target="_blank" rel="noreferrer">Xeno-canto</a>: reference collections of environmental and bird sound, useful for checking results by ear.</li>
          <li>The 1860 recording and its 2008 reconstruction: <a href="https://www.firstsounds.org/" target="_blank" rel="noreferrer">First Sounds</a> and Lawrence Berkeley National Laboratory.</li>
          <li><a href="https://home.nps.gov/edis/learn/historyculture/origins-of-sound-recording.htm" target="_blank" rel="noreferrer">National Park Service</a> and <a href="https://americanhistory.si.edu/explore/stories/trilled-rs-and-dawn-recorded-sound-america" target="_blank" rel="noreferrer">Smithsonian</a> histories of early sound recording.</li>
          <li>Acoustic indices after Pieretti et al. (ACI, 2011), Villanueva-Rivera et al. (ADI, 2011), Kasten et al. (NDSI, 2012) and Sueur et al. (temporal entropy, 2008).</li>
          <li>Type: EB Garamond (Georg Duffner and Octavio Pardo) and Caveat (Impallari Type), SIL Open Font License.</li>
        </ul>

        <h2>Settings</h2>
        <div className="settings">
          <Toggle label="Play a segment when its notebook entry is clicked" checked={s.autoplay} onChange={(v) => setSettings({ autoplay: v })} />
          <label className="setting select">Motion
            <select value={s.motion} onChange={(e) => setSettings({ motion: e.target.value })}>
              <option value="system">follow the system setting</option>
              <option value="reduced">reduced (fades, the painting appears all at once)</option>
              <option value="full">full</option>
            </select>
          </label>
          <Toggle label="High contrast" checked={s.contrast} onChange={(v) => setSettings({ contrast: v })} />
          <label className="setting select">Language
            <select value="en" disabled aria-describedby="lang-note"><option value="en">English</option></select>
            <small id="lang-note"> other languages are not available yet</small>
          </label>
          <CloudSync />
          <p className="small">Settings are saved in this browser as soon as you change them.</p>
        </div>

        <h2>Delete all data</h2>
        <DeleteAll />
      </article>
      <Footer />
    </main>
  );
}
