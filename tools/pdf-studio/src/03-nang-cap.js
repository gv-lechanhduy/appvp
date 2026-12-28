/* ===== 03-nang-cap: OCR tiếng Việt, nén PDF, trích chữ ===== */
(function () {
const PS = window.PS, L = () => window.PDFLib;

/* ---------- OCR: đọc chữ trên trang scan, ghi thành lớp chữ ẩn ---------- */
/* ---------- Word và HTML -> PDF: hai bộ dàn trang nặng, chỉ nạp khi dùng ---------- */
const FONTS = '../documents/fonts/';
const withOutline = async (bytes, outline) => { if (!outline.length) return bytes; const doc = await PS.loadPdf(bytes); PS.setOutline(doc, outline); return PS.save(doc); };
PS.docxToPdf = async function (bytes, o = {}) {
  await PS.script('word.js');
  const r = await window.appvpWordToPdf(bytes, { fonts: FONTS, title: o.title, onProgress: o.onProgress });
  return { bytes: o.bookmarks === false ? r.bytes : await withOutline(r.bytes, r.outline), pages: r.pages, warn: r.issues.length ? 'Có phần chưa hiển thị đúng hoàn toàn: ' + r.issues.slice(0, 2).join('; ') : '' };
};
/** PDF sang Word, Excel, PowerPoint, HTML bằng bộ xuất của app Đọc và sửa PDF. */
PS.pdfTo = async function (bytes, format, o = {}) {
  await PS.getPdfjs(); await PS.script('office.js');   /* office.js mang bản pdf.js riêng, nên giữ bản đang dùng trước */ PS.checkPdf(bytes);
  if (await PS.isEncrypted(bytes)) bytes = await PS.qpdfDecrypt(bytes, o.pw);
  const pdf = await PS.openPdfjs(bytes), pages = PS.pageList(o.pages, pdf.numPages).map(n => n - 1); let blank = 0;
  for (const i of pages) { const tc = await (await pdf.getPage(i + 1)).getTextContent(); if (!tc.items.some(t => t.str && t.str.trim())) blank++; }
  const r = await window.appvpPdfTo(bytes, format, { base: '../pdf/', pages, title: o.title, singleSheet: o.singleSheet, convention: o.convention, signal: PS.signal, slideBackgrounds: o.slideBackgrounds, onProgress: o.onProgress });
  return { bytes: r.bytes, mime: r.mime, note: `${pages.length} trang` + (r.dates ? `, ngày đọc theo ${r.dates === 'vi' ? 'ngày/tháng/năm' : 'tháng/ngày/năm'}` : ''), warn: blank === pages.length ? 'File là bản scan nên chỉ có ảnh. Muốn có chữ hãy chạy OCR trước.' : blank ? `${blank} trang là ảnh scan, chưa có chữ. Muốn lấy chữ hãy chạy OCR trước.` : '' };
};
PS.htmlToPdf = async function (html, o = {}) {
  await PS.script('html.js');
  const r = await window.appvpHtmlToPdf(html, Object.assign({ fonts: FONTS }, o));
  return { bytes: o.bookmarks === false ? r.bytes : await withOutline(r.bytes, r.outline), pages: r.pages, warn: r.warn };
};
const MIME = { css: 'text/css', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', woff: 'font/woff', woff2: 'font/woff2', ttf: 'font/ttf', otf: 'font/otf' };
/** Tách danh sách file người dùng đưa vào thành các trang HTML và ảnh, CSS đi kèm (kể cả trong .zip). */
async function htmlJobs(files) {
  const jobs = [], loose = new Map(), kind = n => MIME[n.split('.').pop().toLowerCase()];
  for (const f of files) {
    if (/\.zip$/i.test(f.name)) {
      const zip = await window.JSZip.loadAsync(f.bytes), pack = new Map(), pages = [];
      for (const e of Object.values(zip.files)) if (!e.dir) { if (/\.html?$/i.test(e.name)) pages.push(e); else if (kind(e.name)) pack.set(e.name, { bytes: await e.async('uint8array'), mime: kind(e.name) }); }
      if (!pages.length) throw new Error(f.name + ': không có file .html nào bên trong');
      for (const e of pages) jobs.push({ name: pages.length > 1 ? PS.stem(e.name.split('/').pop()) : PS.stem(f.name), html: PS.readText(await e.async('uint8array')), files: pack, dir: e.name.split('/').slice(0, -1).join('/') });
    } else if (/\.html?$/i.test(f.name)) jobs.push({ name: PS.stem(f.name), html: PS.readText(f.bytes), files: loose, dir: '' });
    else loose.set(f.name, { bytes: f.bytes, mime: kind(f.name) });
  }
  return jobs;
}
/** Đọc chữ theo bảng mã khai báo trong trang; mặc định UTF-8. */
PS.readText = bytes => { const head = new TextDecoder('latin1').decode(bytes.slice(0, 2048)), m = /charset\s*=\s*["']?([\w-]+)/i.exec(head); try { return new TextDecoder(m ? m[1] : 'utf-8').decode(bytes); } catch (e) { return new TextDecoder().decode(bytes); } };

let ocrWorker = null, ocrLang = '';
PS.ocrEngine = async function (lang) {
  if (ocrWorker && ocrLang === lang) return ocrWorker;
  if (ocrWorker) await ocrWorker.terminate();
  ocrLang = lang; const dir = new URL('../pdf/ocr/', document.baseURI).href;
  ocrWorker = await window.Tesseract.createWorker(lang, 1, { workerPath: dir + 'worker.min.js', corePath: dir + 'core/tesseract-core-simd-lstm.wasm.js', langPath: dir + 'lang', workerBlobURL: false, cacheMethod: 'none', gzip: true, logger: m => PS._ocrTick && m.status === 'recognizing text' && PS._ocrTick(m.progress) });
  return ocrWorker;
};
PS.ocrPdf = async function (bytes, o = {}) {
  const { pushGraphicsState, popGraphicsState, setTextRenderingMode, TextRenderingMode, setCharacterSqueeze, degrees } = L();
  const pdf = await PS.openPdfjs(bytes, o.pw), doc = await PS.loadPdf(bytes, o.pw), fonts = PS.makeFonts(doc), font = await fonts.get('regular');
  const list = PS.pageList(o.pages, pdf.numPages), scale = (+o.dpi || 300) / 72, text = []; let words = 0, skipped = 0;
  if (!fonts.uni) throw new Error('Chưa nạp được font Unicode nên không ghi được chữ tiếng Việt.');
  for (let k = 0; k < list.length; k++) {
    const n = list[k], page = await pdf.getPage(n);
    if (o.skip !== false) { const tc = await page.getTextContent(), had = tc.items.map(i => i.str || '').join(' '); if (had.replace(/\s/g, '').length > 20) { skipped++; text.push(had); o.onProgress && o.onProgress(k + 1, list.length); continue; } }
    const cv = await PS.renderPage(pdf, n, scale), w = await PS.ocrEngine(o.lang || 'vie+eng');
    PS._ocrTick = f => o.onProgress && o.onProgress(k + f, list.length);
    const { data } = await w.recognize(cv, {}, { text: true, blocks: true });
    PS._ocrTick = null; text.push(data.text || '');
    const out = doc.getPage(n - 1), { rot, H, at: seen } = PS.view(out);
    /* điểm ảnh -> toạ độ PDF, có tính trang bị xoay */
    const at = (px, py) => seen(px / scale, H - py / scale);
    out.pushOperators(pushGraphicsState(), setTextRenderingMode(TextRenderingMode.Invisible));
    const rows = (data.blocks || []).flatMap(b => b.paragraphs.flatMap(p => p.lines));
    rows.forEach(r => (r.size = Math.max(4, ((r.rowAttributes && r.rowAttributes.rowHeight) || (r.bbox.y1 - r.bbox.y0)) / scale * 0.8)));
    /* gom cỡ chữ gần nhau về một cỡ, để bước nhận diện heading không bị nhiễu */
    let lead = 0; [...rows].sort((a, b) => b.size - a.size).forEach(r => { if (!lead || lead - r.size > lead * 0.1) lead = r.size; r.size = Math.round(lead * 2) / 2; });
    for (const ln of rows) {
      const size = ln.size;
      for (const wd of ln.words) {
        const t = PS.nfc(wd.text).trim(); if (!t) continue;
        const [x, y] = at(wd.bbox.x0, ln.baseline ? ln.baseline.y0 + (ln.baseline.y1 - ln.baseline.y0) * ((wd.bbox.x0 - ln.baseline.x0) / Math.max(1, ln.baseline.x1 - ln.baseline.x0)) : wd.bbox.y1);
        try { const squeeze = 100 * (wd.bbox.x1 - wd.bbox.x0) / scale / Math.max(0.1, font.widthOfTextAtSize(t, size)); out.pushOperators(setCharacterSqueeze(Math.round(Math.max(30, Math.min(300, squeeze)) * 10) / 10)); out.drawText(t, { x, y, size, font, rotate: degrees(rot) }); words++; } catch (e) { /* ký tự font không có: bỏ qua từ đó */ }
      }
    }
    out.pushOperators(popGraphicsState());
  }
  return { bytes: await PS.save(doc), text: text.join('\n\n'), words, skipped };
};

/* ---------- nén: thu nhỏ và nén lại các ảnh trong PDF ---------- */
PS.compressPdf = async function (bytes, o = {}) {
  const { PDFName, PDFRawStream, PDFNumber, decodePDFRawStream } = L(), doc = await PS.loadPdf(bytes, o.pw), ctx = doc.context;
  const N = k => PDFName.of(k), maxSide = +o.max || 1600, q = (+o.quality || 60) / 100; let done = 0;
  const imgs = ctx.enumerateIndirectObjects().filter(([, x]) => x instanceof PDFRawStream && String(ctx.lookup(x.dict.get(N('Subtype')))) === '/Image');
  for (let i = 0; i < imgs.length; i++) {
    const [ref, im] = imgs[i], d = im.dict; o.onProgress && o.onProgress(i + 1, imgs.length);
    const get = k => ctx.lookup(d.get(N(k))), filter = String(get('Filter') || ''), cs = String(get('ColorSpace') || ''), W = get('Width') && get('Width').asNumber(), H = get('Height') && get('Height').asNumber();
    if (d.get(N('ImageMask')) || d.get(N('Mask')) || d.get(N('Decode')) || !W || !H || W * H < 10000 || !['/DeviceRGB', '/DeviceGray'].includes(cs)) continue;
    const cv = document.createElement('canvas'), f = Math.min(1, maxSide / Math.max(W, H)); cv.width = Math.max(1, Math.round(W * f)); cv.height = Math.max(1, Math.round(H * f));
    try {
      let src;
      if (/DCTDecode/.test(filter) && !/Flate/.test(filter)) src = await createImageBitmap(new Blob([im.contents], { type: 'image/jpeg' }));
      else if (filter === '/FlateDecode' && !d.get(N('DecodeParms')) && String(get('BitsPerComponent')) === '8') {
        const raw = decodePDFRawStream(im).decode(), ch = cs === '/DeviceRGB' ? 3 : 1, px = new Uint8ClampedArray(W * H * 4); if (raw.length < W * H * ch) continue;
        for (let p = 0; p < W * H; p++) { px[p * 4] = raw[p * ch]; px[p * 4 + 1] = raw[p * ch + (ch > 1 ? 1 : 0)]; px[p * 4 + 2] = raw[p * ch + (ch > 1 ? 2 : 0)]; px[p * 4 + 3] = 255; }
        src = await createImageBitmap(new ImageData(px, W, H));
      } else continue;
      cv.getContext('2d').drawImage(src, 0, 0, cv.width, cv.height);
      const jpg = new Uint8Array(await (await new Promise(r => cv.toBlob(r, 'image/jpeg', q))).arrayBuffer());
      if (jpg.length >= im.contents.length * 0.95) continue;
      const nd = d.clone(ctx); nd.set(N('Filter'), N('DCTDecode')); nd.delete(N('DecodeParms')); nd.set(N('Width'), PDFNumber.of(cv.width)); nd.set(N('Height'), PDFNumber.of(cv.height)); nd.set(N('ColorSpace'), N('DeviceRGB')); nd.set(N('BitsPerComponent'), PDFNumber.of(8));
      ctx.assign(ref, PDFRawStream.of(nd, jpg)); done++;
    } catch (e) { /* ảnh lạ: giữ nguyên */ }
  }
  const out = await PS.save(doc); return { bytes: out.length < bytes.length ? out : bytes, images: done };
};

const TX = 'text/plain;charset=utf-8', enc = s => new TextEncoder().encode('\ufeff' + s), pc = (a, b) => Math.max(0, Math.round((1 - a / b) * 100));
const PAGES = { id: 'pages', type: 'text', label: 'Trang (trống = tất cả)', ph: '1-3,5', w: '150px' };
const office = (id, format, ext, title, desc, opts = []) => ({ g: 'Chuyển đổi', id, title, desc, accept: '.pdf', multi: true, pw: true, opts: [...opts, PAGES],
  run: ctx => ctx.each(async (f, report) => { const r = await PS.pdfTo(f.bytes, format, Object.assign({}, ctx.o, { pw: ctx.pw, title: PS.stem(f.name), onProgress: (a, b) => report(a / b) })); ctx.add(PS.stem(f.name) + ext, r.bytes, r.mime, r.note, r.warn); }) });
PS.EXTRA_TOOLS = [
  office('pdf2xlsx', 'xlsx', '.xlsx', 'PDF → Excel', 'Đưa bảng trong PDF vào ô tính, mỗi trang một sheet. Số, tiền và ngày vẫn là số để tính toán được.', [{ id: 'convention', type: 'select', label: 'Cách ghi số và ngày trong file', options: [['auto', 'Tự nhận'], ['vi', '1.250.000,5 và ngày/tháng/năm'], ['us', '1,250,000.5 và tháng/ngày/năm']] }, { id: 'singleSheet', type: 'checkbox', label: 'Gộp mọi trang vào một sheet', def: false }]),
  office('pdf2pptx', 'pptx', '.pptx', 'PDF → PowerPoint', 'Mỗi trang thành một slide, chữ sửa được, ảnh giữ đúng chỗ.', [{ id: 'slideBackgrounds', type: 'checkbox', label: 'Giữ nguyên hình nền của trang (giống bản gốc hơn, file nặng hơn)', def: false }]),
  office('pdf2html', 'html', '.html', 'PDF → HTML', 'Xuất tiêu đề, đoạn văn, danh sách, bảng và ảnh thành một trang web.'),
  { g: 'Chuyển đổi', id: 'html2pdf', title: 'HTML → PDF', desc: 'Chuyển trang web đã lưu (.html) hoặc đoạn mã HTML thành PDF có chữ chọn và tìm được. Trang có ảnh, CSS đi kèm thì chọn tất cả cùng lúc, hoặc nén thư mục thành .zip. Mã script trong trang không được chạy.', accept: '.html,.htm,.zip,.css,.png,.jpg,.jpeg,.gif,.webp,.svg,.woff,.woff2,.ttf', multi: true,
    opts: [{ id: 'code', type: 'textarea', label: 'Hoặc dán mã HTML vào đây', ph: '<h1>Tiêu đề</h1>…' }, { id: 'size', type: 'select', label: 'Khổ giấy', options: [['a4', 'A4'], ['a3', 'A3'], ['a5', 'A5'], ['letter', 'Letter'], ['legal', 'Legal']] }, { id: 'landscape', type: 'checkbox', label: 'Giấy ngang', def: false }, { id: 'margin', type: 'number', label: 'Lề (mm)', def: 15, min: 0, max: 60, w: '80px' }, { id: 'remote', type: 'checkbox', label: 'Lấy cả ảnh, kiểu dáng nằm trên mạng (máy chủ chứa ảnh sẽ biết địa chỉ mạng của bạn)', def: false }, { id: 'print', type: 'checkbox', label: 'Dùng kiểu dành cho in của trang (@media print)', def: true }, { id: 'bookmarks', type: 'checkbox', label: 'Tạo bookmark từ tiêu đề h1–h3', def: true }],
    run: async ctx => {
      const jobs = await htmlJobs(ctx.files); if (ctx.o.code.trim()) jobs.push({ name: 'trang_html', html: ctx.o.code, files: new Map(), dir: '' });
      if (!jobs.length) throw new Error('Chưa chọn file .html hoặc dán mã HTML');
      for (const [i, j] of jobs.entries()) await ctx.one(j.name, i / jobs.length, async () => { const r = await PS.htmlToPdf(j.html, Object.assign({}, ctx.o, { files: j.files, dir: j.dir })); ctx.add(j.name + '.pdf', r.bytes, 'application/pdf', `${r.pages} trang`, r.warn); });
    } },
  { g: 'Bản scan & nén', id: 'ocr', title: 'OCR tiếng Việt (bản scan)', desc: 'Đọc chữ trên trang scan rồi ghi thành lớp chữ ẩn: trang nhìn như cũ nhưng tìm, chọn, sao chép được chữ. Sau đó có thể đưa file vào "PDF → Word". Chạy ngay trên máy, khoảng vài giây đến vài chục giây mỗi trang.', accept: '.pdf', multi: true, pw: true,
    opts: [{ id: 'lang', type: 'select', label: 'Ngôn ngữ', options: [['vie+eng', 'Tiếng Việt + Anh'], ['vie', 'Tiếng Việt'], ['eng', 'Tiếng Anh']] }, { id: 'dpi', type: 'select', label: 'Độ nét khi đọc', def: '300', options: [['200', '200 dpi (nhanh)'], ['300', '300 dpi (nên dùng)'], ['400', '400 dpi (chữ nhỏ)']] }, { id: 'pages', type: 'text', label: 'Trang (trống = tất cả)', ph: '1-3,5', w: '150px' },
      { id: 'skip', type: 'checkbox', label: 'Bỏ qua trang đã có chữ', def: true }, { id: 'txt', type: 'checkbox', label: 'Xuất thêm file .txt', def: false }],
    run: ctx => ctx.each(async (f, report) => { const r = await PS.ocrPdf(f.bytes, Object.assign({}, ctx.o, { pw: ctx.pw, onProgress: (a, b) => report(a / b) })); if (!r.words && r.skipped) throw new Error('Các trang đã có sẵn chữ nên không cần OCR.'); if (!r.words) throw new Error('Không đọc được chữ nào.'); ctx.add(PS.stem(f.name) + '_ocr.pdf', r.bytes, 'application/pdf', `đọc được ${r.words} từ` + (r.skipped ? `, bỏ qua ${r.skipped} trang đã có chữ` : '')); if (ctx.o.txt) ctx.add(PS.stem(f.name) + '.txt', enc(r.text), TX); }) },
  { g: 'Bản scan & nén', id: 'compress', title: 'Nén PDF', desc: 'Giảm dung lượng bằng cách thu nhỏ và nén lại ảnh trong file. Chữ và hình vẽ giữ nguyên.', accept: '.pdf', multi: true, pw: true,
    opts: [{ id: 'max', type: 'select', label: 'Cạnh dài nhất của ảnh', def: '1600', options: [['2400', '2400 px (nét)'], ['1600', '1600 px (cân bằng)'], ['1000', '1000 px (nhỏ nhất)']] }, { id: 'quality', type: 'number', label: 'Chất lượng ảnh (%)', def: 60, min: 20, max: 95, w: '80px' }],
    run: ctx => ctx.each(async (f, report) => { const r = await PS.compressPdf(f.bytes, Object.assign({}, ctx.o, { pw: ctx.pw, onProgress: (a, b) => report(a / b) })); const p = pc(r.bytes.length, f.bytes.length); if (!p) throw new Error('File đã gọn sẵn, nén thêm không giảm được.'); ctx.add(PS.stem(f.name) + '_nen.pdf', r.bytes, 'application/pdf', `giảm ${p}%, đã nén lại ${r.images} ảnh`); }) },
  { g: 'Bản scan & nén', id: 'repair', title: 'Sửa PDF hỏng', desc: 'Dùng khi PDF báo lỗi, không mở được hoặc thiếu trang. Dựng lại cấu trúc file và cứu những trang còn đọc được. Phần dữ liệu đã mất thì không lấy lại được.', accept: '.pdf', multi: true, pw: true, opts: [],
    run: ctx => ctx.each(async f => { const out = await PS.repairPdf(f.bytes, ctx.pw), n = await PS.pdfPages(out); ctx.add(PS.stem(f.name) + '_da_sua.pdf', out, 'application/pdf', `đọc được ${n} trang`); }) },
  { g: 'Bản scan & nén', id: 'pdf2txt', title: 'PDF → Văn bản (.txt)', desc: 'Lấy toàn bộ chữ trong PDF ra file .txt. Bản scan thì chạy OCR trước.', accept: '.pdf', multi: true, pw: true, opts: [],
    run: ctx => ctx.each(async (f, report) => { const { lines } = await PS.extractLines(f.bytes, { password: ctx.pw, onProgress: (p, n) => report(p / n) }); if (!lines.length) throw new Error('PDF không có lớp chữ (bản scan?). Hãy chạy OCR trước.'); let out = '', pg = 0, bl = -1; for (const l of lines) { if (l.page !== pg) { out += (pg ? '\n\n' : '') + `--- Trang ${l.page} ---\n`; pg = l.page; } else if (l.block !== bl) out += '\n'; bl = l.block; out += l.text + '\n'; } ctx.add(PS.stem(f.name) + '.txt', enc(out), TX); }) },
];
})();

