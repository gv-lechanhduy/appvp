/* ===== 04-ui: giao diện & định nghĩa các công cụ ===== */
(function () {
const PS = window.PS;
const h = (tag, attrs, ...ch) => {
  const e = document.createElement(tag);
  for (const k in attrs || {}) { if (k === 'class') e.className = attrs[k]; else if (k.startsWith('on')) e[k] = attrs[k]; else if (attrs[k] !== false && attrs[k] != null) e.setAttribute(k, attrs[k] === true ? '' : attrs[k]); }
  ch.flat().forEach(c => c != null && e.append(c.nodeType ? c : document.createTextNode(c)));
  return e;
};
const $ = id => document.getElementById(id);
const fmtSize = n => (n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
const readBytes = async f => new Uint8Array(await f.arrayBuffer());
const typeOf = f => { const n = f.name.toLowerCase(); return /\.png$/.test(n) ? 'png' : /\.jpe?g$/.test(n) ? 'jpg' : 'other'; };
const WORD_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';

/* ---------- ô nhập tùy chọn ---------- */
const SKIP = /^(remote|pages|ranges|code|pw|user|owner|title|author|subject|keywords|creator|producer)$/;   // không nhớ mật khẩu, quyền ra mạng và thứ chỉ đúng với một file
const memory = key => { try { return JSON.parse(localStorage.getItem('pdf:' + key)) || {}; } catch (e) { return {}; } };
function buildOpts(box, opts, key) {
  const old = key ? memory(key) : {};
  opts = opts.map(op => (op.id in old && !SKIP.test(op.id) && !['file', 'password'].includes(op.type) && (op.type !== 'select' || op.options.some(x => x[0] === old[op.id])) ? Object.assign({}, op, { def: old[op.id] }) : op));
  const vals = {}, wraps = {}, fileVals = {};
  const values = () => { const o = {}; opts.forEach(op => (o[op.id] = op.type === 'file' ? fileVals[op.id] : vals[op.id]())); return o; };
  const refresh = () => { const v = values(); opts.forEach(op => { if (op.when) wraps[op.id].style.display = op.when(v) ? '' : 'none'; }); };
  opts.forEach(op => {
    let el, w;
    if (op.type === 'select') { el = h('select', { onchange: refresh }, op.options.map(([v, l]) => h('option', { value: v }, l))); el.value = op.def ?? op.options[0][0]; vals[op.id] = () => el.value; }
    else if (op.type === 'checkbox') { el = h('input', { type: 'checkbox', onchange: refresh }); el.checked = !!op.def; vals[op.id] = () => el.checked; }
    else if (op.type === 'file') { el = h('input', { type: 'file', accept: op.accept, onchange: async () => { const f = el.files[0]; fileVals[op.id] = f ? { name: f.name, bytes: await readBytes(f), type: typeOf(f) } : null; refresh(); } }); fileVals[op.id] = null; }
    else if (op.type === 'textarea') { el = h('textarea', { rows: 3, placeholder: op.ph || '' }); el.value = op.def ?? ''; vals[op.id] = () => el.value; }
    else { el = h('input', { type: op.type === 'number' ? 'number' : op.type === 'color' ? 'color' : op.type === 'password' ? 'password' : 'text', placeholder: op.ph || '', min: op.min, max: op.max, step: op.step, oninput: refresh }); el.value = op.def ?? ''; if (op.w) el.style.width = op.w; vals[op.id] = () => (op.type === 'number' ? (el.value === '' ? undefined : +el.value) : el.value); }
    w = op.type === 'checkbox' ? h('label', { class: 'chk' }, el, op.label) : h('label', {}, h('span', {}, op.label), el, op.hint ? h('small', {}, op.hint) : null);
    wraps[op.id] = w; box.append(w);
  });
  refresh();
  const remember = () => { if (!key) return; const v = values(); for (const k in v) if (SKIP.test(k) || v[k] == null || typeof v[k] === 'object') delete v[k]; try { localStorage.setItem('pdf:' + key, JSON.stringify(v)); } catch (e) { /* trình duyệt chặn lưu */ } };
  return { values, remember, set: (id, v) => { const w = wraps[id], i = w.querySelector('input,select,textarea'); if (i.type === 'checkbox') i.checked = v; else i.value = v; refresh(); } };
}

/* ---------- vùng kết quả ---------- */
const R = { items: [], errors: [], notes: [] };
function renderResults() {
  const box = $('results'); box.innerHTML = '';
  if (R.notes.length) R.notes.forEach(n => box.append(h('div', { class: 'note' }, n)));
  R.errors.forEach(e => box.append(h('div', { class: 'err' }, '✗ ' + e)));
  if (R.items.length) {
    box.append(h('div', { class: 'rhead' }, `Kết quả (${R.items.length} file)`, R.items.length > 1 ? h('button', { class: 'act', onclick: downloadZip }, 'Tải tất cả (.zip)') : null));
    R.items.forEach(it => box.append(h('div', { class: 'ritem' }, h('span', { class: 'rname' }, it.name), h('span', { class: 'rsize' }, fmtSize(it.bytes.length)), it.note ? h('span', { class: 'rnote' }, it.note) : null, it.warn ? h('span', { class: 'rwarn' }, it.warn) : null, it.mime === 'application/pdf' ? h('button', { class: 'sec', onclick: () => PS.edit(it.bytes, it.name) }, 'Mở để đọc, sửa') : null, h('button', { class: 'sec', onclick: () => saveAs(it.bytes, it.name, it.mime) }, 'Tải xuống'))));
  }
}
function saveAs(bytes, name, mime) {
  const a = h('a', { href: URL.createObjectURL(new Blob([bytes], { type: mime || 'application/octet-stream' })), download: name });
  document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 8000);
}
async function downloadZip() {
  const z = new JSZip(), used = new Set();
  R.items.forEach(it => { let n = it.name, k = 1; while (used.has(n)) n = it.name.replace(/(\.[^.]*)?$/, `_${++k}$1`); used.add(n); z.file(n, it.bytes); });
  saveAs(await z.generateAsync({ type: 'uint8array', compression: 'DEFLATE' }), 'ket_qua.zip', 'application/zip');
}
const status = (t, p) => { $('status').textContent = t || ''; const b = $('bar'); b.style.display = p == null ? 'none' : ''; if (p != null) b.firstElementChild.style.width = Math.round(p * 100) + '%'; };

/* ---------- danh sách file ---------- */
let recent = [], lastMade = [];   // file vừa chọn và kết quả vừa tạo, để làm tiếp ở công cụ khác
function filePicker(tool, host) {
  const list = [], listEl = h('div', { class: 'flist' });
  let held = -1;
  const drag = i => (tool.order && list.length > 1 ? { draggable: 'true', ondragstart: e => { held = i; e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', ''); }, ondragend: () => { held = -1; }, ondragover: e => { if (held >= 0) { e.preventDefault(); e.stopPropagation(); } }, ondrop: e => { if (held < 0) return; e.preventDefault(); e.stopPropagation(); list.splice(i, 0, ...list.splice(held, 1)); held = -1; paint(); } } : {});
  const paint = () => {
    listEl.innerHTML = '';
    list.forEach((f, i) => listEl.append(h('div', Object.assign({ class: 'fitem' }, drag(i)), h('span', { class: 'fname' }, f.name), h('small', {}, fmtSize(f.bytes.length)),
      tool.order && list.length > 1 ? h('button', { class: 'ico', title: 'Lên', onclick: () => { if (i) { [list[i - 1], list[i]] = [list[i], list[i - 1]]; paint(); } } }, '↑') : null,
      tool.order && list.length > 1 ? h('button', { class: 'ico', title: 'Xuống', onclick: () => { if (i < list.length - 1) { [list[i + 1], list[i]] = [list[i], list[i + 1]]; paint(); } } }, '↓') : null,
      h('button', { class: 'ico', title: 'Bỏ', onclick: () => { list.splice(i, 1); paint(); tool.onFiles && tool.onFiles(list); } }, '✕'))));
  };
  const add = async fl => {
    const arr = [...fl].filter(f => new RegExp('(' + tool.accept.split(',').map(s => s.trim().replace('.', '\\.')).join('|') + ')$', 'i').test(f.name));
    if (!arr.length) { status('Công cụ này chỉ nhận file ' + tool.accept.replace(/,/g, ', ')); return; }
    if (!tool.multi) list.length = 0;
    for (const f of arr) list.push({ name: f.name, bytes: await readBytes(f) });
    paint(); status(''); if (/\.pdf/.test(tool.accept)) recent = arr; tool.onFiles && tool.onFiles(list);
  };
  const input = h('input', { type: 'file', accept: tool.accept, multiple: !!tool.multi, onchange: () => { add(input.files); input.value = ''; } });
  const drop = h('div', { class: 'drop', onclick: () => input.click() }, tool.multi ? 'Bấm hoặc kéo thả nhiều file vào đây' : 'Bấm hoặc kéo thả file vào đây', h('small', {}, tool.accept));
  ['dragover', 'dragenter'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, e => { e.preventDefault(); drop.classList.remove('over'); }));
  drop.addEventListener('drop', e => { e.stopPropagation(); add(e.dataTransfer.files); });
  input.style.display = 'none'; host.append(drop, input, listEl);
  const quick = h('div', { class: 'quick' }); drop.after(quick);
  const short = l => (l.length > 1 ? `${l.length} file` : l[0].name.length > 40 ? l[0].name.slice(0, 38) + '…' : l[0].name);
  if (/\.pdf/.test(tool.accept)) {
    const made = lastMade.map(it => new File([it.bytes], it.name)), use = (label, l) => quick.append(h('button', { class: 'sec', onclick: () => add(tool.multi ? l : l.slice(0, 1)) }, `${label}: ${short(l)}`));
    if (made.length) use('Làm tiếp với kết quả vừa rồi', made);
    if (recent.length) use('Dùng lại file vừa chọn', recent);
  }
  /* lấy luôn file đang mở ở phần Đọc và sửa */
  if (/\.pdf/.test(tool.accept) && PS.editorOpen()) quick.append(h('button', { class: 'sec', onclick: async () => { try { const f = await PS.current(); if (!f) return status('Chưa mở file nào ở phần Đọc và sửa.'); add([new File([f.bytes], f.name)]); } catch (e) { status(e.message); } } }, 'Dùng file đang mở để sửa'));
  return { list, add };
}

/* ---------- outline có sẵn ---------- */
PS.readOutline = async function (bytes, pw) {
  const pdf = await PS.openPdfjs(bytes, pw), out = [];
  const walk = async (items, lvl) => { for (const it of items || []) { let page = 0; try { const d = typeof it.dest === 'string' ? await pdf.getDestination(it.dest) : it.dest; if (d) page = (await pdf.getPageIndex(d[0])) + 1; } catch (e) { /* */ } if (page) out.push({ level: lvl, title: it.title.trim(), orig: it.title.trim(), page, y: 0, kind: 'bookmark' }); await walk(it.items, lvl + 1); } };
  await walk(await pdf.getOutline(), 1); return out;
};

/* ---------- định nghĩa công cụ ---------- */
const PW = { id: 'pw', type: 'password', label: 'Mật khẩu mở file (nếu PDF có mật khẩu)', w: '220px' };
const SCHEME_OPTS = Object.entries(PS.WORD_SCHEMES).map(([k, v]) => [k, v.label]).concat([['none', 'Giữ nguyên số trong tiêu đề (không đánh số tự động)']]);
const KEEP_OPTS = [
  { id: 'kieuso', type: 'select', label: 'Số của heading', options: [['auto', 'Theo đúng số trong file'], ...SCHEME_OPTS.map(([k, v]) => [k, k === 'none' ? 'Để số là chữ thường, không tự chạy' : 'Đánh lại: ' + v])] },
  { id: 'levels', type: 'number', label: 'Số cấp heading tối đa', def: 4, min: 1, max: 6, w: '80px' },
  { id: 'mucluc', type: 'checkbox', label: 'Chèn trang mục lục ở đầu', def: false },
];
const WORD_OPTS = [
  { id: 'scheme', type: 'select', label: 'Kiểu đánh số heading', options: SCHEME_OPTS },
  { id: 'levels', type: 'number', label: 'Số cấp heading tối đa', def: 4, min: 1, max: 6, w: '80px' },
  { id: 'font', type: 'text', label: 'Font', def: 'Times New Roman', w: '170px' },
  { id: 'size', type: 'number', label: 'Cỡ chữ', def: 13, min: 9, max: 16, step: 0.5, w: '80px' },
  { id: 'toc', type: 'checkbox', label: 'Chèn mục lục (tự cập nhật khi mở)', def: true },
  { id: 'strip', type: 'checkbox', label: 'Bỏ số cũ trong tiêu đề (tránh đánh số hai lần)', def: true },
];
const TOOLS = [
  { g: 'Chuyển đổi', id: 'pdf2docx', title: 'PDF → Word', desc: 'Xuất .docx sửa được, giữ bảng, ảnh, bố cục và gắn heading: số Chương, Mục, Điều tự chạy, bấm vào mục lục hoặc khung Navigation của Word là tới nơi.', accept: '.pdf', multi: true, pw: true,
    opts: [{ id: 'kieu', type: 'select', label: 'Kiểu xuất', options: [['both', 'Giữ bảng, ảnh và đánh heading'], ['layout', 'Chỉ giữ bảng, ảnh, bố cục'], ['text', 'Soạn lại: chỉ chữ và heading, bỏ bảng và ảnh']] }, { id: 'pages', type: 'text', label: 'Trang (trống = tất cả)', ph: '1-3,5', w: '150px', when: o => o.kieu !== 'text' },
      ...KEEP_OPTS.map(x => Object.assign({}, x, { id: x.id === 'levels' ? 'cap' : x.id, when: o => o.kieu === 'both' })), ...WORD_OPTS.map(x => Object.assign({}, x, { when: o => o.kieu === 'text' }))],
    run: async ctx => ctx.each(async (f, report) => {
      if (ctx.o.kieu === 'both') { const r = await PS.pdfToWord(f.bytes, { pw: ctx.pw, pages: ctx.o.pages, title: PS.stem(f.name), scheme: ctx.o.kieuso, levels: ctx.o.cap, toc: ctx.o.mucluc, onProgress: (a, b) => report(a / b) }); ctx.add(PS.stem(f.name) + '.docx', r.bytes, WORD_MIME, r.note, r.warn); return; }
      if (ctx.o.kieu === 'layout') { const r = await PS.pdfTo(f.bytes, 'docx', { pw: ctx.pw, pages: ctx.o.pages, title: PS.stem(f.name), onProgress: (a, b) => report(a / b) }); ctx.add(PS.stem(f.name) + '.docx', r.bytes, WORD_MIME, r.note, r.warn); return; }
      const { lines } = await PS.extractLines(f.bytes, { password: ctx.pw, onProgress: (p, n) => report(p / n) });
      if (!lines.length) throw new Error('PDF không có lớp chữ (bản scan?) — hãy chạy "OCR tiếng Việt" trước.');
      const { segs } = PS.detectHeadings(lines, ctx.o.levels);
      ctx.add(PS.stem(f.name) + '.docx', await PS.buildDocx(segs, { scheme: ctx.o.scheme, levels: ctx.o.levels, font: ctx.o.font, size: ctx.o.size, toc: ctx.o.toc, strip: ctx.o.strip }), WORD_MIME);
    }) },
  { g: 'Chuyển đổi', id: 'docx2pdf', title: 'Word → PDF', desc: 'Giữ bố cục của file Word: đầu trang, chân trang, số trang, bảng, ô gộp, ảnh, hình vẽ, danh sách, liên kết. Chữ trong PDF chọn và tìm được. Times New Roman, Arial, Calibri, Cambria được thay bằng phông cùng số đo.', accept: '.docx,.docm,.dotx', multi: true,
    opts: [{ id: 'bookmarks', type: 'checkbox', label: 'Tạo bookmark từ heading', def: true }],
    run: async ctx => ctx.each(async (f, report) => { const r = await PS.docxToPdf(f.bytes, { bookmarks: ctx.o.bookmarks, title: PS.stem(f.name), onProgress: (p, n) => report(p / n) }); ctx.add(PS.stem(f.name) + '.pdf', r.bytes, 'application/pdf', `${r.pages} trang`, r.warn); }) },
  { g: 'Chuyển đổi', id: 'pdf2img', title: 'PDF → Ảnh', desc: 'Xuất mỗi trang thành ảnh PNG/JPG.', accept: '.pdf', multi: true, pw: true,
    opts: [{ id: 'format', type: 'select', label: 'Định dạng', options: [['png', 'PNG'], ['jpg', 'JPG']] }, { id: 'dpi', type: 'number', label: 'DPI', def: 150, min: 50, max: 400, w: '80px' }, { id: 'pages', type: 'text', label: 'Trang (để trống = tất cả)', ph: '1-3,5', w: '160px' }],
    run: async ctx => ctx.each(async (f, report) => { for (const r of await PS.pdfToImages(f.bytes, PS.stem(f.name), { pw: ctx.pw, dpi: ctx.o.dpi, format: ctx.o.format, pages: ctx.o.pages, onProgress: (p, n) => report(p / n) })) ctx.add(r.name, r.bytes, r.mime); }) },
  { g: 'Chuyển đổi', id: 'img2pdf', title: 'Ảnh → PDF', desc: 'Ghép nhiều ảnh (PNG/JPG/WebP/BMP/GIF) thành một PDF theo thứ tự trong danh sách.', accept: '.png,.jpg,.jpeg,.webp,.bmp,.gif', multi: true, order: true,
    opts: [{ id: 'size', type: 'select', label: 'Khổ trang', options: [['fit', 'Theo kích thước ảnh'], ['a4', 'A4 (ảnh căn giữa)']] }, { id: 'margin', type: 'number', label: 'Lề (pt, khi chọn A4)', def: 20, w: '80px' }],
    run: async ctx => { const imgs = ctx.files.map(f => ({ bytes: f.bytes, type: typeOf(f) })); ctx.add('anh_gop.pdf', await PS.imagesToPdf(imgs, ctx.o), 'application/pdf'); } },

  { g: 'Cắt ghép', id: 'merge', title: 'Gộp PDF', desc: 'Gộp nhiều file theo thứ tự trong danh sách (kéo thả để đổi thứ tự).', accept: '.pdf', multi: true, order: true, pw: true,
    opts: [{ id: 'bookmarks', type: 'checkbox', label: 'Tạo bookmark theo tên từng file (bookmark gốc của mỗi file được giữ lại bên trong)', def: true }],
    run: async ctx => {
      if (ctx.files.length < 2) throw new Error('Cần ít nhất 2 file');
      const files = [];
      for (const f of ctx.files) { let outline = []; try { outline = await PS.readOutline(f.bytes, ctx.pw); } catch (e) { /* không đọc được bookmark: bỏ qua */ } files.push({ name: f.name, bytes: f.bytes, pw: ctx.pw, outline }); }
      ctx.add('gop.pdf', await PS.mergePdfs(files, { bookmarks: ctx.o.bookmarks }), 'application/pdf');
    } },
  { g: 'Cắt ghép', id: 'split', title: 'Tách PDF', desc: 'Tách theo khoảng trang, mỗi N trang, từng trang, hoặc theo heading (tự nhận diện). Bookmark của file gốc được chuyển sang các file con.', accept: '.pdf', multi: true, pw: true,
    opts: [{ id: 'mode', type: 'select', label: 'Cách tách', options: [['ranges', 'Theo khoảng trang'], ['every', 'Mỗi N trang một file'], ['each', 'Mỗi trang một file'], ['headings', 'Theo heading']] },
      { id: 'ranges', type: 'text', label: 'Khoảng trang (vd 1-3,5,7-)', def: '1-3', w: '200px', when: o => o.mode === 'ranges' },
      { id: 'n', type: 'number', label: 'Số trang mỗi file', def: 10, min: 1, w: '90px', when: o => o.mode === 'every' },
      { id: 'lvl', type: 'number', label: 'Tách tại heading cấp', def: 1, min: 1, max: 6, w: '80px', when: o => o.mode === 'headings' }],
    run: async ctx => ctx.each(async (f, report) => {
      const o = ctx.o; let heads;
      if (o.mode === 'headings') { const { lines } = await PS.extractLines(f.bytes, { password: ctx.pw, onProgress: (p, n) => report(p / n) }); heads = PS.detectHeadings(lines, 6).headings; }
      const val = o.mode === 'ranges' ? o.ranges : o.mode === 'every' ? o.n : o.mode === 'headings' ? o.lvl : '';
      let outline = []; try { outline = await PS.readOutline(f.bytes, ctx.pw); } catch (e) { /* */ }
      for (const r of await PS.splitPdf(f.bytes, PS.stem(f.name), o.mode, val, { pw: ctx.pw, headings: heads, outline })) ctx.add(r.name, r.bytes, r.mime);
    }) },
  { g: 'Cắt ghép', id: 'organize', title: 'Sắp xếp / xoay / xóa trang', desc: 'Xem trước từng trang, xoay, xóa, đổi thứ tự hoặc chọn riêng các trang cần xuất.', accept: '.pdf', multi: false, pw: true, custom: 'organize', opts: [] },
  { g: 'Cắt ghép', id: 'crop', title: 'Cắt lề / chia đôi trang', desc: 'Cắt bớt lề các trang, hoặc chia mỗi trang thành 2 (trái/phải hay trên/dưới — dùng cho sách scan 2 trang/tờ).', accept: '.pdf', multi: true, pw: true,
    opts: [{ id: 'mode', type: 'select', label: 'Kiểu cắt', options: [['margins', 'Cắt lề'], ['halfLR', 'Chia đôi trái | phải'], ['halfTB', 'Chia đôi trên / dưới']] },
      { id: 'top', type: 'number', label: 'Lề trên (mm)', def: 10, min: 0, w: '80px', when: o => o.mode === 'margins' }, { id: 'bottom', type: 'number', label: 'Lề dưới (mm)', def: 10, min: 0, w: '80px', when: o => o.mode === 'margins' },
      { id: 'left', type: 'number', label: 'Lề trái (mm)', def: 10, min: 0, w: '80px', when: o => o.mode === 'margins' }, { id: 'right', type: 'number', label: 'Lề phải (mm)', def: 10, min: 0, w: '80px', when: o => o.mode === 'margins' },
      { id: 'pages', type: 'text', label: 'Áp dụng cho trang (trống = tất cả)', ph: '1-3,5', w: '170px' }],
    run: async ctx => ctx.each(async f => { const mm = 72 / 25.4, o = ctx.o; ctx.add(PS.stem(f.name) + '_cat.pdf', await PS.cropPdf(f.bytes, { mode: o.mode, top: (o.top || 0) * mm, bottom: (o.bottom || 0) * mm, left: (o.left || 0) * mm, right: (o.right || 0) * mm, pages: o.pages, pw: ctx.pw }), 'application/pdf'); }) },

  { g: 'Bảo mật', id: 'unlock', title: 'Mở khóa PDF', desc: 'Gỡ mật khẩu và các hạn chế (in, sao chép, chỉnh sửa) ngay trên máy. Chỉ dùng cho file của bạn hoặc file bạn được phép xử lý.', accept: '.pdf', multi: true,
    opts: [{ id: 'pw', type: 'password', label: 'Mật khẩu (để trống nếu PDF chỉ bị hạn chế in/sao chép)', w: '260px' }, { id: 'fallback', type: 'checkbox', label: 'Nếu không mở khóa được thì chuyển trang thành ảnh (chữ không chọn được nữa)', def: false }],
    run: async ctx => ctx.each(async (f, report) => {
      let out, note = '';
      try { out = await PS.qpdfDecrypt(f.bytes, ctx.o.pw); }
      catch (e) { if (!ctx.o.fallback) throw e; note = 'đã chuyển các trang thành ảnh'; out = await PS.rasterizeToPdf(f.bytes, { pw: ctx.o.pw, dpi: 150, onProgress: (p, n) => report(p / n) }); }
      ctx.add(PS.stem(f.name) + '_mokhoa.pdf', out, 'application/pdf', note);
    }) },
  { g: 'Bảo mật', id: 'protect', title: 'Đặt mật khẩu / giới hạn quyền', desc: 'Mã hóa AES-256. Mật khẩu mở file là tùy chọn; mật khẩu chủ dùng để gỡ giới hạn (bỏ trống sẽ tự tạo và hiển thị).', accept: '.pdf', multi: true, pw: true,
    opts: [{ id: 'user', type: 'password', label: 'Mật khẩu mở file (trống = ai cũng mở được)', w: '240px' }, { id: 'owner', type: 'password', label: 'Mật khẩu chủ (quyền chỉnh sửa)', w: '240px' },
      { id: 'print', type: 'select', label: 'Cho phép in', options: [['full', 'In đầy đủ'], ['low', 'In chất lượng thấp'], ['none', 'Không cho in']] },
      { id: 'modify', type: 'select', label: 'Cho phép chỉnh sửa', options: [['all', 'Tất cả'], ['annotate', 'Chỉ ghi chú'], ['form', 'Chỉ điền form'], ['assembly', 'Chỉ sắp xếp trang'], ['none', 'Không']] },
      { id: 'extract', type: 'checkbox', label: 'Cho phép sao chép nội dung', def: true }, { id: 'annotate', type: 'checkbox', label: 'Cho phép thêm chú thích', def: true }],
    run: async ctx => ctx.each(async f => { const r = await PS.qpdfEncrypt(f.bytes, Object.assign({}, ctx.o, { pw: ctx.pw })); ctx.add(PS.stem(f.name) + '_baomat.pdf', r.bytes, 'application/pdf', '', !ctx.o.owner ? 'Hãy ghi lại mật khẩu chủ vừa tự tạo: ' + r.owner : ''); }) },

  { g: 'Watermark', id: 'wmadd', title: 'Đóng watermark', desc: 'Chèn chữ hoặc ảnh vào các trang (1 vị trí giữa trang hoặc lát khắp trang). Watermark được gắn nhãn chuẩn để xóa lại dễ dàng.', accept: '.pdf', multi: true, pw: true,
    opts: [{ id: 'type', type: 'select', label: 'Loại', options: [['text', 'Chữ'], ['image', 'Ảnh']] },
      { id: 'text', type: 'text', label: 'Nội dung chữ', def: 'BẢN NHÁP', w: '240px', when: o => o.type === 'text' },
      { id: 'size', type: 'number', label: 'Cỡ chữ', def: 60, min: 8, w: '80px', when: o => o.type === 'text' }, { id: 'color', type: 'color', label: 'Màu', def: '#888888', when: o => o.type === 'text' }, { id: 'bold', type: 'checkbox', label: 'In đậm', def: true, when: o => o.type === 'text' },
      { id: 'image', type: 'file', label: 'Ảnh (PNG/JPG)', accept: '.png,.jpg,.jpeg', when: o => o.type === 'image' }, { id: 'scale', type: 'number', label: 'Chiều rộng ảnh (% trang)', def: 50, min: 5, max: 100, w: '90px', when: o => o.type === 'image' },
      { id: 'opacity', type: 'number', label: 'Độ đậm (%)', def: 30, min: 2, max: 100, w: '80px' }, { id: 'rotate', type: 'number', label: 'Góc xoay (độ)', def: 45, min: -180, max: 180, w: '80px' },
      { id: 'mode', type: 'select', label: 'Bố cục', options: [['center', 'Một dấu giữa trang'], ['tile', 'Lát khắp trang']] },
      { id: 'gapX', type: 'number', label: 'Khoảng cách ngang', def: 60, w: '80px', when: o => o.mode === 'tile' }, { id: 'gapY', type: 'number', label: 'Khoảng cách dọc', def: 80, w: '80px', when: o => o.mode === 'tile' },
      { id: 'pages', type: 'text', label: 'Trang (trống = tất cả)', ph: '1-3,5', w: '150px' }],
    run: async ctx => ctx.each(async f => { const r = await PS.addWatermark(f.bytes, Object.assign({}, ctx.o, { pw: ctx.pw })); ctx.add(PS.stem(f.name) + '_wm.pdf', r.bytes, 'application/pdf', '', r.warn); }) },
  { g: 'Watermark', id: 'wmremove', title: 'Xóa watermark', desc: 'Chỉ dùng cho file của bạn hoặc file bạn được phép xử lý. Xóa watermark gắn nhãn chuẩn (kể cả do công cụ này đóng), lớp “Watermark”, chú thích Watermark, chữ theo nội dung, hoặc ảnh/đối tượng lặp ở mọi trang. Không thể xóa watermark đã “nướng” vào ảnh trang (PDF scan).', accept: '.pdf', multi: true, pw: true, custom: 'wmremove',
    opts: [{ id: 'marked', type: 'checkbox', label: 'Xóa watermark gắn nhãn chuẩn / lớp Watermark', def: true }, { id: 'annots', type: 'checkbox', label: 'Xóa chú thích loại Watermark', def: true },
      { id: 'text', type: 'text', label: 'Xóa chữ watermark có nội dung (không bắt buộc)', ph: 'vd: CONFIDENTIAL', w: '260px' },
      { id: 'auto', type: 'checkbox', label: 'Tự xóa ảnh/đối tượng lặp ở ≥50% số trang (có thể xóa nhầm logo)', def: false },
      { id: 'pages', type: 'text', label: 'Trang (trống = tất cả)', ph: '1-3,5', w: '150px' }] },

  { g: 'Bookmark & Mục lục', id: 'bookmarks', title: 'Bookmark (heading) PDF', desc: 'Xem, thêm, sửa, xóa bookmark — tức là danh sách heading hiển thị dạng cây ở khung bên trái của trình xem PDF. Đọc bookmark có sẵn, tự nhận diện từ nội dung, hoặc dán mục lục dạng văn bản; có xem trước trang để chọn đúng số trang.', accept: '.pdf', multi: false, pw: true, custom: 'bookmarks', opts: [] },
  { g: 'Bookmark & Mục lục', id: 'headings', title: 'Heading → Mục lục / Word', desc: 'Nhận diện heading, chỉnh lại danh sách, rồi ghi bookmark + chèn trang mục lục vào PDF, xuất Word, hoặc tách theo heading.', accept: '.pdf', multi: false, pw: true, custom: 'headings', opts: [] },
  { g: 'Bookmark & Mục lục', id: 'template', title: 'Mẫu Word heading đa cấp', desc: 'Tạo file .docx trắng (A4, lề NĐ 30) có sẵn Heading 1–n gắn danh sách đa cấp tự đánh số.', noFiles: true,
    opts: [{ id: 'scheme', type: 'select', label: 'Kiểu đánh số', options: Object.entries(PS.WORD_SCHEMES).map(([k, v]) => [k, v.label]) }, { id: 'levels', type: 'number', label: 'Số cấp', def: 4, min: 1, max: 6, w: '70px' }, { id: 'font', type: 'text', label: 'Font', def: 'Times New Roman', w: '170px' }, { id: 'size', type: 'number', label: 'Cỡ chữ', def: 13, min: 9, max: 16, step: 0.5, w: '70px' }],
    run: async ctx => ctx.add('mau_heading_' + ctx.o.scheme + '.docx', await PS.buildTemplate(ctx.o), WORD_MIME) },

  { g: 'Khác', id: 'pagenum', title: 'Đánh số trang', desc: 'Thêm số trang vào PDF.', accept: '.pdf', multi: true, pw: true,
    opts: [{ id: 'format', type: 'text', label: 'Định dạng ({n} = số trang, {N} = tổng)', def: 'Trang {n}/{N}', w: '220px' }, { id: 'pos', type: 'select', label: 'Vị trí', options: [['bc', 'Dưới giữa'], ['br', 'Dưới phải'], ['bl', 'Dưới trái'], ['tc', 'Trên giữa'], ['tr', 'Trên phải'], ['tl', 'Trên trái']] },
      { id: 'start', type: 'number', label: 'Bắt đầu từ số', def: 1, w: '80px' }, { id: 'size', type: 'number', label: 'Cỡ chữ', def: 11, w: '70px' }, { id: 'skipFirst', type: 'checkbox', label: 'Bỏ qua trang đầu', def: false }, { id: 'pages', type: 'text', label: 'Trang (trống = tất cả)', w: '150px' }],
    run: async ctx => ctx.each(async f => { const r = await PS.addPageNumbers(f.bytes, Object.assign({}, ctx.o, { pw: ctx.pw })); ctx.add(PS.stem(f.name) + '_sotrang.pdf', r.bytes, 'application/pdf', '', r.warn); }) },
  { g: 'Khác', id: 'meta', title: 'Thông tin tài liệu', desc: 'Xem và sửa tiêu đề, tác giả, chủ đề, từ khóa ghi trong file.', accept: '.pdf', multi: false, pw: true,
    opts: ['title', 'author', 'subject', 'keywords', 'creator', 'producer'].map(k => ({ id: k, type: 'text', label: { title: 'Tiêu đề', author: 'Tác giả', subject: 'Chủ đề', keywords: 'Từ khóa', creator: 'Soạn bằng', producer: 'Tạo PDF bằng' }[k], w: '320px' })),
    onFiles: async (list, ctx) => { if (!list.length || !ctx) return; try { const m = await PS.getMeta(list[0].bytes, ctx.pwVal()); for (const k in m) ctx.form.set(k, m[k]); } catch (e) { status(e.message); } },
    run: async ctx => ctx.add(PS.stem(ctx.files[0].name) + '_tt.pdf', await PS.setMeta(ctx.files[0].bytes, ctx.o, ctx.pw), 'application/pdf') },
];
/* công cụ mới xếp vào cuối nhóm cùng tên */
for (const t of PS.EXTRA_TOOLS) { const at = TOOLS.findLastIndex(x => x.g === t.g); TOOLS.splice(at < 0 ? TOOLS.length : at + 1, 0, t); }

/* ---------- dựng bảng điều khiển ---------- */
let current = null, stop = null, dropTo = null;
/* bấm Dừng thì mọi bước báo tiến độ đều ném lỗi này */
const haltOf = job => () => { if (job && job.signal.aborted) throw new Error('Đã dừng.'); };

/* ---------- phần Đọc và sửa: app sửa PDF chạy trong khung bên cạnh ---------- */
let frame = null, ready = null, waiting = null;
function editor() {
  if (frame) return ready;
  frame = h('iframe', { title: 'Đọc và sửa PDF', src: '../pdf/index.html', allow: 'clipboard-read; clipboard-write; fullscreen' });
  ready = new Promise(res => addEventListener('message', e => { if (e.source === frame.contentWindow && e.data) { if (e.data.appvp === 'san-sang') res(frame.contentWindow); if (e.data.appvp === 'pdf' && waiting) { const [ok, no] = waiting; waiting = null; e.data.error ? no(new Error(e.data.error)) : ok(e.data.bytes ? e.data : null); } if (e.data.appvp === 'sua' && parent !== window) parent.postMessage(e.data, '*'); } }));
  $('editor').append(frame); return ready;
}
PS.editorOpen = () => !!frame;
PS.showEditor = () => { dropTo = null; document.body.classList.add('sua'); history.replaceState(null, '', '#sua'); document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.id === 'sua')); editor(); };
PS.edit = async (bytes, name, path) => { PS.showEditor(); const w = await editor(), copy = bytes.slice(); w.postMessage({ appvp: 'mo-pdf', name, path, bytes: copy.buffer }, '*', [copy.buffer]); };
PS.current = async () => { const w = await editor(); return new Promise((ok, no) => { waiting = [f => ok(f && { name: f.name, bytes: new Uint8Array(f.bytes) }), no]; w.postMessage({ appvp: 'lay-pdf' }, '*'); }); };
function openTool(id) {
  const tool = TOOLS.find(t => t.id === id); current = tool; history.replaceState(null, '', '#' + id); document.body.classList.remove('sua');
  document.querySelectorAll('#nav button').forEach(b => b.classList.toggle('on', b.dataset.id === id));
  const p = $('panel'); if (stop) { stop.abort(); stop = null; } lastMade = R.items.filter(it => it.mime === 'application/pdf'); p.innerHTML = ''; R.items = []; R.errors = []; R.notes = []; renderResults(); status('');
  p.append(h('h2', {}, tool.title), h('p', { class: 'hint' }, tool.desc));
  const ctx = { files: [], tool };
  let picker = null; const optBox = h('div', { class: 'opts' }); let pwBox = null, pwEl = null;
  if (!tool.noFiles) { const fb = h('div', { class: 'files' }); picker = filePicker(Object.assign({}, tool, { onFiles: l => tool.onFiles && tool.onFiles(l, ctx) }), fb); p.append(fb); ctx.files = picker.list; }
  dropTo = picker;
  if (tool.pw) { pwEl = h('input', { type: 'password', style: 'width:230px' }); pwBox = h('label', {}, h('span', {}, 'Mật khẩu mở file (chỉ cần nếu PDF có mật khẩu)'), pwEl); optBox.append(pwBox); }
  const form = buildOpts(optBox, tool.opts, tool.id); p.append(optBox);
  ctx.form = form; ctx.pwVal = () => (pwEl ? pwEl.value : '');
  const extra = h('div', { class: 'extra' }), bar = h('div', { class: 'actions' }); p.append(extra, bar);
  ctx.extra = extra;
  const mkRunCtx = () => {
    const halt = haltOf(stop), rc = { files: picker ? picker.list : [], o: form.values(), pw: ctx.pwVal(), extra };
    rc.add = (name, bytes, mime, note, warn) => { halt(); if (PS.fixed) warn = [warn, 'File gốc bị hỏng, app đã tự sửa. Hãy kiểm tra lại số trang và nội dung.'].filter(Boolean).join(' '); R.items.push({ name, bytes: bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), mime, note, warn }); };
    rc.note = t => R.notes.push(t);
    rc.one = async (name, at, fn) => { status(name, at); try { await fn(); } catch (e) { halt(); R.errors.push(`${name}: ${e.message || e}`); console.error(e); } };
    rc.each = async fn => {
      if (!rc.files.length) throw new Error('Chưa chọn file');
      for (let i = 0; i < rc.files.length; i++) {
        halt(); PS.fixed = false; const f = rc.files[i], base = i / rc.files.length;
        status(`(${i + 1}/${rc.files.length}) ${f.name}`, base);
        try { await fn(f, frac => { halt(); status(`(${i + 1}/${rc.files.length}) ${f.name}`, base + frac / rc.files.length); }); await new Promise(r => setTimeout(r)); }
        catch (e) { halt(); R.errors.push(`${f.name}: ${e.message || e}`); console.error(e); }
      }
    };
    return rc;
  };
  const run = async fn => {
    R.items = []; R.errors = []; R.notes = []; renderResults(); bar.querySelectorAll('button').forEach(b => (b.disabled = true));
    form.remember(); const mine = (stop = new AbortController()); PS.signal = mine.signal; const off = h('button', { class: 'sec', onclick: () => { mine.abort(); off.disabled = true; status('Đang dừng…'); } }, 'Dừng'); bar.append(off);
    try { status('Đang xử lý…', 0); await PS.libs(); PS.fixed = false; await fn(mkRunCtx()); if (mine !== stop) return; status(R.errors.length && !R.items.length ? 'Có lỗi.' : (R.items.length || R.notes.length ? 'Xong.' : ''), null); }
    catch (e) { if (mine !== stop) return; if (mine.signal.aborted) status('Đã dừng.', null); else { R.errors.push(e.message || String(e)); status('Có lỗi.', null); console.error(e); } }
    off.remove(); bar.querySelectorAll('button').forEach(b => (b.disabled = false)); renderResults();
  };
  ctx.run = run; ctx.mkRunCtx = mkRunCtx; ctx.bar = bar; ctx.R = R;
  if (tool.custom && CUSTOM[tool.custom]) CUSTOM[tool.custom](tool, ctx, h, form);
  else { bar.append(h('button', { class: 'act', onclick: () => run(tool.run) }, 'Thực hiện')); }
}
const CUSTOM = {};
PS.UI = { WORD_OPTS, KEEP_OPTS, h, $, TOOLS, CUSTOM, status, renderResults, saveAs, fmtSize, readBytes, R, WORD_MIME, buildOpts };

/* ---------- khởi động ---------- */
PS.startUI = function () {
  const nav = $('nav'); let g = null;
  /* thả file ở đâu trên trang cũng được */
  addEventListener('dragover', e => { if (dropTo && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
  addEventListener('drop', e => { if (dropTo && e.dataTransfer.files.length) { e.preventDefault(); dropTo.add(e.dataTransfer.files); } });
  const find = h('input', { type: 'text', id: 'tim', placeholder: 'Tìm công cụ', 'aria-label': 'Tìm công cụ', oninput: () => {
    const q = PS.stripVN(find.value).toLowerCase().trim(), has = s => PS.stripVN(s).toLowerCase().includes(q), named = TOOLS.some(t => has(t.title)); let head = null, any = false;
    for (const e of nav.children) { if (e === find || e.className === 'tai') continue; if (e.className === 'grp') { if (head) head.hidden = !any; head = e; any = false; continue; } const t = TOOLS.find(x => x.id === e.dataset.id); e.hidden = !!q && !has(named || !t ? e.textContent : t.desc); any = any || !e.hidden; }
    if (head) head.hidden = !any;
  }, onkeydown: e => { if (e.key === 'Enter') { const b = [...nav.querySelectorAll('button')].find(x => !x.hidden); if (b) b.click(); } } });
  nav.append(find);
  nav.append(h('button', { 'data-id': 'sua', class: 'big', onclick: () => PS.showEditor() }, 'Đọc và sửa PDF'));
  TOOLS.forEach(t => { if (t.g !== g) { g = t.g; nav.append(h('div', { class: 'grp' }, g)); } nav.append(h('button', { 'data-id': t.id, onclick: () => openTool(t.id) }, t.title)); });
  if (!window.appvpDesktop) nav.append(h('a', { class: 'tai', href: '../../index.html#tai', target: '_blank', onclick: e => { if (parent !== window) { e.preventDefault(); parent.postMessage({ appvp: 'tai' }, '*'); } } }, 'Tải app cho Windows'));
  const fontIn = $('fontfile'); if (fontIn) fontIn.onchange = async () => { const f = fontIn.files[0]; if (f) { PS.userFonts.regular = await readBytes(f); $('fontinfo').textContent = 'Đã dùng font: ' + f.name; } };
  const fontB = $('fontbold'); if (fontB) fontB.onchange = async () => { const f = fontB.files[0]; if (f) PS.userFonts.bold = await readBytes(f); };
  const start = () => { const id = location.hash.slice(1); TOOLS.some(t => t.id === id) ? openTool(id) : PS.showEditor(); };
  addEventListener('hashchange', start); start(); PS.idle(PS.libs);
};
})();

