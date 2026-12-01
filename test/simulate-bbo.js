// Simulated BBO table checks for bridgebase-helper.user.js (jsdom has no layout engine,
// so card and name-bar positions are supplied through a fake getBoundingClientRect).
const { JSDOM } = require('jsdom');
const fs = require('fs');
const code = fs.readFileSync(require('path').join(__dirname, '..', 'bridgebase-helper.user.js'), 'utf8');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const expect = (name, got, want) => {
  const ok = got === want;
  if (!ok) fails++;
  console.log((ok ? 'PASS ' : 'FAIL ') + name + '\n   got:  ' + got + (ok ? '' : '\n   want: ' + want));
};

const OWN = ['A♠', 'Q♠', '5♠', 'Q♥', '10♥', '9♥', '7♥', '3♥', 'A♦', 'J♦', '4♦', 'A♣', '7♣']; // 17 HCP, 3532
const OWN2 = ['K♠', 'Q♠', 'J♠', '2♠', 'A♥', '5♥', '4♥', 'K♦', '7♦', '6♦', 'Q♣', 'J♣', '9♣']; // 16 HCP, 7L, 4333
const DUMMY = ['K♠', 'J♠', '8♠', 'K♥', 'J♥', '2♥', 'K♦', 'Q♦', '9♦', '8♦', 'K♣', 'Q♣', '2♣']; // 18 HCP, 3343

function table() {
  const dom = new JSDOM(
    '<body><div class="cardSurfaceClass" id="s"></div><div class="nameBarDivClass" id="nb"></div></body>',
    { url: 'https://www.bridgebase.com/v3/', runScripts: 'outside-only', pretendToBeVisual: true }
  );
  const w = dom.window, d = w.document;
  // surface 190..1190 x 105..955; own bar 210..1160 x 890..935 (45 high)
  const rects = { s: [190, 105, 1000, 850], nb: [210, 890, 950, 45] };
  w.Element.prototype.getBoundingClientRect = function () {
    const r = (this.id && rects[this.id]) || this._r || [0, 0, 0, 0];
    return { left: r[0], top: r[1], width: r[2], height: r[3], right: r[0] + r[2], bottom: r[1] + r[3] };
  };
  Object.defineProperty(w.HTMLElement.prototype, 'innerText', { get() { return this.textContent; }, configurable: true });
  // the panels get a fixed fake size (150 x 30) so the placement maths can be checked
  Object.defineProperty(w.HTMLElement.prototype, 'offsetWidth', { get: () => 150, configurable: true });
  Object.defineProperty(w.HTMLElement.prototype, 'offsetHeight', { get: () => 30, configurable: true });
  const s = d.getElementById('s');
  const add = (txt, x, y, style) => {
    const ci = d.createElement('card-image');
    const c = d.createElement('div');
    c.className = 'cardClass';
    const k = d.createElement('div');
    k.className = 'cardContainer backgroundFront';
    c.appendChild(k);
    c.appendChild(d.createTextNode(txt + txt)); // BBO prints rank and suit twice
    c._r = [x, y, 80, 117];
    c.setAttribute('style', style);
    ci.appendChild(c);
    s.appendChild(ci);
  };
  const HAND = 'transition: left 0.75s, top 0.75s';
  const TRICK = 'transition: opacity 0.01s';
  const bar = (id, rect) => {
    const b = d.createElement('div');
    b.className = 'nameBarDivClass';
    b.id = id;
    rects[id] = rect;
    d.body.appendChild(b);
  };
  const el = (id) => d.getElementById(id);
  const panelText = (id) => {
    const p = el(id);
    return !p || p.style.display === 'none' ? 'HIDDEN' : [...p.children].map((c) => c.textContent.replace(/\s+/g, ' ').trim()).join(' | ');
  };
  return {
    w, d, rects, s, bar,
    own: (list) => list.forEach((t, i) => add(t, 230 + i * 40, 880, HAND)),
    dummy: (list) => list.forEach((t, i) => add(t, 220 + (i % 7) * 30, 600 + Math.floor(i / 7) * 70, HAND)),
    dummyLeft: (list) => list.forEach((t, i) => add(t, 200 + (i % 4) * 62, 420 + Math.floor(i / 4) * 30, HAND)),
    dummyRight: (list) => list.forEach((t, i) => add(t, 880 + (i % 4) * 62, 420 + Math.floor(i / 4) * 30, HAND)),
    dummyAcross: (list) => list.forEach((t, i) => add(t, 220 + i * 70, 200, HAND)),
    trick: (list) => list.forEach((t, i) => add(t, 300 + i * 20, 500, TRICK)),
    movingCard: (t) => add(t, 330, 500, HAND), // a trick card that is still animating looks like a hand card
    middleCard: (t) => add(t, 640, 500, HAND), // a card lying in the middle of the table, not flagged by its animation
    removeCard: (txt) => [...s.querySelectorAll('card-image')].filter((ci) => ci.textContent === txt + txt).forEach((ci) => ci.remove()),
    extra: (txt, x, y) => add(txt, x, y, HAND),
    moveCards: (y) => s.querySelectorAll('.cardClass').forEach((c) => (c._r = [c._r[0], y, 80, 117])),
    poke: () => s.appendChild(d.createElement('i')),
    load: () => w.eval(code),
    text: () => panelText('ibh-bbo-panel'),
    dtext: () => panelText('ibh-bbo-dummy'),
    pos: (id) => {
      const p = el(id);
      return p.style.left + ',' + p.style.top + ',' + p.style.height;
    },
    debug: () => w.IBH_debug(),
  };
}

(async () => {
  let t = table();
  t.own(OWN);
  t.load();
  await sleep(120);
  expect('own hand only (no "You" label), HCP and losers next to the shape', t.text(), '17·6L 3532 | LTCNLTC');
  // bar 890..935 (45 high): panel 39 high, centred in the bar, right end clear of the rating badge
  expect('own panel fits in the own grey bar (left,top,height)', t.pos('ibh-bbo-panel'), '933px,898px,39px');

  t = table();
  t.own(OWN);
  t.dummy(DUMMY);
  t.trick(['3♣', 'K♦', '5♠', '2♠']);
  t.load();
  await sleep(1000);
  expect('own + dummy, four trick cards ignored (no dummy bar known: shown together)', t.text(), 'Dummy 18·6L 3343 | 17·6L 3532 | LTCNLTC');

  t = table();
  t.own(OWN);
  t.dummy(DUMMY);
  t.movingCard('3♣');
  t.movingCard('K♦');
  t.movingCard('5♠');
  t.movingCard('2♠');
  t.load();
  await sleep(1000);
  expect('cards still moving into a trick do not end the deal', t.debug().done, false);

  t = table();
  t.own(OWN.slice(0, 5));
  t.dummy(DUMMY.slice(0, 9));
  t.trick(['3♣', 'K♦', '5♠']);
  t.load();
  await sleep(1000);
  expect('joined mid-deal: partial hands are starred', t.text(), 'Dummy* 13·5L 3330 | 8·3L* 3200 | LTCNLTC');

  // ---- where the dummy goes ----
  t = table();
  t.bar('nbA', [210, 300, 950, 45]);
  t.bar('nbL', [200, 640, 300, 45]);
  t.bar('nbR', [890, 640, 300, 45]);
  t.own(OWN);
  t.dummyLeft(DUMMY);
  t.load();
  await sleep(1000);
  expect('dummy to my left: seat', t.debug().dummySeat, 'left');
  expect('dummy to my left: own panel no longer carries it', t.text(), '17·6L 3532 | LTCNLTC');
  expect('dummy to my left: one-line stripe', t.dtext(), 'Dummy 18·6L 3343');
  expect('dummy to my left: stripe under the left bar, same left edge (left,top,height)', t.pos('ibh-bbo-dummy'), '200px,688px,28px');

  t = table();
  t.bar('nbA', [210, 300, 950, 45]);
  t.bar('nbL', [200, 640, 300, 45]);
  t.bar('nbR', [890, 640, 300, 45]);
  t.own(OWN);
  t.dummyRight(DUMMY);
  t.load();
  await sleep(1000);
  expect('dummy to my right: seat', t.debug().dummySeat, 'right');
  expect('dummy to my right: stripe under the right bar, right edges aligned', t.pos('ibh-bbo-dummy'), '1040px,688px,28px');

  t = table();
  t.bar('nbA', [210, 300, 950, 45]);
  t.bar('nbL', [200, 640, 300, 45]);
  t.bar('nbR', [890, 640, 300, 45]);
  t.own(OWN);
  t.dummyAcross(DUMMY);
  t.load();
  await sleep(1000);
  expect('dummy across: seat', t.debug().dummySeat, 'across');
  expect('dummy across: two-line box', t.dtext(), 'Dummy 18·6L 3343');
  expect('dummy across: inside the dummy grey bar (left,top,height)', t.pos('ibh-bbo-dummy'), '933px,308px,39px');

  // ---- classification follows the card size ----
  const { classify, seatOf } = t.w.__IBH_BBO;
  const bars1 = [{ cx: 500, cy: 1000 }, { cx: 500, cy: 200 }];
  const sp = classify([{ suit: 'S', rank: 'A', cy: 950, h: 70 }, { suit: 'S', rank: 'K', cy: 900, h: 70 }], bars1);
  expect('small (scaled) table: card 50 px from the bar is mine, 100 px is not', sp.own.length + '/' + sp.others.length, '1/1');
  const sq = classify([{ suit: 'S', rank: 'A', cy: 900, h: 0 }], bars1);
  expect('no card height known: old fixed limit still applies', sq.own.length + '/' + sq.others.length, '1/0');
  expect('seat: centred is across', seatOf([{ l: 450, r: 550 }], { cx: 500 }, { width: 1000 }), 'across');
  expect('seat: far left', seatOf([{ l: 0, r: 300 }], { cx: 500 }, { width: 1000 }), 'left');
  expect('seat: far right', seatOf([{ l: 700, r: 1000 }], { cx: 500 }, { width: 1000 }), 'right');

  // ---- switching layout: the table disappears for a moment, state must survive and the panel come back ----
  t = table();
  t.own(OWN);
  t.load();
  await sleep(120);
  t.rects.s = [0, 0, 0, 0];
  t.poke();
  await sleep(150);
  expect('table briefly gone: panel hidden', t.text(), 'HIDDEN');
  t.rects.s = [12, 452, 597, 487];
  t.rects.nb = [20, 800, 570, 45];
  t.poke();
  await sleep(150);
  expect('table back in the other layout: panel back, numbers kept', t.text(), '17·6L 3532 | LTCNLTC');
  expect('panel follows the own bar in the new layout (left,top,height)', t.pos('ibh-bbo-panel'), '363px,808px,39px');

  // ---- side panel (History) opens: the bar jumps at once, the cards glide for a moment ----
  t = table();
  t.own(OWN);
  t.load();
  await sleep(120);
  t.rects.nb = [210, 500, 950, 45]; // bar is somewhere else, cards have not arrived yet
  t.poke();
  await sleep(250);
  expect('cards not yet arrived: deal is not marked over', t.debug().done, false);
  expect('cards not yet arrived: numbers stay', t.text(), '17·6L 3532 | LTCNLTC');
  t.moveCards(490);
  t.poke();
  await sleep(1700);
  expect('cards arrived: still the same deal, numbers stay', t.text(), '17·6L 3532 | LTCNLTC');
  expect('cards arrived: not marked over', t.debug().done, false);

  // ---- History pane open: its little deal diagram brings name bars of its own (below / beside the table) ----
  t = table();
  t.bar('nbH1', [1105, 1145, 182, 24]);
  t.bar('nbH2', [1105, 1100, 182, 24]);
  t.bar('nbH3', [1000, 1200, 182, 24]);
  t.bar('nbH4', [1105, 1230, 182, 24]);
  t.own(OWN);
  t.load();
  await sleep(120);
  expect('extra bars on the page: panel still in the real own bar (left,top,height)', t.pos('ibh-bbo-panel'), '933px,898px,39px');
  expect('extra bars on the page: own hand still mine', t.text(), '17·6L 3532 | LTCNLTC');
  t.poke();
  await sleep(1500);
  expect('extra bars on the page: nothing ends the deal', t.debug().done, false);
  expect('extra bars on the page: only the table bar counted (kept over on page)', t.debug().bars + '/' + t.debug().barsOnPage, '1/5');

  // ---- the numbers stay when the deal is over, and give way to the next deal ----
  t = table();
  t.own(OWN);
  t.load();
  await sleep(120);
  t.s.innerHTML = '';
  await sleep(1500);
  expect('every card played: deal marked over', t.debug().done, true);
  expect('every card played: numbers stay on screen', t.text(), '17·6L 3532 | LTCNLTC');
  t.own(OWN2);
  await sleep(700);
  expect('next deal: new numbers, not over any more', t.text() + ' / ' + t.debug().done, '16·7L 4333 | LTCNLTC / false');

  // ---- dummy detection ----
  const withBars = () => {
    const x = table();
    x.bar('nbA', [210, 300, 950, 45]);
    x.bar('nbL', [200, 640, 300, 45]);
    x.bar('nbR', [890, 640, 300, 45]);
    return x;
  };
  t = withBars();
  t.own(OWN);
  t.dummyLeft(DUMMY);
  t.middleCard('3♣'); // lies in the middle of the table without the trick animation
  t.load();
  await sleep(1000);
  expect('a card in the middle of the table is not a dummy card', t.dtext(), 'Dummy 18·6L 3343');
  expect('  ... and was counted as trick card', t.debug().last.trick, 1);

  t = withBars();
  t.own(OWN);
  t.dummyLeft(DUMMY);
  t.load();
  await sleep(1000);
  // three dummy cards are played and three other cards land where a hand could be: still 13 face-up, different set
  ['K♠', 'J♠', '8♠'].forEach((c) => t.removeCard(c));
  ['3♣', '4♣', '5♣'].forEach((c, i) => t.extra(c, 300 + i * 40, 420));
  t.poke();
  await sleep(1200);
  expect('dummy read in full stays fixed (no re-read by chance count of 13)', t.dtext(), 'Dummy 18·6L 3343');

  t = withBars();
  t.own(OWN);
  t.movingCard('K♥');
  t.load();
  await sleep(250);
  expect('a single card on its way gives no dummy', t.debug().dummy, null);
  t.removeCard('K♥');
  t.poke();
  await sleep(900);
  expect('  ... and nothing appears later either', t.dtext(), 'HIDDEN');

  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
