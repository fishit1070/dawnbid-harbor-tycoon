// DAWNBID HARBOR — rendering. Reads engine state, paints every panel, and
// turns clicks into engine actions. Sections re-render only when their
// signature changes, so the frame loop stays cheap.

import { STALL_TYPES, PRICE_MODES, CREW, ECONOMY } from './config.js';
import { netWorth, storeCap, crewOf, stallSpeed } from './engine.js';

const $ = (id) => document.getElementById(id);
const money = (v) => `$${Math.round(v).toLocaleString('en-US')}`;
const stars = (rep) => '★'.repeat(Math.round(rep)) + '☆'.repeat(5 - Math.round(rep));

const WIRE_LINES = [
  'The gulls are loud. A good omen, probably.',
  'Old Fen says the bluefin are running thick this week.',
  'A merchant from the capital is asking after smoked eel.',
  'Someone chalked a mermaid on the ice vault again.',
  'The Guild auditor was seen polishing his ledger. And his spectacles.',
  'Regatta crews are in town and hungry by noon.',
];

export function createUI(st, act) {
  let selected = null; // plot index or null
  const sig = {};
  const set = (key, html, el) => { if (sig[key] !== html) { sig[key] = html; el.innerHTML = html; } };

  const plotXY = (i) => ({ x: 4 + ((i % 3) + 0.5) * (92 / 3), y: 30 + (Math.floor(i / 3) + 0.5) * (55 / 3) });

  function hud() {
    $('hud-cash').textContent = money(st.cash);
    $('hud-worth').textContent = money(netWorth(st));
    $('hud-daylabel').textContent = `DAY ${st.day} OF ${ECONOMY.goalDay}`;
    $('hud-phase').textContent = st.phase === 'auction' ? 'Dawn Auction' : st.phase === 'day' ? 'Market Open' : 'Ledger';
    $('hud-dayfill').style.width = st.phase === 'day' ? `${Math.max(0, (1 - st.phaseT / ECONOMY.daySeconds) * 100)}%` : st.phase === 'auction' ? '4%' : '100%';
    $('hud-weather').textContent = st.weather.label;
    $('hud-rep').textContent = stars(st.rep);
    $('hud-goalfill').style.width = `${Math.min(100, (netWorth(st) / ECONOMY.goalWorth) * 100)}%`;
  }

  function lots() {
    const el = $('lots');
    if (st.phase !== 'auction') {
      set('lots', `<p class="dim">The fleet is out. Tomorrow's catch is tomorrow's worry — sell what the ice still loves.</p>`, el);
      $('auction-state').textContent = '· CLOSED';
      $('btn-open').classList.add('hidden');
      return;
    }
    $('auction-state').textContent = '· LIVE';
    const html = st.lots.map((lot, i) => {
      if (lot.status === 'won') return `<div class="lot"><div class="lhead"><span class="species">${lot.species}</span><span class="won">IN THE ICE ✓</span></div><div class="lmeta">${lot.crates} crates bought at dawn</div></div>`;
      if (lot.status === 'passed') return `<div class="lot"><div class="lhead"><span class="species">${lot.species}</span><span class="passed">PASSED</span></div><div class="lmeta">${lot.crates} crates swim on to another quay</div></div>`;
      const bid = Math.round(lot.ask * 0.85);
      return `<div class="lot"><div class="lhead"><span class="species">${lot.species}</span><span class="ask">${money(lot.ask)}</span></div>
        <div class="lmeta">${lot.crates} crates · quality ${Math.round(lot.quality * 100)}%</div>
        <div class="qbar"><i style="width:${Math.round(lot.quality * 100)}%"></i></div>
        <div class="lbtns">
          <button class="bid" data-lot="${i}" data-act="bid" ${st.cash < bid ? 'disabled' : ''}>BID ${money(bid)}</button>
          <button class="buy" data-lot="${i}" data-act="buy" ${st.cash < lot.ask ? 'disabled' : ''}>BUY</button>
          <button data-lot="${i}" data-act="pass">PASS</button>
        </div></div>`;
    }).join('');
    set('lots', html, el);
    $('btn-open').classList.toggle('hidden', !st.lots.every((l) => l.status !== 'open'));
  }

  function store() {
    const cap = storeCap(st);
    $('store-fill').style.width = `${(st.store / cap) * 100}%`;
    $('store-num').textContent = `${st.store}/${cap}`;
    $('fresh-fill').style.width = `${Math.round(st.fresh * 100)}%`;
    $('fresh-num').textContent = `${Math.round(st.fresh * 100)}%`;
    const ice = $('btn-ice');
    if (st.ice) { ice.textContent = 'ICE VAULT INSTALLED — decay slowed'; ice.disabled = true; }
    else { ice.textContent = `ICE VAULT +40 crates — ${money(ECONOMY.iceUpgradeCost)}`; ice.disabled = st.cash < ECONOMY.iceUpgradeCost; }
    if (st.order) {
      $('order-panel').classList.remove('hidden');
      $('order-text').innerHTML = `The Harbor Master wants <b>${st.order.need} × ${st.order.dish}</b> served before dusk. Progress: <b>${st.order.done}/${st.order.need}</b>${st.order.paid ? ' — PAID ✓' : ''}`;
      $('order-fill').style.width = `${Math.min(100, (st.order.done / st.order.need) * 100)}%`;
      $('order-bonus').textContent = `Bonus on completion: ${money(st.order.bonus)}`;
    } else $('order-panel').classList.add('hidden');
    const wire = st.event ? (st.event.id === 'golden' ? 'GOLDEN TIDE! The water flashes silver — everyone is buying.' : st.event.id === 'critic' ? 'A food critic is on the quay, notebook out. Serve fast.' : 'The wire hums with harbor gossip.') : WIRE_LINES[st.day % WIRE_LINES.length];
    if (sig.wire !== wire) { sig.wire = wire; $('wire').textContent = wire; }
  }

  function plots() {
    const el = $('plots');
    const html = st.stalls.map((s, i) => {
      if (!s) return `<div class="plot empty ${selected === i ? 'selected' : ''}" data-plot="${i}"><span class="plus">+</span><small>EMPTY PLOT</small></div>`;
      const def = STALL_TYPES[s.type];
      const nofish = def.crates > 0 && st.store < def.crates;
      const q = s.queue.map((c) => `<i style="background:hsl(${c.hue} 65% 55%)"></i>`).join('');
      return `<div class="plot stall ${selected === i ? 'selected' : ''}" data-plot="${i}" style="--h:${def.hue}">
        <div class="awning"></div>
        <div class="sign"><b>${def.name}</b><span class="price">${money(def.price * PRICE_MODES[s.priceMode].mult)}</span></div>
        <div class="stallbody"><i></i><i></i><i></i><span class="dish">${def.dish}</span></div>
        <div class="stallfoot"><span class="pips"><i class="${s.level >= 1 ? 'on' : ''}"></i><i class="${s.level >= 2 ? 'on' : ''}"></i><i class="${s.level >= 3 ? 'on' : ''}"></i></span><span>${s.served} served · ${money(s.revenue)}</span></div>
        ${nofish ? '<span class="nofish">NO FISH</span>' : ''}
        <div class="qdots">${q}</div>
      </div>`;
    }).join('');
    set('plots', html, el);

    // crowd figures at their stalls
    const crowd = $('crowd');
    let ch = '';
    for (const c of st.customers) {
      const p = plotXY(c.stall);
      const qi = st.stalls[c.stall].queue.indexOf(c);
      let x = p.x, y = p.y + 11;
      if (c.stage === 'walk') { x = 6 + (p.x - 6) * c.t; y = 96 + (p.y + 11 - 96) * c.t; }
      else x = p.x + (qi - 1.5) * 2.4;
      ch += `<div class="person" style="left:${x}%;top:${y}%"><div class="head"></div><div class="body" style="background:hsl(${c.hue} 65% 50%)"></div></div>`;
    }
    if (sig.crowd !== ch) { sig.crowd = ch; crowd.innerHTML = ch; }

    // floating sale popups
    const pop = $('popups');
    let ph = '';
    for (const p of st.popups) {
      const at = p.stall >= 0 ? plotXY(p.stall) : { x: 50, y: 24 };
      ph += `<span class="pop ${p.kind}" style="left:${at.x}%;top:${at.y - 4}%">${p.text}</span>`;
    }
    if (sig.pop !== ph) { sig.pop = ph; pop.innerHTML = ph; }

    const banner = $('scene-banner');
    if (st.event && st.event.id === 'golden') { banner.textContent = 'GOLDEN TIDE ×2'; banner.classList.remove('hidden'); }
    else if (st.event && st.event.id === 'critic') { banner.textContent = 'THE CRITIC IS WATCHING'; banner.classList.remove('hidden'); }
    else banner.classList.add('hidden');
  }

  function inspector() {
    const el = $('inspector-body');
    const s = selected !== null ? st.stalls[selected] : null;
    if (!s) {
      set('insp', `<p class="dim">Click a stall on the quay to inspect it: pricing, upgrades and crew.</p><div class="kv"><span>Stalls standing</span><b>${st.stalls.filter(Boolean).length} / 9</b></div><div class="kv"><span>Served today</span><b>${st.servedToday}</b></div><div class="kv"><span>Gross today</span><b>${money(st.grossToday)}</b></div>`, el);
      return;
    }
    const def = STALL_TYPES[s.type];
    const upCost = Math.round(def.cost * ECONOMY.levelCostMult);
    const crewHere = Object.keys(st.assignments).filter((id) => st.assignments[id] === selected);
    const crewFree = st.hired.filter((id) => st.assignments[id] === null || st.assignments[id] === undefined);
    const html = `
      <div class="insp-head"><b>${def.name}</b><span class="pips"><i class="${s.level >= 1 ? 'on' : ''}"></i><i class="${s.level >= 2 ? 'on' : ''}"></i><i class="${s.level >= 3 ? 'on' : ''}"></i></span></div>
      <div class="kv"><span>Serving</span><b>${def.dish}</b></div>
      <div class="kv"><span>Serve speed</span><b>${stallSpeed(st, s).toFixed(2)}x</b></div>
      <div class="kv"><span>Served today</span><b>${s.served}</b></div>
      <div class="kv"><span>Revenue today</span><b>${money(s.revenue)}</b></div>
      <div class="kv"><span>Fish per serve</span><b>${def.crates} crate${def.crates === 1 ? '' : 's'}</b></div>
      <div class="prices">${Object.keys(PRICE_MODES).map((m) => `<button data-mode="${m}" class="${s.priceMode === m ? 'on' : ''}">${PRICE_MODES[m].label}</button>`).join('')}</div>
      <button class="wide" id="btn-upgrade" ${s.level >= 3 || st.cash < upCost ? 'disabled' : ''}>${s.level >= 3 ? 'MAX LEVEL' : `UPGRADE TO LV.${s.level + 1} — ${money(upCost)}`}</button>
      <div class="kv" style="margin-top:6px"><span>Crew here</span><b>${crewHere.length ? crewHere.map((id) => crewOf(id).name).join(', ') : 'nobody'}</b></div>
      ${crewHere.map((id) => `<div class="assignrow"><span class="dim">${crewOf(id).name}:</span><button data-unassign="${id}">send to roster</button></div>`).join('')}
      ${crewFree.length ? `<div class="assignrow"><span class="dim">Assign:</span>${crewFree.map((id) => `<button data-assign="${id}">${crewOf(id).name}</button>`).join('')}</div>` : ''}`;
    set('insp', html, el);
    const up = $('btn-upgrade');
    if (up) up.onclick = () => { act.upgrade(selected); refresh(true); };
    el.querySelectorAll('[data-mode]').forEach((b) => (b.onclick = () => { act.setPrice(selected, b.dataset.mode); refresh(true); }));
    el.querySelectorAll('[data-assign]').forEach((b) => (b.onclick = () => { act.assign(b.dataset.assign, selected); refresh(true); }));
    el.querySelectorAll('[data-unassign]').forEach((b) => (b.onclick = () => { act.assign(b.dataset.unassign, null); refresh(true); }));
  }

  function roster() {
    const el = $('roster');
    const html = CREW.map((c) => {
      const hired = st.hired.includes(c.id);
      const at = hired ? st.assignments[c.id] : undefined;
      const atName = at !== null && at !== undefined && st.stalls[at] ? STALL_TYPES[st.stalls[at].type].name : 'on the roster';
      return `<div class="crewrow">
        <div class="avatar" style="background:hsl(${Math.abs(c.name.length * 47) % 360} 70% 62%)">${c.name.split(' ').map((w) => w[0]).join('')}</div>
        <div class="who"><b>${c.name} <span class="dim">· ${money(c.wage)}/night</span></b><small>${c.role} — speed ${c.speed.toFixed(2)}x · ${c.traitLabel}</small><small>${hired ? `Working: ${atName}` : 'Not hired'}</small></div>
        ${hired ? '' : `<button data-hire="${c.id}">HIRE</button>`}
      </div>`;
    }).join('');
    set('roster', html, el);
    el.querySelectorAll('[data-hire]').forEach((b) => (b.onclick = () => { act.hire(b.dataset.hire); refresh(true); }));
  }

  function buildbar() {
    const el = $('buildcards');
    const html = Object.entries(STALL_TYPES).map(([key, def], n) => `
      <button class="bcard" data-build="${key}" style="--h:${def.hue}" ${selected === null || st.stalls[selected] || st.cash < def.cost ? 'disabled' : ''}>
        <b>${n + 1}. ${def.name}</b><small>${def.dish} · ${def.blurb}</small><span class="cost">${money(def.cost)}</span>
      </button>`).join('');
    set('build', html, el);
    el.querySelectorAll('[data-build]').forEach((b) => (b.onclick = () => { if (act.build(selected, b.dataset.build)) { refresh(true); } }));
    $('buildhint').textContent = selected === null ? 'Pick an empty dock plot, then choose a stall.' : st.stalls[selected] ? `${STALL_TYPES[st.stalls[selected].type].name} stands here — inspect it on the right.` : `Plot ${selected + 1} chosen. Cash ${money(st.cash)} — pick a stall to raise.`;
  }

  function refresh(force) {
    if (force) for (const k of Object.keys(sig)) delete sig[k];
    hud(); lots(); store(); plots(); inspector(); roster(); buildbar();
  }

  // global click wiring that survives re-renders
  $('plots').addEventListener('click', (e) => {
    const p = e.target.closest('[data-plot]');
    if (!p) return;
    selected = Number(p.dataset.plot);
    refresh(true);
  });
  $('lots').addEventListener('click', (e) => {
    const b = e.target.closest('[data-lot]');
    if (!b) return;
    act.lot(Number(b.dataset.lot), b.dataset.act);
    refresh(true);
  });
  $('btn-open').onclick = () => { act.open(); refresh(true); };
  $('btn-ice').onclick = () => { act.ice(); refresh(true); };

  return {
    update: () => refresh(false),
    get selected() { return selected; },
    set selected(v) { selected = v; refresh(true); },
    showLedger(onContinue) {
      const L = st.ledger;
      $('ledger-title').textContent = `DAY ${L.day} — THE DAWN LEDGER`;
      const max = Math.max(1, ...L.rows.map((r) => r.revenue));
      $('ledger-rows').innerHTML = L.rows.length ? L.rows.map((r) => `
        <div class="lrow"><span>${r.name}</span><div class="bar"><i style="width:${Math.round((r.revenue / max) * 100)}%"></i></div><span>${r.served} served</span><span class="amt">${money(r.revenue)}</span></div>`).join('')
        : '<p class="dim">No stalls stood today. The gulls ate well regardless.</p>';
      $('ledger-totals').innerHTML = `<div class="ltot">
        <div class="kv"><span>Gross takings</span><b class="pos">${money(L.gross)}</b></div>
        ${L.orderBonus ? `<div class="kv"><span>Special order bonus (included above)</span><b>${money(L.orderBonus)}</b></div>` : ''}
        <div class="kv"><span>Dawn auction spend (paid at dawn)</span><b>${money(L.auction)}</b></div>
        <div class="kv"><span>Crew wages</span><b class="neg">−${money(L.wages)}</b></div>
        <div class="kv"><span>Quay rent</span><b class="neg">−${money(L.rent)}</b></div>
        ${L.iceUp ? `<div class="kv"><span>Ice upkeep</span><b class="neg">−${money(L.iceUp)}</b></div>` : ''}
        <div class="kv"><span>Net for the day</span><b class="${L.net >= 0 ? 'pos' : 'neg'}">${money(L.net)}</b></div>
        <div class="kv"><span>Net worth</span><b>${money(L.worth)} / ${money(ECONOMY.goalWorth)}</b></div></div>`;
      $('ledger-note').textContent = L.spoiled > 0 ? `${L.spoiled} crates spoiled in the night air. Fresher ice, fresher profits.` : 'Nothing spoiled. The ice held, the harbor approves.';
      $('btn-nextday').textContent = st.phase === 'ledger' ? `BEGIN DAY ${L.day + 1}` : 'SEE YOUR FATE';
      $('ledger').classList.remove('hidden');
      $('btn-nextday').onclick = () => { $('ledger').classList.add('hidden'); onContinue(); };
    },
    showEnd() {
      const won = st.phase === 'won';
      const lost = st.phase === 'lost';
      $('end-title').textContent = won ? 'HARBOR MASTER OF DAWNBID' : lost ? 'THE HARBOR TAKES ITS DUE' : st.ledger.worth >= 4000 ? 'A GOLDEN ANCHOR' : st.ledger.worth >= 2800 ? 'A SILVER ANCHOR' : 'DRIFTWOOD, BUT AFLOAT';
      $('end-text').textContent = won
        ? `On day ${st.day} your stalls, ice and coin crossed ${money(ECONOMY.goalWorth)}. The Guild stamps your ledger in gold and the quay is yours.`
        : lost
          ? 'The dawn ledger came up short and the Guild reclaims its plots. The gulls, at least, will remember the sushi.'
          : `Ten days gone and the harbor stands at ${money(st.ledger.worth)} — short of the ${money(ECONOMY.goalWorth)} the Guild demanded, but standing.`;
      const served = st.history.reduce((a, L) => a + L.rows.reduce((x, r) => x + r.served, 0), 0);
      const gross = st.history.reduce((a, L) => a + L.gross, 0);
      $('end-stats').innerHTML = `
        <div class="es"><b>${money(netWorth(st))}</b><span>FINAL WORTH</span></div>
        <div class="es"><b>${st.day}</b><span>DAYS</span></div>
        <div class="es"><b>${served}</b><span>SERVED</span></div>
        <div class="es"><b>${money(gross)}</b><span>LIFETIME GROSS</span></div>
        <div class="es"><b>${stars(st.rep)}</b><span>REPUTATION</span></div>`;
      $('end').classList.remove('hidden');
    },
  };
}
