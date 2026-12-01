// ==UserScript==
// @name         IBH for BBO (IntoBridge Helper family)
// @namespace    https://github.com/dbx64/IBH
// @version      0.7
// @description  Shows HCP, shape (S-H-D-C) and losers (LTC or NLTC, switchable) for your hand and for dummy at a Bridge Base Online table, inside the grey name bars. Drag to move, double-click to reset, Alt+H to hide.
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

  const VERSION = '0.7';
  const SUITS = ['S', 'H', 'D', 'C'];
  const SYM = { '♠': 'S', '♥': 'H', '♦': 'D', '♣': 'C' };
  const COL = { S: '#9ecbff', H: '#ff8a8a', D: '#ffb86b', C: '#8fe3a0' };
  const HCP = { A: 4, K: 3, Q: 2, J: 1 };
  const CARD = /^(10|[2-9TJQKA])([♠♥♦♣])/;
  const SETTLE_MS = 1100; // after the table changes size/place, cards are still gliding: do not trust them yet
  const DONE_MS = 800;    // "deal over" must hold this long before it sticks
  const STABLE_MS = 450;  // the face-up cards of dummy must stay the same this long before they are read

  // ---- state (one deal) ---------------------------------------------------
  let mine = null, dummy = null, myKey = null, dummyKey = null, dummySeat = null, done = false;
  let doneSince = null, lastSig = null, settleUntil = 0, seenKey = null, seenSince = 0;
  let visible = true;
  let absentTimer = null;
  let method = 'LTC';
  let lastDebug = null;
  try {
    if (localStorage.getItem('ibh-method') === 'NLTC') method = 'NLTC';
  } catch (e) {}

  function reset() {
    mine = dummy = myKey = dummyKey = dummySeat = null;
    done = false;
    doneSince = null;
    seenKey = null;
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
  //   cards: [{suit, rank, cx, cy, h, trick}]   bars: [{cx, cy, ...}] (the name bars)
  // Returns { own: [...], others: [...] }  (cards in the middle = current trick are ignored)
  // The distance limit follows the card size, so it keeps working when the table is scaled.
  function classify(cards, bars) {
    const hand = cards.filter((c) => !c.trick);
    if (!bars.length) return { own: [], others: hand };
    const ownBar = bars.reduce((a, b) => (b.cy > a.cy ? b : a));
    const own = [], others = [];
    hand.forEach((c) => {
      const lim = c.h ? c.h * 1.2 : 115;
      (Math.abs(c.cy - ownBar.cy) <= lim ? own : others).push(c);
    });
    return { own, others };
  }

  // Which seat the dummy is in, seen from the bottom: straight across, or to my left / right
  function seatOf(cards, ownBar, surf) {
    if (!cards.length || !ownBar || !surf) return null;
    const l = Math.min(...cards.map((c) => c.l));
    const r = Math.max(...cards.map((c) => c.r));
    const d = (l + r) / 2 - ownBar.cx;
    if (Math.abs(d) < 0.15 * surf.width) return 'across';
    return d < 0 ? 'left' : 'right';
  }

  // ---- reading the page ---------------------------------------------------
  const shown = (el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };

  function rectOf(el) {
    const r = el.getBoundingClientRect();
    return {
      left: r.left, top: r.top, width: r.width, height: r.height,
      right: r.left + r.width, bottom: r.top + r.height,
      cx: r.left + r.width / 2, cy: r.top + r.height / 2,
    };
  }

  // the biggest visible card surface (a side panel could bring a second, smaller one)
  function bigSurface() {
    let best = null, area = 0;
    document.querySelectorAll('.cardSurfaceClass').forEach((s) => {
      if (!shown(s)) return;
      const r = s.getBoundingClientRect();
      if (r.width * r.height > area) {
        best = s;
        area = r.width * r.height;
      }
    });
    return best;
  }

  // Only the name bars of the main table count. The History pane draws its own little deal
  // diagram with name bars of its own, and those must never be taken for the table's seats.
  function readBars(surf) {
    const all = [];
    document.querySelectorAll('.nameBarDivClass').forEach((b) => {
      if (!shown(b)) return;
      const r = rectOf(b);
      r.el = b;
      all.push(r);
    });
    if (!surf) return all;
    const inside = all.filter((b) => surf.contains(b.el));
    if (inside.length >= 3) return inside;
    const s = rectOf(surf), tol = 40;
    const near = all.filter((b) => b.cx >= s.left - tol && b.cx <= s.right + tol && b.cy >= s.top - tol && b.cy <= s.bottom + tol);
    return near.length ? near : all;
  }

  const lowest = (bars) => (bars.length ? bars.reduce((a, b) => (b.cy > a.cy ? b : a)) : null);

  function readTable() {
    const surf = bigSurface();
    if (!surf) return null;
    const cards = [];
    const sr = rectOf(surf);
    surf.querySelectorAll('.cardClass').forEach((c) => {
      const inner = c.firstElementChild;
      if (!inner || !/backgroundFront/.test(inner.className) || !shown(c)) return;
      const m = CARD.exec(c.innerText.replace(/\s+/g, ''));
      if (!m) return;
      const r = c.getBoundingClientRect();
      const style = c.getAttribute('style') || '';
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
      // the middle of the table is where the trick is played; a hand never sits there
      const middle = Math.abs(cx - sr.cx) < 0.2 * sr.width && Math.abs(cy - sr.cy) < 0.25 * sr.height;
      cards.push({
        suit: SYM[m[2]],
        rank: m[1] === '10' ? 'T' : m[1],
        cx,
        cy,
        l: r.left,
        r: r.left + r.width,
        h: r.height,
        // a card that is moving to / sitting in the middle of the table is animated by opacity only
        trick: (/opacity/.test(style) && !/left/.test(style)) || middle,
      });
    });
    return { cards, bars: readBars(surf), surf: sr };
  }

  const sigOf = (s, b) => {
    const q = (n) => Math.round(n / 3);
    const f = (r) => (r ? [r.left, r.top, r.width, r.height].map(q).join(',') : '-');
    return f(s) + '|' + f(b);
  };

  function scan() {
    const t = readTable();
    if (!t) {
      // The page rebuilds the table when you switch layouts: keep the state for a few seconds
      if (!absentTimer) {
        absentTimer = setTimeout(() => {
          absentTimer = null;
          if (!readTable()) {
            reset();
            lastSig = null;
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
    const now = Date.now();
    const ownBar = lowest(t.bars);
    // Table resized or moved (side panel, split screen, window): cards glide to new places for a moment.
    // While they do, positions say nothing about whose card is whose, so keep what we know.
    const sig = sigOf(t.surf, ownBar);
    if (lastSig && sig !== lastSig) settleUntil = now + SETTLE_MS;
    lastSig = sig;

    const { own, others } = classify(t.cards, t.bars);
    const settling = now < settleUntil;
    lastDebug = { faceUp: t.cards.length, trick: t.cards.filter((c) => c.trick).length, bars: t.bars.length, own: keyOf(own), others: keyOf(others), settling };
    if (settling) return render();

    if (own.length === 13 && keyOf(own) !== myKey) {
      reset();
      myKey = keyOf(own);
      mine = analyse(own);
    }
    // Deal over: far more face-up cards than dummy plus a trick can explain, or I have played every card.
    // (A card that is still moving into the trick can briefly look like part of dummy, so the limit is generous.)
    // It only counts when it keeps being true for a little while.
    if (others.length > 17 || (myKey && own.length === 0)) {
      if (doneSince === null) doneSince = now;
      if (now - doneSince >= DONE_MS) done = true;
    } else {
      doneSince = null;
    }

    // When the deal is over the numbers stay on screen; the next deal (13 new cards of yours) clears them.
    if (!done) {
      // seen from the start = complete hand; joined mid-deal = only the cards left, marked with *
      if (!mine && own.length > 0) {
        mine = analyse(own);
        mine.partial = own.length < 13;
      }
      // Dummy: read the face-up cards of the other hands only once they have stayed the same for a moment
      // (a card on its way into the trick must not count), and once all 13 have been read they stay fixed.
      const ok = keyOf(others);
      if (ok !== seenKey) {
        seenKey = ok;
        seenSince = now;
      }
      if (others.length > 0 && now - seenSince >= STABLE_MS) {
        if (others.length === 13 && (!dummy || dummy.partial)) {
          dummyKey = ok;
          dummy = analyse(others);
          dummySeat = seatOf(others, ownBar, t.surf);
        } else if (!dummy && others.length < 13) {
          dummy = analyse(others);
          dummy.partial = true;
          dummySeat = seatOf(others, ownBar, t.surf);
        }
      }
    }
    render();
  }

  // ---- panels -------------------------------------------------------------
  // "own"   : your hand + the LTC/NLTC switch, inside your own grey bar
  // "dummy" : dummy in its own grey bar when it is across the table (you are declarer),
  //           or a small stripe under the bar when it sits to your left / right (you defend)
  const panels = {};
  let drag = null;
  let offs = {};
  try {
    offs = JSON.parse(localStorage.getItem('ibh-offs2') || '{}') || {};
  } catch (e) {}

  const offKey = (el) => el.dataset.name + ':' + (el.dataset.slot || '');
  const offOf = (el) => offs[offKey(el)] || [0, 0];
  const saveOffs = () => {
    try {
      localStorage.setItem('ibh-offs2', JSON.stringify(offs));
    } catch (e) {}
  };

  function ensure(name) {
    if (panels[name] && document.body.contains(panels[name])) return panels[name];
    const el = document.createElement('div');
    el.id = name === 'own' ? 'ibh-bbo-panel' : 'ibh-bbo-dummy';
    el.dataset.name = name;
    el.title = 'Drag to move · double-click to reset · Alt+H hides';
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('[data-ibh-toggle]')) return;
      const o = offOf(el);
      drag = { el, x: e.clientX, y: e.clientY, ox: o[0], oy: o[1] };
      el.setPointerCapture(e.pointerId);
    });
    el.addEventListener('pointermove', (e) => {
      if (!drag || drag.el !== el) return;
      offs[offKey(el)] = [drag.ox + (e.clientX - drag.x), drag.oy + (e.clientY - drag.y)];
      render();
    });
    const end = () => {
      if (!drag || drag.el !== el) return;
      drag = null;
      saveOffs();
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('click', (e) => {
      if (!e.target.closest('[data-ibh-toggle]')) return;
      method = method === 'LTC' ? 'NLTC' : 'LTC';
      try { localStorage.setItem('ibh-method', method); } catch (err) {}
      render();
    });
    el.addEventListener('dblclick', (e) => {
      if (e.target.closest('[data-ibh-toggle]')) return;
      offs[offKey(el)] = [0, 0];
      saveOffs();
      render();
    });
    document.body.appendChild(el);
    panels[name] = el;
    return el;
  }

  const fmt = (n) => (n % 1 ? n.toFixed(1) : String(n));
  const BOX = 'background:rgba(15,22,18,.92);border-radius:6px;box-shadow:0 1px 5px rgba(0,0,0,.4);';
  const fs = (H, k) => Math.max(9, Math.round(H * k)); // font size from the bar height H

  function toggle(H) {
    const on = 'background:#2e7d4f;color:#fff';
    const off = 'background:transparent;color:#9aa8a0';
    const pill = `padding:1px ${fs(H, 0.12)}px;border-radius:4px;text-align:center;line-height:1.2`;
    return (
      '<div data-ibh-toggle role="button" title="Switch losing-trick method" ' +
      `style="${BOX}display:flex;flex-direction:column;justify-content:center;gap:1px;padding:2px 3px;cursor:pointer;font-size:${fs(H, 0.22)}px;font-weight:700">` +
      `<div style="${pill};${method === 'LTC' ? on : off}">LTC</div>` +
      `<div style="${pill};${method === 'NLTC' ? on : off}">NLTC</div></div>`
    );
  }

  // one line: [label] HCP·losers  shape      (the label is left out for your own hand, it sits in your bar)
  function block(label, a, H) {
    const shape = SUITS.map((s) => `<span style="color:${COL[s]}">${a.shape[s]}</span>`).join('');
    const loss = method === 'LTC' ? a.losers + 'L' : fmt(a.nltc) + 'NL';
    const title = (label ? `<b>${label}${a.partial ? '*' : ''}</b> ` : '') + `${a.hcp}&middot;${loss}` + (!label && a.partial ? '*' : '');
    return (
      `<div style="${BOX}display:flex;align-items:center;gap:7px;padding:0 ${fs(H, 0.18)}px;white-space:nowrap;line-height:1">` +
      `<span style="font-size:${fs(H, 0.32)}px">${title}</span> ` +
      `<span style="font-size:${fs(H, 0.5)}px;font-weight:700;letter-spacing:2px">${shape}</span></div>`
    );
  }

  // the name bar of the dummy seat: across = about the same column as mine, left / right = clearly to one side
  function barFor(seat, bars, ownBar, s) {
    if (!seat) return null;
    const rest = bars.filter((b) => b !== ownBar);
    const tol = 0.15 * s.width;
    const ocx = ownBar ? ownBar.cx : s.cx;
    let pool;
    if (seat === 'across') pool = rest.filter((b) => Math.abs(b.cx - ocx) < tol).sort((a, b) => a.cy - b.cy);
    else if (seat === 'left') pool = rest.filter((b) => b.cx < ocx - tol).sort((a, b) => a.cx - b.cx);
    else pool = rest.filter((b) => b.cx > ocx + tol).sort((a, b) => b.cx - a.cx);
    return pool[0] || null;
  }

  function style(el, html, on, height) {
    if (el.dataset.html !== html) {
      el.innerHTML = html;
      el.dataset.html = html;
    }
    Object.assign(el.style, {
      position: 'fixed',
      boxSizing: 'border-box',
      zIndex: '99999',
      display: on ? 'flex' : 'none',
      flexDirection: 'row',
      gap: '3px',
      alignItems: 'stretch',
      height: height + 'px',
      fontFamily: 'system-ui,sans-serif',
      color: '#fff',
      cursor: drag && drag.el === el ? 'grabbing' : 'grab',
      userSelect: 'none',
      touchAction: 'none',
    });
  }

  function put(el, left, top, slot) {
    el.dataset.slot = slot;
    const o = offOf(el);
    el.style.left = Math.round(Math.max(0, left) + o[0]) + 'px';
    el.style.top = Math.round(top + o[1]) + 'px';
  }

  function render() {
    const own = ensure('own');
    const dum = ensure('dummy');
    const surf = bigSurface();
    if (!surf) {
      own.style.display = dum.style.display = 'none'; // table is being rebuilt (or we are in the lobby)
      return;
    }
    const s = rectOf(surf);
    const bars = readBars(surf);
    const ownBar = lowest(bars);
    const Hb = ownBar ? Math.max(28, Math.min(80, Math.round(ownBar.height))) : 44;
    const dBar = dummy ? barFor(dummySeat, bars, ownBar, s) : null;
    const sep = !!dBar; // dummy gets a spot of its own next to its bar

    // your panel: sits inside your own grey bar, at the right end (clear of the name, left of the rating badge)
    const ownHtml =
      (!sep && dummy ? block('Dummy', dummy, Hb) : '') +
      (mine ? block('', mine, Hb) : '') +
      (mine || (dummy && !sep) ? toggle(Hb) : '');
    style(own, ownHtml, !!ownHtml && visible, Hb - 6);
    if (ownBar) {
      put(own, ownBar.right - Math.round(Hb * 1.7) - own.offsetWidth, ownBar.top + (ownBar.height - own.offsetHeight) / 2, 'bar');
    } else {
      put(own, s.left + 8, s.top + 90, 'free');
    }

    // dummy panel
    if (sep) {
      const across = dummySeat === 'across';
      const Hd = across ? Math.max(28, Math.min(80, Math.round(dBar.height))) : Hb;
      const h = across ? Hd - 6 : Math.round(Hd * 0.62);
      style(dum, block('Dummy', dummy, Hd), visible, h);
      if (across) put(dum, dBar.right - Math.round(Hd * 1.7) - dum.offsetWidth, dBar.top + (dBar.height - dum.offsetHeight) / 2, 'across');
      else if (dummySeat === 'left') put(dum, dBar.left, dBar.bottom + 3, 'left');
      else put(dum, dBar.right - dum.offsetWidth, dBar.bottom + 3, 'right');
    } else {
      style(dum, '', false, 0);
    }
  }

  document.addEventListener('keydown', (e) => {
    if (e.altKey && e.key.toLowerCase() === 'h') {
      visible = !visible;
      render();
    }
  });

  // for troubleshooting: type  IBH_debug()  in the browser console
  window.IBH_debug = () => {
    const bars = readBars(bigSurface());
    const r = (e) => (e ? { show: e.style.display, left: e.style.left, top: e.style.top, h: e.style.height, slot: e.dataset.slot } : null);
    return {
      version: VERSION, mine, dummy, dummySeat, done, last: lastDebug, dummyStableFor: Date.now() - seenSince,
      settling: Date.now() < settleUntil,
      ownBar: lowest(bars), bars: bars.length, barsOnPage: document.querySelectorAll('.nameBarDivClass').length,
      panels: { own: r(panels.own), dummy: r(panels.dummy) },
    };
  };
  window.__IBH_BBO = { analyse, classify, seatOf };

  let queued = false;
  new MutationObserver(() => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      scan();
    });
  }).observe(document.body, { childList: true, subtree: true });

  // the table can change size without any change in the page content (side panels, window size):
  // look again regularly and whenever the window is resized
  window.addEventListener('resize', () => render());
  setInterval(scan, 300);

  scan();
})();
