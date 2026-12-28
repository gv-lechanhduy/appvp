const { contextBridge, ipcRenderer: ipc } = require('electron');
const closers = [];
ipc.on('hoi-dong', async () => { if (!closers.length) return ipc.send('dong'); for (const cb of closers) try { await cb(); } catch (e) { ipc.send('dong'); } });
contextBridge.exposeInMainWorld('appvpDesktop', {
  windows: process.platform === 'win32',
  fs: (op, ...args) => ipc.invoke('fs', op, ...args),
  open: o => ipc.invoke('mo-hop', o),
  save: name => ipc.invoke('luu-hop', name),
  launched: () => ipc.invoke('file-mo'),
  openApp: (id, hash) => ipc.send('mo-app', String(id), String(hash || '')),
  onClose: cb => { closers.push(cb); ipc.send('tu-dong'); },
  exit: () => ipc.send('dong'),
});
