const { JSDOM } = require('jsdom');
const fs = require('fs');
const code = fs.readFileSync(require('path').join(__dirname, '..', 'intobridge-helper.user.js'), 'utf8');

const dom = new JSDOM('<!doctype html><body><div data-testid="header"></div><div id="app"></div></body>', {
  url: 'https://play.intobridge.com/', runScripts: 'outside-only', pretendToBeVisual: true,
});
const w = dom.window, d = w.document;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hand = (ids) => ids.map((i) => `<div><div data-testid="${i}"></div></div>`).join('');
const set = (html) => { d.getElementById('app').innerHTML = html; };
const state = () => {
  const p = d.getElementById('ibva-panel');
  if (!p || p.style.display === 'none') return 'HIDDEN';
  return [...p.children].filter((b) => b.dataset.ibvaToggle === undefined).map((b) => b.textContent.replace(/\s+/g, ' ').trim()).join(' | ');
};
let fails = 0;
const expect = (name, got, want) => { const ok = got === want; if (!ok) fails++; console.log((ok ? 'PASS ' : 'FAIL ') + name + '\n   got:  ' + got + (ok ? '' : '\n   want: ' + want)); };

const MINE = ['SA','S5','HK','HJ','HT','H5','H2','DJ','DT','D9','D5','CK','C9'];
const DUMMY = ['H9','H7','H4','SK','SQ','S4','D8','CA','CQ','C10','C8','C7','C2'];
const MINE2 = ['SK','SQ','S3','HA','H8','H6','DA','D7','D2','CA','CQ','CJ','C3'];

(async () => {
  w.eval(code); await sleep(50);
  expect('lobby: hidden', state(), 'HIDDEN');

  w.history.pushState({}, '', '/table/abc');
  set(`<div data-testid="top-seat"></div><div data-testid="bottom-seat">${hand(MINE)}</div>`); await sleep(50);
  expect('bidding: only me', state(), 'You 12 HCP · 7 L2542');

  set(`<div data-testid="vertical-hand">${hand(DUMMY)}</div><div data-testid="bottom-seat">${hand(MINE)}</div>`); await sleep(50);
  expect('dummy down (left/right): dummy left of me', state(), 'Dummy 11 HCP · 6 L3316 | You 12 HCP · 7 L2542');

  set(`<div data-testid="vertical-hand">${hand(DUMMY.slice(2))}</div><div data-testid="bottom-seat">${hand(MINE.slice(3))}</div>`); await sleep(50);
  expect('after plays: numbers stay', state(), 'Dummy 11 HCP · 6 L3316 | You 12 HCP · 7 L2542');

  set(`<div data-testid="top-seat">${hand(DUMMY)}</div><div data-testid="vertical-hand">${hand(MINE2)}</div><div data-testid="vertical-hand">${hand(['S2','H3','D3','C2','S9','H9','D9','C9','S8','H8','D8','C8','S7'])}</div><div data-testid="bottom-seat">${hand(MINE.slice(3))}</div>`); await sleep(50);
  expect('end-of-deal reveal: hidden', state(), 'HIDDEN');

  set(`<div data-testid="bottom-seat">${hand(MINE.slice(3))}</div>`); await sleep(50);
  expect('still done until new deal', state(), 'HIDDEN');

  set(`<div data-testid="bottom-seat">${hand(MINE2)}</div>`); await sleep(50);
  expect('new deal: fresh hand, no old dummy', state(), 'You 20 HCP · 6 L3334');

  set(`<div data-testid="bottom-seat"></div>`); await sleep(50);
  expect('all my cards played: hidden', state(), 'HIDDEN');

  set(`<div data-testid="bottom-seat">${hand(MINE2)}</div>`); await sleep(50);
  w.history.pushState({}, '', '/'); set(''); await sleep(50);
  expect('back to lobby: hidden', state(), 'HIDDEN');

  // ---- toggle ----
  w.history.pushState({}, '', '/table/abc');
  set(`<div data-testid="vertical-hand">${hand(DUMMY)}</div><div data-testid="bottom-seat">${hand(MINE)}</div>`); await sleep(50);
  const tg = () => d.getElementById('ibva-panel').querySelector('[data-ibva-toggle]');
  expect('toggle exists, right of my hand', [...d.getElementById('ibva-panel').children].map((b) => b.dataset.ibvaToggle !== undefined ? 'TOGGLE' : 'block').join(','), 'block,block,TOGGLE');
  tg().dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await sleep(20);
  expect('NLTC: dummy 7 NL, me 7.5 NL', state(), 'Dummy 11 HCP · 7 NL3316 | You 12 HCP · 7.5 NL2542');
  tg().dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await sleep(20);
  expect('back to LTC', state(), 'Dummy 11 HCP · 6 L3316 | You 12 HCP · 7 L2542');

  // ---- published tables, one suit at a time ----
  const LOW = ['S2','S3','S4','S5','S6'];
  const mk = (h) => { let li = 0; return [...h].map((ch) => ch === 'x' ? LOW[li++] : 'S' + ch); };
  const NLTC = { AKQ:0, AKx:.5, AQx:1, Axx:1.5, KQx:1.5, Kxx:2, Qxx:2.5, xxx:3, AKxx:.5, Kxxx:2, AK:0, AQ:1, Ax:1, KQ:1.5, Kx:1.5, Qx:2.5, xx:2.5, A:0, K:1.5, Q:1.5, x:1.5 };
  const LTC  = { AKQ:0, AKx:1, AQx:1, KQx:1, Axx:2, Kxx:2, Qxx:2, xxx:3, AKxx:1, AK:0, Ax:1, Kx:1, Qx:2, xx:2, A:0, K:1, Q:1, x:1 };
  async function lossFor(h, wantNltc) {
    w.history.pushState({}, '', '/'); set(''); await sleep(30);
    w.history.pushState({}, '', '/table/t'); set(`<div data-testid="bottom-seat">${hand(mk(h))}</div>`); await sleep(30);
    const want = wantNltc ? 'NLTC' : 'LTC';
    const cur = d.getElementById('ibva-panel').textContent.includes(' NL') ? 'NLTC' : 'LTC';
    if (cur !== want) { tg().dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await sleep(20); }
    const m = /HCP · ([\d.]+) (NL|L)/.exec(d.getElementById('ibva-panel').textContent);
    return m ? parseFloat(m[1]) : NaN;
  }
  let bad = [];
  for (const h of Object.keys(NLTC)) { const g = await lossFor(h, true); if (g !== NLTC[h]) bad.push(`NLTC ${h}: got ${g} want ${NLTC[h]}`); }
  for (const h of Object.keys(LTC))  { const g = await lossFor(h, false); if (g !== LTC[h]) bad.push(`LTC ${h}: got ${g} want ${LTC[h]}`); }
  expect(`published NLTC (${Object.keys(NLTC).length}) and LTC (${Object.keys(LTC).length}) tables`, bad.join('; ') || 'all match', 'all match');
  // leave in LTC for the later tests
  w.history.pushState({}, '', '/'); set(''); await sleep(30);

  // drag
  w.history.pushState({}, '', '/table/abc'); set(`<div data-testid="bottom-seat">${hand(MINE2)}</div>`); await sleep(50);
  const p = d.getElementById('ibva-panel');
  Object.defineProperty(p, 'offsetWidth', { value: 200 });
  p.setPointerCapture = () => {};
  const ev = (t, x) => { const e = new w.MouseEvent(t, { clientX: x, bubbles: true }); p.dispatchEvent(e); };
  ev('pointerdown', 500); ev('pointermove', 380); ev('pointerup', 380);
  expect('drag left by 120px: right=128px', p.style.right, '128px');
  p.dispatchEvent(new w.MouseEvent('dblclick', { bubbles: true }));
  expect('double-click resets', p.style.right, '8px');

  console.log(fails ? `\n${fails} FAILED` : '\nALL PASS');
  process.exit(fails ? 1 : 0);
})();
