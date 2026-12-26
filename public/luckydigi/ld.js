(function () {
'use strict';
var EXEC = 'https://script.google.com/macros/s/AKfycbxvVijlYRXsiq8fE19hDC27Lf2-GYhzZKQvOPRKqZBSo2v6e3U-dxPMMSmvOVBuUCs/exec';
// อ่านหน้าร้าน + วันว่างของกล้องตรงจาก Supabase (เร็ว) ถ้าไม่สำเร็จจะกลับไปใช้ Apps Script เอง
var EDGE = 'https://hkvymaeujxtlyyqrergt.supabase.co/functions/v1/lunkydigi';
var B = (function () {
  var q = new URLSearchParams(location.search);
  return { page: q.get('page') || '', b: (q.get('b') || '').slice(0, 30), t: (q.get('t') || '').slice(0, 80) };
})();
var S = {
  settings: null, cams: [], today: '', view: null, cal: {}, d: null,
  admin: lsGet('ld_admin_tok', ''), ad: null, aTab: 'bk', aFilter: 'paid', aQ: '', timer: null
};
var $ = function (s, r) { return (r || document).querySelector(s); };
var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
var main = $('#main');

// ---------- ตัวช่วย ----------
function lsGet(k, d) { try { var v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
function money(n) { n = Number(n) || 0; return '฿' + n.toLocaleString('th-TH', { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 }); }
var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
function thDate(v, time) {
  if (!v) return '-';
  var d = new Date(v); if (isNaN(d)) return '-';
  var s = d.getDate() + ' ' + MON[d.getMonth()] + ' ' + String(d.getFullYear() + 543).slice(-2);
  return time === false ? s : s + ' ' + ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ' น.';
}
function hm(v) { var d = new Date(v); return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2) + ' น.'; }
function digits(s) { return String(s || '').replace(/\D/g, ''); }

var P = {
  cal: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4M16 3v4"/>',
  ret: '<path d="M9 14l-4-4 4-4"/><path d="M5 10h10a5 5 0 0 1 0 10h-3"/>',
  gift: '<rect x="3" y="8" width="18" height="13" rx="1"/><path d="M12 8v13M3 12h18M12 8S10 3 7.5 4.5 9 8 12 8zM12 8s2-5 4.5-3.5S15 8 12 8z"/>',
  bike: '<circle cx="6" cy="17" r="3"/><circle cx="18" cy="17" r="3"/><path d="M6 17l4-7h5l3 7M10 10l-1-3H7M15 10l2-3h2"/>',
  doc: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4M9 12h6M9 16h6"/>',
  phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
  map: '<path d="M9 4l-6 2v14l6-2 6 2 6-2V4l-6 2z"/><path d="M9 4v14M15 6v14"/>',
  gps: '<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
  store: '<path d="M4 9l1.5-5h13L20 9"/><path d="M4 9h16v2a3 3 0 0 1-5.3 1.9A3 3 0 0 1 12 14a3 3 0 0 1-2.7-1.1A3 3 0 0 1 4 11V9z"/><path d="M5 14v6h14v-6"/>',
  tag: '<path d="M3 12V4h8l9 9-8 8-9-9z"/><circle cx="7.5" cy="8.5" r="1.5"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12"/><circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  checkc: '<circle cx="12" cy="12" r="9"/><path d="M8 12l3 3 5-6"/>',
  alert: '<path d="M12 3l10 18H2L12 3z"/><path d="M12 10v5M12 18v.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5v.01"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 16l-5-5-8 9"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  truck: '<path d="M3 6h11v10H3zM14 10h4l3 3v3h-7"/><circle cx="7" cy="18" r="2"/><circle cx="17" cy="18" r="2"/>',
  pin: '<path d="M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  hand: '<path d="M7 11V6a2 2 0 0 1 4 0v4M11 10V4a2 2 0 0 1 4 0v6M15 10V6a2 2 0 0 1 4 0v7a7 7 0 0 1-7 7h-1a7 7 0 0 1-6-3.5L3 13a2 2 0 0 1 3.4-2L7 12"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/>',
  eye: '<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>',
  eyeoff: '<path d="M3 3l18 18M10.6 6.1A10 10 0 0 1 12 6c6 0 10 6 10 6a17 17 0 0 1-3.2 3.7M6.6 6.6C3.8 8.3 2 12 2 12s4 7 10 7a9.6 9.6 0 0 0 4.4-1"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  logout: '<path d="M10 4H5v16h5M15 8l4 4-4 4M19 12H9"/>',
  bank: '<path d="M3 10l9-6 9 6M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>',
  qr: '<rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3h-3zM20 14v.01M14 20h.01M17 20h4v-3"/>',
  upload: '<path d="M12 16V4M7 9l5-5 5 5M4 20h16"/>',
  link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
  folder: '<path d="M3 6h6l2 2h10v11H3z"/>',
  send: '<path d="M4 12l16-8-6 16-2-7-8-1z"/>',
  up: '<path d="M12 19V5M6 11l6-6 6 6"/>', down: '<path d="M12 5v14M6 13l6 6 6-6"/>',
  cog: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  ban: '<circle cx="12" cy="12" r="9"/><path d="M5.6 5.6l12.8 12.8"/>',
  key: '<circle cx="8" cy="15" r="4"/><path d="M11 12l9-9M17 6l3 3"/>'
};
function ic(n, cls) { return '<svg class="ic ' + (cls || '') + '" viewBox="0 0 24 24" aria-hidden="true">' + (P[n] || '') + '</svg>'; }

// ปุ่มรูปตา ดู / ซ่อนรหัสผ่าน ใส่ให้ทุกช่อง password อัตโนมัติ
function pwEyes(root) {
  $$('input[type="password"]:not([data-eye])', root).forEach(function (inp) {
    inp.setAttribute('data-eye', '1');
    var w = document.createElement('span'); w.className = 'pwb';
    inp.parentNode.insertBefore(w, inp); w.appendChild(inp);
    var b = document.createElement('button'); b.type = 'button'; b.className = 'eye';
    function set(show) {
      inp.type = show ? 'text' : 'password';
      b.innerHTML = ic(show ? 'eyeoff' : 'eye', 's20');
      b.setAttribute('aria-label', show ? 'ซ่อนรหัส' : 'แสดงรหัส'); b.setAttribute('aria-pressed', show);
    }
    b.onclick = function () { var pos = inp.selectionStart; set(inp.type === 'password'); inp.focus(); try { inp.setSelectionRange(pos, pos); } catch (e) {} };
    set(false); w.appendChild(b);
  });
}
new MutationObserver(function () { pwEyes(document); }).observe(document.body, { childList: true, subtree: true });

function niceErr(e) {
  var m = String((e && e.message) || e || '');
  if (/NetworkError|Failed to fetch|network|timed out|ScriptError|We're sorry|ขออภัย, เซิร์ฟเวอร์/i.test(m) && !/[ก-๙]{6}/.test(m)) return 'เชื่อมต่อไม่ได้ ตรวจอินเทอร์เน็ตแล้วลองใหม่อีกครั้ง';
  return m || 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง';
}
function call(fn) {
  var args = Array.prototype.slice.call(arguments, 1);
  return new Promise(function (res, rej) {
    var ctl = window.AbortController ? new AbortController() : null;
    var tm = setTimeout(function () { if (ctl) ctl.abort(); }, 120000);
    fetch(EXEC, { method: 'POST', body: JSON.stringify({ fn: fn, args: args }), redirect: 'follow', signal: ctl ? ctl.signal : undefined })
      .then(function (x) { return x.text(); })
      .then(function (t) {
        clearTimeout(tm);
        var r; try { r = JSON.parse(t); } catch (e) { throw new Error('เชื่อมต่อไม่ได้ ลองใหม่อีกครั้ง'); }
        if (r && r.ok) res(r.data);
        else { var e = new Error((r && r.error) || 'เกิดข้อผิดพลาด ลองใหม่อีกครั้ง'); e.auth = r && r.auth; rej(e); }
      })
      .catch(function (e) { clearTimeout(tm); rej(new Error(e && e.name === 'AbortError' ? 'ระบบตอบช้าเกินไป ลองใหม่อีกครั้ง' : niceErr(e))); });
  });
}

function fast(op, extra, fb) {
  var body = { op: op }; for (var k in extra) body[k] = extra[k];
  var ctl = window.AbortController ? new AbortController() : null;
  var tm = setTimeout(function () { if (ctl) ctl.abort(); }, 8000);
  return fetch(EDGE, { method: 'POST', body: JSON.stringify(body), signal: ctl ? ctl.signal : undefined })
    .then(function (x) { return x.json(); })
    .then(function (r) {
      clearTimeout(tm);
      if (r && r.ok) return r.data;
      if (r && r.error && r.error !== 'nosettings') throw Object.assign(new Error(r.error), { hard: true });
      throw new Error('fallback');
    })
    .catch(function (e) { clearTimeout(tm); if (e && e.hard) throw e; return fb(); });
}

// ---------- กล่องแจ้ง / รอ / ยืนยัน ----------
var busyN = 0, busyT = null;
function busy(label, sub) {
  busyN++;
  var el = document.createElement('div');
  el.className = 'busy'; el.setAttribute('role', 'alert'); el.setAttribute('aria-live', 'assertive'); el.style.visibility = 'hidden';
  el.innerHTML = '<div class="bx"><span class="spin"></span><div><b>' + esc(label || 'กำลังดำเนินการ…') + '</b><div class="sm muted">' + esc(sub || 'กรุณารอสักครู่ ไม่ต้องกดซ้ำ') + '</div></div></div>';
  document.body.appendChild(el);
  var t = setTimeout(function () { el.style.visibility = 'visible'; }, 250);
  return function () { clearTimeout(t); el.remove(); };
}
function toast(msg, ok) {
  var old = $('.toast'); if (old) old.remove();
  var el = document.createElement('div');
  el.className = 'toast'; el.setAttribute('role', 'status');
  el.innerHTML = ic(ok === false ? 'alert' : 'checkc', 's20') + '<span>' + esc(msg) + '</span>';
  document.body.appendChild(el);
  setTimeout(function () { el.remove(); }, 3200);
}
function sheet(html, onClose, keep) {
  var ov = document.createElement('div');
  ov.className = 'ov';
  ov.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
  $('#layer').appendChild(ov);
  function close(v) { ov.remove(); document.removeEventListener('keydown', key); if (onClose) onClose(v); }
  function key(e) { if (e.key === 'Escape' && !keep) close(false); }
  ov.addEventListener('click', function (e) { if (e.target === ov && !keep) close(false); });
  document.addEventListener('keydown', key);
  return { el: ov, close: close };
}
function ask(o) {
  return new Promise(function (res) {
    var tone = o.tone === 'danger' ? 'dan' : 'pri';
    var sh = sheet('<h2 class="h2" style="margin-bottom:8px">' + esc(o.title) + '</h2>' + (o.html || '<p class="muted" style="margin:0;white-space:pre-wrap">' + esc(o.text || '') + '</p>') +
      '<div class="acts">' + (o.cancel === false ? '' : '<button class="btn out" data-a="0">' + esc(o.cancel || 'ยกเลิก') + '</button>') +
      '<button class="btn ' + tone + '" data-a="1">' + esc(o.ok || 'ตกลง') + '</button></div>', function (v) { res(!!v); });
    $$('[data-a]', sh.el).forEach(function (b) { b.onclick = function () { sh.close(b.dataset.a === '1'); }; });
    var f = $(o.tone === 'danger' ? '[data-a="0"]' : '[data-a="1"]', sh.el) || $('[data-a]', sh.el);
    setTimeout(function () { f && f.focus(); }, 30);
  });
}
function copyText(t) {
  function fb() {
    var ta = document.createElement('textarea'); ta.value = t; ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta); ta.select();
    try { document.execCommand('copy'); toast('คัดลอกแล้ว'); } catch (e) { toast('คัดลอกไม่ได้ กรุณากดค้างที่ตัวเลขเพื่อคัดลอก', false); }
    ta.remove();
  }
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(function () { toast('คัดลอกแล้ว'); }, fb); else fb();
}
function setLoading(btn, on, label) {
  if (!btn) return;
  if (on) { btn.dataset.l = btn.innerHTML; btn.disabled = true; btn.innerHTML = '<span class="spin"></span>' + esc(label || 'กำลังดำเนินการ…'); }
  else { btn.disabled = false; if (btn.dataset.l) btn.innerHTML = btn.dataset.l; }
}
function markBad(el, msg) {
  if (!el) return;
  el.classList.add('bad');
  var box = el.closest('.fld') || el.parentNode;
  var e = $('.err', box); if (!e) { e = document.createElement('span'); e.className = 'err'; box.appendChild(e); }
  e.textContent = msg;
  el.scrollIntoView({ block: 'center', behavior: 'smooth' });
  if (el.focus) setTimeout(function () { el.focus({ preventScroll: true }); }, 250);
  el.addEventListener('input', function f() { el.classList.remove('bad'); e.remove(); el.removeEventListener('input', f); });
  return false;
}
// โลโก้: ย่อเหลือ 512px · PNG เก็บพื้นใสไว้ (ไม่เติมพื้นขาว)
function logoImg(file, png) {
  return new Promise(function (res, rej) {
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        var w = im.naturalWidth, h = im.naturalHeight, s = Math.min(1, 512 / Math.max(w, h));
        w = Math.round(w * s); h = Math.round(h * s);
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var x = c.getContext('2d'); if (!png) { x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); }
        x.drawImage(im, 0, 0, w, h);
        res(png ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', .9));
      };
      im.onerror = function () { rej(new Error('เปิดรูปนี้ไม่ได้ กรุณาเลือกรูปแบบ JPG หรือ PNG')); };
      im.src = fr.result;
    };
    fr.onerror = function () { rej(new Error('อ่านไฟล์ไม่ได้ กรุณาเลือกใหม่')); };
    fr.readAsDataURL(file);
  });
}
function compress(file, max, q) {
  return new Promise(function (res, rej) {
    var fr = new FileReader();
    fr.onload = function () {
      var im = new Image();
      im.onload = function () {
        var w = im.naturalWidth, h = im.naturalHeight, s = Math.min(1, max / Math.max(w, h));
        w = Math.round(w * s); h = Math.round(h * s);
        var c = document.createElement('canvas'); c.width = w; c.height = h;
        var x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, w, h); x.drawImage(im, 0, 0, w, h);
        res(c.toDataURL('image/jpeg', q));
      };
      im.onerror = function () { rej(new Error('เปิดรูปนี้ไม่ได้ กรุณาเลือกรูปแบบ JPG หรือ PNG')); };
      im.src = fr.result;
    };
    fr.onerror = function () { rej(new Error('อ่านไฟล์ไม่ได้ กรุณาเลือกใหม่')); };
    fr.readAsDataURL(file);
  });
}

// ---------- พร้อมเพย์ QR (EMVCo) ----------
function crc16(s) {
  var crc = 0xFFFF;
  for (var i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (var j = 0; j < 8; j++) crc = (crc & 0x8000) ? ((crc << 1) ^ 0x1021) : (crc << 1);
    crc &= 0xFFFF;
  }
  return ('000' + crc.toString(16).toUpperCase()).slice(-4);
}
function ppPayload(id, amount) {
  id = digits(id);
  var f = function (t, v) { return t + ('0' + v.length).slice(-2) + v; };
  var acc = id.length === 15 ? f('03', id) : id.length === 13 ? f('02', id) : f('01', ('0000000000000' + id.replace(/^0/, '66')).slice(-13));
  var p = f('00', '01') + f('01', amount ? '12' : '11') + f('29', f('00', 'A000000677010111') + acc) + f('53', '764') +
    (amount ? f('54', Number(amount).toFixed(2)) : '') + f('58', 'TH') + '6304';
  return p + crc16(p);
}
function qrImg(text) {
  if (!window.qrcode) return '';
  var q = window.qrcode(0, 'M'); q.addData(text); q.make();
  return q.createDataURL(6, 2);
}


function fmtYmd(d) { return d.getUTCFullYear() + '-' + ('0' + (d.getUTCMonth() + 1)).slice(-2) + '-' + ('0' + d.getUTCDate()).slice(-2); }
function ymd(s) { return new Date(s + 'T00:00:00Z'); }
function addD(s, n) { var d = ymd(s); d.setUTCDate(d.getUTCDate() + n); return fmtYmd(d); }
function diffD(a, b) { return Math.round((ymd(b) - ymd(a)) / 86400000); }
var WD = ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'];
var MONF = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
function thD(s, wd) { if (!s) return '-'; var d = ymd(String(s).slice(0, 10)); return (wd ? WD[d.getUTCDay()] + ' ' : '') + d.getUTCDate() + ' ' + MON[d.getUTCMonth()] + ' ' + String(d.getUTCFullYear() + 543).slice(-2); }
function times(from, to) {
  var out = [], a = from.split(':'), m = +a[0] * 60 + +a[1], b = to.split(':'), e = +b[0] * 60 + +b[1];
  for (; m <= e; m += 30) out.push(('0' + Math.floor(m / 60)).slice(-2) + ':' + ('0' + m % 60).slice(-2));
  return out;
}
function b64of(dataUrl) { return String(dataUrl || '').split(',')[1] || ''; }

// ---------- นำทาง ----------
var NAV = [['home', 'เช่ากล้อง', 'camera'], ['mine', 'การจองของฉัน', 'list']];
function navTop(v) { return v === 'mine' || v === 'bk' ? 'mine' : v === 'admin' ? 'admin' : 'home'; }
function drawNav() {
  var cur = S.view ? navTop(S.view.v) : 'home';
  var pend = lsGet('ld_bk', []).filter(function (o) { return o.st === 'pending'; }).length;
  var h = NAV.map(function (n) {
    return '<button type="button" data-go="' + n[0] + '"' + (cur === n[0] ? ' aria-current="page"' : '') + '>' + ic(n[2], 's20') + '<span>' + n[1] + '</span>' +
      (n[0] === 'mine' && pend ? '<span class="dot" aria-label="รอแนบสลิป ' + pend + ' รายการ">' + pend + '</span>' : '') + '</button>';
  }).join('');
  $('#bnav').innerHTML = h; $('#tnav').innerHTML = h;
  $$('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
}
function go(v, p, replace) {
  S.view = { v: v, p: p || {} };
  try { if (replace) history.replaceState(S.view, ''); else history.pushState(S.view, ''); } catch (e) {}
  render();
}
function render() {
  if (S.timer) { clearInterval(S.timer); S.timer = null; }
  drawNav();
  window.scrollTo(0, 0);
  var V = { home: vHome, cam: vCam, form: vForm, bk: vBk, mine: vMine, admin: vAdmin };
  (V[S.view.v] || vHome)(S.view.p);
}
window.addEventListener('popstate', function (e) { if (e && e.state && e.state.v) { S.view = e.state; render(); } });
$('#logo').onclick = function () { go('home'); };

function steps(n) {
  var L = ['เลือกกล้อง', 'เลือกวัน', 'ข้อมูล & รับ-ส่ง', 'ชำระเงิน'];
  return '<ol class="steps" aria-label="ขั้นตอนการเช่า">' + L.map(function (l, i) {
    var c = i + 1 < n ? 'done' : i + 1 === n ? 'on' : '';
    return '<li class="step ' + c + '"' + (c === 'on' ? ' aria-current="step"' : '') + '><i>' + (i + 1 < n ? '✓' : i + 1) + '</i>' + l + '</li>';
  }).join('') + '</ol>';
}
function backBtn(label) { return '<button class="back" id="back">' + ic('back', 's20') + esc(label) + '</button>'; }
function errBox(e) {
  return '<div class="empty">' + ic('alert') + '<p class="h3" style="color:var(--ink)">โหลดข้อมูลไม่สำเร็จ</p><p>' + esc(niceErr(e)) + '</p><button class="btn pri" id="retry">ลองใหม่</button></div>';
}

// ---------- หน้าร้าน ----------
function loadInit() {
  var cached = lsGet('ld_init', null);
  if (cached && !S.settings) applyInit(cached);
  return fast('pub_init', {}, function () { return call('init'); }).then(function (d) {
    var ch = JSON.stringify(d.cameras) !== JSON.stringify(cached && cached.cameras) || JSON.stringify(d.settings) !== JSON.stringify(cached && cached.settings);
    lsSet('ld_init', d); applyInit(d); return ch;
  });
}
function applyInit(d) {
  S.settings = applyRules(JSON.parse(JSON.stringify(d.settings))); S.cams = d.cameras; S.today = d.today || fmtYmd(new Date(Date.now() + 7 * 3600000));
  $('#shopName').textContent = d.settings.shopName || 'LuckyDigi.jpg';
  $('#tagline').textContent = d.settings.tagline || 'เช่ากล้องดิจิตอลรายวัน';
  document.title = (d.settings.shopName || 'LuckyDigi.jpg') + ' · ' + (d.settings.tagline || 'เช่ากล้องดิจิตอลรายวัน');
  setLogo(d.settings.logo || '');
}
var CAMIC = $('.logo-mark').innerHTML;
function setLogo(url) {
  var m = $('.logo-mark');
  if (m.dataset.u === url) return;
  m.dataset.u = url; m.classList.toggle('img', !!url);
  m.innerHTML = url ? '<img src="' + esc(url) + '" alt="">' : CAMIC;
  var im = m.querySelector('img'); if (im) im.onerror = function () { m.classList.remove('img'); m.innerHTML = CAMIC; };
}
function camById(id) { return S.cams.filter(function (c) { return c.id === id; })[0]; }
function firstPk(c) { return c.packages.slice().sort(function (a, b) { return a.days - b.days; })[0] || { days: 1, price: 0 }; }
function perDay(c) { var m = Infinity; c.packages.forEach(function (p) { m = Math.min(m, p.price / p.days); }); return isFinite(m) ? Math.round(m) : 0; }

function vHome() {
  if (!S.settings) {
    main.innerHTML = '<div class="sk" style="height:150px;border-radius:26px"></div><div class="cgrid" style="margin-top:20px"><div class="sk" style="aspect-ratio:3/4"></div><div class="sk" style="aspect-ratio:3/4"></div><div class="sk" style="aspect-ratio:3/4"></div></div>';
  } else drawHome();
  loadInit().then(function (ch) { if (S.view.v === 'home' && (ch || !$('#cgrid'))) drawHome(); }).catch(function (e) {
    if (!S.settings) { main.innerHTML = errBox(e); $('#retry').onclick = render; }
  });
}
// กฎการจอง (ต้องตรงกับ Apps Script)
var MAX_AHEAD = 2, GRACE_H = 2, MEET_FROM = '19:00', MEET_TO = '21:00';
var METHOD_NAME = { meet: 'นัดรับคลองหก ราชมงคล', grab: 'ส่งแมส' };
function applyRules(s) {
  s.maxAhead = MAX_AHEAD; s.allowEarly = false; s.promos = s.promos || []; s.pickupFrom = MEET_FROM; s.pickupTo = MEET_TO;
  s.ship = { meet: { on: true, fee: Number(s.ship && s.ship.meet && s.ship.meet.fee) || 0 }, grab: { on: true } };
  return s;
}
function pickWin(ship) { return ship === 'meet' ? [MEET_FROM, MEET_TO] : ['00:00', '23:30']; }
// ป้ายค่าฟิล์ม (เฉพาะกล้อง Instax)
function filmTag(c) {
  return /instax/i.test((c.brand || '') + ' ' + c.name + ' ' + (c.subtitle || ''))
    ? '<span style="display:block;margin:8px 0;padding:8px 10px;border-radius:12px;background:#fff1c2;border:2px solid #f59e0b;color:#9a3412;font-weight:600;font-size:14px;text-align:center">ไม่รวมค่าฟิล์ม · ฟิล์มใบละ ฿30</span>' : '';
}
var FILM_PRICE = 30, FILM_MAX = 50;
function filmQty(c, d) { return filmTag(c) ? Math.max(0, Math.min(FILM_MAX, Math.floor(Number(d.film) || 0))) : 0; }
// โปสเตอร์หน้าร้าน (กดเพื่อขยาย)
var POSTERS = [['poster-promo.webp', 'โปรเปิดร้าน ส่งฟรี นัดรับคลองหก'], ['poster-terms.webp', 'เงื่อนไขการเช่ากล้อง'], ['poster-docs.webp', 'หลักฐานการเช่า']];
function postersHtml() {
  return '<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:14px;margin-top:22px">' + POSTERS.map(function (p) {
    return '<button type="button" data-zoom="' + p[0] + '" aria-label="ขยายรูป ' + p[1] + '" style="border:0;padding:0;background:none;cursor:zoom-in"><img src="' + p[0] + '" alt="' + p[1] + '" loading="lazy" style="display:block;width:100%;height:auto;border-radius:18px"></button>';
  }).join('') + '</div>';
}
function drawHome() {
  var g = S.settings;
  main.innerHTML = '<section class="hero"><div style="position:relative;z-index:1"><p class="xs" style="margin:0;letter-spacing:.14em;color:#0369a1;font-weight:600">DIGITAL CAMERA RENTAL</p>' +
    '<h1 class="h1">' + esc(g.shopName) + '</h1><p>' + esc(g.tagline || 'เช่ากล้องดิจิตอลรายวัน') + ' · เลือกกล้อง ดูวันว่าง จองและจ่ายผ่านพร้อมเพย์ได้เลย</p></div></section>' +
    steps(1) +
    '<div class="row between" style="margin-bottom:10px"><h2 class="h2">เลือกกล้องที่จะเช่า</h2><span class="sm muted">' + S.cams.length + ' รุ่น</span></div>' +
    '<div class="cgrid" id="cgrid"></div>' +
    postersHtml() +
    '<p class="foot">' + esc(g.shopName) + (g.contact ? ' · ติดต่อร้าน: ' + esc(g.contact) : '') + '<br><button type="button" id="toAdmin">สำหรับแอดมินร้าน</button></p>';
  $('#toAdmin').onclick = function () { go('admin'); };
  $$('[data-zoom]').forEach(function (b) { b.onclick = function () { zoom(b.dataset.zoom); }; });
  if (!S.cams.length) {
    $('#cgrid').outerHTML = '<div class="empty">' + ic('camera') + '<p class="h3" style="color:var(--ink)">ยังไม่มีกล้องให้เช่าตอนนี้</p><p>แวะมาใหม่เร็ว ๆ นี้นะคะ</p></div>';
    return;
  }
  $('#cgrid').innerHTML = S.cams.map(function (c) {
    return '<button class="cc" data-id="' + esc(c.id) + '" aria-label="' + esc(c.name + ' เริ่มต้น ' + money(firstPk(c).price) + ' ต่อวัน') + '"><div class="cimg">' +
      (c.images[0] ? '<img src="' + esc(c.images[0]) + '" alt="" loading="lazy">' : '<span class="noimg">' + ic('camera') + '</span>') +
      (c.brand ? '<span class="brand">' + esc(c.brand) + '</span>' : '') + '</div>' +
      '<span class="nm">' + esc(c.name) + '</span>' + (c.subtitle ? '<span class="sub">' + esc(c.subtitle) + '</span>' : '') +
      '<span class="from">เริ่มต้น <b>' + money(firstPk(c).price) + '</b> / ' + (firstPk(c).days > 1 ? firstPk(c).days + ' ' : '') + 'วัน</span>' + filmTag(c) + '<span class="btn pri block go">เลือกกล้องนี้</span></button>';
  }).join('');
  $$('#cgrid .cc').forEach(function (b) { b.onclick = function () { newDraft(b.dataset.id); go('cam', { id: b.dataset.id }); }; });
}
function newDraft(camId) {
  var me = lsGet('ld_me', {});
  if (!S.d || S.d.camId !== camId) {
    S.d = { camId: camId, days: 0, start: '', early: false, time: '', name: me.name || '', phone: me.phone || '', lineId: me.lineId || '',
      ship: '', address: me.address || '', lat: null, lng: null, meet: '', quote: null, docs: {}, promoId: '', proof: '' };
  }
}

// ---------- เลือกวัน ----------
function needInit(cb) {
  if (S.settings && S.cams.length) return cb();
  main.innerHTML = '<div class="sk" style="height:320px"></div>';
  loadInit().then(cb).catch(function (e) { main.innerHTML = errBox(e); $('#retry').onclick = render; });
}
function loadCal(id, force) {
  var c = S.cal[id];
  if (c && !force && Date.now() - c.at < 60000) return Promise.resolve(c);
  return fast('pub_cal', { id: id }, function () { return call('cal', id); }).then(function (d) {
    S.cal[id] = { busy: d.busy || [], at: Date.now() };
    if (d.today) S.today = d.today;
    return S.cal[id];
  });
}
// ---------- เวลา (เขตเวลาไทย) ----------
function atMs(day, hm) { return Date.parse(day + 'T' + (hm || '00:00') + ':00+07:00'); }
function msDay(ms) { return new Date(ms + 7 * 3600000).toISOString().slice(0, 10); }
function msHm(ms) { return new Date(ms + 7 * 3600000).toISOString().slice(11, 16); }
function gapMs(g) { return ((Number(g.gapDays) || 0) * 24 + (Number(g.gapHours) || 0)) * 3600000; }
function busyMs(id) {
  var c = S.cal[id]; if (!c) return [];
  return c.busy.map(function (b) { return b.s ? { s: Date.parse(b.s), e: Date.parse(b.e) } : { s: atMs(b.f), e: atMs(addD(b.t, 1)) }; });
}
// ช่วง [from, to) มีเวลาที่การจองซ้อนกันครบจำนวนเครื่องไหม → เวลาแรกที่เต็ม หรือ 0
function clashMs(c, from, to) {
  var rows = busyMs(c.id).filter(function (r) { return r.e > from && r.s < to; });
  var pts = [from].concat(rows.map(function (r) { return r.s; }).filter(function (t) { return t > from && t < to; })).sort(function (a, b) { return a - b; });
  for (var i = 0; i < pts.length; i++) {
    var t = pts[i], n = rows.filter(function (r) { return r.s <= t && r.e > t; }).length;
    if (n >= c.units) return t;
  }
  return 0;
}
// เวลารับ / เริ่มนับ 24 ชม. / คืนตามปกติ (ms)
function tmOf(g, start, days, early, time) {
  var pick = atMs(early ? addD(start, -1) : start, time), base = early ? atMs(start, g.pickupFrom) : pick;
  return { pick: pick, base: base, ret: base + days * 86400000 + GRACE_H * 3600000 };
}
// เวลารับที่เลือกได้ในวันเริ่ม s → [{t, ok}]
function slotsOf(c, g, s, days, early) {
  var w = pickWin(S.d && S.d.ship), now = Date.now();
  return times(w[0], w[1]).map(function (x) {
    var m = tmOf(g, s, days, early, x);
    return { t: x, ok: m.pick > now && !clashMs(c, m.pick, m.ret + gapMs(g)) };
  });
}
function rangeOf(d, g) {
  if (!d.start || !d.days) return null;
  var end = addD(d.start, d.days), tm = d.time ? tmOf(g, d.start, d.days, d.early, d.time) : null;
  return { start: d.start, end: end, pickDate: d.early ? addD(d.start, -1) : d.start, tm: tm,
    retDate: tm ? msDay(tm.ret) : '', retTime: tm ? msHm(tm.ret) : '' };
}
function retTxt(r) {
  if (!r) return '-';
  if (!r.tm) return 'เลือกเวลารับก่อน';
  return thD(r.retDate, true) + ' ' + r.retTime + ' น.';
}
function rqOn(d, g) { return g.allowReturnReq !== false && d.rq && d.rq.on && d.rq.date && d.rq.time; }
function rqLine(d, g) {
  return rqOn(d, g) ? '<div class="ln"><span>ขอคืนเวลาอื่น</span><span>' + thD(d.rq.date, true) + ' ' + esc(d.rq.time) + ' น. · รอร้านอนุมัติ</span></div>' : '';
}
function rqView(q) {
  if (!q) return '';
  var st = { pending: 'รอร้านอนุมัติ', ok: 'ร้านอนุมัติแล้ว', no: 'ร้านไม่อนุมัติ · คืนตามเวลาปกติ' }[q.status] || '';
  return thD(q.date, true) + ' ' + esc(q.time) + ' น. · ' + st + (q.note ? ' · ' + esc(q.note) : '');
}
// ตรวจว่าเลือกวันเริ่ม s ได้ไหม → ข้อความผิด หรือ ''
function startErr(c, g, s, days, early) {
  var minS = addD(S.today, Number(g.minLead) || 0), maxS = addD(S.today, Number(g.maxAhead) || 90);
  if (s < minS) return Number(g.minLead) ? 'ต้องจองล่วงหน้าอย่างน้อย ' + g.minLead + ' วัน' : 'วันนี้ผ่านมาแล้ว';
  if (s > maxS) return 'จองล่วงหน้าได้ไม่เกิน ' + g.maxAhead + ' วัน';
  if (early && addD(s, -1) < S.today) return 'รับล่วงหน้าเย็นวันก่อนไม่ได้ เพราะวันนั้นผ่านมาแล้ว';
  if (!slotsOf(c, g, s, days, early).some(function (x) { return x.ok; })) return 'ขออภัย วันที่ ' + thD(s) + ' กล้องรุ่นนี้ไม่ว่างทุกเวลารับ ลองเลือกวันอื่น' + (g.allowEarly && !early ? ' หรือรับล่วงหน้าเย็นวันก่อน' : '');
  return '';
}

function vCam(p) {
  needInit(function () {
    var c = camById(p.id);
    if (!c) { main.innerHTML = '<div class="empty">' + ic('alert') + '<p class="h3" style="color:var(--ink)">ไม่พบกล้องรุ่นนี้</p><button class="btn pri" id="b2">ดูกล้องรุ่นอื่น</button></div>'; $('#b2').onclick = function () { go('home'); }; return; }
    newDraft(c.id);
    if (!S.d.days && c.packages.length) S.d.days = c.packages[0].days;
    if (!S.calM) S.calM = (S.d.start || S.today).slice(0, 7);
    drawCam(c);
    loadCal(c.id, true).then(function () { if (S.view.v === 'cam') drawCal(c); }).catch(function (e) {
      var el = $('#calg'); if (el) el.outerHTML = '<div class="box dan" style="margin-top:8px">' + esc(niceErr(e)) + ' · <button class="btn sm out" id="calRetry">ลองใหม่</button></div>';
      var r = $('#calRetry'); if (r) r.onclick = function () { vCam(p); };
    });
  });
}
function drawCam(c) {
  var g = S.settings, d = S.d;
  var imgs = c.images.length ? c.images : [''];
  main.innerHTML = backBtn('กลับไปเลือกกล้อง') + steps(2) +
    '<div class="card"><div class="cimg" style="aspect-ratio:16/10;max-width:420px;margin:0 auto">' +
    (imgs[0] ? '<img src="' + esc(imgs[0]) + '" alt="' + esc(c.name) + '" id="mainImg">' : '<span class="noimg">' + ic('camera') + '</span>') +
    (c.brand ? '<span class="brand">' + esc(c.brand) + '</span>' : '') + '</div>' +
    (imgs.length > 1 ? '<div class="mini" style="justify-content:center;margin-top:10px">' + imgs.map(function (u, i) { return '<button class="ph" data-im="' + i + '" style="border:0;padding:0;cursor:pointer" aria-label="รูปที่ ' + (i + 1) + '"><img src="' + esc(u) + '" alt=""></button>'; }).join('') + '</div>' : '') +
    '<h1 class="h1" style="margin-top:14px">' + esc(c.name) + '</h1>' + (c.subtitle ? '<p class="muted" style="margin:0">' + esc(c.subtitle) + '</p>' : '') + filmTag(c) +
    (c.description ? '<p class="sm" style="white-space:pre-wrap;margin:10px 0 0">' + esc(c.description) + '</p>' : '') +
    (c.deposit ? '<div class="box info" style="margin-top:12px">' + ic('info', 's18') + ' ค่ามัดจำ ' + money(c.deposit) + ' (ได้คืนเมื่อคืนกล้อง) รวมในยอดที่โอน</div>' : '') +
    '<hr class="sep"><h2 class="sec-t">1. เลือกแพ็กเกจจำนวนวัน</h2><p class="sec-d">ราคารวมทั้งแพ็กเกจ</p>' +
    '<div class="pk" role="group" aria-label="จำนวนวันเช่า">' + c.packages.map(function (pk) {
      return '<button class="pkb" data-days="' + pk.days + '" aria-pressed="' + (d.days === pk.days) + '"><b>' + pk.days + '</b><span>วัน</span><em>' + money(pk.price) + '</em></button>';
    }).join('') + '</div>' +
    '<hr class="sep"><h2 class="sec-t">2. เลือกการรับกล้อง</h2><p class="sec-d">เลือกก่อน แล้วจึงเลือกวันและเวลา · จองล่วงหน้าได้ไม่เกิน ' + MAX_AHEAD + ' วัน</p>' +
    '<div class="seg" id="segShip" role="group" aria-label="การรับกล้อง"><button class="segb" data-m="meet" aria-pressed="' + (d.ship === 'meet') + '"><b>นัดรับคลองหก ราชมงคล</b><span>เวลา ' + MEET_FROM + '–' + MEET_TO + ' น.</span></button>' +
    '<button class="segb" data-m="grab" aria-pressed="' + (d.ship === 'grab') + '"><b>ส่งแมส</b><span>เลือกเวลาได้เอง · จ่ายค่าส่งเอง</span></button></div>' +
    '<hr class="sep"><h2 class="sec-t">3. เลือกวันเริ่มเช่า</h2><p class="sec-d">แตะวันรับ แล้วแตะวันคืน เช่น เช่า 1 วัน แตะ 27 แล้วแตะ 28</p>' +
    '<p id="calHint" style="margin:0 0 8px;font-weight:700"></p><div class="cal" id="cal"><div class="calh"><button class="calnav" id="calP" aria-label="เดือนก่อน">' + ic('back', 's20') + '</button><b id="calT"></b>' +
    '<button class="calnav" id="calN" aria-label="เดือนถัดไป"><svg class="ic s20" viewBox="0 0 24 24"><path d="M9 6l6 6-6 6"/></svg></button></div>' +
    '<div class="calg" id="calg"><div class="sk" style="grid-column:1/-1;height:240px"></div></div>' +
    '<div class="leg"><span><i style="background:#ecf7ef;border:1px solid #9fd3ae"></i>ว่าง</span><span><i style="background:#fff7e0;box-shadow:inset 0 -3px 0 #f2b233"></i>ว่างบางเวลา</span><span><i style="background:#fde8e6"></i>เต็มทุกเวลา</span><span><i style="background:var(--primary)"></i>วันเริ่ม / ช่วงที่เช่า</span><span><i style="background:#c40000"></i>วันคืน</span>' + (g.allowEarly ? '<span><i style="background:#fde68a"></i>รับล่วงหน้า</span>' : '') + '</div></div>' +
    '<hr class="sep"><h2 class="sec-t">4. เวลารับกล้อง</h2><p class="sec-d">รับวันแรกของการเช่า</p>' +
    '<label class="fld" style="margin-top:12px"><span class="lb">เวลารับ <span id="winT"></span></span><select class="in" id="pTime"></select></label>' +
    '<p class="xs muted" id="pHint" style="margin:6px 0 0"></p>' +
    '<hr class="sep"><h2 class="sec-t">5. เวลาคืนกล้อง</h2><p class="sec-d">24 ชม. ต่อวันเช่า นับจากเวลารับ และให้เลทได้อีก ' + GRACE_H + ' ชม.</p>' +
    '<div class="box" id="retBox"></div><div id="rqBox"></div>' +
    '<div id="camSum" style="margin-top:16px"></div>' +
    '<div class="nextbar"><button class="btn pri lg block" id="toForm">ไปต่อ: กรอกข้อมูลผู้เช่า</button></div></div>' +
    (c.samples.length ? '<div class="card"><h2 class="h2">ตัวอย่างภาพจาก ' + esc(c.name) + '</h2><p class="sec-d">รูปที่ถ่ายด้วยกล้องรุ่นนี้ ใช้เทียบก่อนเลือกเช่า · กดที่รูปเพื่อขยาย</p><div class="sgrid">' +
      c.samples.map(function (u, i) { return '<button data-zoom="' + esc(u) + '" aria-label="ขยายตัวอย่างภาพที่ ' + (i + 1) + '"><img src="' + esc(u) + '" alt="" loading="lazy"></button>'; }).join('') + '</div></div>' : '');
  $('#back').onclick = function () { go('home'); };
  $$('[data-im]').forEach(function (b) { b.onclick = function () { $('#mainImg').src = imgs[+b.dataset.im]; }; });
  $$('[data-zoom]').forEach(function (b) { b.onclick = function () { zoom(b.dataset.zoom); }; });
  $$('.pkb').forEach(function (b) { b.onclick = function () {
    d.days = +b.dataset.days; d.picking = false; $$('.pkb').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
    if (d.start && startErr(c, g, d.start, d.days, d.early)) { toast(startErr(c, g, d.start, d.days, d.early), false); d.start = ''; }
    drawCal(c); camSum(c);
  }; });
  $('#calP').onclick = function () { var m = ymd(S.calM + '-01'); m.setUTCMonth(m.getUTCMonth() - 1); S.calM = fmtYmd(m).slice(0, 7); drawCal(c); };
  $('#calN').onclick = function () { var m = ymd(S.calM + '-01'); m.setUTCMonth(m.getUTCMonth() + 1); S.calM = fmtYmd(m).slice(0, 7); drawCal(c); };
  $$('.segb').forEach(function (b) { b.onclick = function () {
    d.ship = b.dataset.m; d.time = ''; $$('.segb').forEach(function (x) { x.setAttribute('aria-pressed', x === b); });
    var er = d.start && startErr(c, g, d.start, d.days, d.early); if (er) { toast(er, false); d.start = ''; d.picking = false; }
    drawTimes(); drawCal(c); camSum(c);
  }; });
  $('#pTime').onchange = function () { d.time = this.value; drawRet(); camSum(c); };
  $('#toForm').onclick = function () {
    if (!d.days) return toast('กรุณาเลือกจำนวนวันเช่า', false);
    if (!d.ship) { $('#segShip').scrollIntoView({ block: 'center', behavior: 'smooth' }); return toast('กรุณาเลือกการรับกล้องก่อน', false); }
    if (!d.start) { $('#cal').scrollIntoView({ block: 'center', behavior: 'smooth' }); return toast('กรุณากดเลือกวันเริ่มเช่าในปฏิทิน', false); }
    if (d.picking) { $('#cal').scrollIntoView({ block: 'center', behavior: 'smooth' }); return toast('กรุณาแตะวันคืนในปฏิทิน', false); }
    var er = startErr(c, g, d.start, d.days, d.early); if (er) return toast(er, false);
    if (!d.time) return markBad($('#pTime'), 'กรุณาเลือกเวลานัดรับ');
    if (!slotsOf(c, g, d.start, d.days, d.early).some(function (x) { return x.t === d.time && x.ok; })) return markBad($('#pTime'), 'เวลานี้กล้องไม่ว่างแล้ว กรุณาเลือกเวลาใหม่');
    if (d.rq && d.rq.on) {
      var rr = rangeOf(d, g);
      if (!d.rq.date) return markBad($('#rqD'), 'เลือกวันที่ขอคืน');
      if (!d.rq.time) return markBad($('#rqT'), 'เลือกเวลาที่ขอคืน');
      if (atMs(d.rq.date, d.rq.time) - rr.tm.pick < 3600000) return markBad($('#rqT'), 'ต้องหลังเวลารับกล้องอย่างน้อย 1 ชั่วโมง');
    }
    go('form');
  };
  S.camC = c; drawTimes(); camSum(c);
  if (S.cal[c.id]) drawCal(c);
}
function drawTimes() {
  var g = S.settings, d = S.d, c = S.camC, w = pickWin(d.ship), f = w[0], t = w[1];
  if (!$('#pTime')) return;
  var sl = d.start && c ? slotsOf(c, g, d.start, d.days || 1, d.early) : times(f, t).map(function (x) { return { t: x, ok: true }; });
  if (!sl.some(function (x) { return x.t === d.time && x.ok; })) d.time = '';
  var nBad = sl.filter(function (x) { return !x.ok; }).length;
  $('#winT').textContent = d.ship === 'meet' ? '(' + f + '–' + t + ' น.)' : d.ship === 'grab' ? '(เลือกได้เอง)' : '';
  $('#pTime').innerHTML = '<option value="">' + (!d.ship ? 'เลือกการรับกล้องก่อน' : d.start ? 'เลือกเวลา' : 'เลือกวันเริ่มเช่าก่อน') + '</option>' + (d.ship ? sl : []).map(function (x) { return '<option' + (x.t === d.time ? ' selected' : '') + (x.ok ? '' : ' disabled') + ' value="' + x.t + '">' + x.t + ' น.' + (x.ok ? '' : ' · ไม่ว่าง') + '</option>'; }).join('');
  $('#pHint').textContent = d.start && nBad ? 'เวลาที่ขึ้นว่า "ไม่ว่าง" มีคนจองกล้องรุ่นนี้ไว้แล้ว หรือเลยเวลามาแล้ว' : '';
  drawRet();
  var r = rangeOf(d, g);
  if ($('#segA')) { $('#segA').textContent = r ? thD(r.start, true) + ' · ' + g.pickupFrom + '–' + g.pickupTo : g.pickupFrom + '–' + g.pickupTo + ' น.'; $('#segB').textContent = r ? thD(addD(r.start, -1), true) + ' · ' + g.earlyFrom + '–' + g.earlyTo : 'ไม่คิดเป็นวันเพิ่ม'; }
}
function drawRet() {
  var g = S.settings, d = S.d, r = rangeOf(d, g), el = $('#retBox');
  if (!el) return;
  el.style.cssText = r && r.tm ? 'background:#ffe234;color:#c40000;border:2px solid #c40000;font-size:18px;font-weight:700;text-align:center' : '';
  el.innerHTML = r && r.tm ? ic('ret', 's16') + ' คืนกล้อง <b style="color:inherit">' + thD(r.retDate, true) + ' ' + r.retTime + ' น.</b> <span style="display:block;font-size:14px">(24 ชม. × ' + d.days + ' วัน + เลทได้ ' + GRACE_H + ' ชม.)</span>'
    : '<span class="muted">เลือกวันเริ่มเช่าและเวลารับก่อน ระบบจะคำนวณเวลาคืนให้</span>';
  var bx = $('#rqBox');
  if (g.allowReturnReq === false) { bx.innerHTML = ''; return; }
  d.rq = d.rq || { on: false, date: '', time: '', note: '' };
  if (!$('#rqOn')) {
    bx.innerHTML = '<label class="chk" style="margin-top:12px"><input type="checkbox" id="rqOn"' + (d.rq.on ? ' checked' : '') + '><span><b>ขอคืนเวลาอื่น</b><small class="muted" style="display:block">ร้านจะตรวจคิวแล้วแจ้งอนุมัติ · ถ้าไม่อนุมัติ ให้คืนตามเวลาปกติ</small></span></label>' +
      '<div id="rqF" class="stack" style="margin-top:10px"><div class="grid2"><label class="fld"><span class="lb">วันที่ขอคืน</span><input class="in" type="date" id="rqD"></label>' +
      '<label class="fld"><span class="lb">เวลาที่ขอคืน</span><input class="in" type="time" id="rqT" step="1800"></label></div>' +
      '<label class="fld"><span class="lb">เหตุผล / ข้อความถึงร้าน (ไม่บังคับ)</span><input class="in" id="rqN" maxlength="200" placeholder="เช่น ขอคืนช่วงเย็นหลังเลิกงาน"></label></div>';
    $('#rqOn').onchange = function () { var rr = rangeOf(S.d, S.settings); d.rq.on = this.checked; if (d.rq.on && !d.rq.date && rr && rr.tm) { d.rq.date = rr.retDate; d.rq.time = rr.retTime; } drawRet(); camSum(S.camC); if (d.rq.on) $('#rqD').focus(); };
    $('#rqD').onchange = function () { d.rq.date = this.value; camSum(S.camC); };
    $('#rqT').onchange = function () { d.rq.time = this.value; camSum(S.camC); };
    $('#rqN').oninput = function () { d.rq.note = this.value; };
  }
  $('#rqF').hidden = !d.rq.on;
  $('#rqD').value = d.rq.date || ''; $('#rqT').value = d.rq.time || ''; $('#rqN').value = d.rq.note || '';
  if (r && r.tm) $('#rqD').min = msDay(r.tm.pick);
}
function pickStart(c, s) {
  var g = S.settings, d = S.d;
  if (!s) return;
  if (!d.ship) { $('#segShip').scrollIntoView({ block: 'center', behavior: 'smooth' }); return toast('กรุณาเลือกการรับกล้องก่อน', false); }
  var list = c.packages.map(function (p) { return p.days; }).sort(function (a, b) { return a - b; });
  var back = d.picking && d.start && s > d.start, n = back ? diffD(d.start, s) : list[0] || 1;
  if (back && list.indexOf(n) < 0) return toast('ไม่มีแพ็กเกจเช่า ' + n + ' วัน (มี ' + list.join(', ') + ' วัน)', false);
  var er = startErr(c, g, back ? d.start : s, n, d.early);
  if (er) return toast(er, false);
  if (!back) d.start = s;
  d.days = n; d.picking = !back; S.calM = s.slice(0, 7);
  $$('.pkb').forEach(function (x) { x.setAttribute('aria-pressed', +x.dataset.days === n); });
  drawCal(c); drawTimes(); camSum(c);
}
function drawCal(c) {
  var g = S.settings, d = S.d, el = $('#calg');
  if (!el) return;
  var m0 = ymd(S.calM + '-01'), y = m0.getUTCFullYear(), mo = m0.getUTCMonth();
  $('#calT').textContent = MONF[mo] + ' ' + (y + 543);
  $('#calP').disabled = S.calM <= S.today.slice(0, 7);
  var lastPk = Math.max.apply(null, c.packages.map(function (p) { return p.days; }).concat(1));
  $('#calN').disabled = S.calM >= addD(S.today, (Number(g.maxAhead) || 90) + lastPk).slice(0, 7);
  var hint = $('#calHint');
  if (hint) hint.textContent = d.picking ? 'ตอนนี้แตะวันคืนได้เลย' : d.start ? 'เช่า ' + d.days + ' วัน · รับ ' + thD(d.start, true) + ' คืน ' + thD(addD(d.start, d.days), true) : 'แตะวันรับก่อน';
  var r = rangeOf(d, g), minS = addD(S.today, Number(g.minLead) || 0), maxS = addD(S.today, Number(g.maxAhead) || 90);
  var nd = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate(), off = m0.getUTCDay();
  var h = WD.map(function (w) { return '<span class="wd">' + w.replace('.', '') + '</span>'; }).join('');
  for (var i = 0; i < off; i++) h += '<span></span>';
  for (var k = 1; k <= nd; k++) {
    var day = S.calM + '-' + ('0' + k).slice(-2), cls = 'cd', lab = thD(day, true);
    var sl = day >= minS && day <= maxS ? slotsOf(c, g, day, d.days || 1, d.early) : [], nOk = sl.filter(function (x) { return x.ok; }).length;
    var full = sl.length && !nOk, part = nOk && nOk < sl.length;
    var n = d.picking && d.start && day > d.start ? diffD(d.start, day) : 0;
    var canBack = n && c.packages.some(function (p) { return p.days === n; });
    if (r && day === r.start) { cls += ' st'; lab += ' วันเริ่มเช่า'; }
    else if (canBack) { var bad = startErr(c, g, d.start, n, d.early); cls += bad ? ' full' : ' free'; lab += bad ? ' ถูกจองแล้ว' : ' เลือกเป็นวันคืน'; }
    else if (r && !d.picking && day > r.start && day <= r.end) { cls += ' in'; lab += ' ช่วงที่เช่า'; }
    else if (r && d.early && day === r.pickDate) { cls += ' ear'; lab += ' รับกล้องล่วงหน้า'; }
    else if (day < minS || day > maxS) { cls += ' past'; lab += ' เลือกไม่ได้'; }
    else if (full) { cls += ' full'; lab += ' ถูกจองแล้ว'; }
    else if (part) { cls += ' free part'; lab += ' ว่างบางเวลา'; }
    else { cls += ' free'; lab += ' ว่าง'; }
    if (day === S.today) cls += ' today';
    var dis = cls.indexOf('past') > 0 || cls.indexOf('full') > 0;
    var bg = r && day === r.start ? 'var(--primary)' : r && !d.picking && day === r.end ? '#c40000' : r && !d.picking && day > r.start && day < r.end ? 'var(--primary)' : '';
    if (bg === '#c40000') lab += ' วันคืน';
    h += '<button class="' + cls + '"' + (bg ? ' style="background:' + bg + ';color:#fff"' : '') + ' data-day="' + day + '" aria-label="' + esc(lab) + '"' + (dis ? ' aria-disabled="true"' : '') + '>' + k + '</button>';
  }
  el.innerHTML = h;
  $$('.cd', el).forEach(function (b) { b.onclick = function () {
    if (b.classList.contains('past')) return toast('วันนี้เลือกไม่ได้', false);
    if (b.classList.contains('full')) return toast('วันนี้กล้องรุ่นนี้ไม่ว่างทุกเวลารับ', false);
    pickStart(c, b.dataset.day);
  }; });
}
function camSum(c) {
  var g = S.settings, d = S.d, r = rangeOf(d, g), pk = c.packages.filter(function (p) { return p.days === d.days; })[0];
  if (!pk) { $('#camSum').innerHTML = ''; return; }
  $('#camSum').innerHTML = filmTag(c) + '<div class="sum"><div class="ln"><span>' + esc(c.name) + ' × ' + pk.days + ' วัน</span><span>' + money(pk.price) + '</span></div>' +
    (c.deposit ? '<div class="ln"><span style="color:#c40000;font-weight:700">ค่ามัดจำ (คืนเมื่อคืนกล้อง)</span><span style="color:#c40000;font-weight:700">' + money(c.deposit) + '</span></div>' : '') +
    '<div class="ln"><span>นับวันเช่า</span><span>' + (r ? thD(r.start, true) + ' → ' + thD(r.end, true) : 'ยังไม่ได้เลือกวัน') + '</span></div>' +
    '<div class="ln"><span>รับกล้อง</span><span>' + (r ? thD(r.pickDate, true) + (d.time ? ' ' + d.time + ' น.' : '') : '-') + '</span></div>' +
    '<div class="ln"><span>คืนกล้อง</span><span>' + retTxt(r) + '</span></div>' + rqLine(d, g) +
    '<div class="tot"><span class="h3">รวม</span><b>' + money(pk.price + c.deposit) + '</b></div>' +
    '<p class="xs muted" style="margin:6px 0 0">* ยังไม่รวมค่าส่ง / ส่วนลดโปรโมชั่น เลือกได้ในหน้าถัดไป</p></div>';
}
function zoom(u) {
  var z = document.createElement('div'); z.className = 'zoom'; z.setAttribute('role', 'dialog'); z.setAttribute('aria-label', 'ภาพขยาย');
  z.innerHTML = '<img src="' + esc(u) + '" alt=""><button aria-label="ปิด">' + ic('x') + '</button>';
  function close() { z.remove(); document.removeEventListener('keydown', k); }
  function k(e) { if (e.key === 'Escape') close(); }
  z.onclick = close; document.addEventListener('keydown', k); document.body.appendChild(z); $('button', z).focus();
}

// ---------- ข้อมูลผู้เช่า + รับ-ส่ง + เอกสาร + โปร ----------
var SHIPIC = { pickup: 'store', meet: 'pin', delivery: 'truck', grab: 'bike', lineman: 'bike' };
function shipPromo(p) { return !!p && (p.type === 'ship' || (p.type === 'baht' && /ค่าส่ง|ส่งฟรี/.test(p.name))); }
function promoDis(p, rent, fee) { return shipPromo(p) ? Math.min(Number(p.value) || 0, fee) : p.type === 'pct' ? Math.round(rent * p.value / 100) : Math.min(p.value, rent); }
function calc(c, d, g) {
  var pk = c.packages.filter(function (p) { return p.days === d.days; })[0] || { price: 0 };
  var rent = pk.price, dis = 0, pr = (g.promos || []).filter(function (p) { return p.id === d.promoId; })[0];
  var fee = d.ship === 'meet' ? Number(g.ship.meet.fee) || 0 : d.ship === 'delivery' && d.quote ? d.quote.fee : 0;
  if (pr) dis = promoDis(pr, rent, fee);
  var film = filmQty(c, d) * FILM_PRICE;
  return { rent: rent, dis: dis, promo: pr, deposit: c.deposit, fee: fee, film: film, total: rent - dis + c.deposit + fee + film };
}
function vForm() {
  needInit(function () {
    var d = S.d, c = d && camById(d.camId);
    if (!c || !d.ship || !d.start || !d.time) return go('home', {}, true);
    drawForm(c);
  });
}
function drawForm(c) {
  var g = S.settings, d = S.d, r = rangeOf(d, g);
  var ships = [d.ship];
  main.innerHTML = backBtn('กลับไปเลือกวัน') + steps(3) +
    '<div class="card"><h1 class="h2">ข้อมูลผู้เช่า</h1><p class="sec-d">' + esc(c.name) + ' · ' + thD(r.start) + ' → ' + thD(r.end) + ' (' + d.days + ' วัน)</p>' +
    '<div class="stack"><label class="fld"><span class="lb">ชื่อ-นามสกุล <span class="req">*</span></span><input class="in" id="fName" autocomplete="name" value="' + esc(d.name) + '"></label>' +
    '<div class="grid2"><label class="fld"><span class="lb">เบอร์โทร <span class="req">*</span></span><input class="in" id="fPhone" type="tel" inputmode="numeric" autocomplete="tel" placeholder="08X-XXX-XXXX" value="' + esc(d.phone) + '"></label>' +
    '<label class="fld"><span class="lb">LINE ID <span class="req">*</span></span><input class="in" id="fLine" autocomplete="off" value="' + esc(d.lineId) + '"><span class="hint">ร้านจะใช้ติดต่อเรื่องนัดรับ-คืนกล้อง</span></label></div></div>' +
    '<hr class="sep"><h2 class="sec-t">วิธีรับกล้อง</h2><p class="sec-d">ถ้าต้องการเปลี่ยน กด "กลับไปเลือกวัน"</p><div class="opts" id="ships"></div><div id="shipSub"></div>' +
    (filmTag(c) ? '<hr class="sep"><h2 class="sec-t">ฟิล์ม</h2><p class="sec-d">ใบละ ' + money(FILM_PRICE) + ' · ไม่ซื้อใส่ 0</p><div class="row" style="gap:10px;align-items:center"><button type="button" class="btn out" data-film="-1" aria-label="ลดฟิล์ม">−</button><input class="in" id="fFilm" type="number" inputmode="numeric" min="0" max="' + FILM_MAX + '" value="' + filmQty(c, d) + '" aria-label="จำนวนฟิล์ม" style="width:90px;text-align:center"><button type="button" class="btn out" data-film="1" aria-label="เพิ่มฟิล์ม">+</button><span>ใบ</span></div>' : '') +
    '<hr class="sep"><h2 class="sec-t">เอกสารยืนยันตัวตน</h2><p class="sec-d">ใช้ยืนยันตัวตนก่อนรับกล้องเท่านั้น ร้านเก็บเป็นความลับ</p><div class="stack" id="docs"></div>' +
    '<hr class="sep"><h2 class="sec-t">โปรโมชั่น</h2>' + ((g.promos || []).length ? '' : '<div style="background:#ffe234;color:#c40000;border:2px solid #c40000;border-radius:14px;padding:14px;text-align:center;font-size:19px;font-weight:700">' + (Number(g.ship.meet.fee) ? 'โปรเปิดร้าน ส่งคลองหกเพียง ' + money(g.ship.meet.fee) : 'โปรเปิดร้าน ส่งฟรี ราชมงคลคลองหก') + '</div>') +
    ((g.promos || []).length ? '<p class="sec-d" style="margin-top:12px">แตะเลือกโปรที่ต้องการใช้ (เลือกได้ 1 โปร)</p><div class="opts" id="promos"></div><div id="proofBox"></div>' : '') +
    '<hr class="sep"><div id="fSum"></div>' +
    (g.terms ? '<label class="chk" style="margin-top:10px"><input type="checkbox" id="fAgree"><span class="sm">ยอมรับเงื่อนไขการเช่า<br><span class="muted" style="white-space:pre-wrap">' + esc(g.terms) + '</span></span></label>' : '') +
    '<div class="nextbar"><button class="btn pri lg block" id="fNext">ไปต่อ: ตรวจสอบและยืนยันการจอง</button></div></div>';
  $('#back').onclick = function () { saveForm(); go('cam', { id: c.id }); };
  [['#fName', 'name'], ['#fPhone', 'phone'], ['#fLine', 'lineId']].forEach(function (x) { $(x[0]).oninput = function () { d[x[1]] = this.value; }; });
  drawShips(c, ships); drawDocs(); drawPromos(c); fSum(c);
  if ($('#fFilm')) {
    $('#fFilm').oninput = function () { d.film = this.value; fSum(c); };
    $('#fFilm').onchange = function () { d.film = this.value = filmQty(c, d); fSum(c); };
    $$('[data-film]').forEach(function (b) { b.onclick = function () { d.film = filmQty(c, d) + Number(b.dataset.film); d.film = $('#fFilm').value = filmQty(c, d); fSum(c); }; });
  }
  $('#fNext').onclick = function () { submitForm(c); };
}
function saveForm() { var d = S.d; if (!d) return; lsSet('ld_me', { name: d.name, phone: d.phone, lineId: d.lineId, address: d.address }); }
function drawShips(c, ships) {
  var g = S.settings, d = S.d;
  $('#ships').innerHTML = ships.map(function (k) {
    var sub = k === 'pickup' ? (g.shopPlace || 'รับที่ร้านตามนัด') : k === 'meet' ? 'เวลา ' + MEET_FROM + '–' + MEET_TO + ' น.' :
      k === 'delivery' ? 'ค่าส่งคิดตามระยะทางจาก Google Maps' + (g.ship.delivery.maxKm ? ' (ไม่เกิน ' + g.ship.delivery.maxKm + ' กม.)' : '') : 'ร้านเรียกรถส่งให้ ลูกค้าจ่ายค่าส่งกับคนขับเอง';
    var fee = k === 'meet' ? (Number(g.ship.meet.fee) ? '+' + money(g.ship.meet.fee) : 'ฟรี') : k === 'pickup' ? 'ฟรี' : k === 'delivery' ? (d.quote ? '+' + money(d.quote.fee) : 'ตามระยะทาง') : 'จ่ายเอง';
    var lab = METHOD_NAME[k];
    return '<button class="opt" data-ship="' + k + '" aria-pressed="' + (d.ship === k) + '"><span class="oi">' + ic(SHIPIC[k], 's20') + '</span><span style="flex:1;min-width:0"><b>' + lab + '</b><span>' + esc(sub) + '</span></span><span class="fee">' + fee + '</span></button>';
  }).join('');
  $$('[data-ship]').forEach(function (b) { b.onclick = function () { d.ship = b.dataset.ship; drawShips(c, ships); fSum(c); }; });
  var sub = '';
  if (d.ship === 'delivery' || d.ship === 'grab' || d.ship === 'lineman') {
    sub = '<div class="sub-in"><label class="fld"><span class="lb">ที่อยู่จัดส่ง <span class="req">*</span></span><textarea class="in" id="fAddr" autocomplete="street-address" placeholder="บ้านเลขที่ หมู่บ้าน/คอนโด ถนน ตำบล อำเภอ จังหวัด รหัสไปรษณีย์ + จุดสังเกต">' + esc(d.address) + '</textarea></label>' +
      (d.ship === 'delivery' ? '<div class="row wrapf" style="margin-top:10px;gap:8px"><button class="btn out sm" id="gps">' + ic('gps', 's18') + 'ใช้ตำแหน่งปัจจุบัน</button><button class="btn soft sm" id="quote">' + ic('map', 's18') + 'คำนวณค่าส่ง</button></div><div id="qOut" style="margin-top:10px"></div>'
        : '<p class="hint" style="margin-top:8px">ร้านจะเรียกแมสส่งกล้องให้ตามวันเวลาที่เลือก ค่าส่งลูกค้าจ่ายกับคนขับเอง (ไม่รวมในยอดโอน)</p>') + '</div>';
  }
  if (d.ship === 'meet') sub = '<div class="sub-in"><label class="fld"><span class="lb">นัดรับที่ไหน <span class="req">*</span></span><input class="in" id="fMeet" placeholder="เช่น ชื่อหอ / อาคาร แถว ม.ราชมงคล คลองหก" value="' + esc(d.meet) + '"></label></div>';
  $('#shipSub').innerHTML = sub;
  if ($('#fMeet')) $('#fMeet').oninput = function () { d.meet = this.value; };
  if ($('#fAddr')) $('#fAddr').oninput = function () { d.address = this.value; if (d.quote && !d.lat) { d.quote = null; qOut(c); fSum(c); } };
  if ($('#quote')) {
    $('#quote').onclick = function () { getQuote(c, { address: d.address, lat: d.lat, lng: d.lng }, this); };
    $('#gps').onclick = function () {
      var btn = this;
      if (!navigator.geolocation) return toast('มือถือนี้ใช้ตำแหน่งไม่ได้ กรุณาพิมพ์ที่อยู่แทน', false);
      setLoading(btn, true, 'กำลังหาตำแหน่ง…');
      navigator.geolocation.getCurrentPosition(function (p) {
        setLoading(btn, false);
        d.lat = p.coords.latitude; d.lng = p.coords.longitude;
        getQuote(c, { lat: d.lat, lng: d.lng, address: d.address }, $('#quote'));
      }, function () { setLoading(btn, false); toast('หาตำแหน่งไม่ได้ (อาจไม่ได้อนุญาต) กรุณาพิมพ์ที่อยู่แล้วกด "คำนวณค่าส่ง"', false); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 });
    };
    qOut(c);
  }
}
function getQuote(c, q, btn) {
  var d = S.d;
  if (!q.lat && String(q.address || '').trim().length < 10) return markBad($('#fAddr'), 'กรุณาพิมพ์ที่อยู่ให้ละเอียด แล้วกดคำนวณค่าส่ง');
  setLoading(btn, true, 'กำลังคำนวณ…');
  call('shipQuote', q).then(function (r) {
    setLoading(btn, false);
    d.quote = r;
    if (!String(d.address || '').trim() && r.to) { d.address = r.to; $('#fAddr').value = r.to; }
    qOut(c); drawShipsFee(c); fSum(c);
  }).catch(function (e) { setLoading(btn, false); d.quote = null; qOut(c); fSum(c); toast(niceErr(e), false); });
}
function drawShipsFee(c) { var b = $('[data-ship="delivery"] .fee'); if (b) b.textContent = S.d.quote ? '+' + money(S.d.quote.fee) : 'ตามระยะทาง'; }
function qOut(c) {
  var q = S.d.quote, el = $('#qOut'); if (!el) return;
  if (!q) { el.innerHTML = '<p class="hint">กด "คำนวณค่าส่ง" เพื่อดูระยะทางและค่าส่งจาก Google Maps' + (S.d.lat ? ' (ใช้ตำแหน่งปัจจุบันของคุณ)' : '') + '</p>'; return; }
  el.innerHTML = '<div class="box ' + (q.tooFar ? 'dan' : 'ok') + '"><h4>' + ic(q.tooFar ? 'alert' : 'checkc', 's18') + (q.tooFar ? 'ไกลเกินระยะที่ร้านส่งได้' : 'ค่าส่ง ' + money(q.fee)) + '</h4>' +
    '<p>ระยะทาง ' + q.km + ' กม.' + (q.to ? '\nปลายทาง: ' + esc(q.to) : '') + (q.tooFar ? '\nร้านส่งเองได้ไม่เกิน ' + q.maxKm + ' กม. กรุณาเลือกส่งผ่าน Grab / LINE MAN' : '') + '</p>' +
    '<a class="sm" href="' + esc(q.map) + '" target="_blank" rel="noopener">ดูเส้นทางใน Google Maps</a></div>';
}
function upSlot(id, label, hint, req, val) {
  return '<label class="up' + (val ? ' done' : '') + '" id="' + id + '"><span class="th">' + (val ? '<img src="' + esc(val) + '" alt="">' : ic('upload', 's20')) + '</span>' +
    '<span style="flex:1;min-width:0"><b>' + esc(label) + (req ? ' <span class="req">*</span>' : '') + '</b><span>' + (val ? '✓ แนบแล้ว · แตะเพื่อเปลี่ยนรูป' : esc(hint || 'แตะเพื่อถ่ายรูปหรือเลือกรูป')) + '</span></span>' +
    '<input type="file" accept="image/*"></label>' +
    (/แคป/.test(label) ? '' : '<label class="btn out block" id="shot_' + id + '" style="margin-top:-4px">' + ic('camera', 's20') + 'เปิดกล้องถ่ายรูป<input type="file" accept="image/*" capture="environment" hidden></label>');
}
function bindUp(id, cb) {
  var el = $('#' + id); if (!el) return;
  var pick = function () {
    var f = this.files && this.files[0]; if (!f) return;
    var done = busy('กำลังเตรียมรูป…', 'ย่อรูปให้ส่งได้เร็วขึ้น');
    compress(f, 1400, 0.82).then(function (u) { done(); cb(u); }).catch(function (e) { done(); toast(niceErr(e), false); });
  };
  $('input', el).onchange = pick;
  if ($('#shot_' + id)) $('#shot_' + id + ' input').onchange = pick;
}
function drawDocs() {
  var g = S.settings, d = S.d;
  $('#docs').innerHTML = (g.docs || []).map(function (x) {
    return (x.hint ? '<div class="box info sm" style="margin-bottom:-4px">' + esc(x.hint) + '</div>' : '') + upSlot('doc_' + x.key, 'แนบรูป' + x.label, 'แตะเพื่อถ่ายรูปหรือเลือกรูป', x.req, d.docs[x.key]);
  }).join('') || '<p class="hint">ร้านไม่ได้ขอเอกสารเพิ่ม</p>';
  (g.docs || []).forEach(function (x) { bindUp('doc_' + x.key, function (u) { d.docs[x.key] = u; drawDocs(); }); });
}
function drawPromos(c) {
  var g = S.settings, d = S.d;
  if (!$('#promos')) return;
  var x = calc(c, d, g), rent = x.rent;
  $('#promos').innerHTML = '<button class="opt" data-pr="" aria-pressed="' + !d.promoId + '"><span class="oi">−</span><span><b>ไม่ใช้โปรโมชั่น</b></span></button>' +
    g.promos.map(function (p) {
      var dis = promoDis(p, rent, x.fee);
      return '<button class="opt" data-pr="' + esc(p.id) + '" aria-pressed="' + (d.promoId === p.id) + '"><span class="oi">' + (p.type === 'pct' ? '%' : '฿') + '</span><span style="flex:1;min-width:0"><b>' + esc(p.name) + '</b><span>' +
        (shipPromo(p) ? 'ลดค่าส่ง ' + money(p.value) + (x.fee ? '' : ' (ใช้เมื่อมีค่านัดรับ)') : p.type === 'pct' ? 'ลด ' + p.value + '% จากค่าเช่า' : 'ลด ' + money(p.value)) + (p.once ? ' · ใช้ได้ 1 ครั้ง / คน' : '') + (p.note ? ' · ' + esc(p.note) : '') + '</span></span><span class="fee" style="color:#c2410c">−' + money(dis) + '</span></button>';
    }).join('');
  $$('[data-pr]').forEach(function (b) { b.onclick = function () { d.promoId = b.dataset.pr; if (!d.promoId) d.proof = ''; drawPromos(c); fSum(c); }; });
  var pr = g.promos.filter(function (p) { return p.id === d.promoId; })[0];
  $('#proofBox').innerHTML = pr && pr.proof ? '<div style="margin-top:12px">' + (pr.note ? '<div class="box info sm" style="margin-bottom:10px">' + esc(pr.note) + '</div>' : '') + upSlot('proof', 'แนบรูปหลักฐานโปร ' + pr.name, 'เช่น รูปบัตรนักเรียน / นักศึกษา', true, d.proof) + '</div>' : '';
  bindUp('proof', function (u) { d.proof = u; drawPromos(c); });
}
function sumHtml(c, d, g, x) {
  var r = rangeOf(d, g);
  return filmTag(c) + '<div class="sum"><div class="ln"><span>' + esc(c.name) + ' × ' + d.days + ' วัน</span><span>' + money(x.rent) + '</span></div>' +
    (x.dis ? '<div class="ln dis"><span>' + (shipPromo(x.promo) ? 'ส่วนลดค่าส่ง' : 'ส่วนลด') + ' (' + esc(x.promo.name) + ')</span><span>−' + money(x.dis) + '</span></div>' : '') +
    (x.deposit ? '<div class="ln"><span style="color:#c40000;font-weight:700">ค่ามัดจำ (คืนเมื่อคืนกล้อง)</span><span style="color:#c40000;font-weight:700">' + money(x.deposit) + '</span></div>' : '') +
    (x.film ? '<div class="ln"><span>ฟิล์ม ' + filmQty(c, d) + ' ใบ</span><span>' + money(x.film) + '</span></div>' : '') +
    (d.ship ? '<div class="ln"><span>ค่าส่ง / นัดรับ</span><span>' + (d.ship === 'grab' || d.ship === 'lineman' ? 'จ่ายกับคนขับ' : d.ship === 'delivery' && !d.quote ? 'ยังไม่ได้คำนวณ' : money(x.fee)) + '</span></div>' : '') +
    '<div class="ln"><span>นับวันเช่า</span><span>' + thD(r.start, true) + ' → ' + thD(r.end, true) + '</span></div>' +
    '<div class="ln"><span>รับกล้อง</span><span>' + thD(r.pickDate, true) + ' ' + d.time + ' น.</span></div>' +
    '<div class="ln"><span>คืนกล้อง</span><span>' + retTxt(r) + '</span></div>' + rqLine(d, g) +
    '<div class="tot"><span class="h3">ยอดที่ต้องโอน</span><b>' + money(x.total) + '</b></div></div>';
}
function fSum(c) { $('#fSum').innerHTML = sumHtml(c, S.d, S.settings, calc(c, S.d, S.settings)); }

function submitForm(c) {
  var g = S.settings, d = S.d;
  d.name = $('#fName').value.trim(); d.phone = digits($('#fPhone').value); d.lineId = $('#fLine').value.trim();
  if (d.name.length < 2) return markBad($('#fName'), 'กรุณากรอกชื่อ-นามสกุล');
  if (!/^0\d{9}$/.test(d.phone)) return markBad($('#fPhone'), 'เบอร์โทรต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0');
  if (!d.lineId) return markBad($('#fLine'), 'กรุณากรอก LINE ID');
  if (!d.ship) { $('#ships').scrollIntoView({ block: 'center', behavior: 'smooth' }); return toast('กรุณาเลือกวิธีรับกล้อง', false); }
  if ((d.ship === 'delivery' || d.ship === 'grab' || d.ship === 'lineman') && d.address.trim().length < 10) return markBad($('#fAddr'), 'กรุณากรอกที่อยู่จัดส่งให้ครบ');
  if (d.ship === 'delivery' && !d.quote) return markBad($('#fAddr'), 'กรุณากด "คำนวณค่าส่ง" ก่อน');
  if (d.ship === 'delivery' && d.quote.tooFar) return toast('ที่อยู่นี้ไกลเกินระยะที่ร้านส่งได้ กรุณาเลือก Grab / LINE MAN', false);
  d.meet = d.ship === 'meet' ? $('#fMeet').value.trim() : '';
  if (d.ship === 'meet' && !d.meet) return markBad($('#fMeet'), 'กรุณากรอกว่านัดรับที่ไหน เช่น ชื่อหอ');
  var miss = (g.docs || []).filter(function (x) { return x.req && !d.docs[x.key]; })[0];
  if (miss) { var el = $('#doc_' + miss.key); el.classList.add('bad'); el.scrollIntoView({ block: 'center', behavior: 'smooth' }); return toast('กรุณาแนบรูป' + miss.label, false); }
  var pr = (g.promos || []).filter(function (p) { return p.id === d.promoId; })[0];
  if (pr && pr.proof && !d.proof) { var pe = $('#proof'); pe.classList.add('bad'); pe.scrollIntoView({ block: 'center', behavior: 'smooth' }); return toast('กรุณาแนบรูปหลักฐานสำหรับโปร ' + pr.name, false); }
  if ($('#fAgree') && !$('#fAgree').checked) { $('#fAgree').scrollIntoView({ block: 'center', behavior: 'smooth' }); return toast('กรุณาติ๊กยอมรับเงื่อนไขการเช่า', false); }
  saveForm();
  var x = calc(c, d, g), r = rangeOf(d, g);
  var shipTxt = METHOD_NAME[d.ship];
  ask({
    title: 'ตรวจสอบก่อนยืนยันการจอง', ok: 'ยืนยันการจอง', cancel: 'กลับไปแก้ไข',
    html: '<dl class="kv"><dt>กล้อง</dt><dd><b>' + esc(c.name) + '</b> · ' + d.days + ' วัน</dd><dt>ผู้เช่า</dt><dd>' + esc(d.name) + ' · ' + esc(d.phone) + '</dd>' +
      '<dt>วิธีรับ</dt><dd>' + esc(shipTxt) + (d.meet ? '<br>นัดที่ ' + esc(d.meet) : '') + '</dd>' + (d.address && d.ship !== 'pickup' && d.ship !== 'meet' ? '<dt>ที่อยู่</dt><dd>' + esc(d.address) + '</dd>' : '') +
      '<dt>เอกสาร</dt><dd>แนบแล้ว ' + Object.keys(d.docs).length + ' รูป</dd></dl><div style="margin-top:12px">' + sumHtml(c, d, g, x) + '</div>' +
      '<p class="sm muted" style="margin:12px 0 0">กดยืนยันแล้วจะไปหน้าชำระเงิน ร้านกันคิวเวลาที่เลือกไว้ให้ ' + g.holdMin + ' นาที</p>'
  }).then(function (y) {
    if (!y) return;
    var docs = {}; Object.keys(d.docs).forEach(function (k) { docs[k] = b64of(d.docs[k]); });
    var done = busy('กำลังส่งการจอง…', 'กำลังอัปโหลดรูปเอกสาร กรุณาอย่าปิดหน้านี้');
    call('createBooking', {
      cameraId: c.id, days: d.days, start: d.start, pickupMode: d.early ? 'early' : 'first', pickupTime: d.time,
      retReq: rqOn(d, g) ? { date: d.rq.date, time: d.rq.time, note: d.rq.note || '' } : null,
      name: d.name, phone: d.phone, lineId: d.lineId, ship: d.ship, address: d.address, lat: d.lat, lng: d.lng, meetNote: d.meet, filmQty: filmQty(c, d),
      docs: docs, promoId: shipPromo(pr) && !x.dis ? '' : d.promoId || '', promoProof: d.proof ? b64of(d.proof) : ''
    }).then(function (res) {
      done();
      var l = lsGet('ld_bk', []).filter(function (o) { return o.code !== res.code; });
      l.unshift({ code: res.code, token: res.token, st: 'pending' }); lsSet('ld_bk', l.slice(0, 30));
      S.d = null; S.cal = {};
      go('bk', { code: res.code, token: res.token }, true);
    }).catch(function (e) { done(); ask({ title: 'จองไม่สำเร็จ', text: niceErr(e), ok: 'ตกลง', cancel: false }); if (/ถูกจอง/.test(niceErr(e))) S.cal = {}; });
  });
}

// ---------- การจอง: ชำระเงิน / ตั๋ว ----------
var ST = { pending: ['รอชำระเงิน / แนบสลิป', 'b-warn'], paid: ['ชำระแล้ว · รอรับกล้อง', 'b-ok'], out: ['รับกล้องแล้ว · กำลังเช่า', 'b-pri'],
  returned: ['คืนกล้องแล้ว', 'b-neu'], expired: ['หมดเวลาชำระเงิน', 'b-dan'], cancelled: ['ยกเลิกแล้ว', 'b-dan'] };
ST.wait = ['รอร้านรับจอง', 'b-warn'];
function waiting(v) { return v.status === 'paid' && v.acked === false; }
function stBadge(s) { var x = ST[s] || [s, 'b-neu']; return '<span class="badge ' + x[1] + '">' + esc(x[0]) + '</span>'; }
function remember(v) {
  var l = lsGet('ld_bk', []), ch = false;
  l.forEach(function (o) { if (o.code === v.code && o.st !== v.status) { o.st = v.status; ch = true; } });
  if (ch) { lsSet('ld_bk', l); drawNav(); }
}
function vBk(p) {
  if (!p.code || !p.token) return go('mine', {}, true);
  main.innerHTML = steps(4) + '<div class="sk" style="height:420px"></div>';
  call('getBooking', p.code, p.token).then(function (v) { remember(v); drawBk(v, p); }).catch(function (e) {
    main.innerHTML = errBox(e); $('#retry').onclick = render;
  });
}
function drawBk(v, p) {
  if (v.status === 'pending') return drawPay(v, p);
  if (waiting(v)) return drawWait(v, p);
  var ok = v.status === 'paid' || v.status === 'out' || v.status === 'returned';
  var pick = { pickup: 'รับเองที่ร้าน', meet: 'นัดรับ', delivery: 'ร้านส่งให้', grab: 'ส่งผ่าน Grab', lineman: 'ส่งผ่าน LINE MAN' }[v.ship] || v.shipLabel;
  main.innerHTML = (ok ? steps(5) : '') +
    (ok ? '<div style="text-align:center;margin:4px 0 14px"><h1 class="h1">จองสำเร็จ ' + ic('camera') + '</h1><p class="muted" style="margin:2px 0 0">แคปหน้าจอนี้เก็บไว้เป็นหลักฐาน หรือส่งให้ร้านทางแชท</p></div>'
      : '<div class="box dan" style="margin-bottom:14px"><h4>' + ic('alert', 's18') + (v.status === 'expired' ? 'หมดเวลาชำระเงินแล้ว' : 'การจองนี้ถูกยกเลิก') + '</h4><p>' +
        (v.status === 'expired' ? 'ระบบปล่อยคิววันนี้ให้ลูกค้าท่านอื่นแล้ว ถ้ายังอยากเช่า กรุณาจองใหม่' + (v.contact ? '\nหากโอนเงินไปแล้ว ติดต่อร้าน: ' + v.contact : '') : (v.contact ? 'สอบถามร้าน: ' + v.contact : '')) + '</p></div>') +
    '<div class="ticket"><div class="tk-h"><div><small>TICKET</small><b>#' + esc(v.code) + '</b></div>' + stBadge(v.status) + '</div><div class="tk-b">' +
    '<div class="tk-cam"><span class="ti">' + (v.camera.img ? '<img src="' + esc(v.camera.img) + '" alt="">' : ic('camera')) + '</span><div><b class="h2" style="display:block">' + esc(v.camera.name) + '</b><span class="sm muted">' + esc([v.camera.brand, v.camera.subtitle].filter(String).join(' · ')) + '</span></div></div>' +
    '<div class="tk-g"><div><div class="k">รับกล้อง</div><div class="v">' + thD(v.pickupDate, true) + '<br>เวลา ' + esc(v.pickupTime) + ' น.</div></div>' +
    '<div><div class="k">นับวันเช่า (' + v.days + ' วัน)</div><div class="v">' + thD(v.start) + ' → ' + thD(addD(v.start, v.days)) + '</div></div>' +
    '<div class="tk-ret"><div class="k">' + ic('ret', 's16') + ' คืนกล้อง</div><div class="v">' + thD(v.returnDate, true) + ' ' + esc(v.returnTime) + ' น.</div>' + (v.retReq ? '<div class="sm">ขอคืน ' + rqView(v.retReq) + '</div>' : '') + '</div>' +
    '<div><div class="k">ผู้เช่า</div><div class="v">' + esc(v.name) + '</div></div><div><div class="k">เบอร์โทร</div><div class="v">' + esc(v.phone) + '</div></div>' +
    '<div class="full"><div class="k">วิธีรับกล้อง</div><div class="v">' + esc(pick) + (v.shipKm ? ' · ' + v.shipKm + ' กม.' : '') + '</div>' +
      (v.address ? '<div class="sm">' + esc(v.address) + '</div>' : '') + (v.meetNote ? '<div class="sm">นัดรับที่ ' + esc(v.meetNote) + '</div>' : '') + (v.ship === 'pickup' && v.shopPlace ? '<div class="sm">' + esc(v.shopPlace) + '</div>' : '') + '</div>' +
    (v.promo ? '<div class="full"><div class="k">โปรโมชั่น</div><div class="v">' + esc(v.promo.name) + ' (ลด ' + money(v.discount) + ')</div></div>' : '') +
    (v.film ? '<div><div class="k">ฟิล์ม</div><div class="v">' + v.film.qty + ' ใบ (' + money(v.film.price) + ')</div></div>' : '') +
    (v.deposit ? '<div><div class="k">ค่ามัดจำ (รวมในยอด)</div><div class="v">' + money(v.deposit) + '</div></div>' : '') +
    '<div><div class="k">ยอดรวม</div><div class="v num" style="font-size:20px;color:var(--primary-text)">' + money(v.total) + '</div></div>' +
    (v.slipAt ? '<div class="full"><div class="k">ชำระเงินเมื่อ</div><div class="v">' + thDate(v.slipAt) + '</div></div>' : '') +
    '</div></div></div>' +
    (ok ? '<div class="box info" style="margin-top:14px"><h4>' + ic('info', 's18') + 'ขั้นต่อไป</h4><p>ร้านได้รับการจองแล้ว จะติดต่อยืนยันนัดรับกล้องทางเบอร์โทร' + (v.lineId ? ' / LINE' : '') + (v.contact ? '\nติดต่อร้าน: ' + v.contact : '') + '</p></div>' : '') +
    '<div class="acts" style="margin-top:16px"><button class="btn out" id="toMine">การจองของฉัน</button><button class="btn pri" id="toHome">เช่ากล้องเพิ่ม</button></div>';
  $('#toMine').onclick = function () { go('mine'); };
  $('#toHome').onclick = function () { go('home'); };
}
function drawWait(v, p) {
  main.innerHTML = steps(4) +
    '<div class="card" style="text-align:center"><h1 class="h2">ส่งสลิปแล้ว รอร้านรับจอง</h1><p class="muted">เมื่อแอดมินกดรับจองแล้ว ข้อมูลการจองจะขึ้นที่หน้านี้</p>' +
    '<p style="margin:10px 0">' + stBadge('wait') + '</p><p class="sm">การจอง <b>' + esc(v.code) + '</b> · ' + esc(v.camera.name) + ' · ' + money(v.total) + '</p>' +
    (v.contact ? '<p class="sm muted">ติดต่อร้าน: ' + esc(v.contact) + '</p>' : '') + '</div>' +
    '<div class="acts" style="margin-top:16px"><button class="btn out" id="toMine">การจองของฉัน</button><button class="btn pri" id="wRe">เช็กสถานะอีกครั้ง</button></div>';
  $('#toMine').onclick = function () { go('mine'); };
  $('#wRe').onclick = function () { render(); };
}
function drawPay(v, p) {
  var pay = v.pay || {};
  var qr = pay.promptpay ? qrImg(ppPayload(pay.promptpay, v.total)) : '';
  main.innerHTML = steps(4) +
    '<div class="must" role="alert"><span class="mi">' + ic('alert', 's20') + '</span><div><b>สำคัญ! โอนเงินแล้ว ต้องกลับมาแนบสลิปที่หน้านี้</b>' +
    '<p>ถ้าโอนแล้วไม่แนบสลิป การจองจะ<u>ไม่สมบูรณ์</u> ร้านจะไม่ได้รับแจ้ง และระบบจะปล่อยคิวให้คนอื่นเมื่อหมดเวลา</p>' +
    '<p class="timer" id="timer"></p></div></div>' +
    '<div class="card" style="margin-top:14px"><div class="row between wrapf"><span class="sm muted">การจอง <b style="color:var(--ink)">' + esc(v.code) + '</b></span>' + stBadge('pending') + '</div>' +
    '<div class="amt"><small>ยอดที่ต้องโอน</small><b>' + money(v.total) + '</b></div>' +
    (qr ? '<div class="qr"><img src="' + qr + '" alt="QR พร้อมเพย์ ยอด ' + esc(money(v.total)) + '"></div><p class="pp">' + ic('qr', 's16') + 'สแกนจ่ายด้วยแอปธนาคาร · ยอดเงินใส่ไว้ให้แล้ว</p>' : '') +
    (pay.accountNo ? '<div class="acc" style="margin-top:14px"><span class="oi" style="width:40px;height:40px;border-radius:50%;background:var(--primary-soft);color:var(--primary);display:grid;place-items:center">' + ic('bank', 's20') + '</span>' +
      '<div style="flex:1;min-width:0">' + (/พาณิชย์|พานิช|กสิกร|กรุงไทย|กรุงเทพ|กรุงศรี|ออมสิน|ทหารไทย/.test(pay.accountName || '') ? '' : '<div class="xs muted">' + esc(pay.bankName || 'บัญชีธนาคาร') + '</div>') + '<div class="no">' + esc(pay.accountNo) + '</div><div class="sm">' + esc(pay.accountName || '') + '</div></div>' +
      '<button class="btn out sm" id="cpAcc">' + ic('copy', 's18') + 'คัดลอก</button></div>' : '') +
    (pay.promptpay ? '<div class="row between" style="margin-top:8px"><span class="sm muted">พร้อมเพย์ ' + esc(pay.promptpay) + '</span><button class="btn ghost sm" id="cpPp">' + ic('copy', 's18') + 'คัดลอก</button></div>' : '') +
    (!qr && !pay.accountNo ? '<div class="box warn">ร้านยังไม่ได้ใส่ข้อมูลบัญชี กรุณาติดต่อร้าน' + (v.contact ? ': ' + esc(v.contact) : '') + '</div>' : '') +
    '<hr class="sep"><h2 class="sec-t">แนบสลิปโอนเงิน</h2><p class="sec-d">หลักฐานการชำระเงิน · ถ่ายรูปหรือแคปหน้าจอสลิปจากแอปธนาคาร</p>' +
    '<div id="slipSlot"></div><button class="btn pri lg block" id="sendSlip" style="margin-top:12px" disabled>' + ic('send', 's20') + 'ส่งสลิปยืนยันการชำระเงิน</button></div>' +
    '<div class="card"><h2 class="sec-t">สรุปการจอง</h2><dl class="kv"><dt>กล้อง</dt><dd><b>' + esc(v.camera.name) + '</b> · ' + v.days + ' วัน</dd>' +
    '<dt>นับวันเช่า</dt><dd>' + thD(v.start, true) + ' → ' + thD(addD(v.start, v.days), true) + '</dd><dt>รับกล้อง</dt><dd>' + thD(v.pickupDate, true) + ' ' + esc(v.pickupTime) + ' น.</dd>' +
    '<dt>คืนกล้อง</dt><dd>' + thD(v.returnDate, true) + ' ' + esc(v.returnTime) + ' น.' + (v.retReq ? '<br><span class="sm">ขอคืน ' + rqView(v.retReq) + '</span>' : '') + '</dd><dt>ผู้เช่า</dt><dd>' + esc(v.name) + ' · ' + esc(v.phone) + '</dd>' +
    '<dt>วิธีรับ</dt><dd>' + esc(v.shipLabel) + '</dd></dl>' +
    '<div class="sum" style="margin-top:12px"><div class="ln"><span>ค่าเช่า</span><span>' + money(v.rent) + '</span></div>' +
    (v.discount ? '<div class="ln dis"><span>ส่วนลด (' + esc(v.promo ? v.promo.name : '') + ')</span><span>−' + money(v.discount) + '</span></div>' : '') +
    (v.deposit ? '<div class="ln"><span style="color:#c40000;font-weight:700">ค่ามัดจำ (คืนเมื่อคืนกล้อง)</span><span style="color:#c40000;font-weight:700">' + money(v.deposit) + '</span></div>' : '') +
    (v.shipFee ? '<div class="ln"><span>ค่าส่ง / นัดรับ</span><span>' + money(v.shipFee) + '</span></div>' : '') +
    '<div class="tot"><span class="h3">รวม</span><b>' + money(v.total) + '</b></div></div>' +
    '<p class="xs muted" style="margin:10px 0 0">หน้านี้เปิดกลับมาได้จากเมนู "การจองของฉัน"</p></div>';
  if ($('#cpAcc')) $('#cpAcc').onclick = function () { copyText(pay.accountNo); };
  if ($('#cpPp')) $('#cpPp').onclick = function () { copyText(pay.promptpay); };
  var slip = '';
  function drawSlip() {
    $('#slipSlot').innerHTML = upSlot('slip', 'แนบรูปสลิป', 'แตะเพื่อเลือกรูปสลิป', true, slip);
    $('#sendSlip').disabled = !slip;
    bindUp('slip', function (u) { slip = u; drawSlip(); });
  }
  drawSlip();
  $('#sendSlip').onclick = function () {
    var btn = this; setLoading(btn, true, 'กำลังส่งสลิป…');
    var done = busy('กำลังส่งสลิป…', 'กรุณาอย่าปิดหน้านี้');
    call('submitSlip', p.code, p.token, b64of(slip), 'image/jpeg').then(function (nv) {
      done(); remember(nv); toast('ส่งสลิปเรียบร้อย ร้านได้รับแจ้งแล้ว'); drawBk(nv, p); window.scrollTo(0, 0);
    }).catch(function (e) { done(); setLoading(btn, false); ask({ title: 'ส่งสลิปไม่สำเร็จ', text: niceErr(e), ok: 'ตกลง', cancel: false }); });
  };
  var end = new Date(v.expiresAt).getTime();
  function tick() {
    var s = Math.max(0, Math.floor((end - Date.now()) / 1000)), el = $('#timer');
    if (!el) return;
    el.textContent = s ? 'เหลือเวลาแนบสลิป ' + Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2) + ' นาที' : 'หมดเวลาแล้ว — ถ้าโอนแล้วยังแนบสลิปได้ ถ้าวันที่เลือกยังว่างอยู่';
  }
  tick(); S.timer = setInterval(tick, 1000);
}

// ---------- การจองของฉัน ----------
function vMine() {
  var l = lsGet('ld_bk', []);
  main.innerHTML = '<h1 class="h2" style="margin-bottom:12px">การจองของฉัน</h1><div class="list" id="mList">' + (l.length ? '<div class="sk" style="height:120px"></div>' : '') + '</div>' +
    '<div class="card" style="margin-top:16px"><h2 class="sec-t">ค้นหาการจอง</h2><p class="sec-d">ใช้เลขที่การจอง (เช่น LD261214-001) และเบอร์โทรที่ใช้จอง</p>' +
    '<div class="grid2"><label class="fld"><span class="lb">เลขที่การจอง</span><input class="in" id="qCode" autocapitalize="characters"></label><label class="fld"><span class="lb">เบอร์โทร</span><input class="in" id="qPhone" type="tel" inputmode="numeric"></label></div>' +
    '<button class="btn pri block" id="qGo" style="margin-top:12px">' + ic('search', 's20') + 'ค้นหา</button></div>';
  $('#qGo').onclick = function () {
    var code = $('#qCode').value.trim(), ph = digits($('#qPhone').value);
    if (!code) return markBad($('#qCode'), 'กรุณากรอกเลขที่การจอง');
    if (!/^0\d{9}$/.test(ph)) return markBad($('#qPhone'), 'เบอร์โทร 10 หลัก');
    var btn = this; setLoading(btn, true, 'กำลังค้นหา…');
    call('findBooking', code, ph).then(function (r) {
      var x = lsGet('ld_bk', []).filter(function (o) { return o.code !== r.code; }); x.unshift({ code: r.code, token: r.token, st: r.view.status }); lsSet('ld_bk', x.slice(0, 30));
      go('bk', { code: r.code, token: r.token });
    }).catch(function (e) { setLoading(btn, false); toast(niceErr(e), false); });
  };
  if (!l.length) { $('#mList').innerHTML = '<div class="empty">' + ic('cal') + '<p class="h3" style="color:var(--ink)">ยังไม่มีการจองในเครื่องนี้</p><p>จองกล้องแล้วรายการจะแสดงที่นี่</p><button class="btn pri" id="mGo">เลือกกล้องที่จะเช่า</button></div>'; $('#mGo').onclick = function () { go('home'); }; return; }
  call('myBookings', l).then(function (rows) {
    rows.forEach(remember);
    $('#mList').innerHTML = rows.length ? rows.map(function (v) {
      return '<button class="bk" data-code="' + esc(v.code) + '" style="text-align:left;cursor:pointer;width:100%"><div class="t"><span class="th">' + (v.camera.img ? '<img src="' + esc(v.camera.img) + '" alt="">' : ic('camera')) + '</span>' +
        '<div style="flex:1;min-width:0"><div class="row between wrapf" style="gap:6px"><b>' + esc(v.camera.name) + '</b>' + stBadge(waiting(v) ? 'wait' : v.status) + '</div>' +
        '<div class="sm muted">' + esc(v.code) + ' · ' + thD(v.start) + ' → ' + thD(addD(v.start, v.days)) + '</div><div class="sm">คืน ' + thD(v.returnDate, true) + ' ' + esc(v.returnTime) + ' น.' + (v.retReq && v.retReq.status === 'pending' ? ' (ขอเปลี่ยน · รออนุมัติ)' : '') + ' · ' + money(v.total) + '</div>' +
        (v.status === 'pending' ? '<div class="sm" style="color:#9a3412;font-weight:600">' + ic('alert', 's16') + ' ยังไม่ได้แนบสลิป — แตะเพื่อชำระเงิน</div>' : '') + '</div></div></button>';
    }).join('') : '<div class="empty"><p>ไม่พบการจอง</p></div>';
    $$('#mList [data-code]').forEach(function (b) { b.onclick = function () { var o = l.filter(function (x) { return x.code === b.dataset.code; })[0]; go('bk', { code: o.code, token: o.token }); }; });
  }).catch(function (e) { $('#mList').innerHTML = errBox(e); $('#retry').onclick = render; });
}

// ---------- แอดมิน ----------
function aCall(fn) {
  var args = Array.prototype.slice.call(arguments, 1);
  return call.apply(null, [fn, S.admin].concat(args)).catch(function (e) {
    if (e.auth) { S.admin = ''; lsSet('ld_admin_tok', ''); render(); }
    throw e;
  });
}
function vAdmin() {
  if (!S.admin) return drawLogin();
  main.innerHTML = '<div class="sk" style="height:400px"></div>';
  aCall('adminData').then(function (d) { S.ad = d; drawAdmin(); }).catch(function (e) { if (!e.auth) { main.innerHTML = errBox(e); $('#retry').onclick = render; } });
}
function drawLogin() {
  main.innerHTML = '<div class="card" style="max-width:440px;margin:24px auto"><div class="sk" style="height:120px"></div></div>';
  call('adminStatus').then(function (st) {
    var setup = !st.hasPassword;
    main.innerHTML = '<div class="card" style="max-width:440px;margin:24px auto"><h1 class="h2">' + ic('lock', 's20') + ' ' + (setup ? 'ตั้งรหัสผ่านแอดมินครั้งแรก' : 'เข้าสู่ระบบแอดมิน') + '</h1>' +
      '<div class="stack" style="margin-top:14px">' + (setup ? '<label class="fld"><span class="lb">รหัสตั้งค่า (ได้จากผู้ดูแลระบบ)</span><input class="in" id="lCode" autocapitalize="characters" autocomplete="off"></label>' : '') +
      '<label class="fld"><span class="lb">' + (setup ? 'รหัสผ่านใหม่' : 'รหัสผ่าน') + '</span><input class="in" id="lPw" type="password" autocomplete="' + (setup ? 'new-password' : 'current-password') + '">' +
      (setup ? '<span class="hint">อย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข</span>' : '') + '</label>' +
      '<button class="btn pri block" id="lGo">' + (setup ? 'ตั้งรหัสผ่านและเข้าสู่ระบบ' : 'เข้าสู่ระบบ') + '</button></div></div>';
    $('#lPw').onkeydown = function (e) { if (e.key === 'Enter') $('#lGo').click(); };
    $('#lGo').onclick = function () {
      var btn = this; setLoading(btn, true, 'กำลังตรวจสอบ…');
      (setup ? call('adminSetup', $('#lCode').value, $('#lPw').value) : call('adminLogin', $('#lPw').value)).then(function (r) {
        S.admin = r.token; lsSet('ld_admin_tok', r.token); render();
      }).catch(function (e) { setLoading(btn, false); toast(niceErr(e), false); });
    };
  }).catch(function (e) { main.innerHTML = errBox(e); $('#retry').onclick = render; });
}
var ATABS = [['bk', 'การจอง'], ['cam', 'กล้อง'], ['set', 'ตั้งค่าร้าน'], ['line', 'LINE']];
function drawAdmin() {
  var a = S.ad, paid = a.bookings.filter(function (b) { return b.status === 'paid'; }).length;
  main.innerHTML = '<div class="row between wrapf" style="margin-bottom:12px"><h1 class="h2">หลังร้าน ' + esc(a.settings.shopName) + '</h1><div class="row" style="gap:6px">' +
    '<a class="btn out sm" href="' + esc(a.folderUrl) + '" target="_blank" rel="noopener">' + ic('folder', 's18') + 'Drive</a>' +
    (a.sheetUrl ? '<a class="btn out sm" href="' + esc(a.sheetUrl) + '" target="_blank" rel="noopener">' + ic('doc', 's18') + 'ชีต</a>' : '') +
    '<button class="btn ghost sm" id="aOut">' + ic('logout', 's18') + 'ออก</button></div></div>' +
    '<div class="atab" role="tablist">' + ATABS.map(function (t) { return '<button role="tab" data-t="' + t[0] + '" aria-selected="' + (S.aTab === t[0]) + '">' + t[1] + (t[0] === 'bk' && paid ? ' (' + paid + ')' : '') + '</button>'; }).join('') + '</div><div id="aBody"></div>';
  $('#aOut').onclick = function () { call('adminLogout', S.admin); S.admin = ''; lsSet('ld_admin_tok', ''); render(); };
  $$('[data-t]').forEach(function (b) { b.onclick = function () { S.aTab = b.dataset.t; drawAdmin(); }; });
  ({ bk: aBookings, cam: aCams, set: aSettings, line: aLine })[S.aTab]();
}
function reloadAdmin() { return aCall('adminData').then(function (d) { S.ad = d; drawAdmin(); }); }

var AF = [['paid', 'รอรับกล้อง'], ['out', 'กำลังเช่า'], ['due', 'ถึงวันคืน'], ['pending', 'รอแนบสลิป'], ['returned', 'คืนแล้ว'], ['closed', 'ยกเลิก / หมดเวลา'], ['all', 'ทั้งหมด']];
function aMatch(b, f, today) {
  if (f === 'all') return true;
  if (f === 'due') return (b.status === 'out' || b.status === 'paid') && b.return_date <= today;
  if (f === 'closed') return b.status === 'expired' || b.status === 'cancelled';
  return b.status === f;
}
// สรุปว่ากล้องที่ส่งออกไปแล้วอยู่กับใคร ที่ไหน ต้องคืนเมื่อไร
function holders(list, today) {
  var out = list.filter(function (b) { return b.status === 'out'; }).sort(function (x, y) { return (x.return_date + x.return_time).localeCompare(y.return_date + y.return_time); });
  return '<div class="card" style="margin-bottom:12px"><h2 class="sec-t">กล้องอยู่กับใครตอนนี้ (' + out.length + ')</h2>' + (out.length ? out.map(function (b) {
    var late = b.return_date < today;
    return '<div style="padding:10px 0;border-top:1px solid var(--line)"><b>' + esc((b.camera || {}).name || '-') + '</b> → ' + esc(b.renter_name) +
      '<div class="sm"><a href="tel:' + esc(b.phone) + '">' + esc(b.phone) + '</a>' + (b.line_id ? ' · LINE ' + esc(b.line_id) : '') + '</div>' +
      '<div class="sm">ที่: ' + esc(b.ship_label) + (b.meet_note ? ' · ' + esc(b.meet_note) : '') + (b.address ? ' · ' + esc(b.address) : '') + '</div>' +
      '<div class="sm"' + (late ? ' style="color:var(--danger);font-weight:700"' : '') + '>' + (late ? 'เลยกำหนด! ' : '') + 'คืน ' + thD(b.return_date, true) + ' ' + esc(b.return_time) + ' น.</div></div>';
  }).join('') : '<p class="hint">ไม่มีกล้องอยู่ข้างนอก</p>') + '</div>';
}
function aBookings() {
  var a = S.ad, today = a.today;
  var q = String(S.aQ || '').toLowerCase().replace(/\s+/g, '');
  var base = a.bookings.filter(function (b) { return !q || (b.code + b.renter_name + b.phone + (b.camera || {}).name).toLowerCase().replace(/\s+/g, '').indexOf(q) >= 0; });
  var cnt = {}; AF.forEach(function (f) { cnt[f[0]] = base.filter(function (b) { return aMatch(b, f[0], today); }).length; });
  var list = base.filter(function (b) { return aMatch(b, S.aFilter, today); });
  if (S.aFilter === 'paid') list.sort(function (x, y) { return (x.pickup_date + x.pickup_time).localeCompare(y.pickup_date + y.pickup_time); });
  if (S.aFilter === 'out' || S.aFilter === 'due') list.sort(function (x, y) { return x.return_date.localeCompare(y.return_date); });
  $('#aBody').innerHTML = holders(a.bookings, today) + '<label class="fld"><input class="in" id="aQ" type="search" placeholder="ค้นหา เลขที่ / ชื่อ / เบอร์ / กล้อง" value="' + esc(S.aQ) + '"></label>' +
    '<div class="tabs" style="margin-top:10px">' + AF.map(function (f) { return '<button class="chip" data-f="' + f[0] + '" aria-pressed="' + (S.aFilter === f[0]) + '">' + f[1] + ' <span class="n">' + cnt[f[0]] + '</span></button>'; }).join('') + '</div>' +
    '<div class="list two">' + (list.length ? list.map(function (b) { return bkCard(b, today); }).join('') : '<div class="empty">' + ic('cal') + '<p>ไม่มีรายการในหมวดนี้</p></div>') + '</div>';
  $('#aQ').oninput = function () { S.aQ = this.value; var p = this.selectionStart; aBookings(); var i = $('#aQ'); i.focus(); i.setSelectionRange(p, p); };
  $$('[data-f]').forEach(function (b) { b.onclick = function () { S.aFilter = b.dataset.f; aBookings(); }; });
  $$('[data-ba]').forEach(function (b) { b.onclick = function () { bkAction(b.dataset.id, b.dataset.ba, b); }; });
}
function bkCard(b, today) {
  var cm = b.camera || {}, late = (b.status === 'out' || b.status === 'paid') && b.return_date < today, dueToday = (b.status === 'out' || b.status === 'paid') && b.return_date === today;
  var acts = '';
  if (b.slip_path || (b.docs || []).length) acts += '<button class="btn out sm" data-ba="files" data-id="' + b.id + '">' + ic('image', 's18') + 'สลิป / เอกสาร</button>';
  var rq = b.ret_req, rqP = rq && rq.status === 'pending' && ['pending', 'paid', 'out'].indexOf(b.status) >= 0;
  if (rqP) acts += '<button class="btn ok sm" data-ba="retok" data-id="' + b.id + '">' + ic('check', 's18') + 'อนุมัติเวลาคืน</button><button class="btn out sm" data-ba="retno" data-id="' + b.id + '">ไม่อนุมัติ</button>';
  var noAck = b.status === 'paid' && b.ack_at === '';
  if (noAck) acts += '<button class="btn pri sm" data-ba="ack" data-id="' + b.id + '">' + ic('check', 's18') + 'รับจองแล้ว</button>';
  if (b.status === 'paid' && !noAck) acts += '<button class="btn pri sm" data-ba="out" data-id="' + b.id + '">' + ic('check', 's18') + 'ส่งกล้องถึงผู้เช่าแล้ว</button>';
  if (b.status === 'out' || b.status === 'paid') acts += '<button class="btn ok sm" data-ba="return" data-id="' + b.id + '">' + ic('ret', 's18') + 'คืนกล้องแล้ว</button>';
  if (b.status === 'returned' && Number(b.deposit) && !b.deposit_back_at) acts += '<button class="btn pri sm" data-ba="deposit" data-id="' + b.id + '">คืนมัดจำแล้ว</button>';
  if (b.status === 'out') acts += '<button class="btn ghost sm" data-ba="unout" data-id="' + b.id + '">ย้อนสถานะ</button>';
  if (b.status === 'returned') acts += '<button class="btn ghost sm" data-ba="unreturn" data-id="' + b.id + '">ย้อนสถานะ</button>';
  if (['paid', 'out', 'returned'].indexOf(b.status) >= 0 && (!b.drive_done || !b.line_sent)) acts += '<button class="btn out sm" data-ba="retry" data-id="' + b.id + '">' + ic('send', 's18') + 'ส่ง Drive / LINE ซ้ำ</button>';
  acts += '<button class="btn ghost sm" data-ba="note" data-id="' + b.id + '">' + ic('edit', 's18') + 'โน้ต</button>';
  if (['pending', 'paid', 'out'].indexOf(b.status) >= 0) acts += '<button class="btn dan sm" data-ba="cancel" data-id="' + b.id + '">ยกเลิก</button>';
  return '<div class="bk"><div class="t"><span class="th">' + (b.img ? '<img src="' + esc(b.img) + '" alt="">' : ic('camera')) + '</span><div style="flex:1;min-width:0">' +
    '<div class="row between wrapf" style="gap:6px"><b>' + esc(cm.name || '-') + ' · ' + b.days + ' วัน</b>' + stBadge(noAck ? 'wait' : b.status) + '</div>' +
    '<div class="xs muted">' + esc(b.code) + ' · จองเมื่อ ' + thDate(b.created_at) + '</div></div></div>' +
    (late ? '<div class="box dan" style="margin-top:8px">' + ic('alert', 's16') + ' เลยกำหนดคืน ' + diffD(b.return_date, today) + ' วัน</div>' : dueToday ? '<div class="box warn" style="margin-top:8px">' + ic('clock', 's16') + ' ต้องคืนวันนี้ ' + esc(b.return_time) + ' น.</div>' : '') +
    (rqP ? '<div class="box warn" style="margin-top:8px">' + ic('clock', 's16') + ' ลูกค้าขอคืน <b>' + thD(rq.date, true) + ' ' + esc(rq.time) + ' น.</b> (ปกติ ' + thD(b.return_date, true) + ' ' + esc(b.return_time) + ' น.)' + (rq.note ? '<br>“' + esc(rq.note) + '”' : '') + '</div>' : '') +
    '<dl class="kv"><dt>ผู้เช่า</dt><dd>' + esc(b.renter_name) + ' · <a href="tel:' + esc(b.phone) + '">' + esc(b.phone) + '</a>' + (b.line_id ? ' · LINE ' + esc(b.line_id) : '') + '</dd>' +
    '<dt>รับกล้อง</dt><dd>' + thD(b.pickup_date, true) + ' ' + esc(b.pickup_time) + ' น.' + (b.pickup_mode === 'early' ? ' (ล่วงหน้า)' : '') + '</dd>' +
    '<dt>นับวันเช่า</dt><dd>' + thD(b.start_date) + ' → ' + thD(b.end_date) + '</dd>' +
    '<dt>คืนกล้อง</dt><dd><b>' + thD(b.return_date, true) + ' ' + esc(b.return_time) + ' น.</b>' + (rq && !rqP ? '<br><span class="sm muted">ขอคืน ' + thD(rq.date, true) + ' ' + esc(rq.time) + ' น. · ' + (rq.status === 'ok' ? 'อนุมัติแล้ว' : rq.status === 'no' ? 'ไม่อนุมัติ' : 'ยังไม่ได้ตัดสิน') + '</span>' : '') + '</dd>' +
    '<dt>วิธีรับ</dt><dd>' + esc(b.ship_label) + (b.address ? '<br>' + esc(b.address) : '') + (b.meet_note ? '<br>นัดที่ ' + esc(b.meet_note) : '') + '</dd>' +
    '<dt>ยอดโอน</dt><dd><b>' + money(b.total) + '</b> <span class="muted">(เช่า ' + money(b.rent_price) + (Number(b.discount) ? ' − ' + esc(b.promo ? b.promo.name : 'ส่วนลด') + ' ' + money(b.discount) : '') + (Number(b.deposit) ? ' + มัดจำ ' + money(b.deposit) : '') + (Number(b.ship_fee) ? ' + ส่ง ' + money(b.ship_fee) : '') + (cm.film ? ' + ฟิล์ม ' + cm.film.qty + ' ใบ ' + money(cm.film.price) : '') + ')</span></dd>' +
    (b.slip_at ? '<dt>แนบสลิป</dt><dd>' + thDate(b.slip_at) + (b.line_sent ? ' · ส่ง LINE แล้ว' : ' · <span style="color:var(--danger)">ยังไม่ส่ง LINE</span>') + (b.drive_done ? '' : ' · <span style="color:var(--danger)">ยังไม่เข้า Drive</span>') + '</dd>' : '') +
    (b.deposit_back_at ? '<dt>มัดจำ</dt><dd>คืนแล้ว ' + thDate(b.deposit_back_at) + '</dd>' : '') +
    (b.admin_note ? '<dt>โน้ต</dt><dd>' + esc(b.admin_note) + '</dd>' : '') + '</dl>' +
    (b.drive_folder_url ? '<a class="sm" href="' + esc(b.drive_folder_url) + '" target="_blank" rel="noopener">' + ic('folder', 's16') + ' เปิดโฟลเดอร์ใน Drive</a>' : '') +
    '<div class="acts" style="justify-content:flex-start">' + acts + '</div></div>';
}
function bkAction(id, act, btn) {
  var b = S.ad.bookings.filter(function (x) { return x.id === id; })[0];
  if (act === 'files') {
    var done = busy('กำลังโหลดไฟล์…');
    return aCall('adminBookingFiles', id).then(function (r) {
      done();
      var fs = sheet('<h2 class="h2">สลิป / เอกสาร · ' + esc(b.code) + '</h2><div class="stack" style="margin-top:12px">' + r.files.map(function (f) {
        return '<div><b class="sm">' + esc(f.label) + '</b>' + (f.data ? '<img src="' + f.data + '" alt="" style="margin-top:6px;border-radius:12px;border:1px solid var(--line)">' : '<p class="sm muted">' + (f.missing ? 'ไม่พบไฟล์' : 'ย้ายไป Google Drive แล้ว') + '</p>') + '</div>';
      }).join('') + (r.folderUrl ? '<a class="btn out block" href="' + esc(r.folderUrl) + '" target="_blank" rel="noopener">' + ic('folder', 's18') + 'เปิดโฟลเดอร์ใน Drive</a>' : '') + '</div><div class="acts"><button class="btn pri" data-x>ปิด</button></div>');
      $('[data-x]', fs.el).onclick = function () { fs.close(); };
    }).catch(function (e) { done(); toast(niceErr(e), false); });
  }
  var cfg = {
    ack: ['รับการจองนี้?', b.renter_name + ' · ' + (b.camera || {}).name + '\nลูกค้าจะเห็นข้อมูลการจองหลังกด', 'รับจองแล้ว'],
    out: ['บันทึกว่าส่งกล้องถึงผู้เช่าแล้ว?', b.renter_name + ' · ' + (b.camera || {}).name, 'บันทึก'],
    return: ['บันทึกว่าคืนกล้องแล้ว?', 'ตรวจสภาพกล้องและอุปกรณ์ครบก่อนกด' + (Number(b.deposit) ? '\nค่ามัดจำ ' + money(b.deposit) + ' ต้องโอนคืนลูกค้า' : ''), 'คืนกล้องแล้ว'],
    deposit: ['บันทึกว่าคืนมัดจำแล้ว?', 'โอนคืน ' + money(b.deposit) + ' ให้ ' + b.renter_name, 'คืนมัดจำแล้ว'],
    unout: ['ย้อนเป็น "รอรับกล้อง"?', '', 'ย้อนสถานะ'], unreturn: ['ย้อนเป็น "กำลังเช่า"?', '', 'ย้อนสถานะ'],
    retry: ['ส่ง Drive / LINE อีกครั้ง?', 'ใช้เมื่อครั้งแรกส่งไม่สำเร็จ', 'ส่งอีกครั้ง'],
    retok: ['อนุมัติเวลาคืนที่ลูกค้าขอ?', b.ret_req ? 'คืน ' + thD(b.ret_req.date, true) + ' ' + b.ret_req.time + ' น. · ระบบจะกันคิวกล้องถึงเวลานั้น (รวมเวลาพักกล้อง)' : '', 'อนุมัติ'],
    retno: ['ไม่อนุมัติเวลาคืนที่ขอ?', 'ลูกค้าต้องคืนตามเวลาปกติ ' + (b.ret_req && b.ret_req.def ? thD(msDay(Date.parse(b.ret_req.def)), true) + ' ' + msHm(Date.parse(b.ret_req.def)) + ' น.' : ''), 'ไม่อนุมัติ']
  }[act];
  if (act === 'note' || act === 'cancel') {
    var sh = sheet('<h2 class="h2">' + (act === 'cancel' ? 'ยกเลิกการจอง ' + esc(b.code) + '?' : 'โน้ตของแอดมิน') + '</h2>' +
      (act === 'cancel' ? '<p class="sm muted">ปล่อยคิววันที่นี้ให้คนอื่นจองได้' + (b.slip_at ? ' · ลูกค้าโอนแล้ว ' + money(b.total) + ' อย่าลืมโอนคืนตามตกลง' : '') + '</p>' : '') +
      '<label class="fld" style="margin-top:10px"><span class="lb">' + (act === 'cancel' ? 'เหตุผล (ไม่บังคับ)' : 'โน้ต') + '</span><textarea class="in" id="nTx">' + esc(b.admin_note || '') + '</textarea></label>' +
      '<div class="acts"><button class="btn out" data-c>' + (act === 'cancel' ? 'ไม่ยกเลิก' : 'ปิด') + '</button><button class="btn ' + (act === 'cancel' ? 'dan' : 'pri') + '" data-ok>' + (act === 'cancel' ? 'ยกเลิกการจอง' : 'บันทึก') + '</button></div>');
    $('[data-c]', sh.el).onclick = function () { sh.close(); };
    $('[data-ok]', sh.el).onclick = function () { var t = $('#nTx').value; sh.close(); doAct(id, act, t); };
    return;
  }
  ask({ title: cfg[0], text: cfg[1], ok: cfg[2] }).then(function (y) { if (y) doAct(id, act); });
}
function doAct(id, act, extra) {
  var done = busy(act === 'retry' ? 'กำลังส่ง Drive / LINE…' : 'กำลังบันทึก…');
  aCall('adminBookingAction', id, act, extra).then(function (nb) {
    done();
    S.ad.bookings = S.ad.bookings.map(function (x) { return x.id === id ? nb : x; });
    toast('บันทึกแล้ว'); aBookings();
  }).catch(function (e) { done(); ask({ title: 'ทำไม่สำเร็จ', text: niceErr(e), ok: 'ตกลง', cancel: false }); });
}

// กล้อง
function aCams() {
  var a = S.ad;
  $('#aBody').innerHTML = '<div class="row between" style="margin-bottom:12px"><span class="sm muted">' + a.cameras.length + ' รุ่น · ลำดับนี้คือลำดับที่ลูกค้าเห็น</span><button class="btn pri sm" id="cAdd">' + ic('plus', 's18') + 'เพิ่มกล้อง</button></div>' +
    '<div class="list two">' + (a.cameras.length ? a.cameras.map(function (c, i) {
      return '<div class="bk"' + (c.active ? '' : ' style="opacity:.7"') + '><div class="t"><span class="th">' + (c.images[0] ? '<img src="' + esc(c.images[0]) + '" alt="">' : ic('camera')) + '</span><div style="flex:1;min-width:0">' +
        '<div class="row between wrapf" style="gap:6px"><b>' + esc((c.brand ? c.brand + ' ' : '') + c.name) + '</b>' + (c.active ? '<span class="badge b-ok">เปิดให้เช่า</span>' : '<span class="badge b-neu">ซ่อนอยู่</span>') + '</div>' +
        '<div class="sm muted">' + esc(c.code) + ' · ' + c.units + ' เครื่อง · มัดจำ ' + money(c.deposit) + '</div>' +
        '<div class="sm">' + c.packages.map(function (p) { return p.days + ' วัน ' + money(p.price); }).join(' · ') + '</div></div></div>' +
        '<div class="acts" style="justify-content:flex-start"><button class="btn out sm" data-ce="' + c.id + '">' + ic('edit', 's18') + 'แก้ไข</button>' +
        '<button class="btn ghost sm" data-ca="' + (c.active ? 'hide' : 'show') + '" data-id="' + c.id + '">' + ic(c.active ? 'eyeoff' : 'eye', 's18') + (c.active ? 'ซ่อน' : 'แสดง') + '</button>' +
        (i ? '<button class="btn ghost sm" data-ca="up" data-id="' + c.id + '" aria-label="เลื่อนขึ้น">' + ic('up', 's18') + '</button>' : '') +
        (i < a.cameras.length - 1 ? '<button class="btn ghost sm" data-ca="down" data-id="' + c.id + '" aria-label="เลื่อนลง">' + ic('down', 's18') + '</button>' : '') +
        '<button class="btn dan sm" data-ca="delete" data-id="' + c.id + '">' + ic('trash', 's18') + 'ลบ</button></div></div>';
    }).join('') : '<div class="empty">' + ic('camera') + '<p class="h3" style="color:var(--ink)">ยังไม่มีกล้อง</p><p>กด "เพิ่มกล้อง" เพื่อเริ่มลงกล้องให้เช่า</p></div>') + '</div>';
  $('#cAdd').onclick = function () { camEditor(null); };
  $$('[data-ce]').forEach(function (b) { b.onclick = function () { camEditor(a.cameras.filter(function (c) { return c.id === b.dataset.ce; })[0]); }; });
  $$('[data-ca]').forEach(function (b) { b.onclick = function () {
    var act = b.dataset.ca;
    var go2 = function () { var done = busy('กำลังบันทึก…'); aCall('adminCameraAction', b.dataset.id, act).then(function () { done(); reloadAdmin(); }).catch(function (e) { done(); ask({ title: 'ทำไม่สำเร็จ', text: niceErr(e), ok: 'ตกลง', cancel: false }); }); };
    if (act === 'delete') ask({ title: 'ลบกล้องรุ่นนี้?', text: 'ลบแล้วกู้คืนไม่ได้ (ถ้าเคยมีการจองแล้ว ระบบจะไม่ให้ลบ ให้กด "ซ่อน" แทน)', ok: 'ลบกล้อง', tone: 'danger' }).then(function (y) { if (y) go2(); });
    else go2();
  }; });
}
function camEditor(c) {
  var e = c ? { id: c.id, brand: c.brand, name: c.name, subtitle: c.subtitle, description: c.description, units: c.units, deposit: c.deposit, active: c.active,
    packages: c.packages.map(function (p) { return { days: p.days, price: p.price }; }),
    images: c.imgPaths.map(function (p, i) { return { path: p, url: c.images[i] }; }), samples: c.samplePaths.map(function (p, i) { return { path: p, url: c.samples[i] }; }) }
    : { brand: '', name: '', subtitle: '', description: '', units: 1, deposit: 300, active: true, packages: [{ days: 1, price: '' }, { days: 2, price: '' }, { days: 3, price: '' }], images: [], samples: [] };
  var dirty = false;
  var sh = sheet('<h2 class="h2">' + (c ? 'แก้ไขกล้อง' : 'เพิ่มกล้อง') + '</h2><div class="stack" style="margin-top:12px">' +
    '<div class="grid2"><label class="fld"><span class="lb">ยี่ห้อ</span><input class="in" id="eBrand" placeholder="เช่น Canon" value="' + esc(e.brand) + '"></label>' +
    '<label class="fld"><span class="lb">ชื่อรุ่น <span class="req">*</span></span><input class="in" id="eName" placeholder="เช่น IXY 930IS" value="' + esc(e.name) + '"></label></div>' +
    '<label class="fld"><span class="lb">ชื่อรอง / รุ่นอื่นที่เรียก</span><input class="in" id="eSub" placeholder="เช่น IXUS 200IS" value="' + esc(e.subtitle) + '"></label>' +
    '<label class="fld"><span class="lb">รายละเอียด</span><textarea class="in" id="eDesc" placeholder="สเปก อุปกรณ์ที่ได้ เช่น แบต 2 ก้อน เมม 32GB สายชาร์จ">' + esc(e.description) + '</textarea></label>' +
    '<div class="grid2"><label class="fld"><span class="lb">จำนวนเครื่อง</span><input class="in" id="eUnits" type="number" min="0" max="50" inputmode="numeric" value="' + e.units + '"><span class="hint">เช่าซ้อนวันได้ตามจำนวนเครื่อง</span></label>' +
    '<label class="fld"><span class="lb">ค่ามัดจำ (บาท)</span><input class="in" id="eDep" type="number" min="0" inputmode="numeric" value="' + e.deposit + '"><span class="hint">คืนลูกค้าเมื่อคืนกล้อง · 0 = ไม่เก็บ</span></label></div>' +
    '<div><span class="lb sm" style="font-weight:500;display:block;margin-bottom:6px">แพ็กเกจราคา (จำนวนวัน · ราคารวม) <span class="req">*</span></span><div class="stack" id="ePk"></div><button class="btn ghost sm" id="ePkAdd" style="margin-top:6px">' + ic('plus', 's18') + 'เพิ่มแพ็กเกจ</button></div>' +
    '<div><span class="lb sm" style="font-weight:500;display:block;margin-bottom:6px">รูปกล้อง (รูปแรก = รูปหลัก)</span><div class="mini" id="eImg"></div></div>' +
    '<div><span class="lb sm" style="font-weight:500;display:block;margin-bottom:6px">ตัวอย่างภาพจากกล้อง / รีวิวลูกค้า</span><div class="mini" id="eSam"></div></div>' +
    '<label class="chk"><input type="checkbox" id="eAct"' + (e.active ? ' checked' : '') + '><span>เปิดให้ลูกค้าเช่า</span></label></div>' +
    '<div class="acts"><button class="btn out" data-c>ยกเลิก</button><button class="btn pri" data-ok>บันทึก</button></div>', null, true);
  var el = sh.el;
  el.addEventListener('input', function () { dirty = true; });
  function pk() {
    $('#ePk', el).innerHTML = e.packages.map(function (p, i) {
      return '<div class="prow"><label class="fld"><input class="in" type="number" min="1" max="60" inputmode="numeric" data-pd="' + i + '" value="' + esc(p.days) + '" aria-label="จำนวนวัน"><span class="hint">วัน</span></label>' +
        '<label class="fld"><input class="in" type="number" min="1" inputmode="numeric" data-pp="' + i + '" value="' + esc(p.price) + '" aria-label="ราคา"><span class="hint">บาท</span></label>' +
        '<button class="btn ghost sm" data-px="' + i + '" aria-label="ลบแพ็กเกจ">' + ic('trash', 's18') + '</button></div>';
    }).join('');
    $$('[data-pd]', el).forEach(function (x) { x.oninput = function () { e.packages[+x.dataset.pd].days = x.value; }; });
    $$('[data-pp]', el).forEach(function (x) { x.oninput = function () { e.packages[+x.dataset.pp].price = x.value; }; });
    $$('[data-px]', el).forEach(function (x) { x.onclick = function () { e.packages.splice(+x.dataset.px, 1); pk(); }; });
  }
  function pics(box, arr, kind) {
    $(box, el).innerHTML = arr.map(function (p, i) {
      return '<span class="ph"><img src="' + esc(p.url) + '" alt="">' + (kind === 'cam' && !i ? '<span class="cv">รูปหลัก</span>' : '') + '<button data-rm="' + i + '" aria-label="ลบรูป">' + ic('x', 's16') + '</button></span>';
    }).join('') + (arr.length < 12 ? '<label class="add" aria-label="เพิ่มรูป">' + ic('plus') + '<input type="file" accept="image/*" multiple hidden></label>' : '');
    $$('[data-rm]', $(box, el)).forEach(function (x) { x.onclick = function () { arr.splice(+x.dataset.rm, 1); dirty = true; pics(box, arr, kind); }; });
    var inp = $('input', $(box, el));
    if (inp) inp.onchange = function () {
      var files = Array.prototype.slice.call(this.files || []).slice(0, 12 - arr.length);
      if (!files.length) return;
      var done = busy('กำลังอัปโหลดรูป…', files.length + ' รูป');
      files.reduce(function (pr, f) {
        return pr.then(function () { return compress(f, 1400, 0.85); }).then(function (u) { return aCall('adminCameraImage', b64of(u), kind === 'cam' ? 'photo' : 'sample'); }).then(function (r) { arr.push(r); });
      }, Promise.resolve()).then(function () { done(); dirty = true; pics(box, arr, kind); }).catch(function (er) { done(); pics(box, arr, kind); toast(niceErr(er), false); });
    };
  }
  pk(); pics('#eImg', e.images, 'cam'); pics('#eSam', e.samples, 'sam');
  $('#ePkAdd', el).onclick = function () { var last = e.packages[e.packages.length - 1]; e.packages.push({ days: last ? Number(last.days) + 1 : 1, price: '' }); pk(); };
  $('[data-c]', el).onclick = function () {
    if (!dirty) return sh.close();
    ask({ title: 'ปิดโดยไม่บันทึก?', text: 'ข้อมูลที่แก้จะหายไป', ok: 'ปิดโดยไม่บันทึก', cancel: 'กลับไปแก้ต่อ', tone: 'danger' }).then(function (y) { if (y) sh.close(); });
  };
  $('[data-ok]', el).onclick = function () {
    var btn = this;
    var row = { id: e.id, brand: $('#eBrand', el).value, name: $('#eName', el).value, subtitle: $('#eSub', el).value, description: $('#eDesc', el).value,
      units: $('#eUnits', el).value, deposit: $('#eDep', el).value || 0, active: $('#eAct', el).checked,
      packages: e.packages, images: e.images.map(function (x) { return x.path; }), samples: e.samples.map(function (x) { return x.path; }) };
    if (String(row.name).trim().length < 2) return markBad($('#eName', el), 'กรุณากรอกชื่อรุ่น');
    setLoading(btn, true, 'กำลังบันทึก…');
    aCall('adminSaveCamera', row).then(function () { sh.close(); toast('บันทึกกล้องแล้ว'); reloadAdmin(); }).catch(function (er) { setLoading(btn, false); toast(niceErr(er), false); });
  };
}

// ตั้งค่าร้าน
function aSettings() {
  var s = JSON.parse(JSON.stringify(S.ad.settings)), sh = s.ship;
  var f = function (id, lab, val, o) { o = o || {}; return '<label class="fld"><span class="lb">' + lab + '</span>' + (o.ta ? '<textarea class="in" id="' + id + '">' + esc(val) + '</textarea>' : '<input class="in" id="' + id + '" type="' + (o.type || 'text') + '"' + (o.type === 'number' ? ' inputmode="decimal"' : '') + ' value="' + esc(val) + '"' + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : '') + '>') + (o.hint ? '<span class="hint">' + o.hint + '</span>' : '') + '</label>'; };
  var tg = function (id, lab, on) { return '<label class="chk"><input type="checkbox" id="' + id + '"' + (on ? ' checked' : '') + '><span><b>' + lab + '</b></span></label>'; };
  $('#aBody').innerHTML =
    '<div class="card"><h2 class="sec-t">ร้าน</h2><div class="stack">' +
    '<div class="row" style="gap:14px"><span class="logo-mark' + (S.ad.logoUrl ? ' img' : '') + '" style="width:64px;height:64px">' + (S.ad.logoUrl ? '<img src="' + esc(S.ad.logoUrl) + '" alt="">' : ic('camera')) + '</span>' +
    '<div class="row wrapf" style="gap:8px"><label class="btn out sm">' + ic('upload', 's18') + 'เลือกรูปโลโก้<input type="file" id="sLogo" accept="image/*" hidden></label>' + (S.ad.logoUrl ? '<button class="btn ghost sm" id="sLogoX">ลบโลโก้</button>' : '') + '</div></div>' +
    '<div class="grid2">' + f('sName', 'ชื่อร้าน', s.shopName) + f('sTag', 'คำโปรย', s.tagline) + '</div>' + f('sContact', 'ช่องทางติดต่อร้าน', s.contact, { ph: 'เช่น LINE @luckydigi · 08x-xxx-xxxx' }) +
    f('sTerms', 'เงื่อนไขการเช่า (ลูกค้าต้องติ๊กยอมรับ)', s.terms, { ta: 1 }) + '</div></div>' +
    '<div class="card"><h2 class="sec-t">การชำระเงิน (100% ของยอด)</h2><div class="stack"><div class="grid2">' + f('sPp', 'พร้อมเพย์ (สร้าง QR พร้อมยอดเงิน)', s.promptpay, { ph: 'เบอร์โทร หรือเลขบัตรประชาชน' }) + f('sBank', 'ธนาคาร', s.bankName) +
    f('sAcc', 'เลขที่บัญชี', s.accountNo) + f('sAccName', 'ชื่อบัญชี', s.accountName) + '</div>' + f('sHold', 'กันคิวไว้รอแนบสลิป (นาที)', s.holdMin, { type: 'number', hint: 'เกินเวลานี้ระบบปล่อยวันที่ให้คนอื่นจองได้' }) + '</div></div>' +
    '<div class="card"><h2 class="sec-t">วันและเวลา</h2><div class="stack">' +
    '<div class="box info">จองล่วงหน้าได้ไม่เกิน <b>' + MAX_AHEAD + ' วัน</b><br>นัดรับคลองหก เวลา <b>' + MEET_FROM + '–' + MEET_TO + ' น.</b> · ส่งแมส ลูกค้าเลือกเวลาเอง<br>เวลาคืน = 24 ชม. ต่อวันเช่า และเลทได้อีก <b>' + GRACE_H + ' ชม.</b></div>' +
    tg('sRetReq', 'ให้ลูกค้าขอเวลาคืนเองได้ (ร้านกดอนุมัติ / ไม่อนุมัติ)', s.allowReturnReq !== false) +
    '<div class="grid2">' + f('sLead', 'ต้องจองล่วงหน้าอย่างน้อย (วัน)', s.minLead, { type: 'number', hint: '0 = จองวันนี้ได้' }) + '</div>' +
    '<div class="grid2">' + f('sGap', 'พักกล้องหลังคืน (วัน)', s.gapDays || 0, { type: 'number', hint: '0–7 วัน' }) + f('sGapH', 'และ (ชั่วโมง)', s.gapHours || 0, { type: 'number', hint: '0–23 ชม. · เวลาเช็ก / ทำความสะอาดก่อนคนต่อไปรับ' }) + '</div></div></div>' +
    '<div class="card"><h2 class="sec-t">วิธีรับกล้อง</h2><div class="stack">' +
    '<div class="box info">หน้าร้านมี 2 แบบ: <b>นัดรับคลองหก ราชมงคล</b> และ <b>ส่งแมส</b> (ลูกค้าจ่ายค่าส่งเอง)</div>' +
    '<div class="grid2">' + f('sMeetFee', 'ค่านัดรับ (บาท)', sh.meet.fee, { type: 'number', hint: '0 = ฟรี' }) + '</div></div></div>' +
    '<div class="card"><h2 class="sec-t">เอกสารยืนยันตัวตนที่ขอจากลูกค้า</h2><div class="stack" id="sDocs"></div><button class="btn ghost sm" id="sDocAdd" style="margin-top:8px">' + ic('plus', 's18') + 'เพิ่มเอกสาร</button></div>' +
    '<div class="card"><h2 class="sec-t">โปรโมชั่น</h2><p class="sec-d">ลูกค้าเลือกได้ 1 โปร ลดจากค่าเช่า หรือเลือกหน่วย "บาท (ค่าส่ง)" เพื่อลดค่าส่ง (ไม่ลดค่ามัดจำ)</p><div class="stack" id="sPromos"></div><button class="btn ghost sm" id="sPrAdd" style="margin-top:8px">' + ic('plus', 's18') + 'เพิ่มโปรโมชั่น</button></div>' +
    '<div class="card"><h2 class="sec-t">รหัสผ่านแอดมิน</h2><div class="grid2">' + f('sOldPw', 'รหัสผ่านเดิม', '', { type: 'password' }) + f('sNewPw', 'รหัสผ่านใหม่', '', { type: 'password' }) + '</div><button class="btn out sm" id="sPwGo" style="margin-top:10px">เปลี่ยนรหัสผ่าน</button></div>' +
    '<div class="nextbar"><button class="btn pri lg block" id="sSave">บันทึกการตั้งค่า</button></div>';
  function docs() {
    $('#sDocs').innerHTML = s.docs.map(function (d, i) {
      return '<div class="sub-in" style="margin:0"><div class="grid2"><label class="fld"><span class="lb">ชื่อเอกสาร</span><input class="in" data-dl="' + i + '" value="' + esc(d.label) + '"></label>' +
        '<label class="fld"><span class="lb">คำอธิบาย</span><input class="in" data-dh="' + i + '" value="' + esc(d.hint) + '"></label></div>' +
        '<div class="row between"><label class="chk"><input type="checkbox" data-dr="' + i + '"' + (d.req ? ' checked' : '') + '><span>ต้องแนบ</span></label><button class="btn ghost sm" data-dx="' + i + '">' + ic('trash', 's18') + 'ลบ</button></div></div>';
    }).join('') || '<p class="hint">ไม่ขอเอกสาร</p>';
    $$('[data-dl]').forEach(function (x) { x.oninput = function () { s.docs[+x.dataset.dl].label = x.value; }; });
    $$('[data-dh]').forEach(function (x) { x.oninput = function () { s.docs[+x.dataset.dh].hint = x.value; }; });
    $$('[data-dr]').forEach(function (x) { x.onchange = function () { s.docs[+x.dataset.dr].req = x.checked; }; });
    $$('[data-dx]').forEach(function (x) { x.onclick = function () { s.docs.splice(+x.dataset.dx, 1); docs(); }; });
  }
  function promos() {
    $('#sPromos').innerHTML = s.promos.map(function (p, i) {
      return '<div class="sub-in" style="margin:0"><div class="grid2"><label class="fld"><span class="lb">ชื่อโปร</span><input class="in" data-pn="' + i + '" value="' + esc(p.name) + '"></label>' +
        '<div class="row" style="gap:8px;align-items:flex-end"><label class="fld" style="flex:1"><span class="lb">ส่วนลด</span><input class="in" type="number" inputmode="decimal" data-pv="' + i + '" value="' + esc(p.value) + '"></label>' +
        '<label class="fld"><span class="lb">หน่วย</span><select class="in" data-pt="' + i + '"><option value="pct"' + (p.type === 'pct' ? ' selected' : '') + '>%</option><option value="baht"' + (p.type === 'baht' ? ' selected' : '') + '>บาท</option><option value="ship"' + (p.type === 'ship' ? ' selected' : '') + '>บาท (ค่าส่ง)</option></select></label></div></div>' +
        '<label class="fld" style="margin-top:8px"><span class="lb">เงื่อนไข / หมายเหตุ</span><input class="in" data-po="' + i + '" value="' + esc(p.note) + '"></label>' +
        '<div class="row wrapf" style="gap:4px 16px"><label class="chk"><input type="checkbox" data-pf="' + i + '"' + (p.proof ? ' checked' : '') + '><span>ต้องแนบรูปหลักฐาน</span></label>' +
        '<label class="chk"><input type="checkbox" data-p1="' + i + '"' + (p.once ? ' checked' : '') + '><span>ใช้ได้ 1 ครั้ง / เบอร์</span></label>' +
        '<label class="chk"><input type="checkbox" data-pon="' + i + '"' + (p.on !== false ? ' checked' : '') + '><span>เปิดใช้</span></label>' +
        '<button class="btn ghost sm" data-px="' + i + '">' + ic('trash', 's18') + 'ลบ</button></div></div>';
    }).join('') || '<p class="hint">ยังไม่มีโปรโมชั่น</p>';
    var bind = function (attr, key, fn) { $$('[' + attr + ']').forEach(function (x) { x[x.type === 'checkbox' || x.tagName === 'SELECT' ? 'onchange' : 'oninput'] = function () { s.promos[+x.getAttribute(attr)][key] = fn(x); }; }); };
    bind('data-pn', 'name', function (x) { return x.value; }); bind('data-pv', 'value', function (x) { return x.value; }); bind('data-pt', 'type', function (x) { return x.value; });
    bind('data-po', 'note', function (x) { return x.value; }); bind('data-pf', 'proof', function (x) { return x.checked; }); bind('data-p1', 'once', function (x) { return x.checked; }); bind('data-pon', 'on', function (x) { return x.checked; });
    $$('[data-px]').forEach(function (x) { x.onclick = function () { s.promos.splice(+x.dataset.px, 1); promos(); }; });
  }
  docs(); promos();
  $('#sDocAdd').onclick = function () { s.docs.push({ key: '', label: '', hint: '', req: false }); docs(); };
  $('#sPrAdd').onclick = function () { s.promos.push({ id: '', name: '', type: 'pct', value: 10, note: '', proof: false, once: false, on: true }); promos(); };
  $('#sLogo').onchange = function () {
    var file = this.files && this.files[0]; if (!file) return;
    var png = /png/.test(file.type), done = busy('กำลังอัปโหลดโลโก้…');
    logoImg(file, png).then(function (u) { return aCall('adminLogo', b64of(u), png ? 'image/png' : 'image/jpeg'); }).then(function (r) {
      done(); S.ad.logoUrl = r.logo; setLogo(r.logo); lsSet('ld_init', null); aSettings(); toast('เปลี่ยนโลโก้แล้ว');
    }).catch(function (e) { done(); toast(niceErr(e), false); });
  };
  if ($('#sLogoX')) $('#sLogoX').onclick = function () { ask({ title: 'ลบโลโก้?', text: 'กลับไปใช้ไอคอนกล้องแทน', ok: 'ลบโลโก้', tone: 'danger' }).then(function (y) { if (!y) return; aCall('adminLogo', '', '').then(function () { S.ad.logoUrl = ''; setLogo(''); aSettings(); }); }); };
  $('#sPwGo').onclick = function () {
    var btn = this; setLoading(btn, true, 'กำลังเปลี่ยน…');
    aCall('adminChangePassword', $('#sOldPw').value, $('#sNewPw').value).then(function () { setLoading(btn, false); $('#sOldPw').value = $('#sNewPw').value = ''; toast('เปลี่ยนรหัสผ่านแล้ว'); }).catch(function (e) { setLoading(btn, false); toast(niceErr(e), false); });
  };
  $('#sSave').onclick = function () {
    var v = function (id) { return $(id).value; }, c = function (id) { return $(id).checked; };
    var f2 = {
      shopName: v('#sName'), tagline: v('#sTag'), contact: v('#sContact'), terms: v('#sTerms'),
      promptpay: v('#sPp'), bankName: v('#sBank'), accountNo: v('#sAcc'), accountName: v('#sAccName'), holdMin: v('#sHold'),
      pickupFrom: MEET_FROM, pickupTo: MEET_TO, allowEarly: false, earlyFrom: s.earlyFrom, earlyTo: s.earlyTo,
      allowReturnReq: c('#sRetReq'), minLead: v('#sLead'), maxAhead: s.maxAhead, gapDays: v('#sGap'), gapHours: v('#sGapH'),
      shopPlace: s.shopPlace, origin: s.origin,
      ship: { pickup: { on: false }, meet: { on: true, fee: v('#sMeetFee'), spots: sh.meet.spots },
        delivery: Object.assign({}, sh.delivery, { on: false }),
        grab: { on: true }, lineman: { on: false } },
      docs: s.docs, promos: s.promos
    };
    var btn = this; setLoading(btn, true, 'กำลังบันทึก…');
    aCall('adminSaveSettings', f2).then(function (ns) { setLoading(btn, false); S.ad.settings = ns; lsSet('ld_init', null); toast('บันทึกการตั้งค่าแล้ว'); }).catch(function (e) { setLoading(btn, false); ask({ title: 'บันทึกไม่สำเร็จ', text: niceErr(e), ok: 'ตกลง', cancel: false }); });
  };
}

// LINE
function aLine() {
  var L = S.ad.line;
  $('#aBody').innerHTML = '<div class="card"><h2 class="sec-t">แจ้งเตือนทาง LINE เมื่อลูกค้าแนบสลิป</h2><p class="sec-d">ส่งรายละเอียด: กล้องรุ่นไหน วันที่รับ และวัน-เวลาคืนกล้อง</p>' +
    '<div class="box ' + (L.tokenSet && L.ids.length && L.bot && !L.bot.bad ? 'ok' : 'warn') + '"><h4>' + ic(L.tokenSet && L.ids.length ? 'checkc' : 'alert', 's18') +
    (L.tokenSet ? (L.bot && !L.bot.bad ? 'เชื่อมต่อบอท "' + esc(L.bot.name) + '" แล้ว' : 'Token ใช้ไม่ได้ กรุณาใส่ใหม่') : 'ยังไม่ได้เชื่อม LINE') + '</h4><p>' + (L.ids.length ? 'ผู้รับแจ้งเตือน ' + L.ids.length + ' คน' : 'ยังไม่มีผู้รับแจ้งเตือน') + '</p></div>' +
    '<div class="stack" style="margin-top:14px"><label class="fld"><span class="lb">Channel access token</span><input class="in" id="lTok" type="password" autocomplete="off" placeholder="' + (L.tokenSet ? 'บันทึกไว้แล้ว · เว้นว่าง = ใช้ตัวเดิม' : 'วางจาก LINE Developers') + '">' +
    '<span class="hint">ใช้บอทตัวเดียวกับร้านโละตู้ได้ (คัดลอก Token เดิมมาวาง) · LINE Developers → Messaging API → Channel access token</span></label>' +
    '<label class="fld"><span class="lb">User ID ผู้รับแจ้งเตือน (1 บรรทัด / 1 คน)</span><textarea class="in" id="lIds" placeholder="Uxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx">' + esc(L.ids.join('\n')) + '</textarea>' +
    '<span class="hint">วิธีดู User ID: เพิ่มบอทเป็นเพื่อน แล้วพิมพ์ "ไอดี" ในแชทกับบอท บอทจะตอบ User ID กลับมา (ผู้รับต้องเป็นเพื่อนกับบอท)</span></label>' +
    '<div class="row wrapf" style="gap:8px"><button class="btn pri" id="lSave">บันทึก</button><button class="btn out" id="lTest"' + (L.tokenSet && L.ids.length ? '' : ' disabled') + '>' + ic('send', 's18') + 'ส่งข้อความทดสอบ</button></div></div></div>';
  $('#lSave').onclick = function () {
    var btn = this; setLoading(btn, true, 'กำลังตรวจสอบ…');
    aCall('adminSaveLine', $('#lTok').value, $('#lIds').value).then(function (r) { setLoading(btn, false); S.ad.line = r; aLine(); toast('บันทึกแล้ว'); }).catch(function (e) { setLoading(btn, false); ask({ title: 'บันทึกไม่สำเร็จ', text: niceErr(e), ok: 'ตกลง', cancel: false }); });
  };
  $('#lTest').onclick = function () {
    var btn = this; setLoading(btn, true, 'กำลังส่ง…');
    aCall('adminTestLine').then(function () { setLoading(btn, false); toast('ส่งข้อความทดสอบแล้ว ตรวจใน LINE ได้เลย'); }).catch(function (e) { setLoading(btn, false); ask({ title: 'ส่งไม่สำเร็จ', text: niceErr(e), ok: 'ตกลง', cancel: false }); });
  };
}

// ---------- เริ่ม ----------
(function boot() {
  var v = B.page === 'admin' ? 'admin' : B.page === 'mine' ? 'mine' : B.b && B.t ? 'bk' : 'home';
  if (v === 'bk') {
    var l = lsGet('ld_bk', []).filter(function (o) { return o.code !== B.b; }); l.unshift({ code: B.b, token: B.t, st: '' }); lsSet('ld_bk', l.slice(0, 30));
  }
  S.view = { v: v, p: v === 'bk' ? { code: B.b, token: B.t } : {} };
  try { history.replaceState(S.view, ''); } catch (e) {}
  if (v !== 'home') loadInit().catch(function () {});
  render();
})();
})();
