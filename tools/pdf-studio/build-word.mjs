// Dựng word.js: bộ dàn trang của app Văn bản, chạy không cần giao diện, để đổi Word sang PDF
import fs from 'node:fs'; import path from 'node:path';
const here = import.meta.dirname, outDir = path.resolve(process.argv[2]), app = path.resolve(process.argv[3] || path.join(here, '../up/src/documents'));
const vite = await import(path.join(app, 'node_modules/vite/dist/node/index.js')), fix = (await import('./fontkit-fix.mjs')).default;
fs.rmSync(path.join(outDir, 'word'), { recursive: true, force: true });
await vite.build({
  configFile: false, publicDir: false, root: app, base: './', logLevel: 'error', plugins: [fix], resolve: { alias: { 'appvp-pdf-canvas': path.join(here, 'pdf-canvas.js') } },
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.BASE_URL': '"../documents/"' }, worker: { format: 'iife', rolldownOptions: { output: { entryFileNames: 'word/[name].js' } } },
  /* word.js được nạp từ nhiều trang, nên file phụ tính theo chỗ của chính nó */
  experimental: { renderBuiltUrl: f => ({ runtime: `(globalThis.__wordBase+${JSON.stringify(f)})` }) },
  build: { outDir, emptyOutDir: false, target: 'es2022', lib: { entry: path.join(app, 'src/appvp-convert.js'), formats: ['iife'], name: '_w', fileName: () => 'word.js' }, rolldownOptions: { output: { codeSplitting: false, assetFileNames: 'word/[name][extname]', banner: 'globalThis.__wordBase=new URL(".",document.currentScript.src).href;' } } },
});
const file = path.join(outDir, 'word.js'); fs.writeFileSync(file, fs.readFileSync(file, 'utf8').replaceAll('``+{}.url', 'document.baseURI'));
for (const f of fs.readdirSync(path.join(outDir, 'word'))) if (!f.endsWith('.asset.js')) fs.writeFileSync(path.join(outDir, 'word', f + '.asset.js'), `__appvpAsset("word/${f}","text/javascript","${fs.readFileSync(path.join(outDir, 'word', f)).toString('base64')}")`);
