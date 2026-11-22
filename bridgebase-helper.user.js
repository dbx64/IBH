// ==UserScript==
// @name         IBH for BBO (IntoBridge Helper family)
// @namespace    https://github.com/dbx64/IBH
// @version      0.5
// @description  Shows HCP, shape (S-H-D-C) and losers (LTC or NLTC, switchable) for your hand and for dummy at a Bridge Base Online table. Drag to move, double-click to reset, Alt+H to hide.
// @author       dbx64
// @homepageURL  https://github.com/dbx64/IBH
// @supportURL   https://github.com/dbx64/IBH/issues
// @downloadURL  https://raw.githubusercontent.com/dbx64/IBH/main/bridgebase-helper.user.js
// @updateURL    https://raw.githubusercontent.com/dbx64/IBH/main/bridgebase-helper.user.js
// @match        https://www.bridgebase.com/v3/*
// @grant        none
// @run-at       document-idle
// @license      MIT
// ==/UserScript==

(function () {
  'use strict';

  const SUITS = ['S', 'H', 'D', 'C'];
  const SYM = { '♠': 'S', '♥': 'H', '♦': 'D', '♣': 'C' };
  const COL = { S: '#9ecbff', H: '#ff8a8a', D: '#ffb86b', C: '#8fe3a0' };
  const HCP = { A: 4, K: 3, Q: 2, J: 1 };
  const CARD = /^(10|[2-9TJQKA])([♠♥♦♣])/;

  // ---- state (one deal) ---------------------------------------------------
  let mine = null, dummy = null, myKey = null, dummyKey = null, done = false;
  let visible = true;
  let absentTimer = null;
  let method = 'LTC';
  let lastDebug = null;
  try {
    if (localStorage.getItem('ibh-method') === 'NLTC') method = 'NLTC';
  } catch (e) {}

  function reset() {
    mine = dummy = myKey = dummyKey = null;
    done = false;
  }

  const keyOf = (cards) => cards.map((c) => c.suit + c.rank).sort().join('');

  // ---- maths (same as the IntoBridge version) -----------------------------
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
      if (r.length === 1) losers += 1 - has('A');
      else if (r.length === 2) losers += 2 - has('A') - has('K');
      else if (r.length >= 3) losers += 3 - has('A') - has('K') - has('Q');
      if (r.length >= 1 && !has('A')) nltc += 1.5;
      if (r.length >= 2 && !has('K')) nltc += 1;
      if (r.length >= 3 && !has('Q')) nltc += 0.5;
    });
    return { hcp, losers, nltc, shape };
  }

  // ---- working out whose hand a card belongs to ---------------------------
  // BBO keeps every card of the table in one flat list, so the owner is
  // derived from the position on screen. Your own seat is always at the bottom.
  //   cards: [{suit, rank, cx, cy, trick}]   bars: [{cx, cy}] (the four name bars)
  // Returns { own: [...], others: [...] }  (cards in the middle = current trick are ignored)
  function classify(cards, bars) {
    const hand = cards.filter((c) => !c.trick);
    if (!bars.length) return { own: [], others: hand };
    const ownBar = bars.reduce((a, b) => (b.cy > a.cy ? b : a));
    const own = [], others = [];
    hand.forEach((c) => (Math.abs(c.cy - ownBar.cy) <= 115 ? own : others).push(c));
    return { own, others };
  }

  // ---- reading the page ---------------------------------------------------
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  function readTable() {
    const surf = document.querySelector('.cardSurfaceClass');
    if (!surf || !shown(surf)) return null;
    const cards = [];
    surf.querySelectorAll('.cardClass').forEach((c) => {
      const inner = c.firstElementChild;
      if (!inner || !/backgroundFront/.test(inner.className) || !shown(c)) return;
      const m = CARD.exec(c.innerText.replace(/\s+/g, ''));
      if (!m) return;
      const r = c.getBoundingClientRect();
      const style = c.getAttribute('style') || '';
      cards.push({
        suit: SYM[m[2]],
        rank: m[1] === '10' ? 'T' : m[1],
        cx: r.left + r.width / 2,
        cy: r.top + r.height / 2,
        // a card that is moving to / sitting in the middle of the table is animated by opacity only
        trick: /opacity/.test(style) && !/left/.test(style),
      });
    });
    const bars = [];
    document.querySelectorAll('.nameBarDivClass').forEach((b) => {
      if (!shown(b)) return;
      const r = b.getBoundingClientRect();
      bars.push({ cx: r.left + r.width / 2, cy: r.top + r.height / 2 });
    });
    return { cards, bars };
  }

  function scan() {
    const t = readTable();
    if (!t) {
      // The page rebuilds the table when you switch layouts: keep the state for a few seconds
      if (!absentTimer) {
        absentTimer = setTimeout(() => {
          absentTimer = null;
          if (!readTable()) {
            reset();
            render();
          }
        }, 4000);
      }
      return render();
    }
    if (absentTimer) {
      clearTimeout(absentTimer);
      absentTimer = null;
    }
    const { own, others } = classify(t.cards, t.bars);
    lastDebug = { faceUp: t.cards.length, trick: t.cards.filter((c) => c.trick).length, bars: t.bars.length, own: keyOf(own), others: keyOf(others) };

    if (own.length === 13 && keyOf(own) !== myKey) {
      reset();
      myKey = keyOf(own);
      mine = analyse(own);
    }
    // Deal over: far more face-up cards than dummy plus a trick can explain, or I have played every card.
    // (A card that is still moving into the trick can briefly look like part of dummy, so the limit is generous.)
    if (others.length > 17 || (myKey && own.length === 0)) done = true;

    if (done) {
      mine = dummy = null;
    } else {
      // seen from the start = complete hand; joined mid-deal = only the cards left, marked with *
      if (!mine && own.length > 0) {
        mine = analyse(own);
        mine.partial = own.length < 13;
      }
      if (others.length === 13 && keyOf(others) !== dummyKey) {
        dummyKey = keyOf(others);
        dummy = analyse(others);
      } else if (!dummy && others.length > 0 && others.length < 13) {
        dummy = analyse(others);
        dummy.partial = true;
      }
    }
    render();
  }

  // ---- panel --------------------------------------------------------------
  let panel, dx = 0, dy = 0, drag = null, lastClaim = null, K = 1; // K = size factor, grows with the table
  let curMode = null, offs = {};
  try {
    offs = JSON.parse(localStorage.getItem('ibh-offs') || '{}') || {};
  } catch (e) {}

  // each layout remembers its own dragged position
  function useMode(mode) {
    if (curMode === mode) return;
    curMode = mode;
    const o = offs[mode] || [0, 0];
    dx = o[0];
    dy = o[1];
  }

  const save = () => {
    if (!curMode) return;
    offs[curMode] = [dx, dy];
    try {
      localStorage.setItem('ibh-offs', JSON.stringify(offs));
    } catch (e) {}
  };

  function ensurePanel() {
    if (panel && document.body.contains(panel)) return panel;
    panel = document.createElement('div');
    panel.id = 'ibh-bbo-panel';
    panel.title = 'Drag to move · double-click to reset · Alt+H hides';
    panel.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-ibh-toggle]')) return;
      drag = { x: e.clientX, y: e.clientY, dx, dy };
      panel.setPointerCapture(e.pointerId);
    });
    panel.addEventListener('pointermove', (e) => {
      if (!drag) return;
      dx = drag.dx + (e.clientX - drag.x);
      dy = drag.dy + (e.clientY - drag.y);
      render();
    });
    const end = () => {
      if (!drag) return;
      drag = null;
      save();
    };
    panel.addEventListener('pointerup', end);
    panel.addEventListener('pointercancel', end);
    panel.addEventListener('click', (e) => {
      if (!e.target.closest('[data-ibh-toggle]')) return;
      method = method === 'LTC' ? 'NLTC' : 'LTC';
      try { localStorage.setItem('ibh-method', method); } catch (err) {}
      render();
    });
    panel.addEventListener('dblclick', (e) => {
      if (e.target.closest('[data-ibh-toggle]')) return;
      dx = dy = 0;
      save();
      render();
    });
    document.body.appendChild(panel);
    return panel;
  }

  const fmt = (n) => (n % 1 ? n.toFixed(1) : String(n));
  const BOX = 'background:rgba(15,22,18,.92);border-radius:7px;box-shadow:0 2px 8px rgba(0,0,0,.4);';

  function toggle() {
    const on = 'background:#2e7d4f;color:#fff';
    const off = 'background:transparent;color:#9aa8a0';
    const pill = `padding:1px ${Math.round(5 * K)}px;border-radius:4px;text-align:center`;
    return (
      '<div data-ibh-toggle role="button" title="Switch losing-trick method" ' +
      `style="${BOX}display:flex;flex-direction:column;justify-content:center;gap:2px;padding:3px 4px;cursor:pointer;font-size:${Math.round(12 * K)}px;font-weight:700">` +
      `<div style="${pill};${method === 'LTC' ? on : off}">LTC</div>` +
      `<div style="${pill};${method === 'NLTC' ? on : off}">NLTC</div></div>`
    );
  }

  function block(label, a) {
    const shape = SUITS.map((s) => `<span style="color:${COL[s]}">${a.shape[s]}</span>`).join('');
    return (
      `<div style="${BOX}display:flex;flex-direction:column;justify-content:center;padding:2px ${Math.round(8 * K)}px;line-height:1.1">` +
      `<div style="font-size:${Math.round(13 * K)}px;white-space:nowrap"><b>${label}${a.partial ? '*' : ''}</b> ${a.hcp}&middot;${method === 'LTC' ? a.losers + 'L' : fmt(a.nltc) + 'NL'}</div>` +
      `<div style="font-size:${Math.round(22 * K)}px;font-weight:700;letter-spacing:2px">${shape}</div></div>`
    );
  }

  function render() {
    ensurePanel();
    const claim = document.querySelector('.claimButtonClass');
    const more = document.querySelector('.moreClass');
    const surf = document.querySelector('.cardSurfaceClass');
    let c = null, mode = panel.dataset.mode || 'toolbar', sw = 600, s = null;
    if (!surf || !shown(surf)) {
      panel.style.display = 'none'; // table is being rebuilt (or we are in the lobby)
      return;
    }
    {
      s = surf.getBoundingClientRect();
      sw = s.width;
      // a remembered Claim position only counts while the table has the same size and place
      if (lastClaim && (Math.abs(lastClaim.sw - s.width) > 15 || Math.abs(lastClaim.sl - s.left) > 15 || Math.abs(lastClaim.st - s.top) > 15)) lastClaim = null;
      if (claim && shown(claim)) {
        const r = claim.getBoundingClientRect();
        c = lastClaim = { left: r.left, top: r.top, sw: s.width, sl: s.left, st: s.top };
      } else if (lastClaim) {
        c = lastClaim; // Claim is hidden during the auction: use where it was last seen
      } else if (more && shown(more)) {
        // estimate from the menu button next to it
        const m = more.getBoundingClientRect();
        c = m.left < s.left + 40 ? { left: m.left, top: s.bottom - 90 } : { left: m.left - 109, top: m.top };
      }
      // Claim in the left column = full-screen layout (boxes above it); in the top toolbar = split/wide layout (boxes left of it)
      if (c) mode = c.left < s.left + 40 ? 'column' : 'toolbar';
    }
    panel.dataset.mode = mode;
    useMode(mode);
    K = Math.max(1, Math.min(1.8, sw / 620));
    if (mode === 'column') K = Math.max(1.5, Math.min(K, 1.6)); // the left column is narrow but tall: larger text, capped to fit

    const html = (dummy ? block('Dummy', dummy) : '') + (mine ? block('You', mine) : '') + (dummy || mine ? toggle() : '');
    if (panel.dataset.html !== html) {
      panel.innerHTML = html;
      panel.dataset.html = html;
    }
    // lay out first so the real size can be measured for placement
    panel.style.display = html && visible ? 'flex' : 'none';
    panel.style.flexDirection = mode === 'column' ? 'column' : 'row';
    let left = 8, top = 90;
    if (c) {
      if (mode === 'column') {
        left = c.left;
        top = c.top - panel.offsetHeight - 8;
      } else {
        left = Math.max(0, c.left - panel.offsetWidth - 6);
        top = c.top;
      }
    }
    Object.assign(panel.style, {
      position: 'fixed',
      left: left + dx + 'px',
      top: top + dy + 'px',
      boxSizing: 'border-box',
      zIndex: '99999',
      display: html && visible ? 'flex' : 'none',
      flexDirection: mode === 'column' ? 'column' : 'row',
      gap: '4px',
      alignItems: 'stretch',
      fontFamily: 'system-ui,sans-serif',
      color: '#fff',
      cursor: drag ? 'grabbing' : 'grab',
      userSelect: 'none',
      touchAction: 'none',
    });
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'h') {
      visible = !visible;
      render();
    }
  });

  // for troubleshooting: type  IBH_debug()  in the browser console
  window.IBH_debug = () => ({ version: "0.5", mine, dummy, done, last: lastDebug, mode: panel && panel.dataset.mode });
  window.__IBH_BBO = { analyse, classify };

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
