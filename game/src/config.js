// DAWNBID HARBOR — balance and content tables.
// Every number the simulation runs on lives here so the tuning reads top to bottom.

// The six buildable stall types. price = base dish price in $; serve = seconds a
// crew of speed 1.0 needs per customer; appeal feeds the arrival weighting when a
// customer picks a stall; crates = cold-store crates eaten per serve.
export const STALL_TYPES = {
  grill:     { name: 'Ember Grill',  dish: 'Grilled Fish',  cost: 300, price: 26, serve: 3.2, appeal: 1.00, crates: 1, hue: 14,  blurb: 'Charcoal smoke, fast turnover.' },
  sushi:     { name: 'Sushi Bar',    dish: 'Harbor Sushi',  cost: 650, price: 48, serve: 4.6, appeal: 1.25, crates: 1, hue: 199, blurb: 'Premium knives, premium prices.' },
  smoke:     { name: 'Smokehouse',   dish: 'Smoked Eel',    cost: 520, price: 39, serve: 5.2, appeal: 1.05, crates: 1, hue: 262, blurb: 'Slow cure, loyal regulars.' },
  chowder:   { name: 'Chowder Pot',  dish: 'Chowder Bowl',  cost: 280, price: 21, serve: 2.6, appeal: 0.90, crates: 1, hue: 36,  blurb: 'Cheap, hot, never empty.' },
  tea:       { name: 'Pearl Tea',    dish: 'Pearl Tea',     cost: 410, price: 24, serve: 2.2, appeal: 0.95, crates: 0, hue: 322, blurb: 'No fish needed, quick cups.' },
  crab:      { name: 'Crab Shack',   dish: 'Crab Platter',  cost: 590, price: 44, serve: 4.9, appeal: 1.15, crates: 2, hue: 4,   blurb: 'A spectacle on a tray.' },
};

export const PRICE_MODES = {
  cheap:  { label: 'CHEAP',  mult: 0.8,  demand: 1.3,  rep: 0.6 },
  fair:   { label: 'FAIR',   mult: 1.0,  demand: 1.0,  rep: 0.2 },
  pricey: { label: 'PRICEY', mult: 1.35, demand: 0.72, rep: -0.3 },
};

// The crew market. wage is paid every night; speed multiplies serve rate;
// trait stalls get a further 1.25x when the named crew works that stall type.
export const CREW = [
  { id: 'mara',  name: 'Mara Voss',  role: 'Head Griller', wage: 42, speed: 1.55, trait: 'grill', traitLabel: 'Ember hands: Grill +25%' },
  { id: 'tomas', name: 'Tomas Beck', role: 'Fishmonger',   wage: 38, speed: 1.30, trait: 'sushi', traitLabel: 'Knife artist: Sushi +25%' },
  { id: 'ilsa',  name: 'Ilsa Fern',  role: 'Tea Brewer',   wage: 34, speed: 1.40, trait: 'tea',   traitLabel: 'Pearl whisperer: Tea +25%' },
  { id: 'oka',   name: 'Oka Lindt',  role: 'Smoker',       wage: 36, speed: 1.25, trait: 'smoke', traitLabel: 'Patient cure: Smokehouse +25%' },
  { id: 'ren',   name: 'Ren Kato',   role: 'Crab Wrangler', wage: 40, speed: 1.35, trait: 'crab', traitLabel: 'Claw tamer: Crab Shack +25%' },
  { id: 'bea',   name: 'Bea Marsh',  role: 'All-Rounder',  wage: 30, speed: 1.20, trait: null,    traitLabel: 'Steady hands anywhere' },
];

export const SPECIES = ['Bluefin Lot', 'Coral Snapper', 'Golden Mackerel', 'Reef Squid', 'Amberjack', 'Pearl Oysters', 'King Crab', 'Silver Eel'];

export const WEATHERS = [
  { id: 'clear',   label: 'Clear Dawn',   demand: 1.0,  decay: 1.0 },
  { id: 'breeze',  label: 'Sea Breeze',   demand: 1.12, decay: 1.0 },
  { id: 'squall',  label: 'Noon Squall',  demand: 0.62, decay: 0.8 },
  { id: 'heat',    label: 'Heatwave',     demand: 0.9,  decay: 1.7 },
  { id: 'festival', label: 'Regatta Day', demand: 1.45, decay: 1.0 },
];

export const ECONOMY = {
  startCash: 900,
  rent: 120,
  goalWorth: 5000,
  goalDay: 10,
  storeBase: 60,       // cold-store crates before the ice upgrade
  storeIceBonus: 40,
  iceUpgradeCost: 350,
  iceUpkeep: 15,
  levelCostMult: 0.6,  // upgrading a stall costs this share of its build cost
  daySeconds: 78,      // selling time per day at 1x, auction excluded
};
