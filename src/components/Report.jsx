import { useEffect, useRef, useState } from 'react';
import { CATS, CAT_ORDER, ENVIRONMENTS } from '../lib/categories';
import { fmtTime, fmtHz, fmtBand } from '../lib/events';
import { drawSpectrogram, drawWaveform } from '../lib/spectro';
import { CANNOT_TELL } from '../lib/rules';
import { OCTAVES, octaveEdges } from '../lib/dsp';
import { download, detectionsCsv, paintingPng, reportPdf, slug } from '../lib/export';
import { iconUrl } from '../lib/paint';
import { phonautogramPng } from '../lib/phonautogram';

function Fingerprint({ dsp }) {
  const w = useRef(null), s = useRef(null);
  useEffect(() => {
    if (!dsp) return;
    const wc = w.current, sc = s.current;
    const c1 = wc.getContext('2d');
    c1.clearRect(0, 0, wc.width, wc.height);
    drawWaveform(c1, dsp.waveform, { w: wc.width, h: wc.height });
    drawSpectrogram(sc.getContext('2d'), dsp.spec, { w: sc.width, h: sc.height, map: 'soot' });
  }, [dsp]);
  return (
    <div className="fingerprint">
      <canvas ref={w} width="1200" height="90" role="img" aria-label="Waveform of the recording, peak-normalized." />
      <canvas ref={s} width="1200" height="220" role="img" aria-label="Spectrogram from 50 Hz to 16 kHz, drawn as soot on paper: darker is louder." />
      <p className="cap">Above: waveform. Below: spectrogram, 50 Hz–16 kHz on a log axis, 64 ms Hann windows, 50% overlap. Darker is louder.</p>
    </div>
  );
}

const dbf = (v) => (Number.isFinite(v) ? `${v.toFixed(1)} dBFS` : '—');

export default function Report({ analysis, ready, classified, onEnvironment, readOnly }) {
  const [busy, setBusy] = useState('');
  const [exportError, setExportError] = useState('');
  const a = analysis;
  const dsp = a.dsp;
  const events = a.events || [];
  const run = async (kind) => {
    setBusy(kind);
    setExportError('');
    try {
      const base = slug(a.meta.name);
      if (kind === 'pdf') download(await reportPdf(a), `${base}-sonoscope-report.pdf`);
      if (kind === 'png') download(await paintingPng(a), `${base}-painting.png`);
      if (kind === 'phono') download(await phonautogramPng(a), `${base}-phonautogram.png`);
      if (kind === 'csv') download(detectionsCsv(events), `${base}-detections.csv`);
    } catch (e) {
      console.error('export failed', e);
      setExportError(`The export failed: ${e?.message || e}`);
    } finally { setBusy(''); }
  };
  const counts = CAT_ORDER.map((c) => [c, events.filter((e) => e.category === c).length]).filter(([, n]) => n);
  const maxShare = dsp ? Math.max(...dsp.bands.share) : 1;

  return (
    <section className="report plate" aria-label="Report">
      <header className="plate-head">
        <h2>Report of a listening</h2>
        <p className="hand">{a.meta.name}</p>
        <div className="exports">
          <button className="stamp small" disabled={!ready || !!busy} onClick={() => run('pdf')}>{busy === 'pdf' ? 'Setting type…' : 'Download PDF'}</button>
          <button className="stamp small" disabled={!dsp || !!busy} onClick={() => run('png')}>Download watercolor painting (PNG)</button>
          <button className="stamp small" disabled={!dsp || !!busy} onClick={() => run('phono')}>Download phonautogram (PNG)</button>
          <button className="stamp small" disabled={!classified || !!busy} onClick={() => run('csv')}>Download CSV</button>
        </div>
        {exportError && <p className="reason" role="alert">{exportError}</p>}
      </header>

      <div className="plate-grid">
        <article className="sec">
          <h3><span>I.</span> Recording</h3>
          <dl>
            <dt>Duration</dt><dd>{fmtTime(a.meta.duration)} ({a.meta.duration.toFixed(1)} s)</dd>
            <dt>Sample rate</dt><dd>{a.meta.sampleRateKnown === false ? `not in the header (decoded at ${a.meta.sampleRate} Hz)` : `${a.meta.sampleRate} Hz`}, {a.meta.channels} channel{a.meta.channels === 1 ? '' : 's'}</dd>
            <dt>Analysis</dt><dd>16 kHz for the classifier, 32 kHz for spectra</dd>
            <dt>Environment</dt>
            <dd>
              {readOnly ? (a.meta.environment || 'Not specified') : (
                <select value={a.meta.environment || ''} onChange={(e) => onEnvironment?.(e.target.value)} aria-label="Environment type">
                  <option value="">Not specified</option>
                  {a.meta.inferredEnvironment && !ENVIRONMENTS.includes(a.meta.inferredEnvironment.label) && <option>{a.meta.inferredEnvironment.label}</option>}
                  {ENVIRONMENTS.map((x) => <option key={x}>{x}</option>)}
                </select>
              )}
              {a.meta.inferredEnvironment && <span className="note"> inferred: {a.meta.inferredEnvironment.label.toLowerCase()} ({Math.round(a.meta.inferredEnvironment.score * 100)}%)</span>}
            </dd>
            <dt>Recorded</dt><dd>{a.meta.recordedAt ? new Date(a.meta.recordedAt).toLocaleString() : 'Unknown'}{a.meta.recordedAtSource === 'file' ? ' (file date)' : ''}</dd>
          </dl>
        </article>

        <article className="sec wide">
          <h3><span>II.</span> Acoustic fingerprint</h3>
          {dsp ? <Fingerprint dsp={dsp} /> : <p className="hand">Drawing the spectrogram…</p>}
        </article>

        <article className="sec">
          <h3><span>III.</span> Sound identification</h3>
          {!classified && <p className="hand">The classifier is still listening.</p>}
          {classified && !counts.length && <p>No sound events were identified above the confidence threshold.</p>}
          {counts.length > 0 && (
            <ul className="counts">
              {counts.map(([c, n]) => <li key={c}><img src={iconUrl(c)} alt="" width="20" height="20" />{CATS[c].name}: {n}</li>)}
            </ul>
          )}
          {events.length > 0 && (
            <div className="table-wrap">
              <table className="det">
                <caption className="sr-only">All detections</caption>
                <thead><tr><th>Start</th><th>End</th><th>Family</th><th>Label</th><th>Conf.</th><th>Dominant</th></tr></thead>
                <tbody>
                  {events.map((e) => (
                    <tr key={e.id}><td>{fmtTime(e.start)}</td><td>{fmtTime(e.end)}</td><td>{CATS[e.category].one}</td><td>{e.label}</td>
                      <td>{Math.round(e.confidence * 100)}%</td><td>{e.dominantHz ? fmtHz(e.dominantHz) : '—'}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </article>

        <article className="sec">
          <h3><span>IV.</span> Measurements</h3>
          {!dsp ? <p className="hand">Measuring…</p> : (
            <>
              <h4>Relative level</h4>
              <dl className="tight">
                <dt>Lmax</dt><dd>{dbf(dsp.levels.lmax)}</dd>
                <dt>Lmin</dt><dd>{dbf(dsp.levels.lmin)}</dd>
                <dt>Leq</dt><dd>{dbf(dsp.levels.leq)}</dd>
                <dt>A-weighted relative level</dt><dd>{dbf(dsp.levels.laeq)}</dd>
                <dt>File peak (before normalizing)</dt><dd>{dbf(a.meta.peakDb)}</dd>
              </dl>
              <p className="note">100 ms windows on the peak-normalized signal. AES17 convention: a full-scale sine reads 0 dBFS. These are not dB SPL.</p>
              <h4>Frequency distribution</h4>
              <ul className="bars" aria-label="Share of energy per octave band">
                {OCTAVES.map((fc, i) => {
                  const [lo, hi] = octaveEdges(fc);
                  const v = dsp.bands.share[i];
                  return (
                    <li key={fc}>
                      <span className="bl">{fmtBand(lo, hi)}</span>
                      <span className="bar"><i style={{ width: `${(v / maxShare) * 100}%` }} /></span>
                      <span className="bv">{(v * 100).toFixed(1)}%</span>
                    </li>
                  );
                })}
              </ul>
              <h4>Acoustic indices</h4>
              <table className="idx">
                <thead><tr><th>Index</th><th>Value</th><th>What it measures</th></tr></thead>
                <tbody>
                  <tr><td>ACI</td><td>{dsp.indices.aci.toFixed(3)}</td><td>Variation over time within each frequency bin, averaged across bins. Steady noise scores low.</td></tr>
                  <tr><td>ADI</td><td>{dsp.indices.adi.toFixed(2)} <small>/ {dsp.indices.adiMax.toFixed(2)}</small></td><td>Evenness of energy across 1 kHz bands louder than −50 dBFS (Shannon entropy).</td></tr>
                  <tr><td>NDSI</td><td>{dsp.indices.ndsi.toFixed(2)}</td><td>(biophony − anthrophony) / (biophony + anthrophony), using 2–8 kHz and 0.2–2 kHz. From −1 to +1.</td></tr>
                  <tr><td>H</td><td>{dsp.indices.ht.toFixed(2)}</td><td>Temporal entropy of the energy envelope. 0 = one burst, 1 = perfectly even.</td></tr>
                </tbody>
              </table>
            </>
          )}
        </article>

        <article className="sec">
          <h3><span>V.</span> Pattern notes</h3>
          {a.notes?.length ? <ul className="notes">{a.notes.map((n) => <li key={n}>{n}</li>)}</ul> : <p className="hand">Notes are written once measurements arrive.</p>}
          <p className="note">Each sentence is produced by a fixed rule from the measurements above. No text is generated by a language model.</p>
        </article>

        <article className="sec honesty">
          <h3><span>VI.</span> What this cannot tell you</h3>
          <ul>{CANNOT_TELL.map((n) => <li key={n}>{n}</li>)}</ul>
        </article>
      </div>
    </section>
  );
}
