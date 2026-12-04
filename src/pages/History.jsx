import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Phonautograph, { PARTS } from '../components/Phonautograph';
import { Footer, Nav } from '../components/Chrome';

const AUDIO = 'https://upload.wikimedia.org/wikipedia/commons/2/2a/1860-Scott-Au-Clair-de-la-Lune-05-09.ogg';
const AUDIO_PAGE = 'https://commons.wikimedia.org/wiki/File:1860-Scott-Au-Clair-de-la-Lune-05-09.ogg';

function Portrait() {
  return (
    <svg viewBox="0 0 200 240" className="portrait" role="img" aria-label="Stylized watercolor portrait of Édouard-Léon Scott de Martinville">
      <defs>
        <filter id="pw"><feTurbulence type="fractalNoise" baseFrequency="0.04" numOctaves="2" seed="2" /><feDisplacementMap in="SourceGraphic" scale="5" /></filter>
        <filter id="pb"><feGaussianBlur stdDeviation="6" /></filter>
      </defs>
      <ellipse cx="100" cy="120" rx="86" ry="104" fill="#c9b48e" opacity="0.35" filter="url(#pb)" />
      <g filter="url(#pw)">
        <path d="M30 240 C 36 182, 64 166, 100 164 C 136 166, 164 182, 170 240 Z" fill="#2f2a2a" opacity="0.85" />
        <path d="M86 166 L100 196 L114 166 Z" fill="#efe6d4" />
        <path d="M95 172 L100 186 L105 172 Z" fill="#2b2420" />
        <ellipse cx="100" cy="102" rx="38" ry="48" fill="#e2bf9a" opacity="0.92" />
        <path d="M62 92 C 60 54, 86 44, 104 46 C 128 48, 142 64, 138 94 C 132 76, 120 66, 100 66 C 82 66, 68 76, 62 92 Z" fill="#4a3a2e" opacity="0.9" />
        <path d="M64 104 C 60 134, 70 150, 84 156 C 78 140, 74 124, 72 106 Z" fill="#5a4636" opacity="0.85" />
        <path d="M136 104 C 140 134, 130 150, 116 156 C 122 140, 126 124, 128 106 Z" fill="#5a4636" opacity="0.85" />
        <path d="M86 98 q 6 -3 10 0 M 106 98 q 6 -3 10 0" stroke="#3a2a1e" strokeWidth="2" fill="none" />
        <path d="M100 104 q -4 14 2 18" stroke="#a5795a" strokeWidth="1.6" fill="none" />
        <path d="M90 132 q 10 5 20 0" stroke="#8a4a3a" strokeWidth="1.8" fill="none" />
      </g>
    </svg>
  );
}

function StylusLoop() {
  const [paused, setPaused] = useState(false);
  let d = 'M 10 50';
  for (let x = 10; x <= 290; x += 2) d += ` L ${x} ${(50 + Math.sin(x * 0.18) * 14 * Math.sin(x * 0.021) + Math.sin(x * 0.61) * 4).toFixed(1)}`;
  let dig = 'M 10 50';
  for (let x = 10; x <= 290; x += 7) {
    const y = 50 + Math.sin(x * 0.18) * 14 * Math.sin(x * 0.021) + Math.sin(x * 0.61) * 4;
    dig += ` L ${x} ${y.toFixed(1)} L ${x + 7} ${y.toFixed(1)}`;
  }
  return (
    <figure className={`stylus-loop ${paused ? 'paused' : ''}`}>
      <svg viewBox="0 0 300 120" role="img" aria-label="Animation: a stylus scratches a wavy line on a sooty drum; the line then lifts and becomes a stepped digital waveform.">
        <rect x="4" y="16" width="292" height="68" rx="6" className="sootband" />
        <path d={d} pathLength="1" className="analog" />
        <path d={dig} className="digital" />
        <g className="pen"><path d="M0 -26 L 0 -4" /><circle r="2.2" /></g>
      </svg>
      <figcaption>
        The principle, looped: the stylus draws the vibration; SONOSCOPE reads the line as numbers.
        <button className="ink-link" onClick={() => setPaused((p) => !p)} aria-pressed={paused}>{paused ? 'play' : 'pause'}</button>
      </figcaption>
    </figure>
  );
}

function Taped({ year, title, children, tilt = 0 }) {
  const ref = useRef(null);
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setShown(true); io.disconnect(); } }, { threshold: 0.2 });
    io.observe(ref.current);
    return () => io.disconnect();
  }, []);
  return (
    <article ref={ref} className={`taped ${shown ? 'in' : ''}`} style={{ '--tilt': `${tilt}deg` }}>
      <i className="tape" aria-hidden="true" />
      <h3><span className="year">{year}</span> {title}</h3>
      {children}
    </article>
  );
}

function OldVoice() {
  const ref = useRef(null);
  const [state, setState] = useState('idle'); // idle | loading | playing | paused | error
  const years = new Date().getFullYear() - 1860;
  const play = () => {
    const a = ref.current;
    if (!a.src) { a.src = AUDIO; setState('loading'); }
    if (a.paused) a.play().then(() => setState('playing')).catch(() => setState('error'));
    else { a.pause(); setState('paused'); }
  };
  return (
    <div className="oldvoice">
      <button className="play-1860" onClick={play} aria-label={state === 'playing' ? 'Pause the 1860 recording' : 'Play the 1860 recording'}>
        {state === 'playing' ? '❚❚' : '▶'}
      </button>
      <div>
        <p className="hand big">A voice {years} years old.</p>
        <p className="small">From the 2008 reconstruction by First Sounds, at the speed corrected in 2009. Public domain, via <a href={AUDIO_PAGE} target="_blank" rel="noreferrer">Wikimedia Commons</a>.</p>
        {state === 'loading' && <p className="small">Fetching about 200 kB…</p>}
        {state === 'error' && <p className="reason">The recording could not be loaded. It needs a connection the first time.</p>}
      </div>
      <audio ref={ref} preload="none" onEnded={() => setState('idle')} onError={() => setState('error')} />
    </div>
  );
}

// Two traces on one strip: the wavering voice, and the steady tuning-fork line that keeps time.
function Timecode() {
  let voice = 'M 4 30', fork = 'M 4 64';
  for (let x = 4; x <= 316; x += 2) {
    voice += ` L ${x} ${(30 + Math.sin(x * 0.21) * 9 * Math.sin(x * 0.017 + 1) + Math.sin(x * 0.73) * 3).toFixed(1)}`;
    fork += ` L ${x} ${(64 + Math.sin(x * 0.9) * 4).toFixed(1)}`;
  }
  return (
    <figure className="timecode">
      <svg viewBox="0 0 320 84" role="img" aria-label="Sketch of an 1860 phonautogram: a wavering voice trace above a steady tuning-fork trace.">
        <rect x="0" y="0" width="320" height="84" rx="4" className="sootband" />
        <path d={voice} className="t-voice" />
        <path d={fork} className="t-fork" />
      </svg>
      <figcaption>Voice above, tuning fork below. The fork vibrates at a fixed rate, so its wiggles mark time even when the hand turning the drum speeds up or slows down. Sketch, not a scan.</figcaption>
    </figure>
  );
}

function Era({ children }) {
  return <h2 className="era hand">{children}</h2>;
}

function Timeline() {
  return (
    <div className="notes-col">
      <Era>Before the phonautograph</Era>
      <Taped year="1807" title="Thomas Young traces a vibration" tilt={-0.8}>
        <p>In his <em>Course of Lectures on Natural Philosophy</em>, the English physician and physicist Thomas Young described fixing a point to a vibrating body and letting it trace its motion on a turning drum. It was a way to see a vibration and count it. It recorded the vibrating body, not sound travelling through the air.</p>
      </Taped>
      <Taped year="1843" title="Duhamel’s vibroscope" tilt={0.9}>
        <p>The French mathematician Jean-Marie Duhamel let a stylus on a tuning fork scratch a smoked cylinder that a screw moved sideways as it turned. The trace became a long spiral instead of overwriting itself. Scott’s drum, and later the phonograph’s, used the same screw.</p>
      </Taped>

      <Era>Scott’s instrument</Era>
      <Taped year="1857" title="The sealed letter and the patent" tilt={-1.2}>
        <p>On 26 January 1857 Scott sent the Académie des sciences a sealed letter, <em>Principes de phonautographie</em>, describing a device that recorded sound as tracings on paper coated with lamp-black. On 25 March 1857 he received a French patent. A horn gathered sound onto a membrane, and a bristle on the membrane scratched its vibrations into soot on paper wrapped round a hand-turned drum. Unlike Young’s and Duhamel’s tracers, it recorded sound as it arrived through the air.</p>
      </Taped>
      <Taped year="1859" title="Koenig builds it for laboratories" tilt={0.7}>
        <p>Scott worked with the Paris instrument maker Rudolph Koenig, who manufactured and sold the instrument to scientists and teaching laboratories as the Scott–Koenig phonautograph. Scott filed an addition to his patent the same year. The instrument drawn on this site follows the Koenig pattern: a large horn, a membrane at its narrow end, and a drum on a crank.</p>
      </Taped>
      <Taped year="1860" title="The recording" tilt={1}>
        <p>On 9 April 1860 Scott recorded a voice singing the opening of the French folk song “Au clair de la lune”. By then he ran a tuning fork beside the stylus, so a second, steady trace ran under the voice. Scott meant it as a clock. A century and a half later it became the key to playing the paper back at the right speed. His phonautograms from 1857 have no such trace, and their melodies cannot be recovered.</p>
        <Timecode />
        <OldVoice />
        <p className="small">The paper stayed in the archives of the Académie des sciences in Paris for almost 150 years.</p>
      </Taped>

      <Era>After the phonautograph</Era>
      <Taped year="1874" title="A phonautograph made from a human ear" tilt={-0.9}>
        <p>In Boston, Alexander Graham Bell and the ear surgeon Clarence Blake built an “ear phonautograph” from parts of a human ear taken from a cadaver: eardrum, ossicles and ear canal. A straw attached to the ossicles traced speech onto smoked glass. Bell meant it as a tool for teaching deaf students to speak. It also gave him the insight, a thin membrane moving heavy bones, that led to his telephone patent in 1876.</p>
      </Taped>
      <Taped year="1877" title="Playing the line back" tilt={0.6}>
        <p>On 30 April 1877 the French poet and inventor Charles Cros deposited a sealed envelope at the Académie des sciences describing the “paléophone”. He proposed etching a phonautograph trace into metal so that a stylus could follow it and make the sound again. He never built it. Later that year Thomas Edison made a phonograph that cut sound into tinfoil and played it back. For the first time, a recording could be heard.</p>
      </Taped>
      <Taped year="1878" title="Scott’s protest" tilt={-0.5}>
        <p>Scott, who had never tried to play sound back, saw Edison receive the credit for recording it. He published a pamphlet, <em>Le problème de la parole s’écrivant elle-même</em> (the problem of speech writing itself), arguing that he had been first. He died in Paris on 26 April 1879. That pamphlet later gave the 2008 researchers clues to finding his phonautograms.</p>
      </Taped>

      <Era>Reading sound again</Era>
      <Taped year="1946" title="The sound spectrograph" tilt={0.8}>
        <p>Engineers at Bell Telephone Laboratories built a machine that drew sound as energy over time and frequency: the sound spectrograph, developed during the Second World War and published in the <em>Journal of the Acoustical Society of America</em> in July 1946. Ralph Potter, George Kopp and Harriet Green collected its pictures in <em>Visible Speech</em> (1947). Phonetics was transformed. SONOSCOPE’s painting is a spectrogram drawn in watercolor.</p>
      </Taped>
      <Taped year="1977" title="The soundscape" tilt={-1}>
        <p>The Canadian composer R. Murray Schafer and his World Soundscape Project at Simon Fraser University recorded and studied whole acoustic environments. His book <em>The Tuning of the World</em> (1977) made “soundscape” a working idea. The musician and ecologist Bernie Krause later split a soundscape into biophony (living things), geophony (wind, water, weather) and anthropophony (people and machines). SONOSCOPE’s NDSI index compares the first and last of these.</p>
      </Taped>
      <Taped year="2008" title="The reconstruction" tilt={-0.6}>
        <p>In early 2008 the First Sounds collaborative, led by David Giovannoni with Patrick Feaster and others, located Scott’s phonautograms and scanned them at high resolution. Working with physicist Carl Haber and Earl Cornell at Lawrence Berkeley National Laboratory, they used a “virtual stylus” to follow the scratched line as if it were a record groove and turn it into sound. It was first played in public on 28 March 2008 at Stanford University.</p>
        <p>The first release played too fast and sounded like a woman or a child. In 2009, using the tuning-fork trace and Scott’s notes, the speed was corrected. The singer is now thought to be a man, probably Scott himself, singing slowly.</p>
      </Taped>
      <Taped year="2017" title="A dictionary of sounds" tilt={0.5}>
        <p>Google researchers published AudioSet: about two million ten-second clips from online video, labelled by people against an ontology of 632 sound classes, from “Speech” to “Chirp, tweet” to “Mechanical fan”. YAMNet, the model SONOSCOPE uses to name sounds, was trained on it and recognises 521 of those classes. Its view of the world comes from what people upload, which is one more reason to treat its names as candidates.</p>
      </Taped>
      <Taped year="2026" title="SONOSCOPE" tilt={0.8}>
        <p className="hand big">The phonautograph made sound visible. SONOSCOPE makes it legible.</p>
        <p>Feed it a recording, or let it listen, and it draws the sound on a frequency axis, names what it can, measures what it can’t, and says plainly where its knowledge ends. It can also draw any recording as a phonautogram, in Scott’s own visual language. <Link to="/">Feed the horn</Link>.</p>
      </Taped>

      <section className="sources-block">
        <h2>Sources</h2>
        <ul>
          <li><a href="https://home.nps.gov/edis/learn/historyculture/origins-of-sound-recording.htm" target="_blank" rel="noreferrer">National Park Service, Thomas Edison National Historical Park: Origins of Sound Recording</a></li>
          <li><a href="https://americanhistory.si.edu/explore/stories/trilled-rs-and-dawn-recorded-sound-america" target="_blank" rel="noreferrer">Smithsonian National Museum of American History: Trilled R’s and the dawn of recorded sound in America</a></li>
          <li><a href="https://www.firstsounds.org/sounds/scott.php" target="_blank" rel="noreferrer">First Sounds: the Scott phonautograms (including the tuning-fork timecode)</a></li>
          <li><a href="https://www.academie-sciences.fr/pdf/communique/archives_270308.pdf" target="_blank" rel="noreferrer">Académie des sciences, press release of 27 March 2008 (PDF)</a></li>
          <li><a href="https://www.academie-sciences.fr/pdf/documentation/RA3/files/assets/basic-html/page-35.html" target="_blank" rel="noreferrer">Académie des sciences: Scott’s sealed letter of 26 January 1857</a></li>
          <li><a href="https://pubs.aip.org/asa/jasa/article/123/5_Supplement/3802/647609/Early-use-of-the-Scott-Koenig-phonautograph-for" target="_blank" rel="noreferrer">Journal of the Acoustical Society of America (2008): Early use of the Scott–Koenig phonautograph</a></li>
          <li><a href="https://memory.loc.gov/static/programs/national-recording-preservation-board/documents/phonautograms.pdf" target="_blank" rel="noreferrer">Library of Congress, National Recording Registry: Phonautograms (PDF)</a></li>
          <li><a href="https://books.openedition.org/editionscnrs/2740" target="_blank" rel="noreferrer">CNRS Éditions, <em>Une archéologie du cinéma sonore</em>: from Thomas Young to the first recording instrument</a></li>
          <li><a href="https://journal.sciencemuseum.ac.uk/article/writing-sound/" target="_blank" rel="noreferrer">Science Museum Group Journal: Reconstructing Bell and Blake’s 1874 ear phonautograph</a></li>
          <li><a href="https://www.nature.com/articles/021266a0" target="_blank" rel="noreferrer">Nature (1880), “Physical Notes”: Cros’s sealed packet of April 1877</a></li>
          <li><a href="https://languagelog.ldc.upenn.edu/myl/koenig1946.pdf" target="_blank" rel="noreferrer">Koenig, Dunn and Lacy (1946), “The Sound Spectrograph”, JASA (PDF)</a></li>
          <li><a href="https://www.thecanadianencyclopedia.ca/en/article/world-soundscape-project" target="_blank" rel="noreferrer">The Canadian Encyclopedia: World Soundscape Project</a></li>
          <li><a href="https://research.google.com/audioset/" target="_blank" rel="noreferrer">Google Research: AudioSet</a></li>
          <li><a href="https://www.symmetrymagazine.org/article/december-2009/physicist-revives-oldest-recording-of-the-human-voice" target="_blank" rel="noreferrer">Symmetry magazine (2009): Physicist revives oldest recording of the human voice</a></li>
          <li><a href={AUDIO_PAGE} target="_blank" rel="noreferrer">Wikimedia Commons: 1860 “Au clair de la lune”, 2009 speed correction</a></li>
        </ul>
        <p className="small">The illustration follows a 19th-century phonautograph of the Koenig pattern. The portrait and the tuning-fork sketch are drawings, not likenesses or scans.</p>
      </section>
    </div>
  );
}

export default function History() {
  const [part, setPart] = useState(null);
  return (
    <main className="page history">
      <Nav />
      <div className="spread">
        <section className="leaf left">
          <Portrait />
          <h1>Édouard-Léon Scott de Martinville</h1>
          <p className="hand">1817–1879 · typesetter, Paris · patent of 25 March 1857</p>
          <p>
            Scott set type and corrected proofs for scientific publishers in Paris. He wanted a machine that could write speech
            down the way photography fixed an image: the whole of a conversation, with nothing left out. His phonautograph
            traced the vibrations of the air as a line on paper blackened with lamp soot. It was built to make sound
            visible. Playing it back was not part of the idea.
          </p>
        </section>
        <section className="leaf right">
          <div className="diagram">
            <Phonautograph labels onPart={setPart} title="Labelled diagram of the phonautograph: horn, membrane, stylus, soot drum and crank. Hover or focus a part for its role." />
            <p className="tooltip hand" aria-live="polite">{part ? <><strong>{part}.</strong> {PARTS[part]}</> : 'Hover a part of the instrument.'}</p>
          </div>
          <StylusLoop />
        </section>
      </div>

      <Timeline />
      <Footer />
    </main>
  );
}
