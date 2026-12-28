// Dựng office.js: bộ xuất Word, Excel, PowerPoint của app Đọc và sửa PDF, chạy không cần giao diện
import path from 'node:path';
const here = import.meta.dirname, outDir = path.resolve(process.argv[2]), app = path.resolve(process.argv[3] || path.join(here, '../up/src/pdf'));
const vite = await import(path.join(app, 'node_modules/vite/dist/node/index.js')), fix = (await import('./fontkit-fix.mjs')).default;
await vite.build({ configFile: false, publicDir: false, root: app, logLevel: 'error', plugins: [fix, { name: 'legacy', enforce: 'pre', resolveId(id, from) { return id === 'pdfjs-dist' ? this.resolve('pdfjs-dist/legacy/build/pdf.mjs', from, { skipSelf: true }) : null; } },
  /* đổi import() trong mã của app thành import thường, để cả bộ nằm gọn trong một file */
  { name: 'mot-file', enforce: 'pre', transform(code, id) {
    if (!id.startsWith(path.join(app, 'src'))) return null;
    const heads = [], out = code.replace(/\bimport\(\s*'([^']+)'\s*,?\s*\)/g, (_, from) => { heads.push(`import * as __gop${heads.length} from '${from}';`); return `Promise.resolve(__gop${heads.length - 1})`; });
    return heads.length ? heads.join('') + out : null;
  } }],
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env.BASE_URL': '"../pdf/"' },
  build: { outDir, emptyOutDir: false, target: 'es2022', lib: { entry: path.join(app, 'src/appvp-office.js'), formats: ['iife'], name: '_o', fileName: () => 'office.js' }, rolldownOptions: { output: { codeSplitting: false } } } });
