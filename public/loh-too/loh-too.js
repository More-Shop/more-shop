(function () {
'use strict';
var EXEC = 'https://script.google.com/macros/s/AKfycbxgZzgc4UsPfxnBMsW1YS4auEOoJ2UGHv9D7PCW3jZIqdPMgRp-rp8MQ6iSfyE_232r/exec';
// อ่านหน้าร้าน / รายละเอียดสินค้าตรงจาก Supabase (เร็วกว่าผ่าน Apps Script) ถ้าไม่สำเร็จจะกลับไปใช้ Apps Script เอง
var EDGE = 'https://hkvymaeujxtlyyqrergt.supabase.co/functions/v1/moreshop';
// หน้าเดียว: ร้านค้า / ลงขาย / คำสั่งซื้อ (?page=sell เปิดหน้าลงขาย, ?page=admin หลังร้าน)
var B = (function () {
  var q = new URLSearchParams(location.search);
  return { page: q.get('page') || '', o: (q.get('o') || '').slice(0, 30), t: (q.get('t') || '').slice(0, 80), url: location.origin + location.pathname };
})();
var S = {
  settings: null, cats: [], products: [], q: '', cat: 'all', sort: 'new', view: null, cur: null,
  seller: lsGet('ms_seller_tok', ''), sd: null, sTab: 'items', sFilter: 'all',
  admin: lsGet('ms_admin_tok', ''), ad: null, aTab: 'orders', aFilter: 'paid', aQ: '',
  pf: null, timer: null, dirty: false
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
function sheet(html, onClose) {
  var ov = document.createElement('div');
  ov.className = 'ov';
  ov.innerHTML = '<div class="sheet" role="dialog" aria-modal="true">' + html + '</div>';
  $('#layer').appendChild(ov);
  function close(v) { ov.remove(); document.removeEventListener('keydown', key); if (onClose) onClose(v); }
  function key(e) { if (e.key === 'Escape') close(false); }
  ov.addEventListener('click', function (e) { if (e.target === ov) close(false); });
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

// ---------- นำทาง ----------
var NAV = [['shop', 'ร้านค้า', 'store'], ['sell', 'ลงขาย', 'tag'], ['orders', 'คำสั่งซื้อ', 'list']];
function navTop(v) { return v === 'product' || v === 'checkout' ? 'shop' : v === 'order' ? 'orders' : v === 'pform' ? 'sell' : v; }
function drawNav() {
  var cur = S.view ? navTop(S.view.v) : 'shop';
  var pend = lsGet('ms_orders', []).filter(function (o) { return o.st === 'pending'; }).length;
  var h = NAV.map(function (n) {
    return '<button type="button" data-go="' + n[0] + '"' + (cur === n[0] ? ' aria-current="page"' : '') + '>' + ic(n[2], 's20') + '<span>' + n[1] + '</span>' +
      (n[0] === 'orders' && pend ? '<span class="dot" aria-label="รอแนบสลิป ' + pend + ' รายการ">' + pend + '</span>' : '') +
      (n[0] === 'sell' && S.sd && S.sd.newSales ? '<span class="dot" aria-label="ขายได้ใหม่ ' + S.sd.newSales + ' ชิ้น">' + S.sd.newSales + '</span>' : '') + '</button>';
  }).join('');
  $('#bnav').innerHTML = h; $('#tnav').innerHTML = h;
  $$('[data-go]').forEach(function (b) { b.onclick = function () { go(b.dataset.go); }; });
}
function go(v, p, replace) {
  if (S.dirty && S.view && S.view.v === 'pform') {
    return ask({ title: 'ออกโดยไม่บันทึก?', text: 'ข้อมูลสินค้าที่กรอกไว้จะหายไป', ok: 'ออกโดยไม่บันทึก', cancel: 'กลับไปกรอกต่อ', tone: 'danger' }).then(function (y) {
      if (y) { S.dirty = false; go(v, p, replace); }
    });
  }
  S.view = { v: v, p: p || {} };
  try {
    var st = S.view;
    if (replace) history.replaceState(st, ''); else history.pushState(st, '');
  } catch (e) {}
  render();
}
function render() {
  if (S.timer) { clearInterval(S.timer); S.timer = null; }
  document.body.classList.remove('has-buybar');
  var old = $('.buybar'); if (old) old.remove();
  drawNav();
  var v = S.view.v, p = S.view.p;
  window.scrollTo(0, 0);
  var V = { shop: vShop, product: vProduct, checkout: vCheckout, order: vOrder, orders: vOrders, sell: vSell, pform: vPform, admin: vAdmin };
  (V[v] || vShop)(p);
}
window.addEventListener('popstate', function (e) { if (e && e.state && e.state.v) { S.dirty = false; S.view = e.state; render(); } });
$('#logo').onclick = function () { go('shop'); };

// ---------- ร้านค้า ----------
function loadInit(force) {
  var cached = lsGet('ms_init', null);
  if (cached && !S.settings) applyInit(cached);
  return fast('pub_init', {}, function () { return call('init'); }).then(function (d) { lsSet('ms_init', d); var ch = JSON.stringify(d) !== JSON.stringify(cached); applyInit(d); return ch; });
}
function applyInit(d) {
  S.settings = d.settings; S.cats = d.categories; S.products = d.products;
  $('#shopName').textContent = d.settings.shopName || 'Loh Too';
  setLogo(d.settings.logo || '');
}
// โลโก้ร้าน: มีรูป = แสดงรูปแทนไอคอนถุง (ชื่อร้านยังอยู่ข้าง ๆ)
var BAG = $('.logo-mark').innerHTML;
function setLogo(url) {
  var m = $('.logo-mark');
  if (m.dataset.u === url) return;
  m.dataset.u = url;
  m.classList.toggle('img', !!url);
  m.innerHTML = url ? '<img src="' + esc(url) + '" alt="">' : BAG;
  var im = m.querySelector('img'); if (im) im.onerror = function () { m.classList.remove('img'); m.innerHTML = BAG; };
}
function catName(id) { var c = S.cats.filter(function (x) { return String(x.id) === String(id); })[0]; return c ? c.name : ''; }
function norm(s) { return String(s || '').toLowerCase().replace(/\s+/g, ''); }

function vShop() {
  if (!S.settings) {
    main.innerHTML = '<div class="sk" style="height:48px;border-radius:999px"></div><div class="pgrid" style="margin-top:20px">' +
      '<div class="sk" style="aspect-ratio:3/4"></div><div class="sk" style="aspect-ratio:3/4"></div><div class="sk" style="aspect-ratio:3/4"></div><div class="sk" style="aspect-ratio:3/4"></div></div>';
  } else drawShop();
  loadInit().then(function (ch) { if (S.view.v === 'shop' && (ch || !$('#grid'))) drawShop(); }).catch(function (e) {
    if (!S.settings) main.innerHTML = errBox(e, 'loadShop');
    var b = $('#retry'); if (b) b.onclick = function () { render(); };
  });
}
function errBox(e, id) {
  return '<div class="empty">' + ic('alert') + '<p class="h3" style="color:var(--ink)">โหลดข้อมูลไม่สำเร็จ</p><p>' + esc(niceErr(e)) + '</p><button class="btn pri" id="retry">ลองใหม่</button></div>';
}
function drawShop() {
  var g = S.settings || {};
  main.innerHTML =
    '<section class="hero" aria-label="ร้าน Loh Too"><div style="position:relative;z-index:1"><p class="h2">ของมือสอง สภาพดี คัดมาให้แล้ว</p>' +
    '<p class="sm" style="margin:4px 0 12px;opacity:.95">มีของอยากขาย? ลงขายฟรี ร้านหัก GP ' + (g.gpPct || 5) + '% เฉพาะชิ้นที่ขายได้</p>' +
    '<button class="btn sec sm" id="toSell">' + ic('tag', 's18') + 'ลงขายสินค้าของคุณ</button></div></section>' +
    '<label class="search">' + ic('search', 's20') + '<input id="q" type="search" placeholder="ค้นหาสินค้า เช่น เสื้อ ลิปสติก รองเท้า" value="' + esc(S.q) + '" aria-label="ค้นหาสินค้า"><button type="button" class="x" id="qx" aria-label="ล้างคำค้น"' + (S.q ? '' : ' hidden') + '>' + ic('x', 's18') + '</button></label>' +
    '<div class="chips" id="chips" role="group" aria-label="หมวดสินค้า"></div>' +
    '<div class="tools"><span class="sm muted" id="cnt"></span><select class="sel" id="sort" aria-label="เรียงสินค้า">' +
    '<option value="new">ลงขายล่าสุด</option><option value="lo">ราคาต่ำ → สูง</option><option value="hi">ราคาสูง → ต่ำ</option></select></div>' +
    '<div class="pgrid" id="grid"></div>' +
    '<p class="foot">' + esc(g.shopName || 'Loh Too') + (g.contact ? ' · ติดต่อร้าน: ' + esc(g.contact) : '') + '<br><button type="button" id="toAdmin">สำหรับแอดมินร้าน</button></p>';
  $('#sort').value = S.sort;
  $('#toAdmin').onclick = function () { go('admin'); };
  $('#toSell').onclick = function () { go('sell'); };
  var q = $('#q');
  q.oninput = function () { S.q = q.value; $('#qx').hidden = !q.value; drawGrid(); };
  $('#qx').onclick = function () { S.q = ''; q.value = ''; $('#qx').hidden = true; drawGrid(); q.focus(); };
  $('#sort').onchange = function () { S.sort = this.value; drawGrid(); };
  drawGrid();
}
function drawGrid() {
  var qn = norm(S.q);
  var base = S.products.filter(function (p) { return !qn || norm(p.title + ' ' + catName(p.categoryId) + ' ' + p.condition + ' ' + p.size).indexOf(qn) >= 0; });
  var counts = {};
  base.forEach(function (p) { counts[p.categoryId] = (counts[p.categoryId] || 0) + 1; });
  $('#chips').innerHTML = '<button class="chip" data-c="all" aria-pressed="' + (S.cat === 'all') + '">ทั้งหมด <span class="n">' + base.length + '</span></button>' +
    S.cats.map(function (c) { return '<button class="chip" data-c="' + c.id + '" aria-pressed="' + (String(S.cat) === String(c.id)) + '">' + esc(c.name) + ' <span class="n">' + (counts[c.id] || 0) + '</span></button>'; }).join('');
  $$('#chips .chip').forEach(function (b) { b.onclick = function () { S.cat = b.dataset.c; drawGrid(); }; });
  var list = base.filter(function (p) { return S.cat === 'all' || String(p.categoryId) === String(S.cat); });
  if (S.sort === 'lo') list.sort(function (a, b) { return a.price - b.price; });
  else if (S.sort === 'hi') list.sort(function (a, b) { return b.price - a.price; });
  $('#cnt').textContent = 'พบ ' + list.length + ' ชิ้น';
  if (!list.length) {
    $('#grid').innerHTML = '<div class="empty" style="grid-column:1/-1">' + ic('search') + '<p class="h3" style="color:var(--ink)">' +
      (S.products.length ? 'ไม่พบสินค้าที่ค้นหา' : 'ยังไม่มีสินค้าวางขาย') + '</p><p>' + (S.products.length ? 'ลองคำค้นอื่น หรือเลือก "ทั้งหมด"' : 'เป็นคนแรกที่ลงขายของมือสองกับเรา') + '</p>' + (S.products.length ? '' : '<button class="btn pri" id="emSell">' + ic('tag', 's20') + 'ลงขายสินค้า</button>') + '</div>';
    var es = $('#emSell'); if (es) es.onclick = function () { go('sell'); };
    return;
  }
  $('#grid').innerHTML = list.map(function (p) {
    return '<button class="pc" data-id="' + esc(p.id) + '" aria-label="' + esc(p.title + ' ราคา ' + money(p.price)) + '"><div class="pimg">' +
      (p.img ? '<img src="' + esc(p.img) + '" alt="" loading="lazy">' : '<div class="noimg">' + ic('image') + '</div>') +
      (p.condition ? '<span class="badge">' + esc(p.condition) + '</span>' : '') +
      (p.n > 1 ? '<span class="cnt">' + ic('image', 's18') + p.n + '</span>' : '') + '</div>' +
      '<div class="pbody"><span class="xs muted">' + esc(catName(p.categoryId)) + (p.size ? ' · ' + esc(p.size) : '') + '</span><span class="pt">' + esc(p.title) + '</span><span class="pp">' + money(p.price) + '</span></div></button>';
  }).join('');
  $$('#grid .pc').forEach(function (b) { b.onclick = function () { go('product', { id: b.dataset.id }); }; });
}

// ---------- หน้าสินค้า ----------
function backBtn(label, to, p) { return '<button class="back" id="back" data-to="' + to + '">' + ic('back', 's20') + esc(label) + '</button>'; }
function bindBack(to, p) { var b = $('#back'); if (b) b.onclick = function () { go(to, p); }; }

function vProduct(p) {
  var card = S.products.filter(function (x) { return x.id === p.id; })[0];
  main.innerHTML = backBtn('กลับหน้าร้าน', 'shop') + '<div class="pdet"><div class="sk" style="aspect-ratio:1/1"></div><div class="stack"><div class="sk" style="height:32px"></div><div class="sk" style="height:120px"></div></div></div>';
  bindBack('shop');
  if (card) drawProduct({ id: card.id, code: card.code, title: card.title, price: card.price, condition: card.condition, size: card.size, images: card.img ? [card.img] : [], category: catName(card.categoryId), status: 'available', seller: {}, loading: true });
  fast('pub_product', { id: p.id }, function () { return call('product', p.id); }).then(function (d) { if (S.view.v === 'product' && S.view.p.id === p.id) drawProduct(d); }).catch(function (e) {
    if (S.view.v !== 'product') return;
    main.innerHTML = backBtn('กลับหน้าร้าน', 'shop') + '<div class="empty">' + ic('alert') + '<p class="h3" style="color:var(--ink)">' + esc(niceErr(e)) + '</p><button class="btn pri" id="b2">ดูสินค้าอื่น</button></div>';
    bindBack('shop'); $('#b2').onclick = function () { go('shop'); };
  });
}
function drawProduct(d) {
  S.cur = d;
  var ob = $('.buybar'); if (ob) ob.remove();
  var g = S.settings || { meetFee: 10, couriers: [] };
  var noDef = /^ไม่มีตำหนิ$/.test(d.defects || '');
  var imgs = d.images.length ? d.images : [''];
  var ships = '<li>' + ic('hand', 's18') + ' รับเอง <b>ฟรี</b></li><li>' + ic('pin', 's18') + ' นัดรับ <b>+' + money(g.meetFee) + '</b></li>' +
    (g.couriers || []).map(function (c) { return '<li>' + ic('truck', 's18') + ' ' + esc(c.name) + ' <b>+' + money(c.fee) + '</b></li>'; }).join('');
  main.innerHTML = backBtn('กลับหน้าร้าน', 'shop') +
    '<div class="pdet"><div><div class="gal" id="gal">' + imgs.map(function (u, i) {
      return u ? '<img src="' + esc(u) + '" alt="รูปสินค้า ' + (i + 1) + '">' : '<div class="noimg" style="flex:0 0 100%;aspect-ratio:1/1">' + ic('image') + '</div>';
    }).join('') + '</div>' + (imgs.length > 1 ? '<div class="dots" id="dots">' + imgs.map(function (u, i) { return '<i class="' + (i ? '' : 'on') + '"></i>'; }).join('') + '</div>' : '') + '</div>' +
    '<div class="stack"><div class="kv">' + (d.category ? '<span class="badge b-pri">' + esc(d.category) + '</span>' : '') +
    (d.condition ? '<span class="badge b-sec">สภาพ: ' + esc(d.condition) + '</span>' : '') + (d.size ? '<span class="badge b-neu">ไซซ์ ' + esc(d.size) + '</span>' : '') +
    '<span class="badge b-neu">รหัส ' + esc(d.code) + '</span></div>' +
    '<h1 class="h1">' + esc(d.title) + '</h1><div class="price" style="font-size:30px;line-height:40px">' + money(d.price) + '</div>' +
    (d.loading ? '<div class="sk" style="height:120px"></div>' :
      (d.seller.nick ? '<div class="row sm muted">' + ic('user', 's18') + '<span>ผู้ขาย: <b style="color:var(--ink)">' + esc(d.seller.nick) + '</b>' + (d.seller.pickup ? ' · จุดรับสินค้า: ' + esc(d.seller.pickup) : '') + '</span></div>' : '') +
      (d.description ? '<div class="box info"><h4>' + ic('info', 's20') + 'รายละเอียดสินค้า</h4><p>' + esc(d.description) + '</p></div>' : '') +
      (d.advice ? '<div class="box info"><h4>' + ic('checkc', 's20') + 'คำแนะนำ</h4><p>' + esc(d.advice) + '</p></div>' : '') +
      (noDef ? '<div class="box ok"><h4>' + ic('check', 's20') + 'ตำหนิ: ไม่มีตำหนิ</h4><p class="sm">ผู้ขายแจ้งว่าสินค้าไม่มีตำหนิ</p></div>'
        : '<div class="box warn"><h4>' + ic('alert', 's20') + 'แจ้งตำหนิ</h4><p>' + esc(d.defects || '-') + '</p></div>') +
      '<div class="box info"><h4>' + ic('truck', 's20') + 'การรับสินค้า</h4><ul class="sm" style="margin:0;padding:0;list-style:none;display:grid;gap:4px">' + ships + '</ul></div>') +
    '</div></div>';
  bindBack('shop');
  var gal = $('#gal'), dots = $('#dots');
  if (gal && dots) gal.onscroll = function () { var i = Math.round(gal.scrollLeft / gal.clientWidth); $$('i', dots).forEach(function (x, j) { x.className = i === j ? 'on' : ''; }); };
  var bar = document.createElement('div');
  bar.className = 'buybar';
  var can = d.status === 'available' && !d.loading;
  var label = d.status === 'reserved' ? 'มีผู้จองอยู่' : d.status === 'sold' ? 'ขายแล้ว' : 'ซื้อเลย';
  bar.innerHTML = '<div class="in2"><div style="flex:1;min-width:0"><span class="xs muted">ราคา</span><div class="price">' + money(d.price) + '</div></div>' +
    '<button class="btn pri lg" id="buy" style="flex:1;max-width:320px"' + (can ? '' : ' disabled') + '>' + (d.loading ? '<span class="spin"></span>กำลังโหลด…' : esc(label)) + '</button></div>';
  if (window.innerWidth >= 860) $('.pdet .stack').appendChild(bar); else { document.body.appendChild(bar); document.body.classList.add('has-buybar'); }
  $('#buy').onclick = function () { go('checkout', { id: d.id }); };
}

// ---------- สั่งซื้อ ----------
function vCheckout(p) {
  var d = S.cur;
  if (!d || d.id !== p.id || !S.settings) { go('product', { id: p.id }, true); return; }
  var g = S.settings, me = lsGet('ms_buyer', {});
  var opts = [{ v: 'pickup', t: 'รับเอง', fee: 0, ic: 'hand', d: d.seller.pickup ? 'รับที่: ' + d.seller.pickup : 'รับสินค้าเองตามจุดที่ร้าน/ผู้ขายแจ้ง' },
    { v: 'meet', t: 'นัดรับ', fee: Number(g.meetFee) || 0, ic: 'pin', d: 'นัดรับตามสถานที่และเวลาที่ตกลงกัน' }]
    .concat((g.couriers || []).map(function (c) { return { v: 'courier:' + c.id, t: 'ส่งพัสดุ · ' + c.name, fee: Number(c.fee) || 0, ic: 'truck', d: 'จัดส่งถึงที่อยู่ของคุณ' }; }));
  S.ship = S.ship && opts.some(function (o) { return o.v === S.ship; }) ? S.ship : 'pickup';
  main.innerHTML = backBtn('กลับไปหน้าสินค้า', 'product', { id: d.id }) +
    '<h1 class="h1" style="margin-bottom:12px">สั่งซื้อสินค้า</h1>' +
    '<div class="pdet"><div class="stack">' +
    '<div class="card li" style="padding:12px 16px">' + (d.images[0] ? '<img class="th" src="' + esc(d.images[0]) + '" alt="">' : '') +
    '<div class="mid"><div class="t1">' + esc(d.title) + '</div><div class="sm muted">' + esc(d.condition) + (d.size ? ' · ไซซ์ ' + esc(d.size) : '') + '</div></div><b class="price" style="font-size:18px">' + money(d.price) + '</b></div>' +
    '<section class="card stack"><h2 class="h3">ข้อมูลผู้ซื้อ</h2>' +
    '<label class="fld"><span class="lb">ชื่อ-นามสกุล <span class="req">*</span></span><input class="in" id="bn" autocomplete="name" value="' + esc(me.name || '') + '"></label>' +
    '<label class="fld"><span class="lb">เบอร์โทร <span class="req">*</span></span><input class="in" id="bp" type="tel" inputmode="numeric" maxlength="10" autocomplete="tel" placeholder="0812345678" value="' + esc(me.phone || '') + '"><span class="hint">ร้านจะติดต่อกลับทางเบอร์นี้</span></label></section>' +
    '<section class="card"><h2 class="h3" style="margin-bottom:10px">วิธีรับสินค้า</h2><div role="radiogroup" aria-label="วิธีรับสินค้า" id="ships">' +
    opts.map(function (o) {
      return '<label class="rc' + (S.ship === o.v ? ' on' : '') + '"><input type="radio" name="ship" value="' + esc(o.v) + '"' + (S.ship === o.v ? ' checked' : '') + '>' +
        '<span class="rh"><span class="rdot"></span>' + ic(o.ic, 's20') + '<span class="rt">' + esc(o.t) + '</span><span class="rf">' + (o.fee ? '+' + money(o.fee) : 'ฟรี') + '</span></span>' +
        '<span class="rb sm muted" style="display:block">' + esc(o.d) + '</span></label>';
    }).join('') +
    (g.couriers && g.couriers.length ? '' : '<p class="xs muted" style="margin:10px 0 0">การส่งพัสดุทางขนส่งเอกชน จะเปิดให้เลือกเร็ว ๆ นี้</p>') + '</div>' +
    '<div id="shipMore" style="margin-top:14px"></div></section></div>' +
    '<div class="stack"><section class="card"><h2 class="h3" style="margin-bottom:10px">สรุปยอด</h2><div class="sum" id="sum"></div>' +
    '<div class="box brand sm" style="margin-top:14px;display:flex;gap:8px">' + ic('clock', 's20') + '<span>กดยืนยันแล้ว ร้านจะ<b>จองสินค้าไว้ให้ ' + (g.holdMin || 60) + ' นาที</b> กรุณาโอนเงินและแนบสลิปภายในเวลานี้</span></div>' +
    '<button class="btn pri lg block" id="place" style="margin-top:14px">ยืนยันสั่งซื้อ</button></section></div></div>';
  bindBack('product', { id: d.id });
  function more() {
    var m = $('#shipMore');
    if (S.ship === 'meet') m.innerHTML = '<label class="fld"><span class="lb">สถานที่และเวลาที่สะดวกนัดรับ <span class="req">*</span></span><textarea class="in" id="meet" placeholder="เช่น BTS อโศก ทางออก 3 วันเสาร์ หลัง 17:00 น.">' + esc(me.meet || '') + '</textarea><span class="hint">ร้านจะโทรยืนยันจุดนัดรับกับคุณอีกครั้ง</span></label>';
    else if (S.ship.indexOf('courier:') === 0) m.innerHTML = '<label class="fld"><span class="lb">ที่อยู่จัดส่ง <span class="req">*</span></span><textarea class="in" id="addr" autocomplete="street-address" placeholder="ชื่อผู้รับ บ้านเลขที่ หมู่บ้าน/อาคาร ถนน ตำบล อำเภอ จังหวัด รหัสไปรษณีย์">' + esc(me.addr || '') + '</textarea><span class="hint">กรอกให้ครบ เพื่อให้ส่งถึงมือคุณ</span></label>';
    else m.innerHTML = '';
    var fee = (opts.filter(function (o) { return o.v === S.ship; })[0] || {}).fee || 0;
    $('#sum').innerHTML = '<div class="r"><span>ราคาสินค้า</span><span>' + money(d.price) + '</span></div><div class="r"><span>ค่าส่ง / นัดรับ</span><span>' + (fee ? money(fee) : 'ฟรี') + '</span></div>' +
      '<div class="r tot"><span>ยอดชำระ</span><b>' + money(d.price + fee) + '</b></div>';
    $('#place').textContent = 'ยืนยันสั่งซื้อ · ' + money(d.price + fee);
  }
  $$('#ships input').forEach(function (r) {
    r.onchange = function () { S.ship = r.value; $$('#ships .rc').forEach(function (l) { l.classList.toggle('on', $('input', l).checked); }); more(); };
  });
  $('#bp').oninput = function () { this.value = digits(this.value).slice(0, 10); };
  more();
  $('#place').onclick = function () {
    var btn = this, name = $('#bn').value.trim(), phone = digits($('#bp').value);
    if (name.length < 2) return markBad($('#bn'), 'กรุณากรอกชื่อผู้ซื้อ');
    if (!/^0\d{9}$/.test(phone)) return markBad($('#bp'), 'เบอร์โทรต้องเป็นตัวเลข 10 หลัก ขึ้นต้นด้วย 0');
    var meet = $('#meet') ? $('#meet').value.trim() : '', addr = $('#addr') ? $('#addr').value.trim() : '';
    if ($('#meet') && meet.length < 3) return markBad($('#meet'), 'กรุณาบอกสถานที่และเวลาที่สะดวกนัดรับ');
    if ($('#addr') && addr.length < 15) return markBad($('#addr'), 'กรุณากรอกที่อยู่ให้ครบ (บ้านเลขที่ ถนน ตำบล อำเภอ จังหวัด รหัสไปรษณีย์)');
    var nb = { name: name, phone: phone, meet: meet || me.meet, addr: addr || me.addr };
    lsSet('ms_buyer', nb);
    setLoading(btn, true, 'กำลังจองสินค้า…');
    var done = busy('กำลังจองสินค้าให้คุณ…');
    call('createOrder', { productId: d.id, name: name, phone: phone, ship: S.ship, meetNote: meet, address: addr }).then(function (r) {
      done();
      var list = lsGet('ms_orders', []).filter(function (o) { return o.code !== r.code; });
      list.unshift({ code: r.code, token: r.token, title: d.title, at: Date.now(), st: 'pending' });
      lsSet('ms_orders', list.slice(0, 30));
      S.products = S.products.filter(function (x) { return x.id !== d.id; });
      go('order', { code: r.code, token: r.token }, true);
    }).catch(function (e) {
      done(); setLoading(btn, false);
      ask({ title: 'สั่งซื้อไม่สำเร็จ', text: niceErr(e), ok: 'ตกลง', cancel: false });
    });
  };
}

function ordersMark(code, st) {
  var list = lsGet('ms_orders', []);
  list.forEach(function (o) { if (o.code === code) o.st = st; });
  lsSet('ms_orders', list); drawNav();
}

var ST = {
  pending: ['b-warn', 'clock', 'รอชำระ / แนบสลิป'], expired: ['b-dan', 'alert', 'หมดเวลาจอง'], paid: ['b-ok', 'checkc', 'แนบสลิปแล้ว · รอร้านตรวจ'],
  done: ['b-ok', 'checkc', 'ร้านยืนยันแล้ว'], cancelled: ['b-dan', 'ban', 'ยกเลิกแล้ว']
};
function stBadge(st, map) { var s = (map || ST)[st] || ['b-neu', 'info', st]; return '<span class="badge ' + s[0] + '">' + ic(s[1], 's18') + esc(s[2]) + '</span>'; }

function vOrder(p) {
  main.innerHTML = backBtn('คำสั่งซื้อของฉัน', 'orders') + '<div class="sk" style="height:140px"></div><div class="sk" style="height:300px;margin-top:16px"></div>';
  bindBack('orders');
  call('getOrder', p.code, p.token).then(function (o) { if (S.view.v === 'order') drawOrder(o, p); }).catch(function (e) {
    main.innerHTML = backBtn('คำสั่งซื้อของฉัน', 'orders') + '<div class="empty">' + ic('alert') + '<p class="h3" style="color:var(--ink)">' + esc(niceErr(e)) + '</p><button class="btn pri" id="retry">ลองใหม่</button></div>';
    bindBack('orders'); $('#retry').onclick = function () { render(); };
  });
}
function orderLink(p) { return (B.url || '') + '?o=' + encodeURIComponent(p.code) + '&t=' + encodeURIComponent(p.token); }
function shipBox(o) {
  return '<div class="sum sm"><div class="r"><span class="muted">การรับสินค้า</span><b>' + esc(o.shipLabel) + '</b></div>' +
    (o.ship === 'pickup' && o.pickup ? '<div class="r"><span class="muted">จุดรับ</span><span style="text-align:right">' + esc(o.pickup) + '</span></div>' : '') +
    (o.meetNote ? '<div class="r"><span class="muted">นัดรับ</span><span style="text-align:right">' + esc(o.meetNote) + '</span></div>' : '') +
    (o.address ? '<div class="r"><span class="muted">ที่อยู่จัดส่ง</span><span style="text-align:right;white-space:pre-wrap">' + esc(o.address) + '</span></div>' : '') +
    '<div class="r"><span class="muted">ผู้ซื้อ</span><span>' + esc(o.buyerName) + ' · ' + esc(o.buyerPhone) + '</span></div></div>';
}
function prodRow(o) {
  return '<div class="li" style="padding-top:0">' + (o.product.img ? '<img class="th" src="' + esc(o.product.img) + '" alt="">' : '<div class="th noimg">' + ic('image') + '</div>') +
    '<div class="mid"><div class="t1">' + esc(o.product.title) + '</div><div class="xs muted">รหัส ' + esc(o.product.code) + ' · สั่งเมื่อ ' + thDate(o.createdAt) + '</div></div></div>';
}
function drawOrder(o, p) {
  ordersMark(o.code, o.status);
  var pay = o.pay || {}, h = backBtn('คำสั่งซื้อของฉัน', 'orders');
  h += '<div class="row between" style="flex-wrap:wrap;margin-bottom:12px"><h1 class="h1">คำสั่งซื้อ ' + esc(o.code) + '</h1>' + stBadge(o.status) + '</div>';
  if (o.status === 'paid' || o.status === 'done') {
    h += '<section class="card" style="text-align:center;padding:28px 16px"><div style="width:72px;height:72px;border-radius:50%;background:var(--success-soft);color:var(--success);display:grid;place-items:center;margin:0 auto 10px">' + ic('check') + '</div>' +
      '<h2 class="h2">' + (o.status === 'done' ? 'ร้านยืนยันการชำระเงินแล้ว' : 'ได้รับสลิปแล้ว ขอบคุณค่ะ') + '</h2>' +
      '<p class="muted" style="margin:6px 0 0">แนบสลิปเมื่อ ' + thDate(o.slipAt) + '<br>ร้านจะตรวจยอดและติดต่อกลับที่เบอร์ <b style="color:var(--ink)">' + esc(o.buyerPhone) + '</b> เพื่อนัดส่ง/รับสินค้า</p></section>';
    h += '<section class="card">' + prodRow(o) + '<div class="sum" style="margin-bottom:12px"><div class="r"><span>ราคาสินค้า</span><span>' + money(o.price) + '</span></div><div class="r"><span>ค่าส่ง / นัดรับ</span><span>' + (o.shipFee ? money(o.shipFee) : 'ฟรี') + '</span></div><div class="r tot"><span>ชำระแล้ว</span><b>' + money(o.total) + '</b></div></div>' + shipBox(o) + '</section>';
    if (o.contact) h += '<p class="sm muted" style="text-align:center;margin-top:16px">สอบถามร้าน: ' + esc(o.contact) + '</p>';
    main.innerHTML = h; bindBack('orders'); return;
  }
  if (o.status === 'cancelled') {
    h += '<div class="box dan"><h4>' + ic('ban', 's20') + 'คำสั่งซื้อนี้ถูกยกเลิก</h4><p class="sm">หากโอนเงินแล้ว กรุณาติดต่อร้านเพื่อรับเงินคืน' + (o.contact ? ' · ' + esc(o.contact) : '') + '</p></div>';
    main.innerHTML = h + '<section class="card" style="margin-top:16px">' + prodRow(o) + shipBox(o) + '</section>'; bindBack('orders'); return;
  }
  var exp = o.status === 'expired';
  h += exp ? '<div class="box dan" style="margin-bottom:16px"><h4>' + ic('alert', 's20') + 'หมดเวลาจองสินค้าแล้ว</h4><p class="sm">ถ้าคุณ<b>โอนเงินไปแล้ว</b> แนบสลิปด้านล่างได้เลย ระบบจะตรวจว่าสินค้ายังว่างอยู่หรือไม่</p></div>'
    : '<div class="alert-big" role="alert" style="margin-bottom:16px">' + ic('alert') + '<div><span class="ttl">สำคัญมาก! โอนเงินแล้ว ต้องกลับมาแนบสลิปที่หน้านี้</span>' +
      '<span class="sm">ถ้าโอนแล้วไม่แนบสลิป ร้านจะไม่รู้ว่าคุณชำระแล้ว <b>คำสั่งซื้อจะไม่สำเร็จ</b> และสินค้าจะถูกปล่อยให้คนอื่นเมื่อหมดเวลาจอง</span>' +
      '<div class="sm" style="margin-top:6px">' + ic('clock', 's18') + ' จองไว้ให้ถึง <b>' + hm(o.expiresAt) + '</b> · เหลือ <span class="timer" id="timer">--:--</span></div><button class="btn out sm jump" id="jump">' + ic('upload', 's18') + 'โอนแล้ว? ไปแนบสลิป</button></div></div>';
  h += '<div class="pdet"><div class="stack">' +
    '<div class="amt"><div class="sm" style="opacity:.95">ยอดที่ต้องโอน</div><div class="v">' + money(o.total) + '</div><div class="xs" style="opacity:.95">สินค้า ' + money(o.price) + (o.shipFee ? ' + ค่าส่ง/นัดรับ ' + money(o.shipFee) : ' · รับเองฟรี') + '</div></div>' +
    '<ol class="steps card sm" style="padding:16px"><li><span><b>สแกน QR พร้อมเพย์</b> หรือ<b>โอนเข้าบัญชี</b>ด้านล่าง ยอด ' + money(o.total) + '</span></li><li><span><b>กลับมาหน้านี้ แล้วแนบสลิป</b> กดปุ่ม "ส่งสลิป"</span></li><li><span>ร้านตรวจยอดแล้ว<b>ติดต่อกลับ</b>เพื่อนัดส่ง/รับสินค้า</span></li></ol>';
  if (pay.promptpay) {
    var src = qrImg(ppPayload(pay.promptpay, o.total));
    h += '<section class="card stack"><h2 class="h3 row">' + ic('qr', 's20') + 'สแกนจ่ายด้วยพร้อมเพย์</h2><div class="qr"><span class="pp-head">PromptPay · พร้อมเพย์</span>' +
      (src ? '<img src="' + src + '" alt="QR พร้อมเพย์ ยอด ' + money(o.total) + '">' : '<p class="sm muted">โหลด QR ไม่ได้ ใช้การโอนเข้าบัญชีแทน</p>') +
      '<b class="price">' + money(o.total) + '</b><span class="sm muted">' + esc(pay.accountName || '') + '</span></div><p class="xs muted" style="margin:0">กดค้างที่รูป QR เพื่อบันทึก แล้วเปิดแอปธนาคาร เลือกสแกนจากรูปภาพ · ยอดเงินใส่ไว้ใน QR แล้ว</p></section>';
  }
  if (pay.accountNo) {
    h += '<section class="card stack"><h2 class="h3 row">' + ic('bank', 's20') + 'หรือโอนเข้าบัญชี</h2><div class="sm">ธนาคาร <b>' + esc(pay.bankName) + '</b></div>' +
      '<div class="copy"><b>' + esc(pay.accountNo) + '</b><button class="btn out sm" id="cpAcc">' + ic('copy', 's18') + 'คัดลอก</button></div><div class="sm">ชื่อบัญชี <b>' + esc(pay.accountName) + '</b></div></section>';
  }
  if (!pay.promptpay && !pay.accountNo) h += '<div class="box warn"><h4>' + ic('alert', 's20') + 'ร้านยังไม่ได้ตั้งบัญชีรับเงิน</h4><p class="sm">กรุณาติดต่อร้าน' + (o.contact ? ': ' + esc(o.contact) : '') + '</p></div>';
  h += '</div><div class="stack"><section class="card stack" id="slipSec"><h2 class="h3 row">' + ic('upload', 's20') + 'แนบสลิปการโอน</h2>' +
    '<label class="drop" id="drop"><input type="file" id="slipIn" accept="image/*" hidden>' + ic('camera') + '<b>แตะเพื่อเลือกรูปสลิป</b><div class="sm muted">ถ่ายรูปหรือเลือกจากคลังภาพ</div></label>' +
    '<div id="slipPv" hidden></div><button class="btn pri lg block" id="sendSlip" disabled>' + ic('send', 's20') + 'ส่งสลิปยืนยันการชำระเงิน</button>' +
    '<p class="xs muted" style="margin:0" id="slipHint">เลือกรูปสลิปก่อน แล้วปุ่มจะกดได้</p></section>' +
    '<section class="card">' + prodRow(o) + shipBox(o) + '</section>' +
    '<section class="card stack"><h2 class="h3 row">' + ic('link', 's20') + 'เก็บลิงก์คำสั่งซื้อนี้ไว้</h2><p class="sm muted" style="margin:0">ใช้เปิดหน้านี้อีกครั้งเพื่อแนบสลิป หรือดูได้ที่เมนู "คำสั่งซื้อ" บนเครื่องนี้</p>' +
    '<button class="btn out block" id="cpLink">' + ic('copy', 's18') + 'คัดลอกลิงก์คำสั่งซื้อ</button></section></div></div>';
  main.innerHTML = h;
  bindBack('orders');
  if ($('#jump')) $('#jump').onclick = function () { $('#slipSec').scrollIntoView({ behavior: 'smooth', block: 'start' }); };
  if ($('#cpAcc')) $('#cpAcc').onclick = function () { copyText(pay.accountNo); };
  $('#cpLink').onclick = function () { copyText(orderLink(p)); };
  if (!exp) {
    var end = new Date(o.expiresAt).getTime();
    var tick = function () {
      var s = Math.max(0, Math.round((end - Date.now()) / 1000));
      var t = $('#timer'); if (t) t.textContent = Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2) + ' นาที';
      if (!s && S.timer) { clearInterval(S.timer); S.timer = null; render(); }
    };
    tick(); S.timer = setInterval(tick, 1000);
  }
  var slip = null;
  $('#slipIn').onchange = function () {
    var f = this.files[0]; if (!f) return;
    var done = busy('กำลังเตรียมรูปสลิป…');
    compress(f, 1600, 0.85).then(function (u) {
      done(); slip = u;
      var pv = $('#slipPv'); pv.hidden = false;
      pv.innerHTML = '<img class="slipprev" src="' + u + '" alt="ตัวอย่างสลิป"><button class="btn ghost block" id="reSlip" style="margin-top:6px">' + ic('image', 's18') + 'เปลี่ยนรูปสลิป</button>';
      $('#reSlip').onclick = function () { $('#slipIn').click(); };
      $('#drop').hidden = true;
      $('#sendSlip').disabled = false; $('#slipHint').textContent = 'ตรวจว่ารูปสลิปชัด เห็นยอดเงินและเวลาโอน แล้วกดส่ง';
    }).catch(function (e) { done(); toast(niceErr(e), false); });
  };
  $('#sendSlip').onclick = function () {
    if (!slip) return;
    var btn = this;
    setLoading(btn, true, 'กำลังส่งสลิป…');
    var done = busy('กำลังส่งสลิปให้ร้าน…', 'อาจใช้เวลาประมาณ 10 วินาที ไม่ต้องกดซ้ำ');
    call('submitSlip', o.code, p.token, slip.split(',')[1], 'image/jpeg').then(function (r) {
      done(); toast('ส่งสลิปเรียบร้อยแล้ว'); drawOrder(r, p); window.scrollTo(0, 0);
    }).catch(function (e) {
      done(); setLoading(btn, false);
      ask({ title: 'ส่งสลิปไม่สำเร็จ', text: niceErr(e) + '\n\nกดปุ่ม "ส่งสลิป" อีกครั้งได้เลย', ok: 'ตกลง', cancel: false });
    });
  };
}

function vOrders() {
  var list = lsGet('ms_orders', []);
  main.innerHTML = '<h1 class="h1" style="margin-bottom:12px">คำสั่งซื้อของฉัน</h1><div id="olist">' +
    (list.length ? '<div class="card"><div class="sk" style="height:64px"></div></div>' : '<div class="card empty">' + ic('list') + '<p class="h3" style="color:var(--ink)">ยังไม่มีคำสั่งซื้อบนเครื่องนี้</p><p>สั่งซื้อจากเครื่องอื่น? ค้นหาด้วยเลขที่คำสั่งซื้อด้านล่าง</p></div>') + '</div>' +
    '<section class="card stack" style="margin-top:16px"><h2 class="h3">ค้นหาคำสั่งซื้อ</h2><div class="grid2">' +
    '<label class="fld"><span class="lb">เลขที่คำสั่งซื้อ</span><input class="in" id="fc" placeholder="เช่น MS691211-0001" autocapitalize="characters"></label>' +
    '<label class="fld"><span class="lb">เบอร์โทรที่ใช้สั่ง</span><input class="in" id="fp" type="tel" inputmode="numeric" maxlength="10"></label></div>' +
    '<button class="btn out block" id="find">' + ic('search', 's18') + 'ค้นหา</button></section>';
  $('#fp').oninput = function () { this.value = digits(this.value).slice(0, 10); };
  $('#find').onclick = function () {
    var c = $('#fc').value.trim(), ph = digits($('#fp').value), btn = this;
    if (c.length < 6) return markBad($('#fc'), 'กรุณากรอกเลขที่คำสั่งซื้อ');
    if (!/^0\d{9}$/.test(ph)) return markBad($('#fp'), 'เบอร์โทร 10 หลัก');
    setLoading(btn, true, 'กำลังค้นหา…');
    call('findOrder', c, ph).then(function (r) {
      var l = lsGet('ms_orders', []).filter(function (o) { return o.code !== r.code; });
      l.unshift({ code: r.code, token: r.token, title: r.view.product.title, at: Date.now(), st: r.view.status });
      lsSet('ms_orders', l.slice(0, 30));
      go('order', { code: r.code, token: r.token });
    }).catch(function (e) { setLoading(btn, false); toast(niceErr(e), false); });
  };
  if (!list.length) return;
  call('myOrders', list.map(function (x) { return { code: x.code, token: x.token }; })).then(function (rows) {
    if (S.view.v !== 'orders') return;
    rows.forEach(function (r) { ordersMark(r.code, r.status); });
    if (!rows.length) { $('#olist').innerHTML = '<div class="card empty"><p>ไม่พบคำสั่งซื้อ</p></div>'; return; }
    $('#olist').innerHTML = '<div class="card" style="padding:4px 16px">' + rows.map(function (o) {
      return '<button class="li" style="width:100%;background:none;border-left:0;border-right:0;border-top:0;text-align:left;cursor:pointer" data-c="' + esc(o.code) + '">' +
        (o.product.img ? '<img class="th" src="' + esc(o.product.img) + '" alt="">' : '<div class="th noimg">' + ic('image') + '</div>') +
        '<div class="mid"><div class="t1">' + esc(o.product.title) + '</div><div class="xs muted">' + esc(o.code) + ' · ' + thDate(o.createdAt) + '</div><div style="margin-top:4px">' + stBadge(o.status) + '</div></div><b>' + money(o.total) + '</b></button>';
    }).join('') + '</div>';
    $$('#olist [data-c]').forEach(function (b) {
      b.onclick = function () { var x = lsGet('ms_orders', []).filter(function (o) { return o.code === b.dataset.c; })[0]; if (x) go('order', { code: x.code, token: x.token }); };
    });
  }).catch(function (e) { $('#olist').innerHTML = '<div class="card">' + errBox(e) + '</div>'; $('#retry').onclick = function () { render(); }; });
}

// ---------- ผู้ขาย ----------
function sellerAuthFail(e) {
  if (e && e.auth) { S.seller = ''; lsSet('ms_seller_tok', ''); S.sd = null; toast(niceErr(e), false); go('sell', {}, true); return true; }
  return false;
}
var EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
function needInit(again) {
  if (S.settings) return false;
  main.innerHTML = '<div class="sk" style="height:420px"></div>';
  loadInit().then(again).catch(function (e) { main.innerHTML = errBox(e); $('#retry').onclick = function () { render(); }; });
  return true;
}
function vSell() {
  if (needInit(function () { if (S.view.v === 'sell') vSell(); })) return;
  if (S.seller) return sellerHome();
  var g = S.settings || { gpPct: 5, banks: [] };
  var mode = S.sMode || (lsGet('ms_seller_phone', '') ? 'login' : 'reg');
  var banks = (g.banks || []).map(function (b) { return '<option>' + esc(b) + '</option>'; }).join('');
  main.innerHTML = '<section class="hero"><div style="position:relative;z-index:1"><p class="h1" style="color:#fff">ลงขายของมือสองกับเรา</p>' +
    '<ul class="sm" style="margin:8px 0 0;padding-left:18px"><li>ลงขายฟรี ไม่มีค่าแรกเข้า</li><li>หัก GP ' + (g.gpPct || 5) + '% เฉพาะชิ้นที่ขายได้</li><li>ลูกค้าโอนเงินให้ร้าน ร้านโอนต่อให้คุณ</li></ul></div></section>' +
    '<div class="seg" role="tablist" style="margin-bottom:16px"><button role="tab" data-m="reg" aria-selected="' + (mode === 'reg') + '">สมัครผู้ขาย</button><button role="tab" data-m="login" aria-selected="' + (mode === 'login') + '">เข้าสู่ระบบ</button></div><div id="sbox"></div>';
  $$('.seg button').forEach(function (b) { b.onclick = function () { S.sMode = b.dataset.m; vSell(); }; });
  var box = $('#sbox');
  if (mode === 'login') {
    box.innerHTML = '<section class="card stack" style="max-width:480px;margin:0 auto"><h2 class="h3">เข้าสู่ระบบผู้ขาย</h2>' +
      '<label class="fld"><span class="lb">เบอร์โทร</span><input class="in" id="lp" type="tel" inputmode="numeric" maxlength="10" autocomplete="username" value="' + esc(lsGet('ms_seller_phone', '')) + '"></label>' +
      '<label class="fld"><span class="lb">PIN 6 หลัก</span><input class="in" id="lpin" type="password" inputmode="numeric" maxlength="6" autocomplete="current-password"></label>' +
      '<button class="btn pri lg block" id="login">เข้าสู่ระบบ</button><p class="sm muted" style="margin:0">ลืม PIN? ติดต่อร้านเพื่อขอ PIN ใหม่' + (g.contact ? ' · ' + esc(g.contact) : '') + '</p></section>';
    $('#lp').oninput = function () { this.value = digits(this.value).slice(0, 10); };
    $('#lpin').oninput = function () { this.value = digits(this.value).slice(0, 6); };
    $('#lpin').onkeydown = function (e) { if (e.key === 'Enter') $('#login').click(); };
    $('#login').onclick = function () {
      var ph = digits($('#lp').value), pin = $('#lpin').value, btn = this;
      if (!/^0\d{9}$/.test(ph)) return markBad($('#lp'), 'เบอร์โทร 10 หลัก ขึ้นต้นด้วย 0');
      if (!/^\d{6}$/.test(pin)) return markBad($('#lpin'), 'PIN ตัวเลข 6 หลัก');
      setLoading(btn, true, 'กำลังเข้าสู่ระบบ…');
      call('sellerLogin', ph, pin).then(function (r) {
        S.seller = r.token; lsSet('ms_seller_tok', r.token); lsSet('ms_seller_phone', ph); S.sd = null; vSell();
      }).catch(function (e) { setLoading(btn, false); markBad($('#lpin'), niceErr(e)); $('#lpin').value = ''; });
    };
    return;
  }
  box.innerHTML = '<section class="card stack"><h2 class="h3">ข้อมูลผู้ขาย</h2><div class="grid2">' +
    '<label class="fld"><span class="lb">ชื่อ-นามสกุล <span class="req">*</span></span><input class="in" id="rn" autocomplete="name"></label>' +
    '<label class="fld"><span class="lb">ชื่อเล่น / ชื่อร้าน</span><input class="in" id="rk" placeholder="แสดงในหน้าสินค้า"></label>' +
    '<label class="fld"><span class="lb">เบอร์โทร <span class="req">*</span></span><input class="in" id="rp" type="tel" inputmode="numeric" maxlength="10" autocomplete="tel"><span class="hint">ใช้เข้าสู่ระบบ และให้ร้านติดต่อ</span></label>' +
    '<label class="fld"><span class="lb">อีเมล <span class="req">*</span></span><input class="in" id="re" type="email" inputmode="email" autocomplete="email" autocapitalize="off" placeholder="name@gmail.com"><span class="hint">ระบบส่งอีเมลแจ้งทันทีเมื่อสินค้าของคุณขายได้</span></label>' +
    '<label class="fld"><span class="lb">LINE ID</span><input class="in" id="rl" autocapitalize="off"></label>' +
    '<label class="fld"><span class="lb">ตั้ง PIN 6 หลัก <span class="req">*</span></span><input class="in" id="rpin" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"><span class="hint">ใช้เข้าสู่ระบบ ห้ามใช้เลขเรียง เช่น 123456</span></label>' +
    '<label class="fld"><span class="lb">ยืนยัน PIN <span class="req">*</span></span><input class="in" id="rpin2" type="password" inputmode="numeric" maxlength="6" autocomplete="new-password"></label></div>' +
    '<label class="fld"><span class="lb">จุดรับสินค้า / พื้นที่สะดวกนัดรับ</span><input class="in" id="ra" placeholder="เช่น ลาดพร้าว 71 หรือ BTS อารีย์"><span class="hint">แสดงให้ลูกค้าเห็น เมื่อเลือกรับเองหรือนัดรับ</span></label></section>' +
    '<section class="card stack"><h2 class="h3 row">' + ic('bank', 's20') + 'บัญชีรับเงินจากร้าน</h2><div class="grid2">' +
    '<label class="fld"><span class="lb">ธนาคาร <span class="req">*</span></span><select class="in" id="rb"><option value="">เลือกธนาคาร</option>' + banks + '</select></label>' +
    '<label class="fld"><span class="lb">เลขที่บัญชี <span class="req">*</span></span><input class="in" id="rno" inputmode="numeric" placeholder="ตัวเลขเท่านั้น"></label>' +
    '<label class="fld"><span class="lb">ชื่อบัญชี <span class="req">*</span></span><input class="in" id="rname"></label>' +
    '<label class="fld"><span class="lb">พร้อมเพย์ (ถ้ามี)</span><input class="in" id="rpp" inputmode="numeric" placeholder="เบอร์โทร หรือเลขบัตรประชาชน"></label></div></section>' +
    '<section class="card stack"><h2 class="h3">เงื่อนไขการขาย (GP ' + (g.gpPct || 5) + '%)</h2><div class="terms"><ol>' +
    '<li>ร้านหักค่าบริการ <b>GP ' + (g.gpPct || 5) + '%</b> จากราคาสินค้าทุกชิ้นที่ขายได้</li>' +
    '<li>ราคาที่คุณตั้งคือราคาที่ลูกค้าเห็น <b>(รวม GP แล้ว)</b> เช่น ตั้ง ฿100 คุณจะได้รับ ' + money(100 - (g.gpPct || 5)) + '</li>' +
    '<li>ลูกค้าโอนเงินให้ร้าน ร้านตรวจสลิปแล้วโอนให้คุณตามบัญชีด้านบน (รวมค่าส่ง/ค่านัดรับที่ลูกค้าจ่าย)</li>' +
    '<li>ใส่รูปจริงของสินค้า และแจ้งตำหนิตามจริงทุกครั้ง</li>' +
    '<li>ลงขายฟรี ซ่อนหรือลบสินค้าได้ตลอด ยกเว้นสินค้าที่มีคนจองแล้ว</li></ol></div>' +
    '<label class="chk"><input type="checkbox" id="rgp"><span>ฉันอ่านและ<b>ยอมรับเงื่อนไข GP ' + (g.gpPct || 5) + '%</b> ของร้าน</span></label>' +
    '<button class="btn pri lg block" id="reg">สมัครและเริ่มลงขาย</button></section>';
  ['rp', 'rpin', 'rpin2', 'rno', 'rpp'].forEach(function (id) { var mx = { rp: 10, rpin: 6, rpin2: 6, rno: 15, rpp: 13 }[id]; $('#' + id).oninput = function () { this.value = digits(this.value).slice(0, mx); }; });
  $('#reg').onclick = function () {
    var f = { name: $('#rn').value.trim(), nick: $('#rk').value.trim(), phone: digits($('#rp').value), email: $('#re').value.trim(), lineId: $('#rl').value.trim(), pin: $('#rpin').value,
      pickup: $('#ra').value.trim(), bankName: $('#rb').value, accountNo: digits($('#rno').value), accountName: $('#rname').value.trim(), promptpay: digits($('#rpp').value), acceptGp: $('#rgp').checked };
    if (f.name.length < 4) return markBad($('#rn'), 'กรุณากรอกชื่อ-นามสกุล');
    if (!/^0\d{9}$/.test(f.phone)) return markBad($('#rp'), 'เบอร์โทร 10 หลัก ขึ้นต้นด้วย 0');
    if (!EMAIL_RE.test(f.email)) return markBad($('#re'), 'กรุณากรอกอีเมลให้ถูกต้อง');
    if (!/^\d{6}$/.test(f.pin)) return markBad($('#rpin'), 'PIN ต้องเป็นตัวเลข 6 หลัก');
    if (f.pin !== $('#rpin2').value) return markBad($('#rpin2'), 'PIN ทั้งสองช่องไม่ตรงกัน');
    if (!f.bankName) return markBad($('#rb'), 'กรุณาเลือกธนาคาร');
    if (!/^\d{10,15}$/.test(f.accountNo)) return markBad($('#rno'), 'เลขที่บัญชี 10–15 หลัก');
    if (f.accountName.length < 4) return markBad($('#rname'), 'กรุณากรอกชื่อบัญชี');
    if (f.promptpay && !/^(0\d{9}|\d{13})$/.test(f.promptpay)) return markBad($('#rpp'), 'เบอร์โทร 10 หลัก หรือเลขบัตร 13 หลัก');
    if (!f.acceptGp) { var c = $('#rgp'); c.closest('.chk').style.color = 'var(--danger)'; c.focus(); toast('กรุณาติ๊กยอมรับเงื่อนไข GP ก่อนสมัคร', false); return; }
    var btn = this; setLoading(btn, true, 'กำลังสมัคร…');
    var done = busy('กำลังสร้างบัญชีผู้ขาย…');
    call('sellerRegister', f).then(function (r) {
      done(); S.seller = r.token; lsSet('ms_seller_tok', r.token); lsSet('ms_seller_phone', f.phone); S.sd = null;
      toast('สมัครเรียบร้อย เริ่มลงขายได้เลย'); vSell();
    }).catch(function (e) { done(); setLoading(btn, false); ask({ title: 'สมัครไม่สำเร็จ', text: niceErr(e), cancel: false }); });
  };
}

var PST = { available: ['b-ok', 'eye', 'วางขายอยู่'], reserved: ['b-warn', 'clock', 'มีคนจอง รอชำระ'], sold: ['b-pri', 'checkc', 'ขายแล้ว'], hidden: ['b-neu', 'eyeoff', 'ซ่อนอยู่'] };
function loadSeller() {
  return call('sellerMe', S.seller).then(function (d) { S.sd = d; S.cats = d.categories; S.settings = S.settings || d.settings; return d; });
}
function sellerHome() {
  if (!S.sd) {
    main.innerHTML = '<div class="sk" style="height:120px"></div><div class="sk" style="height:300px;margin-top:16px"></div>';
    loadSeller().then(function () { if (S.view.v === 'sell') sellerHome(); }).catch(function (e) {
      if (!sellerAuthFail(e)) { main.innerHTML = errBox(e); $('#retry').onclick = function () { render(); }; }
    });
    return;
  }
  var d = S.sd, me = d.me;
  var cnt = { available: 0, reserved: 0, sold: 0, hidden: 0 };
  d.products.forEach(function (p) { cnt[p.status] = (cnt[p.status] || 0) + 1; });
  var wait = d.sales.filter(function (x) { return x.status === 'paid'; }).reduce(function (a, x) { return a + x.net; }, 0);
  main.innerHTML = '<section class="hero"><div style="position:relative;z-index:1"><p class="sm" style="margin:0;opacity:.95">ผู้ขาย ' + esc(me.code) + '</p><p class="h2">สวัสดี ' + esc(me.nick || me.name) + '</p>' +
    '<button class="btn sec" id="addP" style="margin-top:12px">' + ic('plus', 's20') + 'ลงขายสินค้าใหม่</button></div></section>' +
    '<div class="kpis" style="margin-bottom:16px"><div class="kpi"><b>' + cnt.available + '</b><span>วางขายอยู่</span></div><div class="kpi"><b>' + d.sales.length + '</b><span>ขายได้แล้ว</span></div>' +
    '<div class="kpi"><b style="color:var(--primary-text)">' + money(wait) + '</b><span>รอร้านโอนให้</span></div></div>' +
    (!me.email ? '<div class="box warn sm" style="margin-bottom:16px"><h4>' + ic('alert', 's20') + 'ยังไม่ได้ใส่อีเมล</h4><p>ใส่อีเมลในแท็บ "บัญชีของฉัน" เพื่อรับแจ้งเตือนเมื่อสินค้าขายได้</p></div>' : '') +
    (d.newSales && S.sTab !== 'sales' ? '<button type="button" class="newsale" id="newSale">' + ic('checkc', 's28') + '<span><b>ขายแล้ว ' + d.newSales + ' ชิ้น!</b><small>แตะเพื่อดูรายละเอียด และส่งของให้ลูกค้า</small></span>' + '<svg class="ic s20" viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>' : '') +
    '<div class="tabs" role="tablist"><button role="tab" data-t="items" aria-selected="' + (S.sTab === 'items') + '">สินค้าของฉัน</button><button role="tab" data-t="sales" aria-selected="' + (S.sTab === 'sales') + '">ยอดขาย' + (d.newSales ? ' <span class="tdot" aria-label="ใหม่ ' + d.newSales + ' รายการ">' + d.newSales + '</span>' : '') + '</button><button role="tab" data-t="acc" aria-selected="' + (S.sTab === 'acc') + '">บัญชีของฉัน</button></div><div id="stab"></div>';
  $('#addP').onclick = function () { go('pform', {}); };
  var ns = $('#newSale'); if (ns) ns.onclick = function () { S.sTab = 'sales'; sellerHome(); };
  $$('.tabs button').forEach(function (b) { b.onclick = function () { S.sTab = b.dataset.t; sellerHome(); }; });
  ({ items: sItems, sales: sSales, acc: sAcc })[S.sTab]();
  if (S.sTab === 'sales' && d.newSales) {
    d.newSales = 0;
    call('sellerSeen', S.seller).then(function () { S.sd.sales.forEach(function (x) { setTimeout(function () { x.isNew = false; }, 0); }); }).catch(function () {});
  }
  drawNav();
  salePoll();
}
// แจ้งเตือนบนหน้าผู้ขาย: เช็คยอดขายใหม่ทุก 30 วินาที ระหว่างเปิดหน้านี้ไว้
var pollT = null, pollN = -1;
function salePoll() {
  if (pollT) return;
  pollN = S.sd ? S.sd.newSales : 0;
  pollT = setInterval(function () {
    if (!S.seller || !S.sd || document.hidden || S.view.v !== 'sell') return;
    call('sellerPing', S.seller).then(function (r) {
      if (r.newSales > pollN && r.items[0]) {
        var t = 'ขายแล้ว: ' + r.items[0].title + (r.newSales - pollN > 1 ? ' และอีก ' + (r.newSales - pollN - 1) + ' ชิ้น' : '');
        toast(t);
        try { if (window.Notification && Notification.permission === 'granted') new Notification('Loh Too · สินค้าขายได้แล้ว', { body: t }); } catch (e) {}
        loadSeller().then(function () { if (S.view.v === 'sell' && S.sTab !== 'acc') sellerHome(); });
      }
      pollN = r.newSales;
    }).catch(function () {});
  }, 30000);
}
function sItems() {
  var d = S.sd, f = S.sFilter;
  var list = d.products.filter(function (p) { return f === 'all' || p.status === f; });
  var chips = [['all', 'ทั้งหมด'], ['available', 'วางขาย'], ['reserved', 'มีคนจอง'], ['sold', 'ขายแล้ว'], ['hidden', 'ซ่อน']].map(function (c) {
    var n = c[0] === 'all' ? d.products.length : d.products.filter(function (p) { return p.status === c[0]; }).length;
    return '<button class="chip" data-f="' + c[0] + '" aria-pressed="' + (f === c[0]) + '">' + c[1] + ' <span class="n">' + n + '</span></button>';
  }).join('');
  $('#stab').innerHTML = '<div class="chips" style="padding-top:0">' + chips + '</div>' + (list.length ? '<div class="card" style="padding:4px 16px">' + list.map(function (p) {
    var net = p.price - Math.round(p.price * p.gpPct) / 100, can = p.status === 'available' || p.status === 'hidden';
    return '<div class="li">' + (p.images[0] ? '<img class="th" src="' + esc(p.images[0].url) + '" alt="">' : '<div class="th noimg">' + ic('image') + '</div>') +
      '<div class="mid"><div class="t1">' + esc(p.title) + '</div><div class="sm"><b class="price" style="font-size:16px">' + money(p.price) + '</b> <span class="muted">· คุณได้รับ ' + money(net) + '</span></div>' +
      '<div class="row" style="gap:6px;margin-top:4px;flex-wrap:wrap">' + stBadge(p.status, PST) + '<span class="xs muted">' + esc(p.code) + '</span></div>' +
      (can ? '<div class="row" style="gap:6px;margin-top:8px;flex-wrap:wrap"><button class="btn out sm" data-e="' + p.id + '">' + ic('edit', 's18') + 'แก้ไข</button>' +
        '<button class="btn out sm" data-h="' + p.id + '">' + ic(p.status === 'hidden' ? 'eye' : 'eyeoff', 's18') + (p.status === 'hidden' ? 'วางขายอีกครั้ง' : 'ซ่อน') + '</button>' +
        '<button class="btn dan sm" data-d="' + p.id + '">' + ic('trash', 's18') + 'ลบ</button></div>' : '') + '</div></div>';
  }).join('') + '</div>' : '<div class="card empty">' + ic('tag') + '<p class="h3" style="color:var(--ink)">' + (d.products.length ? 'ไม่มีสินค้าในสถานะนี้' : 'ยังไม่มีสินค้า') + '</p>' + (d.products.length ? '' : '<p>กด "ลงขายสินค้าใหม่" เพื่อเริ่มขาย</p>') + '</div>');
  $$('#stab [data-f]').forEach(function (b) { b.onclick = function () { S.sFilter = b.dataset.f; sItems(); }; });
  $$('#stab [data-e]').forEach(function (b) { b.onclick = function () { go('pform', { id: b.dataset.e }); }; });
  $$('#stab [data-h]').forEach(function (b) {
    b.onclick = function () {
      var p = d.products.filter(function (x) { return x.id === b.dataset.h; })[0], act = p.status === 'hidden' ? 'show' : 'hide';
      setLoading(b, true, 'กำลังบันทึก…');
      call('sellerProductStatus', S.seller, p.id, act).then(function () { p.status = act === 'hide' ? 'hidden' : 'available'; toast(act === 'hide' ? 'ซ่อนสินค้าแล้ว ลูกค้าจะไม่เห็น' : 'วางขายอีกครั้งแล้ว'); sellerHome(); lsSet('ms_init', null); })
        .catch(function (e) { setLoading(b, false); if (!sellerAuthFail(e)) toast(niceErr(e), false); });
    };
  });
  $$('#stab [data-d]').forEach(function (b) {
    b.onclick = function () {
      var p = d.products.filter(function (x) { return x.id === b.dataset.d; })[0];
      ask({ title: 'ลบสินค้านี้?', text: '"' + p.title + '" จะถูกนำออกจากร้านและลบรูปทั้งหมด กู้คืนไม่ได้', ok: 'ลบสินค้า', tone: 'danger' }).then(function (y) {
        if (!y) return;
        var done = busy('กำลังลบสินค้า…');
        call('sellerProductStatus', S.seller, p.id, 'delete').then(function () { done(); d.products = d.products.filter(function (x) { return x.id !== p.id; }); toast('ลบสินค้าแล้ว'); sellerHome(); })
          .catch(function (e) { done(); if (!sellerAuthFail(e)) toast(niceErr(e), false); });
      });
    };
  });
}
function sSales() {
  var s = S.sd.sales;
  $('#stab').innerHTML = s.length ? s.map(function (x) {
    return '<section class="card stack' + (x.isNew ? ' isnew' : '') + '"><div class="row between" style="flex-wrap:wrap"><b>' + (x.isNew ? '<span class="badge b-pri" style="margin-right:6px">ใหม่</span>' : '') + esc(x.title) + '</b>' +
      (x.status === 'done' ? '<span class="badge b-ok">' + ic('checkc', 's18') + 'ร้านโอนให้แล้ว ' + thDate(x.payoutAt, false) + '</span>' : '<span class="badge b-warn">' + ic('clock', 's18') + 'รอร้านโอนให้</span>') + '</div>' +
      '<div class="sum sm"><div class="r"><span>ราคาขาย</span><span>' + money(x.price) + '</span></div><div class="r"><span>หัก GP ' + x.gpPct + '%</span><span style="color:var(--danger)">− ' + money(x.gp) + '</span></div>' +
      (x.shipFee ? '<div class="r"><span>ค่าส่ง/นัดรับ</span><span>+ ' + money(x.shipFee) + '</span></div>' : '') + '<div class="r tot" style="font-size:18px"><span>คุณได้รับ</span><b>' + money(x.net) + '</b></div></div>' +
      '<div class="box brand sm"><h4>' + ic('truck', 's20') + 'ส่งสินค้าให้ลูกค้า · ' + esc(x.shipLabel) + '</h4><p>' + esc(x.buyerName) + ' · <a href="tel:' + esc(x.buyerPhone) + '">' + esc(x.buyerPhone) + '</a>' +
      (x.address ? '\nที่อยู่: ' + esc(x.address) : '') + (x.meetNote ? '\nนัดรับ: ' + esc(x.meetNote) : '') + '</p></div>' +
      '<span class="xs muted">คำสั่งซื้อ ' + esc(x.code) + ' · ลูกค้าชำระเมื่อ ' + thDate(x.paidAt) + '</span></section>';
  }).join('') : '<div class="card empty">' + ic('list') + '<p class="h3" style="color:var(--ink)">ยังไม่มียอดขาย</p><p>เมื่อลูกค้าชำระเงินแล้ว รายการจะแสดงที่นี่ พร้อมข้อมูลสำหรับส่งของ</p></div>';
}
function sAcc() {
  var me = S.sd.me, g = S.sd.settings;
  var banks = (g.banks || []).map(function (b) { return '<option' + (b === me.bankName ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('');
  $('#stab').innerHTML = '<section class="card stack"><h2 class="h3">ข้อมูลผู้ขาย</h2><div class="grid2">' +
    '<label class="fld"><span class="lb">ชื่อ-นามสกุล *</span><input class="in" id="an" value="' + esc(me.name) + '"></label>' +
    '<label class="fld"><span class="lb">ชื่อเล่น / ชื่อร้าน</span><input class="in" id="ak" value="' + esc(me.nick) + '"></label>' +
    '<label class="fld"><span class="lb">เบอร์โทร (ใช้เข้าสู่ระบบ)</span><input class="in" value="' + esc(me.phone) + '" disabled></label>' +
    '<label class="fld"><span class="lb">อีเมล (รับแจ้งเมื่อขายได้) *</span><input class="in" id="ae" type="email" inputmode="email" autocapitalize="off" value="' + esc(me.email) + '"></label>' +
    '<label class="fld"><span class="lb">LINE ID</span><input class="in" id="al" value="' + esc(me.lineId) + '"></label></div>' +
    '<label class="fld"><span class="lb">จุดรับสินค้า / พื้นที่นัดรับ</span><input class="in" id="aa" value="' + esc(me.pickup) + '"></label>' +
    '<h2 class="h3">บัญชีรับเงิน</h2><div class="grid2"><label class="fld"><span class="lb">ธนาคาร *</span><select class="in" id="ab">' + banks + '</select></label>' +
    '<label class="fld"><span class="lb">เลขที่บัญชี *</span><input class="in" id="ano" inputmode="numeric" value="' + esc(me.accountNo) + '"></label>' +
    '<label class="fld"><span class="lb">ชื่อบัญชี *</span><input class="in" id="aname" value="' + esc(me.accountName) + '"></label>' +
    '<label class="fld"><span class="lb">พร้อมเพย์</span><input class="in" id="app" inputmode="numeric" value="' + esc(me.promptpay) + '"></label></div>' +
    '<p class="xs muted" style="margin:0">ยอมรับเงื่อนไข GP ' + me.gpPct + '% เมื่อ ' + thDate(me.gpAt) + '</p>' +
    '<button class="btn pri block" id="saveAcc">บันทึกข้อมูล</button></section>' +
    '<section class="card stack"><h2 class="h3">เปลี่ยน PIN</h2><div class="grid2"><label class="fld"><span class="lb">PIN เดิม</span><input class="in" id="op" type="password" inputmode="numeric" maxlength="6"></label>' +
    '<label class="fld"><span class="lb">PIN ใหม่ 6 หลัก</span><input class="in" id="np" type="password" inputmode="numeric" maxlength="6"></label></div><button class="btn out block" id="savePin">' + ic('key', 's18') + 'เปลี่ยน PIN</button></section>' +
    (window.Notification && Notification.permission !== 'granted' && Notification.permission !== 'denied' ? '<section class="card stack"><h2 class="h3">แจ้งเตือนบนเครื่องนี้</h2><p class="sm muted" style="margin:0">ให้เครื่องเด้งแจ้งเตือนเมื่อขายได้ ขณะเปิดหน้านี้ค้างไว้ (อีเมลจะส่งถึงคุณเสมอ)</p><button class="btn out block" id="notiOn">เปิดแจ้งเตือน</button></section>' : '') +
    '<button class="btn ghost block" id="logout" style="margin-top:12px">' + ic('logout', 's20') + 'ออกจากระบบผู้ขาย</button>';
  $('#saveAcc').onclick = function () {
    var btn = this, f = { name: $('#an').value, nick: $('#ak').value, email: $('#ae').value.trim(), lineId: $('#al').value, pickup: $('#aa').value, bankName: $('#ab').value, accountNo: digits($('#ano').value), accountName: $('#aname').value, promptpay: digits($('#app').value) };
    if (!EMAIL_RE.test(f.email)) return markBad($('#ae'), 'กรุณากรอกอีเมลให้ถูกต้อง');
    if (!/^\d{10,15}$/.test(f.accountNo)) return markBad($('#ano'), 'เลขที่บัญชี 10–15 หลัก');
    setLoading(btn, true, 'กำลังบันทึก…');
    call('sellerUpdate', S.seller, f).then(function (m) { S.sd.me = m; setLoading(btn, false); toast('บันทึกข้อมูลแล้ว'); }).catch(function (e) { setLoading(btn, false); if (!sellerAuthFail(e)) toast(niceErr(e), false); });
  };
  $('#savePin').onclick = function () {
    var btn = this;
    if (!/^\d{6}$/.test($('#np').value)) return markBad($('#np'), 'PIN ใหม่ตัวเลข 6 หลัก');
    setLoading(btn, true, 'กำลังบันทึก…');
    call('sellerChangePin', S.seller, $('#op').value, $('#np').value).then(function () { setLoading(btn, false); $('#op').value = $('#np').value = ''; toast('เปลี่ยน PIN แล้ว'); })
      .catch(function (e) { setLoading(btn, false); if (!sellerAuthFail(e)) markBad($('#op'), niceErr(e)); });
  };
  var nb = $('#notiOn'); if (nb) nb.onclick = function () { Notification.requestPermission().then(function (r) { toast(r === 'granted' ? 'เปิดแจ้งเตือนแล้ว' : 'ไม่ได้เปิดแจ้งเตือน', r === 'granted'); sAcc(); }); };
  $('#logout').onclick = function () { call('sellerLogout', S.seller).catch(function () {}); S.seller = ''; S.sd = null; lsSet('ms_seller_tok', ''); S.sMode = 'login'; go('sell', {}, true); };
}

// ---------- ฟอร์มลงขาย ----------
function vPform(p) {
  if (needInit(function () { if (S.view.v === 'pform') vPform(p); })) return;
  if (!S.seller) return go('sell', {}, true);
  if (!S.sd) { main.innerHTML = '<div class="sk" style="height:400px"></div>'; loadSeller().then(function () { if (S.view.v === 'pform') vPform(p); }).catch(function (e) { if (!sellerAuthFail(e)) { main.innerHTML = errBox(e); $('#retry').onclick = function () { render(); }; } }); return; }
  var old = p.id ? S.sd.products.filter(function (x) { return x.id === p.id; })[0] : null;
  var g = S.sd.settings, gp = old ? old.gpPct : S.sd.me.gpPct;
  S.pf = { id: old ? old.id : '', images: old ? old.images.slice() : [], categoryId: old ? old.categoryId : '', condition: old ? old.condition : '' };
  S.dirty = false;
  var noDef = old && old.defects === 'ไม่มีตำหนิ';
  main.innerHTML = backBtn('กลับไปร้านของฉัน', 'sell') + '<h1 class="h1" style="margin-bottom:12px">' + (old ? 'แก้ไขสินค้า ' + esc(old.code) : 'ลงขายสินค้าใหม่') + '</h1>' +
    '<section class="card stack"><div><span class="lb" style="font-weight:500;font-size:14px">รูปสินค้า <span class="req" style="color:var(--danger)">*</span> <span class="muted">(สูงสุด 8 รูป · รูปแรกเป็นรูปหน้าปก)</span></span>' +
    '<div class="imgs" id="imgs" style="margin-top:8px"></div><input type="file" id="imgIn" accept="image/*" multiple hidden><span class="hint">ถ่ายรูปจริงในที่สว่าง ให้เห็นตำหนิชัดเจน</span></div>' +
    '<div class="fld"><span class="lb">หมวดสินค้า <span class="req">*</span></span><div class="chips wrap" id="cats" style="padding-top:0" role="radiogroup" aria-label="หมวดสินค้า">' +
    S.sd.categories.map(function (c) { return '<button type="button" class="chip" data-c="' + c.id + '" aria-pressed="' + (String(S.pf.categoryId) === String(c.id)) + '">' + esc(c.name) + '</button>'; }).join('') + '</div></div>' +
    '<label class="fld"><span class="lb">ชื่อสินค้า <span class="req">*</span></span><input class="in" id="pt" maxlength="100" placeholder="เช่น เสื้อเชิ้ต Uniqlo สีขาว ไซซ์ M" value="' + esc(old ? old.title : '') + '"></label>' +
    '<div class="grid2"><label class="fld"><span class="lb">ราคาขาย (บาท) <span class="req">*</span></span><span class="pre"><span class="pfx">฿</span><input class="in" id="pp" inputmode="numeric" placeholder="0" value="' + (old ? old.price : '') + '"></span>' +
    '<div class="gpnote" id="gpn"></div></label>' +
    '<label class="fld"><span class="lb">ไซซ์ / ขนาด</span><input class="in" id="ps" maxlength="60" placeholder="เช่น M, 38, 50 ml" value="' + esc(old ? old.size : '') + '"></label></div>' +
    '<div class="fld"><span class="lb">สภาพสินค้า <span class="req">*</span></span><div class="chips wrap" id="conds" style="padding-top:0" role="radiogroup" aria-label="สภาพสินค้า">' +
    (g.conditions || []).map(function (c) { return '<button type="button" class="chip" data-v="' + esc(c) + '" aria-pressed="' + (S.pf.condition === c) + '">' + esc(c) + '</button>'; }).join('') + '</div></div>' +
    '<label class="fld"><span class="lb">รายละเอียดสินค้า</span><textarea class="in" id="pd" maxlength="3000" placeholder="ยี่ห้อ รุ่น สี วัสดุ ใช้ไปกี่ครั้ง ซื้อมาเมื่อไหร่ ราคาเต็ม">' + esc(old ? old.description : '') + '</textarea></label>' +
    '<label class="fld"><span class="lb">คำแนะนำ</span><textarea class="in" id="pa" maxlength="1500" placeholder="วิธีใช้ วิธีดูแล เหมาะกับใคร">' + esc(old ? old.advice : '') + '</textarea></label>' +
    '<div class="fld"><span class="lb">แจ้งตำหนิ <span class="req">*</span></span><textarea class="in" id="pdf" maxlength="1000" placeholder="เช่น มีรอยขีดเล็ก ๆ ที่ส้น, กระดุมหลุด 1 เม็ด"' + (noDef ? ' disabled' : '') + '>' + esc(old && !noDef ? old.defects : '') + '</textarea>' +
    '<label class="chk"><input type="checkbox" id="nodef"' + (noDef ? ' checked' : '') + '><span>สินค้านี้<b>ไม่มีตำหนิ</b></span></label></div>' +
    '<button class="btn pri lg block" id="saveP">' + (old ? 'บันทึกการแก้ไข' : 'บันทึกและวางขาย') + '</button></section>';
  bindBack('sell');
  function gpNote() {
    var v = Number(digits($('#pp').value)), cut = Math.round(v * gp) / 100;
    $('#gpn').innerHTML = v ? '<b>ราคานี้รวม GP ' + gp + '% แล้ว</b><br>ลูกค้าจ่าย ' + money(v) + ' · หัก GP ' + money(cut) + ' · <b>คุณได้รับ ' + money(v - cut) + '</b>'
      : '<b>ราคาที่ใส่คือราคาที่ลูกค้าเห็น (รวม GP ' + gp + '% แล้ว)</b><br>ระบบจะคำนวณยอดที่คุณได้รับให้';
  }
  gpNote();
  $('#pp').oninput = function () { this.value = digits(this.value).slice(0, 7); gpNote(); S.dirty = true; };
  $$('#cats .chip').forEach(function (b) { b.onclick = function () { S.pf.categoryId = b.dataset.c; $$('#cats .chip').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); S.dirty = true; }; });
  $$('#conds .chip').forEach(function (b) { b.onclick = function () { S.pf.condition = b.dataset.v; $$('#conds .chip').forEach(function (x) { x.setAttribute('aria-pressed', x === b); }); S.dirty = true; }; });
  $('#nodef').onchange = function () { $('#pdf').disabled = this.checked; if (this.checked) { $('#pdf').classList.remove('bad'); var er = $('.err', $('#pdf').parentNode); if (er) er.remove(); } S.dirty = true; };
  $$('#pt,#ps,#pd,#pa,#pdf').forEach(function (x) { x.addEventListener('input', function () { S.dirty = true; }); });
  drawImgs();
  $('#imgIn').onchange = function () {
    var files = Array.prototype.slice.call(this.files || []); this.value = '';
    var room = 8 - S.pf.images.length;
    if (files.length > room) toast('ใส่ได้อีก ' + room + ' รูป (สูงสุด 8 รูป)', false);
    files.slice(0, room).forEach(function (f) {
      var it = { pending: true, url: '' }; S.pf.images.push(it); S.dirty = true; drawImgs();
      compress(f, 1280, 0.82).then(function (u) {
        it.url = u; drawImgs();
        return call('sellerUploadImage', S.seller, u.split(',')[1]);
      }).then(function (r) { it.pending = false; it.path = r.path; it.url = r.url; drawImgs(); })
        .catch(function (e) { S.pf.images = S.pf.images.filter(function (x) { return x !== it; }); drawImgs(); if (!sellerAuthFail(e)) toast('อัปโหลดรูปไม่สำเร็จ: ' + niceErr(e), false); });
    });
  };
  $('#saveP').onclick = function () {
    var btn = this, pf = S.pf;
    if (pf.images.some(function (x) { return x.pending; })) return toast('รอรูปอัปโหลดเสร็จก่อน แล้วกดบันทึกอีกครั้ง', false);
    if (!pf.images.length) { $('#imgs').scrollIntoView({ block: 'center' }); return toast('กรุณาใส่รูปสินค้าอย่างน้อย 1 รูป', false); }
    if (!pf.categoryId) { $('#cats').scrollIntoView({ block: 'center' }); return toast('กรุณาเลือกหมวดสินค้า', false); }
    if ($('#pt').value.trim().length < 3) return markBad($('#pt'), 'กรุณากรอกชื่อสินค้า');
    if (!(Number(digits($('#pp').value)) >= 1)) return markBad($('#pp'), 'กรุณาใส่ราคา (บาท)');
    if (!pf.condition) { $('#conds').scrollIntoView({ block: 'center' }); return toast('กรุณาเลือกสภาพสินค้า', false); }
    var nd = $('#nodef').checked;
    if (!nd && !$('#pdf').value.trim()) return markBad($('#pdf'), 'กรุณาแจ้งตำหนิ หรือติ๊ก "ไม่มีตำหนิ"');
    setLoading(btn, true, 'กำลังบันทึก…');
    var done = busy('กำลังบันทึกสินค้า…');
    call('sellerSaveProduct', S.seller, {
      id: pf.id, categoryId: pf.categoryId, title: $('#pt').value, price: digits($('#pp').value), size: $('#ps').value, condition: pf.condition,
      description: $('#pd').value, advice: $('#pa').value, defects: $('#pdf').value, noDefect: nd, images: pf.images.map(function (x) { return x.path; })
    }).then(function () {
      done(); S.dirty = false; S.sd = null; S.sTab = 'items'; lsSet('ms_init', null);
      toast(pf.id ? 'บันทึกการแก้ไขแล้ว' : 'ลงขายเรียบร้อย ลูกค้าเห็นสินค้าแล้ว'); go('sell', {}, true);
    }).catch(function (e) { done(); setLoading(btn, false); if (!sellerAuthFail(e)) ask({ title: 'บันทึกไม่สำเร็จ', text: niceErr(e), cancel: false }); });
  };
}
function drawImgs() {
  var box = $('#imgs'); if (!box) return;
  var im = S.pf.images;
  box.innerHTML = im.map(function (x, i) {
    return '<div class="it">' + (x.url ? '<img src="' + esc(x.url) + '" alt="รูปที่ ' + (i + 1) + '">' : '') +
      (x.pending ? '<div style="position:absolute;inset:0;display:grid;place-items:center;background:rgba(255,255,255,.6)"><span class="spin" style="width:24px;height:24px;border:3px solid var(--primary);border-right-color:transparent;border-radius:50%;animation:sp .7s linear infinite"></span></div>'
        : '<button type="button" data-rm="' + i + '" aria-label="ลบรูปที่ ' + (i + 1) + '">' + ic('x', 's18') + '</button>' + (i ? '<button type="button" data-first="' + i + '" aria-label="ใช้เป็นรูปหน้าปก" style="left:4px;right:auto;bottom:4px;top:auto">' + ic('up', 's18') + '</button>' : '<span class="badge b-sec first">หน้าปก</span>')) + '</div>';
  }).join('') + (im.length < 8 ? '<button type="button" class="add" id="addImg">' + ic('camera') + '<span>เพิ่มรูป</span></button>' : '');
  var a = $('#addImg'); if (a) a.onclick = function () { $('#imgIn').click(); };
  $$('[data-rm]', box).forEach(function (b) { b.onclick = function () { S.pf.images.splice(Number(b.dataset.rm), 1); S.dirty = true; drawImgs(); }; });
  $$('[data-first]', box).forEach(function (b) { b.onclick = function () { var i = Number(b.dataset.first); S.pf.images.unshift(S.pf.images.splice(i, 1)[0]); S.dirty = true; drawImgs(); }; });
}

// ---------- แอดมิน ----------
function adminFail(e) {
  if (e && e.auth) { S.admin = ''; lsSet('ms_admin_tok', ''); S.ad = null; toast(niceErr(e), false); vAdmin(); return true; }
  return false;
}
function vAdmin() {
  if (S.admin) return adminHome();
  main.innerHTML = '<section class="card" style="max-width:440px;margin:24px auto"><div class="sk" style="height:200px"></div></section>';
  call('adminStatus').then(function (st) {
    if (st.hasPassword) {
      main.innerHTML = '<section class="card stack" style="max-width:440px;margin:24px auto"><h1 class="h2 row">' + ic('lock') + 'เข้าสู่ระบบแอดมิน</h1>' +
        '<label class="fld"><span class="lb">รหัสผ่านแอดมิน</span><input class="in" id="apw" type="password" autocomplete="current-password"></label>' +
        '<button class="btn pri lg block" id="alog">เข้าสู่ระบบ</button></section>';
      $('#apw').onkeydown = function (e) { if (e.key === 'Enter') $('#alog').click(); };
      $('#alog').onclick = function () {
        var btn = this; setLoading(btn, true, 'กำลังตรวจสอบ…');
        call('adminLogin', $('#apw').value).then(function (r) { S.admin = r.token; lsSet('ms_admin_tok', r.token); adminHome(); })
          .catch(function (e) { setLoading(btn, false); markBad($('#apw'), niceErr(e)); $('#apw').value = ''; });
      };
      setTimeout(function () { $('#apw') && $('#apw').focus(); }, 50);
    } else {
      main.innerHTML = '<section class="card stack" style="max-width:440px;margin:24px auto"><h1 class="h2 row">' + ic('key') + 'ตั้งรหัสผ่านแอดมินครั้งแรก</h1>' +
        '<p class="sm muted" style="margin:0">ใช้รหัสตั้งค่าที่ได้รับจากผู้ดูแลระบบ (ใช้ได้ครั้งเดียว)</p>' +
        '<label class="fld"><span class="lb">รหัสตั้งค่า</span><input class="in" id="sc" autocapitalize="characters" autocomplete="off"></label>' +
        '<label class="fld"><span class="lb">รหัสผ่านใหม่</span><input class="in" id="np1" type="password" autocomplete="new-password"><span class="hint">อย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข</span></label>' +
        '<label class="fld"><span class="lb">ยืนยันรหัสผ่านใหม่</span><input class="in" id="np2" type="password" autocomplete="new-password"></label>' +
        '<button class="btn pri lg block" id="ssave">ตั้งรหัสผ่านและเข้าสู่ระบบ</button></section>';
      $('#ssave').onclick = function () {
        var btn = this, a = $('#np1').value;
        if (!$('#sc').value.trim()) return markBad($('#sc'), 'กรุณากรอกรหัสตั้งค่า');
        if (a.length < 8 || !/\d/.test(a) || !/\D/.test(a)) return markBad($('#np1'), 'อย่างน้อย 8 ตัว มีทั้งตัวอักษรและตัวเลข');
        if (a !== $('#np2').value) return markBad($('#np2'), 'รหัสผ่านทั้งสองช่องไม่ตรงกัน');
        setLoading(btn, true, 'กำลังบันทึก…');
        call('adminSetup', $('#sc').value, a).then(function (r) { S.admin = r.token; lsSet('ms_admin_tok', r.token); toast('ตั้งรหัสผ่านแอดมินแล้ว'); adminHome(); })
          .catch(function (e) { setLoading(btn, false); ask({ title: 'ตั้งรหัสไม่สำเร็จ', text: niceErr(e), cancel: false }); });
      };
    }
  }).catch(function (e) { main.innerHTML = errBox(e); $('#retry').onclick = function () { render(); }; });
}
function loadAdmin() { return call('adminData', S.admin).then(function (d) { S.ad = d; return d; }); }
var OST = { pending: ['b-warn', 'clock', 'รอลูกค้าแนบสลิป'], paid: ['b-sec', 'alert', 'แนบสลิปแล้ว · ต้องโอนให้ผู้ขาย'], done: ['b-ok', 'checkc', 'โอนให้ผู้ขายแล้ว'], expired: ['b-neu', 'clock', 'หมดเวลาจอง'], cancelled: ['b-dan', 'ban', 'ยกเลิก'] };
function adminHome() {
  if (!S.ad) {
    main.innerHTML = '<div class="sk" style="height:48px"></div><div class="sk" style="height:300px;margin-top:16px"></div>';
    loadAdmin().then(function () { if (S.view.v === 'admin') adminHome(); }).catch(function (e) { if (!adminFail(e)) { main.innerHTML = errBox(e); $('#retry').onclick = function () { render(); }; } });
    return;
  }
  var d = S.ad, paid = d.orders.filter(function (o) { return o.status === 'paid'; });
  var tabs = [['orders', 'คำสั่งซื้อ' + (paid.length ? ' (' + paid.length + ')' : '')], ['products', 'สินค้า'], ['sellers', 'ผู้ขาย'], ['cats', 'หมวดสินค้า'], ['set', 'ตั้งค่า']];
  main.innerHTML = '<div class="row between" style="margin-bottom:8px"><h1 class="h1">หลังร้าน</h1><div class="row" style="gap:6px"><button class="btn out sm" id="aref">รีเฟรช</button><button class="btn ghost sm" id="aout">' + ic('logout', 's18') + 'ออก</button></div></div>' +
    '<div class="tabs" role="tablist">' + tabs.map(function (t) { return '<button role="tab" data-t="' + t[0] + '" aria-selected="' + (S.aTab === t[0]) + '">' + t[1] + '</button>'; }).join('') + '</div><div id="atab"></div>';
  $$('.tabs button').forEach(function (b) { b.onclick = function () { S.aTab = b.dataset.t; adminHome(); }; });
  $('#aref').onclick = function () { var b = this; setLoading(b, true, 'กำลังโหลด…'); loadAdmin().then(adminHome).catch(function (e) { setLoading(b, false); if (!adminFail(e)) toast(niceErr(e), false); }); };
  $('#aout').onclick = function () { call('adminLogout', S.admin).catch(function () {}); S.admin = ''; S.ad = null; lsSet('ms_admin_tok', ''); vAdmin(); };
  ({ orders: aOrders, products: aProducts, sellers: aSellers, cats: aCats, set: aSet })[S.aTab]();
}
function aOrders() {
  var d = S.ad, f = S.aFilter;
  var now = new Date(), ym = now.getFullYear() + '-' + now.getMonth();
  var month = d.orders.filter(function (o) { var t = new Date(o.slip_at); return (o.status === 'paid' || o.status === 'done') && t.getFullYear() + '-' + t.getMonth() === ym; });
  var paid = d.orders.filter(function (o) { return o.status === 'paid'; });
  var sum = function (a, k) { return a.reduce(function (s, o) { return s + Number(o[k] || 0); }, 0); };
  var groups = [['paid', 'ต้องโอนให้ผู้ขาย'], ['pending', 'รอแนบสลิป'], ['done', 'โอนแล้ว'], ['closed', 'หมดเวลา / ยกเลิก'], ['all', 'ทั้งหมด']];
  var inG = function (o, g) { return g === 'all' || (g === 'closed' ? (o.status === 'expired' || o.status === 'cancelled') : o.status === g); };
  var list = d.orders.filter(function (o) { return inG(o, f); });
  $('#atab').innerHTML = '<div class="kpis" style="margin-bottom:12px"><div class="kpi"><b style="color:var(--primary-text)">' + paid.length + '</b><span>ต้องโอนให้ผู้ขาย · ' + money(sum(paid, 'seller_net')) + '</span></div>' +
    '<div class="kpi"><b>' + money(sum(month, 'total')) + '</b><span>ยอดขายเดือนนี้ (' + month.length + ' ชิ้น)</span></div><div class="kpi"><b>' + money(sum(month, 'gp_amount')) + '</b><span>GP เดือนนี้</span></div></div>' +
    '<div class="row sm" style="flex-wrap:wrap;gap:12px;margin-bottom:4px"><a href="' + esc(d.folderUrl) + '" target="_blank" rel="noopener">' + ic('folder', 's18') + ' โฟลเดอร์ "สินค้าขายแล้ว"</a>' + (d.sheetUrl ? '<a href="' + esc(d.sheetUrl) + '" target="_blank" rel="noopener">' + ic('list', 's18') + ' ชีตรายการขาย</a>' : '') + '</div>' +
    '<div class="chips">' + groups.map(function (g) { return '<button class="chip" data-f="' + g[0] + '" aria-pressed="' + (f === g[0]) + '">' + g[1] + ' <span class="n">' + d.orders.filter(function (o) { return inG(o, g[0]); }).length + '</span></button>'; }).join('') + '</div>' +
    (list.length ? list.map(orderCard).join('') : '<div class="card empty">' + ic('list') + '<p>ไม่มีคำสั่งซื้อในกลุ่มนี้</p></div>');
  $$('#atab [data-f]').forEach(function (b) { b.onclick = function () { S.aFilter = b.dataset.f; aOrders(); }; });
  $$('#atab [data-oa]').forEach(function (b) { b.onclick = function () { orderAct(b.dataset.id, b.dataset.oa, b); }; });
  $$('#atab [data-cp]').forEach(function (b) { b.onclick = function () { copyText(b.dataset.cp); }; });
}
function orderCard(o) {
  var se = o.seller || {}, pr = o.product || {};
  var flags = (o.status === 'paid' || o.status === 'done') ? '<div class="row xs" style="gap:10px;flex-wrap:wrap">' +
    (o.drive_done ? '<span class="badge b-ok">' + ic('check', 's18') + 'ย้ายไป Drive แล้ว</span>' : '<span class="badge b-dan">' + ic('alert', 's18') + 'ยังไม่ได้ย้ายไป Drive</span>') +
    (o.line_sent ? '<span class="badge b-ok">' + ic('check', 's18') + 'แจ้ง LINE แล้ว</span>' : '<span class="badge b-dan">' + ic('alert', 's18') + 'ยังไม่ได้แจ้ง LINE</span>') +
    (!o.drive_done || !o.line_sent ? '<button class="btn out sm" data-oa="retry" data-id="' + o.id + '">ลองอีกครั้ง</button>' : '') +
    (o.seller_mailed ? '<span class="badge b-ok">' + ic('check', 's18') + 'อีเมลถึงผู้ขายแล้ว</span>' : '<span class="badge b-warn">' + ic('alert', 's18') + 'ยังไม่ได้อีเมลถึงผู้ขาย</span><button class="btn out sm" data-oa="mail" data-id="' + o.id + '">ส่งอีเมลอีกครั้ง</button>') + '</div>' : '';
  var acts = '';
  if (o.status === 'paid' || o.status === 'done') acts += o.drive_slip_url ? '<a class="btn out sm" href="' + esc(o.drive_slip_url) + '" target="_blank" rel="noopener">' + ic('image', 's18') + 'ดูสลิป</a>' : '<button class="btn out sm" data-oa="slip" data-id="' + o.id + '">' + ic('image', 's18') + 'ดูสลิป</button>';
  if (o.drive_folder_url) acts += '<a class="btn out sm" href="' + esc(o.drive_folder_url) + '" target="_blank" rel="noopener">' + ic('folder', 's18') + 'โฟลเดอร์</a>';
  if (o.status === 'paid') acts += '<button class="btn pri sm" data-oa="payout" data-id="' + o.id + '">' + ic('check', 's18') + 'บันทึกว่าโอนให้ผู้ขายแล้ว</button>';
  if (o.status === 'done') acts += '<button class="btn ghost sm" data-oa="unpayout" data-id="' + o.id + '">ยกเลิกบันทึกการโอน</button>';
  if (o.status === 'pending' || o.status === 'paid') acts += '<button class="btn dan sm" data-oa="cancel" data-id="' + o.id + '">ยกเลิกคำสั่งซื้อ</button>';
  return '<section class="card stack"><div class="row between" style="flex-wrap:wrap"><b>' + esc(o.code) + '</b>' + stBadge(o.status, OST) + '</div>' +
    '<div class="li" style="padding:0;border:0">' + (o.img ? '<img class="th" src="' + esc(o.img) + '" alt="">' : '<div class="th noimg">' + ic('image') + '</div>') +
    '<div class="mid"><div class="t1">' + esc(pr.title) + '</div><div class="xs muted">' + esc(pr.code) + ' · สั่ง ' + thDate(o.created_at) + (o.slip_at ? ' · แนบสลิป ' + thDate(o.slip_at) : '') + '</div>' +
    '<div class="sm">ผู้ซื้อ ' + esc(o.buyer_name) + ' · <a href="tel:' + esc(o.buyer_phone) + '">' + esc(o.buyer_phone) + '</a> · ' + esc(o.ship_label) + '</div></div></div>' +
    (o.address ? '<div class="sm"><b>ที่อยู่:</b> ' + esc(o.address) + '</div>' : '') + (o.meet_note ? '<div class="sm"><b>นัดรับ:</b> ' + esc(o.meet_note) + '</div>' : '') +
    '<div class="sum sm"><div class="r"><span>ลูกค้าโอน</span><b>' + money(o.total) + '</b></div><div class="r"><span>หัก GP ' + o.gp_pct + '%</span><span>− ' + money(o.gp_amount) + '</span></div>' + (Number(o.ship_fee) ? '<div class="r"><span>ค่าส่ง/นัดรับ (ให้ผู้ขาย)</span><span>+ ' + money(o.ship_fee) + '</span></div>' : '') + '</div>' +
    '<div class="box brand sm"><h4>' + ic('bank', 's20') + 'โอนให้ผู้ขาย ' + money(o.seller_net) + '</h4><p>' + esc(se.account_name || se.name) + '\n' + esc(se.bank_name) + ' · <b>' + esc(se.account_no) + '</b>' + (se.promptpay ? '\nพร้อมเพย์ ' + esc(se.promptpay) : '') +
    '\nผู้ขาย: ' + esc(se.name) + (se.nick ? ' (' + esc(se.nick) + ')' : '') + ' · ' + esc(se.phone) + '</p>' +
    '<div class="row" style="gap:6px;margin-top:8px"><button class="btn out sm" data-cp="' + esc(se.account_no) + '">' + ic('copy', 's18') + 'คัดลอกเลขบัญชี</button></div></div>' +
    (o.payout_at ? '<div class="xs muted">โอนให้ผู้ขายเมื่อ ' + thDate(o.payout_at) + (o.payout_by ? ' โดย ' + esc(o.payout_by) : '') + '</div>' : '') +
    (o.admin_note ? '<div class="xs muted">หมายเหตุ: ' + esc(o.admin_note) + '</div>' : '') + flags +
    (acts ? '<div class="row" style="gap:6px;flex-wrap:wrap">' + acts + '</div>' : '') + '</section>';
}
function orderAct(id, act, btn) {
  var o = S.ad.orders.filter(function (x) { return x.id === id; })[0];
  function run(extra, label) {
    var done = busy(label || 'กำลังบันทึก…');
    return call('adminOrderAction', S.admin, id, act === 'mail' ? 'retry' : act, act === 'mail' ? 'mail' : extra).then(function (n) {
      done(); S.ad.orders = S.ad.orders.map(function (x) { return x.id === id ? n : x; }); toast('บันทึกแล้ว'); aOrders();
    }).catch(function (e) { done(); if (!adminFail(e)) ask({ title: 'ทำรายการไม่สำเร็จ', text: niceErr(e), cancel: false }).then(function () { if (act === 'retry') loadAdmin().then(aOrders); }); });
  }
  if (act === 'slip') {
    var done = busy('กำลังเปิดสลิป…');
    call('adminSlip', S.admin, id).then(function (r) {
      done();
      if (r.data) { var sh = sheet('<h2 class="h2" style="margin-bottom:10px">สลิป ' + esc(o.code) + '</h2><img src="' + r.data + '" alt="สลิป" style="margin:0 auto;max-height:70vh"><div class="acts"><button class="btn out" id="cls">ปิด</button></div>'); $('#cls', sh.el).onclick = function () { sh.close(); }; }
      else if (r.url) window.open(r.url, '_blank');
    }).catch(function (e) { done(); if (!adminFail(e)) toast(niceErr(e), false); });
    return;
  }
  if (act === 'payout') {
    var se = o.seller || {};
    return ask({ title: 'โอนให้ผู้ขายแล้ว?', html: '<p style="margin:0">ยืนยันว่าโอน <b>' + money(o.seller_net) + '</b> ให้ <b>' + esc(se.account_name || se.name) + '</b><br>' + esc(se.bank_name) + ' ' + esc(se.account_no) + ' แล้ว</p>' +
      '<label class="fld" style="margin-top:12px"><span class="lb">ผู้โอน (ไม่บังคับ)</span><input class="in" id="pby" value="' + esc(lsGet('ms_payby', '')) + '"></label>', ok: 'บันทึกว่าโอนแล้ว' }).then(function (y) {
      var by = $('#pby') ? $('#pby').value : lsGet('ms_payby', '');
      if (y) { lsSet('ms_payby', by); run(by); }
    });
  }
  if (act === 'cancel') {
    return ask({ title: 'ยกเลิกคำสั่งซื้อ ' + o.code + '?', html: '<p class="muted" style="margin:0">' + (o.status === 'paid' ? 'ลูกค้าแนบสลิปแล้ว ถ้ายกเลิก ต้องโอนเงินคืนลูกค้าเอง ' : '') + 'สินค้าจะกลับไปวางขายในร้าน</p><label class="fld" style="margin-top:12px"><span class="lb">เหตุผล</span><input class="in" id="cr"></label>', ok: 'ยกเลิกคำสั่งซื้อ', cancel: 'ไม่ยกเลิก', tone: 'danger' })
      .then(function (y) { if (y) run($('#cr') ? $('#cr').value : ''); });
  }
  if (act === 'retry') return run('line', 'กำลังย้ายไป Drive และส่ง LINE…');
  if (act === 'mail') return run('mail', 'กำลังส่งอีเมลถึงผู้ขาย…');
  run('');
}
function aProducts() {
  var d = S.ad, q = norm(S.aQ);
  var sel = {}; d.sellers.forEach(function (s) { sel[s.id] = s; });
  var cat = {}; d.categories.forEach(function (c) { cat[c.id] = c.name; });
  var list = d.products.filter(function (p) { var s = sel[p.seller_id] || {}; return !q || norm(p.title + p.code + s.name + s.nick).indexOf(q) >= 0; });
  $('#atab').innerHTML = '<label class="search" style="margin-bottom:12px">' + ic('search', 's20') + '<input id="aq" type="search" placeholder="ค้นหาชื่อสินค้า รหัส หรือผู้ขาย" value="' + esc(S.aQ) + '"></label>' +
    '<div class="card" style="padding:4px 16px">' + (list.length ? list.slice(0, 300).map(function (p) {
      var s = sel[p.seller_id] || {}, can = p.status === 'available' || p.status === 'hidden';
      return '<div class="li">' + (p.img ? '<img class="th" src="' + esc(p.img) + '" alt="">' : '<div class="th noimg">' + ic('image') + '</div>') + '<div class="mid"><div class="t1">' + esc(p.title) + '</div>' +
        '<div class="xs muted">' + esc(p.code) + ' · ' + esc(cat[p.category_id] || '-') + ' · ผู้ขาย ' + esc(s.nick || s.name || '-') + '</div><div class="row" style="gap:6px;margin-top:4px;flex-wrap:wrap"><b class="price" style="font-size:16px">' + money(p.price) + '</b>' + stBadge(p.status, PST) +
        (can ? '<button class="btn out sm" data-pa="' + (p.status === 'hidden' ? 'show' : 'hide') + '" data-id="' + p.id + '">' + (p.status === 'hidden' ? 'วางขาย' : 'ซ่อน') + '</button><button class="btn dan sm" data-pa="delete" data-id="' + p.id + '">ลบ</button>' : '') + '</div></div></div>';
    }).join('') : '<div class="empty"><p>ไม่พบสินค้า</p></div>') + '</div>';
  var aq = $('#aq'); aq.oninput = function () { S.aQ = aq.value; var pos = aq.selectionStart; aProducts(); var n = $('#aq'); n.focus(); n.setSelectionRange(pos, pos); };
  $$('#atab [data-pa]').forEach(function (b) {
    b.onclick = function () {
      var act = b.dataset.pa, p = d.products.filter(function (x) { return x.id === b.dataset.id; })[0];
      var go2 = function () {
        var done = busy('กำลังบันทึก…');
        call('adminProductAction', S.admin, p.id, act).then(function () {
          done(); if (act === 'delete') d.products = d.products.filter(function (x) { return x !== p; }); else p.status = act === 'hide' ? 'hidden' : 'available';
          lsSet('ms_init', null); toast('บันทึกแล้ว'); aProducts();
        }).catch(function (e) { done(); if (!adminFail(e)) toast(niceErr(e), false); });
      };
      if (act === 'delete') ask({ title: 'ลบสินค้า ' + p.code + '?', text: p.title + '\nรูปจะถูกลบ กู้คืนไม่ได้', ok: 'ลบสินค้า', tone: 'danger' }).then(function (y) { if (y) go2(); });
      else go2();
    };
  });
}
function aSellers() {
  var d = S.ad;
  var n = {}; d.products.forEach(function (p) { n[p.seller_id] = (n[p.seller_id] || 0) + 1; });
  $('#atab').innerHTML = d.sellers.length ? d.sellers.map(function (s) {
    return '<section class="card stack"><div class="row between" style="flex-wrap:wrap"><b>' + esc(s.name) + (s.nick ? ' (' + esc(s.nick) + ')' : '') + '</b>' +
      (s.status === 'active' ? '<span class="badge b-ok">' + ic('check', 's18') + 'ใช้งาน</span>' : '<span class="badge b-dan">' + ic('ban', 's18') + 'ระงับ</span>') + '</div>' +
      '<div class="sm">' + esc(s.code) + ' · <a href="tel:' + esc(s.phone) + '">' + esc(s.phone) + '</a>' + (s.email ? ' · ' + esc(s.email) : ' · <span style="color:var(--danger)">ยังไม่มีอีเมล</span>') + (s.line_id ? ' · LINE ' + esc(s.line_id) : '') + ' · สินค้า ' + (n[s.id] || 0) + ' ชิ้น</div>' +
      '<div class="sm muted">' + esc(s.bank_name) + ' ' + esc(s.account_no) + ' · ' + esc(s.account_name) + (s.promptpay ? ' · พร้อมเพย์ ' + esc(s.promptpay) : '') + '</div>' +
      '<div class="xs muted">สมัคร ' + thDate(s.created_at) + ' · ยอมรับ GP ' + s.gp_pct + '% · จุดรับ: ' + esc(s.pickup_place || '-') + '</div>' +
      '<div class="row" style="gap:6px;flex-wrap:wrap"><button class="btn out sm" data-sa="resetPin" data-id="' + s.id + '">' + ic('key', 's18') + 'ตั้ง PIN ใหม่</button>' +
      '<button class="btn ' + (s.status === 'active' ? 'dan' : 'out') + ' sm" data-sa="' + (s.status === 'active' ? 'block' : 'unblock') + '" data-id="' + s.id + '">' + (s.status === 'active' ? 'ระงับผู้ขาย' : 'เปิดใช้งาน') + '</button></div></section>';
  }).join('') : '<div class="card empty">' + ic('user') + '<p>ยังไม่มีผู้ขายสมัคร</p></div>';
  $$('#atab [data-sa]').forEach(function (b) {
    b.onclick = function () {
      var s = d.sellers.filter(function (x) { return x.id === b.dataset.id; })[0], act = b.dataset.sa;
      var t = act === 'resetPin' ? ['ตั้ง PIN ใหม่ให้ ' + s.name + '?', 'ระบบจะสุ่ม PIN ใหม่ 6 หลัก แล้วแจ้งให้คุณส่งต่อให้ผู้ขาย', 'ตั้ง PIN ใหม่', '']
        : act === 'block' ? ['ระงับผู้ขาย ' + s.name + '?', 'ผู้ขายจะเข้าสู่ระบบไม่ได้ และสินค้าที่วางขายจะถูกซ่อน', 'ระงับผู้ขาย', 'danger'] : ['เปิดใช้งานผู้ขาย ' + s.name + '?', 'สินค้าที่ถูกซ่อนไว้ ผู้ขายต้องกดวางขายเองอีกครั้ง', 'เปิดใช้งาน', ''];
      ask({ title: t[0], text: t[1], ok: t[2], tone: t[3] }).then(function (y) {
        if (!y) return;
        var done = busy('กำลังบันทึก…');
        call('adminSellerAction', S.admin, s.id, act).then(function (r) {
          done();
          if (r.pin) ask({ title: 'PIN ใหม่ของ ' + s.name, html: '<p style="font:600 36px/48px var(--font-display);text-align:center;letter-spacing:.1em;margin:8px 0">' + esc(r.pin) + '</p><p class="sm muted" style="margin:0">ส่ง PIN นี้ให้ผู้ขาย (เบอร์ ' + esc(s.phone) + ') แล้วแนะนำให้เปลี่ยน PIN ในหน้า "บัญชีของฉัน"</p>', ok: 'ปิด', cancel: false });
          else { s.status = act === 'block' ? 'blocked' : 'active'; toast('บันทึกแล้ว'); loadAdmin().then(function () { S.aTab === 'sellers' && aSellers(); }); }
        }).catch(function (e) { done(); if (!adminFail(e)) toast(niceErr(e), false); });
      });
    };
  });
}
function aCats() {
  var c = S.ad.categories;
  $('#atab').innerHTML = '<section class="card"><div class="row" style="gap:8px"><input class="in" id="nc" placeholder="ชื่อหมวดใหม่ เช่น กระเป๋า" maxlength="40"><button class="btn pri" id="addc">' + ic('plus', 's20') + 'เพิ่มหมวด</button></div></section>' +
    '<section class="card" style="padding:4px 16px">' + c.map(function (x, i) {
      return '<div class="li"><div class="mid row" style="gap:8px"><input class="in" data-n="' + x.id + '" value="' + esc(x.name) + '" maxlength="40" aria-label="ชื่อหมวด"></div>' +
        '<button class="iconbtn lt" data-up="' + i + '" aria-label="เลื่อนขึ้น"' + (i ? '' : ' disabled') + '>' + ic('up', 's18') + '</button>' +
        '<button class="btn ' + (x.active ? 'out' : 'sec') + ' sm" data-tg="' + x.id + '">' + (x.active ? 'ปิดใช้' : 'เปิดใช้') + '</button>' +
        '<button class="iconbtn lt" data-del="' + x.id + '" aria-label="ลบหมวด">' + ic('trash', 's18') + '</button></div>' + (x.active ? '' : '<div class="xs muted" style="margin:-8px 0 8px">ปิดใช้อยู่ — ผู้ขายเลือกหมวดนี้ไม่ได้ ลูกค้าไม่เห็นหมวดนี้</div>');
    }).join('') + '</section><p class="xs muted">แก้ชื่อแล้วกดนอกช่องเพื่อบันทึก · ลบได้เฉพาะหมวดที่ไม่มีสินค้า</p>';
  function save(o, msg) {
    var done = busy('กำลังบันทึก…');
    return call('adminSaveCategory', S.admin, o).then(function (r) { done(); S.ad.categories = r; lsSet('ms_init', null); toast(msg || 'บันทึกแล้ว'); aCats(); })
      .catch(function (e) { done(); if (!adminFail(e)) toast(niceErr(e), false); aCats(); });
  }
  $('#addc').onclick = function () { var v = $('#nc').value.trim(); if (v.length < 2) return markBad($('#nc'), 'กรุณากรอกชื่อหมวด'); save({ name: v }, 'เพิ่มหมวด "' + v + '" แล้ว'); };
  $('#nc').onkeydown = function (e) { if (e.key === 'Enter') $('#addc').click(); };
  $$('#atab [data-n]').forEach(function (inp) {
    inp.onchange = function () { var x = c.filter(function (y) { return String(y.id) === inp.dataset.n; })[0]; save({ id: x.id, name: inp.value, active: x.active, sort: x.sort }); };
  });
  $$('#atab [data-tg]').forEach(function (b) { b.onclick = function () { var x = c.filter(function (y) { return String(y.id) === b.dataset.tg; })[0]; save({ id: x.id, name: x.name, active: !x.active, sort: x.sort }); }; });
  $$('#atab [data-up]').forEach(function (b) {
    b.onclick = function () {
      var i = Number(b.dataset.up), ids = c.map(function (y) { return y.id; });
      ids.splice(i - 1, 0, ids.splice(i, 1)[0]);
      var done = busy('กำลังจัดลำดับ…');
      call('adminSaveCategory', S.admin, { order: ids }).then(function (r) { done(); S.ad.categories = r; lsSet('ms_init', null); aCats(); })
        .catch(function (e) { done(); if (!adminFail(e)) toast(niceErr(e), false); });
    };
  });
  $$('#atab [data-del]').forEach(function (b) {
    b.onclick = function () {
      var x = c.filter(function (y) { return String(y.id) === b.dataset.del; })[0];
      ask({ title: 'ลบหมวด "' + x.name + '"?', text: 'ลบได้เฉพาะหมวดที่ไม่มีสินค้า', ok: 'ลบหมวด', tone: 'danger' }).then(function (y) {
        if (!y) return;
        var done = busy('กำลังลบ…');
        call('adminDeleteCategory', S.admin, x.id).then(function (r) { done(); S.ad.categories = r; lsSet('ms_init', null); toast('ลบหมวดแล้ว'); aCats(); })
          .catch(function (e) { done(); if (!adminFail(e)) ask({ title: 'ลบไม่ได้', text: niceErr(e), cancel: false }); });
      });
    };
  });
}
// ---------- แจ้งเตือน LINE: ผู้รับพิมพ์รหัสในแชทกับบอทเอง ----------
function lineFail(btn, title) {
  return function (e) { setLoading(btn, false); if (!adminFail(e)) ask({ title: title, text: niceErr(e), cancel: false }); };
}
function drawLine() {
  var box = $('#lineSec'); if (!box) return;
  var L = S.ad.line || {}, bot = L.bot || {}, hk = L.hook, list = L.list || [];
  var ready = L.tokenSet && !bot.bad && list.length;
  var hookHtml = '';
  if (L.tokenSet && !bot.bad) {
    if (!hk) hookHtml = '<div class="note warn">' + ic('alert', 's18') + '<span>ตรวจสถานะ Webhook ไม่ได้ · ใส่ลิงก์ด้านล่างใน LINE Developers › Messaging API › Webhook URL เอง</span></div>';
    else if (!hk.ours) hookHtml = '<div class="note warn">' + ic('alert', 's18') + '<span>' + (hk.url ? 'บอทนี้ยังเชื่อมกับระบบอื่นอยู่ ถ้าตั้งเป็นของร้าน ระบบเดิมจะไม่ได้รับข้อความจากบอทนี้' : 'บอทยังไม่ได้เชื่อมกับร้าน — บอทจะยังไม่ตอบเมื่อพิมพ์รหัส') + '</span></div>' +
      '<button class="btn pri" id="lHook">' + ic('link', 's18') + 'เชื่อมบอทกับร้านนี้</button>';
    else if (!hk.active) hookHtml = '<div class="note warn">' + ic('alert', 's18') + '<span>เชื่อมลิงก์แล้ว แต่ยังปิด "Use webhook" อยู่ · เปิดได้ที่ LINE Developers › Messaging API › Use webhook แล้วกด "ตรวจอีกครั้ง"</span></div>';
    else hookHtml = '<p class="sm" style="margin:0"><span class="badge b-ok">' + ic('check', 's18') + 'บอทเชื่อมกับร้านแล้ว</span></p>';
  }
  box.innerHTML = '<h2 class="h3 row">' + ic('send', 's20') + 'แจ้งเตือนการขายทาง LINE ' +
    (ready ? '<span class="badge b-ok">' + ic('check', 's18') + 'พร้อมใช้งาน</span>' : '<span class="badge b-warn">' + ic('alert', 's18') + 'ยังตั้งค่าไม่ครบ</span>') + '</h2>' +
    '<p class="sm muted" style="margin:0">เมื่อลูกค้าแนบสลิป บอทจะส่งรายละเอียดการขาย ยอดหลังหัก GP และบัญชีที่ต้องโอนให้ผู้ขาย</p>' +
    // ขั้น 1
    '<div class="lstep"><span class="lno">1</span><div class="stack" style="gap:8px;flex:1;min-width:0"><b>เชื่อมบอท LINE ของร้าน</b>' +
    (L.tokenSet && !bot.bad ? '<div class="row" style="gap:10px">' + (bot.pic ? '<img class="lbot" src="' + esc(bot.pic) + '" alt="">' : '<span class="lbot">' + ic('send', 's20') + '</span>') +
      '<div style="min-width:0"><b>' + esc(bot.name || 'บอท LINE') + '</b><br><span class="xs muted">' + esc(bot.basicId || '') + '</span></div></div>' : '') +
    (bot.bad ? '<div class="note warn">' + ic('alert', 's18') + '<span>รหัสเชื่อมต่อที่บันทึกไว้ใช้ไม่ได้แล้ว กรุณาใส่ใหม่</span></div>' : '') +
    '<label class="fld"><span class="lb">' + (L.tokenSet ? 'เปลี่ยนรหัสเชื่อมต่อ (ถ้าเปลี่ยนบอท)' : 'รหัสเชื่อมต่อ LINE (Channel access token)') + '</span><input class="in" id="ltk" type="password" autocomplete="off" placeholder="' + (L.tokenSet ? 'เว้นว่างไว้ถ้าใช้บอทเดิม' : 'คัดลอกจาก LINE Developers › Messaging API') + '"></label>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn ' + (L.tokenSet ? 'out' : 'pri') + '" id="saveLine">บันทึกรหัสเชื่อมต่อ</button>' + (L.tokenSet ? '<button class="btn ghost" id="lRef">ตรวจอีกครั้ง</button>' : '') + '</div>' +
    hookHtml +
    (L.tokenSet ? '<details class="xs muted"><summary>ลิงก์ Webhook (ถ้าต้องตั้งเอง)</summary><div class="row" style="gap:6px;margin-top:6px"><code class="lurl">' + esc(L.webhook) + '</code><button class="iconbtn lt" id="lCopyHook" aria-label="คัดลอกลิงก์ Webhook">' + ic('copy', 's18') + '</button></div></details>' : '') +
    '</div></div>' +
    // ขั้น 2
    '<div class="lstep' + (L.tokenSet && !bot.bad ? '' : ' off') + '"><span class="lno">2</span><div class="stack" style="gap:8px;flex:1;min-width:0"><b>ผู้รับแจ้งเตือน (' + list.length + '/5)</b>' +
    (list.length ? '<div class="stack" style="gap:6px">' + list.map(function (u) {
      return '<div class="lrow">' + ic(u.group ? 'list' : 'user', 's20') + '<div style="flex:1;min-width:0"><b>' + esc(u.name) + '</b><br><span class="xs muted">' + (u.group ? 'กลุ่ม LINE' : 'แชทส่วนตัว') + (u.at ? ' · ลงทะเบียน ' + esc(thDate(u.at, true)) : '') + '</span></div>' +
        '<button class="iconbtn lt" data-lrm="' + esc(u.id) + '" aria-label="ลบ ' + esc(u.name) + '">' + ic('trash', 's18') + '</button></div>';
    }).join('') + '</div>' : '<p class="sm muted" style="margin:0">ยังไม่มีผู้รับ — กดปุ่มด้านล่าง แล้วพิมพ์รหัสในแชทกับบอท</p>') +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><button class="btn pri" id="lAdd"' + (L.tokenSet && !bot.bad && list.length < 5 ? '' : ' disabled') + '>' + ic('plus', 's18') + 'เพิ่มผู้รับแจ้งเตือน</button>' +
    '<button class="btn out" id="testLine"' + (ready ? '' : ' disabled') + '>ส่งข้อความทดสอบ</button></div></div></div>';
  var t;
  $('#saveLine').onclick = function () {
    var btn = this, v = $('#ltk').value.trim();
    if (!v && !L.tokenSet) return markBad($('#ltk'), 'กรุณาวางรหัสเชื่อมต่อ');
    if (!v) return markBad($('#ltk'), 'วางรหัสใหม่ก่อน หรือกด "ตรวจอีกครั้ง"');
    setLoading(btn, true, 'กำลังตรวจสอบ…');
    call('adminSaveLine', S.admin, v).then(function (r) { setLoading(btn, false); S.ad.line = r; toast('เชื่อมบอทแล้ว' + (r.bot && r.bot.name ? ' · ' + r.bot.name : '')); drawLine(); })
      .catch(lineFail(btn, 'บันทึกไม่สำเร็จ'));
  };
  if ((t = $('#lRef'))) t.onclick = function () {
    var btn = this; setLoading(btn, true, 'กำลังตรวจ…');
    call('adminLineInfo', S.admin, true).then(function (r) { setLoading(btn, false); S.ad.line = r; drawLine(); }).catch(lineFail(btn, 'ตรวจไม่สำเร็จ'));
  };
  if ((t = $('#lCopyHook'))) t.onclick = function () { copyText(L.webhook); };
  if ((t = $('#lHook'))) t.onclick = function () {
    var btn = this;
    (hk && hk.url ? ask({ title: 'เชื่อมบอทกับร้านนี้?', text: 'บอทนี้ตอนนี้ส่งข้อความไปที่ระบบอื่น ถ้าเปลี่ยน ระบบเดิมจะไม่ได้รับข้อความจากบอทอีก', ok: 'เปลี่ยนมาที่ร้านนี้', cancel: 'ยกเลิก', tone: 'danger' }) : Promise.resolve(true)).then(function (y) {
      if (!y) return;
      setLoading(btn, true, 'กำลังเชื่อม…');
      call('adminLineHook', S.admin).then(function (r) { setLoading(btn, false); S.ad.line = r; toast('เชื่อมบอทกับร้านแล้ว'); drawLine(); }).catch(lineFail(btn, 'เชื่อมไม่สำเร็จ'));
    });
  };
  $$('[data-lrm]').forEach(function (b) {
    b.onclick = function () {
      var u = list.filter(function (x) { return x.id === b.dataset.lrm; })[0] || {};
      ask({ title: 'ลบผู้รับแจ้งเตือน?', text: (u.name || '') + ' จะไม่ได้รับแจ้งเตือนการขายอีก', ok: 'ลบ', cancel: 'ยกเลิก', tone: 'danger' }).then(function (y) {
        if (!y) return;
        call('adminLineRemove', S.admin, u.id).then(function (r) { S.ad.line = r; toast('ลบผู้รับแล้ว'); drawLine(); }).catch(lineFail(null, 'ลบไม่สำเร็จ'));
      });
    };
  });
  $('#lAdd').onclick = function () { var btn = this; setLoading(btn, true, 'กำลังขอรหัส…'); call('adminLineCode', S.admin).then(function (r) { setLoading(btn, false); lineCodeDlg(r); }).catch(lineFail(btn, 'ขอรหัสไม่สำเร็จ')); };
  $('#testLine').onclick = function () {
    var btn = this; setLoading(btn, true, 'กำลังส่ง…');
    call('adminTestLine', S.admin).then(function () { setLoading(btn, false); toast('ส่งข้อความทดสอบแล้ว ตรวจใน LINE ได้เลย'); }).catch(lineFail(btn, 'ส่งไม่สำเร็จ'));
  };
}
function lineCodeDlg(r) {
  var cmd = 'รับแจ้งเตือน ' + r.code, bot = r.bot || {}, base = r.count, timer, poll, done = false;
  var add = bot.basicId ? 'https://line.me/R/ti/p/' + encodeURIComponent(bot.basicId) : '';
  var sh = sheet('<h2 class="h2" style="margin-bottom:6px">เพิ่มผู้รับแจ้งเตือน</h2><div id="lcBody">' +
    '<ol class="lsteps"><li>' + (add ? 'เพิ่มบอท <b>' + esc(bot.name || '') + '</b> เป็นเพื่อนใน LINE <a class="btn out sm" href="' + esc(add) + '" target="_blank" rel="noopener">' + ic('user', 's18') + 'เพิ่มเพื่อน</a>' : 'เพิ่มบอทของร้านเป็นเพื่อนใน LINE') +
    '<span class="xs muted">ถ้าจะให้แจ้งในกลุ่ม: เชิญบอทเข้ากลุ่มแทน</span></li>' +
    '<li>พิมพ์ข้อความนี้ในแชทกับบอท<div class="lcmd"><b>' + esc(cmd) + '</b><button class="btn pri sm" id="lcCopy">' + ic('copy', 's18') + 'คัดลอก</button></div></li>' +
    '<li>บอทจะตอบกลับว่า "ลงทะเบียนเรียบร้อยแล้ว"</li></ol>' +
    '<p class="sm" id="lcWait" style="margin:10px 0 0"><span class="spin dk"></span> กำลังรอข้อความจาก LINE · รหัสหมดอายุใน <b id="lcLeft"></b></p></div>' +
    '<div class="acts"><button class="btn out" id="lcClose">ปิด</button></div>', function () { clearInterval(timer); clearInterval(poll); });
  $('#lcCopy', sh.el).onclick = function () { copyText(cmd); };
  $('#lcClose', sh.el).onclick = function () { sh.close(); };
  function tick() {
    var s = Math.max(0, Math.round((r.exp - Date.now()) / 1000));
    var l = $('#lcLeft', sh.el); if (l) l.textContent = Math.floor(s / 60) + ':' + ('0' + s % 60).slice(-2) + ' นาที';
    if (!s && !done) { clearInterval(timer); clearInterval(poll); $('#lcWait', sh.el).innerHTML = '<span class="badge b-warn">' + ic('alert', 's18') + 'รหัสหมดอายุแล้ว</span> ปิดหน้าต่างแล้วกด "เพิ่มผู้รับแจ้งเตือน" ใหม่'; }
  }
  tick(); timer = setInterval(tick, 1000);
  poll = setInterval(function () {
    if (document.hidden) return;
    call('adminLineInfo', S.admin, false).then(function (x) {
      if (done || x.list.length <= base) return;
      done = true; clearInterval(timer); clearInterval(poll);
      S.ad.line = x; drawLine();
      var u = x.list[x.list.length - 1];
      $('#lcBody', sh.el).innerHTML = '<div class="empty lok" style="padding:16px 0">' + ic('check') + '<p class="h3" style="color:var(--ink)">ลงทะเบียนสำเร็จ</p><p><b>' + esc(u.name) + '</b> จะได้รับแจ้งเตือนเมื่อขายสินค้าได้</p></div>';
      $('#lcClose', sh.el).textContent = 'เสร็จแล้ว'; $('#lcClose', sh.el).className = 'btn pri';
    }).catch(function () {});
  }, 3000);
}
function aSet() {
  var d = S.ad, s = d.settings;
  var cour = (s.couriers || []).slice();
  var banks = d.banks.map(function (b) { return '<option' + (b === s.bankName ? ' selected' : '') + '>' + esc(b) + '</option>'; }).join('');
  $('#atab').innerHTML = '<section class="card stack"><h2 class="h3">ร้านค้า</h2>' +
    '<div class="lgrow"><span class="lgprev' + (d.logoUrl ? ' img' : '') + '" id="lgPrev">' + (d.logoUrl ? '<img src="' + esc(d.logoUrl) + '" alt="โลโก้ร้าน">' : BAG) + '</span>' +
    '<div class="stack" style="gap:6px"><span class="lb" style="font-weight:500;font-size:14px">โลโก้ร้าน (รูปภาพ)</span>' +
    '<div class="row" style="gap:8px;flex-wrap:wrap"><label class="btn out sm" for="lgFile">' + ic('image', 's18') + (d.logoUrl ? 'เปลี่ยนรูปโลโก้' : 'อัปโหลดรูปโลโก้') + '</label>' +
    '<input type="file" id="lgFile" accept="image/png,image/jpeg,image/webp" hidden>' +
    (d.logoUrl ? '<button class="btn ghost sm" id="lgDel">' + ic('trash', 's18') + 'ลบโลโก้</button>' : '') + '</div>' +
    '<span class="hint">แสดงที่หัวเว็บคู่กับชื่อร้าน · รูปสี่เหลี่ยมจัตุรัสดูดีที่สุด · PNG พื้นใสได้</span></div></div><div class="grid2">' +
    '<label class="fld"><span class="lb">ชื่อร้าน</span><input class="in" id="sn" value="' + esc(s.shopName) + '"></label>' +
    '<label class="fld"><span class="lb">ช่องทางติดต่อร้าน</span><input class="in" id="sct" value="' + esc(s.contact) + '" placeholder="เช่น โทร 081-xxx-xxxx · LINE @moreshop"><span class="hint">แสดงให้ลูกค้าและผู้ขายเห็น</span></label>' +
    '<label class="fld"><span class="lb">GP (%) สำหรับผู้สมัครใหม่</span><input class="in" id="sgp" inputmode="decimal" value="' + esc(s.gpPct) + '"><span class="hint">ผู้ขายที่สมัครแล้วใช้ GP เดิมตามที่ยอมรับไว้</span></label>' +
    '<label class="fld"><span class="lb">จองสินค้าให้ลูกค้า (นาที)</span><input class="in" id="shm" inputmode="numeric" value="' + esc(s.holdMin) + '"><span class="hint">ถ้าไม่แนบสลิปในเวลานี้ สินค้ากลับไปวางขาย</span></label></div></section>' +
    '<section class="card stack"><h2 class="h3 row">' + ic('bank', 's20') + 'บัญชีรับเงินของร้าน</h2><div class="grid2">' +
    '<label class="fld"><span class="lb">ธนาคาร</span><select class="in" id="sbk"><option value="">เลือกธนาคาร</option>' + banks + '</select></label>' +
    '<label class="fld"><span class="lb">เลขที่บัญชี</span><input class="in" id="sno" inputmode="numeric" value="' + esc(s.accountNo) + '"></label>' +
    '<label class="fld"><span class="lb">ชื่อบัญชี</span><input class="in" id="snm" value="' + esc(s.accountName) + '"></label>' +
    '<label class="fld"><span class="lb">พร้อมเพย์ (สร้าง QR ตามยอด)</span><input class="in" id="spp" inputmode="numeric" value="' + esc(s.promptpay) + '" placeholder="เบอร์โทร หรือเลขประจำตัวผู้เสียภาษี"></label></div></section>' +
    '<section class="card stack"><h2 class="h3 row">' + ic('truck', 's20') + 'ค่าส่ง</h2><div class="grid2"><label class="fld"><span class="lb">รับเอง</span><input class="in" value="ฟรี" disabled></label>' +
    '<label class="fld"><span class="lb">นัดรับ (บาท)</span><input class="in" id="smf" inputmode="numeric" value="' + esc(s.meetFee) + '"></label></div>' +
    '<div><span class="lb" style="font-weight:500;font-size:14px">ขนส่งเอกชน</span><div id="cour"></div><button class="btn out sm" id="addCour" style="margin-top:8px">' + ic('plus', 's18') + 'เพิ่มขนส่ง</button><span class="hint">ยังไม่ใส่ = ลูกค้าเลือกได้แค่รับเอง / นัดรับ</span></div>' +
    '<button class="btn pri block" id="saveSet">บันทึกการตั้งค่าร้าน</button></section>' +
    '<section class="card stack" id="lineSec"></section>' +
    '<section class="card stack"><h2 class="h3 row">' + ic('lock', 's20') + 'เปลี่ยนรหัสผ่านแอดมิน</h2><div class="grid2">' +
    '<label class="fld"><span class="lb">รหัสผ่านเดิม</span><input class="in" id="opw" type="password" autocomplete="current-password"></label>' +
    '<label class="fld"><span class="lb">รหัสผ่านใหม่</span><input class="in" id="npw" type="password" autocomplete="new-password"><span class="hint">อย่างน้อย 8 ตัว มีตัวอักษรและตัวเลข</span></label></div>' +
    '<button class="btn out" id="savePw">เปลี่ยนรหัสผ่าน</button></section>';
  function drawCour() {
    $('#cour').innerHTML = cour.map(function (c, i) {
      return '<div class="row" style="gap:8px;margin-top:8px"><input class="in" data-cn="' + i + '" value="' + esc(c.name) + '" placeholder="ชื่อขนส่ง เช่น Kerry, Flash, ไปรษณีย์ EMS" style="flex:2"><span class="pre" style="flex:1"><span class="pfx">฿</span><input class="in" data-cf="' + i + '" inputmode="numeric" value="' + esc(c.fee) + '" aria-label="ค่าส่ง"></span>' +
        '<button class="iconbtn lt" data-cx="' + i + '" aria-label="ลบขนส่ง">' + ic('trash', 's18') + '</button></div>';
    }).join('');
    $$('[data-cn]').forEach(function (x) { x.oninput = function () { cour[x.dataset.cn].name = x.value; }; });
    $$('[data-cf]').forEach(function (x) { x.oninput = function () { x.value = digits(x.value); cour[x.dataset.cf].fee = x.value; }; });
    $$('[data-cx]').forEach(function (x) { x.onclick = function () { cour.splice(Number(x.dataset.cx), 1); drawCour(); }; });
  }
  drawCour();
  function putLogo(b64, type, btn) {
    var done = btn ? function () { setLoading(btn, false); } : function () {};
    if (btn) setLoading(btn, true, b64 ? 'กำลังอัปโหลด…' : 'กำลังลบ…');
    return call('adminLogo', S.admin, b64, type).then(function (r) {
      done(); S.ad.logoUrl = r.logo; lsSet('ms_init', null); setLogo(r.logo); toast(r.logo ? 'ใช้โลโก้ใหม่แล้ว' : 'ลบโลโก้แล้ว'); aSet();
    }).catch(function (e) { done(); if (!adminFail(e)) ask({ title: 'บันทึกโลโก้ไม่สำเร็จ', text: niceErr(e), cancel: false }); aSet(); });
  }
  $('#lgFile').onchange = function () {
    var f = this.files[0]; if (!f) return;
    if (!/^image\//.test(f.type)) return toast('กรุณาเลือกไฟล์รูปภาพ', false);
    var png = f.type !== 'image/jpeg';
    $('#lgPrev').innerHTML = '<span class="spin" aria-label="กำลังอัปโหลด"></span>';
    $$('[for="lgFile"], #lgDel').forEach(function (x) { x.style.pointerEvents = 'none'; x.style.opacity = '.5'; });
    this.value = '';
    logoImg(f, png).then(function (u) { putLogo(u.split(',')[1], png ? 'image/png' : 'image/jpeg'); })
      .catch(function (e) { toast(niceErr(e), false); aSet(); });
  };
  var ld = $('#lgDel');
  if (ld) ld.onclick = function () {
    ask({ title: 'ลบโลโก้ร้าน?', text: 'หัวเว็บจะกลับไปใช้ไอคอนถุงสีขาวแบบเดิม', ok: 'ลบโลโก้', cancel: 'ยกเลิก', tone: 'danger' }).then(function (y) { if (y) putLogo('', '', ld); });
  };
  $('#addCour').onclick = function () { cour.push({ id: '', name: '', fee: '' }); drawCour(); var l = $$('[data-cn]'); l[l.length - 1].focus(); };
  $('#saveSet').onclick = function () {
    var btn = this;
    if (cour.some(function (c) { return c.name.trim() && c.fee === ''; })) return toast('กรุณาใส่ค่าส่งของขนส่งทุกเจ้า', false);
    setLoading(btn, true, 'กำลังบันทึก…');
    call('adminSaveSettings', S.admin, { shopName: $('#sn').value, contact: $('#sct').value, gpPct: $('#sgp').value, holdMin: $('#shm').value, bankName: $('#sbk').value,
      accountNo: digits($('#sno').value), accountName: $('#snm').value, promptpay: digits($('#spp').value), meetFee: $('#smf').value, couriers: cour }).then(function (r) {
      setLoading(btn, false); S.ad.settings = r; lsSet('ms_init', null); S.settings = null; toast('บันทึกการตั้งค่าร้านแล้ว'); aSet();
    }).catch(function (e) { setLoading(btn, false); if (!adminFail(e)) ask({ title: 'บันทึกไม่สำเร็จ', text: niceErr(e), cancel: false }); });
  };
  drawLine();
  $('#savePw').onclick = function () {
    var btn = this, a = $('#npw').value;
    if (a.length < 8 || !/\d/.test(a) || !/\D/.test(a)) return markBad($('#npw'), 'อย่างน้อย 8 ตัว มีตัวอักษรและตัวเลข');
    setLoading(btn, true, 'กำลังบันทึก…');
    call('adminChangePassword', S.admin, $('#opw').value, a).then(function () { setLoading(btn, false); $('#opw').value = $('#npw').value = ''; toast('เปลี่ยนรหัสผ่านแล้ว'); })
      .catch(function (e) { setLoading(btn, false); if (!adminFail(e)) markBad($('#opw'), niceErr(e)); });
  };
}

// ---------- เริ่มต้น ----------
var start = B.page === 'admin' ? { v: 'admin', p: {} } : B.page === 'sell' ? { v: 'sell', p: {} } : B.o && B.t ? { v: 'order', p: { code: B.o, token: B.t } } : { v: 'shop', p: {} };
if (start.v === 'order') {
  var l0 = lsGet('ms_orders', []);
  if (!l0.some(function (o) { return o.code === B.o; })) { l0.unshift({ code: B.o, token: B.t, title: '', at: Date.now(), st: 'pending' }); lsSet('ms_orders', l0.slice(0, 30)); }
}
S.view = start;
try { history.replaceState(start, ''); } catch (e) {}
render();
if (start.v !== 'shop') loadInit().catch(function () {});
})();
