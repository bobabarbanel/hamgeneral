(function () {
  'use strict';

  var STORAGE_PROGRESS = 'hamGeneralFlashcards.progress.v1';
  var STORAGE_PREFS = 'hamGeneralFlashcards.prefs.v1';
  var FIGURE_SRC = 'assets/figure-g7-1.png';

  var ALL_QUESTIONS = [];
  var progress = {};   // id -> true (done). absent/false = pending.
  var prefs = { subelement: 'all', mode: 'pending' };

  var deck = [];        // current filtered + shuffled array of question objects
  var pos = 0;
  var revealed = false; // has the current card's answer been revealed by a click?

  // ---- DOM refs -----------------------------------------------------------
  var $ = function (id) { return document.getElementById(id); };
  var els = {
    statDone: $('stat-done'),
    statPending: $('stat-pending'),
    statTotal: $('stat-total'),
    progressBar: $('progress-bar'),
    progressBarFill: $('progress-bar-fill'),
    subelementFilter: $('subelement-filter'),
    segmented: document.querySelectorAll('.segmented-option'),
    btnShuffle: $('btn-shuffle'),
    btnReset: $('btn-reset'),
    deckPosition: $('deck-position'),
    deckIdBadge: $('deck-id-badge'),
    card: $('card'),
    frontId: $('front-id'),
    frontSubelement: $('front-subelement'),
    frontQuestion: $('front-question'),
    frontFigure: $('front-figure'),
    frontChoices: $('front-choices'),
    answerRef: $('answer-ref'),
    btnMarkDone: $('btn-mark-done'),
    btnMarkPending: $('btn-mark-pending'),
    btnSkipPrev: $('btn-skip-prev'),
    btnSkipNext: $('btn-skip-next'),
    deckArea: document.querySelector('.deck-area'),
    controls: document.querySelector('.controls'),
    emptyState: $('empty-state'),
    emptyTitle: $('empty-title'),
    emptyBody: $('empty-body'),
    btnEmptyAll: $('btn-empty-all'),
    btnEmptyReset: $('btn-empty-reset'),
    liveRegion: $('live-region'),
  };

  // ---- Storage -------------------------------------------------------------

  function loadProgress() {
    try {
      var raw = localStorage.getItem(STORAGE_PROGRESS);
      progress = raw ? JSON.parse(raw) : {};
    } catch (e) { progress = {}; }
  }

  function saveProgress() {
    try { localStorage.setItem(STORAGE_PROGRESS, JSON.stringify(progress)); } catch (e) {}
  }

  function loadPrefs() {
    try {
      var raw = localStorage.getItem(STORAGE_PREFS);
      if (raw) prefs = Object.assign(prefs, JSON.parse(raw));
    } catch (e) {}
  }

  function savePrefs() {
    try { localStorage.setItem(STORAGE_PREFS, JSON.stringify(prefs)); } catch (e) {}
  }

  // ---- Data ------------------------------------------------------------

  function subelementOf(id) { return id.slice(0, 2); }

  function needsFigure(q) { return /figure g7-1/i.test(q.question); }

  function announce(msg) { if (els.liveRegion) els.liveRegion.textContent = msg; }

  function shuffle(arr) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(Math.random() * (i + 1));
      var tmp = arr[i]; arr[i] = arr[j]; arr[j] = tmp;
    }
    return arr;
  }

  // ---- Stats -------------------------------------------------------------

  function updateStats() {
    var total = ALL_QUESTIONS.length;
    var done = 0;
    for (var i = 0; i < ALL_QUESTIONS.length; i++) {
      if (progress[ALL_QUESTIONS[i].id]) done++;
    }
    var pending = total - done;
    els.statDone.textContent = done;
    els.statPending.textContent = pending;
    els.statTotal.textContent = total;
    var pct = total ? Math.round((done / total) * 100) : 0;
    els.progressBarFill.style.width = pct + '%';
    els.progressBar.setAttribute('aria-valuenow', String(done));
    els.progressBar.setAttribute('aria-valuemax', String(total));
  }

  // ---- Deck building -------------------------------------------------------

  function buildDeck(preserveOrder) {
    var pool = ALL_QUESTIONS.filter(function (q) {
      if (prefs.subelement !== 'all' && subelementOf(q.id) !== prefs.subelement) return false;
      if (prefs.mode === 'pending' && progress[q.id]) return false;
      return true;
    });
    if (!preserveOrder) shuffle(pool);
    deck = pool;
    pos = 0;
    revealed = false;
  }

  // ---- Rendering -------------------------------------------------------

  function renderCard() {
    var empty = deck.length === 0;
    els.emptyState.hidden = !empty;
    els.deckArea.hidden = empty;

    if (empty) {
      if (prefs.mode === 'pending') {
        els.emptyTitle.textContent = 'All caught up';
        els.emptyBody.textContent = 'Every card in this deck is marked done. Switch to "All questions" to review, or reset progress to start over.';
        els.btnEmptyAll.hidden = false;
      } else {
        els.emptyTitle.textContent = 'No questions in this subelement';
        els.emptyBody.textContent = 'Try choosing a different subelement filter.';
        els.btnEmptyAll.hidden = true;
      }
      return;
    }

    if (pos >= deck.length) pos = 0;
    var q = deck[pos];
    var sub = window.SUBELEMENTS[subelementOf(q.id)] || '';

    els.deckPosition.textContent = 'Card ' + (pos + 1) + ' of ' + deck.length;
    els.deckIdBadge.textContent = q.id;

    els.frontId.textContent = q.id;
    els.frontSubelement.textContent = sub;
    els.frontQuestion.textContent = q.question;
    if (needsFigure(q)) {
      els.frontFigure.src = FIGURE_SRC;
      els.frontFigure.hidden = false;
    } else {
      els.frontFigure.hidden = true;
    }

    els.frontChoices.innerHTML = '';
    ['A', 'B', 'C', 'D'].forEach(function (letter) {
      if (!q.choices[letter]) return;
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'choice';
      btn.setAttribute('data-letter', letter);
      var letterSpan = document.createElement('span');
      letterSpan.className = 'choice-letter';
      letterSpan.textContent = letter + '.';
      var textSpan = document.createElement('span');
      textSpan.textContent = q.choices[letter];
      btn.appendChild(letterSpan);
      btn.appendChild(textSpan);
      btn.addEventListener('click', function () { selectChoice(letter); });
      els.frontChoices.appendChild(btn);
    });

    els.answerRef.textContent = q.reference ? '47 CFR §' + q.reference : '';
    els.answerRef.hidden = true;
    revealed = false;
  }

  function selectChoice(letter) {
    if (revealed || !deck.length) return;
    revealed = true;
    var q = deck[pos];
    var buttons = els.frontChoices.querySelectorAll('.choice');
    buttons.forEach(function (btn) {
      var btnLetter = btn.getAttribute('data-letter');
      btn.disabled = true;
      if (btnLetter === q.answer) {
        btn.classList.add('is-correct');
      } else if (btnLetter === letter) {
        btn.classList.add('is-incorrect');
      } else {
        btn.classList.add('is-dimmed');
      }
    });
    if (q.reference) els.answerRef.hidden = false;
    announce((letter === q.answer ? 'Correct. ' : 'Incorrect. ') + 'The answer is ' + q.answer + '.');
  }

  // ---- Actions -------------------------------------------------------

  function advance(delta) {
    if (!deck.length) return;
    pos = (pos + delta + deck.length) % deck.length;
    renderCard();
  }

  function markCurrent(status) {
    if (!deck.length) return;
    var q = deck[pos];
    if (status === 'done') progress[q.id] = true;
    else delete progress[q.id];
    saveProgress();
    updateStats();
    announce((status === 'done' ? 'Marked done: ' : 'Marked still learning: ') + q.id);

    if (prefs.mode === 'pending' && status === 'done') {
      deck.splice(pos, 1);
      if (pos >= deck.length) pos = 0;
      renderCard();
    } else {
      advance(1);
    }
  }

  function shuffleDeck() {
    shuffle(deck);
    pos = 0;
    renderCard();
    announce('Deck shuffled');
  }

  function resetProgress() {
    var ok = window.confirm('Reset all study progress? Every card will be marked pending again.');
    if (!ok) return;
    progress = {};
    saveProgress();
    updateStats();
    buildDeck();
    renderCard();
    announce('Progress reset');
  }

  function setMode(mode) {
    prefs.mode = mode;
    savePrefs();
    els.segmented.forEach(function (btn) {
      var active = btn.getAttribute('data-mode') === mode;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-checked', String(active));
    });
    buildDeck();
    renderCard();
  }

  function setSubelement(value) {
    prefs.subelement = value;
    savePrefs();
    buildDeck();
    renderCard();
  }

  // ---- Filter options -------------------------------------------------------

  function populateSubelementFilter() {
    var counts = {};
    ALL_QUESTIONS.forEach(function (q) {
      var s = subelementOf(q.id);
      counts[s] = (counts[s] || 0) + 1;
    });
    var keys = Object.keys(window.SUBELEMENTS).filter(function (k) { return counts[k]; });
    keys.sort();
    keys.forEach(function (key) {
      var opt = document.createElement('option');
      opt.value = key;
      opt.textContent = key + ' \u00b7 ' + window.SUBELEMENTS[key] + ' (' + counts[key] + ')';
      els.subelementFilter.appendChild(opt);
    });
    els.subelementFilter.value = prefs.subelement;
  }

  // ---- Theme -------------------------------------------------------

  function initTheme() {
    var toggle = document.querySelector('[data-theme-toggle]');
    var root = document.documentElement;
    var current = window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    root.setAttribute('data-theme', current);
    setToggleIcon(toggle, current);
    toggle.addEventListener('click', function () {
      current = current === 'dark' ? 'light' : 'dark';
      root.setAttribute('data-theme', current);
      setToggleIcon(toggle, current);
    });
  }

  function setToggleIcon(toggle, mode) {
    toggle.setAttribute('aria-label', 'Switch to ' + (mode === 'dark' ? 'light' : 'dark') + ' mode');
    toggle.innerHTML = mode === 'dark'
      ? '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="5"/><path d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/></svg>'
      : '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>';
  }

  // ---- Events -------------------------------------------------------

  function bindEvents() {
    els.btnMarkDone.addEventListener('click', function () { markCurrent('done'); });
    els.btnMarkPending.addEventListener('click', function () { markCurrent('pending'); });
    els.btnSkipNext.addEventListener('click', function () { advance(1); });
    els.btnSkipPrev.addEventListener('click', function () { advance(-1); });
    els.btnShuffle.addEventListener('click', shuffleDeck);
    els.btnReset.addEventListener('click', resetProgress);
    els.btnEmptyReset.addEventListener('click', resetProgress);
    els.btnEmptyAll.addEventListener('click', function () { setMode('all'); });

    els.subelementFilter.addEventListener('change', function (e) { setSubelement(e.target.value); });

    els.segmented.forEach(function (btn) {
      btn.addEventListener('click', function () { setMode(btn.getAttribute('data-mode')); });
    });

    document.addEventListener('keydown', function (e) {
      var tag = (document.activeElement && document.activeElement.tagName) || '';
      if (tag === 'SELECT' || tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.key === 'ArrowRight') { advance(1); }
      else if (e.key === 'ArrowLeft') { advance(-1); }
      else if (e.key === 'd' || e.key === 'D') { markCurrent('done'); }
      else if (e.key === 'p' || e.key === 'P') { markCurrent('pending'); }
    });
  }

  // ---- Init -------------------------------------------------------

  function init() {
    initTheme();
    loadProgress();
    loadPrefs();

    try {
      ALL_QUESTIONS = window.QUESTIONS || [];
      populateSubelementFilter();
      setMode(prefs.mode); // also builds deck + renders
      var activeBtn = document.querySelector('.segmented-option[data-mode="' + prefs.mode + '"]');
      if (activeBtn) {
        els.segmented.forEach(function (b) { b.classList.remove('is-active'); b.setAttribute('aria-checked', 'false'); });
        activeBtn.classList.add('is-active');
        activeBtn.setAttribute('aria-checked', 'true');
      }
      updateStats();
      bindEvents();
    } catch (err) {
      els.frontQuestion.textContent = 'Could not load the question data. ' + err.message;
    }
  }

  document.addEventListener('DOMContentLoaded', init);
})();
