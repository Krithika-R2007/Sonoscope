// PDF plates built with pdf-lib. EB Garamond is embedded (subset) when it loads; Times otherwise.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const INK = rgb(0.17, 0.13, 0.1);
const SOFT = rgb(0.42, 0.34, 0.26);
const PAPER = rgb(0.968, 0.94, 0.886);
const A4 = [595.28, 841.89];

export async function makeDoc(fontBytes) {
  const doc = await PDFDocument.create();
  let regular, italic, embedded = false;
  if (fontBytes?.regular) {
    try {
      doc.registerFontkit(fontkit);
      regular = await doc.embedFont(fontBytes.regular, { subset: true });
      italic = fontBytes.italic ? await doc.embedFont(fontBytes.italic, { subset: true }) : regular;
      embedded = true;
    } catch { /* fall back to a standard font */ }
  }
  if (!embedded) {
    regular = await doc.embedFont(StandardFonts.TimesRoman);
    italic = await doc.embedFont(StandardFonts.TimesRomanItalic);
  }
  const safe = (s) => {
    // The latin subset of EB Garamond has no minus sign or not-equal sign.
    let t = String(s ?? '').replace(/−/g, '-').replace(/≠/g, 'is not');
    if (!embedded) {
      t = t.replace(/[−‐‑‒]/g, '-').replace(/[≈]/g, '~').replace(/[≠]/g, '!=').replace(/[ʻ‘’]/g, "'")
        .normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^\x20-\x7e\xa0-\xff—–“”•…·×]/g, '?');
    }
    return t;
  };
  return { doc, regular, italic, safe };
}

// A page cursor with wrapping, headings and an engraved double border.
export function writer(ctx, { title }) {
  const { doc, regular, italic, safe } = ctx;
  const M = 54;
  let page, y;
  const W = A4[0] - M * 2;
  const newPage = () => {
    page = doc.addPage(A4);
    page.drawRectangle({ x: 0, y: 0, width: A4[0], height: A4[1], color: PAPER });
    page.drawRectangle({ x: 26, y: 26, width: A4[0] - 52, height: A4[1] - 52, borderColor: INK, borderWidth: 1.2 });
    page.drawRectangle({ x: 31, y: 31, width: A4[0] - 62, height: A4[1] - 62, borderColor: INK, borderWidth: 0.4 });
    page.drawText(safe(title), { x: M, y: A4[1] - 44, size: 8, font: italic, color: SOFT });
    page.drawText(String(doc.getPageCount()), { x: A4[0] - M - 6, y: 38, size: 8, font: regular, color: SOFT });
    y = A4[1] - 70;
  };
  newPage();
  const need = (h) => { if (y - h < 50) newPage(); };
  const wrap = (text, font, size, width = W) => {
    const out = [];
    for (const para of safe(text).split('\n')) {
      let line = '';
      for (const word of para.split(/\s+/)) {
        const next = line ? `${line} ${word}` : word;
        if (font.widthOfTextAtSize(next, size) > width && line) { out.push(line); line = word; } else line = next;
      }
      out.push(line);
    }
    return out;
  };
  const api = {
    get page() { return page; },
    get y() { return y; },
    set y(v) { y = v; },
    W, M, need, newPage,
    text(t, { size = 10.5, font = regular, color = INK, gap = 3, indent = 0, width } = {}) {
      for (const line of wrap(t, font, size, (width ?? W) - indent)) {
        need(size + gap);
        page.drawText(line, { x: M + indent, y: y - size, size, font, color });
        y -= size + gap;
      }
    },
    heading(t, size = 14) {
      need(size + 22);
      y -= 8;
      page.drawText(safe(t), { x: M, y: y - size, size, font: regular, color: INK });
      y -= size + 5;
      page.drawLine({ start: { x: M, y }, end: { x: M + W, y }, thickness: 0.5, color: INK });
      y -= 9;
    },
    title(t, sub) {
      const size = 26;
      const w = regular.widthOfTextAtSize(safe(t), size);
      page.drawText(safe(t), { x: M + (W - w) / 2, y: y - size, size, font: regular, color: INK, characterSpacing: 4 });
      y -= size + 8;
      if (sub) {
        const sw = italic.widthOfTextAtSize(safe(sub), 11);
        page.drawText(safe(sub), { x: M + (W - sw) / 2, y: y - 11, size: 11, font: italic, color: SOFT });
        y -= 22;
      }
    },
    async image(pngBytes, { maxH = 260, caption } = {}) {
      if (!pngBytes) return;
      const img = await doc.embedPng(pngBytes);
      const scale = Math.min(W / img.width, maxH / img.height);
      const w = img.width * scale, h = img.height * scale;
      need(h + (caption ? 18 : 6));
      page.drawImage(img, { x: M + (W - w) / 2, y: y - h, width: w, height: h });
      page.drawRectangle({ x: M + (W - w) / 2, y: y - h, width: w, height: h, borderColor: INK, borderWidth: 0.4 });
      y -= h + 4;
      if (caption) api.text(caption, { size: 8.5, font: italic, color: SOFT });
      y -= 4;
    },
    table(cols, rows, { size = 8.5 } = {}) {
      const widths = cols.map((c) => c.w * W);
      const row = (cells, font, color) => {
        const lines = cells.map((c, i) => wrap(c, font, size, widths[i] - 4));
        const h = Math.max(...lines.map((l) => l.length)) * (size + 2) + 3;
        need(h);
        let x = M;
        lines.forEach((ls, i) => {
          ls.forEach((l, k) => page.drawText(l, { x: x + 2, y: y - size - k * (size + 2), size, font, color }));
          x += widths[i];
        });
        y -= h;
        page.drawLine({ start: { x: M, y: y + 1 }, end: { x: M + W, y: y + 1 }, thickness: 0.25, color: SOFT });
      };
      row(cols.map((c) => c.label), italic, SOFT);
      for (const r of rows) row(r.map(String), regular, INK);
      y -= 6;
    },
    space(h = 8) { y -= h; },
  };
  return api;
}

export async function loadFonts(urls) {
  try {
    const [regular, italic] = await Promise.all(urls.map((u) => fetch(u).then((r) => (r.ok ? r.arrayBuffer() : null))));
    return { regular, italic };
  } catch { return null; }
}
