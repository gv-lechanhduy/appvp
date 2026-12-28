/* ===== 01-core: tiện ích, trích xuất chữ từ PDF, nhận diện heading, tạo Word ===== */
(function () {
const PS = (window.PS = window.PS || {});
const NS = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';

PS.nfc = s => String(s).normalize('NFC');
PS.normKey = s => PS.nfc(s).replace(/\s+/g, ' ').trim().toLowerCase();
PS.stem = n => String(n).replace(/\.[^.\\/]+$/, '');
PS.esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
PS.stripVN = s => PS.nfc(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
PS.safeName = (s, n = 60) => (String(s).replace(/[\\/:*?"<>|\r\n\t]+/g, ' ').trim().replace(/^\.+|\.+$/g, '').slice(0, n).trim() || 'phan');
const median = a => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };

/* ---------------- nhận diện số thứ tự ---------------- */
const PRIORITY = ['chuong', 'roman', 'muc', 'dieu', 'alpha', 'dec1', 'dec2', 'dec3', 'dec4', 'dec5'];
const STRONG = new Set(['chuong', 'muc', 'dieu']);
const SEP = '[\\s:.\\-–—]*', END = '(?![\\p{L}\\p{N}])';
const RE = {
  chuong: new RegExp('^(?:CHƯƠNG|Chương|PHẦN|Phần|CHAPTER|Chapter|PART|Part)\\s+(?:[IVXLC]+|\\d+)' + END + SEP, 'u'),
  muc: new RegExp('^(?:MỤC|Mục|SECTION|Section)\\s+(?:\\d+|[IVXLC]+)' + END + SEP, 'u'),
  dieu: new RegExp('^(?:ĐIỀU|Điều|ARTICLE|Article)\\s+\\d+[a-z]?' + END + SEP, 'u'),
  dec: /^(\d{1,3}(?:\.\d{1,3}){0,4})[.)]?\s+/,
  roman: /^((?:X{0,2})(?:IX|IV|V?I{0,3}))[.)]\s+/,
  alpha: /^[A-ZĐ][.)]\s+/u,
};
const LIST_MARK = /^(?:[•●▪■□◦\-–—+*]\s+|\(?\d{1,2}[.)]\s+|\(?[a-zđ]\)\s+)/u;
/* "Điều 5." hay "Chương II." ở đầu dòng luôn mở mục mới, kể cả khi bản scan làm mất chữ đậm */
const NEW_SECTION = /^(?:(?:CHƯƠNG|Chương|MỤC|Mục|PHẦN|Phần)\s+(?:[IVXLC]+|\d+)|(?:ĐIỀU|Điều)\s+\d+[a-z]?)(?:[.:]\s|$)/u;
const PAGE_NO = /^(?:trang|page)?\s*\d{1,4}(?:\s*\/\s*\d{1,4})?$/i;
const LEADER = /(?:\.\s?){4,}/;

function matchNumbering(t) {
  let m;
  for (const f of ['chuong', 'muc', 'dieu']) if ((m = RE[f].exec(t))) return [f, m[0].length];
  if ((m = RE.dec.exec(t))) return ['dec' + Math.min((m[1].match(/\./g) || []).length + 1, 5), m[0].length];
  if ((m = RE.roman.exec(t)) && m[1]) return ['roman', m[0].length];
  if ((m = RE.alpha.exec(t))) return ['alpha', m[0].length];
  return [null, 0];
}
PS.matchNumbering = matchNumbering;
PS.stripLeadingNumber = t => { const [f, n] = matchNumbering(t); return f && t.slice(n).trim() ? t.slice(n).trim() : t.trim(); };

/* ---------------- phát hiện heading ---------------- */
function findNoise(lines) {
  const npages = new Set(lines.map(l => l.page)).size, cnt = new Map(), margin = [];
  lines.forEach((l, i) => {
    if (!l.page_h) return;
    if (l.y0 < 0.09 * l.page_h || l.y0 > 0.91 * l.page_h) {
      margin.push(i);
      const k = PS.normKey(l.text).replace(/\d+/g, '#');
      if (!cnt.has(k)) cnt.set(k, new Set());
      cnt.get(k).add(l.page);
    }
  });
  const need = Math.max(3, Math.floor(0.3 * npages)), noise = new Set();
  for (const i of margin) {
    const t = lines[i].text.trim(), k = PS.normKey(t).replace(/\d+/g, '#');
    if (PAGE_NO.test(t) || (npages >= 3 && cnt.get(k).size >= need)) noise.add(i);
  }
  return noise;
}
function repeatedKeys(lines) {            // dòng lặp ở ≥ nửa số trang (watermark chữ, logo chữ…) — chỉ loại khỏi ứng viên heading
  const pages = new Set(lines.map(l => l.page)).size, all = new Map(), out = new Set();
  if (pages < 3) return out;
  lines.forEach(l => { const k = PS.normKey(l.text); if (k.length > 2) { if (!all.has(k)) all.set(k, new Set()); all.get(k).add(l.page); } });
  const half = Math.max(3, Math.ceil(0.5 * pages));
  for (const [k, v] of all) if (v.size >= half) out.add(k);
  return out;
}
function bodySize(lines, noise) {
  const c = new Map();
  lines.forEach((l, i) => { if (!noise.has(i)) { const k = Math.round(l.size * 2) / 2; c.set(k, (c.get(k) || 0) + l.text.length); } });
  let best = null, bv = -1;
  for (const [k, v] of c) if (v > bv) { best = k; bv = v; }
  return best;
}
function makeSegments(lines, noise) {
  const segs = []; let cur = null;
  lines.forEach((l, i) => {
    if (noise.has(i)) { cur = null; return; }
    const t = PS.nfc(l.text).trim(); if (!t) return;
    const same = cur && cur.page === l.page && cur.block === l.block && Math.abs(cur.size - l.size) <= 0.6 &&
      cur.bold === l.bold && !LIST_MARK.test(t) && !(l.newPara) &&
      !NEW_SECTION.test(t) && !(NEW_SECTION.test(cur.text) && cur.nlines === 1 && cur.text.length < 80 && /^\p{Lu}/u.test(t));
    if (same) { cur.text += ' ' + t; cur.nlines++; cur.size = Math.max(cur.size, l.size); }
    else { cur = { page: l.page, block: l.block, y0: l.y0, x0: l.x0 || 0, text: t, size: l.size, bold: l.bold, nlines: 1, block_nsegs: 1,
      fam: null, cand: false, bigger: false, level: null, kind: 'body', merged: false }; segs.push(cur); }
  });
  const pb = new Map();
  segs.forEach(s => { const k = s.page + ':' + s.block; pb.set(k, (pb.get(k) || 0) + 1); });
  segs.forEach(s => (s.block_nsegs = pb.get(s.page + ':' + s.block)));
  return segs;
}
const isCaps = t => { const L = [...t].filter(c => /\p{L}/u.test(c)); return L.length >= 4 && L.every(c => c === c.toUpperCase() && c !== c.toLowerCase()); };
function judge(s, body) {
  const t = s.text.trim(), n = t.length;
  s.fam = matchNumbering(t)[0];
  s.bigger = s.size >= body + Math.max(1.0, body * 0.08);
  const caps = isCaps(t), styleOk = s.bigger || s.bold || caps;
  if (n < 2 || n > 160 || LEADER.test(t) || ',;'.includes(t[n - 1])) { s.cand = false; return; }
  if (STRONG.has(s.fam)) s.cand = n <= 120 && (styleOk || n <= 80);
  else if (s.fam) s.cand = !!(styleOk && n <= 120 && (!t.endsWith('.') || s.bigger || s.bold));
  else if (s.bigger) s.cand = s.nlines <= 3 && !t.endsWith('.');
  else if (s.bold || caps) {
    const digits = [...t].filter(c => c >= '0' && c <= '9').length;
    s.cand = n <= 100 && s.nlines <= 2 && s.block_nsegs === 1 && s.size >= body - 0.5 && !/[.:,]$/.test(t) && digits <= n * 0.4;
  } else s.cand = false;
}
function cluster(sizes, tol = 0.6) {
  const out = new Map(), reps = [];
  [...new Set(sizes)].sort((a, b) => b - a).forEach(sz => {
    if (!reps.length || reps[reps.length - 1] - sz > tol) reps.push(sz);
    out.set(sz, reps.length - 1);
  });
  return out;
}
/* Lấp cấp trống theo cây: Chương không có Mục thì mọi Điều trong đó đều lên cấp 2 */
PS.normalizeLevels = function (entries) {
  const open = [];
  return entries.map(e => { while (open.length && open[open.length - 1] >= +e.level) open.pop(); open.push(+e.level); return Object.assign({}, e, { level: open.length }); });
};

PS.detectHeadings = function (lines, maxLevel = 4) {
  if (!lines.length) return { segs: [], headings: [] };
  const noise = findNoise(lines), body = bodySize(lines, noise);
  if (body == null) return { segs: [], headings: [] };
  let segs = makeSegments(lines, noise);
  const rep = repeatedKeys(lines);
  segs = segs.filter(s => !(rep.has(PS.normKey(s.text)) && s.size >= body * 1.4));   // chữ to lặp mọi trang = watermark/logo
  segs.forEach(s => { judge(s, body); if (rep.has(PS.normKey(s.text))) s.cand = false; });
  for (let i = 0; i + 1 < segs.length; i++) {         // "CHƯƠNG I" + tên chương ở dòng kế
    const a = segs[i], b = segs[i + 1];
    const name = b.cand || ((b.bold || isCaps(b.text)) && b.text.length <= 160);      // tên chương cùng cỡ chữ thân, cùng khối với số chương
    if (a.cand && (a.fam === 'chuong' || a.fam === 'muc') && name && !b.fam && a.page === b.page && b.nlines <= 3 &&
        PS.stripLeadingNumber(a.text) === a.text.trim() && b.y0 - a.y0 < 3 * Math.max(a.size, 10)) {
      a.text = a.text.trim() + ' ' + b.text.trim(); b.cand = false; b.merged = true;
    }
  }
  segs = segs.filter(s => !s.merged);
  let cands = segs.filter(s => s.cand);
  const famCount = new Map();
  cands.forEach(s => s.fam && famCount.set(s.fam, (famCount.get(s.fam) || 0) + 1));
  const use = [];
  for (const f of PRIORITY) {
    const c = famCount.get(f) || 0;
    const parentOk = f.startsWith('dec') && f !== 'dec1' && use.includes('dec' + (+f.slice(3) - 1));
    if (c >= (STRONG.has(f) || parentOk ? 1 : 2)) use.push(f);
  }
  const famLevel = {}, famSize = {};
  use.forEach((f, i) => { famLevel[f] = i + 1; famSize[f] = median(cands.filter(s => s.fam === f).map(s => s.size)); });
  cands.forEach(s => { if (s.fam && !(s.fam in famLevel)) { s.fam = null; if (!(s.bigger || s.bold || isCaps(s.text))) s.cand = false; } });
  cands = segs.filter(s => s.cand);
  let sty = cands.filter(s => !s.fam);
  const firstPage = Math.min(...segs.map(s => s.page));
  if (sty.length) {                                       // tiêu đề văn bản
    const top = Math.max(...sty.map(s => s.size)), tops = sty.filter(s => Math.abs(s.size - top) <= 0.6);
    const rest = cands.filter(s => !tops.includes(s)).map(s => s.size);
    const clear = rest.length ? rest.every(x => top - x >= 1.5) : true;
    if (tops.length === 1 && tops[0].page === firstPage && top >= body * 1.3 && clear) {
      tops[0].level = 0; tops[0].kind = 'title'; sty = sty.filter(s => s !== tops[0]);
    }
  }
  cands.forEach(s => { if (s.fam && famLevel[s.fam]) { s.level = famLevel[s.fam]; s.kind = 'numbered'; } });
  if (sty.length) {
    if (!use.length) {
      const keyed = new Map(sty.map(s => [s, s.bigger ? s.size : -1]));
      const cl = cluster([...keyed.values()].filter(v => v > 0)), ncl = new Set(cl.values()).size;
      sty.forEach(s => { const k = keyed.get(s); s.level = k > 0 ? cl.get(k) + 1 : ncl + 1; s.kind = 'style'; });
    } else {
      const topFam = Math.max(...Object.values(famSize));
      sty.forEach(s => {
        if (s.size > topFam + 0.6) s.level = 1;
        else { let best = null, bd = 1e9; for (const f of use) { const d = Math.abs(s.size - famSize[f]) - famLevel[f] * 1e-6; if (d < bd) { bd = d; best = f; } } s.level = famLevel[best]; }
        s.kind = 'style';
      });
    }
  }
  segs.forEach(s => { if (s.level) s.level = Math.min(s.level, maxLevel); });   // cùng loại số thì cùng cấp trong cả văn bản
  segs.forEach(s => { if (s.level == null) s.kind = 'body'; });
  const headings = segs.filter(s => s.level != null).map(s => ({ level: s.level, title: s.text.trim(), orig: s.text.trim(), page: s.page, y: Math.round(s.y0 * 10) / 10, kind: s.kind }));
  return { segs, headings };
};

/* áp danh sách heading đã chỉnh; trả về số dòng khớp */
PS.applyOverrides = function (segs, edited) {
  const want = new Map(edited.map(h => [h.page + '|' + PS.normKey(h.orig || h.title), h]));
  let matched = 0;
  segs.forEach(s => {
    const h = want.get(s.page + '|' + PS.normKey(s.text));
    if (h) { s.level = +h.level; s.kind = s.level === 0 ? 'title' : 'edited'; s.text = h.title; matched++; }
    else { s.level = null; s.kind = 'body'; }
  });
  return matched;
};

/* ---------------- trích xuất dòng chữ từ PDF bằng pdf.js ---------------- */
PS.getPdfjs = async function () {
  if (PS._pdfjs) return PS._pdfjs;
  await PS.libs();
  const lib = window.pdfjsLib;
  lib.GlobalWorkerOptions.workerSrc = new URL('pdf.worker.js', document.baseURI).href;
  return (PS._pdfjs = lib);
};
PS.openPdfjs = async function (bytes, password) {
  const lib = await PS.getPdfjs();
  PS.checkPdf(bytes);
  const open = (data, pw) => lib.getDocument({ data: data.slice(0), password: pw || undefined, isEvalSupported: false }).promise;
  const locked = e => e && (e.name === 'PasswordException' || /password/i.test(e.message || ''));
  try { return await open(bytes, password); }
  catch (e) {
    /* một mật khẩu dùng cho cả loạt file: file chỉ bị hạn chế quyền thì mở không cần mật khẩu */
    if (locked(e)) { if (password) try { return await open(bytes); } catch (e2) { /* báo lỗi bên dưới */ } throw new Error(password ? 'Mật khẩu chưa đúng.' : PS.NEED_PW); }
    try { const doc = await open(await PS.repairPdf(bytes)); PS.fixed = true; return doc; } catch (e2) { console.warn(e); throw new Error(PS.BROKEN); }
  }
};

PS.extractLines = async function (bytes, opt = {}) {
  const doc = await PS.openPdfjs(bytes, opt.password), lines = []; let block = 0;
  for (let p = 1; p <= doc.numPages; p++) {
    opt.onProgress && opt.onProgress(p, doc.numPages);
    const page = await doc.getPage(p), H = page.getViewport({ scale: 1 }).height;
    try { await page.getOperatorList(); } catch (e) { /* bỏ qua: không phân giải được font */ }
    const tc = await page.getTextContent(), fcache = new Map();
    const isBold = fn => {
      if (fcache.has(fn)) return fcache.get(fn);
      let name = '', b = false;
      try { if (page.commonObjs.has(fn)) { const f = page.commonObjs.get(fn); name = f.name || f.loadedName || ''; b = !!(f.bold || f.black); } } catch (e) { /* */ }
      const ff = (tc.styles && tc.styles[fn] && tc.styles[fn].fontFamily) || '';
      b = b || /bold|black|heavy|semibold|demi|đậm/i.test(name + ' ' + ff);
      fcache.set(fn, b); return b;
    };
    const items = [];
    for (const it of tc.items) {
      if (it.str === undefined || !it.str.trim()) continue;
      const tr = it.transform, size = Math.hypot(tr[2], tr[3]) || it.height;
      if (!size || Math.abs(tr[1]) > Math.abs(tr[0]) * 0.3) continue;   // bỏ chữ xoay (watermark…)
      items.push({ str: it.str, x: tr[4], y: tr[5], w: it.width || 0, size, bold: isBold(it.fontName) });
    }
    items.sort((a, b) => b.y - a.y || a.x - b.x);
    const rows = [];
    for (const it of items) {
      const r = rows[rows.length - 1];
      if (r && Math.abs(r.y - it.y) <= 0.4 * Math.max(r.size, it.size)) { r.items.push(it); r.size = Math.max(r.size, it.size); }
      else rows.push({ y: it.y, size: it.size, items: [it] });
    }
    const pl = rows.map(r => {
      r.items.sort((a, b) => a.x - b.x);
      let text = '', end = null; const sw = new Map(), bw = { t: 0, f: 0 };
      for (const it of r.items) {
        if (end !== null && it.x - end > 0.18 * it.size && !text.endsWith(' ') && !it.str.startsWith(' ')) text += ' ';
        text += it.str; end = it.x + it.w;
        const k = Math.round(it.size * 10) / 10, n = it.str.trim().length;
        sw.set(k, (sw.get(k) || 0) + n); bw[it.bold ? 't' : 'f'] += n;
      }
      let size = r.size, bv = -1; for (const [k, v] of sw) if (v > bv) { size = k; bv = v; }
      return { page: p, y: r.y, y0: H - r.y - size * 0.8, x0: r.items[0].x, text: PS.nfc(text).replace(/\s+/g, ' ').trim(), size, bold: bw.t > bw.f, page_h: H };
    }).filter(l => l.text);
    // gom thành khối theo khoảng cách dòng điển hình của trang
    const gaps = new Map();
    for (let i = 1; i < pl.length; i++) if (Math.abs(pl[i].size - pl[i - 1].size) < 0.6) { const g = Math.round(pl[i - 1].y - pl[i].y); if (g > 0) gaps.set(g, (gaps.get(g) || 0) + 1); }
    let typ = 0, tv = 0; for (const [g, v] of gaps) if (v > tv) { typ = g; tv = v; }
    block++;
    pl.forEach((l, i) => {
      if (i > 0) {
        const pv = pl[i - 1], gap = pv.y - l.y, lim = Math.max(typ * 1.3, pv.size * 1.25);
        if (gap > lim || Math.abs(l.size - pv.size) > 0.6) block++;
        else if (l.x0 - pv.x0 > pv.size * 0.9 && /[.!?:;…”")]$/.test(pv.text)) { block++; }   // thụt đầu dòng = đoạn mới
      }
      l.block = block; lines.push(l);
    });
  }
  return { lines, pages: doc.numPages };
};

/* ---------------- tạo file Word (tự dựng OOXML bằng JSZip) ---------------- */
const SCHEMES = {
  decimal: { label: '1. / 1.1. / 1.1.1.', lv: [['decimal', '%1.', 'tab', 0], ['decimal', '%1.%2.', 'tab', 0], ['decimal', '%1.%2.%3.', 'tab', 0], ['decimal', '%1.%2.%3.%4.', 'tab', 0], ['decimal', '%1.%2.%3.%4.%5.', 'tab', 0], ['decimal', '%1.%2.%3.%4.%5.%6.', 'tab', 0]] },
  vn_roman: { label: 'I. / 1. / 1.1. / 1.1.1.', lv: [['upperRoman', '%1.', 'tab', 0], ['decimal', '%2.', 'tab', 0], ['decimal', '%2.%3.', 'tab', 0], ['decimal', '%2.%3.%4.', 'tab', 0], ['lowerLetter', '%5)', 'tab', 0], ['decimal', '(%6)', 'tab', 0]] },
  vn_legal: { label: 'Chương I / Điều 1. / 1. (Điều đánh số liên tục)', lv: [['upperRoman', 'Chương %1', 'space', 0], ['decimal', 'Điều %2.', 'space', 1], ['decimal', '%3.', 'tab', 0], ['lowerLetter', '%4)', 'tab', 0], ['decimal', '%5)', 'tab', 0], ['lowerLetter', '%6.', 'tab', 0]] },
};
PS.WORD_SCHEMES = SCHEMES;
const IND = [567, 709, 851, 993, 1134, 1276];

/* Cấp đánh số liên tục (Điều chạy qua các chương) mở một danh sách riêng: mọi phần mềm đều đếm đúng, không phụ thuộc thiết lập "không đánh lại" mà LibreOffice bỏ qua */
PS.listOfLevels = runs => { let g = 0; return runs.map((run, i) => (run && i ? ++g : g)); };
const listsOf = (scheme, levels) => PS.listOfLevels(SCHEMES[scheme].lv.slice(0, levels).map(x => !!x[3]));
function numberingXml(scheme, levels) {
  const list = listsOf(scheme, levels), lv = SCHEMES[scheme].lv.slice(0, levels).map(([fmt, text, suff], i) => {
    const ind = suff === 'space' ? 0 : IND[i];
    return `<w:lvl w:ilvl="${i}"><w:start w:val="1"/><w:numFmt w:val="${fmt}"/><w:pStyle w:val="Heading${i + 1}"/><w:suff w:val="${suff}"/><w:lvlText w:val="${PS.esc(text)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${ind}" w:hanging="${ind}"/></w:pPr></w:lvl>`;
  }), each = f => [...new Set(list)].map(f).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${NS}>${each(g => `<w:abstractNum w:abstractNumId="${g}"><w:multiLevelType w:val="multilevel"/>${lv.filter((_, i) => list[i] === g).join('')}</w:abstractNum>`)}${each(g => `<w:num w:numId="${g + 1}"><w:abstractNumId w:val="${g}"/></w:num>`)}</w:numbering>`;
}
function stylesXml(font, pt, levels, scheme) {
  const list = SCHEMES[scheme] ? listsOf(scheme, levels) : null;
  const sz = Math.round(pt * 2), f = PS.esc(font);
  const rf = `<w:rFonts w:ascii="${f}" w:hAnsi="${f}" w:eastAsia="${f}" w:cs="${f}"/>`;
  let s = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles ${NS}><w:docDefaults><w:rPrDefault><w:rPr>${rf}<w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/><w:lang w:val="vi-VN" w:eastAsia="vi-VN" w:bidi="ar-SA"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="120" w:line="312" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>`;
  s += `<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/><w:pPr><w:jc w:val="both"/></w:pPr></w:style>`;
  s += `<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:qFormat/><w:pPr><w:spacing w:after="360"/><w:jc w:val="center"/></w:pPr><w:rPr><w:b/><w:bCs/><w:sz w:val="${sz + 10}"/><w:szCs w:val="${sz + 10}"/></w:rPr></w:style>`;
  for (let i = 1; i <= levels; i++) {
    const np = list ? `<w:numPr><w:ilvl w:val="${i - 1}"/><w:numId w:val="${list[i - 1] + 1}"/></w:numPr>` : '';
    const z = sz + (i === 1 ? 2 : 0);
    s += `<w:style w:type="paragraph" w:styleId="Heading${i}"><w:name w:val="heading ${i}"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="9"/><w:qFormat/><w:pPr><w:keepNext/><w:keepLines/>${np}<w:spacing w:before="${i === 1 ? 360 : 240}" w:after="120"/><w:jc w:val="left"/><w:outlineLvl w:val="${i - 1}"/></w:pPr><w:rPr><w:b/><w:bCs/>${i >= 4 ? '<w:i/><w:iCs/>' : ''}<w:sz w:val="${z}"/><w:szCs w:val="${z}"/></w:rPr></w:style>`;
  }
  return s + '</w:styles>';
}
const para = (text, style, extra = '') => `<w:p><w:pPr>${style ? `<w:pStyle w:val="${style}"/>` : ''}${extra}</w:pPr><w:r><w:t xml:space="preserve">${PS.esc(text)}</w:t></w:r></w:p>`;
function tocXml(levels) {
  const f = k => `<w:r><w:fldChar w:fldCharType="${k}"/></w:r>`;
  return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>MỤC LỤC</w:t></w:r></w:p>` +
    `<w:p><w:pPr><w:jc w:val="left"/></w:pPr>${f('begin')}<w:r><w:instrText xml:space="preserve"> TOC \\o "1-${levels}" \\h \\z \\u </w:instrText></w:r>${f('separate')}<w:r><w:t>(Bấm chuột phải vào đây &gt; Update Field để cập nhật mục lục)</w:t></w:r>${f('end')}</w:p>` +
    `<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;
}
async function packDocx(body, o) {
  const numbered = !!SCHEMES[o.scheme], zip = new JSZip();
  zip.file('[Content_Types].xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/><Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/></Types>`);
  zip.file('_rels/.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>`);
  zip.file('word/_rels/document.xml.rels', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/></Relationships>`);
  zip.file('word/settings.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:settings ${NS}>${o.toc ? '<w:updateFields w:val="true"/>' : ''}</w:settings>`);
  zip.file('word/styles.xml', stylesXml(o.font, o.size, o.levels, o.scheme));
  zip.file('word/numbering.xml', numbered ? numberingXml(o.scheme, o.levels) : `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering ${NS}/>`);
  zip.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document ${NS}><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1701" w:header="709" w:footer="709" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' });
}

const END_SENT = /[.!?:;…”"')\]]$/, BULLET = /^[•●▪■□◦]\s*/;
function bodyParagraphs(items) {
  const out = []; let cur = -1, lastPage = null;
  for (const s of items) {
    if (s.level != null) { cur = -1; out.push({ k: 'h', l: s.level, t: s.text.trim() }); lastPage = s.page; continue; }
    const t = s.text.trim();
    if (cur >= 0 && lastPage !== s.page && !END_SENT.test(out[cur].t) && /^\p{Ll}/u.test(t)) out[cur].t += ' ' + t;
    else { out.push({ k: 'p', t }); cur = out.length - 1; }
    lastPage = s.page;
  }
  return out;
}
PS.buildDocx = async function (items, o = {}) {
  o = Object.assign({ scheme: 'decimal', font: 'Times New Roman', size: 13, toc: true, strip: true, levels: 4 }, o);
  o.levels = Math.max(1, Math.min(6, +o.levels || 4));
  const seq = bodyParagraphs(items); let body = '';
  if (SCHEMES[o.scheme]) { const hs = seq.filter(x => x.k === 'h' && x.l); PS.normalizeLevels(hs.map(x => ({ level: x.l }))).forEach((n, i) => (hs[i].l = n.level)); }
  seq.filter(x => x.k === 'h' && x.l === 0).forEach(x => (body += para(x.t, 'Title')));
  if (o.toc) body += tocXml(o.levels);
  for (const x of seq) {
    if (x.k === 'h') {
      if (x.l === 0) continue;
      let t = x.t; if (SCHEMES[o.scheme] && o.strip) t = PS.stripLeadingNumber(t);
      body += para(t, 'Heading' + Math.min(x.l, o.levels));
    } else body += para(x.t.replace(BULLET, '• '));
  }
  return packDocx(body, o);
};
PS.buildTemplate = async function (o = {}) {
  o = Object.assign({ scheme: 'decimal', font: 'Times New Roman', size: 13, levels: 4, toc: false }, o);
  o.levels = Math.max(1, Math.min(6, +o.levels || 4));
  const sample = ['Tổng quan', 'Phạm vi áp dụng', 'Căn cứ pháp lý', 'Chi tiết', 'Mục nhỏ', 'Mục nhỏ hơn'];
  let body = para('TIÊU ĐỀ VĂN BẢN', 'Title');
  for (let r = 0; r < 2; r++) for (let i = 0; i < o.levels; i++) {
    body += para(sample[i] + ' (mẫu)', 'Heading' + (i + 1));
    if (i === o.levels - 1) body += para('Nội dung mẫu. Xóa các dòng mẫu và nhập nội dung của bạn; chọn Heading 1…n trong ô Styles, số thứ tự tự động chạy.');
  }
  return packDocx(body, o);
};
})();

