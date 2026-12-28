/*
 * appvp - lớp lưu trữ tại máy.
 * Thay cho SDK đám mây mà các app gốc dùng: cùng tên hàm, nhưng mọi dữ liệu
 * nằm trong IndexedDB của trình duyệt này. Không gửi gì ra ngoài.
 */
(function () {
  'use strict';
  if (window.puter && window.puter.__local) return;

  /* mã của ứng dụng không nạp được, hoặc hỏng ngay lúc khởi động: báo cho trang chính, hoặc nói ngay tại chỗ khi mở riêng */
  function baoHong() { if (window.parent !== window) window.parent.postMessage({ appvp: 'hong' }, '*'); else toast('Ứng dụng không mở được. Hãy tải lại trang.'); }
  var dangMo = true, taiCho = location.protocol === 'file:';
  addEventListener('load', function () { setTimeout(function () { dangMo = false; }, 2000); });
  addEventListener('error', function (e) {
    var t = e.target;
    if (t && t.tagName === 'SCRIPT') { if (document.readyState !== 'complete' && (taiCho || new URL(t.src).origin === location.origin)) baoHong(); }
    else if (dangMo && (e.error || taiCho && e.message === 'Script error.')) baoHong();
  }, true);

  var APP = document.documentElement.getAttribute('data-appvp') ||
    (location.pathname.split('/').filter(Boolean).slice(-2)[0] || 'appvp');
  var USER = { username: 'me', uuid: 'local-user', email: 'me@localhost', email_confirmed: 1, is_temp: false, taskbar_items: [] };
  var HOME = '/' + USER.username;
  var ROOT = HOME + '/AppData/' + APP;

  /* ---------- IndexedDB, có bản dự phòng trong bộ nhớ ---------- */
  var dbp = null, memory = null;
  function openDb() {
    if (dbp) return dbp;
    dbp = new Promise(function (resolve) {
      function fallback() { memory = { kv: new Map(), fs: new Map() }; warnMemory(); resolve(null); }
      var rq;
      try { rq = indexedDB.open('appvp', 1); } catch (e) { return fallback(); }
      rq.onupgradeneeded = function () {
        rq.result.createObjectStore('kv');
        rq.result.createObjectStore('fs');
      };
      rq.onsuccess = function () {
        rq.result.onversionchange = function () { rq.result.close(); dbp = null; };
        resolve(rq.result);
      };
      rq.onerror = fallback;
    });
    return dbp;
  }
  function warnMemory() {
    toast('Trình duyệt đang chặn lưu trữ: dữ liệu sẽ mất khi đóng trang. Hãy tải file về máy.');
  }
  /* fn nhận object store và trả về IDBRequest; memFn làm việc tương đương trên Map */
  function tx(store, mode, fn, memFn) {
    return openDb().then(function (db) {
      if (!db) return memFn(memory[store]);
      return new Promise(function (resolve, reject) {
        var t = db.transaction(store, mode), out;
        var r = fn(t.objectStore(store));
        if (r) r.onsuccess = function () { out = r.result; };
        t.oncomplete = function () { resolve(out); };
        t.onerror = t.onabort = function () {
          var e = t.error || new Error('Không lưu được dữ liệu');
          if (e.name === 'QuotaExceededError') { e = fail('storage_limit_reached', 'Trình duyệt đã hết dung lượng lưu trữ.'); }
          reject(e);
        };
      });
    });
  }
  function range(prefix) { return IDBKeyRange.bound(prefix, prefix + '\uffff'); }
  function getOne(store, k) { return tx(store, 'readonly', function (s) { return s.get(k); }, function (m) { return m.get(k); }); }
  function putOne(store, k, v) { return tx(store, 'readwrite', function (s) { s.put(v, k); }, function (m) { m.set(k, v); }); }
  function delOne(store, k) { return tx(store, 'readwrite', function (s) { s.delete(k); }, function (m) { m.delete(k); }); }
  function scan(store, prefix) {
    return Promise.all([
      tx(store, 'readonly', function (s) { return s.getAllKeys(range(prefix)); }, function (m) { return Array.from(m.keys()).filter(function (k) { return k.indexOf(prefix) === 0; }).sort(); }),
      tx(store, 'readonly', function (s) { return s.getAll(range(prefix)); }, function (m) { return Array.from(m.keys()).filter(function (k) { return k.indexOf(prefix) === 0; }).sort().map(function (k) { return m.get(k); }); })
    ]).then(function (r) { return r[0].map(function (k, i) { return [k, r[1][i]]; }); });
  }

  function fail(code, message) { var e = new Error(message || code); e.code = code; e.error = { code: code, message: e.message }; return e; }
  function uid() { return (crypto.randomUUID ? crypto.randomUUID() : 'x' + Date.now().toString(36) + Math.random().toString(36).slice(2)); }
  function clone(v) { return v === undefined ? null : JSON.parse(JSON.stringify(v)); }

  /* Các thao tác đọc-sửa-ghi chạy lần lượt để không ghi đè lên nhau */
  var chain = Promise.resolve();
  function serial(fn) {
    var run = function () { return navigator.locks ? navigator.locks.request('appvp:' + APP, fn) : fn(); };
    var p = chain.then(run, run); chain = p.catch(function () {}); return p;
  }

  /* ---------- kv ---------- */
  var K = APP + '\u0000';
  function live(rec) { return rec && (!rec.x || rec.x > Date.now()) ? rec : null; }
  function kvGet(key) {
    if (Array.isArray(key)) return Promise.all(key.map(kvGet));
    return getOne('kv', K + key).then(function (r) { r = live(r); return r ? clone(r.v) : null; });
  }
  function kvPut(key, value, expireAt) { return putOne('kv', K + key, { v: clone(value), x: expireAt ? expireAt * 1000 : 0 }); }
  function kvSet(key, value, expireAt) {
    if (Array.isArray(key)) return Promise.all(key.map(function (i) { return kvPut(i.key, i.value, i.expireAt); })).then(function () { return true; });
    if (key && typeof key === 'object') return kvPut(key.key, key.value, key.expireAt).then(function () { return true; });
    return kvPut(key, value, expireAt).then(function () { return true; });
  }
  function pathSet(obj, path, value, how) {
    var parts = String(path).replace(/\[(\d+)\]/g, '.$1').split('.'), o = obj;
    for (var i = 0; i < parts.length - 1; i++) { if (o[parts[i]] == null || typeof o[parts[i]] !== 'object') o[parts[i]] = {}; o = o[parts[i]]; }
    var last = parts[parts.length - 1];
    if (how === 'del') { if (Array.isArray(o)) o.splice(+last, 1); else delete o[last]; }
    else if (how === 'incr') o[last] = (Number(o[last]) || 0) + value;
    else if (how === 'add') o[last] = (Array.isArray(o[last]) ? o[last] : []).concat(value);
    else o[last] = value;
  }
  function kvEdit(key, fn) {
    return serial(function () { return kvGet(key).then(function (cur) { var next = fn(cur); return kvPut(key, next).then(function () { return clone(next); }); }); });
  }
  function kvIncr(key, by, sign) {
    if (by && typeof by === 'object') return kvEdit(key, function (c) { c = c && typeof c === 'object' ? c : {}; Object.keys(by).forEach(function (p) { pathSet(c, p, sign * by[p], 'incr'); }); return c; });
    return kvEdit(key, function (c) { return (Number(c) || 0) + sign * (by === undefined ? 1 : Number(by)); });
  }
  function kvList(a, b, c) {
    var o = {}, pattern, values = false;
    [a, b, c].forEach(function (x) { if (typeof x === 'string') pattern = x; else if (typeof x === 'boolean') values = x; else if (x && typeof x === 'object') o = x; });
    pattern = o.pattern !== undefined ? o.pattern : pattern;
    if (o.returnValues !== undefined) values = o.returnValues;
    var star = pattern ? pattern.replace(/\*$/, '') : '';
    return scan('kv', K + star).then(function (rows) {
      rows = rows.filter(function (r) { return live(r[1]); }).map(function (r) { return { key: r[0].slice(K.length), value: clone(r[1].v) }; });
      if (o.reverse) rows.reverse();
      var paged = o.limit !== undefined || o.cursor !== undefined, next;
      if (paged) {
        if (o.cursor) { var at = rows.findIndex(function (r) { return r.key === o.cursor; }); rows = rows.slice(at + 1); }
        if (o.limit && rows.length > o.limit) { rows = rows.slice(0, o.limit); next = rows[rows.length - 1].key; }
      }
      var items = values ? rows : rows.map(function (r) { return r.key; });
      return paged ? { items: items, cursor: next } : items;
    });
  }
  var kv = {
    MAX_KEY_SIZE: 1024, MAX_VALUE_SIZE: 399 * 1024,
    get: kvGet, set: kvSet, list: kvList,
    del: function (key) { return Promise.all([].concat(key).map(function (k) { return delOne('kv', K + k); })).then(function () { return true; }); },
    incr: function (k, by) { return kvIncr(k, by, 1); },
    decr: function (k, by) { return kvIncr(k, by, -1); },
    add: function (k, v) {
      return kvEdit(k, function (c) {
        if (v && typeof v === 'object' && !Array.isArray(v)) { c = c && typeof c === 'object' ? c : {}; Object.keys(v).forEach(function (p) { pathSet(c, p, v[p], 'add'); }); return c; }
        return (Array.isArray(c) ? c : []).concat(v);
      });
    },
    update: function (k, map) { return kvEdit(k, function (c) { c = c && typeof c === 'object' ? c : {}; Object.keys(map || {}).forEach(function (p) { pathSet(c, p, clone(map[p])); }); return c; }); },
    remove: function (k) { var paths = [].slice.call(arguments, 1); return kvEdit(k, function (c) { paths.forEach(function (p) { if (c) pathSet(c, p, null, 'del'); }); return c; }); },
    expire: function (k, ttl) { return kvGet(k).then(function (v) { return v === null ? false : kvPut(k, v, Date.now() / 1000 + Number(ttl)).then(function () { return true; }); }); },
    expireAt: function (k, at) { return kvGet(k).then(function (v) { return v === null ? false : kvPut(k, v, at).then(function () { return true; }); }); },
    flush: function () { return kvList().then(function (ks) { return kv.del(ks); }).then(function () { return true; }); },
    share: noShare, unshare: noShare, listShared: function () { return Promise.resolve([]); }
  };
  kv.clear = kv.flush; kv.delete = kv.del;

  /* ---------- fs ---------- */
  function norm(p) {
    p = String(p == null ? '' : p);
    if (p[0] === '~') p = HOME + p.slice(1); else if (p[0] !== '/') p = ROOT + '/' + p;
    var out = [];
    p.split('/').forEach(function (s) { if (!s || s === '.') return; if (s === '..') out.pop(); else out.push(s); });
    return '/' + out.join('/');
  }
  function base(p) { return p.slice(p.lastIndexOf('/') + 1); }
  function dirOf(p) { return p.slice(0, p.lastIndexOf('/')) || '/'; }
  function mimeOf(n) {
    var m = { pdf: 'application/pdf', json: 'application/json', txt: 'text/plain', md: 'text/markdown', html: 'text/html', csv: 'text/csv', svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', mp3: 'audio/mpeg', wav: 'audio/wav', mp4: 'video/mp4', webm: 'video/webm', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation' };
    return m[(n.split('.').pop() || '').toLowerCase()] || '';
  }
  function item(path, r) {
    var it = { id: r.id, uid: r.id, name: base(path), path: path, dirpath: dirOf(path), is_dir: !!r.d, isDirectory: !!r.d, is_shared: false, writable: true, size: r.d ? null : r.s, type: r.t || null, created: r.c, modified: r.m, accessed: r.m, last_modified: r.m, owner: { username: USER.username, uuid: USER.uuid }, thumbnail: null };
    Object.defineProperties(it, {
      read: { value: function () { return fs.read(path); } },
      write: { value: function (d) { return fs.write(path, d); } },
      rename: { value: function (n) { return fs.rename(path, n); } },
      delete: { value: function () { return fs.delete(path); } },
      metadata: { value: function () { return fs.stat(path); } },
      open: { value: function () { return Promise.resolve(); } }
    });
    return it;
  }
  function pathArg(a, key) {
    if (a && typeof a === 'object') {
      if (a.uid && !a.path && !a[key]) return scan('fs', '/').then(function (rows) { var f = rows.find(function (r) { return r[1].id === a.uid; }); if (!f) throw missing(a.uid); return f[0]; });
      a = a[key] || a.path;
    }
    return Promise.resolve(norm(a));
  }
  function missing(p) { return fail('subject_does_not_exist', 'Không tìm thấy: ' + p); }
  function need(p) {
    if (p === '/' || p === HOME || p === ROOT) return Promise.resolve({ id: p, d: 1, c: 0, m: 0 });
    return getOne('fs', p).then(function (r) { if (!r) throw missing(p); return r; });
  }
  function ensureDir(p) {
    if (p === '/' || p === HOME) return Promise.resolve();
    return getOne('fs', p).then(function (r) {
      if (r) { if (!r.d) throw fail('dest_is_not_a_directory'); return; }
      return ensureDir(dirOf(p)).then(function () { var n = Math.floor(Date.now() / 1000); return putOne('fs', p, { id: uid(), d: 1, c: n, m: n }); });
    });
  }
  function freeName(p) {
    return getOne('fs', p).then(function (r) {
      if (!r) return p;
      var n = base(p), dot = n.lastIndexOf('.'), stem = dot > 0 ? n.slice(0, dot) : n, ext = dot > 0 ? n.slice(dot) : '';
      return (function next(i) { var q = dirOf(p) + '/' + stem + ' (' + i + ')' + ext; return getOne('fs', q).then(function (x) { return x ? next(i + 1) : q; }); })(1);
    });
  }
  function toBlob(d, name) {
    if (d instanceof Blob) return d.type ? d : new Blob([d], { type: mimeOf(name) });
    if (d == null) d = '';
    if (typeof d === 'object' && !(d instanceof ArrayBuffer) && !ArrayBuffer.isView(d)) d = JSON.stringify(d);
    return new Blob([d], { type: mimeOf(name) });
  }
  function writeOne(p, data, o) {
    o = o || {};
    var parent = dirOf(p);
    var parentOk = o.createMissingParents || o.createMissingAncestors || parent.indexOf(ROOT) === 0 && parent === ROOT
      ? ensureDir(parent) : need(parent).catch(function () { throw fail('dest_does_not_exist', 'Chưa có thư mục ' + parent); });
    return parentOk.then(function () { return o.dedupeName ? freeName(p) : p; }).then(function (path) {
      return getOne('fs', path).then(function (old) {
        if (old && old.d) throw fail('dest_is_directory');
        if (old && o.overwrite === false) throw fail('item_with_same_name_exists', 'Đã có file cùng tên: ' + base(path));
        var b = toBlob(data, path), now = Math.floor(Date.now() / 1000);
        /* Lưu ArrayBuffer thay vì Blob: Safari cũ không cất được Blob trong IndexedDB */
        return b.arrayBuffer().then(function (buf) {
          var rec = { id: old ? old.id : uid(), b: buf, t: b.type, s: buf.byteLength, c: old ? old.c : now, m: now };
          return putOne('fs', path, rec).then(function () { return item(path, rec); });
        });
      });
    });
  }
  function under(p) { return scan('fs', p === '/' ? '/' : p + '/'); }
  function relocate(from, to, keep) {
    return need(from).then(function (rec) {
      return under(from).then(function (rows) {
        rows.push([from, rec]);
        return Promise.all(rows.map(function (r) {
          var n = Object.assign({}, r[1]); if (keep) n.id = uid();
          return putOne('fs', to + r[0].slice(from.length), n).then(function () { return keep ? null : delOne('fs', r[0]); });
        })).then(function () { return item(to, rec); });
      });
    });
  }
  function transfer(keep) {
    return function (src, dst, o) {
      if (src && typeof src === 'object') { o = src; dst = src.destination; src = src.source; }
      o = o || {}; var from = norm(src), to = norm(dst);
      return getOne('fs', to).then(function (d) {
        if ((d && d.d) || to === HOME || to === ROOT) to = to + '/' + (o.newName || base(from));
        else if (o.newName) to = dirOf(to) + '/' + o.newName;
        return (o.createMissingParents ? ensureDir(dirOf(to)) : Promise.resolve()).then(function () { return getOne('fs', to); });
      }).then(function (hit) {
        if (hit && !o.overwrite) { if (o.dedupeName) return freeName(to); throw fail('item_with_same_name_exists', 'Đã có file cùng tên'); }
        return to;
      }).then(function (t) { return relocate(from, t, keep); });
    };
  }
  var readUrls = {};
  var fs = {
    FSItem: function () {},
    write: function (path, data, o) {
      if (path instanceof File) return writeOne(norm(path.name), path, data);
      if (path && typeof path === 'object' && !(path instanceof Blob) && path.path && data === undefined) { o = path; data = path.data; path = path.path; }
      else if (path && path.path) path = path.path;
      return writeOne(norm(path), data, o);
    },
    upload: function (items, dir, o) {
      var list = items instanceof Blob ? [items] : Array.from(items), d = norm(dir || '');
      return Promise.all(list.map(function (f) { return writeOne(d + '/' + (f.name || 'file'), f, Object.assign({ createMissingParents: true, dedupeName: true }, o)); })).then(function (r) { return r.length === 1 ? r[0] : r; });
    },
    read: function (a, o) {
      o = o || (a && typeof a === 'object' ? a : {});
      return pathArg(a, 'path').then(function (p) {
        return need(p).then(function (r) {
          if (r.d) throw fail('subject_is_directory');
          var b = r.b, from = o.offset || 0;
          if (from || o.byte_count) b = b.slice(from, o.byte_count ? from + o.byte_count : undefined);
          return new Blob([b], { type: r.t });
        });
      });
    },
    stat: function (a) {
      return pathArg(a, 'path').then(function (p) {
        return need(p).then(function (r) {
          if (!r.d) return item(p, r);
          return under(p).then(function (rows) { var it = item(p, r); it.size = rows.reduce(function (n, x) { return n + (x[1].s || 0); }, 0); it.is_empty = !rows.length; return it; });
        });
      });
    },
    readdir: function (a, o) {
      o = o || (a && typeof a === 'object' ? a : {});
      return pathArg(a, 'path').then(function (p) {
        return need(p).then(function (r) {
          if (!r.d) throw fail('readdir_of_non_directory');
          return under(p).then(function (rows) {
            var cut = (p === '/' ? 1 : p.length + 1);
            var list = rows.filter(function (x) { return o.recursive || x[0].indexOf('/', cut) < 0; }).map(function (x) { return item(x[0], x[1]); });
            var by = o.sortBy || o.sort_by;
            if (by) { list.sort(function (x, y) { return x[by] > y[by] ? 1 : x[by] < y[by] ? -1 : 0; }); if (/desc/i.test(o.sortOrder || o.sort_order || '')) list.reverse(); }
            if (o.limit === undefined && o.cursor === undefined) return list;
            var at = Number(o.cursor || o.offset || 0), end = at + (o.limit || list.length), page = list.slice(at, end), more = end < list.length ? String(end) : undefined;
            /* Trang kết quả vừa duyệt được như mảng, vừa có .items/.entries và con trỏ */
            page.items = page.slice(); page.cursor = more; page.nextCursor = more;
            return page;
          });
        });
      });
    },
    mkdir: function (path, o) {
      if (path && typeof path === 'object') { o = path; path = path.path; } o = o || {};
      var p = norm(path);
      return getOne('fs', p).then(function (hit) {
        if (hit && o.dedupeName) return freeName(p).then(function (q) { return ensureDir(q).then(function () { return fs.stat(q); }); });
        if (hit) { if (o.overwrite || o.createMissingParents) return item(p, hit); throw fail('item_with_same_name_exists', 'Đã có thư mục cùng tên'); }
        return ensureDir(p).then(function () { return fs.stat(p); });
      });
    },
    delete: function (paths) {
      var list = Array.isArray(paths) ? paths : [paths && paths.paths ? paths.paths : paths];
      return Promise.all([].concat.apply([], list).map(function (x) {
        return pathArg(x, 'path').then(function (p) { return need(p).then(function () { return under(p); }).then(function (rows) { return Promise.all(rows.map(function (r) { return delOne('fs', r[0]); }).concat(delOne('fs', p))); }); });
      })).then(function () { return {}; });
    },
    rename: function (a, n) {
      if (a && typeof a === 'object' && !n) n = a.newName;
      return pathArg(a, 'path').then(function (p) {
        var to = dirOf(p) + '/' + base(String(n)); if (to === p) return fs.stat(p);
        return getOne('fs', to).then(function (hit) { if (hit) throw fail('item_with_same_name_exists', 'Đã có file cùng tên'); return relocate(p, to, false); });
      });
    },
    move: transfer(false), copy: transfer(true),
    space: function () { return (navigator.storage && navigator.storage.estimate ? navigator.storage.estimate() : Promise.resolve({})).then(function (e) { return { capacity: e.quota || 1e9, used: e.usage || 0 }; }); },
    getReadURL: function (a) { return pathArg(a, 'path').then(function (p) { return fs.read(p).then(function (b) { if (readUrls[p]) URL.revokeObjectURL(readUrls[p]); return (readUrls[p] = URL.createObjectURL(b)); }); }); },
    revokeReadURL: function () { return Promise.resolve(); },
    share: noShare, unshare: noShare, getShareLink: noShare,
    getShares: function () { return Promise.resolve([]); }, listShared: function () { return Promise.resolve([]); }
  };
  fs.sign = noShare;

  /* ---------- bản cài trên máy: đọc, ghi thẳng file trên ổ đĩa ----------
   * File người dùng mở nằm ở đường dẫn /may/C:/… ; chương trình chính chỉ cho đụng tới
   * những file người dùng đã tự mở hoặc chọn nơi lưu. */
  var DESK = window.appvpDesktop || (function () { try { return window.parent !== window && window.parent.appvpDesktop; } catch (e) { return null; } })() || null;
  var DISK = '/may/', local_ = {};
  function onDisk(p) { return DESK && p.indexOf(DISK) === 0; }
  function toDisk(p) { return DESK.windows ? p.slice(DISK.length) : p.slice(DISK.length - 1); }
  function fromDisk(p) { p = p.replace(/\\/g, '/'); return DISK + p.replace(/^\//, ''); }
  function diskErr(e) { var m = /\[(\w+)\]\s*(.*)$/.exec(e && e.message || ''); throw fail(m && m[1] === 'ENOENT' ? 'subject_does_not_exist' : m && m[1] === 'EEXIST' ? 'item_with_same_name_exists' : 'forbidden', m ? m[2] : String(e && e.message || e)); }
  function diskItem(p, r) { return item(p, { id: 'may:' + p, d: r.dir ? 1 : 0, s: r.size, t: mimeOf(p), c: r.created, m: r.modified }); }
  if (DESK) {
    Object.keys(fs).forEach(function (k) { local_[k] = fs[k]; });
    var first = function (a) { return norm(a && typeof a === 'object' ? a.path || a.source || '' : a); };
    var diskStat = function (p) { return DESK.fs('stat', toDisk(p)).then(function (r) { return diskItem(p, r); }, diskErr); };
    var hook = function (name, fn) { fs[name] = function (a) { var uidPath = a && typeof a === 'object' && !a.path && /^may:/.test(a.uid || '') ? a.uid.slice(4) : null, p = uidPath || (a instanceof Blob ? '' : first(a)); return onDisk(p) ? fn.apply(null, [p].concat([].slice.call(arguments, 1))) : local_[name].apply(fs, arguments); }; };
    hook('stat', diskStat);
    hook('read', function (p, o) { return DESK.fs('read', toDisk(p)).then(function (b) { o = o || {}; var from = o.offset || 0; if (from || o.byte_count) b = b.slice(from, o.byte_count ? from + o.byte_count : undefined); return new Blob([b], { type: mimeOf(p) }); }, diskErr); });
    hook('write', function (p, data, o) { return toBlob(data, p).arrayBuffer().then(function (b) { return DESK.fs('write', toDisk(p), b, { overwrite: !(o && o.overwrite === false) }); }).then(function () { return diskStat(p); }, diskErr); });
    hook('readdir', function () { return Promise.resolve([]); });
    hook('mkdir', function (p) { return Promise.reject(fail('forbidden', 'Không tạo được thư mục ' + p)); });
    hook('delete', function (p) { return DESK.fs('trash', toDisk(p)).then(function () { return {}; }, diskErr); });
    hook('rename', function (p, n) { var to = dirOf(p) + '/' + base(String(n)); return DESK.fs('rename', toDisk(p), toDisk(to)).then(function () { return diskStat(to); }, diskErr); });
    hook('getReadURL', function (p) { return fs.read(p).then(function (b) { return URL.createObjectURL(b); }); });
    ['copy', 'move'].forEach(function (k) { hook(k, function (p, dst, o) { return fs.read(p).then(function (b) { var to = norm(dst); return local_.write(to + (/\.[a-z0-9]+$/i.test(to) ? '' : '/' + (o && o.newName || base(p))), b, { createMissingParents: true }); }); }); });
  }

  /* ---------- phần chỉ có khi trực tuyến ---------- */
  function off(what) { return function () { return Promise.reject(fail('not_available_locally', what + ' is not available in appvp (this copy runs entirely in your browser).')); }; }
  function noShare() { return off('Online sharing')(); }
  function group(what, known) { return new Proxy(known || {}, { get: function (t, k) { return k in t ? t[k] : typeof k === 'symbol' || k === 'then' ? undefined : off(what); } }); }

  /* ---------- giao diện nhỏ: chọn file, lưu file, thông báo ---------- */
  function el(tag, css, text) { var e = document.createElement(tag); if (css) e.style.cssText = css; if (text != null) e.textContent = text; return e; }
  function toast(msg) {
    var go = function () { var t = el('div', 'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:2147483647;background:#1d2b36;color:#fff;padding:10px 16px;border-radius:8px;font:14px/1.4 system-ui,sans-serif;max-width:90vw', msg); t.setAttribute('role', 'status'); document.body.append(t); setTimeout(function () { t.remove(); }, 5000); };
    document.body ? go() : addEventListener('DOMContentLoaded', go);
  }
  function dialog(title, build) {
    return new Promise(function (resolve, reject) {
      var d = el('dialog', 'border:0;border-radius:12px;padding:20px;width:min(460px,92vw);max-height:80vh;font:15px/1.5 system-ui,sans-serif;color:#1d2b36;background:#fff;box-shadow:0 20px 60px rgba(0,0,0,.35)');
      d.append(el('h2', 'margin:0 0 12px;font-size:18px;font-weight:650', title));
      var done = function (v) { d.close(); d.remove(); resolve(v); };
      var cancel = function () { d.close(); d.remove(); reject(fail('cancelled', 'Đã hủy')); };
      build(d, done, cancel);
      d.addEventListener('cancel', function (e) { e.preventDefault(); cancel(); });
      ['keydown', 'keyup', 'keypress'].forEach(function (ev) { d.addEventListener(ev, function (e) { e.stopPropagation(); }); });
      document.body.append(d); d.showModal();
    });
  }
  var BTN = 'font:inherit;padding:8px 14px;border-radius:8px;cursor:pointer;border:1px solid #b9c4cc;background:#fff;color:#1d2b36;';
  var PRI = BTN + 'background:#14567a;border-color:#14567a;color:#fff;';
  function exts(o) {
    var a = (o && (o.accept || (o.types && [].concat.apply([], o.types.map(function (t) { return typeof t === 'string' ? [t] : [].concat.apply([], Object.values(t.accept || {})); }))))) || '';
    return Array.isArray(a) ? a : String(a).split(',').map(function (s) { return s.trim(); }).filter(Boolean);
  }
  function fits(name, list) { return !list.length || list.some(function (x) { return x === '*' || x === '*/*' || (x[0] === '.' ? name.toLowerCase().slice(-x.length) === x.toLowerCase() : x.slice(-2) === '/*' ? mimeOf(name).indexOf(x.slice(0, -1)) === 0 : mimeOf(name) === x); }); }
  function openPicker(o) {
    o = o || {}; var acc = exts(o), many = !!(o.multiple || o.allowMultiple);
    return scan('fs', HOME + '/').then(function (rows) {
      rows = rows.filter(function (r) { return !r[1].d && fits(r[0], acc) && !/\/AppData\/.*\.(json|js)$/.test(r[0]); }).sort(function (a, b) { return b[1].m - a[1].m; }).slice(0, 200);
      return dialog('Mở file', function (d, done, cancel) {
        var inp = el('input'); inp.type = 'file'; inp.accept = acc.join(','); inp.multiple = many; inp.hidden = true;
        inp.onchange = function () { Promise.all(Array.from(inp.files).map(function (f) { return writeOne(HOME + '/Documents/' + f.name, f, { createMissingParents: true, dedupeName: true }); })).then(function (r) { if (r.length) done(many ? r : r[0]); }); };
        var pick = el('button', PRI, 'Chọn file từ máy'); pick.onclick = function () { inp.click(); };
        d.append(inp, pick);
        if (rows.length) {
          d.append(el('p', 'margin:16px 0 6px;color:#52616b', 'Hoặc file đã lưu trong appvp'));
          var box = el('div', 'max-height:40vh;overflow:auto;border:1px solid #d5dde2;border-radius:8px');
          rows.forEach(function (r) { var b = el('button', 'display:block;width:100%;text-align:left;border:0;border-bottom:1px solid #eef2f4;background:none;padding:9px 12px;font:inherit;color:inherit;cursor:pointer', base(r[0])); b.onclick = function () { var it = item(r[0], r[1]); done(many ? [it] : it); }; box.append(b); });
          d.append(box);
        }
        var foot = el('div', 'margin-top:16px;text-align:right'), c = el('button', BTN, 'Hủy'); c.onclick = cancel; foot.append(c); d.append(foot);
      });
    });
  }
  function savePicker(content, name) {
    return dialog('Lưu file', function (d, done, cancel) {
      var inp = el('input', 'width:100%;box-sizing:border-box;font:inherit;padding:9px 11px;border:1px solid #b9c4cc;border-radius:8px;color:inherit;background:#fff'); inp.value = name || 'khong-ten'; inp.setAttribute('aria-label', 'Tên file');
      var foot = el('div', 'margin-top:16px;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap');
      var c = el('button', BTN, 'Hủy'), down = el('button', BTN, 'Tải về máy'), ok = el('button', PRI, 'Lưu trong appvp');
      var ask = el('p', 'margin:14px 0 0;outline:0'); ask.tabIndex = -1; ask.setAttribute('role', 'alert');
      var note = function (t) { ask.textContent = t; };
      var broke = function (e) { note({ storage_limit_reached: 'Trình duyệt đã hết dung lượng lưu trữ. Hãy xóa bớt file đã lưu rồi thử lại.', dest_is_directory: 'Đã có thư mục cùng tên. Hãy đặt tên khác.' }[e && e.code] || 'Không lưu được file. Hãy thử lại hoặc bấm Tải về máy.'); console.error(e); };
      /* trùng tên thì hỏi, không lặng lẽ ghi đè file cũ */
      var save = function (then, lost) {
        var path = HOME + '/Documents/' + (base(inp.value.trim()) || 'khong-ten');
        var put = function (o) { return writeOne(path, content, Object.assign({ createMissingParents: true }, o)).then(then).catch(lost || broke); };
        getOne('fs', path).then(function (old) {
          if (!old) return put({ overwrite: false });
          if (old.d) return note('Đã có thư mục tên “' + base(path) + '”. Hãy đặt tên khác.');
          note('Đã có file “' + base(path) + '”. Ghi đè thì nội dung cũ mất hẳn.');
          var both = el('button', PRI, 'Giữ cả hai'), over = el('button', BTN, 'Ghi đè');
          both.onclick = function () { put({ dedupeName: true }); }; over.onclick = function () { put({ overwrite: true }); };
          /* nút mới hiện đúng chỗ vừa bấm: khóa một lúc để lần bấm thứ hai không thành lựa chọn */
          var lock = function (on) { [c, over, both].forEach(function (b) { b.disabled = on; b.style.opacity = on ? '.5' : ''; }); };
          lock(true); setTimeout(lock, 700, false);
          foot.replaceChildren(c, over, both); ask.focus();
          inp.oninput = function () { inp.oninput = null; ask.textContent = ''; foot.replaceChildren(c, down, ok); };
        }).catch(lost || broke);
      };
      c.onclick = cancel;
      ok.onclick = function () { save(done); };
      var give = function (b, n) { var a = el('a'); a.href = URL.createObjectURL(b); a.download = n; a.click(); setTimeout(function () { URL.revokeObjectURL(a.href); }, 10000); };
      down.onclick = function () {
        save(function (it) { return it.read().then(function (b) { give(b, it.name); done(it); }); }, function (e) {
          var n = base(inp.value.trim()) || 'khong-ten'; give(toBlob(content, n), n); broke(e); note('Chưa lưu được trong appvp, nhưng file đã tải về máy.');
        });
      };
      inp.onkeydown = function (e) { if (e.key === 'Enter' && ok.isConnected) ok.onclick(); };
      foot.append(c, down, ok); d.append(inp, ask, foot); setTimeout(function () { inp.select(); });
    });
  }

  function b64(o) { return btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_'); }
  var noop = function () {};
  if (DESK) {
    openPicker = function (o) { o = o || {}; var many = !!(o.multiple || o.allowMultiple); return DESK.open({ accept: exts(o), multiple: many }).then(function (list) { if (!list.length) throw fail('cancelled', 'Đã hủy'); return Promise.all(list.map(function (p) { return fs.stat(fromDisk(p)); })); }).then(function (r) { return many ? r : r[0]; }); };
    savePicker = function (content, name) { return DESK.save(name || 'khong-ten').then(function (p) { if (!p) throw fail('cancelled', 'Đã hủy'); return fs.write(fromDisk(p), content); }); };
  }
  function launched(cb) { if (!DESK || window.parent !== window) return; DESK.launched().then(function (list) { if (list.length) Promise.all(list.map(function (p) { return fs.stat(fromDisk(p)); })).then(function (items) { cb(items); }).catch(function (e) { toast('Không mở được file: ' + e.message); }); }); }
  var ui = new Proxy({
    showOpenFilePicker: openPicker, showSaveFilePicker: savePicker,
    showDirectoryPicker: function () { return ensureDir(HOME + '/Documents').then(function () { return fs.stat(HOME + '/Documents'); }); },
    alert: function (m) { window.alert(m); return Promise.resolve(true); },
    prompt: function (m, d) { return Promise.resolve(window.prompt(m, d)); },
    setWindowTitle: function (t) { document.title = t; return Promise.resolve(); }, launchApp: function (n) { if (DESK) DESK.openApp(String((n && n.name) || n)); return Promise.resolve(); },
    wasLaunchedWithItems: function () { return false; },
    onLaunchedWithItems: launched, onItemsOpened: noop, onWindowClose: function (cb) { if (DESK && window.parent === window) DESK.onClose(cb); },
    parentApp: function () { return null; }, contextMenu: noop,
    notify: function (o) { toast((o && (o.title || o.text)) || ''); }
  }, { get: function (t, k) { return k in t ? t[k] : typeof k === 'symbol' || k === 'then' ? undefined : function () { return Promise.resolve(); }; } });

  window.puter = {
    __local: true, env: DESK && window.parent === window && APP !== 'appvp' ? 'app' : 'web', appID: 'app-local-' + APP, appName: APP, appInstanceID: null,
    APIOrigin: 'https://local.invalid', authToken: b64({ alg: 'none' }) + '.' + b64({ type: 'app-under-user', user_uid: USER.uuid, app_uid: 'app-local-' + APP }) + '.local',
    auth: {
      isSignedIn: function () { return true; },
      signIn: function () { return Promise.resolve({ success: true, username: USER.username, token: window.puter.authToken }); },
      signOut: function () { return Promise.resolve(); },
      getUser: function () { return Promise.resolve(Object.assign({}, USER)); }, whoami: function () { return Promise.resolve(Object.assign({}, USER)); },
      getProfilePicture: function () { return Promise.resolve(null); },
      getMonthlyUsage: off('Usage')
    },
    getUser: function () { return Promise.resolve(Object.assign({}, USER)); },
    onAuth: null, setAuthToken: noop,
    kv: kv, fs: fs, ui: ui,
    perms: { request: function () { return Promise.resolve(false); }, check: function () { return Promise.resolve(false); } },
    workers: group('Online sharing', { list: function () { return Promise.resolve([]); }, get: function () { return Promise.resolve(null); } }),
    events: { onLocal: function () { var sub = { unsubscribe: noop, off: noop, close: noop }; return Object.assign(Promise.resolve(sub), sub); }, onPersistent: noShare, onSchedule: noShare, list: function () { return Promise.resolve([]); }, unsubscribe: noop, off: noop },
    ai: undefined /* app nào thấy thiếu thì tự ẩn trợ lý trò chuyện */, email: group('Email', { list: function () { return Promise.resolve([]); } }), peer: group('Live collaboration'), hosting: group('Online publishing', { list: function () { return Promise.resolve([]); } }),
    net: { fetch: function (u, o) { return fetch(u, o); } }, drivers: { call: off('This feature') }, apps: group('Puter apps'),
    path: { join: function () { return [].slice.call(arguments).join('/').replace(/\/+/g, '/'); }, basename: base, dirname: dirOf },
    print: function () { document.body.append([].join.call(arguments, ' ')); },
    randName: function () { return 'file-' + Date.now().toString(36); }, exit: function () { DESK ? DESK.exit() : history.length > 1 ? history.back() : noop(); }
  };

  /* Báo cho trang chính biết app này đã có thao tác, để hỏi lại trước khi đóng */
  if (window.parent !== window) {
    var told = function (e) { if (e.isTrusted && (e.type === 'input' || (e.key && e.key.length === 1))) { parent.postMessage({ appvp: 'sua' }, '*'); removeEventListener('input', told, true); removeEventListener('keydown', told, true); } };
    addEventListener('input', told, true); addEventListener('keydown', told, true);
  }

  /* Bảng trợ lý trò chuyện của ba app sau mặc định mở sẵn: đóng lại vì ở đây không dùng được */
  try { [['p3d:assistant-dock', '{"open":false}']].forEach(function (x) { if (localStorage.getItem(x[0]) === null) localStorage.setItem(x[0], x[1]); }); } catch (e) { /* bỏ qua */ }

  /* Liên kết sang trang của Puter: mở app tương ứng trong bộ này, còn lại mở trang giấy phép */
  var ALIAS = { as: 'audio-studio', bd: 'building-design', captable: 'cap-table', apic: 'api-client', help: 'help-desk', ms: 'music-studio', ps: 'photo-studio', sign: 'signatures', tt: 'time-tracking', ves: 'vector-studio', vs: 'video-studio', docs: '', developer: '', js: '', builder: '', apps: '', email: '', meetings: '', teamchat: '' };
  var SITE = APP === 'appvp' ? './' : '../../';
  function local(u) {
    var x; try { x = new URL(u, location.href); } catch (e) { return null; }
    if (/(^|\.)puter\.com$/.test(x.hostname)) { var n = x.hostname === 'puter.com' || x.hostname === 'www.puter.com' ? '' : x.hostname.split('.')[0]; var id = n in ALIAS ? ALIAS[n] : n; return new URL(id ? SITE + 'apps/' + id + '/index.html' : SITE + (x.hash === '#apps' ? 'index.html' : 'GIAY-PHEP.md'), location.href).href; }
    if (x.hostname === 'github.com' && /^\/HeyPuter\//i.test(x.pathname)) return new URL(SITE + 'GIAY-PHEP.md', location.href).href;
    return null;
  }
  addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href]'), to = a && local(a.href); if (to) a.href = to; }, true);
  var realOpen = window.open; window.open = function (u, t, f) { return realOpen.call(window, (u && local(u)) || u, t, f); };

  /* Bản gốc cài service worker để chạy ngoại tuyến; ở đây không cần, và nó dễ giữ bản cũ */
  try { if (navigator.serviceWorker) navigator.serviceWorker.register = function () { return new Promise(noop); }; } catch (e) { /* bỏ qua */ }

  /* ---------- mở trực tiếp bằng file:// ----------
   * Trình duyệt không cho fetch() hay Worker đọc file cạnh trang khi mở bằng
   * cách bấm đúp. Lúc đóng gói, mỗi file như vậy có thêm bản "<tên>.asset.js"
   * tự nạp bằng thẻ script; đoạn dưới dùng bản đó. */
  if (location.protocol === 'file:') {
    var packs = {}, waiting = {};
    window.__appvpAsset = function (key, mime, data) { packs[key] = [mime, data]; };
    var here = location.href.replace(/[^/]*([?#].*)?$/, '');
    var load = function (url) {
      var full = new URL(url, here).href.replace(/[?#].*$/, '');
      /* khóa tính từ thư mục của app chứa file, để app này dùng được file của app bên cạnh */
      var at = /\/apps\/[^/]+\/(.+)$/.exec(full);
      if (!at || full.indexOf(new URL('../../', here).href) !== 0) return Promise.reject(new TypeError('Không đọc được ' + url));
      var key = decodeURIComponent(at[1]);
      return (waiting[full] = waiting[full] || new Promise(function (res, rej) {
        var s = document.createElement('script'); s.src = full + '.asset.js';
        s.onload = function () { var p = packs[key]; if (!p) return rej(new TypeError('Không đọc được ' + url)); var bin = atob(p[1]), u = new Uint8Array(bin.length); for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i); delete packs[key]; s.remove(); res(new Blob([u], { type: p[0] })); };
        s.onerror = function () { s.remove(); rej(new TypeError('Không đọc được ' + url)); };
        document.head.append(s);
      }));
    };
    var realFetch = window.fetch.bind(window);
    window.fetch = function (input, init) {
      var u = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      var abs; try { abs = new URL(u, here).href; } catch (e) { return realFetch(input, init); }
      if (abs.indexOf('file:') !== 0) return realFetch(input, init);
      return load(abs).then(function (b) { return new Response(b, { status: 200, headers: { 'Content-Type': b.type, 'Content-Length': String(b.size) } }); });
    };
    /* Chạy bên trong Worker: xin trang chính đọc hộ các file nằm cạnh trang */
    var workerPrelude = function (baseUrl) {
      var n = 0, wait = {}, real = self.fetch && self.fetch.bind(self);
      self.addEventListener('message', function (ev) {
        var g = ev.data && ev.data.__appvpGot; if (!g) return;
        ev.stopImmediatePropagation(); var w = wait[g.id]; delete wait[g.id];
        g.error ? w[1](new TypeError(g.error)) : w[0](new Response(g.buf, { status: 200, headers: { 'Content-Type': g.type } }));
      });
      self.fetch = function (input, init) {
        var u = new URL(typeof input === 'string' ? input : input.url || input.href, baseUrl).href;
        if (u.indexOf('file:') !== 0) return real(u, init);
        return new Promise(function (res, rej) { wait[++n] = [res, rej]; self.postMessage({ __appvpNeed: { id: n, url: u } }); });
      };
    }.toString();
    var RealWorker = window.Worker;
    window.Worker = function (url, opts) {
      var abs = String(new URL(String(url), here));
      opts = opts && opts.name ? { name: opts.name } : undefined;   // worker dạng module bị chặn ở file://
      if (abs.indexOf('file:') !== 0 && abs.indexOf('blob:') !== 0) return new RealWorker(url, opts);
      if (abs.indexOf('blob:') === 0 && !(arguments[1] && arguments[1].type === 'module')) return new RealWorker(url, opts);
      var bus = new EventTarget(), inner = null, queue = [], dead = false;
      /* pdf.js đòi đúng kiểu Worker nên mượn prototype, còn các ô sự kiện là của riêng bus */
      Object.setPrototypeOf(bus, RealWorker.prototype);
      ['onmessage', 'onmessageerror', 'onerror'].forEach(function (k) { Object.defineProperty(bus, k, { value: null, writable: true }); });
      var relay = function (ev) { var e2 = ev.type === 'error' ? new ErrorEvent('error', { message: ev.message }) : new MessageEvent(ev.type, { data: ev.data, ports: ev.ports }); bus.dispatchEvent(e2); if (typeof bus['on' + ev.type] === 'function') bus['on' + ev.type](e2); };
      /* pdf.js bọc worker trong blob chứa một câu import(): lấy ra đúng file thật */
      var real = abs.indexOf('blob:') ? Promise.resolve(abs) : realFetch(abs).then(function (r) { return r.text(); }).then(function (t) { var m = /^\s*(?:await )?import\(?\s*["'](file:[^"']+)["']/.exec(t); return m ? m[1] : abs; });
      real.then(function (found) { abs = found;
      var need = /\/ocr\/worker\.min\.js$/.test(abs) ? new URL('core/tesseract-core-simd-lstm.wasm.js', abs).href : '';
      return Promise.all([abs.indexOf('blob:') ? load(abs) : realFetch(abs).then(function (r) { return r.blob(); }), need ? load(need) : null]); }).then(function (bs) {
        return Promise.all(bs.map(function (b) { return b ? b.text() : ''; }));
      }).then(function (t) {
        t = t.map(function (x) { return x.replace(/\b(?:self\.|globalThis\.)?location\.href\b|\bimport\.meta\.url\b/g, JSON.stringify(abs)); });
        if (dead) return;
        var src = '(' + workerPrelude + ')(' + JSON.stringify(abs) + ');\n' + (t[1] ? 'self.importScripts=function(){(0,eval)(' + JSON.stringify(t[1]) + ')};\n' : '') + t[0];
        inner = new RealWorker(URL.createObjectURL(new Blob([src], { type: 'text/javascript' })), opts);
        inner.addEventListener('message', function (ev) {
          var q = ev.data && ev.data.__appvpNeed; if (!q) return;
          ev.stopImmediatePropagation();
          load(q.url).then(function (blob) { return blob.arrayBuffer().then(function (buf) { inner.postMessage({ __appvpGot: { id: q.id, type: blob.type, buf: buf } }, [buf]); }); })
            .catch(function (e) { inner.postMessage({ __appvpGot: { id: q.id, error: e.message } }); });
        });
        ['message', 'messageerror', 'error'].forEach(function (t) { inner.addEventListener(t, relay); });
        queue.forEach(function (q) { inner.postMessage(q[0], q[1]); });
      }).catch(function (e) { relay({ type: 'error', message: e.message }); });
      bus.postMessage = function (m, t) { t = t && t.transfer ? t.transfer : t || []; inner ? inner.postMessage(m, t) : queue.push([m, t]); };
      bus.terminate = function () { dead = true; if (inner) inner.terminate(); };
      return bus;
    };
    window.Worker.prototype = RealWorker.prototype;
  }
})();
