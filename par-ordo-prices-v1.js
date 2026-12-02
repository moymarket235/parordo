/* PAR ORDO PRO — «Выберите цену» · несколько цен у товара v1.0.0
   У товара может быть несколько цен продажи (у каждой — своя закупочная цена).
   • Администратор задаёт цены в «Товары»: кнопка «＋ Укажите цену» у товара.
   • При продаже (окно «Добавить покупку» и корзина) у такого товара появляется «Выберите цену».
   • «Шампунь» в окне покупки — одна плитка: нажатие открывает ассортимент шампуней.
   • В «Товары» у цены продажи — выбор цены: нажатие показывает, сколько штук продано по этой цене.
   Цены хранятся в Worker V10.23 (GET /api/admin/products/price-options, PUT …/{id}/price-options).
   Пока Worker не обновлён, всё работает как раньше: одна цена у товара.
   Подключение: <script src="./par-ordo-prices-v1.js?v=1.0.0" defer></script> — до par-ordo-smart-inventory-v5.js. */
(function () {
  'use strict';
  if (window.PAR_ORDO_PRICES) return;

  var VERSION = '1.0.0';
  var REFRESH_MS = 60000;
  var MAX_OPTIONS = 20;
  var state = { map: new Map(), loaded: false, loading: null, server: null, at: 0, role: '' };

  /* ---------- приложение (глобальные из index.html) ---------- */
  function hasToken() { try { return typeof token === 'function' && !!token(); } catch (e) { return false; } }
  function role() { try { return typeof currentRole === 'function' ? currentRole() : ''; } catch (e) { return ''; } }
  function products() { try { return typeof db !== 'undefined' && Array.isArray(db.products) ? db.products : []; } catch (e) { return []; } }
  function clients() { try { return typeof db !== 'undefined' && Array.isArray(db.clients) ? db.clients : []; } catch (e) { return []; } }
  function productById(id) { return products().find(function (p) { return Number(p.id) === Number(id); }) || null; }
  function availableOf(p) {
    var v = p && p.available != null ? Number(p.available) : Number(p && p.stock || 0) - Number(p && p.reserved || 0);
    return Number.isFinite(v) ? Math.max(0, v) : 0;
  }
  function money(v) {
    try { if (typeof window.money === 'function') return window.money(v); } catch (e) {}
    return Number(v || 0).toLocaleString('ru-RU') + ' сом';
  }
  function num(v) { return Number(v || 0).toLocaleString('ru-RU'); }
  function esc(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (ch) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch];
    });
  }
  function say(m) { try { if (typeof window.toast === 'function') window.toast(m); } catch (e) {} }
  function api(path, options) {
    if (typeof window.api === 'function') return window.api(path, options);
    return Promise.reject(new Error('api недоступен'));
  }

  /* ---------- данные ---------- */
  function serverReady() {
    if (state.server !== null) return Promise.resolve(state.server);
    return api('/api/health').then(function (h) {
      state.server = !!(h && Array.isArray(h.features) && h.features.indexOf('price-options') >= 0);
      return state.server;
    }).catch(function () { return false; });
  }
  function refresh(force) {
    if (!hasToken()) return Promise.resolve(false);
    if (state.loading) return state.loading;
    if (!force && state.loaded && state.role === role() && Date.now() - state.at < REFRESH_MS / 2) return Promise.resolve(true);
    var asRole = role();
    state.loading = serverReady().then(function (ready) {
      if (!ready) return false;
      return api('/api/admin/products/price-options').then(function (r) {
        var next = new Map();
        var raw = r && r.options && typeof r.options === 'object' ? r.options : {};
        Object.keys(raw).forEach(function (id) {
          var list = Array.isArray(raw[id]) ? raw[id] : [];
          var clean = list.map(function (o) {
            return { price: Number(o && o.price), costPrice: o && o.costPrice != null && o.costPrice !== '' ? Number(o.costPrice) : null };
          }).filter(function (o) { return Number.isInteger(o.price) && o.price >= 0; });
          clean.sort(function (a, b) { return a.price - b.price; });
          if (clean.length) next.set(Number(id), clean);
        });
        var changed = sig(next) !== sig(state.map);
        state.map = next;
        state.loaded = true;
        state.role = asRole;
        state.at = Date.now();
        if (changed) repaint();
        return true;
      });
    }).catch(function () { return false; }).then(function (v) { state.loading = null; return v; });
    return state.loading;
  }
  function sig(map) {
    var parts = [];
    map.forEach(function (list, id) { parts.push(id + ':' + list.map(function (o) { return o.price + '/' + o.costPrice; }).join(',')); });
    return parts.sort().join('|');
  }
  function repaint() {
    try { if (typeof window.renderInventory === 'function') window.renderInventory(); } catch (e) {}
    try {
      var modal = document.getElementById('addModal');
      if (modal && modal.classList.contains('open') && typeof window.renderAddProductGrid === 'function') window.renderAddProductGrid();
    } catch (e) {}
  }

  function options(productId) { return (state.map.get(Number(productId)) || []).slice(); }
  // цены для продажи: список цен товара, а если его нет — обычная цена продажи
  function choices(product) {
    if (!product) return [];
    var list = options(product.id);
    if (list.length) return list;
    var base = product.price == null || product.price === '' ? NaN : Number(product.price);
    return Number.isInteger(base) && base >= 0 ? [{ price: base, costPrice: product.costPrice == null ? null : Number(product.costPrice) }] : [];
  }
  function costFor(productId, price) {
    var o = options(productId).find(function (x) { return x.price === Number(price); });
    return o && o.costPrice != null && Number.isFinite(o.costPrice) ? o.costPrice : null;
  }
  function priceText(product) {
    var list = choices(product);
    if (!list.length) return 'Цена не указана';
    if (list.length === 1) return money(list[0].price);
    if (list.length === 2) return num(list[0].price) + ' / ' + money(list[1].price);
    return 'от ' + money(list[0].price);
  }
  function isPaid(item) { return item && (item.method === 'cash' || item.method === 'transfer'); }
  function soldByPrice(productId) {
    var res = new Map();
    clients().forEach(function (c) {
      (Array.isArray(c && c.items) ? c.items : []).forEach(function (it) {
        if (!it || Number(it.productId) !== Number(productId) || !isPaid(it)) return;
        var qty = Math.max(0, Number(it.qty || 0)), price = Math.max(0, Number(it.price || 0));
        if (!qty) return;
        var row = res.get(price) || { qty: 0, revenue: 0 };
        row.qty += qty; row.revenue += qty * price;
        res.set(price, row);
      });
    });
    return res;
  }

  /* ---------- стили ---------- */
  var css = [
    '.pp-sheet{position:fixed;inset:0;z-index:2147482500;display:grid;place-items:end center;padding:12px;background:rgba(5,3,1,.6);-webkit-backdrop-filter:blur(2px);backdrop-filter:blur(2px)}',
    '@media(min-width:700px){.pp-sheet{place-items:center}}',
    '.pp-sheet[hidden]{display:none!important}',
    '.pp-card{width:min(100%,460px);max-height:calc(100dvh - 24px);overflow:auto;padding:18px 16px 14px;border:1px solid #8a6326;border-radius:24px;background:linear-gradient(160deg,#231609,#0f0904 72%);color:#f8ecd3;box-shadow:0 0 0 1px rgba(240,177,61,.18),0 28px 70px rgba(0,0,0,.65);animation:ppIn .26s cubic-bezier(.2,.9,.3,1.12)}',
    '@keyframes ppIn{from{opacity:0;transform:translateY(16px) scale(.97)}to{opacity:1;transform:none}}',
    '.pp-head{display:flex;align-items:flex-start;gap:10px;margin-bottom:14px}',
    '.pp-head>div{min-width:0;flex:1}',
    '.pp-kick{display:block;font-size:10px;font-weight:900;letter-spacing:.2em;text-transform:uppercase;color:#e7b55a}',
    '.pp-head h3{margin:4px 0 2px;font-size:21px;font-weight:900;line-height:1.2;color:#fff3dc;overflow-wrap:anywhere}',
    '.pp-head small{color:#c8b088;font-size:12px;font-weight:700}',
    '.pp-x{flex:none;width:40px;height:40px;border:1px solid #6b4b22;border-radius:13px;background:#1b1107;color:#f3d79b;font-size:22px;line-height:1;cursor:pointer}',
    '.pp-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(118px,1fr));gap:9px}',
    '.pp-price{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:74px;padding:10px;border:1px solid #a77a31;border-radius:18px;background:linear-gradient(150deg,#3a250d,#1a1007);color:#ffe2a2;cursor:pointer;-webkit-tap-highlight-color:transparent}',
    '.pp-price b{font-size:26px;font-weight:950;line-height:1}',
    '.pp-price small{font-size:11px;font-weight:800;letter-spacing:.08em;text-transform:uppercase;color:#d9bd86}',
    '.pp-price:hover,.pp-price:focus-visible{border-color:#f0c35f;background:linear-gradient(150deg,#4a300f,#1f1308);outline:none}',
    '.pp-price:active{transform:scale(.97)}',
    '.pp-note{margin:12px 2px 0;color:#c8b088;font-size:12px;font-weight:700;line-height:1.45}',
    '.pp-cancel{display:block;width:100%;min-height:46px;margin-top:12px;border:1px solid #5d4223;border-radius:14px;background:transparent;color:#e6c98e;font-size:14px;font-weight:900;cursor:pointer}',
    '.pp-list{display:flex;flex-direction:column;gap:8px}',
    '.pp-item{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 10px;width:100%;min-height:62px;padding:10px 14px;border:1px solid #6e4f22;border-radius:16px;background:linear-gradient(150deg,#2a1a0a,#150d05);color:#fff0d2;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}',
    '.pp-item b{font-size:16px;font-weight:900;line-height:1.25;overflow-wrap:anywhere}',
    '.pp-item small{grid-column:1;color:#cdb68c;font-size:12.5px;font-weight:700}',
    '.pp-item i{grid-column:2;grid-row:1/span 2;font-style:normal;font-size:12px;font-weight:900;color:#ffd27a;white-space:nowrap}',
    '.pp-item:hover,.pp-item:focus-visible{border-color:#f0c35f;outline:none}',
    '.pp-item[disabled]{opacity:.45;cursor:not-allowed}',
    /* плитка «Шампунь» в окне покупки */
    '#addModal .add-product.pp-group .pp-group-mark{display:inline-block;margin-left:6px;padding:2px 7px;border-radius:999px;background:#3a250c;color:#ffd77a;font-size:10px;font-weight:900;letter-spacing:.04em;vertical-align:middle}',
    /* «Товары»: выбор цены и продажи по цене */
    '.pp-prices{display:flex;flex-direction:column;gap:7px;min-width:0}',
    '.pp-prices>small{color:#c9b48a;font-size:11px;font-weight:800;letter-spacing:.04em}',
    '.pp-chips{display:flex;flex-wrap:wrap;gap:6px}',
    '.pp-chip{min-height:34px;padding:0 12px;border:1px solid #8a6326;border-radius:11px;background:#1b1107;color:#ffe0a0;font-size:13px;font-weight:900;white-space:nowrap;cursor:pointer;-webkit-tap-highlight-color:transparent}',
    '.pp-chip.on{border-color:#4ff09a;background:#0f2a1a;color:#b8ffd6}',
    '.pp-chip.pp-add{border-style:dashed;color:#f0c35f;background:transparent}',
    '.pp-chip:focus-visible{outline:2px solid #ffd77a;outline-offset:2px}',
    '.pp-sold{padding:8px 10px;border:1px solid #2f5d40;border-radius:12px;background:rgba(10,40,24,.55);color:#d7ffe6;font-size:12.5px;font-weight:800;line-height:1.4}',
    '.pp-sold[hidden]{display:none}',
    '.pp-empty{color:#c9b48a;font-size:12px;font-weight:700}',
    /* окно «Цены товара» */
    '#ppEditor .pp-rows{display:flex;flex-direction:column;gap:8px}',
    '#ppEditor .pp-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) 40px;gap:8px;align-items:end}',
    '#ppEditor label{display:flex;flex-direction:column;gap:4px;min-width:0;color:#c9b48a;font-size:11px;font-weight:800}',
    '#ppEditor input{width:100%;min-width:0;box-sizing:border-box;min-height:44px;padding:0 12px;border:1px solid #6b4b22;border-radius:12px;background:#120b05;color:#fff1d6;font-size:16px;font-weight:800}',
    '#ppEditor input:focus{outline:2px solid #f0c35f;outline-offset:1px}',
    '#ppEditor .pp-del{height:44px;border:1px solid #6b3a22;border-radius:12px;background:#1d0d07;color:#ffb38a;font-size:18px;cursor:pointer}',
    '#ppEditor .pp-more{width:100%;min-height:44px;margin-top:10px;border:1px dashed #a77a31;border-radius:14px;background:transparent;color:#f0c35f;font-size:14px;font-weight:900;cursor:pointer}',
    '#ppEditor .pp-actions{display:grid;grid-template-columns:1fr 1.4fr;gap:9px;margin-top:14px}',
    '#ppEditor .pp-actions button{min-height:48px;border-radius:14px;font-size:15px;font-weight:900;cursor:pointer}',
    '#ppEditor .pp-actions .pp-cancel{margin:0}',
    '#ppEditor .pp-save{border:0;background:linear-gradient(135deg,#a9680d,#ffce5a);color:#1e1204}',
    '#ppEditor .pp-save:disabled{opacity:.55;cursor:wait}',
    '#ppEditor .pp-warn{margin-top:10px;padding:9px 11px;border:1px solid #7a3b22;border-radius:12px;background:#24100a;color:#ffc9a8;font-size:12.5px;font-weight:800;line-height:1.45}',
    '@media (prefers-reduced-motion:reduce){.pp-card{animation:none}}'
  ].join('\n');
  var style = document.createElement('style');
  style.id = 'pp-css';
  style.textContent = css;
  (document.head || document.documentElement).appendChild(style);

  /* ---------- окна: «Выберите цену» и ассортимент ---------- */
  // окна выбора открываются внутри окна покупки (так их видит корзина), иначе — поверх страницы
  function hostFor() {
    var m = document.getElementById('addModal');
    return m && m.classList.contains('open') ? m : document.body;
  }
  function sheet(id) {
    var host = hostFor();
    var el = document.getElementById(id);
    if (el && el.parentNode !== host) { el.remove(); el = null; }
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      el.className = 'pp-sheet';
      el.hidden = true;
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      host.appendChild(el);
      el.addEventListener('click', function (e) { if (e.target === el) close(el); });
    }
    return el;
  }
  var opener = new Map();
  function open(el) {
    if (el.hidden) opener.set(el.id, document.activeElement);
    // последнее открытое окно — поверх остальных («Выберите цену» поверх ассортимента)
    if (el.parentNode && el.parentNode.lastElementChild !== el) el.parentNode.appendChild(el);
    el.hidden = false;
    setTimeout(function () {
      var f = el.querySelector('.pp-price,.pp-item:not([disabled]),input,.pp-x');
      try { if (f) f.focus({ preventScroll: true }); } catch (e) {}
    }, 40);
  }
  function close(el) {
    if (!el || el.hidden) return;
    el.hidden = true;
    var back = opener.get(el.id);
    opener.delete(el.id);
    try { if (back && document.contains(back) && typeof back.focus === 'function') back.focus({ preventScroll: true }); } catch (e) {}
  }
  function closeAll() { ['ppPick', 'ppGroup'].forEach(function (id) { close(document.getElementById(id)); }); }
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var top = ['ppEditor', 'ppPick', 'ppGroup'].map(function (id) { return document.getElementById(id); })
      .filter(function (el) { return el && !el.hidden; })[0];
    if (top) { e.stopPropagation(); close(top); }
  }, true);

  // onPick(price) вызывается сразу в обработчике нажатия — корзина успевает принять товар
  function pick(product, onPick) {
    var list = choices(product);
    if (!list.length) { say('Сначала укажите цену продажи товара.'); return; }
    if (list.length === 1) { onPick(list[0].price); return; }
    var el = sheet('ppPick');
    el.setAttribute('aria-labelledby', 'ppPickTitle');
    el.innerHTML = '<div class="pp-card"><div class="pp-head"><div><span class="pp-kick">Выберите цену</span>' +
      '<h3 id="ppPickTitle">' + esc(product.name) + '</h3><small>остаток ' + num(availableOf(product)) + ' шт.</small></div>' +
      '<button type="button" class="pp-x" data-pp-close aria-label="Закрыть">×</button></div>' +
      '<div class="pp-grid">' + list.map(function (o) {
        return '<button type="button" class="pp-price" data-po-product="' + Number(product.id) + '" data-pp-price="' + o.price + '"><b>' + num(o.price) + '</b><small>сом</small></button>';
      }).join('') + '</div>' +
      '<button type="button" class="pp-cancel" data-pp-close>Отмена</button></div>';
    el.onclick = function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      if (t === el || t.closest('[data-pp-close]')) { close(el); return; }
      var b = t.closest('.pp-price');
      if (!b) return;
      var price = Number(b.getAttribute('data-pp-price'));
      close(el);
      closeAll();
      onPick(price);
    };
    open(el);
  }

  // ассортимент группы (например, «Шампунь»): onPick(product, price)
  function openGroup(title, list, onPick) {
    var el = sheet('ppGroup');
    el.setAttribute('aria-labelledby', 'ppGroupTitle');
    var rows = list.slice();
    el.innerHTML = '<div class="pp-card"><div class="pp-head"><div><span class="pp-kick">Ассортимент</span>' +
      '<h3 id="ppGroupTitle">' + esc(title) + '</h3><small>' + rows.length + ' ' + plural(rows.length, 'вид', 'вида', 'видов') + '</small></div>' +
      '<button type="button" class="pp-x" data-pp-close aria-label="Закрыть">×</button></div>' +
      '<div class="pp-list">' + rows.map(function (p) {
        var left = availableOf(p), many = choices(p).length > 1;
        return '<button type="button" class="pp-item" data-po-product="' + Number(p.id) + '"' + (left < 1 ? ' disabled' : '') + '>' +
          '<b>' + esc(p.name) + '</b><small>' + esc(priceText(p)) + ' · остаток ' + num(left) + ' шт.</small>' +
          '<i>' + (left < 1 ? 'нет' : (many ? 'Выберите цену ›' : '＋')) + '</i></button>';
      }).join('') + '</div>' +
      '<button type="button" class="pp-cancel" data-pp-close>Закрыть</button></div>';
    el.onclick = function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      if (t === el || t.closest('[data-pp-close]')) { close(el); return; }
      var b = t.closest('.pp-item');
      if (!b || b.disabled) return;
      var p = productById(b.getAttribute('data-po-product'));
      if (!p) return;
      var list2 = choices(p);
      if (list2.length > 1) { pick(p, function (price) { close(el); onPick(p, price); }); return; }
      if (!list2.length) { say('Сначала укажите цену продажи товара.'); return; }
      close(el);
      onPick(p, list2[0].price);
    };
    open(el);
  }
  function plural(n, one, few, many) {
    var a = Math.abs(n) % 100, b = a % 10;
    if (a > 10 && a < 20) return many;
    if (b > 1 && b < 5) return few;
    if (b === 1) return one;
    return many;
  }

  /* ---------- «Товары»: выбор цены, продано по цене, «＋ Укажите цену» ---------- */
  // flagged — товар из списка «Выберите цену» (Мочалка, Майка …): у него всегда есть «＋ Укажите цену»
  function block(product, flagged) {
    var own = options(product.id);
    if (!flagged && !own.length) return '';
    var id = Number(product.id);
    var canEdit = role() === 'admin';
    // пока цены не указаны, в списке — обычная цена продажи товара (по ней он и продаётся)
    var list = own.length ? own : choices(product);
    var chips = list.map(function (o) {
      return '<button type="button" class="pp-chip" data-pp-chip="' + id + '" data-pp-price="' + o.price + '" aria-pressed="false">' + esc(money(o.price)) + '</button>';
    }).join('');
    var add = canEdit ? '<button type="button" class="pp-chip pp-add" data-pp-edit="' + id + '">＋ Укажите цену</button>' : '';
    var empty = list.length ? '' : '<span class="pp-empty">Цена не указана' + (canEdit ? '' : ' — её добавит администратор') + '</span>';
    return '<div class="pp-prices" data-pp-prices="' + id + '"><small>Выберите цену</small><div class="pp-chips">' + chips + empty + add + '</div><div class="pp-sold" hidden></div></div>';
  }
  document.addEventListener('click', function (e) {
    var t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    var chip = t.closest('[data-pp-chip]');
    if (chip) {
      var box = chip.closest('[data-pp-prices]');
      var info = box && box.querySelector('.pp-sold');
      var id = Number(chip.getAttribute('data-pp-chip')), price = Number(chip.getAttribute('data-pp-price'));
      var wasOn = chip.classList.contains('on');
      if (box) box.querySelectorAll('.pp-chip.on').forEach(function (c) { c.classList.remove('on'); c.setAttribute('aria-pressed', 'false'); });
      if (wasOn) { if (info) info.hidden = true; return; }
      chip.classList.add('on');
      chip.setAttribute('aria-pressed', 'true');
      var row = soldByPrice(id).get(price);
      var cost = role() === 'admin' ? costFor(id, price) : null;
      if (info) {
        info.textContent = (row && row.qty
          ? 'По ' + money(price) + ' продано ' + num(row.qty) + ' шт. на ' + money(row.revenue)
          : 'По ' + money(price) + ' ещё не продавали') + (cost != null ? ' · закуп ' + money(cost) : '');
        info.hidden = false;
      }
      return;
    }
    var ed = t.closest('[data-pp-edit]');
    if (ed) { e.preventDefault(); edit(productById(ed.getAttribute('data-pp-edit'))); }
  });

  /* ---------- окно «Цены товара» (администратор) ---------- */
  function editorRow(o) {
    return '<div class="pp-row"><label>Цена продажи, сом<input type="number" min="0" step="1" inputmode="numeric" data-pp-in="price" value="' + (o && o.price != null ? o.price : '') + '" placeholder="Например, 150"></label>' +
      '<label>Закуп, сом<input type="number" min="0" step="1" inputmode="numeric" data-pp-in="cost" value="' + (o && o.costPrice != null ? o.costPrice : '') + '" placeholder="Необязательно"></label>' +
      '<button type="button" class="pp-del" data-pp-del aria-label="Убрать цену">×</button></div>';
  }
  function edit(product) {
    if (!product) return;
    if (role() !== 'admin') { say('Цены товара может указывать только администратор.'); return; }
    // свежие цены с закупом — чтобы не сохранить поверх чужих изменений или пустой закуп
    if (!state.loaded || state.role !== role() || Date.now() - state.at > 5000) {
      refresh(true).then(function () { editNow(product); });
      return;
    }
    editNow(product);
  }
  function editNow(product) {
    var el = document.getElementById('ppEditor');
    if (!el) {
      el = document.createElement('div');
      el.id = 'ppEditor';
      el.className = 'pp-sheet';
      el.hidden = true;
      el.setAttribute('role', 'dialog');
      el.setAttribute('aria-modal', 'true');
      el.setAttribute('aria-labelledby', 'ppEditorTitle');
      document.body.appendChild(el);
    }
    var list = options(product.id);
    if (!list.length && product.price != null && product.price !== '') {
      list = [{ price: Number(product.price), costPrice: product.costPrice == null ? null : Number(product.costPrice) }];
    }
    el.innerHTML = '<form class="pp-card" novalidate><div class="pp-head"><div><span class="pp-kick">Цены товара</span>' +
      '<h3 id="ppEditorTitle">' + esc(product.name) + '</h3><small>Эти цены появятся в «Выберите цену» при продаже.</small></div>' +
      '<button type="button" class="pp-x" data-pp-close aria-label="Закрыть">×</button></div>' +
      '<div class="pp-rows">' + (list.length ? list : [null]).map(editorRow).join('') + '</div>' +
      '<button type="button" class="pp-more" data-pp-more>＋ Укажите цену</button>' +
      '<div class="pp-warn" data-pp-warn hidden></div>' +
      '<div class="pp-actions"><button type="button" class="pp-cancel" data-pp-close>Отмена</button><button type="submit" class="pp-save">Сохранить цены</button></div></form>';
    var form = el.querySelector('form');
    var warn = el.querySelector('[data-pp-warn]');
    var rowsBox = el.querySelector('.pp-rows');
    serverReady().then(function (ready) {
      if (ready) return;
      warn.textContent = 'Чтобы сохранять несколько цен, обновите Worker до V10.23 (файл worker-addon-V10.23.txt).';
      warn.hidden = false;
      form.querySelector('.pp-save').disabled = true;
    });
    el.onclick = function (e) {
      var t = e.target && e.target.closest ? e.target : null;
      if (!t) return;
      if (t === el || t.closest('[data-pp-close]')) { close(el); return; }
      if (t.closest('[data-pp-more]')) {
        if (rowsBox.querySelectorAll('.pp-row').length >= MAX_OPTIONS) { say('Не больше ' + MAX_OPTIONS + ' цен у одного товара.'); return; }
        rowsBox.insertAdjacentHTML('beforeend', editorRow(null));
        var last = rowsBox.querySelector('.pp-row:last-child input');
        try { if (last) last.focus(); } catch (err) {}
        return;
      }
      var del = t.closest('[data-pp-del]');
      if (del) {
        var row = del.closest('.pp-row');
        if (rowsBox.querySelectorAll('.pp-row').length > 1) row.remove();
        else row.querySelectorAll('input').forEach(function (i) { i.value = ''; });
      }
    };
    form.onsubmit = function (e) {
      e.preventDefault();
      var seen = new Set(), clean = [], error = '';
      rowsBox.querySelectorAll('.pp-row').forEach(function (row) {
        if (error) return;
        var pr = row.querySelector('[data-pp-in="price"]').value.trim();
        var co = row.querySelector('[data-pp-in="cost"]').value.trim();
        if (pr === '' && co === '') return;
        var price = Number(pr), cost = co === '' ? null : Number(co);
        if (pr === '' || !Number.isInteger(price) || price < 0) { error = 'Цена продажи должна быть целым числом от 0 сом.'; return; }
        if (cost !== null && (!Number.isInteger(cost) || cost < 0)) { error = 'Закуп должен быть целым числом от 0 сом.'; return; }
        if (seen.has(price)) { error = 'Цена ' + money(price) + ' указана дважды.'; return; }
        seen.add(price);
        clean.push({ price: price, costPrice: cost });
      });
      if (!error && !clean.length) error = 'Укажите хотя бы одну цену.';
      if (error) { warn.textContent = error; warn.hidden = false; return; }
      clean.sort(function (a, b) { return a.price - b.price; });
      var save = form.querySelector('.pp-save');
      save.disabled = true;
      save.textContent = 'Сохраняем…';
      warn.hidden = true;
      api('/api/admin/products/' + Number(product.id) + '/price-options', { method: 'PUT', body: JSON.stringify({ options: clean }) })
        .then(function () {
          // обычная цена товара = самая низкая из списка (её видят остальные разделы)
          var first = clean[0], body = {};
          if (Number(product.price) !== first.price) body.price = first.price;
          if (first.costPrice != null && Number(product.costPrice) !== first.costPrice) body.costPrice = first.costPrice;
          if (!Object.keys(body).length) return null;
          return api('/api/admin/products/' + Number(product.id), { method: 'PATCH', body: JSON.stringify(body) }).then(function () {
            if (body.price != null) product.price = body.price;
            if (body.costPrice != null) product.costPrice = body.costPrice;
            try { if (typeof window.saveLocal === 'function') window.saveLocal(); } catch (err) {}
          });
        })
        .then(function () { return refresh(true); })
        .then(function () {
          close(el);
          repaint();
          say('Цены «' + product.name + '» сохранены ✅');
        })
        .catch(function (err) {
          warn.textContent = 'Не удалось сохранить: ' + (err && err.message ? err.message : 'ошибка сети');
          warn.hidden = false;
        })
        .then(function () { save.disabled = false; save.textContent = 'Сохранить цены'; });
    };
    open(el);
  }

  /* ---------- запуск ---------- */
  function start() {
    refresh(true);
    setInterval(function () { if (!document.hidden) refresh(false); }, REFRESH_MS);
    // после входа в систему цены загружаются сразу, а не через минуту
    var firstTries = 0;
    var first = setInterval(function () {
      if (state.server === false || ++firstTries > 60) { clearInterval(first); return; }
      if (state.loading || !hasToken()) return;
      if (state.loaded && state.role === role()) return;
      refresh(true);
    }, 2000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) refresh(false); });
    // окно покупки открылось — цены свежие
    var tries = 0;
    (function watch() {
      var modal = document.getElementById('addModal');
      if (!modal) { if (++tries < 40) setTimeout(watch, 250); return; }
      new MutationObserver(function () {
        if (modal.classList.contains('open')) refresh(false); else closeAll();
      }).observe(modal, { attributes: true, attributeFilter: ['class'] });
    })();
  }

  window.PAR_ORDO_PRICES = {
    version: VERSION,
    refresh: refresh,
    options: options,
    choices: choices,
    costFor: costFor,
    priceText: priceText,
    soldByPrice: soldByPrice,
    pick: pick,
    openGroup: openGroup,
    block: block,
    edit: edit,
    serverReady: serverReady
  };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
