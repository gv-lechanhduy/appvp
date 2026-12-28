/* ===== 02-pdf: thao tác PDF bằng pdf-lib / qpdf-wasm / pdf.js ===== */
(function () {
const PS = (window.PS = window.PS || {});
const L = () => window.PDFLib;

/* ---------- tiện ích ---------- */
PS.pageList = function (spec, n) {
  spec = (spec || '').trim();
  if (!spec) return Array.from({ length: n }, (_, i) => i + 1);
  const out = [];
  for (const part of spec.split(/[,;\s]+/).filter(Boolean)) {
    let m, a, b;
    if ((m = /^(\d*)-(\d*)$/.exec(part)) && (m[1] || m[2])) { a = +m[1] || 1; b = +m[2] || n; }
    else if (/^\d+$/.test(part)) a = b = +part;
    else throw new Error(`Khoảng trang không hợp lệ: '${part}'`);
    if (a > b) throw new Error(`Khoảng trang '${part}' bị ngược, hãy viết ${b}-${a}`);
    if (a < 1 || b > n) throw new Error(`Khoảng trang '${part}' nằm ngoài 1–${n}`);
    for (let i = a; i <= b; i++) out.push(i);
  }
  return out;
};
PS.pageRanges = function (spec, n) {
  const out = [];
  for (const part of (spec || '').split(/[,;]/).map(s => s.trim()).filter(Boolean)) {
    const l = PS.pageList(part, n); out.push([l[0], l[l.length - 1]]);
  }
  if (!out.length) throw new Error('Chưa nhập khoảng trang');
  return out;
};
const hex2rgb = h => { const m = /^#?([0-9a-f]{6})$/i.exec(h || ''); const v = m ? parseInt(m[1], 16) : 0x888888; return L().rgb(((v >> 16) & 255) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255); };
const latin1 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return s; };
const fromLatin1 = s => { const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; };

/* ---------- qpdf-wasm: mở khóa / đặt mật khẩu ---------- */
PS.qpdf = async function (args, input) {
  if (!PS._qpdfWasm) PS._qpdfWasm = URL.createObjectURL(await (await fetch('qpdf.wasm')).blob());
  const logs = [];
  /* bản dựng này in thẳng ra console, và giữ hàm in từ lúc khởi tạo */
  const own = ['log', 'warn', 'error'].map(k => [k, console[k]]); own.forEach(([k]) => (console[k] = (...t) => logs.push(t.join(' '))));
  let q; try { q = await window.qpdfCreate({ locateFile: () => PS._qpdfWasm, noInitialRun: true }); } finally { own.forEach(([k, f]) => (console[k] = f)); }
  q.FS.writeFile('/in.pdf', input);
  try { q.callMain(args); } catch (e) { if (e && e.status !== undefined && e.status > 3) logs.push('exit ' + e.status); else if (!(e && e.status !== undefined)) logs.push(String(e && e.message || e)); }
  let out;
  try { out = q.FS.readFile('/out.pdf'); } catch (e) { out = null; }
  if (!out || !out.length) { const msg = logs.join(' '); throw new Error(/invalid password/i.test(msg) ? (args.some(a => /^--password=/.test(a)) ? 'Mật khẩu chưa đúng.' : PS.NEED_PW) : PS.BROKEN); }
  return out;
};
PS.NEED_PW = 'File có mật khẩu. Hãy nhập mật khẩu ở ô "Mật khẩu mở file".';
PS.BROKEN = 'File bị hỏng nặng, không đọc được. Hãy lấy lại bản gốc nếu còn.';
PS.checkPdf = bytes => {
  if (!bytes || !bytes.length) throw new Error('File rỗng (0 KB).');
  if (!latin1(bytes.subarray(0, 1024)).includes('%PDF-')) throw new Error('Đây không phải file PDF, dù tên có đuôi .pdf.');
};
/* Mật khẩu nhập cho cả loạt file: file chỉ bị hạn chế quyền thì mở bằng mật khẩu trống */
PS.qpdfDecrypt = async (bytes, pw) => {
  PS.checkPdf(bytes);
  const go = p => PS.qpdf([...(p ? ['--password=' + p] : []), '--decrypt', '/in.pdf', '/out.pdf'], bytes);
  try { return await go(pw); } catch (e) { if (e.message === PS.BROKEN) { const out = await PS.repairPdf(bytes, pw); PS.fixed = true; return out; } if (pw) try { return await go(''); } catch (e2) { /* giữ lỗi đầu */ } throw e; }
};
/* Đọc lần lượt từng đối tượng còn nguyên rồi ghi thành file mới, không dựa vào bảng tra ở cuối file */
PS.repairPdf = async (bytes, pw) => {
  PS.checkPdf(bytes); await PS.libs();
  const again = async b => { const doc = await L().PDFDocument.load(b, { updateMetadata: false }); if (!doc.getPageCount()) throw new Error('0 trang'); doc.getPages().forEach(p => p.getSize()); return PS.save(doc); };
  try { return await again(bytes); }
  catch (e) { if (e instanceof L().EncryptedPDFError || /encrypt/i.test(e.message || '')) return PS.qpdf([...(pw ? ['--password=' + pw] : []), '--decrypt', '/in.pdf', '/out.pdf'], bytes); }
  /* file tải dở: phần cuối chứa danh sách trang đã mất. Gom các trang còn nguyên rồi viết lại danh sách. */
  const s = latin1(bytes), found = new Map(), whole = new Set(); let top = 0, m;
  for (const re = /(?:^|[\r\n\s])(\d+)\s+(\d+)\s+obj\b/g; (m = re.exec(s));) {
    top = Math.max(top, +m[1]); const end = s.indexOf('endobj', m.index); if (end < 0) break;
    whole.add(+m[1]); const body = s.slice(m.index, Math.min(end, m.index + 20000));
    if (/\/Type\s*\/Page(?![a-zA-Z])/.test(body)) found.set(+m[1], [`${m[1]} ${m[2]} R`, +(/\/Contents\s*\[?\s*(\d+)/.exec(body) || [])[1]]);
  }
  const pages = new Map([...found].filter(([, [, c]]) => whole.has(c)).map(([k, [ref]]) => [k, ref]));   // trang mất hết nội dung thì bỏ
  if (!pages.size) throw new Error(PS.BROKEN);
  const cut = s.lastIndexOf('endobj') + 6, tail = `\n${top + 1} 0 obj\n<</Type/Pages/Count ${pages.size}/Kids[${[...pages.values()].join(' ')}]/MediaBox[0 0 595 842]>>\nendobj\n${top + 2} 0 obj\n<</Type/Catalog/Pages ${top + 1} 0 R>>\nendobj\ntrailer\n<</Size ${top + 3}/Root ${top + 2} 0 R>>\nstartxref\n0\n%%EOF\n`;
  try { return await again(fromLatin1(s.slice(0, cut) + tail)); } catch (e) { throw new Error(PS.BROKEN); }
};
PS.qpdfEncrypt = function (bytes, o) {
  const rnd = () => Array.from(crypto.getRandomValues(new Uint8Array(12)), b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
  const owner = o.owner || rnd();
  const args = [...(o.pw ? ['--password=' + o.pw] : []), '/in.pdf', '--encrypt', o.user || '', owner, '256',
    '--print=' + (o.print || 'full'), '--modify=' + (o.modify || 'all'), '--extract=' + (o.extract ? 'y' : 'n'),
    '--annotate=' + (o.annotate ? 'y' : 'n'), '--', '/out.pdf'];
  return PS.qpdf(args, bytes).then(out => ({ bytes: out, owner }));
};
PS.isEncrypted = async function (bytes) {
  try { await L().PDFDocument.load(bytes, { updateMetadata: false }); return false; }
  catch (e) { return e instanceof L().EncryptedPDFError || /encrypt/i.test(e.message || ''); }
};
PS.loadPdf = async function (bytes, pw) {
  await PS.libs(); PS.checkPdf(bytes);
  const open = async b => { const doc = await L().PDFDocument.load(b, { updateMetadata: false }); if (!doc.getPageCount()) throw new Error('0 trang'); return doc; };
  try { return await open(bytes); }
  catch (e) {
    if (e instanceof L().EncryptedPDFError || /encrypt/i.test(e.message || '')) return open(await PS.qpdfDecrypt(bytes, pw));
    try { const doc = await open(await PS.repairPdf(bytes)); PS.fixed = true; return doc; } catch (e2) { throw new Error(PS.BROKEN); }
  }
};
/* Khung trang đúng như mắt thấy: tính cả vùng cắt và góc xoay.
   u, v tính từ góc dưới trái đang nhìn; at() đổi sang toạ độ trong file. */
PS.view = function (page) {
  const box = b => [Math.min(b.x, b.x + b.width), Math.min(b.y, b.y + b.height), Math.max(b.x, b.x + b.width), Math.max(b.y, b.y + b.height)];
  const m = box(page.getMediaBox()), c = box(page.getCropBox());
  let [x0, y0, x1, y1] = [Math.max(m[0], c[0]), Math.max(m[1], c[1]), Math.min(m[2], c[2]), Math.min(m[3], c[3])];
  if (x1 - x0 < 1 || y1 - y0 < 1) [x0, y0, x1, y1] = m;
  const rot = ((Math.round(page.getRotation().angle / 90) * 90) % 360 + 360) % 360, turned = rot === 90 || rot === 270;
  const at = (u, v) => rot === 90 ? [x1 - v, y0 + u] : rot === 180 ? [x1 - u, y1 - v] : rot === 270 ? [x0 + v, y1 - u] : [x0 + u, y0 + v];
  return { rot, at, W: turned ? y1 - y0 : x1 - x0, H: turned ? x1 - x0 : y1 - y0,
    rect: (u0, v0, u1, v1) => { const [a, b] = at(u0, v0), [d, e] = at(u1, v1); return [Math.min(a, d), Math.min(b, e), Math.abs(a - d), Math.abs(b - e)]; } };
};
PS.save = doc => doc.save({ useObjectStreams: true });

/* ---------- font Unicode (tiếng Việt) ---------- */
PS.userFonts = {};
const FONT_FILES = { regular: 'Tinos-Regular.ttf', bold: 'Tinos-Bold.ttf', italic: 'Tinos-Italic.ttf', bolditalic: 'Tinos-BoldItalic.ttf' };
const fontBytesCache = {};
async function fontBytes(v) {
  if (PS.userFonts[v]) return PS.userFonts[v];
  if (PS.userFonts.regular && v !== 'regular') return PS.userFonts.regular;
  if (fontBytesCache[v]) return fontBytesCache[v];
  let err;
  for (const base of PS.CDN.fonts) {
    try { const r = await fetch(base + FONT_FILES[v]); if (!r.ok) throw new Error(r.status); return (fontBytesCache[v] = new Uint8Array(await r.arrayBuffer())); }
    catch (e) { err = e; }
  }
  throw err || new Error('không tải được font');
}
PS.makeFonts = function (doc) {
  const { StandardFonts } = L();
  const std = { regular: StandardFonts.TimesRoman, bold: StandardFonts.TimesRomanBold, italic: StandardFonts.TimesRomanItalic, bolditalic: StandardFonts.TimesRomanBoldItalic };
  const self = { uni: false, warn: '', cache: {} };
  try { if (window.fontkit) { doc.registerFontkit(window.fontkit); self.uni = true; } else self.warn = 'không có fontkit'; } catch (e) { self.warn = e.message; }
  self.get = async v => {
    if (self.cache[v]) return self.cache[v];
    let f = null;
    if (self.uni) { try { f = await doc.embedFont(await fontBytes(v), { subset: true }); } catch (e) { self.uni = false; self.warn = 'không tải được font Unicode: ' + e.message; } }
    if (!f) f = await doc.embedFont(std[v]);
    return (self.cache[v] = f);
  };
  self.fit = t => (self.uni ? PS.nfc(t) : PS.stripVN(t));
  return self;
};

/* ---------- outline (bookmark) ---------- */
PS.setOutline = function (doc, entries) {
  const { PDFName, PDFHexString, PDFNumber, PDFNull } = L(), ctx = doc.context, pages = doc.getPages();
  const list = PS.normalizeLevels(entries.filter(e => e.page >= 1 && e.page <= pages.length));
  const catalog = doc.catalog;
  if (!list.length) { catalog.delete(PDFName.of('Outlines')); return; }
  const root = { children: [] }, stack = [{ level: 0, node: root }];
  for (const e of list) {
    const node = { title: e.title, page: e.page, children: [] };
    while (stack[stack.length - 1].level >= e.level) stack.pop();
    stack[stack.length - 1].node.children.push(node); stack.push({ level: e.level, node });
  }
  const outlinesRef = ctx.nextRef();
  const build = (children, parentRef) => {
    const refs = children.map(() => ctx.nextRef()); let total = children.length;
    children.forEach((c, i) => {
      const d = ctx.obj({});
      d.set(PDFName.of('Title'), PDFHexString.fromText(c.title));
      d.set(PDFName.of('Parent'), parentRef);
      d.set(PDFName.of('Dest'), ctx.obj([pages[c.page - 1].ref, PDFName.of('XYZ'), PDFNull, PDFNull, PDFNull]));
      if (i > 0) d.set(PDFName.of('Prev'), refs[i - 1]);
      if (i < children.length - 1) d.set(PDFName.of('Next'), refs[i + 1]);
      if (c.children.length) {
        const r = build(c.children, refs[i]);
        d.set(PDFName.of('First'), r.first); d.set(PDFName.of('Last'), r.last); d.set(PDFName.of('Count'), PDFNumber.of(r.total)); total += r.total;
      }
      ctx.assign(refs[i], d);
    });
    return { first: refs[0], last: refs[refs.length - 1], total };
  };
  const r = build(root.children, outlinesRef);
  const o = ctx.obj({}); o.set(PDFName.of('Type'), PDFName.of('Outlines'));
  o.set(PDFName.of('First'), r.first); o.set(PDFName.of('Last'), r.last); o.set(PDFName.of('Count'), PDFNumber.of(r.total));
  ctx.assign(outlinesRef, o);
  catalog.set(PDFName.of('Outlines'), outlinesRef);
  catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
};

/* ---------- mục lục (trang TOC có link) ---------- */
PS.insertToc = async function (doc, heads, o = {}) {
  const { rgb, PDFName } = L(), ctx = doc.context;
  heads = heads.filter(h => h.level >= 1 && h.level <= (o.levels || 3));
  if (!heads.length) throw new Error('Không có heading nào để tạo mục lục');
  const fonts = PS.makeFonts(doc), fr = await fonts.get('regular'), fb = await fonts.get('bold');
  const at = Math.max(0, Math.min(+o.insertAt || 0, doc.getPageCount()));
  const ref = doc.getPage(Math.min(at, doc.getPageCount() - 1)), { width: W, height: H } = ref.getSize();
  const margin = 56, lh = 19, topFirst = 110, topNext = 70;
  const perFirst = Math.max(1, Math.floor((H - margin - topFirst) / lh)), perNext = Math.max(1, Math.floor((H - margin - topNext) / lh));
  const nPages = heads.length <= perFirst ? 1 : 1 + Math.ceil((heads.length - perFirst) / perNext);
  const tocPages = []; for (let i = 0; i < nPages; i++) tocPages.push(doc.insertPage(at + i, [W, H]));
  const shown = p1 => (p1 - 1) + ((p1 - 1) >= at ? nPages : 0) + 1;
  const all = doc.getPages(), rightX = W - margin; let pos = 0;
  tocPages.forEach((page, i) => {
    let y = H - (i === 0 ? topFirst : topNext);
    if (i === 0) { const t = fonts.fit(o.title || 'MỤC LỤC'); page.drawText(t, { x: (W - fb.widthOfTextAtSize(t, 16)) / 2, y: H - 70, size: 16, font: fb }); }
    const cap = i === 0 ? perFirst : perNext;
    for (const h of heads.slice(pos, pos + cap)) {
      const fs = h.level === 1 ? 12 : 11, f = h.level === 1 ? fb : fr, x0 = margin + (h.level - 1) * 16;
      const num = String(shown(h.page)), nw = f.widthOfTextAtSize(num, fs), avail = rightX - nw - 24 - x0;
      let text = fonts.fit(h.title).replace(/\s+/g, ' ').trim();
      while (f.widthOfTextAtSize(text, fs) > avail && text.length > 4) text = text.slice(0, -2).trimEnd() + '…';
      if (!fonts.uni) text = text.replace(/…/g, '...');
      const tw = f.widthOfTextAtSize(text, fs);
      page.drawText(text, { x: x0, y, size: fs, font: f });
      const dw = fr.widthOfTextAtSize(' .', fs), cnt = Math.floor((rightX - nw - 6 - (x0 + tw + 6)) / dw);
      if (cnt > 0) page.drawText(' .'.repeat(cnt), { x: x0 + tw + 6, y, size: fs, font: fr, color: rgb(0.45, 0.45, 0.45) });
      page.drawText(num, { x: rightX - nw, y, size: fs, font: f });
      const target = all[shown(h.page) - 1];
      if (target) {
        const link = ctx.register(ctx.obj({ Type: 'Annot', Subtype: 'Link', Rect: [x0, y - 3, rightX, y + fs], Border: [0, 0, 0], Dest: [target.ref, 'Fit'] }));
        page.node.addAnnot(link);
      }
      y -= lh;
    }
    pos += cap;
  });
  return { pages: nPages, warn: fonts.uni ? '' : 'Mục lục dùng chữ không dấu vì chưa nạp được font Unicode.' };
};
PS.applyTocBookmarks = async function (doc, heads, o = {}) {
  heads = heads.filter(h => +h.level >= 1);
  if (!heads.length) throw new Error('Không có heading nào');
  const at = Math.max(0, Math.min(+o.insertAt || 0, doc.getPageCount()));
  let n = 0, warn = '';
  if (o.toc) { const r = await PS.insertToc(doc, heads, { title: o.title, insertAt: at, levels: o.tocLevels || 3 }); n = r.pages; warn = r.warn; }
  if (o.bookmarks) {
    const e = heads.map(h => ({ level: +h.level, title: h.title.trim(), page: h.page + ((h.page - 1) >= at ? n : 0) }));
    if (o.toc) e.push({ level: 1, title: o.title || 'MỤC LỤC', page: at + 1 });
    e.sort((a, b) => a.page - b.page);
    PS.setOutline(doc, e);
  }
  return { tocPages: n, warn };
};

/* ---------- bookmark: ghi / xóa / xuất / nhập văn bản ---------- */
PS.pdfPages = async (bytes, pw) => (await PS.openPdfjs(bytes, pw)).numPages;
PS.applyOutline = async function (bytes, entries, pw) {
  const doc = await PS.loadPdf(bytes, pw), n = doc.getPageCount();
  const bad = entries.find(e => !(e.page >= 1 && e.page <= n));
  if (bad) throw new Error(`Bookmark "${bad.title}" trỏ tới trang ${bad.page} — ngoài phạm vi 1–${n}`);
  PS.setOutline(doc, entries); return PS.save(doc);
};
PS.removeOutline = async function (bytes, pw) {
  const { PDFName } = L(), doc = await PS.loadPdf(bytes, pw);
  doc.catalog.delete(PDFName.of('Outlines'));
  const pm = doc.catalog.get(PDFName.of('PageMode')); if (pm && String(pm) === '/UseOutlines') doc.catalog.delete(PDFName.of('PageMode'));
  return PS.save(doc);
};
PS.outlineToText = entries => entries.map(e => '  '.repeat(Math.max(0, e.level - 1)) + e.title + '\t' + e.page).join('\n');
PS.parseOutlineText = function (text, o = {}) {
  const lines = text.split(/\r?\n/).map(l => l.replace(/\s+$/, '')).filter(l => l.trim()), offset = +o.offset || 0;
  if (!lines.length) throw new Error('Chưa có nội dung để nạp');
  const allEnd = lines.every(l => /\s\d{1,5}$/.test(l.trim()));
  const indents = [...new Set(lines.map(l => /^[\t ]*/.exec(l)[0].replace(/\t/g, '  ').length))].sort((a, b) => a - b);
  const byIndent = indents.length > 1;
  const parsed = lines.map(raw => {
    const t = raw.trim(); let m = /^(.*\S)(?:\s*[.·…_]{2,}\s*|\t+|\s{2,})(\d{1,5})$/.exec(t);
    if (!m && allEnd) m = /^(.*\S)\s+(\d{1,5})$/.exec(t);
    const title = (m ? m[1] : t).replace(/[.·…_\s]+$/, '').trim();
    return { raw, title, page: m ? +m[2] : null, ind: /^[\t ]*/.exec(raw)[0].replace(/\t/g, '  ').length, fam: PS.matchNumbering(title)[0] };
  });
  const order = ['chuong', 'roman', 'muc', 'dieu', 'alpha', 'dec1', 'dec2', 'dec3', 'dec4', 'dec5'];
  const present = order.filter(f => parsed.some(p => p.fam === f)), rank = f => present.indexOf(f) + 1;
  let last = 1 - offset;
  const rows = parsed.map(p => {
    const level = byIndent ? indents.indexOf(p.ind) + 1 : (p.fam ? rank(p.fam) : 1);
    if (p.page != null) last = p.page;
    return { level, title: p.title, orig: p.title, page: last + offset, y: 0, kind: 'text' };
  });
  return PS.normalizeLevels(rows);
};

/* ---------- gộp / tách / sắp xếp / cắt ---------- */
PS.mergePdfs = async function (files, o = {}) {
  const { PDFDocument } = L(), out = await PDFDocument.create(), marks = [];
  for (const f of files) {
    const src = await PS.loadPdf(f.bytes, f.pw), start = out.getPageCount();
    (await out.copyPages(src, src.getPageIndices())).forEach(p => out.addPage(p));
    marks.push({ level: 1, title: PS.stem(f.name), page: start + 1 });
    for (const e of f.outline || []) marks.push({ level: e.level + 1, title: e.title, page: e.page + start });   // giữ bookmark gốc của từng file
  }
  if (o.bookmarks !== false) PS.setOutline(out, marks);
  else if (marks.some(m => m.level > 1)) PS.setOutline(out, marks.filter(m => m.level > 1).map(m => Object.assign({}, m, { level: m.level - 1 })));
  return PS.save(out);
};
async function slice(src, a, b, outline) {
  const out = await L().PDFDocument.create(), idx = []; for (let i = a - 1; i <= b - 1; i++) idx.push(i);
  (await out.copyPages(src, idx)).forEach(p => out.addPage(p));
  if (outline && outline.length) { const e = outline.filter(x => x.page >= a && x.page <= b).map(x => Object.assign({}, x, { page: x.page - a + 1 })); if (e.length) PS.setOutline(out, e); }
  return PS.save(out);
}
PS.splitPdf = async function (bytes, base, mode, value, o = {}) {
  const src = await PS.loadPdf(bytes, o.pw), n = src.getPageCount(), parts = [];
  if (mode === 'ranges') PS.pageRanges(value, n).forEach(([a, b]) => parts.push([a === b ? `${base}_tr${a}.pdf` : `${base}_tr${a}-${b}.pdf`, a, b]));
  else if (mode === 'every') { const k = Math.max(1, +value || 1); for (let a = 1, i = 1; a <= n; a += k, i++) parts.push([`${base}_${String(i).padStart(2, '0')}.pdf`, a, Math.min(a + k - 1, n)]); }
  else if (mode === 'each') for (let a = 1; a <= n; a++) parts.push([`${base}_tr${String(a).padStart(String(n).length, '0')}.pdf`, a, a]);
  else if (mode === 'headings') {
    const lvl = +value || 1, marks = [...new Map((o.headings || []).filter(h => +h.level === lvl).sort((a, b) => a.page - b.page).map(h => [h.page, h.title])).entries()];
    if (!marks.length) throw new Error('Không có heading đúng cấp đã chọn');
    if (marks[0][0] > 1) parts.push([`${base}_00_mo_dau.pdf`, 1, marks[0][0] - 1]);
    marks.forEach(([p, t], i) => parts.push([`${base}_${String(i + 1).padStart(2, '0')}_${PS.safeName(t)}.pdf`, p, Math.max(p, (marks[i + 1] ? marks[i + 1][0] - 1 : n))]));
  } else throw new Error('Chế độ tách không hợp lệ');
  const res = [];
  for (const [name, a, b] of parts) res.push({ name, bytes: await slice(src, a, b, o.outline), mime: 'application/pdf' });
  return res;
};
PS.organizePdf = async function (bytes, plan, pw, outline) {
  const { PDFDocument, degrees } = L(), src = await PS.loadPdf(bytes, pw), out = await PDFDocument.create();
  if (!plan.length) throw new Error('Không còn trang nào để xuất');
  for (const it of plan) {
    const [p] = await out.copyPages(src, [it.i]);
    if (it.rot) p.setRotation(degrees((((p.getRotation().angle + it.rot) % 360) + 360) % 360));
    out.addPage(p);
  }
  if (outline && outline.length) {                      // bookmark trỏ tới trang bị xóa thì bỏ; trang bị đổi chỗ thì trỏ theo vị trí mới
    const pos = new Map(); plan.forEach((it, k) => { if (!pos.has(it.i + 1)) pos.set(it.i + 1, k + 1); });
    const e = outline.filter(x => pos.has(x.page)).map(x => Object.assign({}, x, { page: pos.get(x.page) })).sort((a, b) => a.page - b.page);
    if (e.length) PS.setOutline(out, e);
  }
  return PS.save(out);
};
PS.cropPdf = async function (bytes, o) {
  const { PDFDocument } = L(), src = await PS.loadPdf(bytes, o.pw), n = src.getPageCount();
  const sel = new Set(PS.pageList(o.pages, n)), box = (p, x, y, w, h) => { p.setCropBox(x, y, w, h); p.setMediaBox(x, y, w, h); };
  if (o.mode === 'margins') {
    src.getPages().forEach((p, i) => {
      if (!sel.has(i + 1)) return;
      const { W, H, rect } = PS.view(p);
      if (W - o.left - o.right < 20 || H - o.top - o.bottom < 20) throw new Error('Lề cắt quá lớn so với kích thước trang ' + (i + 1));
      box(p, ...rect(o.left, o.bottom, W - o.right, H - o.top));
    });
    return PS.save(src);
  }
  const out = await PDFDocument.create();
  for (let i = 0; i < n; i++) {
    if (!sel.has(i + 1)) { const [p] = await out.copyPages(src, [i]); out.addPage(p); continue; }
    const [a, b] = await out.copyPages(src, [i, i]), { W, H, rect } = PS.view(a);
    if (o.mode === 'halfLR') { box(a, ...rect(0, 0, W / 2, H)); box(b, ...rect(W / 2, 0, W, H)); }
    else { box(a, ...rect(0, H / 2, W, H)); box(b, ...rect(0, 0, W, H / 2)); }
    out.addPage(a); out.addPage(b);
  }
  return PS.save(out);
};

/* ---------- đánh số trang / metadata ---------- */
PS.addPageNumbers = async function (bytes, o) {
  const doc = await PS.loadPdf(bytes, o.pw), fonts = PS.makeFonts(doc), font = await fonts.get('regular'), n = doc.getPageCount();
  const sel = new Set(PS.pageList(o.pages, n)), size = +o.size || 11, margin = +o.margin || 28;
  let k = +o.start || 1; const first = doc.getPages();
  first.forEach((p, i) => {
    if (!sel.has(i + 1) || (o.skipFirst && i === 0)) return;
    const { W, H, at, rot } = PS.view(p);
    const t = fonts.fit((o.format || '{n}').replace('{n}', k).replace('{N}', n + (+o.start || 1) - 1 - (o.skipFirst ? 1 : 0)));
    const w = font.widthOfTextAtSize(t, size);
    const u = o.pos.endsWith('l') ? margin : o.pos.endsWith('r') ? W - margin - w : (W - w) / 2;
    const [x, y] = at(u, o.pos.startsWith('t') ? H - margin - size * 0.7 : margin - size * 0.3);
    p.drawText(t, { x, y, size, font, rotate: L().degrees(rot) });
    k++;
  });
  return { bytes: await PS.save(doc), warn: fonts.uni ? '' : fonts.warn };
};
PS.getMeta = async function (bytes, pw) {
  const d = await PS.loadPdf(bytes, pw);
  return { title: d.getTitle() || '', author: d.getAuthor() || '', subject: d.getSubject() || '', keywords: d.getKeywords() || '', creator: d.getCreator() || '', producer: d.getProducer() || '' };
};
PS.setMeta = async function (bytes, m, pw) {
  const d = await PS.loadPdf(bytes, pw);
  d.setTitle(m.title || ''); d.setAuthor(m.author || ''); d.setSubject(m.subject || '');
  d.setKeywords((m.keywords || '').split(/[,;]/).map(s => s.trim()).filter(Boolean)); d.setCreator(m.creator || ''); d.setProducer(m.producer || '');
  return PS.save(d);
};

/* ---------- watermark: đóng ---------- */
function beginWM(page) {
  const { PDFOperator, PDFOperatorNames, PDFName } = L(), ctx = page.doc.context;
  const dict = ctx.obj({}); dict.set(PDFName.of('Type'), PDFName.of('Pagination')); dict.set(PDFName.of('Subtype'), PDFName.of('Watermark'));
  page.pushOperators(PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence, [PDFName.of('Artifact'), dict]));
}
const endWM = page => page.pushOperators(L().PDFOperator.of(L().PDFOperatorNames.EndMarkedContent));

PS.addWatermark = async function (bytes, o) {
  const { degrees } = L(), doc = await PS.loadPdf(bytes, o.pw), n = doc.getPageCount(), sel = new Set(PS.pageList(o.pages, n));
  const th = (+o.rotate || 0) * Math.PI / 180, c = Math.cos(th), s = Math.sin(th), opacity = Math.max(0.02, Math.min(1, (+o.opacity || 30) / 100));
  let warn = '', draw, w, h, yOff, seen; const spin = () => degrees(seen.rot + (+o.rotate || 0));
  if (o.type === 'image') {
    if (!o.image) throw new Error('Chưa chọn ảnh watermark');
    const img = o.image.type === 'png' ? await doc.embedPng(o.image.bytes) : await doc.embedJpg(o.image.bytes);
    draw = (page, x, y) => page.drawImage(img, { x, y, width: w, height: h, rotate: spin(), opacity });
    o._img = img;
  } else {
    if (!(o.text || '').trim()) throw new Error('Chưa nhập nội dung watermark');
    const fonts = PS.makeFonts(doc), font = await fonts.get(o.bold ? 'bold' : 'regular'), text = fonts.fit(o.text), size = +o.size || 48, color = hex2rgb(o.color);
    if (!fonts.uni && PS.nfc(o.text) !== text) warn = 'Chưa nạp được font Unicode nên watermark phải bỏ dấu tiếng Việt.';
    w = font.widthOfTextAtSize(text, size); h = size; yOff = size * 0.35;
    draw = (page, x, y) => page.drawText(text, { x, y, size, font, color, opacity, rotate: spin() });
  }
  doc.getPages().forEach((page, i) => {
    if (!sel.has(i + 1)) return;
    seen = PS.view(page); const { W, H } = seen;
    if (o.type === 'image') { w = W * (+o.scale || 50) / 100; h = w * o._img.height / o._img.width; yOff = h / 2; }
    const hw = w / 2, centers = [];
    if (o.mode === 'tile') {
      const sx = w + (+o.gapX || 60), sy = h + (+o.gapY || 80), R = Math.hypot(W, H) / 2 + Math.max(w, h);
      for (let j = -Math.ceil(R / sy); j <= Math.ceil(R / sy); j++) for (let i2 = -Math.ceil(R / sx); i2 <= Math.ceil(R / sx); i2++) {
        const a = i2 * sx + (j % 2 ? sx / 2 : 0), b = j * sy, x = W / 2 + a * c - b * s, y = H / 2 + a * s + b * c;
        if (x > -w && x < W + w && y > -h && y < H + h) centers.push([x, y]);
      }
      if (centers.length > 600) centers.length = 600;
    } else centers.push([W / 2, H / 2]);
    beginWM(page);
    for (const [cx, cy] of centers) draw(page, ...seen.at(cx - (hw * c - yOff * s), cy - (hw * s + yOff * c)));
    endWM(page);
  });
  return { bytes: await PS.save(doc), warn };
};

/* ---------- watermark: quét & xóa ---------- */
function maskContent(s) {
  const n = s.length, out = []; let i = 0, last = 0, inBI = false;
  const ws = ch => ch === undefined || ch === ' ' || ch === '\n' || ch === '\r' || ch === '\t' || ch === '\f' || ch === '\0';
  const blank = (a, b) => { out.push(s.slice(last, a), ' '.repeat(b - a)); last = b; };
  while (i < n) {
    const c = s[i];
    if (c === '(') { let d = 1, j = i + 1; while (j < n && d > 0) { const cj = s[j]; if (cj === '\\') j += 2; else { if (cj === '(') d++; else if (cj === ')') d--; j++; } } j = Math.min(j, n); blank(i, j); i = j; }
    else if (c === '<') { if (s[i + 1] === '<') i += 2; else { const j = s.indexOf('>', i), e = j < 0 ? n : j + 1; blank(i, e); i = e; } }
    else if (c === '%') { let j = i; while (j < n && s[j] !== '\n' && s[j] !== '\r') j++; blank(i, j); i = j; }
    else if (c === 'B' && s[i + 1] === 'I' && ws(s[i - 1]) && ws(s[i + 2])) { inBI = true; i += 2; }
    else if (inBI && c === 'I' && s[i + 1] === 'D' && ws(s[i - 1]) && ws(s[i + 2])) {
      const re = /[\s\0]EI(?=[\s\0]|$)/g; re.lastIndex = i + 2; const m = re.exec(s), e = m ? m.index + 1 : n;
      blank(i + 2, e); i = e; inBI = false;
    } else i++;
  }
  out.push(s.slice(last)); return out.join('');
}
function pageContentBytes(doc, page) {
  const { PDFName, PDFArray, PDFRawStream, decodePDFRawStream } = L(), ctx = doc.context, parts = [];
  const walk = o => {
    o = ctx.lookup(o); if (!o) return;
    if (o instanceof PDFArray) { o.asArray().forEach(walk); return; }
    if (o instanceof PDFRawStream) parts.push(decodePDFRawStream(o).decode());
    else if (o.getUnencodedContents) parts.push(o.getUnencodedContents());
  };
  walk(page.node.get(PDFName.of('Contents')));
  return parts.map(latin1).join('\n');
}
function setPageContent(doc, page, str) {
  const ctx = doc.context, ref = ctx.register(ctx.flateStream(fromLatin1(str)));
  page.node.set(L().PDFName.of('Contents'), ref);
}
function pageResources(doc, page) {
  const { PDFName, PDFDict } = L(); let node = page.node, guard = 0;
  while (node && guard++ < 20) {
    const r = node.get(PDFName.of('Resources')); if (r) { const d = doc.context.lookup(r); if (d instanceof PDFDict) return d; }
    node = node.get(PDFName.of('Parent')) ? doc.context.lookup(node.get(PDFName.of('Parent'))) : null;
  }
  return null;
}
function subDict(doc, res, key) { const { PDFName, PDFDict } = L(); if (!res) return null; const d = doc.context.lookup(res.get(PDFName.of(key))); return d instanceof PDFDict ? d : null; }
const nameOf = (o) => (o && o.asString ? o.asString().replace(/^\//, '') : '');
function ocgName(doc, props, key) {
  const { PDFName, PDFDict, PDFString, PDFHexString } = L(); if (!props) return '';
  const d = doc.context.lookup(props.get(PDFName.of(key))); if (!(d instanceof PDFDict)) return '';
  let nm = doc.context.lookup(d.get(PDFName.of('Name')));
  if (!nm) { const ocgs = doc.context.lookup(d.get(PDFName.of('OCGs'))); if (ocgs instanceof PDFDict) nm = doc.context.lookup(ocgs.get(PDFName.of('Name'))); }
  try { return nm && (nm instanceof PDFString || nm instanceof PDFHexString) ? nm.decodeText() : ''; } catch (e) { return ''; }
}
function bdcStart(m, idx) {   // m = chuỗi đã mask; tìm vị trí bắt đầu toán hạng của BDC tại idx
  let j = idx - 1; const ws = c => /\s/.test(c);
  while (j >= 0 && ws(m[j])) j--;
  if (m[j] === '>' && m[j - 1] === '>') { let d = 0; for (; j >= 1; j--) { if (m[j] === '>' && m[j - 1] === '>') { d++; j--; } else if (m[j] === '<' && m[j - 1] === '<') { d--; j--; if (d === 0) { j--; break; } } } }
  else { while (j >= 0 && !ws(m[j]) && m[j] !== '/') j--; if (m[j] === '/') j--; }
  while (j >= 0 && ws(m[j])) j--;
  while (j >= 0 && !ws(m[j]) && m[j] !== '/') j--;
  return Math.max(0, m[j] === '/' ? j : j + 1);
}
function markedBlocks(doc, page, s, m, kw) {
  const res = pageResources(doc, page), props = subDict(doc, res, 'Properties');
  const re = /(^|[\s>\])])(BDC|BMC|EMC)(?=[\s/<[(]|$)/g, stack = [], found = []; let mt;
  while ((mt = re.exec(m))) {
    const idx = mt.index + mt[1].length, op = mt[2];
    if (op === 'EMC') { const st = stack.pop(); if (st && st.wm) found.push([st.start, idx + 3, st.why]); }
    else if (op === 'BMC') stack.push({ start: idx, wm: false });
    else {
      const start = bdcStart(m, idx), operands = s.slice(start, idx); let wm = false, why = '';
      if (/\/Subtype\s*\/Watermark/.test(operands) || /\/Watermark\b/.test(operands.split('<<')[0] || '')) { wm = true; why = 'artifact'; }
      else { const pm = /\/(\S+)\s*\/(\S+)\s*$/.exec(operands.trim()); if (pm && pm[1] === 'OC') { const nm = ocgName(doc, props, pm[2]); if (/watermark|bản quyền|ban quyen/i.test(nm) || (kw && nm.toLowerCase().includes(kw))) { wm = true; why = 'layer'; } } }
      stack.push({ start, wm, why });
    }
  }
  found.sort((a, b) => a[0] - b[0]);
  const top = []; for (const f of found) if (!top.length || f[0] >= top[top.length - 1][1]) top.push(f);
  return top;
}
function decodeLiteral(lit) {
  return lit.replace(/\\([nrtbf()\\]|[0-7]{1,3}|\r?\n)/g, (_, g) => g === 'n' ? '\n' : g === 'r' ? '\r' : g === 't' ? '\t' : g === 'b' ? '\b' : g === 'f' ? '\f' : /^[0-7]/.test(g) ? String.fromCharCode(parseInt(g, 8)) : /^\r?\n$/.test(g) ? '' : g);
}
function textBlocks(s, m, phrase) {
  const out = [], ph = phrase.toLowerCase().replace(/\s+/g, ''); const re = /(^|[\s>\])])BT(?=[\s/<[(])/g; let mt;
  while ((mt = re.exec(m))) {
    const a = mt.index + mt[1].length, er = /(^|[\s>\])])ET(?=[\s/<[(]|$)/g; er.lastIndex = a + 2; const em = er.exec(m); if (!em) break;
    const b = em.index + em[1].length + 2, blk = s.slice(a, b); let all = '';
    for (const x of blk.matchAll(/\(((?:\\[\s\S]|[^\\()])*)\)|<([0-9A-Fa-f\s]+)>/g)) {
      if (x[1] !== undefined) all += decodeLiteral(x[1]);
      else { const hx = x[2].replace(/\s+/g, ''), bytes = hx.match(/../g) || []; const raw = bytes.map(h => parseInt(h, 16));
        all += raw.filter(v => v).map(v => String.fromCharCode(v)).join('');
        if (raw.length % 2 === 0) all += '\u0001' + raw.reduce((t, v, i) => (i % 2 ? t + String.fromCharCode((raw[i - 1] << 8) | v) : t), ''); }
    }
    if (all.toLowerCase().replace(/\s+/g, '').includes(ph)) out.push([a, b]);
    re.lastIndex = b;
  }
  return out;
}
function xobjDos(doc, page, s, m) {   // [{name, ref/key, start, end}]
  const { PDFName, PDFRef } = L(), res = pageResources(doc, page), xo = subDict(doc, res, 'XObject'), out = [];
  if (!xo) return out;
  const re = /\/([^\s/<>[\]()]+)\s+Do(?=[\s/<[(]|$)/g; let mt;
  while ((mt = re.exec(m))) {
    const nm = mt[1].replace(/#([0-9A-Fa-f]{2})/g, (_, h) => String.fromCharCode(parseInt(h, 16))), raw = xo.get(PDFName.of(nm));
    if (!raw) continue;
    const obj = doc.context.lookup(raw);
    out.push({ name: nm, key: raw instanceof PDFRef ? raw.tag : null, obj, start: mt.index, end: mt.index + mt[0].length });
  }
  return out;
}
PS.scanWatermarks = async function (bytes, pw) {
  const { PDFName, PDFNumber } = L(), doc = await PS.loadPdf(bytes, pw), pages = doc.getPages(), cand = new Map();
  let tagged = 0, layers = 0, annots = 0;
  pages.forEach(page => {
    const s = pageContentBytes(doc, page), m = maskContent(s);
    for (const b of markedBlocks(doc, page, s, m, '')) b[2] === 'artifact' ? tagged++ : layers++;
    const seen = new Set();
    for (const d of xobjDos(doc, page, s, m)) {
      if (!d.key || seen.has(d.key)) continue; seen.add(d.key);
      const st = nameOf(d.obj.dict ? d.obj.dict.get(PDFName.of('Subtype')) : null);
      let e = cand.get(d.key); if (!e) { const wd = d.obj.dict && d.obj.dict.lookup(PDFName.of('Width'), PDFNumber); const hd = d.obj.dict && d.obj.dict.lookup(PDFName.of('Height'), PDFNumber); e = { id: d.key, type: st || '?', w: wd ? wd.asNumber() : 0, h: hd ? hd.asNumber() : 0, pages: 0, name: d.name }; cand.set(d.key, e); }
      e.pages++;
    }
    const an = page.node.Annots && page.node.Annots();
    if (an) for (let i = 0; i < an.size(); i++) { const a = doc.context.lookup(an.get(i)); if (a && a.get && nameOf(a.get(PDFName.of('Subtype'))) === 'Watermark') annots++; }
  });
  const N = pages.length, need = Math.max(2, Math.ceil(N * 0.5));
  const candidates = [...cand.values()].filter(c => c.pages >= need && (c.type === 'Image' || c.type === 'Form')).sort((a, b) => b.pages - a.pages);
  return { pages: N, tagged, layers, annots, candidates };
};
PS.removeWatermarks = async function (bytes, o = {}) {
  const { PDFName, PDFArray } = L(), doc = await PS.loadPdf(bytes, o.pw), pages = doc.getPages(), sel = new Set(PS.pageList(o.pages, pages.length));
  const stat = { marked: 0, text: 0, xobj: 0, annots: 0 }, kw = (o.keyword || '').toLowerCase(), phrase = (o.text || '').trim(), chosen = new Set(o.xobjs || []);
  pages.forEach((page, pi) => {
    if (!sel.has(pi + 1)) return;
    let s = pageContentBytes(doc, page), m = maskContent(s), ranges = [];
    if (o.marked !== false) for (const [a, b] of markedBlocks(doc, page, s, m, kw)) { ranges.push([a, b]); stat.marked++; }
    if (phrase) for (const [a, b] of textBlocks(s, m, phrase)) { ranges.push([a, b]); stat.text++; }
    if (chosen.size) for (const d of xobjDos(doc, page, s, m)) if (d.key && chosen.has(d.key)) { ranges.push([d.start, d.end]); stat.xobj++; }
    if (ranges.length) {
      ranges.sort((a, b) => a[0] - b[0]); let out = '', pos = 0;
      for (const [a, b] of ranges) { if (a < pos) continue; out += s.slice(pos, a) + '\n'; pos = b; }
      out += s.slice(pos); setPageContent(doc, page, out);
    }
    if (o.annots !== false) {
      const an = page.node.Annots && page.node.Annots();
      if (an) { const keep = []; for (let i = 0; i < an.size(); i++) { const a = doc.context.lookup(an.get(i)); if (a && a.get && nameOf(a.get(PDFName.of('Subtype'))) === 'Watermark') stat.annots++; else keep.push(an.get(i)); }
        if (keep.length !== an.size()) page.node.set(PDFName.of('Annots'), doc.context.obj(keep)); }
    }
  });
  return { bytes: await PS.save(doc), stat };
};

/* ---------- ảnh <-> PDF, rasterize ---------- */
PS.toPngBytes = async function (blob) {
  const bmp = await createImageBitmap(blob), cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height); ctx.drawImage(bmp, 0, 0);
  return new Uint8Array(await (await new Promise(r => cv.toBlob(r, 'image/png'))).arrayBuffer());
};
/* Ảnh chụp bằng điện thoại ghi hướng xoay trong EXIF, PDF thì không hiểu: xoay thẳng ảnh trước khi đưa vào */
const turnedJpeg = u => {
  const v = new DataView(u.buffer, u.byteOffset, u.byteLength); let i = 2;
  while (i + 10 < u.length && u[i] === 0xff) {
    const len = v.getUint16(i + 2);
    if (u[i + 1] === 0xe1 && v.getUint32(i + 4) === 0x45786966) {
      const t = i + 10, le = v.getUint16(t) === 0x4949; let p = t + v.getUint32(t + 4, le); if (p + 2 > u.length) return false;
      for (let n = v.getUint16(p, le), k = 0; k < n && p + 14 + k * 12 <= u.length; k++) if (v.getUint16(p + 2 + k * 12, le) === 0x0112) return v.getUint16(p + 10 + k * 12, le) > 1;
      return false;
    }
    if (u[i + 1] === 0xda) return false; i += 2 + len;
  }
  return false;
};
const upright = async bytes => { const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' })), cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height; cv.getContext('2d').drawImage(bmp, 0, 0); return new Uint8Array(await (await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.95))).arrayBuffer()); };
PS.imagesToPdf = async function (imgs, o = {}) {
  const { PDFDocument } = L(), doc = await PDFDocument.create();
  for (const im of imgs) {
    let bytes = im.bytes, type = im.type;
    if (type !== 'png' && type !== 'jpg') { bytes = await PS.toPngBytes(new Blob([bytes])); type = 'png'; } else if (type === 'jpg' && turnedJpeg(bytes)) bytes = await upright(bytes);
    const img = type === 'png' ? await doc.embedPng(bytes) : await doc.embedJpg(bytes);
    if (o.size === 'a4') {
      const flat = img.width > img.height, W = flat ? 841.89 : 595.28, H = flat ? 595.28 : 841.89, m = +o.margin || 0, sc = Math.min((W - 2 * m) / img.width, (H - 2 * m) / img.height, 10), w = img.width * sc, h = img.height * sc;
      const pg = doc.addPage([W, H]); pg.drawImage(img, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
    } else { const sc = Math.min(0.75, 841.89 / Math.max(img.width, img.height)), size = [img.width * sc, img.height * sc]; doc.addPage(size).drawImage(img, { x: 0, y: 0, width: size[0], height: size[1] }); }
  }
  return PS.save(doc);
};
PS.renderPage = async function (pdf, num, scale) {
  const page = await pdf.getPage(num), vp = page.getViewport({ scale }), cv = document.createElement('canvas');
  cv.width = Math.ceil(vp.width); cv.height = Math.ceil(vp.height);
  const ctx = cv.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
  await page.render({ canvasContext: ctx, canvas: cv, viewport: vp }).promise; return cv;
};
PS.pdfToImages = async function (bytes, base, o = {}) {
  const pdf = await PS.openPdfjs(bytes, o.pw), list = PS.pageList(o.pages, pdf.numPages), res = [], fmt = o.format === 'jpg' ? 'jpg' : 'png';
  for (const p of list) {
    o.onProgress && o.onProgress(p, pdf.numPages);
    const cv = await PS.renderPage(pdf, p, (+o.dpi || 150) / 72);
    const blob = await new Promise(r => cv.toBlob(r, fmt === 'jpg' ? 'image/jpeg' : 'image/png', 0.92));
    res.push({ name: `${base}_tr${String(p).padStart(String(pdf.numPages).length, '0')}.${fmt}`, bytes: new Uint8Array(await blob.arrayBuffer()), mime: blob.type });
  }
  return res;
};
PS.rasterizeToPdf = async function (bytes, o = {}) {
  const pdf = await PS.openPdfjs(bytes, o.pw), { PDFDocument } = L(), out = await PDFDocument.create();
  for (let p = 1; p <= pdf.numPages; p++) {
    o.onProgress && o.onProgress(p, pdf.numPages);
    const cv = await PS.renderPage(pdf, p, (+o.dpi || 150) / 72), blob = await new Promise(r => cv.toBlob(r, 'image/jpeg', 0.9));
    const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer())), pg = out.addPage([cv.width * 72 / (+o.dpi || 150), cv.height * 72 / (+o.dpi || 150)]);
    pg.drawImage(img, { x: 0, y: 0, width: pg.getWidth(), height: pg.getHeight() });
  }
  return PS.save(out);
};
})();

