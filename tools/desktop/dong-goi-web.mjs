// Chép phần web vào bản cài: bỏ các bản sao .asset.js (chỉ cần khi bấm đúp index.html)
import fs from 'node:fs'; import path from 'node:path';
const src = path.resolve(import.meta.dirname, '../appvp'), out = path.join(import.meta.dirname, 'web');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync(src, out, { recursive: true, filter: f => !/\.asset\.js$|\/tools(\/|$)|\/\.git(\/|$)|\.nojekyll$/.test(f.split(path.sep).join('/')) });
