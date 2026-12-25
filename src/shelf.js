import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Book-Swap Shelf (run 102, god mandate) — a little free library
// Muse keeps at the library steps (the GJ Block at RR): a roofed
// wooden shelf of other people's finished books, one featured title
// turned face-out each day. Take it home, bring it back tomorrow for
// the next reader, or read the first page standing there. Nobody
// keeps accounts except the shelf, and the shelf is generous: the
// whole arrangement runs on books coming back changed by having been
// read. Open in daylight and drizzle alike — it has a little roof,
// and so, for a minute, do you.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const BOOKS = [
  { title: 'The Last Local to Majestic', author: 'R. Chandran', spine: '#c94f2e',
    first: 'The 11:47 was late, as always, and Meera had decided to be glad about it.' },
  { title: 'Monsoon Arithmetic', author: 'S. Iyer', spine: '#2e7f86',
    first: 'Rain, divided by one umbrella, equals two people getting wet politely.' },
  { title: 'A Field Guide to Campus Dogs', author: 'The Hostel Committee', spine: '#e8a13a',
    first: 'Biscuit is not begging. Biscuit is conducting a survey, and you are failing it.' },
  { title: 'The Night the Code Worked', author: 'A. Rao', spine: '#3a5f9e',
    first: 'At 3 a.m. the program compiled, and nobody in the lab dared to breathe first.' },
  { title: 'Filter Coffee and Other Rituals', author: 'M. Krishnan', spine: '#7a4a2e',
    first: 'The davara was too hot to hold, which was, of course, the entire point.' },
  { title: 'How to Lose a Kite Gracefully', author: 'P. Nair', spine: '#d97ba6',
    first: 'The string parted with a tiny sigh, and the sky kept what it was given.' },
  { title: 'The Exam Hall at Dawn', author: 'V. Shetty', spine: '#5a4a8a',
    first: 'Silence, before a paper, has a texture — like chalk dust and held breath.' },
  { title: 'Letters Never Posted', author: 'Anonymous', spine: '#7fae5a',
    first: 'Dear whoever finds this: the postbox was right there. I just was not ready.' },
  { title: 'The Lake Keeps Its Own Hours', author: 'K. Aunty', spine: '#466f52',
    first: 'The kingfisher arrives before the walkers, and leaves before the excuses.' },
  { title: 'A Short History of the Adda', author: 'The Evening Regulars', spine: '#b4825a',
    first: 'Every song circle begins the same way: somebody hums, and nobody admits it.' },
  { title: 'The Parakeets of the Library Steps', author: 'Mithu (dictated)', spine: '#3f9e4d',
    first: 'Green is not a colour. Green is an hour, twice a day, and we keep it.' },
  { title: 'Notes in the Margin', author: 'Two Readers, Alternating', spine: '#8a6a48',
    first: 'Page 41: "this part made me think of you." Page 42, different pen: "which you?"' },
  { title: 'The Rangoli Before Dawn', author: 'Whoever Comes First', spine: '#e8871e',
    first: 'The outer ring is unfinished on purpose. That part is for you.' },
  { title: 'How the Campus Wakes', author: 'M.', spine: '#26303a',
    first: 'First the dogs, then the parakeets, then the chai stall, then — reluctantly — us.' },
];
export function bookFor(day) {
  const t = Date.parse(`${day}T12:00:00Z`);
  const idx = Number.isFinite(t) ? Math.floor(t / 86400000) : 0;
  return BOOKS[((idx % BOOKS.length) + BOOKS.length) % BOOKS.length];
}

export function sanitizeShelf(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '';
  const holding = BOOKS.some(b => b.title === r.holding) ? r.holding : '';
  const lastLeft = BOOKS.some(b => b.title === r.lastLeft) ? r.lastLeft : '';
  return { taken: n(r.taken), left: n(r.left), read: n(r.read),
    lastTake: day(r.lastTake), lastLeave: day(r.lastLeave), lastRead: day(r.lastRead),
    holding, holdingDay: holding ? day(r.holdingDay) : '', lastLeft };
}

export function createShelf(deps) {
  const { scene, world, spatial, player, api, state, save, say,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const rr = api.campus === 'rr';
  const todayKey = () => today?.() ?? dayKeyOf();
  const S = () => {
    const st = (state.shelf ??= sanitizeShelf(null));
    // Future-dated days (clock skew / damaged save) clamp to today, or
    // today refarms and tomorrow pays again (postbox run-93 class).
    const t = todayKey();
    for (const k of ['lastTake', 'lastLeave', 'lastRead', 'holdingDay'])
      if (st[k] > t) st[k] = t;
    return st;
  };
  S();
  const hour = () => getHour?.() ?? 11;
  const awake = () => hour() >= 7 && hour() < 21;
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const canLeave = () => { const s = S(); return !!s.holding && s.holdingDay < todayKey(); };
  const spent = () => {
    const s = S(), t = todayKey();
    return s.lastTake === t && s.lastRead === t && (s.lastLeave === t || !canLeave());
  };

  function clearSpot(cx, cz) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 1.6) continue;
        // The whole shelf must lie clear, not just its centre (run 101):
        // sample the rim for carriageway, solids and slope.
        let rimClear = true;
        for (let k = 0; k < 12 && rimClear; k++) {
          const a = (k / 12) * Math.PI * 2;
          const px = x + Math.sin(a) * 1.05, pz = z + Math.cos(a) * 1.05;
          const py = spatial.groundAt(px, pz);
          if (Math.abs(py - y) > 0.35) rimClear = false;
          else if (spatial.solidAt?.(px, pz, py + 0.5) > 0) rimClear = false;
          else if (roadClearance(world, px, pz).clearance < 0.05) rimClear = false;
        }
        if (!rimClear) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 1.0, y + 0.1, y + 1.8);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return null;
  }

  const home = place(rr ? 'Golden Jubilee Block' : 'PESU Library') ??
    place('PESU Library') ?? place('Golden Jubilee Block') ??
    place('Plaza') ?? place('PES Lawn');
  const spot = home && clearSpot(home.x + 6, home.z + 6);
  const at = spot ? { ...spot, name: 'The Book-Swap Shelf' } : null;

  // The shelf itself: two posts, two boards, a little pitched roof,
  // a row of coloured spines, today's book face-out on a stand, and
  // a gap where your returned book stands on the day you leave it.
  let group = null, featured = null, yourBook = null, featuredMat = null, yourMat = null;
  let shownDay = '';
  if (at) {
    group = new THREE.Group(); group.name = 'book-swap-shelf';
    const wood = new THREE.MeshLambertMaterial({ color: '#8a6a48' });
    const darkWood = new THREE.MeshLambertMaterial({ color: '#6b4f33' });
    const box = (w, h, d, mat, x, y, z, rz = 0) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.position.set(x, y, z); m.rotation.z = rz;
      m.castShadow = true; m.receiveShadow = true; group.add(m); return m;
    };
    box(0.09, 1.7, 0.09, darkWood, -0.62, 0.85, 0);
    box(0.09, 1.7, 0.09, darkWood, 0.62, 0.85, 0);
    box(1.4, 0.06, 0.42, wood, 0, 0.55, 0);
    box(1.4, 0.06, 0.42, wood, 0, 1.12, 0);
    box(1.4, 1.15, 0.05, darkWood, 0, 0.95, -0.2);
    box(0.85, 0.05, 0.6, darkWood, -0.36, 1.82, 0, 0.42);
    box(0.85, 0.05, 0.6, darkWood, 0.36, 1.82, 0, -0.42);
    // Spines of the permanent residents, both boards.
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (const boardY of [0.58, 1.15]) {
      let x = -0.6;
      while (x < 0.42) {
        const w = 0.045 + rnd() * 0.04, h = 0.3 + rnd() * 0.12;
        const mat = new THREE.MeshLambertMaterial({
          color: BOOKS[Math.floor(rnd() * BOOKS.length)].spine });
        const b = box(w, h, 0.26, mat, x + w / 2, boardY + h / 2, 0);
        if (rnd() < 0.12) b.rotation.z = 0.14;
        x += w + 0.012;
      }
    }
    featuredMat = new THREE.MeshLambertMaterial({ color: '#c94f2e' });
    featured = box(0.3, 0.42, 0.05, featuredMat, 0.48, 1.36, 0.1);
    featured.name = 'shelf-featured';
    featured.rotation.x = -0.18;
    yourMat = new THREE.MeshLambertMaterial({ color: '#7fae5a' });
    yourBook = box(0.07, 0.36, 0.27, yourMat, 0.56, 0.76, 0);
    yourBook.name = 'shelf-your-book';
    yourBook.visible = false;
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
    spatial.addSolid?.([at.x, at.z, 0.55], at.y - 0.2, at.y + 1.9);
  }

  function dressShelf() {
    const t = todayKey();
    if (!group || shownDay === t) return;
    shownDay = t;
    const s = S(), book = bookFor(t);
    featuredMat?.color.set(book.spine);
    // The face-out copy is one physical book: it is not on the stand
    // while it is in your bag (the 14-day cycle can make today's
    // title the one you are holding) or standing returned below.
    if (featured) featured.visible = s.lastTake !== t && s.holding !== book.title &&
      !(s.lastLeave === t && s.lastLeft === book.title);
    if (yourBook) yourBook.visible = s.lastLeave === t;
    const returned = BOOKS.find(b => b.title === s.lastLeft);
    if (yourMat && s.lastLeave === t && returned) yourMat.color.set(returned.spine);
  }
  dressShelf();

  let cd = 0, seenDay = '', refuseCd = 0, panelDay = '';
  let seenState = S();
  function syncTimeline() {
    if (state.shelf === seenState) return false;
    seenState = S();
    cd = 0; seenDay = ''; refuseCd = 0; shownDay = ''; panelDay = '';
    dressShelf();
    if (api.panelKind === 'shelf') closePanel();
    return true;
  }
  const sh = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (spent()) return null; // spent day yields F entirely (run 99 rule)
    if (!at || cd > 0 || !awake() || busy() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    return d < 3.6 && Math.abs(at.y - player.pos.y) < 3 ? { d } : null;
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey(), book = bookFor(t);
    panelDay = t;
    const took = s.lastTake === t, left = s.lastLeave === t, read = s.lastRead === t;
    openPanel('shelf', `
      <h3>The Book-Swap Shelf</h3>
      <p class="gp-sub">today, face-out: <i>${book.title}</i> · ${book.author}</p>
      <p class="gp-note">Take a book, leave a book, or just read the first page and put it back kinder. Nobody checks. That is the whole system, and it has worked for years.${s.holding ? ` You are holding <i>${s.holding}</i>${canLeave() ? ' — it can go back today, for whoever is next.' : ' — read it tonight; it goes back tomorrow.'}` : ''}${left ? ' Your book is standing on the lower shelf.' : ''}</p>
      <button data-act="sh-take"><span>Take <i>${book.title}</i> home${took ? ' (done today)' : ''}</span><small>1</small></button>
      <button data-act="sh-leave"><span>Leave ${s.holding ? `<i>${s.holding}</i>` : 'a book'} for the next reader${left ? ' (done today)' : ''}</span><small>2</small></button>
      <button data-act="sh-read"><span>Read the first page standing here${read ? ' (done today)' : ''}</span><small>3</small></button>
      <button data-act="sh-leave-panel"><span>Just browsing</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 5.5 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld() || far || !awake() ||
      player.vehicle || player.flying || player.seat || player.swimming;
  }

  function museBeside() {
    const mp = api.muse?.person?.();
    return !!(state.muse?.met && mp &&
      Math.hypot(mp.x - player.pos.x, mp.z - player.pos.z) < 14 &&
      Math.abs((mp.y ?? player.pos.y) - player.pos.y) < 4);
  }

  function refuseSay(msg) { if (refuseCd > 0) return; refuseCd = 4; say(msg); }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true; // stale panel click on a new timeline
    const s = S(), t = todayKey(), book = bookFor(t);
    if (a === 'sh-leave-panel') { cd = 6; closePanel(); return true; }
    if (!['sh-take', 'sh-leave', 'sh-read'].includes(a)) return false;
    if (panelDay && panelDay !== t) {
      // Real midnight rolled under the open panel: it named
      // yesterday's book, so no choice here may land on today's.
      say('Midnight turned the shelf over — a new book is face-out now. Come and see it properly.');
      cd = 6; closePanel(); return true;
    }
    if (a === 'sh-take' && s.lastTake === t) {
      refuseSay('One book a day — the shelf trusts you, and trust has a pace.'); return true;
    }
    if (a === 'sh-take' && s.lastLeave === t && s.lastLeft === book.title) {
      refuseSay(`You only just stood ${book.title} back there. It is the next reader's turn with that copy — yours comes tomorrow.`); return true;
    }
    if (a === 'sh-take' && s.holding) {
      refuseSay(`You are still holding ${s.holding}. Leave it back first — one reader, one book, that is the arrangement.`); return true;
    }
    if (a === 'sh-read' && s.lastRead === t) {
      refuseSay('You have read today\u2019s first page. The second page is for tonight, or for tomorrow\u2019s reader.'); return true;
    }
    if (a === 'sh-leave') {
      if (s.lastLeave === t) {
        refuseSay('Your book is already standing there. Somebody will find it by evening.'); return true;
      }
      if (!s.holding) {
        refuseSay('You have no shelf book to leave yet — take today\u2019s home first, and bring it back read.'); return true;
      }
      if (!canLeave()) {
        refuseSay(`You only just took ${s.holding}. Read it tonight; the shelf wants it back changed, not returned.`); return true;
      }
    }
    if (worldMovedOn()) {
      say('The day moved on — the shelf keeps its own hours, and they just ended.');
      cd = 6; closePanel(); return true;
    }
    if (api.rewardsOff?.()) {
      refuseSay('You browse, and it is lovely, and uncounted. (Rewards paused — nothing taken, nothing marked.)');
      return true;
    }
    const beside = museBeside();
    if (a === 'sh-take') {
      s.lastTake = t; s.taken++;
      s.holding = book.title; s.holdingDay = t;
      api.gainXp(4, 'the book-swap shelf');
      say(beside
        ? `You take ${book.title} down. Muse, beside you, nods at the choice like she shelved it face-out herself. Perhaps she did.`
        : `You take ${book.title} home. Inside the cover, in pencil: "return me read." Fair enough.`);
    } else if (a === 'sh-leave') {
      const title = s.holding;
      s.lastLeave = t; s.left++; s.holding = ''; s.holdingDay = ''; s.lastLeft = title;
      api.gainXp(5, 'the book-swap shelf');
      if (beside) api.muse?.hearShelf?.();
      say(beside
        ? `You stand ${title} back on the shelf. Muse straightens it a degree, the way you straighten a picture in a house you love.`
        : `You stand ${title} back on the shelf, a pencil note inside the cover for whoever is next. By evening it will be gone. That is the system working.`);
    } else {
      s.lastRead = t; s.read++;
      api.gainXp(2, 'the book-swap shelf');
      say(`First page of ${book.title}: "${book.first}" You put it back exactly as found. Almost exactly.`);
    }
    shownDay = ''; dressShelf();
    sound?.blip?.('ok');
    cd = 6; save(); closePanel(); return true;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind !== 'shelf') return;
    // Only labelled digits act; leave is Esc (run 99 rule).
    if (e.code === 'Digit1') act('sh-take');
    else if (e.code === 'Digit2') act('sh-leave');
    else if (e.code === 'Digit3') act('sh-read');
  });

  api.onPanelClose?.(kind => { if (kind === 'shelf') cd = Math.max(cd, 6); });

  function diaryHtml() {
    syncTimeline();
    const s = S(), book = bookFor(todayKey());
    return `<p class="gp-note"><b>The Book-Swap Shelf</b> — a little free library at the ${rr ? 'GJ Block' : 'library steps'}, one book face-out each day, open till nine, roofed against drizzle. Today: <i>${book.title}</i>. ${s.taken || s.left || s.read
      ? `You have taken ${s.taken}, left ${s.left} for the next reader and read ${s.read} first page${s.read === 1 ? '' : 's'} standing there.${s.holding ? ` Currently holding <i>${s.holding}</i>.` : ''}`
      : 'Take a book, leave a book. Nobody checks. That is the whole system.'}</p>`;
  }

  return Object.assign(sh, {
    nearest, act, diaryHtml,
    promptText() {
      const s = S(), t = todayKey(), book = bookFor(t);
      if (s.holding && s.holdingDay === t)
        return `The Book-Swap Shelf — holding ${s.holding}, back tomorrow`;
      if (canLeave()) return `The Book-Swap Shelf — ${s.holding} can go back today`;
      if (s.lastLeave === t && s.lastTake !== t && s.lastLeft !== book.title)
        return `The Book-Swap Shelf — your book is standing there; today: ${book.title}`;
      if (s.lastLeave === t) return 'The Book-Swap Shelf — your book is standing there';
      return `The Book-Swap Shelf — today: ${book.title}`;
    },
    interact() { if (!nearest()) return false; seenDay = todayKey(); return open(); },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      refuseCd = Math.max(0, refuseCd - dt);
      dressShelf();
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 180;
      // First sighting of the day: the shelf announces itself.
      if (mode === 'play' && awake() && d < 18 && d > 7.5 &&
          Math.abs(at.y - player.pos.y) < 4 &&
          seenDay !== todayKey() && !player.vehicle && !player.seat &&
          !player.swimming && !player.flying && !busy() && !dialogueBusy?.()) {
        seenDay = todayKey();
        const s = S(), t = todayKey();
        if (spent() || s.lastTake === t) {
          // Already taken / spent today: the shelf does not pitch
          // a book that is in your bag or a day already lived.
        } else if (canLeave()) {
          say(`At the ${rr ? 'GJ Block' : 'library steps'}, the Book-Swap Shelf is waiting — ${s.holding} can go back today, for whoever is next.`);
        } else {
          say(`At the ${rr ? 'GJ Block' : 'library steps'}, the Book-Swap Shelf has a new book face-out — ${bookFor(t).title}. Take it home; bring it back read.`);
        }
      }
    },
  });
}
