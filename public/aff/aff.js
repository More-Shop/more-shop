/* Dashboard Shopee Affiliate — reads data.json (written by Claude), draws everything in the browser. */
(function () {
  'use strict';

  var MON = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  var RANGES = { '7': 7, '30': 30, all: 0 };
  var SVGNS = 'http://www.w3.org/2000/svg';
  var ICON = {
    Facebook: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 8h3V4h-3a4 4 0 0 0-4 4v2H7v4h3v6h4v-6h3l1-4h-4V8z"/></svg>',
    TikTok: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4v10.5a3.5 3.5 0 1 1-3.5-3.5"/><path d="M14 4c.5 2.5 2.5 4.5 5 4.5"/></svg>',
    open: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>'
  };

  var S = { data: null, range: '30', showAll: false, sel: -1 };

  // ---------- helpers ----------
  function $(id) { return document.getElementById(id); }
  function n(v) { var x = Number(v); return isFinite(x) ? x : 0; }
  var fmtInt = new Intl.NumberFormat('th-TH', { maximumFractionDigits: 0 });
  var fmtMoney = new Intl.NumberFormat('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function int(v) { return fmtInt.format(Math.round(n(v))); }
  function baht(v) { return '฿' + fmtMoney.format(n(v)); }
  function el(tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }
  function bkkToday() {
    return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  }
  function addDays(ymd, k) {
    var d = new Date(ymd + 'T00:00:00Z');
    d.setUTCDate(d.getUTCDate() + k);
    return d.toISOString().slice(0, 10);
  }
  function day(v) { var s = String(v || '').slice(0, 10); return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : ''; }
  function thDay(ymd) {
    if (!ymd) return '';
    var p = ymd.split('-');
    return Number(p[2]) + ' ' + MON[Number(p[1]) - 1] + ' ' + String((Number(p[0]) + 543) % 100).padStart(2, '0');
  }
  function thShort(ymd) { var p = ymd.split('-'); return Number(p[2]) + '/' + Number(p[1]); }
  function thDateTime(iso) {
    var d = new Date(iso);
    if (isNaN(d)) return '';
    var parts = {};
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(d).forEach(function (x) { parts[x.type] = x.value; });
    return thDay(parts.year + '-' + parts.month + '-' + parts.day) + ' ' + parts.hour + ':' + parts.minute + ' น.';
  }
  function safeUrl(u) { u = String(u || ''); return /^https:\/\//i.test(u) ? u : ''; }
  function prodName(p) { return String(p || '').replace(/\s+/g, ' ').trim(); }
  function platCls(p) { return { Facebook: 'fb', TikTok: 'tt', Instagram: 'ig', YouTube: 'yt' }[p] || ''; }
  function isUnknown(p) { return !p || p === 'ยังไม่ระบุสินค้า'; }

  // ---------- data ----------
  function rangeFrom() {
    var k = RANGES[S.range];
    return k ? addDays(bkkToday(), -(k - 1)) : '';
  }
  function inRange(rows) {
    var from = rangeFrom();
    return rows.filter(function (r) { var d = day(r.date); return d && (!from || d >= from); });
  }
  function model() {
    var d = S.data || {};
    var posts = inRange(Array.isArray(d.posts) ? d.posts : []).slice().sort(function (a, b) {
      return (day(b.date) + (b.time || '')).localeCompare(day(a.date) + (a.time || ''));
    });
    var sales = inRange(Array.isArray(d.shopee) ? d.shopee : []);
    function sum(rows, f) { return rows.reduce(function (t, r) { return t + n(r[f]); }, 0); }
    var plat = ['Facebook', 'TikTok'].map(function (p) {
      var rows = posts.filter(function (x) { return x.platform === p; });
      return { platform: p, posts: rows.length, views: sum(rows, 'views'), likes: sum(rows, 'likes'), comments: sum(rows, 'comments'), shares: sum(rows, 'shares') };
    });
    // products: posts + Shopee rows joined by name
    var pm = new Map();
    function prod(name) {
      var k = prodName(name) || 'ยังไม่ระบุสินค้า';
      if (!pm.has(k)) pm.set(k, { product: k, posts: 0, views: 0, clicks: 0, orders: 0, commission: 0, hasClicks: false, hasSales: false });
      return pm.get(k);
    }
    posts.forEach(function (p) { var r = prod(p.product); r.posts++; r.views += n(p.views); });
    sales.forEach(function (s) {
      if (!prodName(s.product)) return; // "all products" rows count only in the totals
      var r = prod(s.product); r.clicks += n(s.clicks); r.orders += n(s.orders); r.commission += n(s.commission);
      if (s.clicks != null && s.clicks !== '') r.hasClicks = true;
      r.hasSales = true;
    });
    var products = Array.from(pm.values()).sort(function (a, b) {
      return b.commission - a.commission || b.views - a.views || a.product.localeCompare(b.product, 'th');
    });
    // daily commission
    var dm = new Map();
    sales.forEach(function (s) {
      var k = day(s.date);
      var r = dm.get(k) || { date: k, commission: 0, clicks: 0, orders: 0 };
      r.commission += n(s.commission); r.clicks += n(s.clicks); r.orders += n(s.orders);
      dm.set(k, r);
    });
    var daily = [];
    if (dm.size) {
      var keys = Array.from(dm.keys()).sort();
      var from = rangeFrom() || keys[0];
      var to = bkkToday();
      if (keys[keys.length - 1] > to) to = keys[keys.length - 1];
      for (var x = from, guard = 0; x <= to && guard < 800; x = addDays(x, 1), guard++) {
        daily.push(dm.get(x) || { date: x, commission: 0, clicks: 0, orders: 0 });
      }
    }
    return {
      posts: posts, sales: sales, plat: plat, products: products, daily: daily,
      k: {
        posts: posts.length,
        fb: plat[0].posts, tt: plat[1].posts,
        views: sum(posts, 'views'),
        clicks: sum(sales, 'clicks'),
        orders: sum(sales, 'orders'),
        commission: sum(sales, 'commission'),
        hasSales: sales.length > 0
      }
    };
  }

  // ---------- drawing ----------
  function rangeLabel() {
    return S.range === 'all' ? 'ตั้งแต่เริ่มโพสต์' : 'ใน ' + S.range + ' วันล่าสุด';
  }
  function drawAll() {
    var m = model();
    var k = m.k;
    document.querySelectorAll('.seg button').forEach(function (b) {
      b.setAttribute('aria-pressed', b.dataset.range === S.range ? 'true' : 'false');
    });

    // lead sentence
    var lead = $('lead');
    lead.textContent = '';
    lead.appendChild(document.createTextNode(rangeLabel() + ' โพสต์คลิปไป '));
    lead.appendChild(el('b', '', int(k.posts)));
    lead.appendChild(document.createTextNode(' คลิป มียอดวิวรวม '));
    lead.appendChild(el('b', '', int(k.views)));
    if (k.hasSales) {
      lead.appendChild(document.createTextNode(' ได้ค่าคอม '));
      lead.appendChild(el('b', '', baht(k.commission)));
      lead.appendChild(document.createTextNode(' จากคำสั่งซื้อ '));
      lead.appendChild(el('b', '', int(k.orders)));
      lead.appendChild(document.createTextNode(' รายการ'));
    } else {
      lead.appendChild(document.createTextNode(' ครั้ง · ยังไม่มีรายงานยอดขายจาก Shopee'));
    }

    $('kPosts').textContent = int(k.posts);
    $('kPostsSub').textContent = 'Facebook ' + int(k.fb) + ' · TikTok ' + int(k.tt);
    $('kViews').textContent = int(k.views);
    $('kClicks').textContent = k.hasSales ? int(k.clicks) : '–';
    $('kOrders').textContent = k.hasSales ? int(k.orders) : '–';
    $('kComm').textContent = k.hasSales ? baht(k.commission) : '–';
    $('kCommSub').textContent = k.hasSales ? 'ยอดประมาณการจาก Shopee' : 'รอรายงานจาก Shopee';

    drawChart(m.daily);
    drawPlats(m.plat);
    drawProducts(m.products, k.hasSales);
    drawPosts(m.posts);
  }

  function drawChart(daily) {
    var box = $('chart');
    var tip = $('tip');
    box.textContent = '';
    tip.textContent = '';
    var has = daily.some(function (d) { return d.commission > 0 || d.clicks > 0 || d.orders > 0; });
    $('dailyEmpty').hidden = !!daily.length;
    box.hidden = tip.hidden = !daily.length;
    if (!daily.length) { S.sel = -1; return; }
    var W = Math.max(280, box.clientWidth || 320);
    var H = 200, padL = 44, padB = 24, padT = 8;
    var max = Math.max.apply(null, daily.map(function (d) { return d.commission; }));
    if (!(max > 0)) max = 1;
    var nice = niceMax(max);
    var cw = (W - padL) / daily.length;
    var bw = Math.max(2, Math.min(28, cw * 0.66));
    var svg = document.createElementNS(SVGNS, 'svg');
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', 'กราฟค่าคอมมิชชันรายวัน');
    svg.innerHTML = '<defs><linearGradient id="affBar" x1="0" y1="0" x2="0" y2="1">' +
      '<stop offset="0" stop-color="#1A7F88"/><stop offset="1" stop-color="#87CCD0"/></linearGradient></defs>';
    [0, 0.5, 1].forEach(function (f) {
      var y = padT + (H - padT - padB) * (1 - f);
      var ln = document.createElementNS(SVGNS, 'line');
      ln.setAttribute('x1', padL); ln.setAttribute('x2', W); ln.setAttribute('y1', y); ln.setAttribute('y2', y);
      ln.setAttribute('class', 'grid-l');
      svg.appendChild(ln);
      var t = document.createElementNS(SVGNS, 'text');
      t.setAttribute('x', padL - 6); t.setAttribute('y', y + 4); t.setAttribute('text-anchor', 'end'); t.setAttribute('class', 'ax');
      t.textContent = fmtInt.format(nice * f);
      svg.appendChild(t);
    });
    var step = Math.ceil(daily.length / Math.max(2, Math.floor((W - padL) / 48)));
    var rects = [];
    daily.forEach(function (d, i) {
      var x = padL + cw * i + (cw - bw) / 2;
      var h = (H - padT - padB) * (d.commission / nice);
      var r = document.createElementNS(SVGNS, 'rect');
      r.setAttribute('x', x); r.setAttribute('width', bw);
      r.setAttribute('y', H - padB - h); r.setAttribute('height', Math.max(0, h));
      r.setAttribute('rx', Math.min(6, bw / 2));
      r.setAttribute('class', 'bar-r' + (i === S.sel ? ' on' : ''));
      svg.appendChild(r);
      rects.push(r);
      var hit = document.createElementNS(SVGNS, 'rect');
      hit.setAttribute('x', padL + cw * i); hit.setAttribute('width', cw);
      hit.setAttribute('y', padT); hit.setAttribute('height', H - padT - padB);
      hit.setAttribute('class', 'hit');
      hit.addEventListener('click', function () { pick(i); });
      hit.addEventListener('mouseenter', function () { pick(i); });
      svg.appendChild(hit);
      if ((daily.length - 1 - i) % step === 0) {
        var t = document.createElementNS(SVGNS, 'text');
        t.setAttribute('x', padL + cw * i + cw / 2); t.setAttribute('y', H - 6);
        t.setAttribute('text-anchor', 'middle'); t.setAttribute('class', 'ax');
        t.textContent = thShort(d.date);
        svg.appendChild(t);
      }
    });
    box.appendChild(svg);
    box.tabIndex = 0;
    box.onkeydown = function (ev) {
      if (ev.key !== 'ArrowLeft' && ev.key !== 'ArrowRight') return;
      ev.preventDefault();
      var i = S.sel < 0 ? daily.length - 1 : S.sel + (ev.key === 'ArrowRight' ? 1 : -1);
      pick(Math.max(0, Math.min(daily.length - 1, i)));
    };
    function pick(i) {
      S.sel = i;
      rects.forEach(function (r, j) { r.setAttribute('class', 'bar-r' + (j === i ? ' on' : '')); });
      var d = daily[i];
      tip.textContent = '';
      tip.appendChild(document.createTextNode(thDay(d.date) + ' · ค่าคอม '));
      tip.appendChild(el('b', '', baht(d.commission)));
      tip.appendChild(document.createTextNode(' · คลิก ' + int(d.clicks) + ' · สั่งซื้อ ' + int(d.orders)));
    }
    if (!(S.sel >= 0 && S.sel < daily.length)) {
      S.sel = -1;
      for (var j = daily.length - 1; j >= 0; j--) { if (daily[j].commission > 0 || daily[j].clicks > 0) { S.sel = j; break; } }
    }
    if (S.sel >= 0) pick(S.sel);
    else if (!has) tip.textContent = 'ยังไม่มีค่าคอมในช่วงนี้';
  }
  function niceMax(v) {
    var p = Math.pow(10, Math.floor(Math.log10(v)));
    var m = v / p;
    return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
  }

  function drawPlats(plat) {
    var box = $('plats');
    box.textContent = '';
    plat.forEach(function (p) {
      var c = el('div', 'plat ' + platCls(p.platform));
      var h = el('div', 'pn');
      h.innerHTML = ICON[p.platform];
      h.appendChild(document.createTextNode(p.platform));
      c.appendChild(h);
      [['คลิป', p.posts], ['ยอดวิว', p.views], ['ถูกใจ', p.likes], ['คอมเมนต์', p.comments], ['แชร์', p.shares]].forEach(function (r) {
        var row = el('div', 'pr');
        row.appendChild(el('span', '', r[0]));
        row.appendChild(el('b', '', int(r[1])));
        c.appendChild(row);
      });
      box.appendChild(c);
    });
    var note = el('p', 'pnote', 'ยอดวิว Facebook = จำนวนครั้งที่เล่นคลิป (นับดูซ้ำด้วย) · แต่ละช่องทางนับวิวต่างกันเล็กน้อย');
    box.appendChild(note);
  }

  function drawProducts(rows, hasSales) {
    var tb = $('prodBody');
    tb.textContent = '';
    $('prodEmpty').hidden = rows.length > 0;
    rows.slice(0, 15).forEach(function (r) {
      var tr = document.createElement('tr');
      tr.appendChild(el('td', 'pname' + (isUnknown(r.product) ? ' unk' : ''), r.product));
      [['คลิป', int(r.posts), 'r'], ['วิว', int(r.views), 'r'], ['คลิก', hasSales && r.hasClicks ? int(r.clicks) : '–', 'r'],
        ['สั่งซื้อ', hasSales && r.hasSales ? int(r.orders) : '–', 'r'], ['ค่าคอม', hasSales && r.hasSales ? baht(r.commission) : '–', 'r money']].forEach(function (c) {
        var td = el('td', c[2], c[1]);
        td.setAttribute('data-label', c[0]);
        tr.appendChild(td);
      });
      tb.appendChild(tr);
    });
  }

  function drawPosts(posts) {
    var ul = $('posts');
    ul.textContent = '';
    $('postsEmpty').hidden = posts.length > 0;
    var LIM = 10;
    var list = S.showAll ? posts : posts.slice(0, LIM);
    list.forEach(function (p) {
      var li = el('li', 'post ' + platCls(p.platform));
      var h = el('div', 'post-h');
      var b = el('span', 'badge ' + platCls(p.platform));
      b.textContent = (p.platform || '') + (p.type ? ' · ' + p.type : '');
      h.appendChild(b);
      h.appendChild(el('span', '', thDay(day(p.date)) + (p.time ? ' ' + p.time + ' น.' : '')));
      li.appendChild(h);
      var url = safeUrl(p.postUrl);
      if (url) {
        var a = el('a', 'open');
        a.href = url; a.target = '_blank'; a.rel = 'noopener noreferrer';
        a.appendChild(document.createTextNode('เปิดโพสต์'));
        a.insertAdjacentHTML('beforeend', ICON.open);
        a.setAttribute('aria-label', 'เปิดโพสต์ ' + (p.platform || '') + ' ' + thDay(day(p.date)));
        li.appendChild(a);
      }
      var name = prodName(p.product);
      li.appendChild(el('div', 'post-p' + (isUnknown(name) ? ' unk' : ''), name || 'ยังไม่ระบุสินค้า'));
      var st = el('div', 'stats');
      [['วิว', p.views], ['ถูกใจ', p.likes], ['คอมเมนต์', p.comments], ['แชร์', p.shares]].forEach(function (r) {
        var s = el('span', '', r[0] + ' ');
        s.appendChild(el('b', '', int(r[1])));
        st.appendChild(s);
      });
      li.appendChild(st);
      ul.appendChild(li);
    });
    var more = $('more');
    more.hidden = posts.length <= LIM;
    more.textContent = S.showAll ? 'แสดงน้อยลง' : 'ดูทั้งหมด (' + int(posts.length) + ' คลิป)';
  }

  // ---------- load ----------
  var API = String(window.AFF_API || '');
  function getJson(url, opt) {
    return fetch(url, opt).then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  }
  /** data.json (written by Claude) + what the owner added on the add-data page (Google Sheet). */
  function merge(base, sheet) {
    var d = { page: base.page, updated: base.updated, posts: [], shopee: [] };
    var names = (sheet && sheet.names) || {};
    var pm = new Map();
    (Array.isArray(base.posts) ? base.posts : []).forEach(function (p) {
      var x = Object.assign({}, p);
      if (names[p.id]) x.product = names[p.id];
      pm.set(String(p.id), x);
    });
    ((sheet && sheet.posts) || []).forEach(function (p) { pm.set(String(p.id), p); });
    d.posts = Array.from(pm.values());
    var sm = new Map();
    function k(r) { return day(r.date) + '|' + prodName(r.product).toLowerCase(); }
    (Array.isArray(base.shopee) ? base.shopee : []).forEach(function (r) { sm.set(k(r), r); });
    ((sheet && sheet.sales) || []).forEach(function (r) { sm.set(k(r), r); });
    d.shopee = Array.from(sm.values());
    if (sheet && sheet.at && (!d.updated || sheet.at > d.updated)) d.updated = sheet.at;
    return d;
  }
  function load(quiet) {
    var a = getJson('data.json?t=' + Date.now(), { cache: 'no-store' });
    var b = API ? getJson(API + '?fn=data&t=' + Date.now()).then(function (j) { if (!j.ok) throw new Error(j.error); return j.data; })
      .catch(function () { return null; }) : Promise.resolve(undefined);
    return Promise.all([a, b])
      .then(function (res) {
        var d = merge(res[0] || {}, res[1]);
        S.sheetFail = API && res[1] === null;
        var sig = JSON.stringify(d) + S.sheetFail;
        $('err').hidden = true;
        if (sig === S.sig) return;
        S.sig = sig;
        S.data = d;
        document.body.classList.remove('nodata');
        if (d.page) $('hdSub').textContent = d.page + ' · Facebook + TikTok';
        $('upd').textContent = (d.updated ? 'อัปเดตล่าสุด ' + thDateTime(d.updated) : '') +
          (S.sheetFail ? ' · ⚠ โหลดข้อมูลที่คุณเพิ่มเองไม่สำเร็จ ตัวเลขอาจไม่ครบ' : '');
        drawAll();
      })
      .catch(function () {
        if (quiet && S.data) return;
        var e = $('err');
        e.hidden = false;
        e.textContent = 'โหลดข้อมูลไม่สำเร็จ ตรวจสอบอินเทอร์เน็ต แล้วลองใหม่';
        var bt = el('button', '', 'ลองอีกครั้ง');
        bt.type = 'button';
        bt.addEventListener('click', function () { load(false); });
        e.appendChild(document.createElement('br'));
        e.appendChild(bt);
        $('upd').textContent = '';
      });
  }

  // ---------- init ----------
  try {
    var q = new URLSearchParams(location.search).get('range');
    var saved = localStorage.getItem('aff_range');
    if (q && RANGES.hasOwnProperty(q)) S.range = q;
    else if (saved && RANGES.hasOwnProperty(saved)) S.range = saved;
  } catch (e) { /* ignore */ }
  if (window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches) {
    document.documentElement.setAttribute('data-theme', 'dark');
  }
  document.querySelectorAll('.seg button').forEach(function (b) {
    b.addEventListener('click', function () {
      S.range = b.dataset.range; S.sel = -1; S.showAll = false;
      try { localStorage.setItem('aff_range', S.range); } catch (e) { /* ignore */ }
      if (S.data) drawAll();
    });
  });
  $('more').addEventListener('click', function () { S.showAll = !S.showAll; if (S.data) drawPosts(model().posts); });
  var rt;
  window.addEventListener('resize', function () {
    clearTimeout(rt);
    rt = setTimeout(function () { if (S.data) drawChart(model().daily); }, 150);
  });
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(true); });
  if (API) { var add = $('addLink'); if (add) add.hidden = false; }
  load(false);
})();
