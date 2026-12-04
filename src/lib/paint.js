// The watercolor soundscape: paper, guides, noise-floor wash and creatures on a log-frequency axis.
import { CATS, rgba } from './categories.js';
import { F_MIN, F_MAX } from './dsp.js';

export const AXIS = { fmin: 50, fmax: 16000 };
export const GUIDES = [16000, 8000, 4000, 2000, 1000, 500, 250, 125, 60];
export const PAD = { l: 46, r: 14, t: 14, b: 14 };
const LMIN = Math.log10(AXIS.fmin), LMAX = Math.log10(AXIS.fmax);

export const plot = (W, H) => ({ x: PAD.l, y: PAD.t, w: W - PAD.l - PAD.r, h: H - PAD.t - PAD.b });
// y = height * (1 - (log10 f - log10 fmin) / (log10 fmax - log10 fmin))
export const yOfHz = (hz, p) => p.y + p.h * (1 - (Math.log10(Math.max(AXIS.fmin, Math.min(AXIS.fmax, hz))) - LMIN) / (LMAX - LMIN));
export const hzOfY = (y, p) => 10 ** (LMIN + (1 - (y - p.y) / p.h) * (LMAX - LMIN));
export const xOfT = (t, dur, p) => p.x + (Math.max(0, Math.min(dur, t)) / Math.max(dur, 1e-6)) * p.w;
export const tOfX = (x, dur, p) => Math.max(0, Math.min(dur, ((x - p.x) / p.w) * dur));
const guideLabel = (f) => (f >= 1000 ? `${f / 1000}k` : String(f));

function mulberry(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const hashStr = (s) => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };

// ---------- creature shapes (drawn in a 100x100 box) ----------
const SHAPES = {
  bird: (c) => {
    c.moveTo(8, 56); c.quadraticCurveTo(28, 26, 50, 52); c.quadraticCurveTo(72, 26, 92, 56);
    c.quadraticCurveTo(70, 42, 50, 62); c.quadraticCurveTo(30, 42, 8, 56); c.closePath();
    c.moveTo(57, 60); c.ellipse(50, 60, 7, 5, 0, 0, Math.PI * 2);
  },
  insect: (c, r) => {
    for (let i = 0; i < 6; i++) {
      const a = Math.PI * (0.15 + i * 0.14);
      const x = 50 + Math.cos(a) * 34 * (0.9 + r() * 0.2), y = 70 - Math.sin(a) * 30 * (0.9 + r() * 0.2);
      c.moveTo(x + 7, y); c.ellipse(x, y, 7, 3.6, a, 0, Math.PI * 2);
    }
  },
  amphibian: (c) => {
    c.moveTo(82, 60); c.ellipse(50, 60, 32, 20, 0, 0, Math.PI * 2);
    c.moveTo(44, 40); c.arc(36, 40, 8, 0, Math.PI * 2);
    c.moveTo(72, 40); c.arc(64, 40, 8, 0, Math.PI * 2);
  },
  human: (c) => {
    c.moveTo(62, 34); c.ellipse(50, 34, 12, 14, 0, 0, Math.PI * 2);
    c.moveTo(22, 92); c.quadraticCurveTo(26, 56, 50, 54); c.quadraticCurveTo(74, 56, 78, 92); c.closePath();
  },
  water: { stroke: 7, path: (c) => {
    for (let k = 0; k < 3; k++) {
      const y = 36 + k * 15;
      c.moveTo(10, y);
      for (let x = 10; x <= 90; x += 4) c.lineTo(x, y + Math.sin((x + k * 14) / 9) * 5);
    }
  } },
  weather: (c) => {
    for (const [x, y, rr] of [[30, 60, 18], [50, 48, 22], [70, 60, 18], [50, 66, 20]]) { c.moveTo(x + rr, y); c.arc(x, y, rr, 0, Math.PI * 2); }
  },
  machinery: (c) => {
    c.roundRect(8, 42, 84, 24, 8);
    for (let x = 14; x < 90; x += 12) c.rect(x, 36, 6, 7);
  },
  vehicle: (c) => {
    c.moveTo(92, 56); c.ellipse(50, 56, 42, 14, 0, 0, Math.PI * 2);
    c.moveTo(35, 70); c.arc(28, 70, 7, 0, Math.PI * 2);
    c.moveTo(79, 70); c.arc(72, 70, 7, 0, Math.PI * 2);
  },
  other: (c, r) => {
    const k = 9 + Math.floor(r() * 4);
    for (let i = 0; i <= k; i++) {
      const a = (i / k) * Math.PI * 2, rr = 26 + r() * 14;
      const x = 50 + Math.cos(a) * rr, y = 54 + Math.sin(a) * rr * 0.8;
      if (i === 0) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.closePath();
  },
};

const RES = 2; // sprites are drawn at 2x so they stay crisp when scaled up
const BOX = 140, OFF = 20, SPR = BOX * RES;
const canBlurFilter = (() => {
  try { const c = document.createElement('canvas').getContext('2d'); c.filter = 'blur(2px)'; return c.filter === 'blur(2px)'; } catch { return false; }
})();

function blurred(src, px) {
  const out = document.createElement('canvas');
  out.width = src.width; out.height = src.height;
  const c = out.getContext('2d');
  if (canBlurFilter) { c.filter = `blur(${px}px)`; c.drawImage(src, 0, 0); return out; }
  const s = Math.max(1, px * 1.5);
  const tmp = document.createElement('canvas');
  tmp.width = Math.ceil(src.width / s); tmp.height = Math.ceil(src.height / s);
  tmp.getContext('2d').drawImage(src, 0, 0, tmp.width, tmp.height);
  c.imageSmoothingQuality = 'high';
  c.drawImage(tmp, 0, 0, out.width, out.height);
  return out;
}

function makeSprite(cat, variant) {
  const cv = document.createElement('canvas');
  cv.width = cv.height = SPR;
  const c = cv.getContext('2d');
  const r = mulberry(hashStr(cat) + variant * 977);
  const shape = SHAPES[cat];
  const path = typeof shape === 'function' ? shape : shape.path;
  const stroke = typeof shape === 'function' ? 0 : shape.stroke;
  const col = CATS[cat].color;
  const dark = col.map((v) => Math.round(v * 0.62));
  const build = () => { c.beginPath(); path(c, mulberry(hashStr(cat) + variant * 977)); };
  const paint = (style) => {
    if (stroke) { c.lineCap = 'round'; c.lineJoin = 'round'; c.lineWidth = stroke; c.strokeStyle = style; c.stroke(); }
    else { c.fillStyle = style; c.fill(); }
  };
  c.scale(RES, RES);
  c.translate(OFF, OFF);
  // bleed: a soft copy spreading under the shape
  const bleed = document.createElement('canvas');
  bleed.width = bleed.height = SPR;
  const b = bleed.getContext('2d');
  b.scale(RES, RES); b.translate(OFF, OFF); b.beginPath(); path(b, mulberry(hashStr(cat) + variant * 977));
  if (stroke) { b.lineWidth = stroke * 2.2; b.lineCap = 'round'; b.strokeStyle = rgba(col, 0.5); b.stroke(); }
  else { b.fillStyle = rgba(col, 0.45); b.fill(); }
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 0.55; c.drawImage(blurred(bleed, 7 * RES), 0, 0); c.restore();
  // pigment layers, each slightly displaced
  for (let i = 0; i < 3; i++) {
    c.save();
    c.translate(50, 50);
    c.rotate((r() - 0.5) * 0.08);
    c.scale(1 + (r() - 0.5) * 0.08, 1 + (r() - 0.5) * 0.08);
    c.translate(-50 + (r() - 0.5) * 4, -50 + (r() - 0.5) * 4);
    build(); paint(rgba(col, 0.24 + i * 0.05));
    c.restore();
  }
  // pigment pooling at the edge
  build();
  c.lineWidth = stroke ? stroke * 0.35 : 1.6;
  c.strokeStyle = rgba(dark, stroke ? 0.25 : 0.38);
  c.stroke();
  // granulation
  c.setTransform(1, 0, 0, 1, 0, 0);
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 380; i++) {
    c.fillStyle = `rgba(0,0,0,${0.05 + r() * 0.12})`;
    c.fillRect(r() * SPR, r() * SPR, 1 + r() * 1.5, 1 + r() * 1.5);
  }
  return cv;
}

const BLURS = [2, 3.5, 5];
let SPRITES = null;
export function sprites() {
  if (SPRITES) return SPRITES;
  SPRITES = {};
  for (const cat of Object.keys(CATS)) {
    SPRITES[cat] = [0, 1, 2].map((v) => {
      const base = makeSprite(cat, v);
      // blur = 2 + (1 - confidence) * 3 px, at sprite scale (about half that on screen)
      return BLURS.map((px) => blurred(base, (px * RES) / 2));
    });
  }
  return SPRITES;
}

const iconCache = {};
export function iconUrl(cat) {
  if (!iconCache[cat]) {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 48;
    cv.getContext('2d').drawImage(sprites()[cat][0][0], 0, 0, 48, 48);
    iconCache[cat] = cv.toDataURL();
  }
  return iconCache[cat];
}

// ---------- paper ----------
export function makePaper(W, H, dpr = 1, { contrast = false } = {}) {
  const cv = document.createElement('canvas');
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const c = cv.getContext('2d');
  c.scale(dpr, dpr);
  c.fillStyle = '#f7f0e2';
  c.fillRect(0, 0, W, H);
  const p = plot(W, H);
  const floorTop = p.y + p.h * 0.8;
  const g = c.createLinearGradient(0, floorTop - 20, 0, H);
  g.addColorStop(0, 'rgba(120,96,64,0)');
  g.addColorStop(0.25, 'rgba(120,96,64,0.07)');
  g.addColorStop(1, 'rgba(120,96,64,0.12)');
  c.fillStyle = g;
  c.fillRect(0, floorTop - 20, W, H - floorTop + 20);
  // grain
  const r = mulberry(7);
  for (let i = 0; i < (W * H) / 40; i++) {
    c.fillStyle = r() > 0.5 ? `rgba(90,70,40,${r() * 0.05})` : `rgba(255,255,255,${r() * 0.08})`;
    c.fillRect(r() * W, r() * H, 1, 1);
  }
  // guide lines
  c.font = '15px Caveat, cursive';
  c.textBaseline = 'middle';
  c.textAlign = 'right';
  for (const f of GUIDES) {
    const y = yOfHz(f, p);
    c.strokeStyle = contrast ? 'rgba(70,50,30,0.45)' : 'rgba(110,84,54,0.2)';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(p.x, y);
    for (let x = p.x; x <= p.x + p.w; x += 24) c.lineTo(x, y + (r() - 0.5) * 0.8);
    c.stroke();
    c.fillStyle = contrast ? 'rgba(40,28,16,0.95)' : 'rgba(80,60,40,0.75)';
    c.fillText(guideLabel(f), p.x - 8, y);
  }
  c.save();
  c.translate(12, p.y + p.h / 2);
  c.rotate(-Math.PI / 2);
  c.textAlign = 'center';
  c.fillStyle = 'rgba(80,60,40,0.55)';
  c.fillText('frequency (Hz)', 0, 0);
  c.restore();
  return cv;
}

// A long event trails behind its creature as a soft brush stroke across its duration.
function washStroke(c, e, L, x2, alpha) {
  if (x2 <= L.x + 2) return;
  const col = CATS[e.category].color;
  const r = mulberry(hashStr(e.id));
  const h = L.size * 0.22;
  c.save();
  c.lineCap = 'round';
  c.lineJoin = 'round';
  if (canBlurFilter) c.filter = 'blur(2.5px)';
  for (let pass = 0; pass < 3; pass++) {
    const dy = (r() - 0.5) * h * 0.6, ph = r() * 6;
    c.beginPath();
    for (let x = L.x; x <= x2; x += 6) {
      const y = L.y + dy + Math.sin(x * 0.03 + ph) * h * 0.25;
      if (x === L.x) c.moveTo(x, y); else c.lineTo(x, y);
    }
    c.strokeStyle = rgba(col, Math.min(0.5, alpha * (pass === 0 ? 0.22 : 0.13)));
    c.lineWidth = h * (1.2 - pass * 0.3);
    c.stroke();
  }
  c.restore();
}

// ---------- scene ----------
const BLOOM = 0.8;
const isWash = (e) => e.end - e.start > 2.5 || (['machinery', 'vehicle', 'weather'].includes(e.category) && e.end - e.start > 1.5);
const fallbackHz = (cat) => Math.sqrt(CATS[cat].range[0] * CATS[cat].range[1]);
export const eventHz = (e) => e.dominantHz || fallbackHz(e.category);

export function layout(e, W, H, dur) {
  const p = plot(W, H);
  const base = Math.max(34, Math.min(92, H * 0.085));
  const size = base * (1 + (e.amplitude ?? 0.4) * 0.8);
  return { x: xOfT(e.start, dur, p), x2: xOfT(e.end, dur, p), y: yOfHz(eventHz(e), p), size, wash: isWash(e) };
}

export function hitTest(events, px, py, W, H, dur, t) {
  for (let i = events.length - 1; i >= 0; i--) {
    const e = events[i];
    if (e.start > t || e.end < 0) continue;
    const L = layout(e, W, H, dur);
    if (Math.hypot(px - L.x, py - L.y) < L.size * 0.45) return e;
    if (L.wash && px >= L.x && px <= Math.min(L.x2, xOfT(t, dur, plot(W, H))) && Math.abs(py - L.y) < L.size * 0.25) return e;
  }
  return null;
}

function inkCircle(c, x, y, rad, seed) {
  const r = mulberry(seed);
  c.beginPath();
  const turns = Math.PI * 2 * 1.08;
  for (let a = 0; a <= turns; a += 0.15) {
    const rr = rad * (1 + 0.05 * Math.sin(3 * a + r() * 0.4) + (a / turns) * 0.06);
    const px = x + Math.cos(a - 1.2) * rr, py = y + Math.sin(a - 1.2) * rr * 0.92;
    if (a === 0) c.moveTo(px, py); else c.lineTo(px, py);
  }
  c.strokeStyle = 'rgba(36,26,18,0.75)';
  c.lineWidth = 1.4;
  c.stroke();
}

/**
 * Draw the painting at media time t.
 * scene: { duration, events, noise?: { db: Float32Array, hop, first } }
 * opts: { paper, instant, hoverId, selectedId, playhead, contrast }
 */
export function renderScene(c, W, H, scene, t, opts = {}) {
  const { duration, events = [], noise } = scene;
  const p = plot(W, H);
  if (opts.paper) c.drawImage(opts.paper, 0, 0, W, H);
  const S = sprites();
  const tEnd = Math.min(t, duration);

  // broadband noise floor
  if (noise && noise.db.length > 1) {
    const maxH = p.h * 0.14, bottom = p.y + p.h;
    const hAt = (db) => Math.max(0, Math.min(1, (db + 95) / 60)) * maxH;
    for (let pass = 0; pass < 2; pass++) {
      c.beginPath();
      c.moveTo(p.x, bottom);
      const stepPx = 3;
      for (let x = p.x; x <= xOfT(tEnd, duration, p); x += stepPx) {
        const tt = tOfX(x, duration, p);
        const f = Math.max(0, Math.min(noise.db.length - 1, Math.round((tt - noise.first) / noise.hop)));
        c.lineTo(x, bottom - hAt(noise.db[f]) * (pass ? 0.75 : 1) - pass * 2);
      }
      c.lineTo(xOfT(tEnd, duration, p), bottom);
      c.closePath();
      const g = c.createLinearGradient(0, bottom - maxH, 0, bottom);
      g.addColorStop(0, 'rgba(48,40,34,0.02)');
      g.addColorStop(1, `rgba(48,40,34,${pass ? 0.1 : 0.14})`);
      c.fillStyle = g;
      c.fill();
    }
  }

  // creatures
  c.save();
  c.globalCompositeOperation = 'multiply';
  for (const e of events) {
    if (e.start > tEnd || e.end < 0) continue;
    const L = layout(e, W, H, duration);
    const age = tEnd - e.start;
    // Live listening supplies its own bloom (by arrival time) and fades events leaving the window.
    const bloom = opts.bloomOf ? opts.bloomOf(e) : opts.instant ? 1 : Math.min(1, age / BLOOM);
    const k = bloom * bloom * (3 - 2 * bloom);
    const conf = e.confidence ?? 0.5;
    const edge = opts.edgeFade ? Math.max(0, Math.min(1, e.end / opts.edgeFade)) : 1;
    const alpha = (0.3 + conf * 0.7) * k * edge * (opts.contrast ? 1.15 : 1);
    const blurIdx = Math.min(2, Math.max(0, Math.round(((2 + (1 - conf) * 3) - 2) / 1.5)));
    const variant = hashStr(e.id) % 3;
    const img = S[e.category][variant][blurIdx];
    if (L.wash) washStroke(c, e, L, Math.min(L.x2, xOfT(tEnd, duration, p)), alpha);
    const s = L.size * (0.6 + 0.4 * k) * (BOX / 100);
    c.globalAlpha = Math.min(1, alpha);
    c.drawImage(img, L.x - s / 2, L.y - s / 2, s, s);
  }
  c.restore();

  // hover / selected ring
  for (const id of [opts.selectedId, opts.hoverId]) {
    const e = id && events.find((x) => x.id === id);
    if (e && e.start <= tEnd && e.end >= 0) { const L = layout(e, W, H, duration); inkCircle(c, L.x, L.y, L.size * 0.6, hashStr(e.id)); }
  }

  if (opts.playhead) {
    const x = xOfT(t, duration, p);
    c.strokeStyle = 'rgba(30,22,16,0.8)';
    c.lineWidth = 1.2;
    c.beginPath(); c.moveTo(x, p.y - 4); c.lineTo(x + 0.6, p.y + p.h + 4); c.stroke();
  }
}

// A finished painting at a given size, for PNG export and thumbnails.
export function paintingCanvas(scene, W, H, { contrast = false } = {}) {
  const cv = document.createElement('canvas');
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  renderScene(c, W, H, scene, scene.duration, { paper: makePaper(W, H, 1, { contrast }), instant: true });
  return cv;
}

export const canvasBlob = (cv, type = 'image/png') => new Promise((res) => cv.toBlob(res, type));

export { F_MIN, F_MAX };
