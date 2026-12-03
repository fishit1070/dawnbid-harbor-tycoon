// DAWNBID HARBOR — boot, frame loop, input, and the screenshot poses.
// The game also answers ?shot=title|play|ledger with a deterministic staged
// scene, which is how the entry's screenshots are rendered from its own code.

import { newGame, startDay, nextDay, tick, resolveLot, openMarket, build, upgrade, setPriceMode, hire, assign, buyIce } from './engine.js';
import { STALL_TYPES } from './config.js';
import { createUI } from './ui.js';

const params = new URLSearchParams(location.search);
const shot = params.get('shot');

const st = newGame(20261203);
const act = {
  lot: (i, a) => resolveLot(st, i, a),
  open: () => openMarket(st),
  build: (plot, type) => build(st, plot, type),
  upgrade: (i) => upgrade(st, i),
  setPrice: (i, m) => setPriceMode(st, i, m),
  hire: (id) => hire(st, id),
  assign: (id, idx) => assign(st, id, idx),
  ice: () => buyIce(st),
};
const ui = createUI(st, act);

let speed = 1;
let paused = false;
let shownLedgerDay = 0;

function poseHarbor() {
  // A lived-in Day 7 harbor: seven stalls, a hired crew, fish in the ice,
  // a special order half done and the golden tide running.
  document.getElementById('title').classList.add('hidden');
  st.day = 7;
  st.cash = 1500;
  st.store = 34;
  st.fresh = 0.82;
  st.ice = true;
  st.rep = 4.2;
  st.weather = { id: 'festival', label: 'Regatta Day', demand: 1.45, decay: 1.0 };
  const plan = [
    ['grill', 2], ['chowder', 1], ['sushi', 3], ['tea', 2], ['smoke', 2], ['crab', 1], ['grill', 1], null, null,
  ];
  plan.forEach((p, i) => {
    if (!p) return;
    st.stalls[i] = { type: p[0], level: p[1], priceMode: i === 2 ? 'pricey' : i === 3 ? 'cheap' : 'fair', revenue: 0, served: 0, queue: [], serveT: 0 };
  });
  const daySoFar = [[0, 286, 11], [1, 149, 7], [2, 512, 10], [3, 188, 8], [4, 219, 5], [5, 121, 3], [6, 57, 2]];
  for (const [i, r, s] of daySoFar) { st.stalls[i].revenue = r; st.stalls[i].served = s; }
  hire(st, 'ilsa'); hire(st, 'oka');
  assign(st, 'mara', 0); assign(st, 'tomas', 2); assign(st, 'ilsa', 3); assign(st, 'oka', 4);
  st.order = { type: 'sushi', dish: 'Harbor Sushi', need: 12, done: 7, bonus: 1152, paid: false };
  st.event = { id: 'golden', t: 14, servedAtStart: 0 };
  st.phase = 'day';
  st.phaseT = 41;
  const crowdPlan = [[0, 3], [1, 2], [2, 3], [3, 2], [4, 1], [5, 2], [6, 2]];
  let seq = 900;
  for (const [stallIdx, n] of crowdPlan) {
    for (let k = 0; k < n; k++) {
      const c = { stall: stallIdx, stage: 'wait', t: 1, serveT: 0, hue: (seq * 37) % 360, id: seq++ };
      st.stalls[stallIdx].queue.push(c);
      st.customers.push(c);
    }
  }
  const walker = { stall: 2, stage: 'walk', t: 0.55, serveT: 0, hue: 210, id: seq++ };
  st.stalls[2].queue.push(walker); st.customers.push(walker);
  st.popups.push(
    { id: 1, stall: 2, text: '+$63', kind: 'gold', t: 0 },
    { id: 2, stall: 0, text: '+$26', kind: 'good', t: 0 },
    { id: 3, stall: 5, text: '+$58', kind: 'good', t: 0 },
  );
  st.servedToday = 63;
  st.grossToday = 1730;
}

if (shot) {
  document.body.classList.add('shot');
  if (shot === 'auction') {
    document.getElementById('title').classList.add('hidden');
    startDay(st);
    ui.update();
  } else if (shot === 'play' || shot === 'ledger') {
    poseHarbor();
    ui.selected = 2;
    if (shot === 'ledger') {
      st.cash = 1900;
      const rev = [[0, 342, 13], [1, 168, 8], [2, 571, 11], [3, 205, 9], [4, 244, 6], [5, 132, 3], [6, 68, 3]];
      for (const [i, r, s] of rev) { st.stalls[i].revenue = r; st.stalls[i].served = s; }
      st.auctionToday = 640;
      const { closeDay } = await import('./engine.js');
      closeDay(st);
      ui.update();
      ui.showLedger(() => {});
    } else {
      ui.update();
    }
  } else {
    ui.update();
  }
} else {
  document.getElementById('btn-begin').onclick = () => {
    document.getElementById('title').classList.add('hidden');
    startDay(st);
    ui.update();
  };
  document.getElementById('btn-again').onclick = () => location.reload();

  const setSpeed = (v) => {
    speed = v;
    document.getElementById('btn-1x').classList.toggle('on', v === 1);
    document.getElementById('btn-2x').classList.toggle('on', v === 2);
  };
  document.getElementById('btn-1x').onclick = () => setSpeed(1);
  document.getElementById('btn-2x').onclick = () => setSpeed(2);
  document.getElementById('btn-pause').onclick = () => { paused = !paused; };
  addEventListener('keydown', (e) => {
    if (e.code === 'Space') { paused = !paused; e.preventDefault(); }
    if (e.key === 'Escape') ui.selected = null;
    const n = Number(e.key);
    if (n >= 1 && n <= 6 && ui.selected !== null && !st.stalls[ui.selected]) {
      build(st, ui.selected, Object.keys(STALL_TYPES)[n - 1]);
    }
  });

  let last = performance.now();
  function frame(now) {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    if (!paused && (st.phase === 'day' || st.phase === 'auction')) tick(st, dt * speed);
    if ((st.phase === 'ledger' || st.phase === 'won' || st.phase === 'lost' || st.phase === 'ended') && st.ledger && shownLedgerDay !== st.ledger.day) {
      shownLedgerDay = st.ledger.day;
      const fate = st.phase !== 'ledger';
      ui.showLedger(() => { if (fate) ui.showEnd(); else nextDay(st); });
    }
    ui.update();
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
