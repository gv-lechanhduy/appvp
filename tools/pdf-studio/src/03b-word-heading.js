/* PDF → Word: giữ bảng, ảnh, bố cục và gắn heading đánh số tự động lên cùng một file .docx.
   Bộ xuất của app PDF lo phần bố cục; phần này đọc lại file đó, tìm đoạn nào là heading rồi gắn kiểu Heading và số.
   Số hiện ra luôn được đối chiếu với số trong PDF: không khớp thì đặt lại số bắt đầu, vẫn không được thì giữ số viết tay. */
(() => {
const W = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const parse = s => new DOMParser().parseFromString(s, 'application/xml');
const dump = d => HEAD + new XMLSerializer().serializeToString(d).replace(/^<\?xml[^>]*\?>\s*/, '');
const kid = (e, name) => [...e.children].find(c => c.localName === name) || null;
const nodes = xml => [...parse(`<r xmlns:w="${W}">${xml}</r>`).documentElement.childNodes];
const add = (parent, xml, before = null) => nodes(xml).forEach(n => parent.insertBefore(parent.ownerDocument.importNode(n, true), before));

/* ---------- số trong tiêu đề ---------- */
const ROMAN = [['X', 10], ['IX', 9], ['V', 5], ['IV', 4], ['I', 1]];
const toRoman = n => { let s = ''; for (const [c, v] of ROMAN) while (n >= v) { s += c; n -= v; } return s; };
const fromRoman = s => { const V = { I: 1, V: 5, X: 10, L: 50, C: 100 }; return [...s].reduce((t, c, i) => t + (V[c] < (V[s[i + 1]] || 0) ? -V[c] : V[c]), 0); };
const SHOW = { decimal: n => String(n), upperRoman: toRoman, upperLetter: n => String.fromCharCode(64 + n), lowerLetter: n => String.fromCharCode(96 + n) };
const LABEL = /^(\p{L}+\s+)?((?:\d+\.)*)(\d+|[IVXLC]+(?![\p{L}])|[A-ZĐ])([a-zđ]?)\s*([.:)]?)/u;
const formatOf = (last, roman) => (/^\d/.test(last) ? 'decimal' : roman ? 'upperRoman' : 'upperLetter');
const VALUE = { decimal: Number, upperRoman: fromRoman, upperLetter: s => s.charCodeAt(0) - 64 }, MOST = { decimal: 9999, upperRoman: 39, upperLetter: 26 };
/** "Chương II. Tên" → { word:'Chương ', fmt, value, parents, dot:'.' } ; không có số tự động được thì null. */
PS.readNumber = function (text) {
  const fam = PS.matchNumbering(text)[0], m = fam && LABEL.exec(text);
  if (!m || m[4]) return null;                                  // "Điều 12a" là số viết tay
  const [, word = '', up, last, , dot] = m, fmt = formatOf(last, fam === 'roman' || (word && /^[IVXLC]+$/.test(last))), value = VALUE[fmt](last);
  return value > MOST[fmt] ? null : { word, fmt, value, parents: up.split('.').filter(Boolean).map(Number), dot };
};
const shape = n => [n.word.trim(), n.fmt, n.parents.length, n.dot].join('|');

/** Chọn cách đánh số cho từng cấp theo kiểu số hay gặp nhất ở cấp đó. */
function planLevels(heads, levels) {
  const plan = [];
  for (let l = 1; l <= levels; l++) {
    const tally = new Map();
    heads.filter(h => h.level === l && h.num).forEach(h => { const k = shape(h.num); (tally.get(k) || tally.set(k, []).get(k)).push(h.num); });
    const best = [...tally.values()].sort((a, b) => b.length - a.length)[0];
    plan.push(best ? Object.assign({}, best[0], { start: 1 }) : null);
  }
  /* "Điều" thường đánh liên tục qua các chương: thử cả hai cách, lấy cách khớp nhiều hơn */
  plan.forEach((p, i) => { if (!p) return; const first = heads.find(h => h.level === i + 1 && h.num && shape(h.num) === shape(p)); p.run = i > 0 && !resets(heads, i + 1); if (!i || p.run) p.start = first.num.value; });
  return plan;
}
/** Cấp này có đánh lại từ đầu khi sang mục cha mới không. */
function resets(heads, level) {
  let last = 0, back = 0, on = 0, crossed = false;
  for (const h of heads) {
    if (h.level < level) { crossed = true; continue; }
    if (h.level !== level || !h.num) continue;
    if (crossed && last) { if (h.num.value === last + 1) on++; else if (h.num.value <= last) back++; }
    last = h.num.value; crossed = false;
  }
  return back >= on;
}
/** Bộ đếm chạy như Word trên các danh sách; mỗi dãy số (num) có thể đặt lại số bắt đầu. */
function counter(plan) {
  const list = PS.listOfLevels(plan.map(p => p && p.run)), count = plan.map(() => 0), nums = [...new Set(list)].map(g => ({ list: g, over: [] })), cur = nums.map((_, g) => g);
  const sameList = (i, k) => list[k] === list[i];
  /* cấp này vừa quay lại từ đầu, mà dãy số đang dùng có số bắt đầu riêng khác số cần */
  const stale = (i, value) => !count[i] && nums[cur[list[i]]].over.some(([k, v]) => k === i && v !== value);
  return {
    nums, list,
    parentsOk: (i, parents) => parents.every((v, k) => { const up = i - parents.length + k; return plan[up] && sameList(i, up) && count[up] === v; }),
    take(i, value) {
      const next = count[i] ? count[i] + 1 : plan[i].start;
      if (next !== value || stale(i, value)) cur[list[i]] = nums.push({ list: list[i], over: [[i, value]] }) - 1;
      count.forEach((_, k) => { if (k > i && sameList(i, k)) count[k] = 0; }); count[i] = value;
      return cur[list[i]];
    },
  };
}
/** Heading nào ra đúng số thì ghi dãy số vào h.use, còn lại giữ số viết tay. */
function simulate(heads, plan) {
  const c = counter(plan);
  for (const h of heads) { const i = h.level - 1, p = plan[i], n = h.num; if (p && n && shape(p) === shape(n) && c.parentsOk(i, n.parents)) h.use = c.take(i, n.value); }
  return c;
}
const lvl = (i, fmt, text, start) => `<w:lvl w:ilvl="${i}"><w:start w:val="${start}"/><w:numFmt w:val="${fmt}"/>${fmt === 'none' ? '' : `<w:pStyle w:val="Heading${i + 1}"/>`}<w:suff w:val="${fmt === 'none' ? 'nothing' : 'space'}"/><w:lvlText w:val="${PS.esc(text)}"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="0" w:firstLine="0"/></w:pPr></w:lvl>`;
const autoLevel = (p, i) => p ? lvl(i, p.fmt, `${p.word}${p.parents.map((_, k) => `%${i + 1 - p.parents.length + k}.`).join('')}%${i + 1}${p.dot}`, p.start) : lvl(i, 'none', '', 1);

/* ---------- tìm đoạn văn ứng với heading ---------- */
const textOf = p => [...p.getElementsByTagNameNS(W, '*')].map(e => (e.localName === 't' ? e.textContent : /^(tab|br)$/.test(e.localName) && e.parentNode.localName === 'r' ? ' ' : '')).join('');
const squash = s => PS.normKey(s).replace(/\s+/g, '');
/** Chỉ xét đoạn nằm ngoài bảng; heading có thể nằm gọn một đoạn, trải hai đoạn, hoặc dính liền nội dung phía sau. */
function locate(paras, from, want) {
  for (let i = from; i < paras.length; i++) {
    const t = squash(paras[i].text); if (!t) continue;
    if (t === want) return { i, kind: 'one' };
    const n = paras.slice(i + 1).find(x => squash(x.text)), two = n && want.startsWith(t) && t + squash(n.text) === want;
    if (two) return { i, kind: 'two', next: paras.indexOf(n) };
    if (want.length > 5 && t.startsWith(want) && PS.matchNumbering(paras[i].text.trim())[0]) return { i, kind: 'head' };
  }
  return null;
}
/** Bỏ n ký tự đầu của đoạn (chữ và tab), giữ nguyên định dạng phần còn lại. */
function cutFront(p, n) {
  for (const e of [...p.getElementsByTagNameNS(W, '*')]) {
    if (n <= 0) return;
    if (e.localName === 't') { const t = e.textContent; e.textContent = t.slice(n); e.setAttribute('xml:space', 'preserve'); n -= t.length; }
    else if (e.localName === 'tab' && e.parentNode.localName === 'r') { e.remove(); n--; }
    else if (e.localName === 'br') return;                      // "Chương I" rồi xuống dòng mới tới tên chương: giữ chỗ xuống dòng
  }
}
/** Tên chương nằm ở dòng riêng trong PDF thì vẫn ở dòng riêng trong Word. */
function breakAfterNumber(p) {
  const t = [...p.getElementsByTagNameNS(W, 't')].find(e => e.textContent.trim());
  if (!t || p.getElementsByTagNameNS(W, 'br').length || PS.stripLeadingNumber(t.textContent) !== t.textContent.trim() || !PS.matchNumbering(t.textContent)[0]) return;
  if (textOf(p).trim() !== t.textContent.trim()) t.parentNode.append(t.ownerDocument.createElementNS(W, 'w:br'));
}
/** Tách phần thân dính sau heading thành đoạn riêng. */
function splitAfter(p, want) {
  const raw = textOf(p); let n = 0, seen = '';
  while (n < raw.length && seen.length < want.length) seen += squash(raw[n++]);
  const rest = p.cloneNode(true); cutFront(rest, n); cutFront(rest, /^\s*/.exec(textOf(rest))[0].length);
  let left = n;
  for (const e of [...p.getElementsByTagNameNS(W, '*')]) {
    if (e.localName !== 't') continue;
    const t = e.textContent; e.textContent = t.slice(0, Math.max(0, left)); left -= t.length;
  }
  const st = kid(kid(rest, 'pPr') || rest, 'pStyle'); if (st) st.remove();
  p.after(rest);
}
function setText(p, text) {
  const ts = [...p.getElementsByTagNameNS(W, 't')]; if (!ts.length) return;
  ts[0].textContent = text; ts[0].setAttribute('xml:space', 'preserve'); ts.slice(1).forEach(t => (t.textContent = ''));
}
/** Gắn kiểu và số. Thứ tự phần tử trong pPr phải đúng chuẩn: pStyle đứng đầu, numPr trước spacing. */
function mark(p, style, numId, ilvl) {
  const d = p.ownerDocument; let pr = kid(p, 'pPr'); if (!pr) { pr = d.createElementNS(W, 'w:pPr'); p.prepend(pr); }
  for (const n of ['pStyle', 'numPr', 'outlineLvl']) { const e = kid(pr, n); if (e) e.remove(); }
  if (style) add(pr, `<w:pStyle w:val="${style}"/>`, pr.firstChild);
  if (numId != null) {
    const before = [...pr.children].find(c => !/^(pStyle|keepNext|keepLines|pageBreakBefore|framePr|widowControl)$/.test(c.localName)) || null;
    add(pr, `<w:numPr><w:ilvl w:val="${ilvl}"/><w:numId w:val="${numId}"/></w:numPr>`, before);
    /* số tự động lấy cỡ chữ, độ đậm từ dấu cuối đoạn */
    const run = kid(p, 'r'), rp = run && kid(run, 'rPr'), old = kid(pr, 'rPr');
    if (rp && !old) { const tail = [...pr.children].find(c => /^(sectPr|pPrChange)$/.test(c.localName)) || null; pr.insertBefore(rp.cloneNode(true), tail); }
  }
}
const TOC = levels => { const f = k => `<w:r><w:fldChar w:fldCharType="${k}"/></w:r>`; return `<w:p><w:pPr><w:jc w:val="center"/></w:pPr><w:r><w:rPr><w:b/></w:rPr><w:t>MỤC LỤC</w:t></w:r></w:p><w:p>${f('begin')}<w:r><w:instrText xml:space="preserve"> TOC \\o "1-${levels}" \\h \\z \\u </w:instrText></w:r>${f('separate')}<w:r><w:t>(Bấm chuột phải vào đây, chọn Update Field để cập nhật mục lục)</w:t></w:r>${f('end')}</w:p><w:p><w:r><w:br w:type="page"/></w:r></w:p>`; };

/** Gắn heading vào từng đoạn, trả về số heading đặt được. */
function applyHeads(doc, heads, title, o) {
  const body = doc.getElementsByTagNameNS(W, 'body')[0], ps = [...body.children].filter(e => e.localName === 'p');
  const paras = ps.map(p => ({ p, text: textOf(p) })), found = []; let at = 0;
  for (const h of heads) { const hit = locate(paras, at, squash(h.orig)); if (hit) { found.push([h, hit]); at = (hit.next ?? hit.i) + 1; } else h.lost = true; }
  /* bộ xuất đoán heading theo cỡ chữ; nay có danh sách chắc hơn nên bỏ phần đoán */
  paras.forEach(({ p }) => { const st = kid(kid(p, 'pPr') || p, 'pStyle'); if (st && /^Heading\d$/.test(st.getAttribute('w:val'))) st.remove(); });
  const t = title && locate(paras, 0, squash(title)); if (t && t.kind === 'one') mark(paras[t.i].p, 'Title');
  return { found: found.map(([h, hit]) => { const { p } = paras[hit.i]; if (hit.kind === 'two') { add(p, '<w:r><w:br/></w:r>'); const q = paras[hit.next].p; [...q.children].filter(e => e.localName !== 'pPr').forEach(e => p.append(e)); q.remove(); } else if (hit.kind === 'head') splitAfter(p, squash(h.orig)); return [h, p]; }), body, toc: o.toc };
}
function writeHeads({ found, body, toc }, ids, plan, o) {
  for (const [h, p] of found) {
    const style = 'Heading' + h.level, edited = h.title.trim() !== h.orig.trim();
    if (edited) setText(p, h.title); else if (h.brk) breakAfterNumber(p);
    if (h.use != null) {
      const raw = textOf(p), lead = /^\s*/.exec(raw)[0].length, cut = lead + PS.matchNumbering(raw.slice(lead))[1];
      cutFront(p, cut); mark(p, style, ids[h.use], h.level - 1);
    } else mark(p, style, ids.length && plan[h.level - 1] ? 0 : null, 0);
  }
  if (toc) add(body, TOC(o.levels), body.firstChild);
}
/** Kiểu đánh số chọn sẵn: mọi heading dùng số mới, bỏ số cũ. */
function renumber(heads, o) {
  PS.normalizeLevels(heads).forEach((n, i) => (heads[i].level = n.level));
  const lv = PS.WORD_SCHEMES[o.scheme].lv.slice(0, o.levels), list = PS.listOfLevels(lv.map(x => !!x[3]));
  heads.forEach(h => { h.use = list[h.level - 1]; });
  return { lv: lv.map(([fmt, text], i) => lvl(i, fmt, text, 1)), list, nums: [...new Set(list)].map(g => ({ list: g, over: [] })), plan: lv };
}
function numbersOf(heads, o) {
  if (o.scheme === 'none') return { lv: [], list: [], nums: [], plan: [] };
  if (PS.WORD_SCHEMES[o.scheme]) return renumber(heads, o);
  heads.forEach(h => (h.num = PS.readNumber(h.title.trim())));
  const plan = planLevels(heads, o.levels), { nums, list } = simulate(heads, plan);
  return { lv: heads.some(h => h.use != null) ? plan.map(autoLevel) : [], list, nums, plan };
}
/** Thêm bộ số vào numbering.xml, trả về mã của từng dãy số. */
function writeNumbering(doc, { lv, list, nums }) {
  if (!lv.length) return [];
  const root = doc.documentElement, max = (name, attr) => Math.max(0, ...[...root.children].filter(e => e.localName === name).map(e => +e.getAttribute('w:' + attr)));
  const abs = max('abstractNum', 'abstractNumId') + 1, first = max('num', 'numId') + 1, firstNum = kid(root, 'num');
  new Set(list).forEach(g => add(root, `<w:abstractNum w:abstractNumId="${abs + g}"><w:multiLevelType w:val="multilevel"/>${lv.filter((_, i) => list[i] === g).join('')}</w:abstractNum>`, firstNum));
  nums.forEach(({ list: g, over }, k) => add(root, `<w:num w:numId="${first + k}"><w:abstractNumId w:val="${abs + g}"/>${over.map(([i, v]) => `<w:lvlOverride w:ilvl="${i}"><w:startOverride w:val="${v}"/></w:lvlOverride>`).join('')}</w:num>`));
  return nums.map((_, k) => first + k);
}
function writeStyles(doc, ids, { plan, list }, viet) {
  const root = doc.documentElement, styles = [...root.children].filter(e => e.localName === 'style');
  if (ids.length) for (let i = 1; i <= plan.length; i++) { if (!plan[i - 1]) continue; const s = styles.find(e => e.getAttribute('w:styleId') === 'Heading' + i), pr = s && kid(s, 'pPr'); if (pr) add(pr, `<w:numPr><w:ilvl w:val="${i - 1}"/><w:numId w:val="${ids[list[i - 1]]}"/></w:numPr>`, kid(pr, 'outlineLvl')); }
  if (!styles.some(e => e.getAttribute('w:styleId') === 'Title')) add(root, '<w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:next w:val="Normal"/><w:uiPriority w:val="10"/><w:qFormat/></w:style>');
  if (viet) for (const e of doc.getElementsByTagNameNS(W, 'lang')) e.setAttribute('w:val', 'vi-VN');
}

/** Gắn heading vào file .docx đã giữ bố cục. heads: [{ level, title, orig }] theo thứ tự đọc; cấp 0 là tiêu đề văn bản. */
PS.headDocx = async function (bytes, heads, o = {}) {
  o = Object.assign({ scheme: 'auto', levels: 4, toc: false }, o); o.levels = Math.max(1, Math.min(6, +o.levels || 4));
  await PS.libs(); const zip = await JSZip.loadAsync(bytes), read = async n => parse(await zip.file('word/' + n).async('string'));
  const doc = await read('document.xml'), styles = await read('styles.xml'), numbering = await read('numbering.xml');
  const top = heads.find(h => +h.level === 0), list = heads.filter(h => +h.level > 0).map(h => ({ level: Math.min(+h.level, o.levels), title: h.title, orig: h.orig || h.title, brk: h.brk }));
  const viet = /[ăđơư]/i.test(doc.documentElement.textContent);
  if (!list.length) { writeStyles(styles, [], {}, viet); zip.file('word/styles.xml', dump(styles), { createFolders: false }); return { bytes: await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }), total: 0, placed: 0, auto: 0 }; }
  const hits = applyHeads(doc, list, top && (top.orig || top.title), o), put = hits.found.map(([h]) => h);
  const nb = numbersOf(put, o), ids = writeNumbering(numbering, nb);
  writeHeads(hits, ids, nb.plan, o); writeStyles(styles, ids, nb, viet);
  const part = (n, s) => zip.file('word/' + n, s, { createFolders: false });
  part('document.xml', dump(doc)); part('styles.xml', dump(styles)); part('numbering.xml', dump(numbering));
  if (o.toc) part('settings.xml', (await zip.file('word/settings.xml').async('string')).replace(/(<w:settings[^>]*?)(\/>|>)/, (_, a, end) => (end === '/>' ? a + '><w:updateFields w:val="true"/></w:settings>' : a + '><w:updateFields w:val="true"/>')));
  return { bytes: await zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }), total: list.length, placed: put.length, auto: put.filter(h => h.use != null).length };
};

/** Bỏ các dòng nằm trong bảng, để chữ trong ô không bị hiểu là heading. */
async function outsideTables(docx, lines) {
  const body = parse(await (await JSZip.loadAsync(docx)).file('word/document.xml').async('string')).getElementsByTagNameNS(W, 'body')[0];
  const all = name => [...body.children].filter(e => e.localName === name).map(e => squash(textOf(e))).join('\n'), cells = all('tbl'), text = all('p');
  return cells ? lines.filter(l => { const t = squash(l.text); return !cells.includes(t) || text.includes(t); }) : lines;
}
/** Số chương đứng một mình một dòng, tên chương ở dòng dưới. */
const aloneNumber = (h, lines) => { const l = lines.find(x => x.page === h.page && Math.abs(x.y0 - h.y) < 0.2), t = l ? l.text.trim() : ''; return /^(chuong|muc)$/.test(PS.matchNumbering(t)[0]) && PS.stripLeadingNumber(t) === t; };
/** PDF → Word giữ bố cục kèm heading. o.heads: danh sách người dùng tự chọn (nếu có). */
PS.pdfToWord = async function (bytes, o = {}) {
  const share = (a, b) => (p, n) => o.onProgress && o.onProgress(a + (b - a) * p / n, 1);
  const { lines, pages } = await PS.extractLines(bytes, { password: o.pw, onProgress: share(0, 0.3) });
  const r = await PS.pdfTo(bytes, 'docx', { pw: o.pw, pages: o.pages, title: o.title, onProgress: share(0.3, 1) });
  if (!lines.length) return r;
  const order = PS.pageList(o.pages, pages);
  const heads = (o.heads || PS.detectHeadings(await outsideTables(r.bytes, lines), o.levels).headings).filter(h => order.includes(h.page)).sort((a, b) => order.indexOf(a.page) - order.indexOf(b.page)).map(h => Object.assign({}, h, { brk: aloneNumber(h, lines) }));
  const out = await PS.headDocx(r.bytes, heads, o);
  r.bytes = out.bytes; r.note += out.total ? `, ${out.placed} heading${out.auto ? ` (${out.auto} đánh số tự động)` : ''}` : ', không thấy heading nào';
  if (out.placed < out.total) r.warn = [r.warn, `${out.total - out.placed} heading không tìm được chỗ trong file Word, chữ vẫn còn nhưng chưa thành heading.`].filter(Boolean).join(' ');
  return r;
};
})();
