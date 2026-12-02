/* PAR ORDO PRO — «Важно» · проверка оборудования v1.0.0
   Карточка «Важно» на главной стоит между «Номера и клиенты» и сменой (разметка и стили — в index.html):
     Горелка печканы карап кой · Парогенератордун көрсөткүчүн карап кой · Катёлду карап кой · Көрсөткүчтөрдү карап кой
   Пока смена открыта — каждые 30 минут от начала смены (через 30 мин, 1 ч, 1 ч 30 мин …):
     • карточка «Важно» загорается и мигает, пока не нажмут «Карадым ✓»;
     • всплывает окно «Важно» с тем же списком и кнопкой «Карадым ✓»;
     • светится кнопка Джарвиса, и Джарвис произносит текст вслух (голос — из настроек Джарвиса).
   Не подтвердили за 30 минут — следующее напоминание снова всплывает и звучит.
   Работает у персонала и администратора; в панели руководителя и у руководителя (только просмотр) — нет.
   Номер последнего напоминания хранится на устройстве: обновление страницы не повторяет голос,
   а не подтверждённое окно после обновления показывается снова.
   Подключение: <script src="./par-ordo-safety-v1.js?v=1.0.0" defer></script> — после par-ordo-jarvis-v1.js. */
(function () {
  'use strict';
  if (window.PAR_ORDO_SAFETY) return;

  var VERSION = '1.0.0';
  var EVERY_MIN = 30;
  var EVERY_MS = EVERY_MIN * 60 * 1000;
  var KEY = 'po_safety_v1';
  var LINES = [
    'Горелка печканы карап кой',
    'Парогенератордун көрсөткүчүн карап кой',
    'Катёлду карап кой',
    'Көрсөткүчтөрдү карап кой'
  ];
  var ICONS = [
    '<path d="M12 3.5c.6 2.9 3.6 4.6 3.6 8.4A4.1 4.1 0 0 1 11.5 16c-2.3 0-4.1-1.8-4.1-4.1 0-1.6.8-2.9 2-3.9.2 1.4.9 2.2 1.7 2.6.2-2.6-.1-4.7.9-7.1Z"/><path d="M5 20h14"/>',
    '<path d="M4.2 16.5a8 8 0 1 1 15.6 0"/><path d="M12 15l3.6-4.2"/><circle cx="12" cy="15.6" r="1.3"/><path d="M8 20h8"/>',
    '<rect x="7" y="3.5" width="10" height="15" rx="4.5"/><path d="M10 8.5h4M10 12h4M9.5 18.5V21M14.5 18.5V21M17 7.5h2.5"/>',
    '<rect x="3.5" y="6" width="17" height="12" rx="3"/><circle cx="9" cy="12" r="2.6"/><circle cx="15.5" cy="12" r="2.6"/><path d="M9 12l1.4-1.4M15.5 12l1-1.5"/>'
  ];
  var svg = function (d) { return '<svg viewBox="0 0 24 24" aria-hidden="true">' + d + '</svg>'; };

  /* ---------- данные приложения (глобальные из index.html) ---------- */
  function allowed() {
    try {
      if (typeof token !== 'function' || !token()) return false;
      var role = typeof currentRole === 'function' ? currentRole() : '';
      if (role !== 'admin' && role !== 'staff') return false;
      var b = document.body;
      return !!b && !b.classList.contains('manager-portal') && !b.classList.contains('manager-readonly');
    } catch (e) { return false; }
  }
  function shiftInfo() {
    try {
      if (typeof shiftState === 'undefined' || !shiftState) return null;
      if (shiftState.isOpen !== true || shiftState.isClosing === true || !shiftState.openedAt) return null;
      var start = Date.parse(shiftState.openedAt);
      return isFinite(start) ? { id: String(shiftState.openedAt), start: start } : null;
    } catch (e) { return null; }
  }

  /* ---------- хранение на устройстве: {shift, slot, ack, said} ---------- */
  function load() {
    try { var s = JSON.parse(localStorage.getItem(KEY) || 'null'); return s && typeof s === 'object' ? s : {}; }
    catch (e) { return {}; }
  }
  function save(s) { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} }

  function hhmm(ms) {
    try {
      return new Intl.DateTimeFormat('ru-RU', { timeZone: 'Asia/Bishkek', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(ms));
    } catch (e) {
      var d = new Date(ms);
      return ('0' + d.getHours()).slice(-2) + ':' + ('0' + d.getMinutes()).slice(-2);
    }
  }

  /* ---------- карточка «Важно» ---------- */
  function paintCard(info, s, slot) {
    var card = document.getElementById('poSafety');
    if (!card) return;
    var pending = !!info && (s.slot || 0) >= 1 && (s.ack || 0) < (s.slot || 0);
    card.classList.toggle('is-alert', pending);
    var next = document.getElementById('poSafetyNext');
    if (next) {
      var text = info ? 'кийинкиси ' + hhmm(info.start + (slot + 1) * EVERY_MS) : 'ар ' + EVERY_MIN + ' мүнөт сайын';
      if (next.textContent !== text) next.textContent = text;
    }
  }

  /* ---------- всплывающее окно ---------- */
  var pop = null, lastFocus = null;
  function buildPop() {
    if (pop) return pop;
    pop = document.createElement('div');
    pop.id = 'poSafetyPop';
    pop.hidden = true;
    pop.setAttribute('role', 'alertdialog');
    pop.setAttribute('aria-modal', 'true');
    pop.setAttribute('aria-labelledby', 'poSafetyPopTitle');
    pop.setAttribute('aria-describedby', 'poSafetyPopList');
    pop.innerHTML = '<div class="po-sfp-card">' +
      '<div class="po-sfp-head"><span class="po-sfp-ic" aria-hidden="true">!</span>' +
      '<div><h2 id="poSafetyPopTitle">Важно</h2><span class="po-sfp-time"></span></div></div>' +
      '<ul id="poSafetyPopList">' + LINES.map(function (t, i) { return '<li>' + svg(ICONS[i]) + '<span>' + t + '</span></li>'; }).join('') + '</ul>' +
      '<button type="button" class="po-sfp-ok">Карадым ✓</button></div>';
    pop.querySelector('.po-sfp-ok').addEventListener('click', acknowledge);
    document.body.appendChild(pop);
    return pop;
  }
  function showPop(slot, info) {
    var p = buildPop();
    var t = p.querySelector('.po-sfp-time');
    var label = 'Текшерүү убактысы · ' + hhmm(info.start + slot * EVERY_MS);
    if (t && t.textContent !== label) t.textContent = label;
    if (!p.hidden) return;
    lastFocus = document.activeElement;
    p.hidden = false;
    setTimeout(function () { try { p.querySelector('.po-sfp-ok').focus({ preventScroll: true }); } catch (e) {} }, 60);
  }
  function hidePop() {
    if (!pop || pop.hidden) return;
    pop.hidden = true;
    try { if (lastFocus && typeof lastFocus.focus === 'function' && document.contains(lastFocus)) lastFocus.focus({ preventScroll: true }); } catch (e) {}
    lastFocus = null;
  }
  function glowOrb(on) {
    var orb = document.getElementById('poJvOrb');
    if (orb) orb.classList.toggle('po-safety-glow', !!on);
  }
  function acknowledge() {
    var s = load();
    if ((s.slot || 0) > (s.ack || 0)) { s.ack = s.slot; save(s); }
    tick();
  }

  /* ---------- голос: Джарвис (или голос устройства, если Джарвиса нет) ---------- */
  function speechText() {
    // русский голос не знает ө ү ң — заменяем на близкие буквы, чтобы фраза звучала понятно
    return ('Важно! ' + LINES.join('. ') + '.')
      .replace(/ө/g, 'о').replace(/Ө/g, 'О').replace(/ү/g, 'у').replace(/Ү/g, 'У').replace(/ң/g, 'н').replace(/Ң/g, 'Н');
  }
  function speak() {
    var text = speechText();
    try {
      if (window.PARORDOJarvis && typeof window.PARORDOJarvis.say === 'function') { window.PARORDOJarvis.say(text); return; }
    } catch (e) {}
    try {
      if (!('speechSynthesis' in window) || typeof window.SpeechSynthesisUtterance !== 'function') return;
      var u = new window.SpeechSynthesisUtterance(text);
      u.lang = 'ru-RU';
      var voices = window.speechSynthesis.getVoices() || [];
      for (var i = 0; i < voices.length; i++) {
        if (/^ru(-|_|$)/i.test(String(voices[i].lang || ''))) { u.voice = voices[i]; break; }
      }
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) {}
  }
  var gestureWait = false;
  function maybeSpeak(s) {
    if ((s.said || 0) >= (s.slot || 0)) return;          // это напоминание уже прозвучало
    if (document.hidden) return;                           // скажем, когда экран снова откроют
    if (navigator.userActivation && !navigator.userActivation.hasBeenActive) {
      // браузер молчит, пока страницу ни разу не трогали: скажем после первого касания
      if (!gestureWait) {
        gestureWait = true;
        document.addEventListener('pointerdown', function () { gestureWait = false; setTimeout(tick, 350); }, { once: true, capture: true });
      }
      return;
    }
    s.said = s.slot;
    save(s);
    speak();
  }

  /* ---------- главный цикл ---------- */
  function tick() {
    var info = allowed() ? shiftInfo() : null;
    var s = load();
    if (!info) { paintCard(null, s, 0); hidePop(); glowOrb(false); return; }
    if (s.shift !== info.id) { s = { shift: info.id, slot: 0, ack: 0, said: 0 }; save(s); }
    var slot = Math.max(0, Math.floor((Date.now() - info.start) / EVERY_MS));
    if (slot >= 1 && slot > (s.slot || 0)) { s.slot = slot; save(s); }
    paintCard(info, s, slot);
    var pending = (s.slot || 0) >= 1 && (s.ack || 0) < s.slot;
    if (!pending) { hidePop(); glowOrb(false); return; }
    showPop(s.slot, info);
    glowOrb(true);
    maybeSpeak(s);
  }

  function start() {
    tick();
    setInterval(tick, 3000);
    document.addEventListener('visibilitychange', function () { if (!document.hidden) tick(); });
    window.addEventListener('focus', tick);
  }
  window.PAR_ORDO_SAFETY = { version: VERSION, check: tick, lines: LINES.slice(), everyMin: EVERY_MIN };
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
})();
