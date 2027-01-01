import { LOOKS, normalizeLook } from './player.js';
import { CAMPUS, CAMPUSES } from './campus.js';
import { touchMode } from './touch.js';
import { setMouseCapture } from './capture.js';
import { esc } from './util.js';

const $ = id => document.getElementById(id);

export function createUI({ world, player, spectator, settings, store, applyQuality, paintGround, spatial, setMode, setCreative, drop }) {
  const title = $('title'), hud = $('hud'), banner = $('banner'), panel = $('panel'), panelBody = $('panel-body');
  const mini = $('minimap'), mctx = mini.getContext('2d'), clock = $('clock'), hint = $('hint');
  const [bx0, bz0, bx1] = world.bounds;
  const mapCanvas = paintGround(world, 1600, { map: true });
  const mpx = mapCanvas.width / (bx1 - bx0);
  let mode = 'title', placeT = 0, curPlace = -2, bannerTimer = 0, playT = 0, panelKind = null, returnTo = 'play';
  // The campus banner polygon is the rank-4 place (bake.mjs). Look it up
  // by rank: surgical place appends since run 185 mean it is no longer
  // the last entry, and indexing by position silently tested a shop.
  const campusPlace = world.places.findIndex(p => p.rank === 4);
  let gameplay = null, touch = null;

  // ---------- title ----------
  const scripted = new URLSearchParams(location.search).has('step') || new URLSearchParams(location.search).has('shot');
  /** Full screen, and the mouse steers the camera. Needs the click that started play.
      Live input decides, not the pointer the device booted with: an iPad with a
      mouse/keyboard attached pointer-locks like a laptop (drag-look remains the
      fallback where the browser refuses); finger play never locks. */
  function requestFullscreen() {
    if (scripted && !window.__allowImmerse) return; // probes stub the APIs and opt in
    try {
      const root = document.documentElement;
      if (document.fullscreenElement || document.webkitFullscreenElement) return;
      if (root.requestFullscreen) {
        if (document.fullscreenEnabled === false) return;
        // navigationUI:'hide' asks iPad Safari to drop its bars; older
        // engines reject the options object, so retry plain on refusal.
        root.requestFullscreen({ navigationUI: 'hide' })?.catch?.(() => root.requestFullscreen()?.catch?.(() => {}));
      } else root.webkitRequestFullscreen?.(); // iPadOS < 16.4
    } catch { /* refused without a gesture */ }
  }
  function immerse() {
    if (touchMode()) { // finger play: fullscreen where supported, never capture/lock
      setMouseCapture(false);
      requestFullscreen();
      return;
    }
    // Mouse play captures immediately — cursor hidden, free mouse-look —
    // because iPadOS Safari has no Pointer Lock API to wait for (capture.js).
    // Where lock exists it is still requested; capture is then just the
    // cursor-hide class and the unlocked delta path stays unread.
    setMouseCapture(true);
    requestFullscreen();
    if (scripted && !window.__allowImmerse) return;
    const gl = $('gl');
    try { if (gl.requestPointerLock && document.pointerLockElement !== gl) gl.requestPointerLock()?.catch?.(() => {}); }
    catch { /* refused (e.g. too soon after an Esc exit); capture already covers look */ }
  }
  function releaseLook() {
    setMouseCapture(false);
    if (document.pointerLockElement) document.exitPointerLock();
  }
  // Leaving fullscreen (iPad swipe-down, Esc) or losing a real lock hands
  // the cursor back; the next click into the game re-immerses.
  let wasFullscreen = false, hadLock = false;
  const onFullscreen = () => {
    const fs = !!(document.fullscreenElement || document.webkitFullscreenElement);
    if (wasFullscreen && !fs) releaseLook();
    wasFullscreen = fs;
  };
  document.addEventListener('fullscreenchange', onFullscreen);
  document.addEventListener('webkitfullscreenchange', onFullscreen);
  document.addEventListener('pointerlockchange', () => {
    const locked = !!document.pointerLockElement;
    if (hadLock && !locked) setMouseCapture(false);
    hadLock = locked;
  });
  // A gameplay panel (shop/phone/talk) closing back into play re-captures,
  // like Resume does; if another panel opens in the same tick it releases.
  addEventListener('pes:recapture', () => {
    if ((mode === 'play' || mode === 'spectate') && !panelKind && $('bigmap').hidden && !touchMode()) immerse();
  });
  const campusBtn = $('menu').querySelector('[data-act=campus]');
  if (campusBtn && CAMPUSES.length > 1) { campusBtn.hidden = false; campusBtn.textContent = `Campus: ${CAMPUS.short}`; }
  $('menu').addEventListener('click', e => {
    const act = e.target.closest('button')?.dataset.act; if (!act) return;
    if (act === 'continue') {
      const latest = gameplay?.saves?.latest?.();
      if (!latest) return;
      setCreative?.(false);
      // A save from the other campus navigates there (pending save applies on
      // that page); starting play here too would flash this campus first.
      if (latest.snap.campus !== CAMPUS.id) { gameplay.saves.loadSlot(latest.slot); return; }
      if (gameplay.saves.loadSlot(latest.slot)) { ui.startPlay(); immerse(); }
    }
    if (act === 'play') { setCreative?.(false); ui.startPlay(); immerse(); }
    if (act === 'creative') { setCreative?.(true); ui.startPlay(); immerse(); }
    if (act === 'look') openLook();
    if (act === 'settings') openSettings();
    if (act === 'spectate') { setMode('spectate'); ui.setMode('spectate'); immerse(); }
    if (act === 'campus') openCampus();
  });
  $('gl').addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse' && e.button === 0
      && (mode === 'play' || mode === 'spectate') && !panelKind && $('bigmap').hidden) immerse();
  });
  const liftTo = v => { if (player.creative && !document.body.classList.contains('spectating')) player.lift = v; else spectator.lift = v; };
  $('fly-up')?.addEventListener('pointerdown', () => liftTo(1));
  $('fly-down')?.addEventListener('pointerdown', () => liftTo(-1));
  for (const id of ['fly-up', 'fly-down']) for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) $(id)?.addEventListener(ev, () => liftTo(0));
  $('fly-toggle')?.addEventListener('click', () => { if (player.creative) player.toggleFly(); });
  $('drop-btn')?.addEventListener('click', () => drop());
  $('jump-btn')?.addEventListener('pointerdown', () => player.jump());
  $('pause-btn').addEventListener('click', () => openPause());
  $('bigmap-close')?.addEventListener('click', () => toggleMap(false));
  $('panel-close').addEventListener('click', () => closePanel(true));
  addEventListener('keydown', e => {
    if (e.code === 'Escape') {
      if (gameplay?.panelOpen) return; // the gameplay panel closes itself
      if (!$('bigmap').hidden) { toggleMap(false); return; }
      if (panelKind) closePanel(true); else if (mode === 'play') openPause(); else if (mode === 'spectate') { setMode('play'); ui.setMode('play'); }
    }
    if (e.code === 'KeyM' && (mode === 'play' || !$('bigmap').hidden) && !panelKind && !gameplay?.panelOpen && !gameplay?.phone?.cheatKey('M')) toggleMap();
  });

  // ---------- panels ----------
  function openPanel(kind, heading, html, side = false) {
    releaseLook(); // menus/panels always show the cursor
    panelKind = kind; $('panel-title').textContent = heading; panelBody.innerHTML = html;
    panel.classList.toggle('side', side); panel.hidden = false;
    if (mode === 'play') { returnTo = 'play'; setMode('paused'); mode = 'paused'; }
  }
  function closePanel(back) {
    const kind = panelKind; panelKind = null; panel.hidden = true;
    if (kind === 'look' && returnTo === 'title') { setMode('title'); mode = 'title'; title.classList.remove('gone'); return; }
    if (mode === 'paused' || mode === 'look') { setMode('play'); mode = 'play'; if (back) immerse(); }
  }
  function openPause() {
    releaseLook();
    openPanel('pause', 'Paused', `
      <button class="wide" data-p="resume">Resume</button>
      <div class="row"><label>Phone (missions, bag, cheats)</label><button class="x" data-p="phone" style="font-size:16px;width:auto;padding:0 6px">P &rsaquo;</button></div>
      <div class="row"><label>Game saves</label><button class="x" data-p="saves" style="font-size:16px;width:auto;padding:0 6px">Slots &rsaquo;</button></div>
      <div class="row"><label>Your student</label><button class="x" data-p="look" style="font-size:16px;width:auto;padding:0 6px">Edit &rsaquo;</button></div>
      <div class="row"><label>Settings</label><button class="x" data-p="settings" style="font-size:16px;width:auto;padding:0 6px">Open &rsaquo;</button></div>
      <div class="row"><label>Controls</label><button class="x" data-p="controls" style="font-size:16px;width:auto;padding:0 6px">Keys &rsaquo;</button></div>
      <div class="row"><label>Campus map</label><button class="x" data-p="map" style="font-size:16px;width:auto;padding:0 6px">M &rsaquo;</button></div>
      <div class="row"><label>Spectator mode</label><button class="x" data-p="spectate" style="font-size:16px;width:auto;padding:0 6px">V &rsaquo;</button></div>
      <div class="row"><label>Creative</label><button class="x" data-p="creative" style="font-size:16px;width:auto;padding:0 6px">${player.creative ? 'On' : 'Off'} &rsaquo;</button></div>
      ${CAMPUSES.length > 1 ? `<div class="row"><label>Campus</label><button class="x" data-p="campus" style="font-size:16px;width:auto;padding:0 6px">${CAMPUS.short} &rsaquo;</button></div>` : ''}
      ${player.creative ? '<div class="row"><label>Teleport</label><button class="x" data-p="goto" style="font-size:16px;width:auto;padding:0 6px">Places &rsaquo;</button></div>' : ''}
      <p class="small">${CAMPUS.about} Map data &copy; OpenStreetMap contributors (ODbL).</p>`);
    panelBody.onclick = e => {
      const p = e.target.closest('[data-p]')?.dataset.p;
      if (p === 'resume') closePanel(true);
      if (p === 'phone') { closePanel(); gameplay?.phone?.open(); }
      if (p === 'saves') { closePanel(); gameplay?.saves?.open(); }
      if (p === 'look') openLook();
      if (p === 'settings') openSettings();
      if (p === 'controls') openControls();
      if (p === 'map') { closePanel(); toggleMap(true); }
      if (p === 'spectate') { closePanel(); setMode('spectate'); ui.setMode('spectate'); immerse(); }
      if (p === 'creative') { setCreative?.(!player.creative); openPause(); }
      if (p === 'goto') openCreative();
      if (p === 'campus') openCampus();
    };
  }
  // Campus switcher: each campus is its own page (/ is Electronic City, /rr is Ring Road).
  function openCampus() {
    releaseLook();
    openPanel('campus', 'Campus', `
      ${CAMPUSES.map(c => `<button class="wide${c.id === CAMPUS.id ? ' on' : ''}" data-campus="${c.id}">${c.name}${c.id === CAMPUS.id ? ' &middot; here' : ''}</button>`).join('')}`);
    panelBody.onclick = e => {
      const id = e.target.closest('[data-campus]')?.dataset.campus;
      if (!id) return;
      if (id === CAMPUS.id) { closePanel(true); return; }
      location.href = CAMPUSES.find(c => c.id === id).path;
    };
  }
  const spots = world.places.filter(p => p.rank <= 2).sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name)).slice(0, 24);
  const centroid = p => {
    let x = 0, z = 0;
    for (const q of p.pts) { x += q[0]; z += q[1]; }
    return [x / p.pts.length, z / p.pts.length];
  };
  function openCreative() {
    releaseLook();
    openPanel('creative', 'Creative', `
      <p class="small">Double-tap Space to fly, on foot or in a vehicle. Space climbs, C descends, Shift is fast. T goes where you look.</p>
      <div class="row"><label>X</label><input id="tp-x" inputmode="decimal" placeholder="0"></div>
      <div class="row"><label>Z</label><input id="tp-z" inputmode="decimal" placeholder="0"></div>
      <button class="wide" data-go="coords">Teleport</button>
      <div class="spots">${spots.map((p, i) => `<button data-spot="${i}">${esc(p.name)}</button>`).join('')}</div>`);
    panelBody.onclick = e => {
      if (e.target.closest('[data-go]')) {
        const x = parseFloat($('tp-x').value), z = parseFloat($('tp-z').value);
        if (Number.isFinite(x) && Number.isFinite(z)) { player.teleport(x, z); closePanel(true); }
        return;
      }
      const s = e.target.closest('[data-spot]');
      if (!s) return;
      const [x, z] = centroid(spots[+s.dataset.spot]);
      player.teleport(x, z); closePanel(true);
    };
  }
  const seg = (name, opts, cur) => `<div class="seg" data-seg="${name}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(v) === String(cur) ? 'on' : ''}">${l}</button>`).join('')}</div>`;
  function openSettings() {
    const fmt = h => `${String(Math.floor(h)).padStart(2, '0')}:${String(Math.floor((h % 1) * 60)).padStart(2, '0')}`;
    openPanel('settings', 'Settings', `
      <div class="row"><label>Quality</label>${seg('quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Med'], ['high', 'High']], settings.quality)}</div>
      <div class="row"><label>Time of day</label>${seg('clock', [['real', 'Your local time'], ['fixed', 'Fixed']], settings.clock)}</div>
      <div class="row" id="hour-row" style="${settings.clock === 'real' ? 'display:none' : ''}"><label>Hour <span id="hv">${fmt(settings.hour)}</span></label><input type="range" min="0" max="23.99" step="0.05" value="${settings.hour}" data-k="hour"></div>
      <div class="row"><label>Students</label>${seg('npcs', [[true, 'On'], [false, 'Off']], settings.npcs)}</div>
      <div class="row"><label>Sound</label>${seg('sound', [[true, 'On'], [false, 'Off']], settings.sound !== false)}</div>
      <div class="row"><label>Volume</label><input type="range" min="0" max="1" step="0.05" value="${settings.vol ?? 0.75}" data-k="vol"></div>
      <div class="row"><label>Look speed</label><input type="range" min="0.3" max="2.5" step="0.05" value="${settings.sens}" data-k="sens"></div>
      <div class="row"><label>Invert look</label>${seg('invertY', [[false, 'Off'], [true, 'On']], settings.invertY)}</div>
      <div class="row"><label>Minimap</label>${seg('minimap', [[true, 'On'], [false, 'Off']], settings.minimap)}</div>
      <div class="row"><label>Touch buttons</label>${seg('touchSize', [[0.85, 'Small'], [1, 'Med'], [1.2, 'Large']], settings.touchSize ?? 1)}</div>
      <div class="row"><label>Touch opacity</label><input type="range" min="0.35" max="1" step="0.05" value="${settings.touchOpacity ?? 0.9}" data-k="touchOpacity"></div>
      <div class="row"><label>Touch look speed</label><input type="range" min="0.3" max="2.5" step="0.05" value="${settings.touchSens ?? 1}" data-k="touchSens"></div>
      <div class="row"><label>Left-handed touch</label>${seg('touchLefty', [[false, 'Off'], [true, 'On']], !!settings.touchLefty)}</div>
      <div class="row"><label>Sprint button</label>${seg('touchSprintToggle', [[false, 'Hold'], [true, 'Toggle']], !!settings.touchSprintToggle)}</div>
      <div class="row"><label>Haptics</label>${seg('haptics', [[true, 'On'], [false, 'Off']], settings.haptics !== false)}</div>`);
    panelBody.onclick = e => {
      const b = e.target.closest('.seg button'); if (!b) return;
      const k = b.parentElement.dataset.seg; let v = b.dataset.v; if (v === 'true' || v === 'false') v = v === 'true'; else if (k === 'touchSize') v = parseFloat(v);
      settings[k] = v; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b)); save();
      if (k === 'clock') { $('hour-row').style.display = v === 'real' ? 'none' : ''; if (v === 'fixed') ui.setHour?.(settings.hour); }
      if (k === 'npcs' && !panelBody.querySelector('.npcs-note')) { const p = document.createElement('p'); p.className = 'small npcs-note'; p.textContent = 'Takes effect the next time the page loads.'; b.closest('.row').after(p); }
    };
    panelBody.oninput = e => {
      const k = e.target.dataset.k; if (!k) return; settings[k] = parseFloat(e.target.value);
      if (k === 'hour') { $('hv').textContent = fmt(settings.hour); ui.setHour?.(settings.hour); }
      save();
    };
  }
  function save() {
    player.sens = settings.sens; player.invertY = settings.invertY; spectator.sens = settings.sens;
    $('minimap').parentElement.style.display = settings.minimap ? '' : 'none'; clock.style.display = settings.minimap ? '' : 'none';
    touch?.applySettings();
    applyQuality(); store.set('settings', settings);
  }
  function openLook() {
    const look = normalizeLook(store.get('look', {}));
    const cur = k => look[k];
    const sw = (k, label, list) => `<div class="row"><label>${label}</label><div class="swatches" data-k="${k}">${list.map((c, i) => `<button style="background:${c}" data-i="${i}" class="${i === cur(k) ? 'on' : ''}" aria-label="${label} ${i + 1}"></button>`).join('')}</div></div>`;
    const row = (k, label, opts) => `<div class="row"><label>${label}</label>${seg(k, opts, look[k])}</div>`;
    returnTo = mode === 'title' ? 'title' : 'play';
    if (mode === 'title') title.classList.add('gone');
    openPanel('look', 'Your student', `
      ${row('gender', 'Gender', [['female', 'Female'], ['male', 'Male']])}
      ${row('body', 'Build', [['slim', 'Slim'], ['average', 'Average'], ['broad', 'Broad'], ['heavy', 'Heavy']])}
      ${row('top', 'Top', [['shirt', 'Shirt'], ['hoodie', 'Hoodie']])}
      ${row('fit', 'Pants', [['straight', 'Straight'], ['cargo', 'Cargo'], ['baggy', 'Baggy']])}
      ${row('bag', 'Bag', [['pack', 'Backpack'], ['side', 'Side'], ['purse', 'Purse'], ['none', 'None']])}
      ${row('hairStyle', 'Hair', [['short', 'Short'], ['long', 'Long'], ['tied', 'Tied']])}
      ${row('beard', 'Beard', [[false, 'Off'], [true, 'On']])}
      ${row('glasses', 'Glasses', [[false, 'Off'], [true, 'On']])}
      ${sw('skin', 'Skin', LOOKS.skin)}${sw('hair', 'Hair colour', LOOKS.hair)}${sw('shirt', 'Clothes', LOOKS.shirt)}${sw('pants', 'Pants colour', LOOKS.pants)}
      <button class="wide" data-done>Done</button>`, true);
    setMode('look'); mode = 'look';
    panelBody.onclick = e => {
      const s = e.target.closest('.swatches button');
      if (s) { const k = s.parentElement.dataset.k; look[k] = +s.dataset.i; s.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === s)); }
      const b = e.target.closest('.seg button');
      if (b) {
        const k = b.parentElement.dataset.seg; let v = b.dataset.v;
        if (v === 'true' || v === 'false') v = v === 'true';
        look[k] = v; b.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === b));
      }
      if (s || b) { player.student.apply(normalizeLook(look)); store.set('look', normalizeLook(look)); }
      if (e.target.closest('[data-done]')) closePanel(returnTo !== 'title');
    };
  }

  // ---------- big map ----------
  const big = $('bigmap-c'), bctx = big.getContext('2d');
  // While the Hosur Road Loop invites or runs, its blips (mates +
  // checkpoint) own both maps, like its objective owns the HUD
  // (run 268); otherwise missions/shops blip as before.
  const mapBlips = () => {
    const race = gameplay?.race?.blips?.() ?? [];
    return race.length ? race : (gameplay?.missions?.blips?.() ?? []);
  };
  const blipGlyph = b => b.kind === 'mission' ? '!' : b.kind === 'objective' ? '◆'
    : b.kind === 'mate' ? (b.label?.[0] ?? '●') : '$';
  function toggleMap(on = $('bigmap').hidden) {
    $('bigmap').hidden = !on;
    if (on) {
      releaseLook(); if (mode === 'play') { setMode('paused'); mode = 'paused'; }
      const cap = $('bigmap').querySelector('p');
      if (cap) cap.textContent = touchMode() ? (player.creative ? 'Tap anywhere to teleport' : 'Tap the map to walk there') : (player.creative ? 'Click anywhere to teleport · M to close' : 'Click the map to walk there · M to close');
      drawBig();
    }
    else if (mode === 'paused' && !panelKind) { setMode('play'); mode = 'play'; immerse(); }
  }
  // Crop the map to the campus and its surroundings, derived per campus: the
  // old hardcoded EC rectangle showed Ring Road's campus small in a sea of
  // surroundings (and clipped its cricket ground). Campus bounds + margin,
  // widened to nearby rank<=2 places (RR cricket ground, sutta galli).
  const crop = (() => {
    const xs = world.campus.map(q => q[0]), zs = world.campus.map(q => q[1]);
    const c = { x0: Math.min(...xs) - 110, z0: Math.min(...zs) - 110, x1: Math.max(...xs) + 110, z1: Math.max(...zs) + 110 };
    const base = { ...c }; // test against the base crop: widening c as we go chain-includes half the map
    for (const p of world.places.filter(q => q.rank <= 2)) {
      const [x, z] = centroid(p);
      if (x > base.x0 - 70 && x < base.x1 + 70 && z > base.z0 - 70 && z < base.z1 + 70) {
        c.x0 = Math.min(c.x0, x - 30); c.x1 = Math.max(c.x1, x + 30);
        c.z0 = Math.min(c.z0, z - 30); c.z1 = Math.max(c.z1, z + 30);
      }
    }
    return c;
  })();
  function drawBig() {
    const s = Math.min(innerWidth * 0.92, innerHeight * 0.82) * devicePixelRatio;
    const w = crop.x1 - crop.x0, h = crop.z1 - crop.z0, k = s / Math.max(w, h);
    big.width = w * k; big.height = h * k; big.style.width = `${big.width / devicePixelRatio}px`; big.style.height = `${big.height / devicePixelRatio}px`;
    bctx.drawImage(mapCanvas, (crop.x0 - bx0) * mpx, (crop.z0 - bz0) * mpx, w * mpx, h * mpx, 0, 0, big.width, big.height);
    bctx.font = `400 ${11 * devicePixelRatio}px 'JetBrains Mono', ui-monospace, monospace`; bctx.textAlign = 'center'; bctx.fillStyle = '#ffffff';
    // Labels: most important first, skipping any that would overlap one already drawn.
    const drawn = [], pad = 4 * devicePixelRatio, lh = 14 * devicePixelRatio;
    const labels = world.places.filter(p => p.rank <= 2).map(p => ({ p, x: (p.pts.reduce((a, q) => a + q[0], 0) / p.pts.length - crop.x0) * k, y: (p.pts.reduce((a, q) => a + q[1], 0) / p.pts.length - crop.z0) * k }))
      .sort((a, b) => a.p.rank - b.p.rank);
    for (const l of labels) {
      const w = bctx.measureText(l.p.name).width;
      // Off-crop places get no label (it would point at the wrong spot);
      // near-edge labels clamp inside instead of clipping mid-word.
      if (l.x < -w / 2 || l.x > big.width + w / 2 || l.y < 0 || l.y > big.height - 52 * devicePixelRatio) continue;
      l.x = Math.min(big.width - w / 2 - pad, Math.max(w / 2 + pad, l.x));
      const r = [l.x - w / 2 - pad, l.y - lh / 2 - pad, l.x + w / 2 + pad, l.y + lh / 2 + pad];
      if (drawn.some(d => r[0] < d[2] && r[2] > d[0] && r[1] < d[3] && r[3] > d[1])) continue;
      drawn.push(r); bctx.globalAlpha = l.p.rank === 1 ? 1 : 0.75;
      bctx.lineJoin = 'round'; bctx.lineWidth = 3.5 * devicePixelRatio; bctx.strokeStyle = '#000'; bctx.strokeText(l.p.name, l.x, l.y); bctx.fillText(l.p.name, l.x, l.y);
    }
    bctx.globalAlpha = 1;
    {
      bctx.font = `700 ${12 * devicePixelRatio}px 'JetBrains Mono', ui-monospace, monospace`;
      for (const b of mapBlips()) {
        const bx = (b.x - crop.x0) * k, bz = (b.z - crop.z0) * k;
        if (bx < 0 || bz < 0 || bx > big.width || bz > big.height) continue;
        const glyph = blipGlyph(b);
        bctx.lineWidth = 3.5 * devicePixelRatio; bctx.strokeStyle = '#000'; bctx.strokeText(glyph, bx, bz);
        bctx.fillStyle = b.kind === 'mate' ? '#f2c230' : '#fff'; bctx.fillText(glyph, bx, bz);
      }
    }
    // Yellow Line strip: all 16 real stations, built ones filled, the rest
    // hollow. Only where a station is actually built (EC): on Ring Road it
    // was a strip of hollow dots for a line that does not serve the campus.
    if (world.places.some(q => / Metro$/.test(q.name))) {
      const line = ['Rashtreeya Vidyalaya Road', 'Ragigudda', 'Jayadeva Hospital', 'BTM Layout',
        'Central Silk Board', 'Bommanahalli', 'Hongasandra', 'Kudlu Gate', 'Singasandra',
        'Hosa Road', 'Beratena Agrahara', 'Electronic City', 'Infosys Foundation Konappana Agrahara',
        'Huskur Road', 'Biocon Hebbagodi', 'Delta Electronics Bommasandra'];
      const built = new Set(world.places.filter(q => / Metro$/.test(q.name)).map(q => q.name.replace(/ Metro$/, '')));
      const y = big.height - 34 * devicePixelRatio, x0 = 28 * devicePixelRatio, x1 = big.width - 28 * devicePixelRatio;
      bctx.globalAlpha = 0.92; bctx.fillStyle = '#000';
      bctx.fillRect(10 * devicePixelRatio, y - 24 * devicePixelRatio, big.width - 20 * devicePixelRatio, 46 * devicePixelRatio);
      bctx.globalAlpha = 1; bctx.strokeStyle = '#f2c230'; bctx.lineWidth = 3 * devicePixelRatio;
      bctx.beginPath(); bctx.moveTo(x0, y); bctx.lineTo(x1, y); bctx.stroke();
      bctx.font = `700 ${10 * devicePixelRatio}px 'JetBrains Mono', ui-monospace, monospace`;
      bctx.fillStyle = '#f2c230'; bctx.textAlign = 'left';
      bctx.fillText('YELLOW LINE', x0, y - 12 * devicePixelRatio);
      line.forEach((name, i) => {
        const x = x0 + (x1 - x0) * i / (line.length - 1);
        bctx.beginPath(); bctx.arc(x, y, 4.5 * devicePixelRatio, 0, 7);
        if (built.has(name)) { bctx.fillStyle = '#f2c230'; bctx.fill(); }
        else { bctx.strokeStyle = '#fff'; bctx.lineWidth = 1.6 * devicePixelRatio; bctx.stroke(); }
      });
      // Built-station names as one legend line: centred per station they
      // overlapped into illegible mush (three adjacent built stations, each
      // label ~4 station-spacings wide).
      const builtNames = line.filter(n => built.has(n)).map(n => n.replace('Infosys Foundation ', 'Infosys Fdn '));
      if (builtNames.length) {
        bctx.fillStyle = '#fff'; bctx.textAlign = 'center';
        bctx.font = `400 ${8.5 * devicePixelRatio}px 'JetBrains Mono', ui-monospace, monospace`;
        bctx.fillText(`● ${builtNames.join(' · ')}`, big.width / 2, y + 15 * devicePixelRatio);
      }
    }
    // Player dot, edge-clamped: at the petrol pumps or a metro station the
    // student is off-crop and the dot used to vanish entirely.
    const px = Math.min(big.width - 10 * devicePixelRatio, Math.max(10 * devicePixelRatio, (player.pos.x - crop.x0) * k));
    const pz = Math.min(big.height - 52 * devicePixelRatio, Math.max(10 * devicePixelRatio, (player.pos.z - crop.z0) * k));
    bctx.fillStyle = '#fff'; bctx.beginPath(); bctx.arc(px, pz, 6 * devicePixelRatio, 0, 7); bctx.fill();
    bctx.strokeStyle = '#000'; bctx.lineWidth = 3 * devicePixelRatio; bctx.stroke();
    big.onclick = e => {
      const r = big.getBoundingClientRect();
      const x = crop.x0 + ((e.clientX - r.left) / r.width) * w, z = crop.z0 + ((e.clientY - r.top) / r.height) * h;
      if (!player.creative && spatial.solidAt(x, z, player.heightAt(x, z) + 1) >= 0) return; // not into a building
      player.teleport(x, z); toggleMap(false);
    };
  }

  // ---------- per-frame HUD ----------
  // Whoever the camera follows: the student, or the spectator camera.
  const viewer = () => mode === 'spectate' ? { x: spectator.pos.x, z: spectator.pos.z, yaw: spectator.yaw, facing: spectator.yaw + Math.PI } : { x: player.pos.x, z: player.pos.z, yaw: player.yaw, facing: player.facing };
  const mapN = document.querySelector('.map-n');
  let lastClock = '', lastSpec = '', lastTitlePlace = '', lastMiniKey = '';
  function drawMini() {
    const V = viewer();
    // Standing still (or paused behind the big map / phone) the minimap used to
    // redraw the whole 1600 px map canvas, blips and north marker every frame.
    // The map shows ~230 m across ~150 px, so sub-quarter-metre moves and
    // sub-milliradian turns are invisible: skip until something visible changes.
    const blips = mapBlips();
    const key = [Math.round(V.x * 4), Math.round(V.z * 4), Math.round(V.yaw * 500), Math.round(V.facing * 500),
      mini.clientWidth, mini.clientHeight, devicePixelRatio,
      blips.map(b => `${b.kind}${b.label?.[0] ?? ''}${Math.round(b.x)},${Math.round(b.z)}`).join(';')].join('|');
    if (key === lastMiniKey) return;
    lastMiniKey = key;
    // Setting canvas width/height reallocates the backing store even at the same size; it was
    // done every frame. Resize only on a real size change and clear explicitly instead.
    const W = Math.round(mini.clientWidth * devicePixelRatio), H = Math.round(mini.clientHeight * devicePixelRatio);
    if (mini.width !== W || mini.height !== H) { mini.width = W; mini.height = H; }
    mctx.clearRect(0, 0, W, H);
    const k = W / 230; // ~230 m across
    mctx.save(); mctx.translate(W / 2, H / 2); mctx.rotate(V.yaw); mctx.scale(k / mpx, k / mpx);
    mctx.drawImage(mapCanvas, -(V.x - bx0) * mpx, -(V.z - bz0) * mpx);
    mctx.restore();
    // Player arrow: always up (the map turns with the camera).
    mctx.save(); mctx.translate(W / 2, H / 2); mctx.rotate(V.yaw - V.facing + Math.PI);
    const a = 7 * devicePixelRatio;
    mctx.fillStyle = '#fff'; mctx.beginPath(); mctx.moveTo(0, -a * 1.3); mctx.lineTo(a, a); mctx.lineTo(0, a * 0.45); mctx.lineTo(-a, a); mctx.closePath(); mctx.fill();
    mctx.restore();
    // Gameplay blips: mission !, objective ◆, shop $, race mates by
    // initial in amber. Edge-clamped so off-map targets still point the way.
    if (blips.length) {
      const k = W / 230, cy = Math.cos(V.yaw), sy = Math.sin(V.yaw), R = W / 2 - 9 * devicePixelRatio;
      mctx.font = `700 ${10 * devicePixelRatio}px 'JetBrains Mono', ui-monospace, monospace`;
      mctx.textAlign = 'center'; mctx.textBaseline = 'middle';
      for (const b of blips) {
        const dx = b.x - V.x, dz = b.z - V.z;
        let sx = (dx * cy - dz * sy) * k, sz = (dx * sy + dz * cy) * k;
        const d = Math.hypot(sx, sz);
        if (d > R) { sx *= R / d; sz *= R / d; }
        const glyph = blipGlyph(b);
        mctx.lineWidth = 3 * devicePixelRatio; mctx.strokeStyle = '#000';
        mctx.strokeText(glyph, W / 2 + sx, H / 2 + sz);
        mctx.fillStyle = b.kind === 'mate' ? '#f2c230' : '#fff'; mctx.fillText(glyph, W / 2 + sx, H / 2 + sz);
      }
    }
    const r = mini.clientWidth / 2 - 10;
    if (mapN) mapN.style.transform = `translate(calc(-50% + ${-Math.sin(-V.yaw) * r}px), ${r - Math.cos(-V.yaw) * r}px)`;
  }

  // A short note in the middle of the screen ("First person", "Headlights on") that fades by itself.
  let toast = null, toastT = 0, lastVk = '';
  const ui = {
    say(text) {
      if (!toast) { toast = document.createElement('div'); toast.className = 'toast'; document.getElementById('hud')?.append(toast); }
      toast.textContent = text; toast.classList.add('on');
      clearTimeout(toastT); toastT = setTimeout(() => toast.classList.remove('on'), 1400);
    },
    startPlay: null,
    ready() { const l = $('loader'); l.classList.add('done'); setTimeout(() => l.remove(), 900); },
    /** Keep the UI's idea of the mode in step with the game (spectator on/off, play). */
    setMode(m) {
      mode = m;
      hint.innerHTML = hintText(m);
      hint.classList.remove('off'); playT = 0; curPlace = -2;
    },
    syncCreative() {
      const b = $('fly-toggle'); if (b) b.textContent = player.flying ? 'Land' : 'Fly';
      hint.innerHTML = hintText(mode === 'title' ? 'play' : mode);
      hint.classList.remove('off'); playT = 0;
    },
    titlePlace(name, f) { const el = $('title-place'); if (name !== lastTitlePlace) { lastTitlePlace = name; el.textContent = name; } el.style.opacity = Math.min(1, f * 6, (1 - f) * 6) * 0.6; },
    enterGame() {
      mode = 'play'; title.classList.add('gone'); hud.hidden = false; playT = 0; curPlace = -2; placeT = 1;
      document.activeElement?.blur?.(); // a focused menu button would swallow WASD
      save();
    },
    frame(dt, hour, m) {
      if (m === 'title') return;
      // Riding hints change with what you're on; wording also follows the
      // live input (touch stick vs WASD) when a keyboard/mouse takes over.
      const vk = (touchMode() ? 't' : 'k') + (player.vehicle && !player.vehicle.fly ? player.vehicle.m.kind : '');
      if (vk !== lastVk) { lastVk = vk; if (m === 'play') { hint.innerHTML = hintText(m); hint.classList.remove('off'); playT = 0; } }
      playT += dt;
      if (playT > 14 && !hint.classList.contains('off')) hint.classList.add('off');
      if (settings.minimap && !panelKind) drawMini();
      const clockText = `${String(Math.floor(hour)).padStart(2, '0')}:${String(Math.floor((hour % 1) * 60)).padStart(2, '0')}`;
      if (clockText !== lastClock) { lastClock = clockText; clock.textContent = clockText; }
      placeT += dt;
      if (placeT > 0.25) {
        placeT = 0;
        const V = viewer(), pi = spatial.placeAt(V.x, V.z);
        if (pi !== curPlace) {
          curPlace = pi;
          const p = world.places[pi];
          if (p && p.rank <= 3) {
            const onCampus = campusPlace >= 0 && spatial.inPlace(campusPlace, V.x, V.z);
            banner.querySelector('small').textContent = onCampus && p.rank < 4 ? CAMPUS.banner : CAMPUS.name;
            banner.querySelector('b').textContent = p.name;
            banner.classList.add('on'); bannerTimer = 3.2;
          }
        }
      }
      if (bannerTimer > 0 && (bannerTimer -= dt) <= 0) banner.classList.remove('on');
      // innerHTML every frame re-parses and replaces the nodes even when the text is identical.
      let spec = '';
      if (m === 'spectate') {
        const p = spectator.pos, g = spatial.heightAt(p.x, p.z);
        spec = `<b>SPECTATOR</b> x ${p.x.toFixed(0)} &middot; z ${p.z.toFixed(0)} &middot; ${Math.max(0, p.y - g).toFixed(1)} m up &middot; ${Math.round(spectator.speed * 3.6)} km/h`;
      } else if (player.creative) {
        const alt = player.pos.y - spatial.heightAt(player.pos.x, player.pos.z);
        const spd = player.vehicle ? Math.hypot(player.vehicle.vx, player.vehicle.vy, player.vehicle.vz) : Math.hypot(player.vel.x, player.vel.y, player.vel.z);
        spec = player.flying
          ? `<b>FLYING</b> ${Math.max(0, alt).toFixed(0)} m up &middot; ${Math.round(spd * 3.6)} km/h`
          : `<b>CREATIVE</b> double-tap Space to fly &middot; T teleport`;
      }
      if (spec && spec !== lastSpec) { lastSpec = spec; $('spec').innerHTML = spec; }
    },
  };
  function hintText(m = mode) {
    if (document.body.classList.contains('touch-active')) {
      if (player.vehicle) return 'Steer buttons · Gas / Brake pedals · drag to look · pinch to zoom';
      return 'Left stick move · drag to look · pinch to zoom · buttons interact, ride, phone, map';
    }
    const look = 'mouse looks';
    if (m === 'spectate') return `WASD fly &middot; Space up &middot; C down &middot; Shift fast &middot; wheel speed &middot; ${look} &middot; T drop student here &middot; V back`;
    if (player.creative && player.flying) return `FLYING &middot; WASD move &middot; Space up &middot; C down &middot; Shift fast &middot; double-tap Space to land &middot; T teleport &middot; M map &middot; G creative off`;
    if (player.creative) return `CREATIVE &middot; walk through anything &middot; double-tap Space to fly &middot; T teleport &middot; M map anywhere &middot; E ride &middot; G off &middot; ${look}`;
    const v = player.vehicle;
    if (v && !v.fly && v.m.kind !== 'car') return `W throttle &middot; S front brake &middot; Space rear brake &middot; A/D lean &middot; &darr; weight back + W wheelie &middot; &uarr; weight forward + S stoppie &middot; E off &middot; Esc &rsaquo; Controls`;
    if (v && !v.fly) return `W accelerate &middot; S brake/reverse &middot; A/D steer &middot; Space handbrake/drift &middot; H horn &middot; L lights &middot; N radio &middot; , . indicators &middot; C camera &middot; E get out`;
    return `WASD move &middot; Shift sprint &middot; Space jump/vault &middot; F shop/talk/mission &middot; E ride &middot; P phone &middot; I eat/drink &middot; Ctrl crouch &middot; hold RMB aim &middot; M map &middot; Esc menu`;
  }
  function openControls() {
    const row = (k, d) => `<tr><td><kbd>${k}</kbd></td><td>${d}</td></tr>`;
    openPanel('controls', 'Controls', `
      <p class="small"><b>Tablet touch</b>. Left stick moves (push further to run), drag anywhere on the right to look, pinch to zoom. On foot: Interact (canteen, student, mission), Ride, Jump, Sprint, Crouch, Aim, Eat; Phone and Map sit at the top. Driving swaps in steering buttons and Gas/Brake pedals (press higher on a pedal for more), plus handbrake, boost, horn, lights, camera and radio; bikes get lean buttons for wheelies and stoppies. Button size, opacity, left-handed layout, look speed, sprint hold/toggle and haptics live in Settings. Attach a keyboard or mouse and the game switches to full desktop controls — WASD, mouse look, click or F to interact, every keybind, keyboard prompts — until you touch the screen again, which brings the touch controls straight back.</p>
      <p class="small"><b>Bikes and scooters</b>. You steer by leaning, so the bike rolls into a turn and stands up again. Hold a wheelie or stoppie and the rider works the throttle or lever to keep it at a steady angle; let go of &darr; or &uarr; to bring it down. Brake hard while leaned over, or open the throttle hard mid-corner, and the tyres can let go.</p>
      <table class="keys">
        ${row('W', 'Throttle')}${row('S', 'Front brake. Held at a stop: push back with your feet')}${row('Space', 'Rear brake')}
        ${row('A / D', 'Lean and steer')}${row('&darr; or Num 2', 'Weight back. With the throttle: wheelie')}${row('&uarr; or Num 8', 'Weight forward. With the front brake: stoppie')}
        ${row('In the air', 'Throttle lifts the nose, rear brake drops it, &uarr; &darr; shift your weight')}${row('Shift', 'Pin the throttle: in a wheelie it can go over the top. Nitro on the superbikes')}
      </table>
      <p class="small"><b>Cars</b>. Automatic gearbox, ABS on the road cars, front-wheel drive on the hatchback and sedan, rear-wheel drive on the SUV and bus.</p>
      <table class="keys">
        ${row('W / &uarr;', 'Accelerate')}${row('S / &darr;', 'Brake. Held at a stop: reverse')}${row('A / D', 'Steer')}${row('Space', 'Handbrake')}${row('Shift', 'Nitro on the race cars')}
      </table>
      <p class="small"><b>Gamepad</b>. RT throttle, LT brake (front brake on a bike), A / Cross rear brake or handbrake, left stick steers and on a bike shifts your weight (up for a stoppie, down for a wheelie), Y / Triangle get on or off, RB nitro.</p>
      <p class="small"><b>On foot</b>. Shift sprint (stamina), Ctrl or X crouch, hold right mouse or R to aim over the shoulder (Z swaps shoulder), Space vaults low obstacles and mantles ledges, swim in the lake.</p>
      <table class="keys">
        ${row('F', 'Interact: canteen menu, talk to a student, start a mission')}${row('P / Tab', 'Phone: missions, bag, friends, cheats, help')}
        ${row('I', 'Eat or drink from your bag')}${row('Q', 'Wave')}${row('C', 'Camera: first person on foot; chase / close / bonnet / top in a vehicle')}
      </table>
      <p class="small"><b>Campus life</b>. Earn rupees from missions and stunts, spend them at canteens, mind hunger, thirst and energy, befriend students, and keep security attention (★) down by not driving like a stunt double. Cheat codes can be typed anywhere — the phone lists them; rewards pause while cheats are active.</p>
      <p class="small"><b>Everywhere</b>. E get on or off, H horn, L headlights, N radio, comma/period indicators, B hazards, M map, V spectate.</p>
      <button class="wide" data-back>Back</button>`);
    panelBody.onclick = e => { if (e.target.closest('[data-back]')) openPause(); };
  }
  ui.startPlay = () => { setMode('play'); };
  ui.setGameplay = g => {
    gameplay = g;
    // Continue button on the title when a local save exists.
    const latest = g?.saves?.latest?.();
    if (latest && !$('menu').querySelector('[data-act=continue]')) {
      const b = document.createElement('button');
      b.dataset.act = 'continue'; b.className = 'primary';
      const campusShort = CAMPUSES.find(c => c.id === latest.snap.campus)?.short ?? latest.snap.campus.toUpperCase();
      b.textContent = `Continue · ${campusShort} · ${new Date(latest.snap.at).toLocaleDateString('en-IN')}`;
      $('menu').prepend(b);
    }
  };
  ui.setTouch = t => { touch = t; };
  ui.mapOpen = () => !$('bigmap').hidden;
  ui.mapCrop = () => ({ ...crop });
  ui.closeMap = () => { if (!$('bigmap').hidden) toggleMap(false); };
  return ui;
}
