// Dựng app PDF: ghép và nén src/*.js, đóng gói thư viện, chép phông và dữ liệu
import fs from 'node:fs'; import path from 'node:path';
const outDir = path.resolve(process.argv[2]), here = import.meta.dirname, nm = path.join(here, 'node_modules');
const find = ['../up/src/crm/node_modules/vite', './node_modules/vite'].map(p => path.join(here, p, 'dist/node/index.js')).find(fs.existsSync);
const vite = await import(find), fix = (await import('./fontkit-fix.mjs')).default;
const lib = (entry, name) => vite.build({ configFile: false, publicDir: false, root: here, logLevel: 'error', plugins: [fix], define: { 'process.env.NODE_ENV': '"production"' }, build: { outDir, emptyOutDir: false, target: 'es2022', lib: { entry, formats: ['iife'], name: '_v', fileName: () => name }, rolldownOptions: { output: { codeSplitting: false } } } });
fs.mkdirSync(path.join(outDir, 'fonts'), { recursive: true });
/* ghép đúng thứ tự này: file sau dùng thứ file trước tạo ra */
const parts = ['00-nap.js', '01-core.js', '02-pdf.js', '03-nang-cap.js', '03b-word-heading.js', '04-ui.js', '05-custom.js', '99-chay.js'], joined = path.join(here, '.app.js');
fs.writeFileSync(joined, parts.map(f => fs.readFileSync(path.join(here, 'src', f), 'utf8')).join('\n'));
await lib(joined, 'app.js'); fs.rmSync(joined);
await lib(path.join(here, 'vendor.js'), 'vendor.js');
await lib(path.join(here, 'html-entry.js'), 'html.js');
await lib(path.join(nm, 'pdfjs-dist/legacy/build/pdf.worker.min.mjs'), 'pdf.worker.classic.js');
const copy = (a, b) => fs.copyFileSync(path.join(here, a), path.join(outDir, b));
copy('index.html', 'index.html'); copy('src/style.css', 'style.css');
copy('node_modules/pdfjs-dist/legacy/build/pdf.worker.min.mjs', 'pdf.worker.js'); copy('node_modules/@neslinesli93/qpdf-wasm/dist/qpdf.wasm', 'qpdf.wasm');
/* bản đọc được khi bấm đúp index.html (file://) */
const asset = (as, from, mime) => fs.writeFileSync(path.join(outDir, as + '.asset.js'), `__appvpAsset(${JSON.stringify(as)},${JSON.stringify(mime)},"${fs.readFileSync(path.join(outDir, from)).toString('base64')}")`);
asset('pdf.worker.js', 'pdf.worker.classic.js', 'text/javascript'); fs.rmSync(path.join(outDir, 'pdf.worker.classic.js'));
asset('qpdf.wasm', 'qpdf.wasm', 'application/wasm');
for (const f of fs.readdirSync(path.join(outDir, 'fonts'))) if (f.endsWith('.ttf')) asset('fonts/' + f, 'fonts/' + f, 'font/ttf');
