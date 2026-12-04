import { useId } from 'react';

// Watercolor phonautograph after the 1859 Koenig instrument: copper horn opening right, brass ring
// and membrane at its narrow end, a soot drum on a crank axle, cast-iron stands, a wooden board.
// The watercolor look comes from static SVG filters defined once; only transform/opacity animate.

export const PARTS = {
  horn: 'The horn gathers sound and narrows it onto the membrane.',
  membrane: 'A thin membrane at the narrow end vibrates with the air.',
  stylus: 'A stiff bristle on the membrane scratches each vibration.',
  drum: 'Paper blackened with lamp soot, wrapped round the drum, takes the scratch.',
  crank: 'The crank turns the drum and screws it sideways, so the trace becomes a spiral line.',
};

const TRACE = (() => {
  // A scribbled line along the drum, pre-authored.
  let d = 'M 292 238';
  for (let x = 292; x <= 418; x += 2) {
    const y = 238 + Math.sin(x * 0.55) * 4 * Math.sin(x * 0.07) + Math.sin(x * 1.7) * 1.6;
    d += ` L ${x} ${y.toFixed(1)}`;
  }
  return d;
})();

export default function Phonautograph({ className = '', trace = null, blot = false, labels = false, onPart, title = 'Watercolor of a phonautograph: a copper horn on cast-iron stands, a soot drum turned by a crank, on a wooden board.', traceRef }) {
  const uid = useId().replace(/:/g, '');
  const f = (n) => `${n}-${uid}`;
  const url = (n) => `url(#${f(n)})`;
  const hot = (part, children) => (labels ? (
    <g className="hot" data-part={part} tabIndex={0} role="button" aria-label={`${part}: ${PARTS[part]}`}
      onMouseEnter={() => onPart?.(part)} onFocus={() => onPart?.(part)} onMouseLeave={() => onPart?.(null)} onBlur={() => onPart?.(null)}>
      {children}
    </g>
  ) : null);

  return (
    <svg className={`phono ${className}`} viewBox="0 0 1000 700" role="img" aria-label={title}>
      <defs>
        <filter id={f('wc')} x="-8%" y="-8%" width="116%" height="116%">
          <feTurbulence type="fractalNoise" baseFrequency="0.03" numOctaves="2" seed="4" result="n" />
          <feDisplacementMap in="SourceGraphic" in2="n" scale="6" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id={f('bleed')} x="-20%" y="-20%" width="140%" height="140%">
          <feGaussianBlur stdDeviation="7" />
        </filter>
        <linearGradient id={f('copper')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#c47d42" />
          <stop offset="0.35" stopColor="#a8652e" />
          <stop offset="1" stopColor="#5e3416" />
        </linearGradient>
        <linearGradient id={f('brass')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#d8b46a" />
          <stop offset="1" stopColor="#8a6a2c" />
        </linearGradient>
        <linearGradient id={f('wood')} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#b3622e" />
          <stop offset="1" stopColor="#7a3a17" />
        </linearGradient>
        <linearGradient id={f('drumg')} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#9a6a3c" />
          <stop offset="1" stopColor="#4d2f17" />
        </linearGradient>
        <radialGradient id={f('mouth')} cx="0.4" cy="0.45" r="0.7">
          <stop offset="0" stopColor="#efe9dc" />
          <stop offset="1" stopColor="#cfc6b3" />
        </radialGradient>
      </defs>

      {/* soft shadow pooled on the paper */}
      <ellipse cx="520" cy="640" rx="430" ry="30" fill="#5a4630" opacity="0.12" filter={url('bleed')} />

      {/* ---------- wooden base ---------- */}
      <g className="part base">
        <g opacity="0.35" filter={url('bleed')}>
          <path d="M115 495 L400 385 L915 448 L720 612 Z" fill="#8b4a20" />
        </g>
        <g filter={url('wc')}>
          <path d="M115 495 L720 612 L720 648 L115 530 Z" fill="#6e3414" opacity="0.88" />
          <path d="M720 612 L915 448 L915 480 L720 648 Z" fill="#5a2a10" opacity="0.88" />
          <path d="M115 495 L400 385 L915 448 L720 612 Z" fill={url('wood')} opacity="0.9" />
          <path d="M150 494 L410 398 L870 452 L708 590 Z" fill="none" stroke="#5a2a10" strokeOpacity="0.35" strokeWidth="2" />
          {[0.2, 0.4, 0.6, 0.8].map((k) => (
            <path key={k} d={`M${115 + 285 * k} ${495 - 110 * k} L${720 + 195 * k} ${612 - 164 * k}`} stroke="#4a2008" strokeOpacity="0.16" strokeWidth="1.2" />
          ))}
          {[[125, 520], [700, 640], [895, 470]].map(([x, y], i) => (
            <path key={i} d={`M${x} ${y} l28 6 l0 34 l-28 -6 Z`} fill="#4a2008" opacity="0.8" />
          ))}
          <path d="M115 495 L720 612 L915 448" fill="none" stroke="#e3b07a" strokeOpacity="0.4" strokeWidth="2" />
        </g>
      </g>

      {/* ---------- cast-iron A-frame stand under the axle ---------- */}
      <g className="part iron" filter={url('wc')} fill="none" stroke="#221d1a" strokeLinecap="round" strokeLinejoin="round" opacity="0.92">
        {/* trestle: two cast legs splaying from a bearing, with a cross-tie and flat feet */}
        <path d="M232 288 C 226 340, 206 410, 184 474" strokeWidth="8" />
        <path d="M246 288 C 252 340, 272 410, 292 478" strokeWidth="8" />
        <path d="M212 404 C 228 396, 252 396, 268 406" strokeWidth="5" />
        <path d="M198 440 C 210 428, 222 432, 220 444" strokeWidth="4" />
        <path d="M280 444 C 268 432, 256 436, 258 448" strokeWidth="4" />
        <path d="M166 480 L 204 484" strokeWidth="7" />
        <path d="M276 486 L 316 490" strokeWidth="7" />
        <path d="M300 488 L 456 466" strokeWidth="6" />
      </g>
      <g className="part" filter={url('wc')}>
        <circle cx="239" cy="282" r="11" fill="#2b2420" />
        <circle cx="239" cy="282" r="5" fill="#8a6a2c" />
      </g>

      {/* ---------- ornate scroll supports under the horn ---------- */}
      <g className="part iron" filter={url('wc')} fill="none" stroke="#221d1a" strokeLinecap="round" opacity="0.92">
        <path d="M450 470 C 440 420, 470 380, 500 352 C 520 334, 512 314, 492 318" strokeWidth="9" />
        <path d="M520 488 C 520 440, 560 410, 590 400 C 612 392, 606 370, 588 372" strokeWidth="9" />
        <path d="M600 520 C 600 470, 640 430, 676 396 C 690 382, 684 362, 668 366" strokeWidth="9" />
        <path d="M470 470 L 690 430" strokeWidth="7" />
        <path d="M545 455 C 560 440, 580 444, 584 458 C 588 472, 572 478, 566 470" strokeWidth="6" />
        <path d="M640 500 C 655 485, 676 490, 678 504 C 680 518, 662 520, 658 512" strokeWidth="6" />
        <path d="M676 396 L 700 430 L 706 470" strokeWidth="8" />
      </g>

      {/* small brass post */}
      <g className="part" filter={url('wc')}>
        <rect x="404" y="384" width="10" height="56" fill={url('brass')} opacity="0.9" />
        <ellipse cx="409" cy="382" rx="15" ry="6" fill="#d8b46a" opacity="0.9" />
        <ellipse cx="409" cy="442" rx="18" ry="6" fill="#8a6a2c" opacity="0.85" />
      </g>

      {/* ---------- crank ---------- */}
      <g className="part crank" filter={url('wc')}>
        <path d="M152 290 L320 266" stroke="#3a2a1e" strokeWidth="11" strokeLinecap="round" />
        <path d="M258 274 L300 268" stroke="#7a5a3a" strokeWidth="13" strokeLinecap="round" opacity="0.8" />
        <path d="M152 290 L136 356" stroke="#5a5250" strokeWidth="9" strokeLinecap="round" />
        <path d="M66 368 C 62 380, 74 392, 92 388 L 132 380 C 142 376, 142 362, 132 360 L 92 356 C 74 354, 66 360, 66 368 Z" fill="#b8642a" />
        <path d="M74 366 C 90 360, 116 360, 132 364" stroke="#e8a46a" strokeOpacity="0.6" strokeWidth="2" fill="none" />
      </g>
      {hot('crank', <path d="M60 340 L170 260 L330 250 L330 290 L150 400 L56 400 Z" fill="transparent" />)}

      {/* ---------- drum (soot cylinder) ---------- */}
      <g className="part drum">
        <g opacity="0.3" filter={url('bleed')}><rect x="290" y="198" width="140" height="132" fill="#4d2f17" /></g>
        <g filter={url('wc')}>
          <path d="M305 205 L425 198 L432 332 L305 332 Z" fill={url('drumg')} opacity="0.92" />
          <rect x="300" y="216" width="122" height="44" fill="#141110" opacity="0.82" className="soot" />
          <ellipse cx="305" cy="268" rx="40" ry="64" fill="#2b2420" opacity="0.92" />
          <ellipse cx="305" cy="268" rx="40" ry="64" fill="none" stroke={url('brass')} strokeWidth="9" />
          <g stroke="#c8a258" strokeWidth="7" strokeLinecap="round" opacity="0.95">
            <path d="M305 268 L282 220" /><path d="M305 268 L332 222" /><path d="M305 268 L278 314" /><path d="M305 268 L330 318" />
          </g>
          <circle cx="305" cy="268" r="8" fill="#d8b46a" />
          <path d="M320 208 C 360 204, 400 202, 426 200" stroke="#e0b27a" strokeOpacity="0.4" strokeWidth="3" fill="none" />
        </g>
        {trace != null && (
          <g className="trace-on-drum">
            <path ref={traceRef} d={TRACE} fill="none" stroke="#efe6d4" strokeWidth="1.4" pathLength="1"
              strokeDasharray="1" strokeDashoffset={1 - Math.max(0, Math.min(1, trace))} opacity="0.95" />
          </g>
        )}
      </g>
      {hot('drum', <rect x="262" y="196" width="140" height="140" fill="transparent" />)}

      {/* ---------- horn ---------- */}
      <g className="part horn">
        <g opacity="0.35" filter={url('bleed')}><path d="M420 205 L790 110 L790 405 L420 312 Z" fill="#7a4220" /></g>
        <g filter={url('wc')}>
          <path d="M420 206 L788 108 C 800 200, 800 320, 788 406 L420 312 Z" fill={url('copper')} opacity="0.92" />
          <path className="horn-deep" d="M420 206 L788 108 C 800 200, 800 320, 788 406 L420 312 Z" fill="#5e2e10" opacity="0" />
          <path d="M440 214 L770 128" stroke="#f0b27a" strokeOpacity="0.45" strokeWidth="5" />
          <path d="M440 300 L770 392" stroke="#3a1a08" strokeOpacity="0.3" strokeWidth="4" />
          <path d="M520 190 C 540 185, 556 182, 566 180" stroke="#efe6d4" strokeOpacity="0.5" strokeWidth="2" />
          <path d="M610 168 l 6 -2 M 640 162 l 4 -1 M 560 300 l 6 2" stroke="#efe6d4" strokeOpacity="0.6" strokeWidth="2" />
          <path d="M600 316 L 680 336 L 676 362 L 598 340 Z" fill={url('brass')} opacity="0.75" />
          <ellipse cx="790" cy="257" rx="46" ry="149" fill={url('mouth')} transform="rotate(4 790 257)" />
          <ellipse cx="790" cy="257" rx="46" ry="149" fill="none" stroke="#5e3416" strokeWidth="5" transform="rotate(4 790 257)" />
          {[[780, 190, 6, 14], [795, 236, 4, 22], [770, 300, 5, 10], [802, 330, 3, 14], [786, 150, 3, 6], [774, 258, 2, 8]].map(([x, y, rx, ry], i) => (
            <ellipse key={i} cx={x} cy={y} rx={rx} ry={ry} fill="#2b2420" opacity="0.7" />
          ))}
        </g>
      </g>
      {hot('horn', <path d="M430 200 L800 100 L830 410 L430 320 Z" fill="transparent" />)}

      {/* ---------- membrane ring and stylus ---------- */}
      <g className="part membrane" filter={url('wc')}>
        <ellipse cx="422" cy="259" rx="14" ry="58" fill={url('brass')} opacity="0.95" />
        <ellipse cx="418" cy="259" rx="7" ry="48" fill="#e9dfc8" opacity="0.85" />
      </g>
      <g className="ripple" aria-hidden="true">
        {[0, 1, 2].map((i) => <ellipse key={i} cx="418" cy="259" rx="7" ry="46" fill="none" stroke="#3a2a1e" strokeWidth="1.2" style={{ animationDelay: `${i * 0.35}s` }} />)}
      </g>
      {hot('membrane', <ellipse cx="420" cy="259" rx="22" ry="60" fill="transparent" />)}
      <g className="part stylus">
        <path d="M414 226 L 396 214 L 386 216" stroke="#1a1410" strokeWidth="1.5" fill="none" strokeLinecap="round" />
        <circle cx="386" cy="216" r="1.6" fill="#1a1410" />
      </g>
      {hot('stylus', <circle cx="396" cy="216" r="18" fill="transparent" />)}
      {blot && (
        <g className="blot" style={{ transformOrigin: '386px 222px' }}>
          <path d="M386 210 C 404 206, 414 220, 404 232 C 418 240, 400 254, 388 244 C 376 256, 360 242, 370 232 C 356 222, 372 206, 386 210 Z" fill="#14100c" opacity="0.88" filter={url('wc')} />
        </g>
      )}


      <text x="905" y="672" className="pencil" textAnchor="end">Scott, 1857.</text>
    </svg>
  );
}
