// DAWNBID HARBOR — simulation engine. Pure state and rules; the UI only reads.
// A day runs: dawn auction -> selling day -> dusk ledger. Fish is bought as
// crates into a shared cold store, freshness decays all day, stalls draw crates
// per serve, crews speed their stall, and reputation steers tomorrow's crowd.

import { STALL_TYPES, PRICE_MODES, CREW, SPECIES, WEATHERS, ECONOMY } from './config.js';

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const stallValue = (s) => Math.round(STALL_TYPES[s.type].cost * (0.6 + 0.25 * (s.level - 1)));

export function netWorth(st) {
  let worth = st.cash + st.store * 6;
  for (const s of st.stalls) if (s) worth += stallValue(s);
  return Math.round(worth);
}

export function newGame(seed = 7) {
  const st = {
    rand: rng(seed),
    day: 1,
    phase: 'title', // title | auction | day | ledger | won | lost | ended
    phaseT: 0,
    cash: ECONOMY.startCash,
    store: 10,
    fresh: 0.9,
    ice: false,
    stalls: Array(9).fill(null),
    hired: ['mara', 'tomas'],
    assignments: { mara: null, tomas: null }, // crewId -> stall index | null
    lots: [],
    order: null,
    weather: WEATHERS[0],
    event: null,
    eventAt: -1,
    rep: 2.5,
    customers: [],
    popups: [],
    servedToday: 0,
    grossToday: 0,
    auctionToday: 0,
    history: [],
    ledger: null,
    nextCust: 0,
    popupSeq: 1,
  };
  return st;
}

export const storeCap = (st) => ECONOMY.storeBase + (st.ice ? ECONOMY.storeIceBonus : 0);
export const crewOf = (id) => CREW.find((c) => c.id === id);

export function stallSpeed(st, s) {
  let speed = 0.55; // an unmanned stall still limps along
  for (const cid of Object.keys(st.assignments)) {
    if (st.assignments[cid] === st.stalls.indexOf(s)) {
      const c = crewOf(cid);
      speed += c.speed * (c.trait === s.type ? 1.25 : 1.0) - 0.55;
    }
  }
  return Math.max(0.55, speed) * (1 + 0.18 * (s.level - 1));
}

function makeLots(st) {
  const lots = [];
  for (let i = 0; i < 3; i++) {
    const crates = 6 + Math.floor(st.rand() * 9);
    const quality = 0.72 + st.rand() * 0.28;
    const per = 9 + st.rand() * 7;
    lots.push({
      species: SPECIES[Math.floor(st.rand() * SPECIES.length)],
      crates,
      quality,
      ask: Math.round(crates * per),
      bids: 0,
      status: 'open', // open | won | passed
    });
  }
  return lots;
}

export function startDay(st) {
  st.weather = WEATHERS[Math.floor(st.rand() * WEATHERS.length)];
  st.lots = makeLots(st);
  st.servedToday = 0;
  st.grossToday = 0;
  st.auctionToday = 0;
  st.event = null;
  st.eventAt = ECONOMY.daySeconds * (0.3 + st.rand() * 0.4);
  for (const s of st.stalls) if (s) { s.revenue = 0; s.served = 0; }
  st.order = null;
  if (st.day >= 2 && st.rand() < 0.55) {
    const types = Object.keys(STALL_TYPES).filter((t) => st.stalls.some((s) => s && s.type === t));
    if (types.length > 0) {
      const t = types[Math.floor(st.rand() * types.length)];
      const need = 6 + Math.floor(st.rand() * 7);
      st.order = { type: t, dish: STALL_TYPES[t].dish, need, done: 0, bonus: Math.round(need * STALL_TYPES[t].price * 1.6), paid: false };
    }
  }
  st.phase = 'auction';
}

export function resolveLot(st, i, action) {
  const lot = st.lots[i];
  if (!lot || lot.status !== 'open' || st.phase !== 'auction') return;
  if (action === 'pass') { lot.status = 'passed'; return; }
  if (action === 'bid') {
    const bid = Math.round(lot.ask * 0.85);
    if (st.cash < bid) return;
    lot.bids += 1;
    if (st.rand() < 0.65) { payCatch(st, lot, bid); }
    else { lot.ask = Math.round(lot.ask * 1.12); pushPopup(st, -1, 'OUTBID!', 'bad'); }
    return;
  }
  if (action === 'buy') {
    if (st.cash < lot.ask) return;
    payCatch(st, lot, lot.ask);
  }
}

function payCatch(st, lot, price) {
  st.cash -= price;
  st.auctionToday += price;
  const room = Math.max(0, storeCap(st) - st.store);
  const taken = Math.min(room, lot.crates);
  if (taken > 0) {
    st.fresh = (st.fresh * st.store + lot.quality * taken) / Math.max(1, st.store + taken);
    st.store += taken;
  }
  lot.status = 'won';
  pushPopup(st, -1, `+${taken} crates`, 'good');
}

export function openMarket(st) {
  if (st.phase !== 'auction') return;
  st.phase = 'day';
  st.phaseT = ECONOMY.daySeconds;
}

export function build(st, plot, type) {
  const def = STALL_TYPES[type];
  if (!def || st.stalls[plot] || st.cash < def.cost) return false;
  st.cash -= def.cost;
  st.stalls[plot] = { type, level: 1, priceMode: 'fair', revenue: 0, served: 0, queue: [], serveT: 0 };
  return true;
}

export function upgrade(st, idx) {
  const s = st.stalls[idx];
  if (!s || s.level >= 3) return;
  const cost = Math.round(STALL_TYPES[s.type].cost * ECONOMY.levelCostMult);
  if (st.cash < cost) return;
  st.cash -= cost;
  s.level += 1;
}

export function setPriceMode(st, idx, mode) {
  const s = st.stalls[idx];
  if (s && PRICE_MODES[mode]) s.priceMode = mode;
}

export function hire(st, crewId) {
  if (st.hired.includes(crewId)) return;
  st.hired.push(crewId);
  st.assignments[crewId] = null;
}

export function assign(st, crewId, stallIdx) {
  if (!st.hired.includes(crewId)) return;
  st.assignments[crewId] = stallIdx;
}

export function buyIce(st) {
  if (st.ice || st.cash < ECONOMY.iceUpgradeCost) return;
  st.cash -= ECONOMY.iceUpgradeCost;
  st.ice = true;
}

function pushPopup(st, stall, text, kind) {
  st.popups.push({ id: st.popupSeq++, stall, text, kind, t: 0 });
  if (st.popups.length > 14) st.popups.splice(0, st.popups.length - 14);
}

function spawnCustomer(st) {
  const open = [];
  st.stalls.forEach((s, i) => { if (s && s.queue.length < 4) open.push(i); });
  if (open.length === 0) return;
  let total = 0;
  const weights = open.map((i) => {
    const s = st.stalls[i];
    const w = STALL_TYPES[s.type].appeal * PRICE_MODES[s.priceMode].demand * (1 + 0.15 * (s.level - 1));
    total += w;
    return w;
  });
  let roll = st.rand() * total;
  let pick = open[0];
  for (let k = 0; k < open.length; k++) { roll -= weights[k]; if (roll <= 0) { pick = open[k]; break; } }
  const cust = { stall: pick, stage: 'walk', t: 0, serveT: 0, hue: Math.floor(st.rand() * 360), id: st.popupSeq++ };
  st.stalls[pick].queue.push(cust);
  st.customers.push(cust);
}

function fireEvent(st) {
  const kinds = ['golden', 'rats', 'critic', 'surge'];
  const id = kinds[Math.floor(st.rand() * kinds.length)];
  st.event = { id, t: id === 'golden' ? 18 : id === 'critic' ? 20 : 0.1, servedAtStart: st.servedToday };
  if (id === 'rats') { const lost = Math.min(st.store, 3); st.store -= lost; pushPopup(st, -1, `Rats! -${lost} crates`, 'bad'); }
  if (id === 'surge') { for (let i = 0; i < 6; i++) spawnCustomer(st); pushPopup(st, -1, 'Regatta crowd!', 'good'); }
  if (id === 'golden') pushPopup(st, -1, 'GOLDEN TIDE x2', 'gold');
  if (id === 'critic') pushPopup(st, -1, 'Food critic on the quay!', 'gold');
}

export function tick(st, dt) {
  for (const p of st.popups) p.t += dt;
  st.popups = st.popups.filter((p) => p.t < 1.6);
  if (st.phase !== 'day') return;

  st.phaseT -= dt;
  st.fresh = Math.max(0.05, st.fresh - dt * (0.5 / ECONOMY.daySeconds) * st.weather.decay * (st.ice ? 0.6 : 1));

  if (st.eventAt > 0 && st.phaseT < ECONOMY.daySeconds - st.eventAt && !st.event) fireEvent(st);
  if (st.event) {
    st.event.t -= dt;
    if (st.event.t <= 0) {
      if (st.event.id === 'critic') {
        if (st.servedToday - st.event.servedAtStart >= 8) { st.rep = Math.min(5, st.rep + 0.4); pushPopup(st, -1, 'Critic impressed! Rep +', 'gold'); }
        else pushPopup(st, -1, 'Critic shrugged', 'bad');
      }
      st.event = null;
    }
  }

  const demandMult = st.weather.demand * (0.55 + st.rep / 5) * (st.event && st.event.id === 'golden' ? 2 : 1);
  st.nextCust -= dt * demandMult;
  if (st.nextCust <= 0) { spawnCustomer(st); st.nextCust = 1.15 + st.rand() * 1.3; }

  st.customers = st.customers.filter((c) => c.stage !== 'gone');
  for (const c of st.customers) if (c.stage === 'walk') { c.t += dt / 0.9; if (c.t >= 1) c.stage = 'wait'; }

  st.stalls.forEach((s, i) => {
    if (!s) return;
    const head = s.queue.find((c) => c.stage === 'wait');
    if (!head) return;
    const def = STALL_TYPES[s.type];
    if (def.crates > 0 && st.store < def.crates) return; // out of fish: the queue waits
    head.serveT += dt * stallSpeed(st, s);
    if (head.serveT >= def.serve) {
      if (def.crates > 0) st.store -= def.crates;
      const mode = PRICE_MODES[s.priceMode];
      const pay = Math.max(1, Math.round(def.price * mode.mult * (0.9 + 0.2 * st.fresh)));
      st.cash += pay;
      st.grossToday += pay;
      s.revenue += pay;
      s.served += 1;
      st.servedToday += 1;
      st.rep = Math.max(0.5, Math.min(5, st.rep + 0.012 * mode.rep * 10));
      if (st.order && st.order.type === s.type && !st.order.paid) {
        st.order.done += 1;
        if (st.order.done >= st.order.need) { st.order.paid = true; st.cash += st.order.bonus; st.grossToday += st.order.bonus; pushPopup(st, i, `ORDER +$${st.order.bonus}`, 'gold'); }
      }
      pushPopup(st, i, `+$${pay}`, st.fresh > 0.55 ? 'good' : 'ok');
      head.stage = 'gone';
      s.queue = s.queue.filter((c) => c !== head);
    }
  });

  if (st.phaseT <= 0) closeDay(st);
}

export function closeDay(st) {
  const wages = st.hired.reduce((sum, id) => sum + crewOf(id).wage, 0);
  const rent = ECONOMY.rent;
  const iceUp = st.ice ? ECONOMY.iceUpkeep : 0;
  let orderBonus = 0;
  if (st.order && st.order.paid) orderBonus = st.order.bonus;
  const spoiled = Math.floor(st.store * (1 - st.fresh) * 0.8);
  st.store -= spoiled;
  st.cash -= wages + rent + iceUp;
  const rows = [];
  st.stalls.forEach((s, i) => { if (s) rows.push({ idx: i, name: STALL_TYPES[s.type].name, served: s.served, revenue: s.revenue }); });
  rows.sort((a, b) => b.revenue - a.revenue);
  st.ledger = {
    day: st.day,
    rows,
    gross: st.grossToday,
    orderBonus,
    auction: st.auctionToday,
    wages, rent, iceUp, spoiled,
    net: st.grossToday - wages - rent - iceUp,
    worth: netWorth(st),
  };
  st.history.push(st.ledger);
  st.customers = [];
  st.stalls.forEach((s) => { if (s) s.queue = []; });
  if (st.cash < 0) st.phase = 'lost';
  else if (netWorth(st) >= ECONOMY.goalWorth) st.phase = 'won';
  else if (st.day >= ECONOMY.goalDay) st.phase = 'ended';
  else st.phase = 'ledger';
}

export function nextDay(st) {
  if (st.phase !== 'ledger') return;
  st.day += 1;
  startDay(st);
}
