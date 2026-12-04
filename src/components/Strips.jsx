import { useEffect, useState } from 'react';
import { Blot } from './Chrome';
import { fmtTime } from '../lib/events';

const STAGES = [
  ['pre', 'Preprocessing'],
  ['features', 'Feature extraction'],
  ['species', 'Bird species (BirdNET)'],
  ['environment', 'Environmental classification (YAMNet)'],
  ['indices', 'Acoustic indices'],
];

export function Pipeline({ stages }) {
  return (
    <div className="pipeline" aria-label="Analysis queue">
      <ul>
        {STAGES.map(([k, label]) => {
          const s = stages[k] || { state: 'queued' };
          const pct = s.state === 'running' && s.progress != null ? ` — ${Math.round(s.progress * 100)}%` : '';
          const word = { done: 'done', queued: 'queued', error: 'could not run', skipped: 'not in this build', running: '' }[s.state] ?? '';
          return (
            <li key={k} className={s.state}>
              <Blot state={s.state} progress={s.progress} />
              <span className="pl-label">{label}</span>
              <span className="pl-state">{word ? `— ${word}` : pct}</span>
              {s.note && <span className="pl-note">{s.note}</span>}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

export function Playback({ player, duration }) {
  const [, force] = useState(0);
  const [t, setT] = useState(0);
  useEffect(() => {
    if (!player) return undefined;
    player.onchange = () => force((x) => x + 1);
    let raf;
    const tick = () => { setT(player.time); raf = requestAnimationFrame(tick); };
    tick();
    return () => { cancelAnimationFrame(raf); player.onchange = () => {}; };
  }, [player]);
  if (!player) return <div className="playback disabled"><span className="hand">Preparing playback…</span></div>;
  return (
    <div className="playback" role="group" aria-label="Playback">
      <button className="ink-btn" onClick={() => player.toggle()} aria-label={player.playing ? 'Pause' : 'Play'}>
        {player.playing ? (
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 4 h3 v12 h-3z M12 4 h3 v12 h-3z" fill="currentColor" /></svg>
        ) : (
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true"><path d="M5 3 L16 10 L5 17 Z" fill="currentColor" /></svg>
        )}
      </button>
      <span className="time">{fmtTime(t)}</span>
      <input className="scrub" type="range" min="0" max={duration} step="0.01" value={Math.min(t, duration)}
        aria-label="Scrub" aria-valuetext={`${fmtTime(t)} of ${fmtTime(duration)}`}
        onChange={(e) => player.seek(parseFloat(e.target.value))} />
      <span className="time">{fmtTime(duration)}</span>
      <div className="speeds" role="radiogroup" aria-label="Speed">
        {[1, 2, 4].map((r) => (
          <button key={r} role="radio" aria-checked={player.rate === r} className={`speed ${player.rate === r ? 'on' : ''}`} onClick={() => player.setRate(r)}>{r}×</button>
        ))}
      </div>
    </div>
  );
}
