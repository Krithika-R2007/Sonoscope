import { Link, NavLink } from 'react-router-dom';
import { useEffect, useRef } from 'react';

export function Stamp({ children, onClick, to, tilt = 0, small = false, className = '', ...rest }) {
  const cls = `stamp ${small ? 'small' : ''} ${className}`;
  const style = { '--tilt': `${tilt}deg` };
  if (to) return <Link to={to} className={cls} style={style} {...rest}>{children}</Link>;
  return <button type="button" className={cls} style={style} onClick={onClick} {...rest}>{children}</button>;
}

export function CornerLink() {
  return <Link to="/history" className="corner-1857" aria-label="1857: the history of the phonautograph">1857</Link>;
}

export function Nav() {
  return (
    <nav className="topnav" aria-label="Main">
      <NavLink to="/" end>Sonoscope</NavLink>
      <NavLink to="/library">Library</NavLink>
      <NavLink to="/compare">Compare</NavLink>
      <NavLink to="/history">History</NavLink>
      <NavLink to="/about">About</NavLink>
    </nav>
  );
}

export function Footer() {
  return (
    <footer className="footer">
      <p>Audio is processed on your device. Nothing is uploaded unless you choose to save it to the cloud.</p>
      <p className="sources">
        Sound classes by <a href="https://www.kaggle.com/models/google/yamnet" target="_blank" rel="noreferrer">YAMNet</a> (Google, AudioSet ontology).
        {' '}The 1860 recording: <a href="https://www.firstsounds.org/" target="_blank" rel="noreferrer">First Sounds</a>.
        {' '}<Link to="/about">Sources, limits and settings</Link>.
      </p>
      <p className="honest">A first-pass reading of sound, not a calibrated measurement or a survey.</p>
    </footer>
  );
}

export function Dialog({ open, title, children, onClose }) {
  const ref = useRef(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} onCancel={onClose} aria-label={title}>
      <h2>{title}</h2>
      {children}
    </dialog>
  );
}

// Ink-blot progress: a drop spreading inside a circle.
export function Blot({ state, progress = 0, size = 16 }) {
  const p = state === 'done' ? 1 : state === 'running' ? Math.max(0.12, progress) : 0;
  return (
    <svg className={`blot-ind ${state}`} width={size} height={size} viewBox="0 0 20 20" aria-hidden="true">
      <circle cx="10" cy="10" r="8.5" fill="none" stroke="currentColor" strokeWidth="1.2" strokeDasharray={state === 'skipped' ? '2 2' : undefined} />
      {p > 0 && (
        <path
          d="M10 3.2 C 14 3.4, 16.8 6.4, 16.6 10.2 C 16.4 14.2, 13.4 16.9, 9.6 16.7 C 5.6 16.5, 3.2 13.6, 3.4 9.8 C 3.6 6.2, 6.4 3.0, 10 3.2 Z"
          fill="currentColor" style={{ transform: `scale(${p})`, transformOrigin: '10px 10px' }} />
      )}
      {state === 'error' && <path d="M6 6 L14 14 M14 6 L6 14" stroke="#9a2a1a" strokeWidth="1.6" />}
    </svg>
  );
}
