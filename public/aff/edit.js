/* Shopee Affiliate — add / edit data page. Writes go to the Apps Script back end (window.AFF_API)
   with the edit PIN; the dashboard (index.html) reads the same data. */
(function () {
  'use strict';

  var API = String(window.AFF_API || '');
  var TOK_KEY = 'aff_tok';
  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var S = { token: '', base: { posts: [], shopee: [] }, sheet: { sales: [], names: {}, posts: [] }, tab: 'sales', sheetUrl: '', edit: null };
  var app = document.getElementById('app');

  // ---------- small helpers ----------
  function $(id) { return document.getElementById(id); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  var fInt = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 });
  var fMoney = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function int(v) { return v == null || v === '' ? '–' : fInt.format(n(v)); }
  function baht(v) { return v == null || v === '' ? '–' : '฿' + fMoney.format(n(v)); }
  function today() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  function thDay(ymd) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd || '')) return '';
    var p = ymd.split('-');
    return Number(p[2]) + ' ' + MON[Number(p[1]) - 1] + ' ' + String((Number(p[0]) + 543) % 100).padStart(2, '0');
  }
  function platCls(p) { return { Facebook: 'fb', TikTok: 'tt', Instagram: 'ig', YouTube: 'yt' }[p] || ''; }
  function pname(s) { return String(s || '').replace(/\s+/g, ' ').trim(); }
  function key(d, p) { return d + '|' + pname(p).toLowerCase(); }
  function numIn(v) {
    var s = String(v == null ? '' : v).replace(/[,\s฿]/g, '').replace(/บาท$/, '');
    if (s === '') return null;
    var x = Number(s);
    return isFinite(x) && x >= 0 ? x : NaN;
  }
  function icon(path) { return '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>'; }

  // ---------- server ----------
  function api(fn, args) {
    return fetch(API, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ fn: fn, args: args || {}, token: S.token })
    }).then(function (r) {
      if (!r.ok) throw new Error('เชื่อมต่อระบบไม่สำเร็จ (' + r.status + ') ลองใหม่อีกครั้ง');
      return r.json();
    }, function () {
      throw new Error('เชื่อมต่อระบบไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต แล้วลองใหม่');
    }).then(function (j) {
      if (!j || !j.ok) {
        var e = new Error((j && j.error) || 'บันทึกไม่สำเร็จ ลองใหม่อีกครั้ง');
        if (j && j.auth) { e.auth = true; logout('หมดเวลาการใช้งาน กรุณาใส่รหัส PIN ใหม่'); }
        throw e;
      }
      return j;
    });
  }
  function busy(btn, text) {
    var old = btn.textContent;
    btn.disabled = true;
    btn.classList.add('is-busy');
    btn.textContent = text;
    return function () { btn.disabled = false; btn.classList.remove('is-busy'); btn.textContent = old; };
  }
  function toast(msg) {
    var t = $('toast');
    if (!t) { t = el('div', 'toast'); t.id = 'toast'; t.setAttribute('role', 'status'); document.body.appendChild(t); }
    t.textContent = msg;
    t.classList.add('on');
    clearTimeout(toast.t);
    toast.t = setTimeout(function () { t.classList.remove('on'); }, 3200);
  }

  // ---------- dialog ----------
  var dlgDone = null;
  function dialog(o) {
    // o: {title, body: Node|string, ok, cancel, tone, wide, onOk(): Promise|false}
    var d = $('dlg');
    $('dlgT').textContent = o.title || '';
    var b = $('dlgB');
    b.textContent = '';
    if (typeof o.body === 'string') b.appendChild(el('p', '', o.body)); else if (o.body) b.appendChild(o.body);
    var a = $('dlgA');
    a.textContent = '';
    d.querySelector('.dlg-box').classList.toggle('wide', !!o.wide);
    return new Promise(function (resolve) {
      var cancel = null;
      if (o.cancel !== false) {
        cancel = el('button', 'btn outline', o.cancel || 'ยกเลิก');
        cancel.type = 'button';
        cancel.addEventListener('click', function () { close(false); });
        a.appendChild(cancel);
      }
      var ok = el('button', 'btn ' + (o.tone === 'danger' ? 'danger' : 'primary'), o.ok || 'ตกลง');
      ok.type = 'button';
      ok.addEventListener('click', function () {
        if (!o.onOk) return close(true);
        var r = o.onOk(ok);
        if (r === false) return;
        if (r && r.then) {
          var undo = busy(ok, o.busyText || 'กำลังบันทึก…');
          if (cancel) cancel.disabled = true;
          r.then(function (v) { undo(); if (cancel) cancel.disabled = false; if (v !== false) close(true); },
            function () { undo(); if (cancel) cancel.disabled = false; });
          return;
        }
        close(true);
      });
      a.appendChild(ok);
      dlgDone = function (v) { if (!ok.disabled) close(v); };
      function close(v) {
        d.hidden = true;
        document.body.classList.remove('noscroll');
        dlgDone = null;
        resolve(v);
      }
      d.hidden = false;
      document.body.classList.add('noscroll');
      setTimeout(function () { ((o.tone === 'danger' && cancel) ? cancel : (b.querySelector('input,select') || ok)).focus(); }, 30);
    });
  }
  $('dlg').addEventListener('click', function (e) { if (e.target.hasAttribute('data-close') && dlgDone) dlgDone(false); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape' && dlgDone && !$('dlg').hidden) dlgDone(false); });

  // ---------- login ----------
  function logout(msg) {
    S.token = '';
    try { localStorage.removeItem(TOK_KEY); } catch (e) { /* ignore */ }
    $('logout').hidden = true;
    start(msg);
  }
  $('logout').addEventListener('click', function () { logout(''); });

  function start(msg) {
    app.textContent = '';
    if (!API) {
      var c = el('section', 'card');
      c.appendChild(el('h2', '', 'ระบบเพิ่มข้อมูลยังไม่เปิดใช้งาน'));
      c.appendChild(el('p', 'cap', 'Claude กำลังเตรียมระบบเก็บข้อมูลใน Google Sheet ของคุณ เมื่อพร้อมแล้วหน้านี้จะใช้งานได้ทันที'));
      var back = el('a', 'btn outline', 'กลับไปแดชบอร์ด');
      back.href = './';
      c.appendChild(back);
      app.appendChild(c);
      return;
    }
    app.appendChild(el('p', 'upd', 'กำลังตรวจสอบ…'));
    api('status').then(function (j) {
      app.textContent = '';
      if (j.pinSet) loginView(msg); else setupView(msg);
    }, function (e) {
      app.textContent = '';
      errorBox(app, e.message, function () { start(msg); });
    });
  }
  function errorBox(parent, msg, retry) {
    var a = el('div', 'alert');
    a.setAttribute('role', 'alert');
    a.appendChild(el('span', '', msg));
    if (retry) {
      var b = el('button', '', 'ลองอีกครั้ง');
      b.type = 'button';
      b.addEventListener('click', retry);
      a.appendChild(document.createElement('br'));
      a.appendChild(b);
    }
    parent.appendChild(a);
    return a;
  }
  function field(label, input, hint) {
    var f = el(/^(INPUT|SELECT|TEXTAREA)$/.test(input.tagName) ? 'label' : 'div', 'fld');
    f.appendChild(el('span', 'fl', label));
    f.appendChild(input);
    if (hint) f.appendChild(el('span', 'fh', hint));
    return f;
  }
  function input(type, attrs) {
    var i = document.createElement('input');
    i.type = type;
    Object.keys(attrs || {}).forEach(function (k) { i.setAttribute(k, attrs[k]); });
    return i;
  }
  function pinInput(id, ph) {
    return input('password', { id: id, inputmode: 'numeric', autocomplete: 'off', maxlength: '6', pattern: '[0-9]*', placeholder: ph || 'ตัวเลข 6 หลัก' });
  }

  function loginView(msg) {
    var c = el('form', 'card narrow');
    c.appendChild(el('h2', '', 'ใส่รหัส PIN'));
    c.appendChild(el('p', 'cap', 'ใส่รหัส PIN 6 หลักที่คุณตั้งไว้ เพื่อเพิ่มหรือแก้ข้อมูล'));
    var pin = pinInput('pin');
    c.appendChild(field('รหัส PIN', pin));
    var err = el('p', 'ferr', msg || '');
    err.hidden = !msg;
    c.appendChild(err);
    var btn = el('button', 'btn primary block', 'เข้าสู่ระบบ');
    btn.type = 'submit';
    c.appendChild(btn);
    c.addEventListener('submit', function (e) {
      e.preventDefault();
      err.hidden = true;
      if (!/^\d{6}$/.test(pin.value)) { err.textContent = 'ใส่รหัส PIN ให้ครบ 6 หลัก'; err.hidden = false; pin.focus(); return; }
      var undo = busy(btn, 'กำลังตรวจสอบ…');
      api('login', { pin: pin.value }).then(function (j) { gotToken(j.token); }, function (x) {
        undo(); err.textContent = x.message; err.hidden = false; pin.select();
      });
    });
    app.appendChild(c);
    setTimeout(function () { pin.focus(); }, 30);
  }
  function setupView(msg) {
    var c = el('form', 'card narrow');
    c.appendChild(el('h2', '', 'ตั้งรหัส PIN ครั้งแรก'));
    c.appendChild(el('p', 'cap', 'ใส่รหัสตั้งค่า 8 ตัวที่ Claude ส่งให้ในแชท แล้วตั้งรหัส PIN 6 หลักที่คุณจำได้ ใช้ทุกครั้งที่เพิ่มหรือแก้ข้อมูล'));
    var code = input('text', { id: 'code', autocomplete: 'off', autocapitalize: 'characters', maxlength: '12', placeholder: 'เช่น AB12CD34' });
    var p1 = pinInput('p1');
    var p2 = pinInput('p2', 'พิมพ์รหัสเดิมอีกครั้ง');
    c.appendChild(field('รหัสตั้งค่า', code));
    c.appendChild(field('ตั้งรหัส PIN', p1, 'ห้ามใช้รหัสที่เดาง่าย เช่น 111111 หรือ 123456'));
    c.appendChild(field('ยืนยันรหัส PIN', p2));
    var err = el('p', 'ferr', msg || '');
    err.hidden = !msg;
    c.appendChild(err);
    var btn = el('button', 'btn primary block', 'ตั้งรหัสและเข้าสู่ระบบ');
    btn.type = 'submit';
    c.appendChild(btn);
    c.addEventListener('submit', function (e) {
      e.preventDefault();
      var m = '';
      if (!code.value.trim()) m = 'ใส่รหัสตั้งค่าที่ได้จาก Claude';
      else if (!/^\d{6}$/.test(p1.value)) m = 'รหัส PIN ต้องเป็นตัวเลข 6 หลัก';
      else if (p1.value !== p2.value) m = 'รหัส PIN สองช่องไม่ตรงกัน';
      if (m) { err.textContent = m; err.hidden = false; return; }
      err.hidden = true;
      var undo = busy(btn, 'กำลังบันทึก…');
      api('setup', { code: code.value, pin: p1.value }).then(function (j) { gotToken(j.token); }, function (x) {
        undo(); err.textContent = x.message; err.hidden = false;
      });
    });
    app.appendChild(c);
  }
  function gotToken(t) {
    S.token = t;
    try { localStorage.setItem(TOK_KEY, t); } catch (e) { /* ignore */ }
    $('logout').hidden = false;
    loadAll();
  }

  // ---------- data ----------
  function loadAll() {
    app.textContent = '';
    app.appendChild(el('p', 'upd', 'กำลังโหลดข้อมูล…'));
    Promise.all([
      fetch('data.json?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; }),
      api('data'),
      api('check')
    ]).then(function (res) {
      S.base = { posts: Array.isArray(res[0].posts) ? res[0].posts : [], shopee: Array.isArray(res[0].shopee) ? res[0].shopee : [] };
      setSheet(res[1].data);
      S.sheetUrl = res[2].sheetUrl || '';
      render();
    }, function (e) {
      if (e.auth) return;
      app.textContent = '';
      errorBox(app, e.message, loadAll);
    });
  }
  function setSheet(d) {
    d = d || {};
    S.sheet = { sales: Array.isArray(d.sales) ? d.sales : [], names: d.names || {}, posts: Array.isArray(d.posts) ? d.posts : [] };
  }
  function reload() {
    return api('data').then(function (j) { setSheet(j.data); render(); });
  }
  function products() {
    var set = new Map();
    function add(p) { p = pname(p); if (p && p !== 'ยังไม่ระบุสินค้า' && !set.has(p.toLowerCase())) set.set(p.toLowerCase(), p); }
    allPosts().forEach(function (p) { add(p.product); });
    S.sheet.sales.forEach(function (s) { add(s.product); });
    S.base.shopee.forEach(function (s) { add(s.product); });
    return Array.from(set.values()).sort(function (a, b) { return a.localeCompare(b, 'th'); });
  }
  function allPosts() {
    var m = new Map();
    S.base.posts.forEach(function (p) {
      var x = Object.assign({}, p, { manual: false });
      if (S.sheet.names[p.id] != null && S.sheet.names[p.id] !== '') x.product = S.sheet.names[p.id];
      m.set(String(p.id), x);
    });
    S.sheet.posts.forEach(function (p) { m.set(String(p.id), Object.assign({}, p, { manual: true })); });
    return Array.from(m.values()).sort(function (a, b) { return (b.date + (b.time || '')).localeCompare(a.date + (a.time || '')); });
  }

  // ---------- main view ----------
  function render() {
    var y = window.scrollY;
    app.textContent = '';
    var tabs = el('div', 'seg tabs');
    tabs.setAttribute('role', 'tablist');
    [['sales', 'ยอด Shopee'], ['posts', 'คลิป & สินค้า']].forEach(function (t) {
      var b = el('button', '', t[1]);
      b.type = 'button';
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-selected', S.tab === t[0] ? 'true' : 'false');
      b.setAttribute('aria-pressed', S.tab === t[0] ? 'true' : 'false');
      b.addEventListener('click', function () { if (S.tab !== t[0]) { S.tab = t[0]; S.edit = null; render(); window.scrollTo(0, 0); } });
      tabs.appendChild(b);
    });
    var bar = el('div', 'bar');
    bar.appendChild(tabs);
    if (S.sheetUrl) {
      var a = el('a', 'lnk', 'เปิด Google Sheet');
      a.href = S.sheetUrl; a.target = '_blank'; a.rel = 'noopener';
      bar.appendChild(a);
    }
    app.appendChild(bar);
    if (S.tab === 'sales') salesTab(); else postsTab();
    window.scrollTo(0, y);
  }

  // ---------- ยอด Shopee ----------
  function salesTab() {
    var dl = document.createElement('datalist');
    dl.id = 'prodList';
    products().forEach(function (p) { var o = document.createElement('option'); o.value = p; dl.appendChild(o); });
    app.appendChild(dl);

    // form
    var ed = S.edit;
    var c = el('form', 'card');
    c.id = 'salesForm';
    c.appendChild(el('h2', '', ed ? 'แก้ไขยอดขาย' : 'เพิ่มยอดรายวัน'));
    c.appendChild(el('p', 'cap', 'ดูตัวเลขจากแอป Shopee Affiliate แล้วกรอกทีละวัน ช่องที่ไม่มีข้อมูลเว้นว่างได้'));
    var g = el('div', 'fgrid');
    var dIn = input('date', { id: 'fDate', max: today(), required: 'required' });
    dIn.value = ed ? ed.date : today();
    var dHint = el('span', 'fh', thDay(dIn.value));
    dIn.addEventListener('input', function () { dHint.textContent = thDay(dIn.value); });
    var fd = field('วันที่ *', dIn);
    fd.appendChild(dHint);
    g.appendChild(fd);
    var pIn = input('text', { id: 'fProd', list: 'prodList', maxlength: '120', placeholder: 'เว้นว่าง = รวมทุกสินค้า' });
    pIn.value = ed ? ed.product : '';
    g.appendChild(field('สินค้า', pIn, 'พิมพ์ให้ตรงกับชื่อในคลิป ระบบจะเทียบยอดวิวกับยอดขายให้'));
    var nums = [['fClicks', 'คลิก (ครั้ง)', 'clicks', 'numeric'], ['fOrders', 'คำสั่งซื้อ (รายการ)', 'orders', 'numeric'],
      ['fSales', 'ยอดขาย (บาท)', 'sales', 'decimal'], ['fComm', 'ค่าคอม (บาท)', 'commission', 'decimal']];
    var ins = {};
    nums.forEach(function (x) {
      var i = input('text', { id: x[0], inputmode: x[3], autocomplete: 'off', placeholder: '0' });
      if (ed && ed[x[2]] != null) i.value = String(ed[x[2]]);
      ins[x[2]] = i;
      g.appendChild(field(x[1], i));
    });
    c.appendChild(g);
    var err = el('p', 'ferr');
    err.hidden = true;
    c.appendChild(err);
    var act = el('div', 'acts');
    if (ed) {
      var cancel = el('button', 'btn outline', 'ยกเลิกการแก้ไข');
      cancel.type = 'button';
      cancel.addEventListener('click', function () { S.edit = null; render(); });
      act.appendChild(cancel);
    }
    var save = el('button', 'btn primary', ed ? 'บันทึกการแก้ไข' : 'บันทึกยอด');
    save.type = 'submit';
    act.appendChild(save);
    c.appendChild(act);
    c.addEventListener('submit', function (e) {
      e.preventDefault();
      err.hidden = true;
      Array.prototype.forEach.call(c.querySelectorAll('.bad'), function (x) { x.classList.remove('bad'); });
      var row = { date: dIn.value, product: pname(pIn.value), src: 'กรอกเอง' };
      var bad = null, any = false;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(row.date)) bad = [dIn, 'เลือกวันที่'];
      else if (row.date > today()) bad = [dIn, 'วันที่ต้องไม่เกินวันนี้'];
      nums.forEach(function (x) {
        var v = numIn(ins[x[2]].value);
        if (!bad && isNaN(v)) bad = [ins[x[2]], x[1] + ' ต้องเป็นตัวเลข 0 ขึ้นไป'];
        if (v != null && !isNaN(v)) { any = true; row[x[2]] = v; }
        else if (ed) row[x[2]] = null; // editing: an emptied box clears that number
        // adding: an empty box is left out, so a number saved before for that day stays
      });
      if (!bad && !any) bad = [ins.clicks, 'กรอกตัวเลขอย่างน้อย 1 ช่อง'];
      if (bad) { bad[0].classList.add('bad'); bad[0].focus(); err.textContent = bad[1]; err.hidden = false; return; }
      var k = key(row.date, row.product);
      var old = S.sheet.sales.filter(function (s) { return key(s.date, s.product) === k; })[0];
      var editingSame = ed && key(ed.date, ed.product) === k;
      var go = function () {
        var undo = busy(save, 'กำลังบันทึก…');
        var calls = [];
        if (ed && !editingSame) calls.push(api('deleteSales', { keys: [ed.date + '|' + ed.product] }));
        return Promise.all(calls).then(function () { return api('saveSales', { rows: [row] }); }).then(function () {
          S.edit = null;
          toast('บันทึกยอดวันที่ ' + thDay(row.date) + ' แล้ว');
          return reload();
        }).catch(function (x) { undo(); if (!x.auth) { err.textContent = x.message; err.hidden = false; } });
      };
      if (old && !editingSame) {
        var body = el('div');
        body.appendChild(el('p', '', 'มียอดของวันที่ ' + thDay(row.date) + ' · ' + (row.product || 'รวมทุกสินค้า') + ' อยู่แล้ว จะอัปเดตด้วยตัวเลขใหม่ไหม (ช่องที่เว้นว่างใช้ตัวเลขเดิม)'));
        body.appendChild(cmpTable(old, Object.assign({}, old, row)));
        dialog({ title: 'มียอดของวันนั้นอยู่แล้ว', body: body, ok: 'อัปเดตยอด', cancel: 'ไม่อัปเดต' }).then(function (y) { if (y) go(); });
      } else go();
    });
    app.appendChild(c);
    if (ed) setTimeout(function () { c.scrollIntoView({ behavior: 'smooth', block: 'start' }); }, 30);

    importCard();
    salesList();
  }
  function cmpTable(a, b) {
    var t = el('table', 'tbl cmp');
    var h = document.createElement('tr');
    ['', 'เดิม', 'ใหม่'].forEach(function (x) { h.appendChild(el('th', x ? 'r' : '', x)); });
    t.appendChild(h);
    [['คลิก', 'clicks', int], ['คำสั่งซื้อ', 'orders', int], ['ยอดขาย', 'sales', baht], ['ค่าคอม', 'commission', baht]].forEach(function (r) {
      var tr = document.createElement('tr');
      var same = n(a[r[1]]) === n(b[r[1]]);
      tr.appendChild(el('td', '', r[0]));
      tr.appendChild(el('td', 'r', r[2](a[r[1]])));
      tr.appendChild(el('td', 'r' + (same ? '' : ' chg'), r[2](b[r[1]])));
      t.appendChild(tr);
    });
    return t;
  }
  function salesList() {
    var c = el('section', 'card');
    c.appendChild(el('h2', '', 'ยอดที่บันทึกไว้'));
    var rows = S.sheet.sales.slice().sort(function (a, b) { return b.date.localeCompare(a.date) || pname(a.product).localeCompare(pname(b.product), 'th'); });
    c.appendChild(el('p', 'cap', rows.length ? 'ใหม่สุดก่อน · ' + fInt.format(rows.length) + ' รายการ' : ''));
    if (!rows.length) {
      var em = el('div', 'empty');
      em.appendChild(el('b', '', 'ยังไม่มียอดที่บันทึก'));
      em.appendChild(el('span', '', 'กรอกยอดรายวันด้านบน หรือนำเข้าไฟล์รายงานจาก Shopee'));
      c.appendChild(em);
      app.appendChild(c);
      return;
    }
    var LIM = 30;
    var ul = el('ul', 'srows');
    var last = '';
    rows.slice(0, S.allSales ? rows.length : LIM).forEach(function (s) {
      if (s.date !== last) { last = s.date; ul.appendChild(el('li', 'sday', thDay(s.date))); }
      var li = el('li', 'srow');
      var top = el('div', 'srow-h');
      top.appendChild(el('span', 'sp' + (pname(s.product) ? '' : ' unk'), pname(s.product) || 'รวมทุกสินค้า'));
      var btns = el('span', 'sbtn');
      var eb = el('button', 'ghost', 'แก้ไข');
      eb.type = 'button';
      eb.setAttribute('aria-label', 'แก้ไขยอด ' + thDay(s.date) + ' ' + (pname(s.product) || 'รวมทุกสินค้า'));
      eb.addEventListener('click', function () { S.edit = Object.assign({}, s); render(); });
      var db = el('button', 'ghost dangerT', 'ลบ');
      db.type = 'button';
      db.setAttribute('aria-label', 'ลบยอด ' + thDay(s.date) + ' ' + (pname(s.product) || 'รวมทุกสินค้า'));
      db.addEventListener('click', function () {
        dialog({
          title: 'ลบยอดนี้?', tone: 'danger', ok: 'ลบยอดนี้', cancel: 'ไม่ลบ',
          body: thDay(s.date) + ' · ' + (pname(s.product) || 'รวมทุกสินค้า') + ' · ค่าคอม ' + baht(s.commission) + ' — ลบแล้วกู้คืนไม่ได้ ต้องกรอกใหม่',
          busyText: 'กำลังลบ…',
          onOk: function () {
            return api('deleteSales', { keys: [s.date + '|' + s.product] }).then(function () { toast('ลบแล้ว'); return reload(); })
              .catch(function (x) { if (!x.auth) toast(x.message); return false; });
          }
        });
      });
      btns.appendChild(eb); btns.appendChild(db);
      top.appendChild(btns);
      li.appendChild(top);
      var st = el('div', 'stats');
      [['คลิก', int(s.clicks)], ['สั่งซื้อ', int(s.orders)], ['ยอดขาย', baht(s.sales)], ['ค่าคอม', baht(s.commission)]].forEach(function (x) {
        var sp = el('span', '', x[0] + ' ');
        sp.appendChild(el('b', '', x[1]));
        st.appendChild(sp);
      });
      li.appendChild(st);
      if (s.src && s.src !== 'กรอกเอง') li.appendChild(el('div', 'fh', 'จากไฟล์: ' + s.src.replace(/^ไฟล์\s*/, '')));
      ul.appendChild(li);
    });
    c.appendChild(ul);
    if (rows.length > LIM) {
      var more = el('button', 'more', S.allSales ? 'แสดงน้อยลง' : 'ดูทั้งหมด (' + fInt.format(rows.length) + ' รายการ)');
      more.type = 'button';
      more.addEventListener('click', function () { S.allSales = !S.allSales; render(); });
      c.appendChild(more);
    }
    app.appendChild(c);
  }

  // ---------- file import ----------
  var KW = {
    date: ['purchasetime', 'ordertime', 'orderdate', 'เวลาสั่งซื้อ', 'วันที่สั่งซื้อ', 'เวลาที่สั่งซื้อ', 'completetime', 'clicktime', 'เวลาคลิก', 'วันที่', 'date', 'time', 'เวลา'],
    product: ['itemname', 'productname', 'ชื่อสินค้า', 'สินค้า', 'item'],
    orderId: ['orderid', 'ordersn', 'รหัสคำสั่งซื้อ', 'หมายเลขคำสั่งซื้อ', 'checkoutid', 'คำสั่งซื้อ'],
    status: ['orderstatus', 'สถานะคำสั่งซื้อ', 'สถานะ', 'status'],
    sales: ['purchasevalue', 'ordervalue', 'itemtotal', 'มูลค่าการสั่งซื้อ', 'ยอดซื้อ', 'ยอดขาย', 'มูลค่า', 'gmv', 'price', 'ราคา'],
    commission: ['netcommission', 'ค่าคอมมิชชั่นสุทธิ', 'ค่าคอมมิชชันสุทธิ', 'คอมมิชชั่นสุทธิ', 'totalcommission', 'ค่าคอมมิชชั่นรวม', 'ค่าคอมมิชชันรวม', 'commission', 'คอมมิชชั่น', 'คอมมิชชัน', 'ค่าคอม'],
    clicks: ['clicks', 'จำนวนคลิก', 'คลิก'],
    clickId: ['clickid', 'รหัสคลิก']
  };
  var FIELD_LABEL = { date: 'วันที่', product: 'ชื่อสินค้า', orderId: 'เลขคำสั่งซื้อ', status: 'สถานะคำสั่งซื้อ', sales: 'ยอดขาย (บาท)', commission: 'ค่าคอม (บาท)', clicks: 'จำนวนคลิก' };
  function norm(h) { return String(h == null ? '' : h).toLowerCase().replace(/[\s_\-().:/]/g, ''); }

  function importCard() {
    var c = el('section', 'card');
    c.appendChild(el('h2', '', 'นำเข้าไฟล์รายงาน Shopee'));
    c.appendChild(el('p', 'cap', 'ดาวน์โหลดรายงานจากเว็บ Shopee Affiliate (ไฟล์ CSV หรือ Excel) แล้วเลือกที่นี่ เลือกได้หลายไฟล์พร้อมกัน ระบบจะรวมยอดเป็นรายวันให้'));
    var box = el('label', 'drop');
    var fi = input('file', { accept: '.csv,.xlsx,.xls,text/csv', multiple: 'multiple' });
    fi.className = 'sr';
    box.innerHTML = icon('M12 16V4M7 9l5-5 5 5M5 20h14');
    box.appendChild(el('b', '', 'เลือกไฟล์รายงาน'));
    box.appendChild(el('span', '', 'CSV หรือ Excel · เลือกได้หลายไฟล์พร้อมกัน'));
    box.appendChild(fi);
    fi.addEventListener('change', function () { if (fi.files.length) readFiles(Array.from(fi.files)); fi.value = ''; });
    ['dragover', 'dragenter'].forEach(function (ev) { box.addEventListener(ev, function (e) { e.preventDefault(); box.classList.add('over'); }); });
    ['dragleave', 'drop'].forEach(function (ev) { box.addEventListener(ev, function () { box.classList.remove('over'); }); });
    box.addEventListener('drop', function (e) { e.preventDefault(); if (e.dataTransfer.files.length) readFiles(Array.from(e.dataTransfer.files)); });
    c.appendChild(box);
    app.appendChild(c);
  }
  function loadXlsx() {
    if (window.XLSX) return Promise.resolve();
    return new Promise(function (ok, no) {
      var s = document.createElement('script');
      s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
      s.onload = ok;
      s.onerror = function () { no(new Error('โหลดตัวอ่านไฟล์ไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต แล้วลองใหม่')); };
      document.head.appendChild(s);
    });
  }
  function readFiles(files) {
    var wait = el('p', '', 'กำลังอ่านไฟล์ ' + files.length + ' ไฟล์… กรุณารอสักครู่');
    dialog({ title: 'กำลังอ่านไฟล์', body: wait, ok: 'รอสักครู่', cancel: false, onOk: function () { return false; } });
    var wb = $('dlgA').querySelector('.btn');
    if (wb) { wb.disabled = true; wb.classList.add('is-busy'); }
    loadXlsx().then(function () {
      return Promise.all(files.map(function (f) {
        return f.arrayBuffer().then(function (buf) { return parseFile(f.name, buf); }).catch(function (e) {
          return { name: f.name, error: e.message || 'อ่านไฟล์นี้ไม่ได้' };
        });
      }));
    }).then(function (list) { reviewFiles(list); }, function (e) {
      dialog({ title: 'อ่านไฟล์ไม่สำเร็จ', body: e.message, ok: 'ปิด', cancel: false });
    });
  }
  function parseFile(name, buf) {
    var wb;
    if (/\.csv$/i.test(name)) wb = XLSX.read(new TextDecoder('utf-8').decode(buf), { type: 'string', cellDates: true, raw: false });
    else wb = XLSX.read(buf, { type: 'array', cellDates: true });
    var best = null;
    wb.SheetNames.forEach(function (sn) {
      var rows = XLSX.utils.sheet_to_json(wb.Sheets[sn], { header: 1, raw: true, defval: '' });
      for (var i = 0; i < Math.min(15, rows.length); i++) {
        var m = guessMap(rows[i]);
        var score = Object.keys(m).length;
        if (score >= 2 && (!best || score > best.score)) best = { sheet: sn, head: rows[i].map(String), body: rows.slice(i + 1), map: m, score: score };
      }
    });
    if (!best) throw new Error('หาหัวตารางในไฟล์ไม่เจอ ตรวจว่าเป็นไฟล์รายงานจาก Shopee Affiliate');
    return { name: name, head: best.head, body: best.body.filter(function (r) { return r.some(function (v) { return String(v).trim() !== ''; }); }), map: best.map, use: true, skipCancel: true };
  }
  function guessMap(head) {
    var h = head.map(norm);
    var used = {};
    var m = {};
    ['clickId', 'orderId', 'commission', 'sales', 'status', 'product', 'date', 'clicks'].forEach(function (f) {
      var kws = KW[f];
      for (var k = 0; k < kws.length; k++) {
        for (var i = 0; i < h.length; i++) {
          if (used[i] || !h[i]) continue;
          if (h[i].indexOf(kws[k]) >= 0) {
            if (f === 'product' && /id|รหัส/.test(h[i])) continue;
            if (f === 'orderId' && !/id|sn|รหัส|หมายเลข/.test(h[i])) continue;
            if (f === 'date' && /id/.test(h[i])) continue;
            m[f] = i; used[i] = true; k = kws.length; break;
          }
        }
      }
    });
    if (!('date' in m)) return {};
    return m;
  }
  function cellDate(v) {
    if (v instanceof Date && !isNaN(v)) {
      return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(v);
    }
    if (typeof v === 'number' && v > 20000 && v < 80000) {
      var d = new Date(Math.round((v - 25569) * 86400000));
      return d.toISOString().slice(0, 10);
    }
    var s = String(v || '').trim();
    var m = s.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
    if (m) return pad(m[1] > 2400 ? m[1] - 543 : m[1], m[2], m[3]);
    m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{2,4})/);
    if (m) {
      var y = Number(m[3]);
      if (y < 100) y += y > 50 ? 2500 - 543 : 2000;
      if (y > 2400) y -= 543;
      return pad(y, m[2], m[1]);
    }
    return '';
  }
  function pad(y, mo, d) {
    y = Number(y); mo = Number(mo); d = Number(d);
    if (!(mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y > 2000 && y < 2200)) return '';
    return y + '-' + String(mo).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  }
  function cellNum(v) {
    if (typeof v === 'number') return v;
    var x = Number(String(v || '').replace(/[,\s฿]|THB|บาท/gi, ''));
    return isFinite(x) ? x : 0;
  }
  function isCancel(v) { return /cancel|ยกเลิก|invalid|ไม่สำเร็จ|refund|คืน/i.test(String(v || '')); }
  /** Groups a file's rows into one row per day + product. */
  function summarize(f) {
    var m = f.map;
    var isOrder = 'orderId' in m || 'commission' in m || 'sales' in m;
    var isClick = !isOrder && ('clickId' in m || !('clicks' in m));
    var g = new Map();
    var skipped = 0, cancelled = 0;
    f.body.forEach(function (r) {
      var d = cellDate(r[m.date]);
      if (!d) { skipped++; return; }
      if (isOrder && f.skipCancel && 'status' in m && isCancel(r[m.status])) { cancelled++; return; }
      var p = 'product' in m ? pname(r[m.product]) : '';
      if (isClick) p = '';
      var k = key(d, p);
      var x = g.get(k);
      if (!x) { x = { date: d, product: p, ids: new Set(), n: 0, sales: 0, commission: 0, clicks: 0 }; g.set(k, x); }
      x.n++;
      if ('orderId' in m && String(r[m.orderId]).trim()) x.ids.add(String(r[m.orderId]).trim());
      if ('sales' in m) x.sales += cellNum(r[m.sales]);
      if ('commission' in m) x.commission += cellNum(r[m.commission]);
      if ('clicks' in m) x.clicks += cellNum(r[m.clicks]);
    });
    var rows = Array.from(g.values()).map(function (x) {
      var o = { date: x.date, product: x.product, src: 'ไฟล์ ' + f.name };
      if (isOrder) {
        o.orders = 'orderId' in m ? x.ids.size : x.n;
        if ('sales' in m) o.sales = Math.round(x.sales * 100) / 100;
        if ('commission' in m) o.commission = Math.round(x.commission * 100) / 100;
        if ('clicks' in m) o.clicks = x.clicks;
      } else {
        o.clicks = 'clicks' in m ? x.clicks : x.n;
      }
      return o;
    }).sort(function (a, b) { return a.date.localeCompare(b.date); });
    return { kind: isOrder ? 'order' : 'click', rows: rows, skipped: skipped, cancelled: cancelled };
  }
  function reviewFiles(list) {
    var body = el('div', 'rv');
    function draw() {
      body.textContent = '';
      list.forEach(function (f) {
        var card = el('div', 'rvf' + (f.error ? ' bad' : ''));
        var h = el('label', 'rvh');
        var cb = input('checkbox');
        cb.checked = !f.error && f.use;
        cb.disabled = !!f.error;
        cb.addEventListener('change', function () { f.use = cb.checked; draw(); });
        h.appendChild(cb);
        h.appendChild(el('b', '', f.name));
        card.appendChild(h);
        if (f.error) { card.appendChild(el('p', 'ferr', 'อ่านไม่ได้: ' + f.error)); body.appendChild(card); return; }
        var sum = summarize(f);
        f.sum = sum;
        var kind = sum.kind === 'order' ? 'รายงานคำสั่งซื้อ' : 'รายงานคลิก';
        var days = new Set(sum.rows.map(function (r) { return r.date; }));
        var tot = sum.rows.reduce(function (t, r) { t.o += n(r.orders); t.c += n(r.commission); t.k += n(r.clicks); t.s += n(r.sales); return t; }, { o: 0, c: 0, k: 0, s: 0 });
        var line = kind + ' · ' + fInt.format(days.size) + ' วัน' + (days.size ? ' (' + thDay(Array.from(days).sort()[0]) + ' – ' + thDay(Array.from(days).sort().pop()) + ')' : '');
        card.appendChild(el('p', 'fh', line));
        var st = el('div', 'stats');
        (sum.kind === 'order'
          ? [['คำสั่งซื้อ', int(tot.o)], ['ยอดขาย', 'sales' in f.map ? baht(tot.s) : '–'], ['ค่าคอม', 'commission' in f.map ? baht(tot.c) : '–']]
          : [['คลิก', int(tot.k)]]).forEach(function (x) {
          var sp = el('span', '', x[0] + ' ');
          sp.appendChild(el('b', '', x[1]));
          st.appendChild(sp);
        });
        card.appendChild(st);
        if (sum.cancelled) card.appendChild(el('p', 'fh', 'ไม่นับคำสั่งซื้อที่ยกเลิก ' + fInt.format(sum.cancelled) + ' รายการ'));
        if (sum.skipped) card.appendChild(el('p', 'fwarn', '⚠ ข้าม ' + fInt.format(sum.skipped) + ' แถวที่อ่านวันที่ไม่ได้'));
        if (!sum.rows.length) card.appendChild(el('p', 'ferr', 'ไม่พบข้อมูลที่ใช้ได้ ตรวจว่าเลือกคอลัมน์วันที่ถูกต้อง'));
        var det = el('details', 'rvmap');
        det.appendChild(el('summary', '', 'ตรวจ / แก้คอลัมน์ที่ระบบอ่าน'));
        Object.keys(FIELD_LABEL).forEach(function (fk) {
          var sel = document.createElement('select');
          var o0 = document.createElement('option'); o0.value = ''; o0.textContent = '— ไม่ใช้ —'; sel.appendChild(o0);
          f.head.forEach(function (hh, i) { var o = document.createElement('option'); o.value = String(i); o.textContent = hh || ('คอลัมน์ ' + (i + 1)); sel.appendChild(o); });
          sel.value = fk in f.map ? String(f.map[fk]) : '';
          sel.addEventListener('change', function () { if (sel.value === '') delete f.map[fk]; else f.map[fk] = Number(sel.value); delete f.map.clickId; draw(); });
          det.appendChild(field(FIELD_LABEL[fk], sel));
        });
        if ('status' in f.map) {
          var lc = el('label', 'chk');
          var c2 = input('checkbox');
          c2.checked = f.skipCancel;
          c2.addEventListener('change', function () { f.skipCancel = c2.checked; draw(); });
          lc.appendChild(c2);
          lc.appendChild(document.createTextNode(' ไม่นับคำสั่งซื้อที่ยกเลิก'));
          det.appendChild(lc);
        }
        card.appendChild(det);
        body.appendChild(card);
      });
      body.appendChild(el('p', 'fh', 'ถ้ามียอดของวันและสินค้าเดียวกันอยู่แล้ว ระบบจะแทนที่ด้วยตัวเลขจากไฟล์ ไม่บวกซ้ำ'));
      var use = list.filter(function (f) { return f.use && !f.error && f.sum && f.sum.rows.length; });
      var okBtn = $('dlgA').querySelector('.btn.primary');
      if (okBtn) { okBtn.textContent = 'บันทึกทั้งหมด (' + use.length + ' ไฟล์)'; okBtn.disabled = !use.length; }
    }
    dialog({
      title: 'ตรวจไฟล์ก่อนบันทึก', body: body, wide: true, ok: 'บันทึกทั้งหมด', cancel: 'ยกเลิก',
      onOk: function (btn) {
        var use = list.filter(function (f) { return f.use && !f.error && f.sum && f.sum.rows.length; });
        if (!use.length) return false;
        var i = 0;
        btn.disabled = true;
        function next() {
          if (i >= use.length) return Promise.resolve();
          var f = use[i];
          return Promise.resolve().then(function () {
            btn.textContent = 'กำลังบันทึกไฟล์ ' + (i + 1) + ' / ' + use.length;
            return api('saveSales', { rows: f.sum.rows });
          }).then(function () { f.use = false; f.saved = true; i++; return next(); }, function (e) {
            throw new Error('บันทึกไฟล์ "' + f.name + '" ไม่สำเร็จ: ' + e.message + (i ? ' (ไฟล์ก่อนหน้าบันทึกแล้ว)' : ''));
          });
        }
        return next().then(function () {
          toast('บันทึก ' + use.length + ' ไฟล์แล้ว');
          return reload();
        }, function (e) {
          btn.disabled = false;
          if (!e.auth) setTimeout(function () { draw(); body.insertBefore(el('p', 'ferr', e.message), body.firstChild); }, 0);
          return Promise.reject(e);
        });
      }
    });
    draw();
  }

  // ---------- คลิป & สินค้า ----------
  function postsTab() {
    var dl = document.createElement('datalist');
    dl.id = 'prodList';
    products().forEach(function (p) { var o = document.createElement('option'); o.value = p; dl.appendChild(o); });
    app.appendChild(dl);

    var top = el('section', 'card');
    top.appendChild(el('h2', '', 'คลิป & สินค้า'));
    top.appendChild(el('p', 'cap', 'ใส่ชื่อสินค้าของแต่ละคลิป เพื่อให้แดชบอร์ดบอกได้ว่าสินค้าไหนคนดูเยอะและขายได้ · ยอดวิวของ Facebook Claude อัปเดตให้เอง'));
    var add = el('button', 'btn primary', '+ เพิ่มคลิปเอง');
    add.type = 'button';
    add.addEventListener('click', function () { postForm(null); });
    top.appendChild(add);
    top.appendChild(el('p', 'fh', 'ใช้กับคลิปที่ยังไม่ได้เชื่อมระบบ เช่น TikTok (กรอกยอดวิวเอง)'));
    app.appendChild(top);

    var list = allPosts();
    var c = el('section', 'card');
    c.appendChild(el('h2', '', 'คลิปทั้งหมด'));
    c.appendChild(el('p', 'cap', list.length ? fInt.format(list.length) + ' คลิป · ใหม่สุดก่อน' : ''));
    if (!list.length) {
      var em = el('div', 'empty');
      em.appendChild(el('b', '', 'ยังไม่มีคลิป'));
      em.appendChild(el('span', '', 'คลิปที่โพสต์ลง Facebook จะขึ้นเองเมื่อ Claude อัปเดตข้อมูล หรือกด "+ เพิ่มคลิปเอง"'));
      c.appendChild(em);
    }
    var ul = el('ul', 'posts');
    list.forEach(function (p) {
      var li = el('li', 'post edit ' + platCls(p.platform));
      var h = el('div', 'post-h');
      h.appendChild(el('span', 'badge ' + platCls(p.platform), (p.platform || '') + (p.type ? ' · ' + p.type : '')));
      if (p.manual) h.appendChild(el('span', 'badge soft', 'เพิ่มเอง'));
      h.appendChild(el('span', '', thDay(p.date) + (p.time ? ' ' + p.time + ' น.' : '')));
      li.appendChild(h);
      if (/^https:\/\//i.test(p.postUrl || '')) {
        var a = el('a', 'open', 'เปิดโพสต์');
        a.href = p.postUrl; a.target = '_blank'; a.rel = 'noopener noreferrer';
        li.appendChild(a);
      }
      var st = el('div', 'stats');
      [['วิว', p.views], ['ถูกใจ', p.likes], ['คอมเมนต์', p.comments], ['แชร์', p.shares]].forEach(function (x) {
        var sp = el('span', '', x[0] + ' ');
        sp.appendChild(el('b', '', int(x[1])));
        st.appendChild(sp);
      });
      li.appendChild(st);
      var row = el('div', 'pform');
      var cur = p.product === 'ยังไม่ระบุสินค้า' ? '' : pname(p.product);
      var pin = input('text', { list: 'prodList', maxlength: '120', placeholder: 'พิมพ์ชื่อสินค้า', 'aria-label': 'ชื่อสินค้าของคลิป ' + thDay(p.date) });
      pin.value = cur;
      var sv = el('button', 'btn primary sm', 'บันทึก');
      sv.type = 'button';
      sv.disabled = true;
      pin.addEventListener('input', function () { sv.disabled = pname(pin.value) === cur; });
      var doSave = function () {
        var v = pname(pin.value);
        var undo = busy(sv, 'กำลังบันทึก…');
        var call = p.manual ? api('savePost', { post: Object.assign({}, p, { product: v }) }) : api('saveName', { postId: p.id, product: v });
        call.then(function () { toast('บันทึกชื่อสินค้าแล้ว'); return reload(); }).catch(function (x) { undo(); if (!x.auth) toast(x.message); });
      };
      sv.addEventListener('click', doSave);
      pin.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !sv.disabled) { e.preventDefault(); doSave(); } });
      row.appendChild(field('ชื่อสินค้า', pin));
      row.appendChild(sv);
      li.appendChild(row);
      if (p.manual) {
        var mb = el('div', 'sbtn');
        var eb = el('button', 'ghost', 'แก้ไขคลิป');
        eb.type = 'button';
        eb.addEventListener('click', function () { postForm(p); });
        var db = el('button', 'ghost dangerT', 'ลบคลิป');
        db.type = 'button';
        db.addEventListener('click', function () {
          dialog({
            title: 'ลบคลิปนี้?', tone: 'danger', ok: 'ลบคลิป', cancel: 'ไม่ลบ', busyText: 'กำลังลบ…',
            body: thDay(p.date) + ' · ' + p.platform + ' · ' + (pname(p.product) || 'ยังไม่ระบุสินค้า') + ' — ลบเฉพาะในแดชบอร์ด โพสต์จริงยังอยู่',
            onOk: function () {
              return api('deletePost', { id: p.id }).then(function () { toast('ลบคลิปแล้ว'); return reload(); })
                .catch(function (x) { if (!x.auth) toast(x.message); return false; });
            }
          });
        });
        mb.appendChild(eb); mb.appendChild(db);
        li.appendChild(mb);
      }
      ul.appendChild(li);
    });
    c.appendChild(ul);
    app.appendChild(c);
  }
  function postForm(p) {
    var f = el('div', 'fgrid');
    var d = input('date', { max: today() });
    d.value = p ? p.date : today();
    var t = input('time', {});
    t.value = p ? (p.time || '') : '';
    var plat = el('div', 'seg');
    plat.setAttribute('role', 'radiogroup');
    plat.setAttribute('aria-label', 'ช่องทาง');
    var platV = p ? p.platform : 'TikTok';
    ['TikTok', 'Facebook', 'Instagram', 'YouTube'].forEach(function (x) {
      var b = el('button', '', x);
      b.type = 'button';
      b.setAttribute('role', 'radio');
      b.setAttribute('aria-pressed', x === platV ? 'true' : 'false');
      b.setAttribute('aria-checked', x === platV ? 'true' : 'false');
      b.addEventListener('click', function () {
        platV = x;
        Array.prototype.forEach.call(plat.children, function (c) { c.setAttribute('aria-pressed', c === b ? 'true' : 'false'); c.setAttribute('aria-checked', c === b ? 'true' : 'false'); });
      });
      plat.appendChild(b);
    });
    var type = document.createElement('select');
    ['คลิปสั้น', 'วิดีโอ', 'รูป', 'ไลฟ์'].forEach(function (x) { var o = document.createElement('option'); o.value = x; o.textContent = x; type.appendChild(o); });
    type.value = p && p.type ? p.type : 'คลิปสั้น';
    var prod = input('text', { list: 'prodList', maxlength: '120', placeholder: 'ชื่อสินค้าในคลิป' });
    prod.value = p ? (p.product || '') : '';
    var url = input('url', { placeholder: 'https://…', inputmode: 'url' });
    url.value = p ? (p.postUrl || '') : '';
    var nums = {};
    var wrapP = field('ช่องทาง *', plat);
    wrapP.classList.add('full');
    f.appendChild(wrapP);
    f.appendChild(field('วันที่โพสต์ *', d));
    f.appendChild(field('เวลา', t));
    f.appendChild(field('ประเภท', type));
    var pf = field('สินค้า', prod); pf.classList.add('full'); f.appendChild(pf);
    var uf = field('ลิงก์โพสต์', url); uf.classList.add('full'); f.appendChild(uf);
    [['views', 'วิว'], ['likes', 'ถูกใจ'], ['comments', 'คอมเมนต์'], ['shares', 'แชร์']].forEach(function (x) {
      var i = input('text', { inputmode: 'numeric', placeholder: '0' });
      if (p && p[x[0]] != null) i.value = String(p[x[0]]);
      nums[x[0]] = i;
      f.appendChild(field(x[1], i));
    });
    var err = el('p', 'ferr');
    err.hidden = true;
    var body = el('div');
    body.appendChild(f);
    body.appendChild(err);
    dialog({
      title: p ? 'แก้ไขคลิป' : 'เพิ่มคลิปเอง', body: body, wide: true, ok: p ? 'บันทึกการแก้ไข' : 'บันทึกคลิป',
      onOk: function () {
        err.hidden = true;
        var post = { id: p ? p.id : '', date: d.value, time: t.value, platform: platV, type: type.value, product: pname(prod.value), postUrl: url.value.trim() };
        var m = '';
        if (!/^\d{4}-\d{2}-\d{2}$/.test(post.date)) m = 'เลือกวันที่โพสต์';
        else if (post.date > today()) m = 'วันที่ต้องไม่เกินวันนี้';
        else if (post.postUrl && !/^https:\/\//i.test(post.postUrl)) m = 'ลิงก์ต้องขึ้นต้นด้วย https://';
        Object.keys(nums).forEach(function (k) {
          var v = numIn(nums[k].value);
          if (!m && isNaN(v)) m = 'ตัวเลขต้องเป็น 0 ขึ้นไป';
          post[k] = v == null || isNaN(v) ? 0 : v;
        });
        if (m) { err.textContent = m; err.hidden = false; return false; }
        return api('savePost', { post: post }).then(function () { toast(p ? 'บันทึกการแก้ไขแล้ว' : 'เพิ่มคลิปแล้ว'); return reload(); })
          .catch(function (x) { if (!x.auth) { err.textContent = x.message; err.hidden = false; } return Promise.reject(x); });
      }
    });
  }

  // ---------- start ----------
  try { S.token = localStorage.getItem(TOK_KEY) || ''; } catch (e) { S.token = ''; }
  if (API && S.token) {
    var exp = Number(S.token.split('.')[0]);
    if (exp > Date.now()) { $('logout').hidden = false; loadAll(); } else logout('หมดเวลาการใช้งาน กรุณาใส่รหัส PIN ใหม่');
  } else start('');
})();
