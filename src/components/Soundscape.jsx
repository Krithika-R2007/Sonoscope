import { useEffect, useRef, useState } from 'react';
import { renderScene, makePaper, hitTest, plot, tOfX, hzOfY } from '../lib/paint';
import { CATS, CAT_ORDER } from '../lib/categories';

export function describeScene(scene) {
  const ev = scene.events || [];
  if (!ev.length) return `Soundscape painting of ${Math.round(scene.duration)} seconds. No sound events are shown yet.`;
  const parts = CAT_ORDER.map((c) => [c, ev.filter((e) => e.category === c)]).filter(([, l]) => l.length)
    .map(([c, l]) => {
      const hz = l.map((e) => e.dominantHz).filter(Boolean).sort((a, b) => a - b);
      const band = hz.length ? `, around ${Math.round(hz[hz.length >> 1])} Hz` : '';
      return `${l.length} ${CATS[c].name.toLowerCase()}${band}`;
    });
  return `Soundscape painting of ${Math.round(scene.duration)} seconds on a frequency axis from 50 Hz to 16 kHz: ${parts.join('; ')}.`;
}

/**
 * getTime(): current media time. Creatures bloom as time passes their start.
 * instant: draw everything fully (reduced motion, thumbnails, comparison).
 */
export default function Soundscape({
  scene, getTime, instant = false, contrast = false, hoverId, selectedId,
  onHover, onPick, onSeek, onBandHover, playhead = true, className = '', label, live,
}) {
  const wrap = useRef(null);
  const cv = useRef(null);
  const [size, setSize] = useState({ W: 0, H: 0 });
  const [fontsReady, setFontsReady] = useState(false);
  const paper = useRef(null);
  const last = useRef('');
  const props = useRef({});
  props.current = { scene, getTime, instant, hoverId, selectedId, playhead, contrast, live };
  const drawn = useRef({ scene, t: 0 });

  useEffect(() => {
    document.fonts?.load('15px Caveat').then(() => setFontsReady(true), () => setFontsReady(true));
  }, []);

  useEffect(() => {
    const el = wrap.current;
    const ro = new ResizeObserver(([e]) => {
      const r = e.contentRect;
      setSize({ W: Math.round(r.width), H: Math.round(r.height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const { W, H } = size;
    if (!W || !H) return undefined;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const c = cv.current;
    c.width = Math.round(W * dpr); c.height = Math.round(H * dpr);
    paper.current = makePaper(W, H, dpr, { contrast });
    last.current = '';
    const ctx = c.getContext('2d');
    let raf;
    const loop = () => {
      const p = props.current;
      // Live listening hands over a fresh, time-shifted scene every frame.
      const fr = p.live ? p.live() : null;
      const sc = fr ? fr.scene : p.scene;
      const t = fr ? fr.t : p.getTime();
      const tc = p.instant && !fr ? sc.duration : t;
      const key = fr ? Math.random() : `${t.toFixed(3)}|${p.hoverId}|${p.selectedId}|${sc.events?.length}|${sc.noise?.db?.length}|${p.instant}`;
      if (key !== last.current) {
        last.current = key;
        drawn.current = { scene: sc, t: tc };
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        renderScene(ctx, W, H, sc, tc, {
          paper: paper.current, instant: p.instant, hoverId: p.hoverId, selectedId: p.selectedId, playhead: false, contrast: p.contrast,
          bloomOf: fr?.bloomOf, edgeFade: fr?.edgeFade,
        });
        if (p.playhead) {
          const pl = plot(W, H);
          const x = pl.x + (Math.min(t, sc.duration) / Math.max(1e-6, sc.duration)) * pl.w;
          ctx.strokeStyle = 'rgba(30,22,16,0.8)';
          ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(x, pl.y - 4); ctx.lineTo(x + 0.6, pl.y + pl.h + 4); ctx.stroke();
        }
      }
      raf = requestAnimationFrame(loop);
    };
    loop();
    return () => cancelAnimationFrame(raf);
  }, [size, contrast, fontsReady]);

  const at = (e) => {
    const r = cv.current.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top];
  };
  const hit = (e) => {
    const [x, y] = at(e);
    const { scene: sc, t } = drawn.current;
    return { ev: hitTest(sc.events || [], x, y, size.W, size.H, sc.duration, t), x, y };
  };

  return (
    <div ref={wrap} className={`soundscape ${className}`}>
      <canvas
        ref={cv}
        role="img"
        aria-label={label || describeScene(scene)}
        style={{ cursor: hoverId ? 'pointer' : onSeek ? 'crosshair' : 'default' }}
        onPointerMove={(e) => {
          const { ev, y } = hit(e);
          onHover?.(ev?.id || null);
          onBandHover?.(hzOfY(y, plot(size.W, size.H)));
        }}
        onPointerLeave={() => { onHover?.(null); onBandHover?.(null); }}
        onClick={(e) => {
          const { ev, x } = hit(e);
          if (ev) onPick?.(ev);
          else onSeek?.(tOfX(x, scene.duration, plot(size.W, size.H)));
        }}
      />
    </div>
  );
}
