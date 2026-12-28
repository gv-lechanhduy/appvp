/*
 * HTML -> PDF. Trình duyệt tự dàn trang trong một khung ẩn (không chạy script của trang),
 * html2canvas-pro vẽ lại, pdf-canvas.js ghi thành chữ và nét thật của PDF.
 */
import html2canvas from 'html2canvas-pro';
import { PdfJob, FontBook } from './pdf-canvas.js';

const SIZES = { a4: [210, 297], a3: [297, 420], a5: [148, 210], letter: [215.9, 279.4], legal: [215.9, 355.6] };
const mm = v => v * 96 / 25.4, PT = 0.75;
const wait = ms => new Promise(r => setTimeout(r, ms));

/* Trang không được gọi ra mạng: địa chỉ do trình duyệt tự phân giải (mọi kiểu viết đều quy về một), còn CSS
   thì để nguyên và dựa vào luật chặn của khung ẩn. Sửa CSS bằng cách tìm chữ dễ làm hỏng kiểu dáng phía sau. */
const OFFLINE = "default-src 'none'; img-src data: blob:; media-src data: blob:; font-src data: blob:; style-src 'unsafe-inline' data: blob:";
const HERE = 'https://trang-nay.invalid/';
const isRemote = ref => { try { const u = new URL(ref, HERE); return /^(https?|ftp|wss?):$/.test(u.protocol) && u.origin + '/' !== HERE; } catch { return false; } };
const SHOWN = ['src', 'poster', 'background', 'data', 'href', 'xlink:href'];

/** Gỡ địa chỉ mạng ở ảnh, nền, video; liên kết để bấm thì giữ. Trả về số mục người đọc sẽ thấy thiếu. */
function stripRemote(doc) {
  let n = 0;
  for (const l of doc.querySelectorAll('link')) if (isRemote(l.getAttribute('href') || '')) { if (/stylesheet/i.test(l.rel)) n++; l.remove(); }
  for (const name of SHOWN) for (const e of doc.querySelectorAll(`[${name.replace(':', '\\:')}]`)) {
    if (/^(a|area)$/i.test(e.tagName) || !isRemote(e.getAttribute(name))) continue;
    e.removeAttribute(name); e.dataset.boMang = ''; n++;
  }
  for (const e of doc.querySelectorAll('[srcset]')) {
    if (!e.getAttribute('srcset').split(',').some(x => isRemote(x.trim().split(/\s+/)[0]))) continue;
    e.removeAttribute('srcset'); if (!('boMang' in e.dataset) && !e.getAttribute('src')) { e.dataset.boMang = ''; n++; }
  }
  const guard = doc.createElement('meta'); guard.httpEquiv = 'Content-Security-Policy'; guard.content = OFFLINE; doc.head.prepend(guard);
  return n;
}
/** Đếm địa chỉ mạng nằm trong CSS, đọc từ quy tắc trình duyệt đã hiểu nên không phụ thuộc cách viết. */
function remoteCss(doc) {
  let n = 0;
  const count = style => { for (const m of (style?.cssText || '').matchAll(/url\("((?:https?:)?\/\/[^"]{1,2000})/gi)) if (isRemote(m[1])) n++; };
  const walk = rules => { for (const r of rules || []) { if (r.type === 3) { if (isRemote(r.href)) n++; else walk(r.styleSheet?.cssRules); } else { count(r.style); walk(r.cssRules); } } };
  for (const sheet of doc.styleSheets) try { walk(sheet.cssRules); } catch { /* kiểu dáng bị chặn, đã đếm ở thẻ link */ }
  for (const e of doc.querySelectorAll('[style]')) count(e.style);
  return n;
}
/** Phông được nạp từ trang mẹ, nơi luật chặn của khung không với tới: chỉ nhận dữ liệu đi kèm và phông của appvp. */
const localFetch = u => (/^(blob|data):/i.test(u) || new URL(u, document.baseURI).href.startsWith(new URL('../', document.baseURI).href) ? fetch(u) : Promise.reject(new Error('Phông nằm trên mạng')));

/** Nối ảnh, CSS đi kèm vào trang: files là Map<đường dẫn hoặc tên file, {bytes, mime}>. */
async function linkFiles(html, files, dir = '', remote = false) {
  const doc = new DOMParser().parseFromString(html, 'text/html'), urls = [];
  doc.querySelectorAll('script,noscript,meta[http-equiv="refresh"],base,iframe,object,embed,frame,frameset').forEach(e => e.remove());
  /* trang lạ không được chạy mã của nó trong appvp */
  for (const e of doc.querySelectorAll('*')) for (const a of [...e.attributes]) if (/^on/i.test(a.name) || /^\s*javascript:/i.test(a.value) || a.name === 'srcdoc') e.removeAttribute(a.name);
  if (!files?.size) { const off = remote ? 0 : stripRemote(doc); return { html: '<!doctype html>' + doc.documentElement.outerHTML, urls, off }; }
  const norm = p => { const out = []; for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); } return out.join('/').toLowerCase(); };
  const byPath = new Map(), byName = new Map(); for (const [p, f] of files) { byPath.set(norm(p), f); byName.set(p.split('/').pop().toLowerCase(), f); }
  const find = (ref, from) => { if (!ref || /^([a-z][a-z\d+.-]*:|\/\/|#)/i.test(ref)) return null; let clean = ref.replace(/[?#].*$/, ''); try { clean = decodeURIComponent(clean); } catch { /* giữ nguyên */ } return byPath.get(norm(from + '/' + clean)) || byName.get(clean.split('/').pop().toLowerCase()); };
  const url = f => { if (!f.url) { f.url = URL.createObjectURL(new Blob([f.bytes], { type: f.mime })); urls.push(f.url); } return f.url; };
  const css = (text, from) => text.replace(/url\(\s*(["']?)([^"')]+)\1\s*\)/g, (all, q, ref) => { const f = find(ref, from); return f ? `url("${url(f)}")` : all; });
  doc.querySelectorAll('link[rel~="stylesheet"][href]').forEach(l => { const ref = l.getAttribute('href'), f = find(ref, dir); if (f) { const s = doc.createElement('style'); s.textContent = css(new TextDecoder().decode(f.bytes), norm(dir + '/' + ref).split('/').slice(0, -1).join('/')); if (l.media) s.media = l.media; l.replaceWith(s); } });
  doc.querySelectorAll('style').forEach(s => { s.textContent = css(s.textContent, dir); });
  doc.querySelectorAll('[style*="url("]').forEach(e => e.setAttribute('style', css(e.getAttribute('style'), dir)));
  doc.querySelectorAll('img[src],source[src],video[poster]').forEach(e => { const a = e.hasAttribute('src') ? 'src' : 'poster', f = find(e.getAttribute(a), dir); if (f) { e.setAttribute(a, url(f)); e.removeAttribute('srcset'); } });
  const off = remote ? 0 : stripRemote(doc);
  return { html: '<!doctype html>' + doc.documentElement.outerHTML, urls, off };
}

/** Bật các quy tắc @media print và tắt @media screen, như khi in trang. */
function printRules(doc) {
  const walk = rules => { for (const r of rules || []) { if (r.media) { const m = r.media.mediaText; if (/\bprint\b/.test(m)) r.media.mediaText = 'all'; else if (/\bscreen\b/.test(m) && !/not\s+screen/.test(m)) r.media.mediaText = 'not all'; } if (r.cssRules && r.type !== 1) walk(r.cssRules); } };
  for (const s of doc.styleSheets) { try { const m = s.media.mediaText; if (/\bprint\b/.test(m)) s.media.mediaText = 'all'; else if (/\bscreen\b/.test(m)) s.disabled = true; walk(s.cssRules); } catch { /* CSS ở máy chủ khác: không đọc được */ } }
}

/** Chọn chỗ ngắt trang sao cho không cắt ngang dòng chữ, ảnh, hàng bảng; tiêu đề đi liền đoạn sau. */
export function pageCuts(doc, total, room) {
  const win = doc.defaultView, y0 = win.scrollY, keep = [], forced = [];
  const add = (r, extra = 0) => { if (r.height > 0 && r.width > 0) keep.push([r.top + y0, r.bottom + y0 + extra]); };
  const tw = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT), range = doc.createRange();
  for (let t; (t = tw.nextNode());) { if (!t.data.trim()) continue; range.selectNodeContents(t); for (const r of range.getClientRects()) add(r); }
  for (const e of doc.body.querySelectorAll('*')) {
    const cs = win.getComputedStyle(e), r = e.getBoundingClientRect();
    if (/^(IMG|SVG|CANVAS|VIDEO|TR|HR|BUTTON|INPUT|SELECT|TEXTAREA|FIGURE)$/i.test(e.tagName) || /avoid/.test(cs.breakInside)) add(r);
    if (/^H[1-6]$/.test(e.tagName) || /avoid/.test(cs.breakAfter)) { const nx = e.nextElementSibling; add(r, nx ? Math.min(60, nx.getBoundingClientRect().height) + parseFloat(cs.marginBottom || 0) : 0); }
    if (/^(page|always|left|right)$/.test(cs.breakBefore)) forced.push(r.top + y0);
    if (/^(page|always|left|right)$/.test(cs.breakAfter)) forced.push(r.bottom + y0);
  }
  forced.sort((a, b) => a - b); keep.sort((a, b) => a[0] - b[0]);
  const cuts = [0]; let pos = 0;
  while (pos < total - 1 && cuts.length < 3000) {
    let cut = pos + room; const f = forced.find(v => v > pos + 1 && v <= cut && v < total - 1);
    if (f !== undefined) cut = f; else if (cut >= total) break;
    else for (let again = true; again;) { again = false; for (const [a, b] of keep) if (a < cut - 0.5 && b > cut + 0.5 && a > pos + 1 && b - a < room) { cut = a; again = true; } }
    if (cut < pos + room * 0.1 && f === undefined) cut = pos + room;
    cuts.push(cut); pos = cut;
  }
  return cuts;
}

export async function htmlToPdf(html, o = {}) {
  const [w0, h0] = SIZES[o.size] || SIZES.a4, [w, h] = o.landscape ? [h0, w0] : [w0, h0], margin = +(o.margin ?? 15), room = mm(h - 2 * margin), base = Math.round(mm(w - 2 * margin));
  const { html: page, urls, off: cut } = await linkFiles(html, o.files, o.dir, o.remote);
  if (window.appvpDesktop?.htmlToPdf && !o.files?.size) return { bytes: new Uint8Array(await window.appvpDesktop.htmlToPdf(page, { width: w, height: h, margin })), outline: [], pages: 0, warn: '' };
  const frame = document.createElement('iframe'); frame.setAttribute('sandbox', 'allow-same-origin');
  frame.style.cssText = `position:fixed;left:-30000px;top:0;border:0;width:${base}px;height:${Math.ceil(room)}px;visibility:hidden`;
  let job; const book = new FontBook(new URL(o.fonts || '../documents/fonts/', document.baseURI).href, o.remote ? undefined : localFetch);
  try {
    await new Promise((res, rej) => { frame.onload = res; frame.onerror = rej; frame.srcdoc = page; document.body.append(frame); setTimeout(res, 15000); });
    const doc = frame.contentDocument, win = frame.contentWindow, reset = doc.createElement('style');
    reset.textContent = ':root{color-scheme:light}html,body{height:auto!important;overflow:visible!important}*{animation:none!important;transition:none!important}' + (o.keepMargin ? '' : 'body{margin:0!important}'); doc.head.append(reset);
    if (o.print !== false) printRules(doc);
    for (const s of doc.styleSheets) { try { for (const r of s.cssRules) if (r.type === 5) book.add(r.style.getPropertyValue('font-family'), r.style.getPropertyValue('src'), { weight: r.style.getPropertyValue('font-weight'), style: r.style.getPropertyValue('font-style') }); } catch { /* bỏ qua */ } }
    await Promise.race([Promise.all([doc.fonts.ready, ...[...doc.images].map(i => i.complete ? null : new Promise(r => { i.onload = i.onerror = r; }))]), wait(12000)]);
    /* trang rộng hơn khổ giấy thì thu nhỏ cho vừa, không cắt mất phần bên phải */
    let width = base; const wide = Math.max(doc.documentElement.scrollWidth, doc.body.scrollWidth); if (wide > base + 1) { width = Math.min(wide, base * 3); frame.style.width = width + 'px'; await wait(30); }
    const shrink = base / width, total = Math.ceil(Math.max(doc.documentElement.getBoundingClientRect().height, doc.body.getBoundingClientRect().bottom, 1)), cuts = pageCuts(doc, total, room / shrink);
    job = await PdfJob.start(book);
    const cv = job.canvas(1, 1); cv.virtual(width, total);
    const off = cut + (o.remote ? 0 : remoteCss(doc)), bad = [...doc.images].filter(i => !i.naturalWidth && !('boMang' in i.dataset)).length;
    await html2canvas(doc.documentElement, { canvas: cv, scale: 1, width, height: total, x: 0, y: 0, scrollX: 0, scrollY: 0, windowWidth: width, windowHeight: Math.ceil(room / shrink), useCORS: true, logging: false, backgroundColor: null, imageTimeout: 12000 });
    const W = w / 25.4 * 72, H = h / 25.4 * 72, m = margin / 25.4 * 72, k = PT * shrink, pages = [];
    for (let i = 0; i < cuts.length; i++) { pages.push(await job.page(cv, { W, H, k, top: cuts[i], height: (cuts[i + 1] ?? total) - cuts[i], x: m, y: m })); o.onProgress?.(i + 1, cuts.length); }
    const where = y => { let i = cuts.length - 1; while (i > 0 && cuts[i] > y + 0.5) i--; return [i, H - m - (y - cuts[i]) * k]; };
    for (const a of doc.querySelectorAll('a[href]')) {
      const ref = a.getAttribute('href') || '', goal = ref[0] === '#' && ref.length > 1 ? doc.getElementById(decodeURIComponent(ref.slice(1))) : null; if (!goal && !/^(https?:|mailto:|tel:)/i.test(ref)) continue;
      for (const r of a.getClientRects()) { const [i, y] = where(r.top), rect = [m + r.left * k, y - r.height * k, m + r.right * k, y]; try { if (goal) { const [p, gy] = where(goal.getBoundingClientRect().top); job.link(pages[p] && pages[i], rect, { page: pages[p], y: gy }); } else job.link(pages[i], rect, { uri: ref }); } catch { /* địa chỉ lạ */ } }
    }
    const outline = [...doc.querySelectorAll('h1,h2,h3')].filter(e => e.textContent.trim() && e.getClientRects().length).map(e => ({ level: +e.tagName[1], title: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 200), page: where(e.getBoundingClientRect().top)[0] + 1 }));
    if (doc.title) job.doc.setTitle(doc.title);
    return { bytes: await job.doc.save({ useObjectStreams: true }), pages: pages.length, outline, warn: [bad ? `${bad} ảnh không tải được (thêm file ảnh cùng lúc với file HTML, hoặc nén cả thư mục thành .zip)` : '', off ? `${off} mục nằm trên mạng (ảnh, kiểu dáng) chưa được lấy về. Muốn có thì bật ô "Lấy cả ảnh, kiểu dáng nằm trên mạng".` : ''].filter(Boolean).join(' ') };
  } finally { job?.stop(); frame.remove(); urls.forEach(u => URL.revokeObjectURL(u)); }
}
