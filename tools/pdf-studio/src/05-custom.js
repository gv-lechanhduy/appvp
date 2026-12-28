/* ===== 05-custom: các công cụ có giao diện riêng ===== */
(function () {
const PS = window.PS, { h, CUSTOM, status, WORD_MIME, buildOpts, R, TOOLS } = PS.UI;
const { WORD_OPTS, KEEP_OPTS } = PS.UI;
const KEEP_OR_PLAIN = [{ id: 'giu', type: 'checkbox', label: 'Giữ bảng, ảnh, bố cục của PDF', def: true }, ...KEEP_OPTS.map(x => Object.assign({}, x, { id: x.id === 'levels' ? 'cap' : x.id, when: o => o.giu })), ...WORD_OPTS.map(x => Object.assign({}, x, { when: o => !o.giu }))];
async function exportKept(rc, f, o, heads) {
  const r = await PS.pdfToWord(f.bytes, { pw: rc.pw, title: PS.stem(f.name), scheme: o.kieuso, levels: o.cap, toc: o.mucluc, heads, onProgress: (a, b) => status('Đang xuất Word', a / b) });
  rc.add(PS.stem(f.name) + '.docx', r.bytes, WORD_MIME, r.note, r.warn);
}

/* ---------- Bookmark (heading) PDF: xem / sửa / thêm / xóa ---------- */
CUSTOM.bookmarks = (tool, ctx) => {
  let rows = [], pdf = null, nPages = 0;
  const clampPg = p => Math.max(1, Math.min(nPages || 1e9, Math.round(+p) || 1));
  const preview = h('div', { class: 'prev' }, h('div', { class: 'hint' }, 'Bấm 👁 ở một dòng để xem trước trang đó.'));
  const tableBox = h('div', { class: 'bmtable' }), wrap = h('div', { class: 'bmwrap' }, tableBox, preview);
  const show = async n => {
    if (!pdf) return; n = clampPg(n);
    try { const cv = await PS.renderPage(pdf, n, 0.55); preview.replaceChildren(h('div', { class: 'hint' }, `Trang ${n}/${nPages}`), cv); } catch (e) { /* */ }
  };
  const paint = () => {
    const tb = h('tbody');
    rows.forEach((r, k) => {
      const lv = h('select', { onchange: () => { r.level = +lv.value; paint(); } }, [1, 2, 3, 4, 5, 6].map(l => h('option', { value: l }, 'Cấp ' + l))); lv.value = r.level;
      const ti = h('input', { type: 'text', style: `margin-left:${(r.level - 1) * 14}px;width:calc(100% - ${(r.level - 1) * 14}px)`, oninput: () => (r.title = ti.value) }); ti.value = r.title;
      const pg = h('input', { type: 'number', min: 1, max: nPages || null, style: 'width:72px', oninput: () => (r.page = +pg.value || 1), onchange: () => show(r.page) }); pg.value = r.page;
      const mv = d => () => { const j = k + d; if (j >= 0 && j < rows.length) { [rows[k], rows[j]] = [rows[j], rows[k]]; paint(); } };
      tb.append(h('tr', {},
        h('td', { style: 'white-space:nowrap' }, h('button', { class: 'ico', title: 'Giảm cấp (đẩy ra ngoài)', onclick: () => { if (r.level > 1) { r.level--; paint(); } } }, '◀'), lv, h('button', { class: 'ico', title: 'Tăng cấp (thụt vào)', onclick: () => { if (r.level < 6) { r.level++; paint(); } } }, '▶')),
        h('td', {}, ti), h('td', {}, pg),
        h('td', { style: 'white-space:nowrap' }, h('button', { class: 'ico', title: 'Xem trang', onclick: () => show(r.page) }, '👁'), h('button', { class: 'ico', title: 'Lên', onclick: mv(-1) }, '↑'), h('button', { class: 'ico', title: 'Xuống', onclick: mv(1) }, '↓'),
          h('button', { class: 'ico', title: 'Chèn dòng bên dưới', onclick: () => { rows.splice(k + 1, 0, { level: r.level, title: 'Bookmark mới', page: r.page }); paint(); } }, '＋'), h('button', { class: 'ico', title: 'Xóa dòng', onclick: () => { rows.splice(k, 1); paint(); } }, '✕'))));
    });
    tableBox.replaceChildren(rows.length ? h('div', { class: 'box' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Cấp'), h('th', {}, 'Tiêu đề bookmark'), h('th', {}, 'Trang'), h('th', {}, ''))), tb)) : h('p', { class: 'hint' }, 'Bảng đang trống. Dùng các nút phía trên để đọc bookmark, nhận diện heading, nhập từ văn bản hoặc thêm dòng.'),
      h('p', { class: 'hint' }, `${rows.length} bookmark`));
  };
  /* nhập từ văn bản */
  const ta = h('textarea', { rows: 7, style: 'width:100%', placeholder: 'Mỗi dòng một bookmark, số trang ở cuối dòng. Cấp lấy theo thụt lề hoặc theo số thứ tự.\nVí dụ:\nCHƯƠNG I. QUY ĐỊNH CHUNG ........ 3\nĐiều 1. Phạm vi điều chỉnh ........ 3\nĐiều 2. Đối tượng áp dụng ........ 4\nCHƯƠNG II. TỔ CHỨC THỰC HIỆN ........ 6' });
  const off = h('input', { type: 'number', value: 0, style: 'width:80px' }), append = h('input', { type: 'checkbox' });
  const imp = h('details', { class: 'imp' }, h('summary', {}, 'Nhập từ văn bản (dán mục lục có sẵn)'), ta,
    h('div', { class: 'bmtools' }, h('label', { class: 'chk' }, 'Lệch số trang (số in trong sách → trang PDF):', off), h('label', { class: 'chk' }, append, 'Nối vào cuối bảng'),
      h('button', { class: 'sec', onclick: () => { try { const nr = PS.parseOutlineText(ta.value, { offset: +off.value || 0 }).map(r => ({ level: r.level, title: r.title, page: clampPg(r.page) })); rows = append.checked ? rows.concat(nr) : nr; paint(); status(`Đã nạp ${nr.length} dòng vào bảng — kiểm tra rồi bấm "Ghi bookmark vào PDF".`); } catch (e) { status(e.message); } } }, 'Nạp vào bảng')));
  /* thanh công cụ bảng */
  const shift = h('input', { type: 'number', value: 1, style: 'width:70px' });
  const tools = h('div', { class: 'bmtools' },
    h('button', { class: 'sec', onclick: () => { const l = rows[rows.length - 1]; rows.push({ level: l ? l.level : 1, title: 'Bookmark mới', page: l ? l.page : 1 }); paint(); } }, '＋ Thêm dòng'),
    h('span', {}, 'Dịch tất cả số trang:'), shift, h('button', { class: 'sec', onclick: () => { const d = +shift.value || 0; rows.forEach(r => (r.page = clampPg(r.page + d))); paint(); } }, 'Áp dụng'),
    h('button', { class: 'sec', onclick: () => { rows.forEach(r => (r.level = Math.min(6, r.level + 1))); paint(); } }, 'Cấp +1 tất cả'),
    h('button', { class: 'sec', onclick: () => { rows.forEach(r => (r.level = Math.max(1, r.level - 1))); paint(); } }, 'Cấp −1 tất cả'),
    h('button', { class: 'sec', onclick: () => { rows = []; paint(); } }, 'Xóa hết dòng'));
  ctx.extra.append(imp, tools, wrap); paint();
  tool.onFiles = async list => {
    rows = []; pdf = null; nPages = 0; paint(); preview.replaceChildren(h('div', { class: 'hint' }, 'Bấm 👁 ở một dòng để xem trước trang đó.'));
    if (!list.length) return;
    try { pdf = await PS.openPdfjs(list[0].bytes, ctx.pwVal()); nPages = pdf.numPages; status(`${nPages} trang. Bấm "Đọc bookmark hiện có" hoặc nhập danh sách.`); show(1); } catch (e) { status(e.message); }
  };
  const entries = () => {
    const e = rows.filter(r => r.title.trim()).map(r => ({ level: +r.level, title: r.title.trim(), page: Math.round(+r.page) }));
    if (!e.length) throw new Error('Bảng chưa có bookmark nào'); return e;
  };
  ctx.bar.append(
    h('button', { class: 'sec', onclick: () => ctx.run(async rc => {
      const f = rc.files[0]; if (!f) throw new Error('Chưa chọn file PDF');
      const e = await PS.readOutline(f.bytes, rc.pw); if (!e.length) { rc.note('PDF này chưa có bookmark. Hãy nhận diện từ nội dung, nhập từ văn bản hoặc thêm dòng thủ công.'); return; }
      rows = e.map(x => ({ level: Math.min(6, x.level), title: x.title, page: x.page })); paint(); rc.note(`Đã đọc ${rows.length} bookmark hiện có. Sửa trong bảng rồi bấm "Ghi bookmark vào PDF".`);
    }) }, 'Đọc bookmark hiện có'),
    h('button', { class: 'sec', onclick: () => ctx.run(async rc => {
      const f = rc.files[0]; if (!f) throw new Error('Chưa chọn file PDF');
      const { lines } = await PS.extractLines(f.bytes, { password: rc.pw, onProgress: (p, n) => status(`Đang đọc trang ${p}/${n}`, p / n) });
      if (!lines.length) throw new Error('PDF không có lớp chữ (bản scan?) — hãy chạy "OCR tiếng Việt" trước.');
      const hs = PS.detectHeadings(lines, 6).headings.filter(x => x.level >= 1); if (!hs.length) throw new Error('Không nhận diện được heading nào.');
      rows = hs.map(x => ({ level: x.level, title: x.title, page: x.page })); paint(); rc.note(`Nhận diện ${rows.length} heading. Kiểm tra và sửa trong bảng rồi ghi vào PDF.`);
    }) }, 'Tự nhận diện từ nội dung'),
    h('button', { class: 'act', onclick: () => ctx.run(async rc => { const f = rc.files[0]; if (!f) throw new Error('Chưa chọn file PDF'); rc.add(PS.stem(f.name) + '_bookmark.pdf', await PS.applyOutline(f.bytes, entries(), rc.pw), 'application/pdf', 'Đã thay toàn bộ bookmark cũ bằng bảng hiện tại'); }) }, 'Ghi bookmark vào PDF'),
    h('button', { class: 'sec', onclick: () => ctx.run(async rc => { const f = rc.files[0]; if (!f) throw new Error('Chưa chọn file PDF'); rc.add(PS.stem(f.name) + '_khong_bookmark.pdf', await PS.removeOutline(f.bytes, rc.pw), 'application/pdf'); }) }, 'Xóa toàn bộ bookmark'),
    h('button', { class: 'sec', onclick: () => { try { const e = entries(); PS.UI.saveAs(new TextEncoder().encode(PS.outlineToText(e)), 'bookmark.txt', 'text/plain;charset=utf-8'); } catch (er) { status(er.message); } } }, 'Tải danh sách (.txt)'));
};

/* ---------- Heading → mục lục / Word ---------- */
CUSTOM.headings = (tool, ctx) => {
  const extra = ctx.extra, src = buildOpts(extra, [
    { id: 'source', type: 'select', label: 'Nguồn heading', options: [['auto', 'Tự động (ưu tiên bookmark có sẵn)'], ['detect', 'Nhận diện từ nội dung'], ['bookmarks', 'Chỉ lấy bookmark có sẵn']] },
    { id: 'maxl', type: 'number', label: 'Số cấp tối đa', def: 4, min: 1, max: 6, w: '80px' }]);
  const tableBox = h('div'), actBox = h('div', { class: 'after' }); extra.append(tableBox, actBox);
  let HEADS = [];
  const chosen = () => HEADS.filter(x => x.keep !== false && x.title.trim()).map(x => ({ level: +x.level, title: x.title.trim(), orig: x.orig, page: x.page }));
  const render = () => {
    const tb = h('tbody');
    HEADS.forEach(x => {
      const ck = h('input', { type: 'checkbox', onchange: () => (x.keep = ck.checked) }); ck.checked = x.keep !== false;
      const sel = h('select', { onchange: () => (x.level = +sel.value) }, [0, 1, 2, 3, 4, 5, 6].map(l => h('option', { value: l }, l === 0 ? 'Tiêu đề' : 'Cấp ' + l))); sel.value = x.level;
      const ti = h('input', { type: 'text', oninput: () => (x.title = ti.value) }); ti.value = x.title;
      tb.append(h('tr', {}, h('td', {}, ck), h('td', {}, sel), h('td', {}, ti), h('td', {}, String(x.page))));
    });
    tableBox.innerHTML = '';
    tableBox.append(h('div', { class: 'box' }, h('table', {}, h('thead', {}, h('tr', {}, h('th', {}, 'Giữ'), h('th', {}, 'Cấp'), h('th', {}, 'Tiêu đề'), h('th', {}, 'Trang'))), tb)));
  };
  const detect = () => ctx.run(async rc => {
    const f = rc.files[0]; if (!f) throw new Error('Chưa chọn file PDF');
    const o = src.values(); let heads = [], used = 'nội dung';
    if (o.source !== 'detect') { heads = await PS.readOutline(f.bytes, rc.pw); used = 'bookmark có sẵn'; }
    if (!heads.length && o.source !== 'bookmarks') {
      const { lines, pages } = await PS.extractLines(f.bytes, { password: rc.pw, onProgress: (p, n) => status(`Đang đọc trang ${p}/${n}`, p / n) });
      if (!lines.length) throw new Error('PDF không có lớp chữ (bản scan?) — hãy chạy "OCR tiếng Việt" trước.');
      heads = PS.detectHeadings(lines, o.maxl).headings; used = 'nhận diện từ nội dung'; rc.pagesTotal = pages;
    }
    if (!heads.length) throw new Error('Không nhận diện được heading nào. Thử đổi nguồn hoặc kiểm tra PDF có phải bản scan không.');
    HEADS = heads.map(x => Object.assign({}, x, { keep: true })); render(); buildActions();
    rc.note(`${HEADS.length} dòng — nguồn: ${used}. Sửa cấp/tiêu đề hoặc bỏ tick dòng sai rồi chọn thao tác bên dưới.`);
  });
  ctx.bar.append(h('button', { class: 'act', onclick: detect }, 'Nhận diện heading'));
  let built = false;
  const buildActions = () => {
    if (built) return; built = true;
    const a = h('div', { class: 'opts' });
    const pf = buildOpts(a, [{ id: 'bookmarks', type: 'checkbox', label: 'Ghi bookmark (ghi đè bookmark cũ)', def: true }, { id: 'toc', type: 'checkbox', label: 'Chèn trang mục lục', def: true },
      { id: 'title', type: 'text', label: 'Tiêu đề mục lục', def: 'MỤC LỤC', w: '150px' }, { id: 'insertAt', type: 'number', label: 'Chèn tại trang (0 = đầu)', def: 0, min: 0, w: '90px' }, { id: 'tocLevels', type: 'number', label: 'Mục lục tới cấp', def: 3, min: 1, max: 6, w: '70px' }]);
    const b1 = h('button', { class: 'act', onclick: () => ctx.run(async rc => {
      const f = rc.files[0], o = pf.values(), doc = await PS.loadPdf(f.bytes, rc.pw);
      if (!o.bookmarks && !o.toc) throw new Error('Chọn ít nhất một: bookmark hoặc trang mục lục');
      const r = await PS.applyTocBookmarks(doc, chosen().filter(x => x.level >= 1), o);
      rc.add(PS.stem(f.name) + '_muc_luc.pdf', await PS.save(doc), 'application/pdf', '', r.warn); }) }, 'Tạo PDF');
    const w = h('div', { class: 'opts' }), wf = buildOpts(w, KEEP_OR_PLAIN);
    const b2 = h('button', { class: 'act', onclick: () => ctx.run(async rc => {
      const f = rc.files[0], o = wf.values();
      if (o.giu) return exportKept(rc, f, o, chosen());
      const { lines } = await PS.extractLines(f.bytes, { password: rc.pw, onProgress: (p, n) => status(`Đang đọc trang ${p}/${n}`, p / n) });
      let { segs } = PS.detectHeadings(lines, o.levels);
      if (PS.applyOverrides(segs, chosen()) === 0) { segs = PS.detectHeadings(lines, o.levels).segs; rc.note('Danh sách heading đã sửa không khớp nội dung (nguồn bookmark?) — đã dùng kết quả tự nhận diện.'); }
      rc.add(PS.stem(f.name) + '.docx', await PS.buildDocx(segs, o), WORD_MIME); }) }, 'Xuất Word');
    const s = h('div', { class: 'opts' }), sf = buildOpts(s, [{ id: 'lvl', type: 'number', label: 'Tách tại heading cấp', def: 1, min: 1, max: 6, w: '80px' }]);
    const b3 = h('button', { class: 'sec', onclick: () => ctx.run(async rc => { const f = rc.files[0]; for (const r of await PS.splitPdf(f.bytes, PS.stem(f.name), 'headings', sf.values().lvl, { pw: rc.pw, headings: chosen() })) rc.add(r.name, r.bytes, r.mime); }) }, 'Tách PDF theo heading');
    actBox.append(h('h3', {}, 'Ghi vào PDF'), a, b1, h('h3', {}, 'Xuất Word'), w, b2, h('h3', {}, 'Tách theo heading'), s, b3);
  };
};

/* ---------- Sắp xếp / xoay / xóa trang ---------- */
CUSTOM.organize = (tool, ctx) => {
  let pages = [], token = 0;
  const grid = h('div', { class: 'thumbs' }); ctx.extra.append(grid);
  const paint = () => {
    grid.innerHTML = '';
    pages.forEach((p, k) => {
      const card = h('div', { class: 'thumb' + (p.del ? ' del' : '') });
      p.canvas.style.transform = `rotate(${p.rot}deg)`; const box = h('div', { class: 'tbox' }, p.canvas);
      const sel = h('input', { type: 'checkbox', onchange: () => (p.sel = sel.checked) }); sel.checked = !!p.sel;
      card.append(box, h('div', { class: 'tlabel' }, h('label', { class: 'chk' }, sel, 'Trang ' + (p.i + 1))),
        h('div', { class: 'tbtn' },
          h('button', { class: 'ico', title: 'Xoay trái', onclick: () => { p.rot = (p.rot + 270) % 360; paint(); } }, '↺'), h('button', { class: 'ico', title: 'Xoay phải', onclick: () => { p.rot = (p.rot + 90) % 360; paint(); } }, '↻'),
          h('button', { class: 'ico', title: 'Lên trước', onclick: () => { if (k) { [pages[k - 1], pages[k]] = [pages[k], pages[k - 1]]; paint(); } } }, '◀'), h('button', { class: 'ico', title: 'Ra sau', onclick: () => { if (k < pages.length - 1) { [pages[k + 1], pages[k]] = [pages[k], pages[k + 1]]; paint(); } } }, '▶'),
          h('button', { class: 'ico', title: p.del ? 'Khôi phục' : 'Xóa', onclick: () => { p.del = !p.del; paint(); } }, p.del ? '↩' : '✕')));
      grid.append(card);
    });
  };
  tool.onFiles = async list => {
    const my = ++token; pages = []; grid.innerHTML = ''; if (!list.length) return;
    try {
      const pdf = await PS.openPdfjs(list[0].bytes, ctx.pwVal());
      for (let n = 1; n <= pdf.numPages; n++) {
        if (my !== token) return; status(`Đang dựng trang ${n}/${pdf.numPages}`, n / pdf.numPages);
        const cv = await PS.renderPage(pdf, n, 0.28); pages.push({ i: n - 1, rot: 0, del: false, sel: false, canvas: cv });
        if (n % 4 === 0 || n === pdf.numPages) paint();
      }
      status('');
    } catch (e) { status(e.message); }
  };
  const go = onlySel => ctx.run(async rc => {
    const f = rc.files[0]; if (!f) throw new Error('Chưa chọn file');
    const plan = pages.filter(p => !p.del && (!onlySel || p.sel)).map(p => ({ i: p.i, rot: p.rot }));
    if (!plan.length) throw new Error(onlySel ? 'Chưa chọn trang nào' : 'Không còn trang nào');
    let outline = []; try { outline = await PS.readOutline(f.bytes, rc.pw); } catch (e) { /* */ }
    rc.add(PS.stem(f.name) + (onlySel ? '_trich.pdf' : '_sapxep.pdf'), await PS.organizePdf(f.bytes, plan, rc.pw, outline), 'application/pdf');
  });
  ctx.bar.append(h('button', { class: 'act', onclick: () => go(false) }, 'Xuất PDF (thứ tự hiện tại)'), h('button', { class: 'sec', onclick: () => go(true) }, 'Chỉ xuất trang đã chọn'),
    h('button', { class: 'sec', onclick: () => { pages.forEach(p => (p.sel = true)); paint(); } }, 'Chọn tất cả'), h('button', { class: 'sec', onclick: () => { pages.forEach(p => (p.sel = false)); paint(); } }, 'Bỏ chọn'));
};

/* ---------- Xóa watermark ---------- */
CUSTOM.wmremove = (tool, ctx) => {
  const box = h('div', { class: 'scan' }); ctx.extra.append(box); let scanned = null, cands = [];
  const scan = () => ctx.run(async rc => {
    const f = rc.files[0]; if (!f) throw new Error('Chưa chọn file PDF');
    status('Đang quét…', 0.3); const s = await PS.scanWatermarks(f.bytes, rc.pw); scanned = f; cands = s.candidates;
    box.innerHTML = '';
    box.append(h('p', {}, `${s.pages} trang · watermark gắn nhãn chuẩn: ${s.tagged} · lớp Watermark: ${s.layers} · chú thích Watermark: ${s.annots}`));
    if (cands.length) {
      box.append(h('p', { class: 'hint' }, 'Ảnh/đối tượng lặp ở nhiều trang (có thể là watermark hoặc logo) — tick để xóa:'));
      cands.forEach(c => { const ck = h('input', { type: 'checkbox' }); c.ck = ck; box.append(h('label', { class: 'chk' }, ck, `${c.type === 'Image' ? 'Ảnh' : 'Form'} ${c.w ? c.w + '×' + c.h : ''} — xuất hiện ở ${c.pages}/${s.pages} trang`)); });
    } else box.append(h('p', { class: 'hint' }, 'Không thấy ảnh/đối tượng lặp. Nếu watermark là chữ, nhập nội dung chữ ở trên rồi bấm Xóa.'));
    if (!s.tagged && !s.layers && !s.annots && !cands.length) rc.note('Không phát hiện watermark theo cách chuẩn. Có thể thử nhập chữ watermark để xóa theo nội dung.');
  });
  const go = () => ctx.run(async rc => rc.each(async f => {
    const o = rc.o; let xobjs = f === scanned ? cands.filter(c => c.ck && c.ck.checked).map(c => c.id) : [];
    if (o.auto) { const s = await PS.scanWatermarks(f.bytes, rc.pw); xobjs = xobjs.concat(s.candidates.map(c => c.id)); }
    const r = await PS.removeWatermarks(f.bytes, { pw: rc.pw, marked: o.marked, annots: o.annots, text: o.text, xobjs, pages: o.pages }), st = r.stat, total = st.marked + st.text + st.xobj + st.annots;
    if (!total) throw new Error('Không tìm thấy watermark phù hợp (có thể đã nằm trong ảnh nền hoặc font mã hóa nên không khớp chữ). Hãy quét và chọn ảnh lặp, hoặc nhập đúng chữ watermark.');
    rc.add(PS.stem(f.name) + '_xoawm.pdf', r.bytes, 'application/pdf', `đã gỡ: ${st.marked} nhãn chuẩn, ${st.text} khối chữ, ${st.xobj} ảnh/đối tượng, ${st.annots} chú thích`);
  }));
  ctx.bar.append(h('button', { class: 'sec', onclick: scan }, 'Quét watermark (file đầu tiên)'), h('button', { class: 'act', onclick: go }, 'Xóa watermark'));
};
})();

