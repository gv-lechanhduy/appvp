/*
 * "Canvas" ghi ra PDF: nhận đúng các lệnh vẽ của CanvasRenderingContext2D và ghi lại thành
 * chữ, nét và ảnh thật của PDF, thay vì chụp trang thành ảnh. Dùng chung cho Word -> PDF
 * (bộ dàn trang của app Văn bản) và HTML -> PDF (html2canvas-pro).
 * Mọi lệnh vẫn chạy trên một canvas thật ở dưới để đo chữ và giữ trạng thái cho đúng.
 */
import { PDFDocument, PDFName, PDFHexString, PDFString, PDFArray, PDFNumber } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';

const n = v => (Math.abs(v) < 5e-5 ? '0' : String(+v.toFixed(4)));
const mul = (m, x, y) => [m.a * x + m.c * y + m.e, m.b * x + m.d * y + m.f];

/* ---------- đường nét ---------- */
const K = 0.5522847498;
function arcCurves(out, m, cx, cy, rx, ry, rot, a0, a1, ccw) {
  const T = Math.PI * 2; let d = a1 - a0;
  if (!ccw && d >= T || ccw && -d >= T) d = ccw ? -T : T; else { d %= T; if (!ccw && d < 0) d += T; if (ccw && d > 0) d -= T; }
  const cos = Math.cos(rot), sin = Math.sin(rot), at = (x, y) => mul(m, cx + rx * x * cos - ry * y * sin, cy + rx * x * sin + ry * y * cos);
  const steps = Math.max(1, Math.ceil(Math.abs(d) / (Math.PI / 2) - 1e-9)), s = d / steps, k = 4 / 3 * Math.tan(s / 4);
  out.push([out.length && out.at(-1)[0] !== 'Z' ? 'L' : 'M', ...at(Math.cos(a0), Math.sin(a0))]);
  for (let i = 0; i < steps; i++) {
    const p = a0 + i * s, q = p + s, c0 = Math.cos(p), s0 = Math.sin(p), c1 = Math.cos(q), s1 = Math.sin(q);
    out.push(['C', ...at(c0 - k * s0, s0 + k * c0), ...at(c1 + k * s1, s1 - k * c1), ...at(c1, s1)]);
  }
}
const last = out => { const p = out.at(-1); if (!p) return null; if (p[0] === 'Z') { for (let i = out.length - 1; i >= 0; i--) if (out[i][0] === 'M') return out[i].slice(1); return null; } return p.slice(-2); };
/* Các lệnh dựng đường, dùng chung cho context và Path2D; m đưa điểm về toạ độ thiết bị */
const PATH = {
  moveTo: (o, m, x, y) => o.push(['M', ...mul(m, x, y)]),
  lineTo: (o, m, x, y) => o.push([o.length ? 'L' : 'M', ...mul(m, x, y)]),
  bezierCurveTo: (o, m, a, b, c, d, x, y) => { if (!o.length) o.push(['M', ...mul(m, a, b)]); o.push(['C', ...mul(m, a, b), ...mul(m, c, d), ...mul(m, x, y)]); },
  quadraticCurveTo: (o, m, a, b, x, y) => { const p = last(o) || mul(m, a, b), q = mul(m, a, b), e = mul(m, x, y); if (!o.length) o.push(['M', ...p]); o.push(['C', p[0] + 2 / 3 * (q[0] - p[0]), p[1] + 2 / 3 * (q[1] - p[1]), e[0] + 2 / 3 * (q[0] - e[0]), e[1] + 2 / 3 * (q[1] - e[1]), ...e]); },
  rect: (o, m, x, y, w, h) => o.push(['M', ...mul(m, x, y)], ['L', ...mul(m, x + w, y)], ['L', ...mul(m, x + w, y + h)], ['L', ...mul(m, x, y + h)], ['Z']),
  arc: (o, m, x, y, r, a, b, ccw) => arcCurves(o, m, x, y, r, r, 0, a, b, ccw),
  ellipse: (o, m, x, y, rx, ry, rot, a, b, ccw) => arcCurves(o, m, x, y, rx, ry, rot, a, b, ccw),
  closePath: o => o.length && o.push(['Z']),
  roundRect: (o, m, x, y, w, h, r = 0) => {
    let [a, b = a, c = a, d = b] = (Array.isArray(r) ? r : [r]).map(v => (typeof v === 'object' ? v.x : v));
    const f = Math.min(1, w / Math.max(1e-9, a + b), h / Math.max(1e-9, b + c), w / Math.max(1e-9, c + d), h / Math.max(1e-9, d + a)); a *= f; b *= f; c *= f; d *= f;
    const P = (...v) => { const out = []; for (let i = 0; i < v.length; i += 2) out.push(...mul(m, v[i], v[i + 1])); return out; }, q = 1 - K;
    o.push(['M', ...P(x + a, y)], ['L', ...P(x + w - b, y)], ['C', ...P(x + w - b * q, y, x + w, y + b * q, x + w, y + b)], ['L', ...P(x + w, y + h - c)], ['C', ...P(x + w, y + h - c * q, x + w - c * q, y + h, x + w - c, y + h)],
      ['L', ...P(x + d, y + h)], ['C', ...P(x + d * q, y + h, x, y + h - d * q, x, y + h - d)], ['L', ...P(x, y + a)], ['C', ...P(x, y + a * q, x + a * q, y, x + a, y)], ['Z']);
  },
};
const ID = { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0 };
const moveBy = (ops, m) => ops.map(([k, ...v]) => { const out = [k]; for (let i = 0; i < v.length; i += 2) out.push(...mul(m, v[i], v[i + 1])); return out; });
const pathText = ops => ops.map(([k, ...v]) => (k === 'Z' ? 'h' : v.map(n).join(' ') + (k === 'M' ? ' m' : k === 'L' ? ' l' : ' c'))).join('\n');
function boxOf(ops, pad = 0) {
  let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity;
  for (const [, ...v] of ops) for (let i = 0; i < v.length; i += 2) { a = Math.min(a, v[i]); c = Math.max(c, v[i]); b = Math.min(b, v[i + 1]); d = Math.max(d, v[i + 1]); }
  return [a - pad, b - pad, c + pad, d + pad];
}

/* Path2D ghi nhớ các lệnh của nó. Chỉ thay trong lúc xuất PDF. */
const NativePath2D = globalThis.Path2D;
class RecordingPath2D extends NativePath2D {
  constructor(from) { super(from); this._ops = from instanceof RecordingPath2D ? from._ops.slice() : []; this._opaque = !!from && !(from instanceof RecordingPath2D); }
  addPath(p, m) { super.addPath(p, m); if (p._ops) { this._ops.push(...moveBy(p._ops, m || ID)); if (p._opaque) this._opaque = true; } else this._opaque = true; }
}
for (const k of [...Object.keys(PATH), 'arcTo']) RecordingPath2D.prototype[k] = function (...a) { NativePath2D.prototype[k].apply(this, a); if (PATH[k]) PATH[k](this._ops, ID, ...a); else this._opaque = true; };

/* ---------- màu ---------- */
function color(style) {
  if (typeof style !== 'string') return null;
  let m = /^#([0-9a-f]{6})$/i.exec(style); if (m) { const v = parseInt(m[1], 16); return [v >> 16 & 255, v >> 8 & 255, v & 255, 1]; }
  m = /^rgba?\(([^)]+)\)$/.exec(style); if (m) { const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number); return [p[0], p[1], p[2], p[3] ?? 1]; }
  m = /^color\(srgb ([^)]+)\)$/.exec(style); if (m) { const p = m[1].split(/[\s/]+/).filter(Boolean).map(Number); return [p[0] * 255, p[1] * 255, p[2] * 255, p[3] ?? 1]; }
  return null;
}
const BLEND = { 'source-over': 'Normal', multiply: 'Multiply', screen: 'Screen', overlay: 'Overlay', darken: 'Darken', lighten: 'Lighten', 'color-dodge': 'ColorDodge', 'color-burn': 'ColorBurn', 'hard-light': 'HardLight', 'soft-light': 'SoftLight', difference: 'Difference', exclusion: 'Exclusion', hue: 'Hue', saturation: 'Saturation', color: 'Color', luminosity: 'Luminosity' };

/* ---------- phông chữ ---------- */
const FAMILY = [
  [/times|tinos|liberation serif|georgia|garamond|\bserif\b(?! *sans)/i, 'LiberationSerif'], [/courier|consolas|mono|menlo/i, 'LiberationMono'], [/calibri|carlito/i, 'Carlito'], [/cambria|caladea/i, 'Caladea'],
  [/arial|helvetica|arimo|liberation sans|segoe|system-ui|roboto|verdana|tahoma|sans/i, 'LiberationSans'],
];
const VARIANT = { LiberationSerif: ['Regular', 'Bold', 'Italic', 'BoldItalic'] };
export class FontBook {
  constructor(base, fetcher = u => fetch(u)) { this.base = base; this.fetcher = fetcher; this.faces = new Map(); this.bytes = new Map(); }
  /** Theo dõi các FontFace được nạp để biết tên phông nào ứng với file nào. */
  watch() {
    const Native = globalThis.FontFace, book = this;
    globalThis.FontFace = class extends Native { constructor(f, src, d) { super(f, src, d); book.add(f, src, d); } };
    return () => { globalThis.FontFace = Native; };
  }
  add(family, src, d = {}) {
    let from = null; if (typeof src === 'string') { const m = /url\((["']?)(.*?)\1\)/.exec(src); if (m) from = new URL(m[2], document.baseURI).href; } else if (src) from = src;
    const key = family.replace(/^["']|["']$/g, '').toLowerCase(); if (!this.faces.has(key)) this.faces.set(key, []);
    if (from) this.faces.get(key).push({ from, bold: /bold|[6-9]00/.test(d.weight || '') && !/ /.test(d.weight || ''), italic: /italic|oblique/.test(d.style || '') });
  }
  file(name, bold, italic) { return { from: `${this.base}${name}-${VARIANT.LiberationSerif[(bold ? 1 : 0) + (italic ? 2 : 0)]}.ttf`, bold, italic }; }
  /** Các phông thử lần lượt cho một kiểu chữ: phông đã nạp, phông cùng số đo, rồi phông dự phòng. */
  candidates(families, bold, italic) {
    const out = [];
    for (const f of families) {
      const own = this.faces.get(f.toLowerCase());
      if (own?.length) out.push([...own].sort((a, b) => (b.bold === bold) * 2 + (b.italic === italic) - (a.bold === bold) * 2 - (a.italic === italic))[0]);
      if (/noto sans$/i.test(f)) { out.push({ from: `${this.base}NotoSans${italic ? '-Italic' : ''}.ttf`, bold: false, italic }); continue; }
      const same = FAMILY.find(([re]) => re.test(f)); if (same) out.push(this.file(same[1], bold, italic));
    }
    out.push(this.file('LiberationSans', bold, italic), this.file('LiberationSerif', bold, italic), { from: `${this.base}NotoSans.ttf`, bold: false, italic: false });
    return out;
  }
  async load(from) {
    if (!this.bytes.has(from)) this.bytes.set(from, (async () => {
      try { const b = typeof from === 'string' ? new Uint8Array(await (await this.fetcher(from)).arrayBuffer()) : new Uint8Array(from.buffer ? from.buffer.slice(from.byteOffset, from.byteOffset + from.byteLength) : from.slice(0)); return { bytes: b, face: fontkit.create(b) }; } catch { return null; }
    })());
    return this.bytes.get(from);
  }
}
function parseFont(css) {
  const m = /^(.*?)([\d.]+)px(?:\/\S+)?\s+(.+)$/.exec(css) || [null, '', '10', 'sans-serif'], pre = m[1];
  const w = /\b([1-9]00)\b/.exec(pre);
  return { size: +m[2], bold: /\bbold\b/.test(pre) || !!w && +w[1] >= 600, italic: /italic|oblique/.test(pre), families: m[3].match(/"[^"]*"|'[^']*'|[^,]+/g).map(s => s.trim().replace(/^["']|["']$/g, '')).filter(Boolean) };
}

/* ---------- context ---------- */
const PROPS = ['fillStyle', 'strokeStyle', 'lineWidth', 'lineCap', 'lineJoin', 'miterLimit', 'lineDashOffset', 'globalAlpha', 'globalCompositeOperation', 'font', 'textAlign', 'textBaseline', 'direction', 'letterSpacing', 'wordSpacing', 'fontKerning', 'fontStretch', 'fontVariantCaps', 'textRendering', 'filter', 'shadowColor', 'shadowBlur', 'shadowOffsetX', 'shadowOffsetY', 'imageSmoothingEnabled', 'imageSmoothingQuality'];
export class PdfContext {
  constructor(canvas) { this.canvas = canvas; this.real = canvas.real.getContext('2d', { willReadFrequently: false }); this.ops = []; this.path = []; this.jobs = []; this.depth = 0; this.shots = new Map(); }
  emit(s, box) { this.ops.push({ s, box }); }
  save() { this.real.save(); this.depth++; this.emit('q'); }
  restore() { this.real.restore(); if (this.depth) { this.depth--; this.emit('Q'); } }
  reset() { this.real.reset?.(); this.ops = []; this.path = []; this.depth = 0; }
  beginPath() { this.real.beginPath(); this.path = []; this.opaque = false; }
  measureText(t) { return this.real.measureText(t); }
  /** Trạng thái đồ họa cho một nét vẽ: độ trong và cách hòa màu. */
  gs(alpha) { const mode = BLEND[this.real.globalCompositeOperation]; if (!mode) this.odd = true; return alpha >= 0.999 && (mode || 'Normal') === 'Normal' ? '' : `/${this.canvas.state(Math.round(alpha * 1000) / 1000, mode || 'Normal')} gs `; }
  plain() { return this.real.filter === 'none' || this.real.filter === undefined; }
  shapeOf(a) { const own = a[0] instanceof NativePath2D, ops = own ? moveBy(a[0]._ops || [], this.real.getTransform()) : this.path; return { ops, opaque: own ? a[0]._opaque !== false && (!a[0]._ops || a[0]._opaque) : this.opaque, rule: own ? a[1] : a[0] }; }
  fill(...a) { this.real.fill(...a); const s = this.shapeOf(a); this.paint(s.ops, s.opaque, c => c.fill(...a), this.real.fillStyle, s.rule === 'evenodd' ? 'f*' : 'f', a); }
  paint(ops, opaque, redraw, style, op, args) {
    if (!ops.length && !opaque) return;
    const c = color(style), box = opaque ? this.canvas.bounds() : boxOf(ops);
    if (!c || opaque || !this.plain()) return this.raster(box, redraw, ops, args);
    const alpha = c[3] * this.real.globalAlpha; if (alpha <= 0) return;
    this.emit(`q ${this.gs(alpha)}${c.slice(0, 3).map(v => n(v / 255)).join(' ')} rg\n${pathText(ops)}\n${op} Q`, box);
  }
  stroke(...a) {
    this.real.stroke(...a); const s = this.shapeOf(a), m = this.real.getTransform(), k = Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1, w = this.real.lineWidth * k;
    if (!s.ops.length && !s.opaque) return;
    const c = color(this.real.strokeStyle), box = s.opaque ? this.canvas.bounds() : boxOf(s.ops, w);
    if (!c || s.opaque || !this.plain()) return this.raster(box, x => x.stroke(...a), s.ops, a);
    const alpha = c[3] * this.real.globalAlpha; if (alpha <= 0) return;
    const dash = this.real.getLineDash().map(v => n(v * k)).join(' ');
    this.emit(`q ${this.gs(alpha)}${c.slice(0, 3).map(v => n(v / 255)).join(' ')} RG ${n(w)} w ${{ butt: 0, round: 1, square: 2 }[this.real.lineCap]} J ${{ miter: 0, round: 1, bevel: 2 }[this.real.lineJoin]} j ${n(Math.max(1, this.real.miterLimit))} M${dash ? ` [${dash}] ${n(this.real.lineDashOffset * k)} d` : ''}\n${pathText(s.ops)}\nS Q`, box);
  }
  clip(...a) { this.real.clip(...a); const s = this.shapeOf(a); if (s.opaque) { this.odd = true; return; } this.emit(s.ops.length ? `${pathText(s.ops)}\n${s.rule === 'evenodd' ? 'W*' : 'W'} n` : '0 0 m W n'); }
  fillRect(x, y, w, h) { this.real.fillRect(x, y, w, h); const o = []; PATH.rect(o, this.real.getTransform(), x, y, w, h); this.paint(o, false, c => c.fillRect(x, y, w, h), this.real.fillStyle, 'f'); }
  strokeRect(x, y, w, h) { const keep = this.path, was = this.opaque; this.path = []; this.opaque = false; PATH.rect(this.path, this.real.getTransform(), x, y, w, h); const p = new RecordingPath2D(); p.rect(x, y, w, h); this.stroke(p); this.path = keep; this.opaque = was; }
  clearRect(x, y, w, h) { this.real.clearRect(x, y, w, h); }
  /** Vẽ riêng một vùng thành ảnh, cho màu chuyển sắc, hoa văn và hiệu ứng mà PDF không ghi thẳng được. */
  raster(box, redraw) {
    const [bx, by, bw, bh] = this.canvas.bounds(), x0 = Math.max(bx, Math.floor(box[0])), y0 = Math.max(by, Math.floor(box[1])), x1 = Math.min(bw, Math.ceil(box[2])), y1 = Math.min(bh, Math.ceil(box[3]));
    if (!(x1 > x0 && y1 > y0)) return; const w = x1 - x0, h = y1 - y0, f = Math.min(1, Math.sqrt(16e6 / (w * h)));
    const cv = document.createElement('canvas'); cv.width = Math.max(1, Math.round(w * f)); cv.height = Math.max(1, Math.round(h * f));
    const c = cv.getContext('2d'); for (const p of PROPS) if (this.real[p] !== undefined && p !== 'globalCompositeOperation') c[p] = this.real[p]; c.setLineDash(this.real.getLineDash());
    if (this.path.length && !(arguments[3] && arguments[3][0] instanceof NativePath2D)) { c.setTransform(f, 0, 0, f, -x0 * f, -y0 * f); for (const [k, ...v] of this.path) c[{ M: 'moveTo', L: 'lineTo', C: 'bezierCurveTo', Z: 'closePath' }[k]](...v); }
    const m = this.real.getTransform(); c.setTransform(new DOMMatrix([f, 0, 0, f, -x0 * f, -y0 * f]).multiply(m)); redraw(c);
    this.place(cv, [w, 0, 0, -h, x0, y1], [x0, y0, x1, y1], 1);
  }
  place(cv, m, box, alpha) { const id = this.canvas.image(cv); this.emit(`q ${this.gs(alpha)}${m.map(n).join(' ')} cm /${id} Do Q`, box); }
  drawImage(img, ...a) {
    this.real.drawImage(img, ...a);
    const iw = img.naturalWidth || img.videoWidth || img.displayWidth || img.width, ih = img.naturalHeight || img.videoHeight || img.displayHeight || img.height;
    const [sx, sy, sw, sh, dx, dy, dw, dh] = a.length >= 8 ? a : a.length >= 4 ? [0, 0, iw, ih, ...a] : [0, 0, iw, ih, a[0], a[1], iw, ih]; if (!sw || !sh || !dw || !dh) return;
    const m = this.real.getTransform(), o = []; PATH.rect(o, m, dx, dy, dw, dh); const box = boxOf(o);
    if (!this.plain()) return this.raster(box, c => c.drawImage(img, ...a));
    const alpha = this.real.globalAlpha; if (alpha <= 0) return;
    /* chụp lại ngay: ảnh nguồn có thể bị vẽ đè hoặc giải phóng sau lệnh này */
    const wide = Math.hypot(m.a, m.b) * Math.abs(dw), tall = Math.hypot(m.c, m.d) * Math.abs(dh), up = img instanceof HTMLImageElement && /svg/.test(img.currentSrc || img.src) ? 2 : 1;
    const f = Math.min(up > 1 ? 4 : 1, Math.max(0.05, Math.max(wide / Math.abs(sw), tall / Math.abs(sh)) * 1.6 * up)), w = Math.max(1, Math.round(Math.abs(sw) * f)), h = Math.max(1, Math.round(Math.abs(sh) * f));
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const c = cv.getContext('2d'); c.imageSmoothingQuality = 'high';
    try { c.drawImage(img, sx, sy, sw, sh, 0, 0, w, h); } catch { return; }
    const [X, Y] = mul(m, dx, dy + dh); this.place(cv, [m.a * dw, m.b * dw, -m.c * dh, -m.d * dh, X, Y], box, alpha);
  }
  putImageData(d, x, y) { this.real.putImageData(d, x, y); const cv = document.createElement('canvas'); cv.width = d.width; cv.height = d.height; cv.getContext('2d').putImageData(d, 0, 0); this.place(cv, [d.width, 0, 0, -d.height, x, y + d.height], [x, y, x + d.width, y + d.height], 1); }
  fillText(t, x, y, max) { this.real.fillText(t, x, y, ...(max === undefined ? [] : [max])); this.text(String(t), x, y, false, max); }
  strokeText(t, x, y, max) { this.real.strokeText(t, x, y, ...(max === undefined ? [] : [max])); this.text(String(t), x, y, true, max); }
  text(t, x, y, stroke, max) {
    if (!t.trim()) return;
    const r = this.real, c = color(stroke ? r.strokeStyle : r.fillStyle), m = r.getTransform(), mt = r.measureText(t), f = parseFont(r.font), redraw = k => k[stroke ? 'strokeText' : 'fillText'](t, x, y, ...(max === undefined ? [] : [max]));
    const align = { left: 0, start: r.direction === 'rtl' ? 1 : 0, right: 1, end: r.direction === 'rtl' ? 0 : 1, center: 0.5 }[r.textAlign] ?? 0, full = mt.width, squeeze = max !== undefined && full > max ? max / full : 1;
    const left = x - full * squeeze * align;
    /* đưa về đường chân chữ */
    const save = r.textBaseline; let base = y; if (save !== 'alphabetic') { const a = mt.fontBoundingBoxAscent; r.textBaseline = 'alphabetic'; base = y + r.measureText(t).fontBoundingBoxAscent - a; r.textBaseline = save; }
    const o = []; PATH.rect(o, m, left, base - f.size, full * squeeze, f.size * 1.35); const box = boxOf(o);
    if (!c || !this.plain() || /[\u0590-\u08ff]/.test(t)) return this.raster([box[0] - f.size, box[1] - f.size, box[2] + f.size, box[3] + f.size], redraw);
    const alpha = c[3] * r.globalAlpha; if (alpha <= 0) return;
    /* đặt từng từ đúng chỗ canvas đã đo, nên chữ căn đều hai bên vẫn khớp */
    const words = []; let at = 0; for (const part of t.match(/\S+\s*|\s+/g) || []) { const a = r.measureText(t.slice(0, at)).width, b = r.measureText(t.slice(0, at + part.length)).width; if (part.trim()) words.push({ s: part, x: left + a * squeeze, w: (b - a) * squeeze }); at += part.length; }
    this.ops.push({ box, text: { words, y: base, m: [m.a, m.b, m.c, m.d, m.e, m.f], f, css: r.font, rgb: c.slice(0, 3), gs: this.gs(alpha), stroke: stroke ? r.lineWidth : 0, fallback: () => null }, redraw: { t, x, y, max } });
  }
}
for (const p of PROPS) Object.defineProperty(PdfContext.prototype, p, { get() { return this.real[p]; }, set(v) { this.real[p] = v; } });
for (const k of Object.keys(PATH)) PdfContext.prototype[k] = function (...a) { this.real[k](...a); PATH[k](this.path, this.real.getTransform(), ...a); };
PdfContext.prototype.arcTo = function (...a) { this.real.arcTo(...a); this.opaque = true; };
for (const k of ['scale', 'rotate', 'translate', 'transform', 'setTransform', 'getTransform', 'resetTransform', 'setLineDash', 'getLineDash', 'createLinearGradient', 'createRadialGradient', 'createConicGradient', 'createPattern', 'getImageData', 'createImageData', 'isPointInPath', 'isPointInStroke', 'getContextAttributes']) PdfContext.prototype[k] = function (...a) { return this.real[k](...a); };

/** Thứ trông như thẻ <canvas>, đưa cho bên vẽ. */
export class PdfCanvas {
  constructor(job, w = 1, h = 1) { this.job = job; this.real = document.createElement('canvas'); this.real.width = w; this.real.height = h; this.style = {}; this.dataset = {}; this.className = ''; this.ownerDocument = document; }
  /** Trang HTML có thể dài hơn cỡ canvas tối đa: canvas thật giữ nhỏ, chỉ nhớ kích thước để tính. */
  virtual(w, h) { this.vw = w; this.vh = h; }
  get width() { return this.vw || this.real.width; } set width(v) { this.real.width = v; this.ctx?.reset(); }
  get height() { return this.vh || this.real.height; } set height(v) { this.real.height = v; this.ctx?.reset(); }
  getContext() { return (this.ctx ||= new PdfContext(this)); }
  bounds() { return [0, 0, this.width, this.height]; }
  state(alpha, mode) { return this.job.state(alpha, mode); }
  image(cv) { return this.job.image(cv); }
}

/* ---------- gom thành file PDF ---------- */
const opaqueCanvas = cv => { try { const w = Math.min(64, cv.width), h = Math.min(64, cv.height), t = document.createElement('canvas'); t.width = w; t.height = h; const c = t.getContext('2d'); c.drawImage(cv, 0, 0, w, h); const d = c.getImageData(0, 0, w, h).data; for (let i = 3; i < d.length; i += 4) if (d[i] < 250) return false; return true; } catch { return true; } };
export class PdfJob {
  constructor(book) { this.book = book; this.states = new Map(); this.images = []; this.fonts = new Map(); }
  static async start(book) { const j = new PdfJob(book); j.doc = await PDFDocument.create(); j.doc.registerFontkit(fontkit); globalThis.Path2D = RecordingPath2D; return j; }
  stop() { globalThis.Path2D = NativePath2D; }
  canvas(w, h) { return new PdfCanvas(this, w, h); }
  state(alpha, mode) { const k = alpha + '|' + mode; if (!this.states.has(k)) this.states.set(k, { id: 'G' + this.states.size, alpha, mode }); return this.states.get(k).id; }
  image(cv, png) {
    const id = 'I' + this.images.length, jpg = !png && cv.width * cv.height > 4000 && opaqueCanvas(cv);
    this.images.push(new Promise((res, rej) => { try { cv.toBlob(async b => { try { const bytes = new Uint8Array(await b.arrayBuffer()); res(jpg ? await this.doc.embedJpg(bytes) : await this.doc.embedPng(bytes)); } catch (e) { rej(e); } }, jpg ? 'image/jpeg' : 'image/png', 0.9); } catch (e) { rej(e); } }).catch(() => null).finally(() => { cv.width = cv.height = 0; }));
    return id;
  }
  async font(from) {
    if (!this.fonts.has(from)) this.fonts.set(from, (async () => { const f = await this.book.load(from); if (!f) return null; const font = await this.doc.embedFont(f.bytes, { subset: true, features: { liga: false, clig: false } }); return { id: 'F' + this.fonts.size, font, has: ch => f.face.hasGlyphForCodePoint(ch) }; })());
    return this.fonts.get(from);
  }
  async textOps({ words, y, m, f, css, rgb, gs, stroke }) {
    const list = this.book.candidates(f.families, f.bold, f.italic), out = [], extra = [];
    for (const w of words) {
      const s = w.s.normalize('NFC').replace(/\s/g, ' ').replace(/[\u0000-\u001f\u00ad\u200b-\u200f\ufeff]/g, ''), chars = [...s].map(c => c.codePointAt(0)).filter(c => c !== 32 && c !== 160); if (!chars.length) continue;
      let pick = null, face = null; for (const c of list) { const g = await this.font(c.from); if (g && chars.every(g.has)) { pick = g; face = c; break; } }
      if (!pick) {      // biểu tượng cảm xúc, chữ Hán…: không phông nào kèm theo có, vẽ từ đó thành ảnh nhỏ
        const z = 3, pad = f.size * 0.3, cv = document.createElement('canvas'); cv.width = Math.ceil((w.w + 2 * pad) * z); cv.height = Math.ceil(f.size * 1.6 * z);
        const c = cv.getContext('2d'); c.scale(z, z); c.font = css; c.fillStyle = `rgb(${rgb.join(',')})`; c.fillText(s, pad, f.size * 1.2);
        const [a, b, cc, d, e, g] = m, wd = cv.width / z, ht = cv.height / z, x0 = w.x - pad, y1 = y - f.size * 1.2 + ht;
        extra.push(`q ${gs}${[a * wd, b * wd, -cc * ht, -d * ht, a * x0 + cc * y1 + e, b * x0 + d * y1 + g].map(n).join(' ')} cm /${this.image(cv, true)} Do Q`); continue;
      }
      const txt = s;
      const own = pick.font.widthOfTextAtSize(txt, f.size), tz = own > 0 ? Math.max(40, Math.min(250, 100 * w.w / own)) : 100;
      const slant = f.italic && !face.italic ? 0.21 : 0, bold = f.bold && !face.bold, [a, b, c, d, e, g] = m, X = a * w.x + c * y + e, Y = b * w.x + d * y + g;
      const col = rgb.map(v => n(v / 255)).join(' ');
      this.used.add(pick);
      out.push(`${col} rg ${stroke || bold ? `${col} RG ${n(stroke || f.size * 0.028)} w ${stroke ? 1 : 2} Tr` : '0 Tr'} /${pick.id} ${n(f.size)} Tf ${n(tz)} Tz ${n(a)} ${n(b)} ${n(a * slant - c)} ${n(b * slant - d)} ${n(X)} ${n(Y)} Tm ${pick.font.encodeText(txt)} Tj`);
    }
    return (out.length ? `q ${gs}BT ${out.join('\n')} ET Q\n` : '') + extra.join('\n');
  }
  /** Thêm một trang: phần [top, top + cao] của canvas, đặt vào khung trên trang cỡ W x H (pt). */
  async page(cv, { W, H, k, top = 0, height = cv.height, x = 0, y = 0 }) {
    const page = this.doc.addPage([W, H]), out = [`q ${n(k)} 0 0 ${n(-k)} ${n(x)} ${n(H - y)} cm 1 0 0 1 0 ${n(-top)} cm`, `0 ${n(top)} ${cv.width} ${n(height)} re W n`]; this.used = new Set();
    for (const o of cv.ctx.ops) {
      if (o.box && (o.box[3] <= top + 0.5 || o.box[1] >= top + height - 0.5 || o.box[2] < 0 || o.box[0] > cv.width)) continue;
      if (o.text) { const s = await this.textOps(o.text); if (s) out.push(s); } else out.push(o.s);
    }
    for (let i = 0; i < cv.ctx.depth; i++) out.push('Q'); out.push('Q');
    const body = out.join('\n'), ctx = this.doc.context, res = page.node.newNormalizedResources?.() || page.node.normalizedEntries().Resources;
    page.node.set(PDFName.of('Contents'), ctx.register(ctx.flateStream(body)));
    const dict = ctx.obj({}), fonts = ctx.obj({}), xo = ctx.obj({}), gs = ctx.obj({});
    for (const f of this.used) fonts.set(PDFName.of(f.id), f.font.ref);
    for (const [, id] of body.matchAll(/\/(I\d+) Do/g)) { const im = await this.images[+id.slice(1)]; if (im) xo.set(PDFName.of(id), im.ref); }
    for (const s of this.states.values()) if (body.includes(`/${s.id} gs`)) gs.set(PDFName.of(s.id), ctx.obj({ Type: 'ExtGState', ca: s.alpha, CA: s.alpha, BM: s.mode }));
    dict.set(PDFName.of('Font'), fonts); dict.set(PDFName.of('XObject'), xo); dict.set(PDFName.of('ExtGState'), gs); page.node.set(PDFName.of('Resources'), dict); void res;
    return page;
  }
  link(page, rect, target) {
    const ctx = this.doc.context, d = ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: rect, Border: [0, 0, 0] });
    if (target.uri) d.set(PDFName.of('A'), ctx.obj({ S: 'URI', URI: PDFString.of(encodeURI(decodeURI(target.uri)).replace(/[()\\]/g, encodeURIComponent)) })); else d.set(PDFName.of('Dest'), ctx.obj([target.page.ref, 'XYZ', 0, target.y, 0]));
    page.node.addAnnot(ctx.register(d));
  }
}
export { PDFHexString, PDFArray, PDFNumber };
