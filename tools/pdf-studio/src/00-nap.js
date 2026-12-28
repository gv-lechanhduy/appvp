/* ===== 00-nap: nạp thư viện khi cần, để trang mở lên là dùng được ngay ===== */
window.PS = { CDN: { fonts: ['fonts/'] } };
(function () {
const loading = {};
PS.script = src => (loading[src] = loading[src] || new Promise((res, rej) => {
  const s = document.createElement('script'); s.src = src; s.onload = res;
  s.onerror = () => { delete loading[src]; s.remove(); rej(new Error('Không nạp được ' + src + '. Hãy tải lại trang.')); };
  document.head.append(s);
}));
PS.libs = () => PS.script('vendor.js');
PS.idle = fn => (window.requestIdleCallback || (f => setTimeout(f, 300)))(() => fn());
})();
