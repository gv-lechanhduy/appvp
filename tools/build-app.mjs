// Đóng gói một app thành trang tĩnh chạy được cả trên web lẫn khi bấm đúp.
// Dùng: node build-app.mjs <thư mục app> <thư mục ra> [es]
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import fs from 'node:fs';
import path from 'node:path';

const [, , appDir, outDir] = process.argv;
const name = path.basename(appDir);
// Ba app dùng await ở cấp cao nhất: giữ dạng module nhưng nhúng thẳng vào trang.
const mode = ['presentation', 'whiteboard', 'pdf'].includes(name) ? 'inline' : 'iife';
process.chdir(appDir);
const require = createRequire(path.join(appDir, 'package.json'));
const vite = await import(pathToFileURL(path.join(path.dirname(require.resolve('vite/package.json')), 'dist/node/index.js')));

const single = mode === 'iife' ? { format: 'iife', inlineDynamicImports: true, entryFileNames: '[name]-[hash].js', assetFileNames: '[name]-[hash][extname]' } : { format: 'es', inlineDynamicImports: true, entryFileNames: 'app.js', assetFileNames: '[name]-[hash][extname]' };
const pdfWorker = {
  name: 'appvp-pdf-worker', enforce: 'pre',
  resolveId: id => (id === 'virtual:pdf-worker-url' ? '\0appvp-pdf-worker' : null),
  load: id => (id === '\0appvp-pdf-worker' ? "export default new URL('./pdf-worker.js', document.baseURI).href" : null),
};
await vite.build({
  root: appDir, base: './', logLevel: 'error',
  plugins: [name === 'pdf' ? pdfWorker : null, {
    // Bản mặc định của pdf.js chỉ chạy trên trình duyệt mới nhất; bản legacy kèm sẵn phần còn thiếu
    name: 'appvp-pdfjs-legacy', enforce: 'pre',
    resolveId(id, from) { const m = /^pdfjs-dist(?:\/build\/(pdf(?:\.worker)?(?:\.min)?\.mjs)(\?.*)?)?$/.exec(id); return m ? this.resolve(`pdfjs-dist/legacy/build/${m[1] || 'pdf.mjs'}${m[2] || ''}`, from, { skipSelf: true }) : null; },
  }, {
    name: 'appvp-output', enforce: 'post',
    config: () => ({ build: { outDir, emptyOutDir: true, sourcemap: false, modulePreload: false, assetsDir: '', rollupOptions: { input: path.join(appDir, 'index.html') } } }),
    writeBundle: { order: 'pre', handler() { fs.mkdirSync(path.join(outDir, 'assets'), { recursive: true }); fs.writeFileSync(path.join(outDir, 'assets/.giu-cho'), ''); } }, // vài app quét thư mục này
    configResolved(c) {
      c.worker.format = 'iife'; // worker dạng module không chạy được khi mở bằng file://
      for (const key of ['rollupOptions', 'rolldownOptions']) { const w = c.worker?.[key]; if (w) w.output = { ...(Array.isArray(w.output) ? w.output[0] : w.output), inlineDynamicImports: true, entryFileNames: '[name]-[hash].js' }; }
      for (const key of ['rollupOptions', 'rolldownOptions']) {
        const o = c.build[key]; if (!o) continue;
        const prev = Array.isArray(o.output) ? o.output[0] : o.output || {};
        const { manualChunks, advancedChunks, codeSplitting, ...rest } = prev;
        o.output = { ...rest, ...single };
      }
    },
  }],
});

if (name === 'pdf') {
  await vite.build({ root: appDir, configFile: false, publicDir: false, logLevel: 'error', resolve: { alias: { 'pdfjs-dist/build/': 'pdfjs-dist/legacy/build/' } }, build: { outDir, emptyOutDir: false, lib: { entry: path.join(appDir, 'src/pdf-worker.js'), formats: ['es'], fileName: () => 'pdf-worker.js' } } });
  // Cấu hình gốc chép dữ liệu font và OCR vào dist/ cố định
  for (const d of ['pdfjs', 'ocr']) fs.cpSync(path.join(appDir, 'dist', d), path.join(outDir, d), { recursive: true });
}

/* ---- sửa trang HTML: bỏ mã theo dõi, thay SDK đám mây bằng lớp tại máy ---- */
const file = path.join(outDir, 'index.html');
let html = fs.readFileSync(file, 'utf8');
html = html
  .replace(/<script[^>]*plausible\.io[^>]*>\s*<\/script>/g, '')
  .replace(/<script(?![^>]*\bsrc=)[^>]*>(?:(?!<\/script>)[\s\S])*plausible(?:(?!<\/script>)[\s\S])*<\/script>/g, '')
  .replace(/<!--(?:(?!-->)[\s\S])*(?:analytics|plausible)(?:(?!-->)[\s\S])*-->/gi, '')
  .replace(/<script[^>]*js\.puter\.com[^>]*>\s*<\/script>/g, '')
  .replace(/<link[^>]*(?:rel="(?:canonical|preconnect|dns-prefetch|manifest|modulepreload)")[^>]*>/g, '')
  .replace(/<meta[^>]*(?:property="og:|name="twitter:)[^>]*>/g, '')
  .replace(/<script type="application\/ld\+json">[\s\S]*?<\/script>/g, '')
  .replace(/<html/, `<html data-appvp="${name}"`);
if (mode === 'iife') html = html.replace(/<script type="module"[^>]*src="([^"]+)"[^>]*><\/script>/g, '<script defer src="$1"></script>').replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"');
else html = html.replace(/<script type="module"[^>]*src="\.\/app\.js"[^>]*><\/script>/, () => '<script type="module">' + fs.readFileSync(path.join(outDir, 'app.js'), 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--') + '</script>').replace(/<link rel="stylesheet" crossorigin/g, '<link rel="stylesheet"');
html = html.replace(/<head[^>]*>/, m => `${m}\n<script src="../../shared/puter-local.js"></script>`);
fs.writeFileSync(file, html.replace(/\n\s*\n+/g, '\n'));

/* ---- lời giới thiệu gốc nói dữ liệu nằm trên đám mây Puter: sửa cho đúng ---- */
const walk = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const say = [
  [/https:\/\/puter\.com\/embed\/apps/g, '../../shared/bang-app.html'], [/https:\/\/puter\.com\/#apps/g, '../../index.html'],
  [/\b(?:your|their) own Puter (?:cloud|account)( storage)?/g, 'this browser'], [/\byour (?:private )?Puter (?:cloud|account|drive)( storage)?/g, 'this browser'],
  [/\bPuter cloud( storage)?/g, 'this browser'], [/\b([Tt]o|[Ff]rom|[Ii]n) Puter\b(?!\.)/g, '$1 appvp'], [/\byour Puter (files|folder|storage)/g, 'your appvp $1'], [/Waiting for Puter/g, 'Opening'], [/Sign in with Puter/g, 'Open'],
];
if (mode === 'inline') fs.rmSync(path.join(outDir, 'app.js'), { force: true });
fs.rmSync(path.join(outDir, 'assets/.giu-cho'), { force: true });
try { fs.rmdirSync(path.join(outDir, 'assets')); } catch { /* app có file riêng trong đó */ }
const files = walk(outDir);
const statics = files.map(f => path.relative(outDir, f)).filter(f => /\.(png|svg|webp|jpg|ico|json|wasm|woff2?|mp3|ogg|wav)$/.test(f));
for (const f of files) if (/\.(js|html)$/.test(f)) {
  const s = fs.readFileSync(f, 'utf8'); let t = s;
  for (const [a, b] of say) t = t.replace(a, b);
  for (const p of statics) for (const q of ['"', "'", '`']) t = t.replaceAll(`${q}/${p}${q}`, `${q}./${p}${q}`);
  t = t.replace(/(['"`]{2})\+\{\}\.url/g, 'document.baseURI');
  if (t !== s) fs.writeFileSync(f, t);
}
for (const f of files) if (/(^|\/)og\/|(^|\/)guides\/|(^|\/)(sw|service-worker)\.js$|\.map$|robots\.txt$|sitemap\.xml$|manifest\.(json|webmanifest)$|og(-image)?\.(png|jpg)$/.test(f)) fs.rmSync(f, { force: true });

if (mode === 'inline') for (const f of files) if (/\.css$/.test(f)) fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/url\((["']?)\.\.\//g, 'url($1./'));

/* ---- bản đọc được khi mở bằng file:// cho các file mà app tự nạp ---- */
const mime = { js: 'text/javascript', mjs: 'text/javascript', json: 'application/json', wasm: 'application/wasm', svg: 'image/svg+xml', txt: 'text/plain' };
const main = [...html.matchAll(/<script[^>]*src="([^"]+)"/g)].map(m => path.join(outDir, m[1]));
const code = html + files.filter(f => /\.(js|mjs)$/.test(f) && fs.existsSync(f)).map(f => fs.readFileSync(f, 'utf8')).join('\n');
const classic = async f => { // file có export (worker của pdf.js): đổi sang script thường
  const tmp = path.join(outDir, '.classic');
  await vite.build({ configFile: false, publicDir: false, logLevel: 'silent', build: { outDir: tmp, emptyOutDir: true, lib: { entry: f, formats: ['iife'], name: '_w', fileName: () => 'w.js' }, rollupOptions: { output: { inlineDynamicImports: true } } } });
  const out = fs.readFileSync(path.join(tmp, 'w.js')); fs.rmSync(tmp, { recursive: true }); return out;
};
for (const f of files) {
  if (!fs.existsSync(f) || main.includes(f)) continue;
  const ext = f.split('.').pop().toLowerCase(), rel = path.relative(outDir, f).split(path.sep).join('/'), size = fs.statSync(f).size;
  if (/liberation-source|LICENSE|NOTICES|README/.test(rel)) continue;
  if (/^(html|css|png|jpg|jpeg|ico|md|webp|gif|avif|mp4)$/.test(ext) || size > 24e6) continue;
  if (!code.includes(path.basename(f)) && !/\.(json|wasm|js|mjs|gz|sf2|sf3|bcmap)$/.test(f)) continue;
  let data = fs.readFileSync(f);
  if (/^m?js$/.test(ext) && /\bexport\s*\{[^}]*\};?\s*(\/\/.*)?$/.test(data.subarray(-3000).toString())) data = await classic(f);
  fs.writeFileSync(f + '.asset.js', `__appvpAsset(${JSON.stringify(rel)},${JSON.stringify(mime[ext] || 'application/octet-stream')},"${data.toString('base64')}")`);
}
