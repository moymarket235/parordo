/* PAR ORDO PRO — GRAND LUXURY CONTROL 2.0 · визуальный слой v2.0.0
   Новый внешний вид разделов «Номера», «Товары и склад», окна клиента, окна покупки и нижнего меню.
   Стили — par-ordo-grand-luxury-control-v2.css (подключён в <head>, класс html.glx).

   Что делает этот файл (только отображение):
   • «Номера»: панель BRACELET CONTROL — Всего / Активные / Свободные / Проблемные, поиск по номеру
     или имени гостя, фильтр «Проблемные» (2:50 и больше — те же пороги, что в par-ordo-time-alert-v1.js).
   • Карточки браслетов: имя гостя из базы клиентов, шкала времени до 3:00:00, кнопка «Возврат»
     (открывает окно клиента у кнопки «✓ Завершить клиента» — сам возврат идёт через completeClient).
   • Окно клиента: блок «Счёт клиента» — вход, товары, количество, общая сумма, оплачено, остаток долга.
     Суммы считаются функциями приложения total() и payments() (с правилами браслета №25).
   • Окно покупки: браслет и гость в заголовке, отметка товаров без остатка.

   Чего этот файл НЕ делает: не обращается к API, не меняет db / клиентов / товары / склад / смену,
   не создаёт свою корзину и не заменяет функции приложения — только оборачивает отрисовку
   (renderRooms, renderClientModal, openAdd, setFilter, navigate) и вызывает оригинал первым.
   Подключение: <script src="./par-ordo-grand-luxury-control-v2.js?v=2.0.0" defer></script> — последним. */
(() => {
  'use strict';
  if (window.PARORDOGrandLuxury) return;

  const VERSION = '2.0.0';
  const ROOMS = 36;
  const root = document.documentElement;
  root.classList.add('glx');

  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));

  /* ---------- доступ к приложению (глобальные функции из index.html) — только чтение ---------- */
  const fn = name => (typeof window[name] === 'function' ? window[name] : null);
  const managerRoom = () => Number(window.PAR_ORDO_MANAGER_ROOM) || 25;
  const warnSec = () => Number(window.PAR_ORDO_TIME_ALERT && window.PAR_ORDO_TIME_ALERT.WARN_SEC) || 10200;   // 2:50:00
  const limitSec = () => Number(window.PAR_ORDO_TIME_ALERT && window.PAR_ORDO_TIME_ALERT.LIMIT_SEC) || 10800; // 3:00:00
  function clientOf(n) { try { const f = fn('clientForRoom'); return f ? f(n) : null; } catch (e) { return null; } }
  function role() { try { return typeof currentRole === 'function' ? currentRole() : 'admin'; } catch (e) { return 'admin'; } }
  function canWrite() {
    return ['admin', 'staff'].includes(role()) && !(document.body && document.body.classList.contains('manager-readonly'));
  }
  function esc(v) {
    try { if (typeof escapeHtml === 'function') return escapeHtml(v); } catch (e) {}
    return String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  function som(v) {
    try { if (typeof money === 'function') return money(v); } catch (e) {}
    return Number(v || 0).toLocaleString('ru-RU') + ' сом';
  }
  function totalOf(c) {
    try { const f = fn('total'); if (f) return Number(f(c)) || 0; } catch (e) {}
    return (c.items || []).reduce((s, i) => s + Number(i.price || 0) * Number(i.qty || 0), 0);
  }
  function paymentsOf(c) {
    try { const f = fn('payments'); if (f) return f(c) || { cash: 0, transfer: 0, pending: 0 }; } catch (e) {}
    return { cash: 0, transfer: 0, pending: 0 };
  }
  function appDb() { try { return typeof db !== 'undefined' ? db : null; } catch (e) { return null; } }
  function clientById(id) {
    const d = appDb();
    return d && Array.isArray(d.clients) ? d.clients.find(x => String(x.id) === String(id)) || null : null;
  }
  function productOf(id) {
    const d = appDb();
    return d && Array.isArray(d.products) ? d.products.find(p => Number(p.id) === Number(id)) || null : null;
  }
  function shiftNo(c) { try { return typeof shiftClientNo === 'function' ? shiftClientNo(c) : c.clientNo; } catch (e) { return c && c.clientNo; } }
  function curClientId() { try { return typeof currentClientId !== 'undefined' ? currentClientId : null; } catch (e) { return null; } }
  function curView() { try { return typeof currentView !== 'undefined' ? currentView : ''; } catch (e) { return ''; } }
  function elapsedSec(c) {
    const t = Date.parse(c && c.startedAt);
    return Number.isFinite(t) ? Math.max(0, Math.floor((Date.now() - t) / 1000)) : null;
  }
  // free · active · warn (2:50+) · over (3:00+) · manager (№25, без лимита времени)
  function stateOf(n, c) {
    if (!c) return 'free';
    if (Number(n) === managerRoom()) return 'manager';
    const s = elapsedSec(c);
    if (s == null) return 'active';
    if (s >= limitSec()) return 'over';
    if (s >= warnSec()) return 'warn';
    return 'active';
  }
  const isProblem = st => st === 'warn' || st === 'over';
  const numberOf = card => Number(String(($('.band-number-overlay', card) || {}).textContent || '').trim()) || 0;

  /* ---------- иконки ---------- */
  const ICON = {
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    all: '<rect x="4" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.6"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.6"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.6"/>',
    active: '<circle cx="12" cy="12" r="8.5"/><path d="m8.3 12.3 2.5 2.5 5-5.3"/>',
    free: '<rect x="3.5" y="8" width="17" height="8" rx="4"/><circle cx="15.5" cy="12" r="2"/>',
    problem: '<path d="M12 4 21 19.5H3Z"/><path d="M12 10v4.2M12 16.9v.1"/>',
    ret: '<path d="M9 7 4.5 11.5 9 16"/><path d="M5 11.5h9.5a5 5 0 0 1 0 10H12"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    crown: '<path d="m4 8 4.5 4L12 6l3.5 6L20 8l-1.6 9H5.6Z"/><path d="M6 20h12"/>',
    receipt: '<path d="M6.5 3.5h11v17l-2.2-1.5-2 1.5-1.8-1.5-1.8 1.5-2-1.5-1.2 1Z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
    close: '<path d="m7 7 10 10M17 7 7 17"/>'
  };
  const svg = (name, cls = '') => `<svg class="glx-ic ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICON[name] || ''}</svg>`;

  /* =====================================================================
     «НОМЕРА» — BRACELET CONTROL
     ===================================================================== */
  const ui = { query: '', problem: false, internal: false, lastStats: '' };

  function stats() {
    const out = { total: ROOMS, active: 0, free: 0, problem: 0 };
    for (let n = 1; n <= ROOMS; n++) {
      const st = stateOf(n, clientOf(n));
      if (st === 'free') out.free++;
      else { out.active++; if (isProblem(st)) out.problem++; }
    }
    return out;
  }

  function panelHtml() {
    return `
      <div class="glx-stats" role="group" aria-label="Состояние браслетов">
        <button type="button" class="glx-stat t-all" data-glx-stat="all"><span class="glx-stat-ic">${svg('all')}</span><b data-glx-count="total">${ROOMS}</b><small>Всего</small></button>
        <button type="button" class="glx-stat t-active" data-glx-stat="active"><span class="glx-stat-ic">${svg('active')}</span><b data-glx-count="active">0</b><small>Активные</small></button>
        <button type="button" class="glx-stat t-free" data-glx-stat="free"><span class="glx-stat-ic">${svg('free')}</span><b data-glx-count="free">0</b><small>Свободные</small></button>
        <button type="button" class="glx-stat t-problem" data-glx-stat="problem"><span class="glx-stat-ic">${svg('problem')}</span><b data-glx-count="problem">0</b><small>Проблемные</small></button>
      </div>
      <label class="glx-search">
        ${svg('search')}
        <input id="glxBraceletSearch" type="search" inputmode="search" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false"
          placeholder="Поиск: номер браслета или имя гостя" aria-label="Поиск браслета по номеру или имени гостя">
        <button type="button" class="glx-search-clear" data-glx-clear hidden aria-label="Очистить поиск">${svg('close')}</button>
      </label>`;
  }

  function ensurePanel() {
    const home = $('#homeView');
    const filters = home && $('.filters', home);
    const grid = $('#roomsGrid');
    if (!home || !filters || !grid) return false;
    let panel = $('#glxBraceletPanel');
    if (!panel) {
      panel = document.createElement('section');
      panel.id = 'glxBraceletPanel';
      panel.className = 'glx-bpanel';
      panel.setAttribute('aria-label', 'Контроль браслетов');
      panel.innerHTML = panelHtml();
      filters.parentNode.insertBefore(panel, filters);
      const input = $('#glxBraceletSearch', panel);
      input.addEventListener('input', () => { ui.query = input.value || ''; syncSearchUi(); decorateRooms(); });
      input.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); } });
    }
    if (!$('[data-glx-filter="problem"]', filters)) {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'filter glx-filter-problem';
      chip.setAttribute('data-glx-filter', 'problem');
      chip.textContent = 'Проблемные';
      filters.appendChild(chip);
    }
    filters.classList.add('glx-filters');
    if (!$('#glxRoomsEmpty')) {
      const empty = document.createElement('div');
      empty.id = 'glxRoomsEmpty';
      empty.className = 'glx-empty';
      empty.hidden = true;
      empty.setAttribute('role', 'status');
      grid.insertAdjacentElement('afterend', empty);
    }
    return true;
  }

  function syncSearchUi() {
    const clear = $('[data-glx-clear]');
    if (clear) clear.hidden = !ui.query;
  }

  function currentFilter() {
    if (ui.problem) return 'problem';
    try { return typeof filterMode !== 'undefined' ? String(filterMode || 'all') : 'all'; } catch (e) { return 'all'; }
  }

  function syncFilterUi() {
    const mode = currentFilter();
    $$('#glxBraceletPanel [data-glx-stat]').forEach(b => {
      const on = b.dataset.glxStat === mode;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    const chip = $('.filters [data-glx-filter="problem"]');
    if (chip) {
      chip.classList.toggle('active', ui.problem);
      chip.setAttribute('aria-pressed', ui.problem ? 'true' : 'false');
    }
    if (ui.problem) $$('.filters [data-filter]').forEach(b => b.classList.remove('active'));
  }

  function updateStats() {
    const s = stats();
    const sig = `${s.active}|${s.free}|${s.problem}`;
    if (sig !== ui.lastStats) {
      ui.lastStats = sig;
      $$('#glxBraceletPanel [data-glx-count]').forEach(el => {
        const v = s[el.dataset.glxCount];
        if (v != null && el.textContent !== String(v)) el.textContent = String(v);
      });
      const pb = $('#glxBraceletPanel .t-problem');
      if (pb) pb.classList.toggle('has-alert', s.problem > 0);
    }
    return s;
  }

  function matchesQuery(n, c, q) {
    if (!q) return true;
    const digits = q.replace(/[^\d]/g, '');
    if (digits && digits === q.replace(/[\s№#]/g, '')) return String(n).startsWith(digits);
    const hay = [`№${n}`, c ? `клиент ${shiftNo(c)}` : 'свободен', c && c.customerBaseName, c && c.customerBasePhone]
      .filter(Boolean).join(' ').toLocaleLowerCase('ru-RU').replace(/ё/g, 'е');
    return hay.includes(q.replace(/ё/g, 'е'));
  }

  // шкала обновляется точечно: доля — через CSS-переменную, подпись — только когда меняется минута
  function paintMeter(meter, sec) {
    if (!meter.firstChild) meter.innerHTML = '<span class="glx-meter-bar"><i></i></span><small class="glx-meter-note"></small>';
    const p = sec == null ? 0 : Math.min(1, sec / limitSec());
    const left = sec == null ? '' : sec >= limitSec() ? 'лимит 3 ч превышен' : `до 3:00 · ${Math.max(1, Math.ceil((limitSec() - sec) / 60))} мин`;
    const bar = meter.firstChild, note = meter.lastChild;
    const pv = p.toFixed(3);
    if (bar.__p !== pv) { bar.style.setProperty('--glx-p', pv); bar.__p = pv; }
    if (note.textContent !== left) note.textContent = left;
  }

  function decorateCard(card, write) {
    const n = numberOf(card);
    if (!n) return null;
    const c = clientOf(n);
    const st = stateOf(n, c);
    if (card.dataset.glxState !== st) card.dataset.glxState = st;
    if (card.dataset.glxNum !== String(n)) card.dataset.glxNum = String(n);

    // гость из базы клиентов (если привязан к визиту)
    const nameNode = $('.room-name', card);
    let guest = $('.glx-guest', card);
    const guestName = c && c.customerBaseName ? String(c.customerBaseName) : '';
    if (guestName && nameNode) {
      if (!guest) { guest = document.createElement('span'); guest.className = 'glx-guest'; nameNode.insertAdjacentElement('afterend', guest); }
      if (guest.textContent !== guestName) guest.textContent = guestName;
    } else if (guest) guest.remove();

    // шкала времени до 3:00:00 (кроме браслета руководителя)
    let meter = $('.glx-meter', card);
    if (c && st !== 'manager') {
      const top = $('.room-top', card);
      if (!meter && top) { meter = document.createElement('div'); meter.className = 'glx-meter'; meter.setAttribute('aria-hidden', 'true'); top.insertAdjacentElement('afterend', meter); }
      if (meter) paintMeter(meter, elapsedSec(c));
    } else if (meter) meter.remove();

    // «Возврат»: открывает окно клиента у кнопки «✓ Завершить клиента»
    const actions = $('.room-actions', card);
    let ret = $('.glx-return', card);
    if (c && write && actions) {
      if (!ret) {
        ret = document.createElement('button');
        ret.type = 'button';
        ret.className = 'action glx-return';
        ret.innerHTML = `${svg('ret')}<span>Возврат</span>`;
        actions.appendChild(ret);
      }
      ret.setAttribute('data-glx-return', String(c.id));
      ret.setAttribute('aria-label', `Возврат браслета №${n}: открыть счёт и завершить клиента`);
    } else if (ret) ret.remove();
    if (actions) actions.classList.toggle('glx-has-return', !!(c && write));
    return { n, c, st };
  }

  function decorateRooms() {
    const grid = $('#roomsGrid');
    if (!grid) return;
    ensurePanel();
    const q = ui.query.trim().toLocaleLowerCase('ru-RU');
    const write = canWrite();
    let shown = 0, total = 0;
    $$('article.room', grid).forEach(card => {
      const info = decorateCard(card, write);
      if (!info) return;
      total++;
      const ok = matchesQuery(info.n, info.c, q) && (!ui.problem || isProblem(info.st));
      card.classList.toggle('glx-hidden', !ok);
      if (ok) shown++;
    });
    grid.classList.toggle('glx-filtered', !!q || ui.problem);
    grid.classList.toggle('glx-none', total > 0 && shown === 0);
    const empty = $('#glxRoomsEmpty');
    if (empty) {
      const none = total > 0 && shown === 0;
      empty.hidden = !none;
      if (none) {
        const txt = ui.problem && !q ? 'Проблемных браслетов нет — все гости в пределах 2:50.' : 'По этому запросу браслетов нет.';
        const html = `${svg(ui.problem && !q ? 'active' : 'search')}<b>${esc(txt)}</b><button type="button" data-glx-reset>Показать все 36</button>`;
        if (empty.__glx !== html) { empty.innerHTML = html; empty.__glx = html; }
      }
    }
    syncFilterUi();
    updateStats();
  }

  function setProblemFilter(on) {
    ui.problem = !!on;
    const setFilter = fn('setFilter');
    ui.internal = true;
    try {
      if (setFilter) setFilter('all');   // показать все 36 карточек, фильтр «Проблемные» накладывается сверху
      else decorateRooms();
    } finally { ui.internal = false; }
    decorateRooms();
  }

  function resetView() {
    ui.query = '';
    const input = $('#glxBraceletSearch');
    if (input) input.value = '';
    syncSearchUi();
    setProblemFilter(false);
  }

  /* обёртки отрисовки: оригинал всегда вызывается первым и без изменений; каждая ставится один раз */
  const wrapped = new Set();
  function wrap(name, make) {
    if (wrapped.has(name)) return true;
    const original = window[name];
    if (typeof original !== 'function') return false;
    const next = make(original);
    next.__glx = true;
    window[name] = next;
    wrapped.add(name);
    return true;
  }

  function installRooms() {
    const okRender = wrap('renderRooms', original => function () {
      const result = original.apply(this, arguments);
      try { decorateRooms(); } catch (e) { console.warn('[PAR ORDO] GLX: rooms', e); }
      return result;
    });
    wrap('setFilter', original => function () {
      if (!ui.internal) ui.problem = false;
      return original.apply(this, arguments);
    });
    return okRender;
  }

  /* =====================================================================
     ОКНО КЛИЕНТА — «Счёт клиента»
     ===================================================================== */
  const ENTRY_RE = /^(?:бонусный\s+)?вход(?:\s|$)/iu;
  function lineAmount(i) { return Number(i && i.price || 0) * Number(i && i.qty || 0); }
  function billGroups(c) {
    const g = { entry: { qty: 0, sum: 0, names: [] }, goods: { qty: 0, sum: 0 }, time: { qty: 0, sum: 0 } };
    (c.items || []).forEach(i => {
      if (!i) return;
      const qty = Number(i.qty || 0), sum = lineAmount(i);
      if (i.autoTimeFee) { g.time.qty += qty; g.time.sum += sum; return; }
      if (i.isLoyaltyBonus || (i.productId == null && ENTRY_RE.test(String(i.name || '').trim()))) {
        g.entry.qty += qty; g.entry.sum += sum;
        const label = /детск/iu.test(String(i.name || '')) ? 'детский' : i.isLoyaltyBonus ? 'бонусный' : 'взрослый';
        if (!g.entry.names.includes(label)) g.entry.names.push(label);
        return;
      }
      g.goods.qty += qty; g.goods.sum += sum;
    });
    return g;
  }

  function billHtml(c) {
    const free = Number(c.room) === managerRoom();
    const g = billGroups(c);
    const p = paymentsOf(c);
    const all = totalOf(c);
    const paid = Number(p.cash || 0) + Number(p.transfer || 0);
    const debt = Number(p.pending || 0);
    const pct = all > 0 ? Math.max(0, Math.min(100, Math.round(paid / all * 100))) : (free ? 100 : 0);
    const row = (label, sub, qty, sum, cls = '') => `
      <div class="glx-bill-row ${cls}">
        <span class="glx-bill-l"><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}</span>
        <span class="glx-bill-q">${qty ? `${Number(qty).toLocaleString('ru-RU')} шт.` : '—'}</span>
        <span class="glx-bill-s">${free ? 'бесплатно' : esc(som(sum))}</span>
      </div>`;
    const entrySub = g.entry.qty ? g.entry.names.join(' · ') : 'не добавлен';
    const rows = row('Вход', entrySub, g.entry.qty, g.entry.sum, g.entry.qty ? '' : 'is-missing')
      + row('Купленные товары', g.goods.qty ? 'по позициям ниже' : 'пока нет', g.goods.qty, g.goods.sum)
      + (g.time.qty ? row('Доп. время', 'после 3:00:00', g.time.qty, g.time.sum, 'is-time') : '');
    const debtLine = free
      ? '<span class="glx-bill-state ok">Браслет руководителя №' + managerRoom() + ' · оплата не взимается</span>'
      : debt > 0
        ? `<span class="glx-bill-state due">Остаток долга <b>${esc(som(debt))}</b> — отметьте оплату у позиций</span>`
        : all > 0 ? '<span class="glx-bill-state ok">Оплачено полностью · можно завершать</span>' : '<span class="glx-bill-state">Добавьте вход или товары</span>';
    return `
      <div class="glx-bill-head">
        <span class="glx-bill-medal" aria-hidden="true"><small>№</small>${esc(c.room)}</span>
        <span class="glx-bill-title"><small>СЧЁТ КЛИЕНТА</small><b>Клиент ${esc(shiftNo(c))}${c.customerBaseName ? ' · ' + esc(c.customerBaseName) : ''}</b></span>
        <span class="glx-bill-ic" aria-hidden="true">${svg(free ? 'crown' : 'receipt')}</span>
      </div>
      <div class="glx-bill-rows">${rows}</div>
      <div class="glx-bill-totals">
        <div class="glx-bill-tot"><small>Общая сумма</small><strong>${esc(som(all))}</strong>${free ? '<em>бесплатно · №' + managerRoom() + '</em>' : ''}</div>
        <div class="glx-bill-tot paid"><small>Оплачено</small><strong>${esc(som(paid))}</strong><em>нал. ${esc(som(p.cash || 0))} · перевод ${esc(som(p.transfer || 0))}</em></div>
        <div class="glx-bill-tot ${debt > 0 ? 'due' : 'clear'}"><small>Остаток долга</small><strong>${esc(som(debt))}</strong></div>
      </div>
      <div class="glx-bill-progress" role="img" aria-label="Оплачено ${pct}%"><i style="width:${pct}%"></i></div>
      ${debtLine}`;
  }

  let lastBillClient = '';
  function decorateClientModal() {
    const card = $('#clientModalCard');
    const c = clientById(curClientId());
    if (!card || !c) return;
    card.classList.add('glx-client');
    // другой клиент — окно открывается с начала (тот же клиент после оплаты/количества — позиция прокрутки сохраняется)
    if (String(c.id) !== lastBillClient) {
      lastBillClient = String(c.id);
      card.scrollTop = 0;
      requestAnimationFrame(() => { if (String(curClientId()) === lastBillClient) card.scrollTop = 0; });   // окно уже показано
    }
    let bill = $('.glx-bill', card);
    const html = billHtml(c);
    if (!bill) {
      bill = document.createElement('section');
      bill.className = 'glx-bill';
      bill.setAttribute('aria-label', 'Счёт клиента');
    }
    if (bill.__glx !== html) { bill.innerHTML = html; bill.__glx = html; }
    const anchor = $('.client-balance', card);
    if (anchor && bill.nextElementSibling !== anchor) anchor.insertAdjacentElement('beforebegin', bill);
    else if (!anchor && !bill.isConnected) {
      const head = $('.modal-head', card);
      if (head) head.insertAdjacentElement('afterend', bill);
    }
    const balance = $('.client-balance', card);
    if (balance) balance.classList.add('glx-balance');
    const done = $('#completeClient', card);
    if (done) {
      done.classList.toggle('glx-ready', Number(paymentsOf(c).pending || 0) === 0);
      // подсветка после «Возврат» переживает перерисовку окна другими модулями (бонусы, доплата за время)
      done.classList.toggle('glx-attn', !!(attn.id && attn.id === String(c.id) && Date.now() < attn.until));
    }
  }

  const attn = { id: '', until: 0 };
  function focusComplete(id) {
    attn.id = String(id || curClientId() || '');
    attn.until = Date.now() + 2600;
    const btn = $('#completeClient');
    if (!btn) return;
    try { btn.scrollIntoView({ block: 'center', behavior: 'smooth' }); } catch (e) { btn.scrollIntoView(); }
    btn.classList.remove('glx-attn');
    void btn.offsetWidth;
    btn.classList.add('glx-attn');
    setTimeout(() => {
      if (Date.now() >= attn.until) { attn.id = ''; const b = $('#completeClient'); if (b) b.classList.remove('glx-attn'); }
    }, 2700);
  }

  function installClient() {
    return wrap('renderClientModal', original => function () {
      const result = original.apply(this, arguments);
      try { decorateClientModal(); } catch (e) { console.warn('[PAR ORDO] GLX: client', e); }
      return result;
    });
  }

  /* =====================================================================
     ОКНО ПОКУПКИ — браслет и гость в заголовке, товары без остатка
     ===================================================================== */
  function decorateAddModal() {
    const card = $('#addModalCard');
    const c = clientById(curClientId());
    if (!card || !c) return;
    card.classList.add('glx-add');
    const head = $('.modal-head', card);
    if (head && !$('.glx-add-ctx', head)) {
      const box = head.firstElementChild;
      if (box) {
        const ctx = document.createElement('div');
        ctx.className = 'glx-add-ctx';
        box.appendChild(ctx);
      }
    }
    const ctx = head && $('.glx-add-ctx', head);
    if (ctx) {
      const free = Number(c.room) === managerRoom();
      const html = `<span class="glx-chip room">Браслет №${esc(c.room)}</span>`
        + (c.customerBaseName ? `<span class="glx-chip guest">${esc(c.customerBaseName)}</span>` : '')
        + (free ? '<span class="glx-chip vip">Руководитель · бесплатно</span>' : '');
      if (ctx.__glx !== html) { ctx.innerHTML = html; ctx.__glx = html; }
    }
    markStock();
  }

  function markStock() {
    const grid = $('#addProductGrid');
    if (!grid) return;
    $$('[data-po-product],[data-product]', grid).forEach(b => {
      const p = productOf(b.getAttribute('data-po-product') || b.getAttribute('data-product'));
      if (!p) return;
      const left = p.available != null ? Number(p.available) : Number(p.stock || 0) - Number(p.reserved || 0);
      const tile = b.closest('.add-product-tile') || b;
      tile.classList.toggle('glx-zero', !(left > 0));
      tile.classList.toggle('glx-low', left > 0 && left <= 3);
    });
  }

  function installAdd() {
    const ok = wrap('openAdd', original => async function () {
      const result = await original.apply(this, arguments);
      try { decorateAddModal(); } catch (e) { console.warn('[PAR ORDO] GLX: add', e); }
      return result;
    });
    // сетка товаров перерисовывается при смене категории — отметки остатка ставим заново (только классы)
    const card = $('#addModalCard');
    if (card && !card.__glxObserved) {
      card.__glxObserved = true;
      let queued = false;
      new MutationObserver(() => {
        if (queued) return;
        queued = true;
        requestAnimationFrame(() => { queued = false; try { markStock(); } catch (e) {} });
      }).observe(card, { childList: true, subtree: true });
    }
    return ok;
  }

  /* =====================================================================
     НАВИГАЦИЯ — активный раздел для экранных читалок, тема Android
     ===================================================================== */
  function syncNav() {
    const view = curView();
    $$('.bottom-nav .nav-item').forEach(b => {
      if (b.dataset.view === view) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
  }
  function installNav() {
    wrap('navigate', original => function () {
      const result = original.apply(this, arguments);
      try { syncNav(); } catch (e) {}
      return result;
    });
    syncNav();
    try {
      let meta = document.querySelector('meta[name="theme-color"]');
      if (!meta) { meta = document.createElement('meta'); meta.name = 'theme-color'; document.head.appendChild(meta); }
      meta.setAttribute('content', '#0a0b0d');
    } catch (e) {}
  }

  /* =====================================================================
     события
     ===================================================================== */
  document.addEventListener('click', e => {
    const t = e.target && e.target.closest ? e.target : null;
    if (!t) return;
    const ret = t.closest('[data-glx-return]');
    if (ret) {
      e.preventDefault();
      const id = ret.getAttribute('data-glx-return');
      const open = fn('openClient');
      if (open && clientById(id)) {
        open(id);
        requestAnimationFrame(() => requestAnimationFrame(() => focusComplete(id)));
      }
      return;
    }
    const stat = t.closest('[data-glx-stat]');
    if (stat) {
      e.preventDefault();
      const mode = stat.dataset.glxStat;
      if (mode === 'problem') setProblemFilter(!ui.problem);
      else { const setFilter = fn('setFilter'); if (setFilter) setFilter(mode); }
      return;
    }
    if (t.closest('.filters [data-glx-filter="problem"]')) { e.preventDefault(); setProblemFilter(!ui.problem); return; }
    if (t.closest('[data-glx-clear]')) {
      e.preventDefault();
      const input = $('#glxBraceletSearch');
      ui.query = '';
      if (input) { input.value = ''; input.focus({ preventScroll: true }); }
      syncSearchUi();
      decorateRooms();
      return;
    }
    if (t.closest('[data-glx-reset]')) { e.preventDefault(); resetView(); }
  });

  /* Время идёт без перерисовки карточек: раз в 10 с обновляем шкалы, счётчики и фильтр «Проблемные».
     Таймеры Ч:ММ:СС по-прежнему ведёт par-ordo-bracelet-rules-v108.js. */
  function tick() {
    if (document.hidden) return;
    const home = $('#homeView');
    if (home && home.classList.contains('active')) decorateRooms();
    else updateStats();
    const m = $('#clientModal');
    if (m && m.classList.contains('open')) { try { decorateClientModal(); } catch (e) {} }
  }

  function start() {
    let tries = 0;
    (function boot() {
      const ok = installRooms();
      installClient();
      installAdd();
      installNav();
      if (!ok && ++tries < 40) { setTimeout(boot, 250); return; }
      try { decorateRooms(); } catch (e) { console.warn('[PAR ORDO] GLX: first paint', e); }
    })();
    setInterval(tick, 10000);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
  }

  window.PARORDOGrandLuxury = Object.freeze({
    version: VERSION,
    visualOnly: true,
    refresh: () => { try { decorateRooms(); decorateClientModal(); } catch (e) {} },
    stats,
    resetView
  });
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
  try { console.info('[PAR ORDO] GRAND LUXURY CONTROL v' + VERSION + ' loaded (visual layer)'); } catch (e) {}
})();
