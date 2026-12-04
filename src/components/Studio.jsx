import { useCallback, useState } from 'react';
import Soundscape from './Soundscape';
import Notebook from './Notebook';
import Report from './Report';
import { Pipeline, Playback } from './Strips';
import { useReducedMotion, useSettings } from '../lib/settings';

// Canvas + notebook + playback + pipeline + report. Shared by /analyze and the library's read-only view.
export default function Studio({ analysis, player, stages, classified, ready, pending, onEnvironment, readOnly, children }) {
  const reduced = useReducedMotion();
  const settings = useSettings();
  const [hoverId, setHoverId] = useState(null);
  const [selectedId, setSelectedId] = useState(null);
  const scene = { duration: analysis.meta.duration, events: analysis.events || [], noise: analysis.noise };
  const getTime = useCallback(() => (player ? player.time : 0), [player]);

  const select = (e) => {
    setSelectedId(e.id);
    if (settings.autoplay && player) player.playSegment(e.start, e.end);
  };
  const hear = (e) => { setSelectedId(e.id); player?.playSegment(e.start, e.end); };

  return (
    <div className="studio">
      <div className="studio-main">
        <div className="canvas-col">
          <Soundscape
            scene={scene}
            getTime={getTime}
            instant={reduced}
            contrast={settings.contrast}
            hoverId={hoverId}
            selectedId={selectedId}
            onHover={setHoverId}
            onPick={(e) => { setSelectedId(e.id); player?.seek(e.start); if (player && !player.playing) player.play(e.start); }}
            onSeek={(t) => player?.seek(t)}
            className="main-canvas"
          />
          <div className="under-canvas">
            <Playback player={player} duration={analysis.meta.duration} />
            <button className="stamp small ghost" onClick={() => { setSelectedId(null); player?.seek(0); player?.play(0); }} disabled={!player}>
              Clear canvas
            </button>
          </div>
          {stages && <Pipeline stages={stages} />}
          {!reduced && <p className="hint hand">Creatures bloom as the recording plays. Hover one to find its entry; click to hear it.</p>}
        </div>
        <Notebook
          events={analysis.events || []}
          spec={analysis.dsp?.spec}
          hoverId={hoverId}
          selectedId={selectedId}
          onHover={setHoverId}
          onSelect={select}
          onHear={hear}
          pending={pending}
        />
      </div>
      <Report analysis={analysis} ready={ready} classified={classified} onEnvironment={onEnvironment} readOnly={readOnly} />
      {children}
    </div>
  );
}
