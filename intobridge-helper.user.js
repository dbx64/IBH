// ==UserScript==
// @name         IntoBridge Helper (IBH)
// @namespace    https://github.com/dbx64/IBH
// @version      0.5
// @description  Shows HCP, shape (S-H-D-C) and losers (LTC or NLTC, switchable) for your hand and for dummy at an IntoBridge table. Drag sideways to move, double-click to reset, Alt+H to hide.
// @author       dbx64
// @homepageURL  https://github.com/dbx64/IBH
// @supportURL   https://github.com/dbx64/IBH/issues
// @downloadURL  https://raw.githubusercontent.com/dbx64/IBH/main/intobridge-helper.user.js
// @updateURL    https://raw.githubusercontent.com/dbx64/IBH/main/intobridge-helper.user.js
// @match        https://play.intobridge.com/*
// @grant        none
// @run-at       document-idle
// @license      MIT
// ==/UserScript==


(function () {
  'use strict';

  const SUITS = ['S', 'H', 'D', 'C'];
  const COL = { S: '#9ecbff', H: '#ff8a8a', D: '#ffb86b', C: '#8fe3a0' };
  const HCP = { A: 4, K: 3, Q: 2, J: 1 };
  const CARD = /^([SHDC])(10|[2-9TJQKA])$/;
  // Hands other than yours. Dummy on the left/right is drawn by the site as a 'vertical-hand'.
  const OTHER_SEL =
    '[data-testid="top-seat"],[data-testid="left-seat"],[data-testid="right-seat"],[data-testid="vertical-hand"]';

  // ---- state (one deal) ---------------------------------------------------
  let mine = null, dummy = null, myKey = null, dummyKey = null, done = false;
  let visible = true;
  let method = 'LTC'; // 'LTC' or 'NLTC'
  try {
    if (localStorage.getItem('ibva-method') === 'NLTC') method = 'NLTC';
  } catch (e) {}

  function reset() {
    mine = dummy = myKey = dummyKey = null;
    done = false;
  }

  // ---- reading + maths ----------------------------------------------------
  function readCards(el) {
    const cards = [];
    el.querySelectorAll('[data-testid]').forEach((c) => {
      const m = CARD.exec(c.dataset.testid);
      if (m) cards.push({ suit: m[1], rank: m[2] === '10' ? 'T' : m[2] });
    });
    return cards;
  }

  const keyOf = (cards) => cards.map((c) => c.suit + c.rank).sort().join('');

  function analyse(cards) {
    const by = { S: [], H: [], D: [], C: [] };
    cards.forEach((c) => by[c.suit].push(c.rank));
    let hcp = 0, losers = 0, nltc = 0;
    const shape = {};
    SUITS.forEach((s) => {
      const r = by[s];
      shape[s] = r.length;
      r.forEach((x) => (hcp += HCP[x] || 0));
      const has = (x) => (r.includes(x) ? 1 : 0);
      // Standard losing trick count: top three cards per suit, Q not counted in a doubleton
      if (r.length === 1) losers += 1 - has('A');
      else if (r.length === 2) losers += 2 - has('A') - has('K');
      else if (r.length >= 3) losers += 3 - has('A') - has('K') - has('Q');
      // New Losing-Trick Count (Koelman): 1.5 for a missing Ace (suit of 1+ cards),
      // 1.0 for a missing King (2+ cards), 0.5 for a missing Queen (3+ cards); void = 0
      if (r.length >= 1 && !has('A')) nltc += 1.5;
      if (r.length >= 2 && !has('K')) nltc += 1;
      if (r.length >= 3 && !has('Q')) nltc += 0.5;
    });
    return { hcp, losers, nltc, shape };
  }

  // ---- scanning -----------------------------------------------------------
  function scan() {
    const seat = document.querySelector('[data-testid="bottom-seat"]');
    if (!/^\/table\//.test(location.pathname) || !seat) {
      reset(); // lobby or no table: nothing to show
      return render();
    }

    const mineCards = readCards(seat);
    const others = [...document.querySelectorAll(OTHER_SEL)]
      .map((el) => readCards(el))
      .filter((c) => c.length > 0);

    // A different complete hand in my seat = new deal
    if (mineCards.length === 13 && keyOf(mineCards) !== myKey) {
      reset();
      myKey = keyOf(mineCards);
      mine = analyse(mineCards);
    }

    // Deal over: more than one other hand visible (all hands revealed) or I have played every card
    if (others.length > 1 || (myKey && mineCards.length === 0)) done = true;

    if (done) {
      mine = dummy = null; // clear the display; stays cleared until a new deal arrives
    } else {
      if (!mine && mineCards.length > 0) mine = analyse(mineCards); // joined mid-deal
      if (others.length === 1) {
        const cards = others[0];
        if (cards.length === 13 && keyOf(cards) !== dummyKey) {
          dummyKey = keyOf(cards);
          dummy = analyse(cards);
        } else if (!dummy) {
          dummy = analyse(cards);
        }
      }
    }
    render();
  }

  // ---- panel --------------------------------------------------------------
  let panel, rightPx = 8, drag = null;
  try {
    const v = parseFloat(localStorage.getItem('ibva-right'));
    if (!isNaN(v)) rightPx = v;
  } catch (e) {}

  function ensurePanel() {
    if (panel && document.body.contains(panel)) return panel;
    panel = document.createElement('div');
    panel.id = 'ibva-panel';
    panel.title = 'Drag sideways to move · double-click to reset · Alt+H hides';
    panel.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-ibva-toggle]')) return; // the button is not a drag handle
      drag = { x: e.clientX, r: rightPx };
      panel.setPointerCapture(e.pointerId);
      panel.style.cursor = 'grabbing';
    });
    panel.addEventListener('pointermove', (e) => {
      if (!drag) return;
      rightPx = Math.max(0, Math.min(window.innerWidth - panel.offsetWidth, drag.r - (e.clientX - drag.x)));
      panel.style.right = rightPx + 'px';
    });
    const end = () => {
      if (!drag) return;
      drag = null;
      panel.style.cursor = 'grab';
      try { localStorage.setItem('ibva-right', String(rightPx)); } catch (e) {}
    };
    panel.addEventListener('pointerup', end);
    panel.addEventListener('pointercancel', end);
    panel.addEventListener('click', (e) => {
      if (!e.target.closest('[data-ibva-toggle]')) return;
      method = method === 'LTC' ? 'NLTC' : 'LTC';
      try { localStorage.setItem('ibva-method', method); } catch (err) {}
      render();
    });
    panel.addEventListener('dblclick', (e) => {
      if (e.target.closest('[data-ibva-toggle]')) return;
      rightPx = 8;
      panel.style.right = '8px';
      try { localStorage.setItem('ibva-right', '8'); } catch (e) {}
    });
    document.body.appendChild(panel);
    return panel;
  }

  const fmt = (n) => (n % 1 ? n.toFixed(1) : String(n));

  function toggle() {
    const on = 'background:#2e7d4f;color:#fff';
    const off = 'background:transparent;color:#9aa8a0';
    const pill = 'padding:3px 6px;border-radius:5px;text-align:center';
    return (
      '<div data-ibva-toggle role="button" title="Switch losing-trick method" ' +
      'style="display:flex;flex-direction:column;justify-content:center;gap:4px;padding:4px 6px;cursor:pointer;' +
      'background:rgba(15,22,18,.92);border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,.4);font-size:15px;font-weight:700">' +
      `<div style="${pill};${method === 'LTC' ? on : off}">LTC</div>` +
      `<div style="${pill};${method === 'NLTC' ? on : off}">NLTC</div></div>`
    );
  }

  function block(label, a) {
    // shape in suit order S-H-D-C, each digit in its suit colour
    const shape = SUITS.map((s) => `<span style="color:${COL[s]}">${a.shape[s]}</span>`).join('');
    return (
      '<div style="display:flex;flex-direction:column;justify-content:center;padding:4px 10px;' +
      'background:rgba(15,22,18,.92);border-radius:8px;box-shadow:0 2px 8px rgba(0,0,0,.4);line-height:1.15">' +
      `<div style="font-size:19px;white-space:nowrap"><b>${label}</b> ${a.hcp} HCP &middot; ${method === 'LTC' ? a.losers + ' L' : fmt(a.nltc) + ' NL'}</div>` +
      `<div style="font-size:30px;font-weight:700;letter-spacing:3px">${shape}</div></div>`
    );
  }

  function render() {
    ensurePanel();
    // Dummy to the left of you, you at the far right
    const html = (dummy ? block('Dummy', dummy) : '') + (mine ? block('You', mine) : '') + (dummy || mine ? toggle() : '');
    const h = document.querySelector('[data-testid="header"]');
    const top = h ? Math.round(h.getBoundingClientRect().bottom) + 2 : 56;
    Object.assign(panel.style, {
      position: 'fixed',
      top: top + 'px',
      right: rightPx + 'px',
      height: '72px',
      boxSizing: 'border-box',
      zIndex: '99999',
      display: html && visible ? 'flex' : 'none',
      flexDirection: 'row',
      gap: '6px',
      alignItems: 'stretch',
      fontFamily: 'system-ui,sans-serif',
      color: '#fff',
      cursor: drag ? 'grabbing' : 'grab',
      userSelect: 'none',
      touchAction: 'none',
    });
    if (panel.dataset.html !== html) {
      panel.innerHTML = html;
      panel.dataset.html = html;
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'h') {
      visible = !visible;
      render();
    }
  });

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  }).observe(document.body, { childList: true, subtree: true });

  scan();
})();
