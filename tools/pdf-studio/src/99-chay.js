
/* ===== khởi động ===== */
document.getElementById('mo').onclick = () => document.getElementById('ben').classList.toggle('rong');
document.getElementById('nav').addEventListener('click', () => document.getElementById('ben').classList.remove('rong'));
PS.startUI();
/* bản cài trên máy: mở file được bấm đúp */
window.puter.ui.onLaunchedWithItems(async items => { for (const it of [].concat(items)) { const bytes = new Uint8Array(await (await it.read()).arrayBuffer()); await PS.edit(bytes, it.name, it.path); break; } });
