// appvp bản cài trên máy: mỗi app một cửa sổ, mở và lưu thẳng file trên ổ đĩa.
const { app, BrowserWindow, protocol, net, ipcMain, dialog, shell, Menu, session } = require('electron');
const path = require('node:path'), fs = require('node:fs'), fsp = fs.promises;
const { pathToFileURL } = require('node:url');

const WEB = app.isPackaged ? path.join(process.resourcesPath, 'web') : path.resolve(__dirname, 'web');
const ORIGIN = 'app://appvp/', ID = 'vn.appvp.app';
const OPENS = { documents: /\.(docx|docm|dotx)$/i, spreadsheet: /\.(xlsx|xlsm|csv)$/i, presentation: /\.pptx$/i, 'pdf-studio': /\.pdf$/i };
const NAMES = { documents: 'Văn bản', spreadsheet: 'Bảng tính', presentation: 'Trình chiếu', 'pdf-studio': 'PDF' };

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, codeCache: true } }]);
if (!app.requestSingleInstanceLock()) app.quit();
app.setAppUserModelId(ID);
app.commandLine.appendSwitch('disable-component-update'); // không tự gọi ra mạng
Menu.setApplicationMenu(null);

/* ---------- file người dùng đã cho phép ---------- */
const allowed = new Set(), launch = new Map(), selfClosing = new Set();
const key = p => (process.platform === 'win32' ? path.resolve(p).toLowerCase() : path.resolve(p));
const grant = p => { allowed.add(key(p)); return p; };
const check = p => { if (typeof p !== 'string' || !allowed.has(key(p))) throw new Error('[EACCES] appvp chưa được phép dùng file này. Hãy mở file bằng lệnh Mở.'); return path.resolve(p); };
const trusted = e => { if (!e.senderFrame || !e.senderFrame.url.startsWith(ORIGIN)) throw new Error('[EACCES] Không được phép'); };
const OPS = {
  async stat(p) { const s = await fsp.stat(check(p)); return { dir: s.isDirectory(), size: s.size, created: Math.floor(s.birthtimeMs / 1000), modified: Math.floor(s.mtimeMs / 1000) }; },
  async read(p) { const b = await fsp.readFile(check(p)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); },
  /* ghi ra file tạm rồi đổi tên, để mất điện giữa chừng không làm hỏng file gốc */
  async write(p, data, { overwrite }) {
    p = check(p); if (!overwrite && fs.existsSync(p)) throw new Error('[EEXIST] Đã có file cùng tên');
    const tmp = path.join(path.dirname(p), `~appvp-${process.pid}-${Date.now()}.tmp`);
    try { await fsp.writeFile(tmp, Buffer.from(data)); await fsp.rename(tmp, p); }
    catch (e) { await fsp.rm(tmp, { force: true }).catch(() => {}); await fsp.writeFile(p, Buffer.from(data)); }
  },
  async rename(a, b) { a = check(a); if (path.dirname(path.resolve(b)) !== path.dirname(a)) throw new Error('[EACCES] Chỉ đổi tên trong cùng thư mục'); if (fs.existsSync(b)) throw new Error('[EEXIST] Đã có file cùng tên'); await fsp.rename(a, b); grant(b); },
  async trash(p) { await shell.trashItem(check(p)); },
};
ipcMain.handle('fs', async (e, op, ...a) => {
  trusted(e); if (!Object.hasOwn(OPS, op)) throw new Error('[EINVAL] Lệnh lạ');
  try { return await OPS[op](...a); } catch (x) { throw new Error(/^\[/.test(x.message) ? x.message : `[${x.code || 'EIO'}] ${{ ENOENT: 'Không tìm thấy file', EBUSY: 'File đang được chương trình khác dùng', EPERM: 'Không có quyền ghi file này', EACCES: 'Không có quyền với file này', ENOSPC: 'Ổ đĩa đã đầy' }[x.code] || x.message}`); }
});
ipcMain.handle('mo-hop', async (e, { accept = [], multiple } = {}) => {
  trusted(e); const ext = accept.filter(x => /^\.\w+$/.test(x)).map(x => x.slice(1));
  const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(e.sender), { properties: ['openFile', ...(multiple ? ['multiSelections'] : [])], filters: ext.length ? [{ name: 'File phù hợp', extensions: ext }, { name: 'Tất cả', extensions: ['*'] }] : [] });
  return r.filePaths.map(grant);
});
ipcMain.handle('luu-hop', async (e, name) => {
  trusted(e); const ext = path.extname(String(name)).slice(1);
  const r = await dialog.showSaveDialog(BrowserWindow.fromWebContents(e.sender), { defaultPath: path.join(app.getPath('documents'), path.basename(String(name))), filters: ext ? [{ name: ext.toUpperCase(), extensions: [ext] }] : [] });
  return r.canceled || !r.filePath ? null : grant(r.filePath);
});
ipcMain.handle('file-mo', e => { trusted(e); const l = launch.get(e.sender.id) || []; launch.delete(e.sender.id); return l; });
ipcMain.on('mo-app', (e, id, hash) => { trusted(e); openApp(id, { hash }); });
ipcMain.on('tu-dong', e => { trusted(e); selfClosing.add(e.sender.id); });
ipcMain.on('dong', e => { trusted(e); BrowserWindow.fromWebContents(e.sender)?.destroy(); });

/* ---------- cửa sổ ---------- */
let last = null;
function openApp(id, { hash = '', files = [] } = {}) {
  if (id && !fs.existsSync(path.join(WEB, 'apps', path.basename(id), 'index.html'))) id = '';
  id = path.basename(id || ''); const png = path.join(WEB, 'shared/icons', `${id || 'appvp'}.png`), ico = path.join(process.resourcesPath, 'icons', `${id || 'appvp'}.ico`), at = last && !last.isDestroyed() ? last.getBounds() : null;
  const w = new BrowserWindow({ width: 1280, height: 820, minWidth: 420, minHeight: 360, ...(at ? { x: at.x + 28, y: at.y + 28 } : {}), show: false, backgroundColor: '#ffffff', icon: process.platform === 'win32' && fs.existsSync(ico) ? ico : png, title: 'appvp',
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false } });
  last = w; const wc = w.webContents, wid = wc.id;
  if (process.platform === 'win32' && id) w.setAppDetails({ appId: `${ID}.${id}`, appIconPath: ico, relaunchCommand: `"${process.execPath}" --app=${id}`, relaunchDisplayName: NAMES[id] || id });
  if (files.length) launch.set(wid, files.map(grant));
  w.once('ready-to-show', () => { w.show(); });
  wc.setWindowOpenHandler(({ url }) => { outside(url); return { action: 'deny' }; });
  wc.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN)) { e.preventDefault(); outside(url); } });
  wc.on('will-prevent-unload', e => { if (dialog.showMessageBoxSync(w, { type: 'question', buttons: ['Đóng, không lưu', 'Ở lại'], defaultId: 1, cancelId: 1, message: 'Có thay đổi chưa lưu', detail: 'Đóng cửa sổ này thì phần chưa lưu sẽ mất.', noLink: true }) === 0) e.preventDefault(); });
  wc.on('before-input-event', (e, k) => { if (k.type !== 'keyDown') return; if (k.key === 'F11') w.setFullScreen(!w.isFullScreen()); if (k.key === 'F5' && !id) wc.reload(); });
  w.on('close', e => { if (selfClosing.has(wid) && !w.isDestroyed()) { e.preventDefault(); wc.send('hoi-dong'); } });
  w.on('closed', () => { selfClosing.delete(wid); launch.delete(wid); });
  w.loadURL(ORIGIN + (id ? `apps/${id}/index.html` : 'index.html') + (hash ? '#' + hash : ''));
  return w;
}
function outside(url) {
  if (url.startsWith(ORIGIN)) { const u = new URL(url), m = /^\/apps\/([^/]+)\//.exec(u.pathname); if (m) openApp(m[1], { hash: u.hash.slice(1) }); else if (/\.md$/.test(u.pathname)) shell.openPath(path.join(WEB, path.basename(u.pathname))); else openApp(u.hash.slice(1)); }
  else if (/^(https?|mailto|tel):/i.test(url)) shell.openExternal(url);
}
function start(argv, cwd) {
  const files = argv.slice(app.isPackaged ? 1 : 2).filter(a => !a.startsWith('-')).map(a => path.resolve(cwd, a)).filter(f => { try { return fs.statSync(f).isFile(); } catch { return false; } });
  const want = (argv.find(a => a.startsWith('--app=')) || '').slice(6); let any = false;
  for (const f of files) { const id = Object.keys(OPENS).find(k => OPENS[k].test(f)); if (id) { openApp(id, { files: [f] }); any = true; } }
  if (!any) openApp(want);
}
app.on('second-instance', (_, argv, cwd) => start(argv, cwd));
app.on('window-all-closed', () => app.quit());

app.whenReady().then(() => {
  protocol.handle('app', async req => {
    const u = new URL(req.url); if (u.host !== 'appvp') return new Response('', { status: 404 });
    let p; try { p = path.normalize(path.join(WEB, decodeURIComponent(u.pathname))); } catch { return new Response('', { status: 400 }); }
    if (p !== WEB && !p.startsWith(WEB + path.sep)) return new Response('', { status: 403 });
    if (p.endsWith(path.sep) || p === WEB) p = path.join(p, 'index.html');
    try { const r = await net.fetch(pathToFileURL(p).href, { headers: req.headers }); const h = new Headers(r.headers); if (/\.wasm$/.test(p)) h.set('content-type', 'application/wasm'); else if (/\.m?js$/.test(p)) h.set('content-type', 'text/javascript'); return new Response(r.body, { status: r.status, headers: h }); }
    catch { return new Response('Không có file này', { status: 404 }); }
  });
  session.defaultSession.setSpellCheckerEnabled(false); // khỏi tải từ điển từ mạng
  const ok = new Set(['clipboard-read', 'clipboard-sanitized-write', 'fullscreen', 'media', 'midi', 'pointerLock', 'persistent-storage', 'fileSystem', 'local-fonts', 'notifications', 'display-capture']);
  session.defaultSession.setPermissionRequestHandler((wc, perm, cb) => cb(wc.getURL().startsWith(ORIGIN) && ok.has(perm)));
  start(process.argv, process.cwd());
});
