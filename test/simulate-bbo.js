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
const DUMMY = ['K♠', 'J♠', '8♠', 'K♥', 'J♥', '2♥', 'K♦', 'Q♦', '9♦', '8♦', 'K♣', 'Q♣', '2♣']; // 18 HCP, 3343

function table() {
  const dom = new JSDOM(
    '<body><div class="cardSurfaceClass" id="s"></div><div class="nameBarDivClass" id="nb"></div><div class="moreClass" id="mo"></div></body>',
    { url: 'https://www.bridgebase.com/v3/', runScripts: 'outside-only', pretendToBeVisual: true }
  );
  const w = dom.window, d = w.document;
  const rects = { s: [190, 105, 1000, 850], nb: [210, 890, 950, 45], mo: [10, 115, 170, 85] };
  w.Element.prototype.getBoundingClientRect = function () {
    const r = (this.id && rects[this.id]) || this._r || [0, 0, 0, 0];
    return { left: r[0], top: r[1], width: r[2], height: r[3], right: r[0] + r[2], bottom: r[1] + r[3] };
  };
  Object.defineProperty(w.HTMLElement.prototype, 'innerText', { get() { return this.textContent; }, configurable: true });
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
  return {
    w, d, rects, s,
    own: (list) => list.forEach((t, i) => add(t, 230 + i * 40, 880, HAND)),
    dummy: (list) => list.forEach((t, i) => add(t, 400 + (i % 7) * 30, 600 + Math.floor(i / 7) * 70, HAND)),
    trick: (list) => list.forEach((t, i) => add(t, 300 + i * 20, 500, TRICK)),
    movingCard: (t) => add(t, 330, 500, HAND), // a trick card that is still animating looks like a hand card
    load: () => w.eval(code),
    text: () => {
      const p = d.getElementById('ibh-bbo-panel');
      return !p || p.style.display === 'none' ? 'HIDDEN' : p.textContent.replace(/\s+/g, ' ').trim();
    },
    debug: () => w.IBH_debug(),
  };
}

(async () => {
  let t = table();
  t.own(OWN);
  t.load();
  await sleep(120);
  expect('own hand only', t.text(), 'You 17·6L3532LTCNLTC');

  t = table();
  t.own(OWN);
  t.dummy(DUMMY);
  t.trick(['3♣', 'K♦', '5♠', '2♠']);
  t.load();
  await sleep(120);
  expect('own + dummy, four trick cards ignored', t.text(), 'Dummy 18·6L3343You 17·6L3532LTCNLTC');

  t = table();
  t.own(OWN);
  t.dummy(DUMMY);
  t.movingCard('3♣');
  t.movingCard('K♦');
  t.movingCard('5♠');
  t.movingCard('2♠');
  t.load();
  await sleep(120);
  expect('cards still moving into a trick do not end the deal', t.debug().done, false);

  t = table();
  t.own(OWN.slice(0, 5));
  t.dummy(DUMMY.slice(0, 9));
  t.trick(['3♣', 'K♦', '5♠']);
  t.load();
  await sleep(120);
  expect('joined mid-deal: partial hands are starred', t.text(), 'Dummy* 13·5L3330You* 8·3L3200LTCNLTC');

  // switching layout: the table disappears for a moment, state must survive and the panel come back
  t = table();
  t.own(OWN);
  t.load();
  await sleep(120);
  const keep = t.rects.s;
  t.rects.s = [0, 0, 0, 0];
  t.s.appendChild(t.d.createElement('i'));
  await sleep(150);
  expect('table briefly gone: panel hidden', t.text(), 'HIDDEN');
  t.rects.s = [12, 452, 597, 487];
  t.rects.mo = [564, 338, 48, 95];
  t.s.appendChild(t.d.createElement('i'));
  await sleep(150);
  expect('table back in the other layout: panel back, numbers kept', t.text(), 'You 17·6L3532LTCNLTC');
  expect('layout switched to the toolbar spot', t.debug().mode, 'toolbar');

  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
