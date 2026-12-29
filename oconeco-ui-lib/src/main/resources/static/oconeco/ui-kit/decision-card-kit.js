// Demo-only behaviour for ui-kit/decision-card.html (oconeco-ui#323). Shows the after-answer flow:
// answer -> card settles -> focus moves to the next open card -> Undo for 10 s. No server, no storage.
// The real build (corpusminder-spring) does this with htmx swaps; keys register through keymap.js,
// never a raw keydown listener (policy section 4).
(function () {
  'use strict';
  var UNDO_MS = 10000;
  var desk = document.getElementById('desk');
  var bar = document.getElementById('dd-bar');
  var barMsg = document.getElementById('dd-bar-msg');
  var barProg = document.getElementById('dd-bar-prog');
  var last = null; // {card, timer, until}

  try {
    var t = new URLSearchParams(location.search).get('theme');
    if (t && /^[a-z0-9-]+$/.test(t)) document.documentElement.setAttribute('data-theme', t);
  } catch (e) { /* theme stays default */ }

  function cards(state) {
    return Array.prototype.slice.call(desk.querySelectorAll('.dc' + (state ? '[data-state="' + state + '"]' : '')));
  }
  function updateCount() {
    // The count is the number of cards listed; settled cards stay in place, so say how many still need an answer.
    var n = cards('open').length, all = cards().length;
    document.getElementById('dec-count').textContent = all + ' cards, ' + (n === 0 ? 'none open' : n + ' open');
  }
  function titleOf(card) { return card.querySelector('.dc-title').textContent; }
  function nextOpen(from) {
    var all = cards(), i = all.indexOf(from);
    for (var k = 1; k <= all.length; k++) {
      var c = all[(i + k) % all.length];
      if (c.getAttribute('data-state') === 'open') return c;
    }
    return null;
  }
  function focusCard(c) { if (c) { c.focus({ preventScroll: true }); c.scrollIntoView({ block: 'nearest' }); } }
  function setResult(card, node) {
    var old = card.querySelector('.dc-result');
    if (old) old.remove();
    var ref = card.querySelector(':scope > .dc-foot') || card.querySelector(':scope > .dc-evidence');
    if (ref) card.insertBefore(node, ref); else card.appendChild(node);
  }
  function resultRow(only, text, strong, btnLabel, btnAttr) {
    var p = document.createElement('p');
    p.className = 'dc-result';
    p.setAttribute('data-only', only);
    var s = document.createElement('span');
    s.appendChild(document.createTextNode(text));
    if (strong) { var b = document.createElement('strong'); b.textContent = strong; s.insertBefore(b, null); }
    p.appendChild(s);
    if (btnLabel) {
      var btn = document.createElement('button');
      btn.type = 'button'; btn.className = 'dc-opt'; btn.setAttribute(btnAttr, ''); btn.textContent = btnLabel;
      p.appendChild(btn);
    }
    return p;
  }
  function setState(card, state, label) {
    card.setAttribute('data-state', state);
    var st = card.querySelector('.dc-state');
    if (st) st.textContent = label;
  }
  function stopTimer() {
    if (last && last.timer) clearInterval(last.timer);
    bar.removeAttribute('data-on');
  }
  function answer(card, label) {
    if (card.getAttribute('data-state') !== 'open') return;
    var next = nextOpen(card);
    // An earlier answer keeps its in-card Undo until its own 10 s run out; only the bar follows the newest one.
    if (last && last.timer) clearInterval(last.timer);
    setState(card, 'answered', 'Answered, waiting for the swarm');
    var row = resultRow('answered', 'You chose ', label, 'Undo', 'data-undo');
    row.firstChild.appendChild(document.createTextNode('. The worker picks it up within a few minutes.'));
    setResult(card, row);
    var until = Date.now() + UNDO_MS;
    card.setAttribute('data-undo-until', String(until));
    last = { card: card, until: until, timer: null };
    barMsg.textContent = 'Answered "' + label + '". ' + (next ? 'Next: ' + titleOf(next).slice(0, 60) : 'That was the last open decision.');
    barProg.value = 100;
    bar.setAttribute('data-on', '');
    last.timer = setInterval(function () {
      var left = until - Date.now();
      barProg.value = Math.max(0, left / UNDO_MS * 100);
      if (left <= 0) stopTimer();
    }, 200);
    // Each answer's own Undo button leaves after its own 10 s.
    setTimeout(function () {
      if (card.getAttribute('data-undo-until') !== String(until)) return;
      card.removeAttribute('data-undo-until');
      var u = card.querySelector('[data-undo]'); if (u) u.remove();
    }, UNDO_MS);
    updateCount();
    focusCard(next || card);
  }
  // Undo reverts the card whose button was clicked (or the latest answer for the `u` key), inside its own window.
  function undo(card) {
    card = card || (last && last.card);
    if (!card || card.getAttribute('data-state') !== 'answered') return;
    // Live answers carry a 10 s window; the static sample card has none, so its Undo always works.
    var until = card.getAttribute('data-undo-until');
    if (until !== null && Date.now() > Number(until)) return;
    if (last && last.card === card) stopTimer();
    card.removeAttribute('data-undo-until');
    setState(card, 'open', 'Needs you');
    var r = card.querySelector('.dc-result'); if (r) r.remove();
    updateCount();
    focusCard(card);
  }
  function snooze(card) {
    if (card.getAttribute('data-state') !== 'open') return;
    var next = nextOpen(card);
    setState(card, 'snoozed', 'Snoozed');
    var row = resultRow('snoozed', 'Snoozed until ', 'Fri 01-01', 'Wake now', 'data-wake');
    row.firstChild.appendChild(document.createTextNode('; it comes back to the top then.'));
    setResult(card, row);
    updateCount();
    focusCard(next || card);
  }
  function wake(card) {
    setState(card, 'open', 'Needs you');
    var r = card.querySelector('.dc-result'); if (r) r.remove();
    updateCount(); focusCard(card);
  }
  // Probably finished: "Yes, close it" settles the card; "No, still needs an answer" makes it an open card.
  function closeCard(card) {
    setState(card, 'acted', 'Closed');
    var row = resultRow('acted', 'Closed: ', 'nothing left to decide', null, null);
    row.firstChild.appendChild(document.createTextNode('. It stays in the list as a record.'));
    setResult(card, row);
    updateCount(); focusCard(card);
  }
  function reopen(card) { wake(card); }
  function currentCard() {
    var a = document.activeElement;
    var c = a && a.closest ? a.closest('#desk .dc') : null;
    return c || cards('open')[0] || null;
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest ? e.target.closest('button') : null;
    if (!t) return;
    var card = t.closest('.dc');
    if (!card) return;
    // Answer and snooze run the live flow, which only the cards in #desk take part in.
    var inDesk = !!t.closest('#desk');
    if (t.hasAttribute('data-answer')) { if (inDesk) answer(card, t.getAttribute('data-answer')); }
    else if (t.hasAttribute('data-snooze')) { if (inDesk) snooze(card); }
    else if (t.hasAttribute('data-undo')) undo(card);
    else if (t.hasAttribute('data-wake')) wake(card);
    else if (t.hasAttribute('data-close')) closeCard(card);
    else if (t.hasAttribute('data-reopen')) reopen(card);
  });
  document.getElementById('dd-bar-undo').addEventListener('click', function () { undo(); });

  function move(dir) {
    var open = cards('open');
    if (!open.length) return;
    var cur = currentCard(), i = open.indexOf(cur);
    focusCard(open[(i + dir + open.length) % open.length]);
  }
  if (window.keymap && window.keymap.register) {
    var K = window.keymap;
    K.register({ id: 'desk.next', scope: 'desk', keys: ['j'], label: 'Next decision', handler: function (e) { e.preventDefault(); move(1); } });
    K.register({ id: 'desk.prev', scope: 'desk', keys: ['k'], label: 'Previous decision', handler: function (e) { e.preventDefault(); move(-1); } });
    K.register({ id: 'desk.undo', scope: 'desk', keys: ['u'], label: 'Undo last answer', handler: function (e) { e.preventDefault(); undo(); } });
    K.register({ id: 'desk.snooze', scope: 'desk', keys: ['s'], label: 'Snooze decision', handler: function (e) { e.preventDefault(); var c = currentCard(); if (c) snooze(c); } });
    K.register({ id: 'desk.evidence', scope: 'desk', keys: ['o'], label: 'Open evidence', handler: function (e) { var c = currentCard(); var a = c && c.querySelector('.dc-evidence a'); if (a) { e.preventDefault(); a.click(); } } });
    ['1', '2', '3'].forEach(function (d, idx) {
      K.register({ id: 'desk.answer' + d, scope: 'desk', keys: [d], label: 'Answer option ' + d, handler: function (e) {
        var c = currentCard(); if (!c || c.getAttribute('data-state') !== 'open') return;
        var b = c.querySelectorAll('[data-answer]')[idx]; if (b) { e.preventDefault(); b.click(); }
      } });
    });
  }
  updateCount();
})();
