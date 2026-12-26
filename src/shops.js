import { hint, touchMode } from './touch.js';
import { esc } from './util.js';

// Campus shops, food and drinks. Walk up to a real campus food spot, press F, buy from a
// monochrome menu, eat/drink it there (animation + held prop) or take it away in the
// inventory (I to consume later, phone to browse). Prices are student-realistic rupees;
// menus are generic Bengaluru canteen fare, not any real vendor's price list.

export const ITEMS = {
  dosa:      { name: 'Masala dosa',        price: 60,  kind: 'food',  hunger: 46, thirst: -4, energy: 8,  held: 'plate', desc: 'Crisp, ghee, chutney' },
  idli:      { name: 'Idli-vada (2 pc)',   price: 40,  kind: 'food',  hunger: 34, thirst: -2, energy: 6,  held: 'plate', desc: 'Sambar dip' },
  maggi:     { name: 'Masala maggi',       price: 50,  kind: 'food',  hunger: 38, thirst: -6, energy: 10, held: 'plate', desc: 'Hostel classic' },
  bun:       { name: 'Bun nippat',         price: 25,  kind: 'food',  hunger: 18, thirst: -3, energy: 4,  held: 'plate', desc: 'Crunchy, spicy' },
  sandwich:  { name: 'Grilled sandwich',   price: 70,  kind: 'food',  hunger: 42, thirst: -3, energy: 8,  held: 'plate', desc: 'Mint chutney' },
  biryani:   { name: 'Veg biryani',        price: 110, kind: 'food',  hunger: 72, thirst: -8, energy: 14, held: 'plate', desc: 'Full meals energy' },
  thali:     { name: 'Mess thali',         price: 80,  kind: 'food',  hunger: 78, thirst: 6,  energy: 16, held: 'plate', desc: 'Rice, sambar, sabzi, curd' },
  puff:      { name: 'Veg puff',           price: 20,  kind: 'food',  hunger: 15, thirst: -2, energy: 3,  held: 'plate', desc: 'Flaky pocket rocket' },
  coffee:    { name: 'Filter coffee',      price: 20,  kind: 'drink', hunger: 2,  thirst: 26, energy: 16, held: 'cup', boost: [45, 0.16], desc: 'Davara-tumbler strong' },
  tea:       { name: 'Masala tea',         price: 15,  kind: 'drink', hunger: 2,  thirst: 24, energy: 10, held: 'cup', boost: [30, 0.08], desc: 'Kadak' },
  juice:     { name: 'Mosambi juice',      price: 50,  kind: 'drink', hunger: 6,  thirst: 52, energy: 10, held: 'cup', desc: 'Fresh pressed' },
  lassi:     { name: 'Sweet lassi',        price: 60,  kind: 'drink', hunger: 20, thirst: 44, energy: 8,  held: 'cup', desc: 'Thick curd' },
  soda:      { name: 'Jeera soda',         price: 30,  kind: 'drink', hunger: 0,  thirst: 38, energy: 6,  held: 'cup', boost: [20, 0.06], desc: 'Fizzy reset' },
  energy:    { name: 'Energy drink',       price: 99,  kind: 'drink', hunger: -4, thirst: 30, energy: 34, held: 'cup', boost: [60, 0.3], desc: 'Internals fuel' },
  water:     { name: 'Water bottle 1L',    price: 20,  kind: 'drink', hunger: 0,  thirst: 70, energy: 2,  held: 'cup', desc: 'Hydrate or diedrate' },
  cigarette: { name: 'Cigarette (single)', price: 15, kind: 'smoke', hunger: -2, thirst: -5, energy: 7, held: 'cig', desc: 'Sutta break' },
  chocolate: { name: 'Chocolate bar',      price: 40,  kind: 'food',  hunger: 14, thirst: -2, energy: 18, held: 'plate', boost: [25, 0.1], desc: 'Mood repair' },
};

// Shopfronts are named places in the baked world; menus differ by kind of spot.
const SHOP_DEFS = {
  ec: [
    { place: 'Pixel Park Food Court', vendor: 'Food court anna', greet: 'Swalpa adjust maadi, dosa in two minutes!', r: 18, menu: ['dosa', 'idli', 'sandwich', 'juice', 'coffee', 'lassi'] },
    { place: 'Vakula Canteen', vendor: 'Mess in-charge', greet: 'Thali ready. ID card ready?', r: 18, menu: ['thali', 'biryani', 'idli', 'tea', 'water'] },
    { place: 'Mini Canteen', vendor: 'Mini canteen aunty', greet: 'Maggi or bun nippat, maga?', r: 16, menu: ['maggi', 'bun', 'puff', 'tea', 'soda', 'chocolate'] },
    { place: 'PES FOOD POINT', vendor: 'Food point anna', greet: 'Match break? Quick bite, quick!', r: 9, menu: ['bun', 'puff', 'soda', 'juice', 'water'] },
    { place: 'Food Truck', vendor: 'Truck chef', greet: 'Today special is selling out, boss.', r: 10, menu: ['sandwich', 'maggi', 'energy', 'soda', 'chocolate'] },
    { place: 'Roshni Pan and Tea Stall', vendor: 'Roshni stall anna', greet: 'Chai, pan, sutta break?', r: 14, at: { x: -22, z: 672, name: 'Roshni Pan and Tea Stall' }, menu: ['tea', 'bun', 'puff', 'soda', 'cigarette'] },
    { place: 'MRD Student Center', vendor: 'MRD counter', greet: 'Gym first or coffee first?', r: 20, menu: ['coffee', 'energy', 'juice', 'sandwich', 'water'] },
  ],
  rr: [
    { place: 'PES Food Court', vendor: 'Food court anna', greet: 'Dosa, meals, juice — full set!', r: 18, menu: ['dosa', 'thali', 'idli', 'juice', 'coffee', 'lassi'] },
    { place: 'South Thindies', vendor: 'Thindies master', greet: 'Hot idli, fresh chutney!', r: 14, menu: ['idli', 'dosa', 'coffee', 'tea', 'bun'] },
    { place: 'Student Lounge', vendor: 'Lounge counter', greet: 'Coffee and a corner seat?', r: 14, menu: ['coffee', 'tea', 'sandwich', 'chocolate', 'energy'] },
    { place: 'Sutta Galli Road', vendor: 'Galli stall anna', greet: 'Tea, bun, full adda scene.', r: 16, menu: ['tea', 'bun', 'puff', 'maggi', 'soda', 'cigarette'] },
  ],
};

const SPORT_HELD = ['bat', 'ball', 'racket', 'paddle', 'carrom'];
const FOOD_HELD = ['cup', 'plate', 'cig'];

export function createShops(deps) {
  const { api, state, save, spend, say, dialogue, openPanel, closePanel, place, player, sound, campus } = deps;
  const inr = api.inr;
  const shops = (SHOP_DEFS[campus?.id ?? api.campus] ?? SHOP_DEFS.ec)
    .map(def => ({ ...def, at: def.at ?? place(def.place) }))
    .filter(s => s.at)
    .map(s => {
      // Match the physical vendor NPC the crowd spawned at this food place, if any:
      // the menu then speaks in their name and greetings come from where they stand.
      const v = (deps.crowd?.vendors ?? []).find(v => v.place?.toLowerCase() === s.at.name.toLowerCase());
      return { ...s, x: s.at.x, z: s.at.z, name: s.at.name, greetCd: 0,
        vendor: v?.p?.name ? `${v.p.name} · vendor` : s.vendor, vx: v?.x, vz: v?.z };
    });
  // A campus with no named food places still gets one stall at spawn so the system works.
  if (!shops.length && deps.world?.spawn) {
    shops.push({ place: 'Campus stall', name: 'Campus stall', vendor: 'Stall anna', greet: 'Tea? Dosa?', r: 8, menu: ['dosa', 'coffee', 'tea', 'bun', 'water'], x: deps.world.spawn.x + 6, z: deps.world.spawn.z + 6 });
  }
  let heldT = 0;

  const distTo = s => Math.hypot(player.pos.x - s.x, player.pos.z - s.z);
  function nearest(maxExtra = 0) {
    if (player.vehicle || player.flying) return null;
    let best = null, bd = Infinity;
    for (const s of shops) {
      const d = distTo(s);
      if (d < s.r + maxExtra && d < bd) { bd = d; best = s; }
    }
    return best ? { shop: best, dist: bd } : null;
  }

  function consume(id, { quiet = false } = {}) {
    const it = ITEMS[id];
    if (!it) return false;
    state.hunger = Math.max(0, Math.min(100, state.hunger + (it.hunger || 0)));
    state.thirst = Math.max(0, Math.min(100, state.thirst + (it.thirst || 0)));
    state.energy = Math.max(0, Math.min(100, state.energy + (it.energy || 0)));
    // What goes in… comfort (run 45) falls as hunger/thirst are filled.
    state.comfort = Math.max(0, Math.min(100, (state.comfort ?? 85) - Math.max(0, it.thirst || 0) * 0.16 - Math.max(0, it.hunger || 0) * 0.05));
    if (it.boost) api.boost(it.boost[0], it.boost[1]);
    state.meals = (state.meals || 0) + 1;
    // A mid-game drink is fine; swapping the bat/racket/paddle/ball or
    // the carrom stance for a cup is not (run 55: only 'bat' was guarded,
    // so I-key eating deleted the other stances for the rest of the game).
    if (!SPORT_HELD.includes(player.held)) { player.held = it.held; heldT = 6; }
    player.act?.(it.kind === 'smoke' ? 'smoke' : it.kind === 'drink' ? 'drink' : 'eat', it.kind === 'smoke' ? 8 : 2.6);
    sound?.blip?.(it.kind === 'drink' ? 'drink' : 'eat');
    if (!quiet) say(it.kind === 'smoke' ? 'Sutta break. Chai next?' : `${it.name} · ${it.kind === 'drink' ? 'thirst' : 'hunger'} restored${it.boost ? ' · boost!' : ''}`);
    save(); api.refreshHud(true);
    return true;
  }
  function buy(shop, id, takeaway = false) {
    const it = ITEMS[id];
    if (!it || !shop?.menu.includes(id)) return false;
    if (takeaway && (state.inventory[id] || 0) >= 99) { say(`Bag already holds 99 × ${it.name}`); sound?.blip?.('deny'); return false; }
    if (!spend(it.price)) { say(`Not enough cash — ${it.name} is ${inr(it.price)}`); sound?.blip?.('deny'); return false; }
    sound?.blip?.('buy');
    if (takeaway) {
      state.inventory[id] = Math.min(99, (state.inventory[id] || 0) + 1);
      say(`${it.name} packed · ${touchMode() ? 'tap Eat' : 'press I'} to consume`);
      save(); api.refreshHud(true);
    } else {
      dialogue(shop.vendor, 'Enjoy! Come again.', 2.4);
      consume(id);
    }
    api.onShopBuy?.(shop, id);
    return true;
  }
  function open(shop) {
    const rows = shop.menu.map(id => {
      const it = ITEMS[id], have = state.inventory[id] || 0;
      const fx = [it.hunger > 4 ? `HUN+${it.hunger}` : '', it.thirst > 4 ? `THR+${it.thirst}` : '', it.energy > 8 ? `ENG+${it.energy}` : '', it.boost ? 'BOOST' : ''].filter(Boolean).join(' ');
      return `<button data-buy="${id}" ${state.cash < it.price ? 'disabled' : ''}>
        <span>${esc(it.name)}${have ? ` <small>×${have} in bag</small>` : ''}<br><small>${esc(it.desc)} · ${fx}</small></span>
        <span>${inr(it.price)}<br><small>eat here</small></span></button>
        <button data-pack="${id}" ${state.cash < it.price ? 'disabled' : ''}><span><small>↳ take away</small></span><small>${inr(it.price)}</small></button>`;
    }).join('');
    openPanel('shop', `
      <h3>${esc(shop.name)}</h3>
      <p class="gp-sub">${esc(shop.vendor)} · wallet ${inr(state.cash)}</p>
      ${rows}
      <button data-close><span>Leave</span><small>Esc</small></button>
      <p class="gp-note">Food restores hunger, drinks restore thirst. Coffee and energy drinks boost sprint and stamina. I consumes from your bag.</p>`);
    const panel = document.querySelector('.gp-panel');
    panel.onclick = e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.close != null) { closePanel(); return; }
      const id = b.dataset.buy || b.dataset.pack;
      if (id && buy(shop, id, !!b.dataset.pack)) open(shop); // re-render prices/wallet
    };
    dialogue(shop.vendor, shop.greet, 3.6);
    player.lookTarget = { x: shop.vx ?? shop.x, z: shop.vz ?? shop.z, t: (player.time ?? 0) + 3 };
  }
  /** I key / phone: consume the most-needed item in the bag. */
  function quickConsume() {
    const ids = Object.keys(state.inventory).filter(id => ITEMS[id] && state.inventory[id] > 0);
    if (!ids.length) { say(`Bag is empty — visit a canteen ${hint('F', '· Interact')}`); return false; }
    const need = state.thirst < state.hunger ? 'thirst' : 'hunger';
    ids.sort((a, b) => (ITEMS[b][need] || 0) - (ITEMS[a][need] || 0));
    const id = ids[0];
    state.inventory[id]--;
    if (!state.inventory[id]) delete state.inventory[id];
    save();
    return consume(id);
  }

  return {
    shops, ITEMS, nearest, open, buy, consume, quickConsume,
    update(dt, mode) {
      // Only clear our own food prop: a timer armed before a game started
      // used to delete the stance prop when it expired mid-game.
      if (heldT > 0 && (heldT -= dt) <= 0 && FOOD_HELD.includes(player.held)) player.held = null;
      if (mode !== 'play' || player.vehicle) return;
      for (const s of shops) {
        s.greetCd = Math.max(0, s.greetCd - dt);
        if (s.greetCd <= 0 && distTo(s) < Math.min(s.r, 9)) {
          s.greetCd = 45;
          dialogue(s.vendor, s.greet, 3.2);
          deps.crowd?.reactNear?.(s.vx ?? s.x, s.vz ?? s.z, 7, 'wave', 2);
        }
      }
    },
  };
}
