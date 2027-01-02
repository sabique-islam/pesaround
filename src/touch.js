// Tablet touch controls, GTA-mobile layout in Pesaround's monochrome style. A dynamic left stick
// (walk -> run by magnitude), right-thumb drag on the canvas to look (player.js, with pinch zoom),
// and context buttons that feed the same input state as keyboard/gamepad: held buttons set
// player.touch, taps dispatch the keyboard codes the game already listens for.
// Touch controls show for coarse pointers and hide when a keyboard/mouse is in use, so a tablet
// with a keyboard case behaves like a laptop until a finger touches the screen.

import { setMouseCapture } from './capture.js';

const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));

// act, label, kind: tap | hold | toggle, context: foot | vehicle | both, extra class
const BUTTONS = [
  ['interact', 'Talk', 'tap', 'foot', 'tc-primary'],
  ['ride', 'Ride', 'tap', 'foot', 'tc-primary'],
  ['exit', 'Exit', 'tap', 'vehicle', 'tc-primary'],
  ['jump', 'Jump', 'hold', 'foot', 'tc-primary'],
  ['sprint', 'Sprint', 'sprint', 'foot', ''],
  ['crouch', 'Crouch', 'tap', 'foot', ''],
  ['aim', 'Aim', 'hold', 'foot', ''],
  ['eat', 'Eat', 'tap', 'foot', ''],
  ['throttle', 'Gas', 'hold', 'vehicle', 'tc-pedal'],
  ['brake', 'Brake', 'hold', 'vehicle', 'tc-pedal'],
  ['steer-left', '◀', 'hold', 'vehicle', 'tc-steer'],
  ['steer-right', '▶', 'hold', 'vehicle', 'tc-steer'],
  ['handbrake', 'Handbrake', 'hold', 'vehicle', ''],
  ['boost', 'Boost', 'hold', 'vehicle', ''],
  ['horn', 'Horn', 'hold', 'vehicle', ''],
  ['lights', 'Lights', 'tap', 'vehicle', ''],
  ['camera', 'Camera', 'tap', 'vehicle', ''],
  ['radio', 'Radio', 'tap', 'vehicle', ''],
  ['lean-back', 'Lean back', 'hold', 'bike', 'tc-small'],
  ['lean-fwd', 'Lean fwd', 'hold', 'bike', 'tc-small'],
  ['phone', 'Phone', 'tap', 'top', 'tc-topbtn'],
  ['map', 'Map', 'tap', 'top', 'tc-topbtn'],
  ['fullscreen', '⛶', 'tap', 'top', 'tc-topbtn'],
];

export function createTouch({ player, settings }) {
  const hud = document.getElementById('hud');
  const root = document.createElement('div');
  root.className = 'tc';
  root.innerHTML = `
    <div class="tc-stick-zone" data-tc="stick-zone"><div class="tc-stick"><i></i></div></div>
    <div class="tc-cluster tc-actions"></div>
    <div class="tc-cluster tc-vehicle"></div>
    <div class="tc-cluster tc-top"></div>
    <p class="tc-portrait-hint">Landscape recommended</p>`;
  hud.append(root);
  const zone = root.querySelector('.tc-stick-zone');
  const base = root.querySelector('.tc-stick');
  const knob = base.querySelector('i');
  const clusters = {
    foot: root.querySelector('.tc-actions'), vehicle: root.querySelector('.tc-vehicle'),
    bike: root.querySelector('.tc-vehicle'), top: root.querySelector('.tc-top'),
  };
  clusters.both = clusters.foot;

  const buzz = ms => { if (settings.haptics !== false) try { navigator.vibrate?.(ms); } catch { /* unsupported */ } };
  const held = new Map(); // pointerId -> {act, rel, x, y, btn}: two fingers on one button both count
  let sprintToggled = false, steerTarget = 0, lastBuzz = 0;
  // Steer/lean buttons held right now, last-pressed last. Releasing one of a
  // pair must fall back to the finger still down: the old release zeroed the
  // axis outright, so holding left, tapping right and letting go left the
  // car steering right (then straight) with the left thumb still pressed.
  const steerHeld = [], leanHeld = [];
  const stackPress = (stack, v) => { if (!stack.includes(v)) stack.push(v); return stack[stack.length - 1]; };
  const stackRelease = (stack, v) => { const i = stack.indexOf(v); if (i >= 0) stack.splice(i, 1); return stack[stack.length - 1] ?? 0; };

  function releaseAll() {
    for (const h of held.values()) h.rel();
    held.clear();
    player.touch.gas = player.touch.brake = 0;
    player.touch.aim = false;
    if (!sprintToggled) player.touch.sprint = false;
    steerHeld.length = leanHeld.length = 0;
    steerTarget = 0; player.touch.x = 0; player.touch.y = 0;
    stickEnd();
    root.querySelectorAll('.tc-btn.down').forEach(b => b.classList.remove('down'));
  }

  const TAP = {
    interact: () => { key('keydown', 'KeyF'); key('keyup', 'KeyF'); },
    ride: () => { key('keydown', 'KeyE'); key('keyup', 'KeyE'); },
    exit: () => { key('keydown', 'KeyE'); key('keyup', 'KeyE'); },
    crouch: () => { key('keydown', 'KeyX'); key('keyup', 'KeyX'); },
    eat: () => { key('keydown', 'KeyI'); key('keyup', 'KeyI'); },
    horn: () => { key('keydown', 'KeyH'); key('keyup', 'KeyH'); },
    lights: () => { key('keydown', 'KeyL'); key('keyup', 'KeyL'); },
    camera: () => { key('keydown', 'KeyC'); key('keyup', 'KeyC'); },
    radio: () => { key('keydown', 'KeyN'); key('keyup', 'KeyN'); },
    phone: () => { key('keydown', 'KeyP'); key('keyup', 'KeyP'); },
    map: () => { key('keydown', 'KeyM'); key('keyup', 'KeyM'); },
    fullscreen: () => {
      try {
        const root = document.documentElement;
        if (document.fullscreenElement || document.webkitFullscreenElement) {
          (document.exitFullscreen || document.webkitExitFullscreen)?.call(document)?.catch?.(() => {});
        } else if (root.requestFullscreen) root.requestFullscreen({ navigationUI: 'hide' })?.catch?.(() => root.requestFullscreen()?.catch?.(() => {}));
        else root.webkitRequestFullscreen?.(); // iPadOS < 16.4; iPhone has no element fullscreen at all
      } catch { /* refused */ }
    },
  };
  // Held state per action: [press, release]. Analogue pedals read the touch height in the button.
  const HOLD = {
    jump: [() => { player.jump(); key('keydown', 'Space'); }, () => key('keyup', 'Space')],
    aim: [() => { player.touch.aim = true; }, () => { player.touch.aim = false; }],
    throttle: [e => { player.touch.gas = pedal(e); }, () => { player.touch.gas = 0; }],
    brake: [e => { player.touch.brake = pedal(e); }, () => { player.touch.brake = 0; }],
    'steer-left': [() => { steerTarget = stackPress(steerHeld, -1); player.touch.x = steerTarget; },
      () => { steerTarget = stackRelease(steerHeld, -1); player.touch.x = steerTarget; }],
    'steer-right': [() => { steerTarget = stackPress(steerHeld, 1); player.touch.x = steerTarget; },
      () => { steerTarget = stackRelease(steerHeld, 1); player.touch.x = steerTarget; }],
    handbrake: [() => key('keydown', 'Space'), () => key('keyup', 'Space')],
    horn: [() => key('keydown', 'KeyH'), () => key('keyup', 'KeyH')], // press-and-hold horn (run 294)
    boost: [() => { player.touch.sprint = true; }, () => { if (!sprintToggled) player.touch.sprint = false; }],
    'lean-back': [() => { player.touch.y = stackPress(leanHeld, 1); }, () => { player.touch.y = stackRelease(leanHeld, 1); }],
    'lean-fwd': [() => { player.touch.y = stackPress(leanHeld, -1); }, () => { player.touch.y = stackRelease(leanHeld, -1); }],
  };
  function pedal(e) {
    const r = e.currentTarget.getBoundingClientRect();
    const f = 1 - Math.min(1, Math.max(0, (e.clientY - r.top) / r.height));
    return 0.45 + f * 0.55; // press higher on the pedal for more
  }

  const btns = {};
  for (const [act, label, kind, ctx, cls] of BUTTONS) {
    const b = document.createElement('button');
    b.className = `tc-btn ${cls}`.trim();
    b.dataset.tc = act; b.dataset.ctx = ctx;
    b.setAttribute('aria-label', label);
    b.innerHTML = `<span>${label}</span>`;
    (ctx === 'vehicle' || ctx === 'bike' ? clusters.vehicle : ctx === 'top' ? clusters.top : clusters.foot).append(b);
    btns[act] = b;
    b.addEventListener('pointerdown', e => {
      if (e.pointerType === 'mouse') return; // a mouse reaching for the overlay means keyboard/mouse mode (below), not "press Interact"
      e.preventDefault(); b.blur();
      try { b.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ }
      b.classList.add('down'); buzz(8);
      if (kind === 'tap') { TAP[act]?.(); return; }
      if (kind === 'sprint') {
        if (settings.touchSprintToggle) {
          sprintToggled = !sprintToggled;
          player.touch.sprint = sprintToggled;
          b.classList.toggle('on', sprintToggled);
          return;
        }
        player.touch.sprint = true;
        held.set(e.pointerId, { act, rel: () => { if (!sprintToggled) player.touch.sprint = false; }, x: e.clientX, y: e.clientY, btn: b });
        return;
      }
      const [press, release] = HOLD[act] ?? [];
      press?.(e);
      held.set(e.pointerId, { act, rel: () => release?.(), x: e.clientX, y: e.clientY, btn: b });
    });
    b.addEventListener('pointermove', e => {
      const h = held.get(e.pointerId);
      if (!h) return;
      h.x = e.clientX; h.y = e.clientY;
      if (act === 'throttle' || act === 'brake') HOLD[act][0](e);
    });
    const up = e => {
      const h = held.get(e.pointerId);
      if (!h) { b.classList.remove('down'); return; }
      held.delete(e.pointerId);
      // Another finger still on this button keeps it held: releasing one of two used to
      // drop aim/gas/steer outright. Re-press from the remaining finger (pedals re-read
      // its height); jump/handbrake only keep Space down, never re-fire the press.
      const other = [...held.values()].find(o => o.act === act);
      if (other) {
        if (act === 'sprint') player.touch.sprint = true;
        else if (act !== 'jump' && act !== 'handbrake') HOLD[act]?.[0]({ clientX: other.x, clientY: other.y, currentTarget: other.btn });
      } else {
        b.classList.remove('down');
        h.rel();
      }
    };
    b.addEventListener('pointerup', up);
    b.addEventListener('pointercancel', up);
    b.addEventListener('contextmenu', e => e.preventDefault());
  }

  // Dynamic stick: the base appears where the thumb lands in the zone, magnitude is walk -> run.
  // ox/oy are the thumb's landing point (the deflection origin); bx/by are where the base
  // graphic is drawn, clamped inside the zone. They differ near the screen edge: measuring
  // deflection from the clamped base made an edge touch-down with no drag read as a -0.48
  // deflection and walk the student sideways on its own.
  let stickId = null, ox = 0, oy = 0, bx = 0, by = 0;
  // Every finger in the zone, by pointerId: the first drives, later ones wait.
  // A second finger used to steal the stick outright, and when it lifted the
  // first thumb — still down — stayed dead until it re-touched.
  const stickPtrs = new Map(); // id -> {x, y, ox, oy} current + landing point
  const R = () => 54 * (settings.touchSize ?? 1);
  function stickMove(e) {
    if (e.pointerId !== stickId) return;
    let dx = e.clientX - ox, dy = e.clientY - oy;
    const l = Math.hypot(dx, dy), max = R();
    if (l > max) { dx *= max / l; dy *= max / l; }
    knob.style.transform = `translate(${dx + ox - bx}px, ${dy + oy - by}px)`;
    let x = dx / max, y = dy / max;
    const m = Math.hypot(x, y);
    if (m < 0.12) { x = 0; y = 0; }
    else { const s = (m - 0.12) / 0.88 / m; x *= s; y *= s; }
    // The stick writes player.stick only: player.#input sums stick + touch, so
    // writing both double-counted the deflection (0.6 push already sprinted,
    // draining stamina, and the analogue walk band was a few pixels wide).
    // touch.x/y stay the vehicle steer/lean buttons; spectator shares the stick.
    player.stick.x = x; player.stick.y = y;
  }
  function stickEnd() {
    stickId = null; stickPtrs.clear();
    knob.style.transform = '';
    base.classList.remove('live');
    base.style.left = base.style.top = '';
    player.stick.x = player.stick.y = 0;
  }
  function stickActivate(id) {
    const e = stickPtrs.get(id); if (!e) { stickEnd(); return; }
    stickId = id; ox = e.ox; oy = e.oy;
    const zr = zone.getBoundingClientRect(), half = 62 * (settings.touchSize ?? 1);
    bx = Math.min(Math.max(ox, zr.left + half * 0.6), zr.right - half * 0.6);
    by = Math.min(Math.max(oy, zr.top + half * 0.6), zr.bottom - half * 0.6);
    base.style.left = `${bx - zr.left - half}px`;
    base.style.top = `${by - zr.top - half}px`;
    base.classList.add('live');
    stickMove({ pointerId: id, clientX: e.x, clientY: e.y });
  }
  zone.addEventListener('pointerdown', e => {
    if (e.pointerType === 'mouse') return;
    e.preventDefault();
    stickPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY });
    try { zone.setPointerCapture(e.pointerId); } catch { /* synthetic pointers */ }
    if (stickId == null) stickActivate(e.pointerId);
  });
  zone.addEventListener('pointermove', e => {
    const p = stickPtrs.get(e.pointerId); if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (e.pointerId === stickId) stickMove(e);
  });
  const stickUp = e => {
    if (!stickPtrs.delete(e.pointerId)) return;
    if (e.pointerId !== stickId) return;
    const next = stickPtrs.keys().next().value;
    if (next == null) stickEnd(); else stickActivate(next);
  };
  zone.addEventListener('pointerup', stickUp);
  zone.addEventListener('pointercancel', stickUp);
  zone.addEventListener('contextmenu', e => e.preventDefault());

  // Input-mode switching, driven by real input events (never UA/coarse alone):
  // a tablet boots in touch mode, the first real key press / mouse move / mouse
  // press / wheel hands over to full keyboard+mouse (touch UI hidden, keyboard
  // prompts, pointer lock allowed), and the next finger touch takes it back.
  // A connected-but-idle keyboard changes nothing, so nobody is stranded
  // without controls. Synthetic key events (touch buttons, gamepad, probes)
  // must not flip the mode, hence isTrusted on key/mouse-move/wheel.
  const coarse = matchMedia('(pointer: coarse)').matches;
  let inputMode = (coarse || document.documentElement.classList.contains('tablet')) ? 'touch' : 'desktop';
  function setInputMode(m) {
    const changed = m !== inputMode;
    inputMode = m;
    const b = document.body; if (!b) return;
    if (m === 'touch') { b.classList.add('touch', 'touch-active'); b.classList.remove('kb-active'); setMouseCapture(false); }
    else {
      b.classList.remove('touch-active'); b.classList.add('kb-active');
      if (changed) releaseAll(); // a held stick/button must not keep driving under keyboard control
    }
  }
  setInputMode(inputMode);
  addEventListener('keydown', e => { if (e.isTrusted) setInputMode('desktop'); }, true);
  addEventListener('pointermove', e => {
    if (e.isTrusted && e.pointerType === 'mouse' && inputMode !== 'desktop') setInputMode('desktop');
  }, true);
  addEventListener('pointerdown', e => {
    if (e.pointerType === 'touch' || e.pointerType === 'pen') {
      const reclaim = inputMode !== 'touch';
      setInputMode('touch');
      // First touch reclaiming from keyboard mode: the overlay was hidden, so
      // this finger landed on the canvas and the stick zone never saw it.
      // If it landed where the stick lives, engage the stick for this finger
      // (window move/up forwarding below drives it) instead of look-dragging.
      if (reclaim && root.classList.contains('on') && zone.style.display !== 'none'
        && !e.target?.closest?.('.tc') && !stickPtrs.has(e.pointerId)) {
        const portrait = innerHeight > innerWidth;
        const wFrac = portrait ? 0.52 : 0.44, hFrac = portrait ? 0.50 : 0.62;
        const lefty = document.body?.classList.contains('tc-lefty');
        const inX = lefty ? e.clientX > innerWidth * (1 - wFrac) : e.clientX < innerWidth * wFrac;
        if (inX && e.clientY > innerHeight * (1 - hFrac)) {
          stickPtrs.set(e.pointerId, { x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY });
          player.touchStickId = e.pointerId; // player.js: this finger is the stick, not look
          if (stickId == null) stickActivate(e.pointerId);
        }
      }
    } else if (e.pointerType === 'mouse') setInputMode('desktop');
  }, true);
  // Stick forwarding for the reclaim finger (its target is the canvas, so the
  // zone handlers never fire; for a normal zone finger these are idempotent).
  addEventListener('pointermove', e => {
    const p = stickPtrs.get(e.pointerId); if (!p) return;
    p.x = e.clientX; p.y = e.clientY;
    if (e.pointerId === stickId) stickMove(e);
  });
  const stickForwardUp = e => {
    if (player.touchStickId === e.pointerId) player.touchStickId = null;
    stickUp(e);
  };
  addEventListener('pointerup', stickForwardUp);
  addEventListener('pointercancel', stickForwardUp);
  addEventListener('wheel', e => { if (e.isTrusted) setInputMode('desktop'); }, { passive: true, capture: true });
  addEventListener('blur', releaseAll);
  document.addEventListener('visibilitychange', () => { if (document.hidden) releaseAll(); else wake(); });
  document.addEventListener('gesturestart', e => e.preventDefault()); // Safari page pinch-zoom

  // Keep the screen awake while playing, where the browser allows it.
  // frame() calls wake() every frame, so guard the async request: without a
  // pending flag (and a backoff after a rejection) every frame until the
  // promise settled — or forever, if the browser keeps refusing — fired a
  // fresh wakeLock.request.
  let wakeLock = null, wakePending = false, wakeRetryAt = 0, playing = false;
  async function wake() {
    if (!playing || wakeLock || wakePending || !navigator.wakeLock) return;
    if (document.visibilityState !== 'visible' || performance.now() < wakeRetryAt) return;
    wakePending = true;
    try { wakeLock = await navigator.wakeLock.request('screen'); wakeLock.addEventListener?.('release', () => { wakeLock = null; }); }
    catch { wakeRetryAt = performance.now() + 30_000; /* not allowed here; retry in 30 s, not next frame */ }
    wakePending = false;
  }

  function applySettings() {
    root.style.setProperty('--tc-scale', settings.touchSize ?? 1);
    root.style.setProperty('--tc-opacity', settings.touchOpacity ?? 0.9);
    document.body?.classList.toggle('tc-lefty', !!settings.touchLefty);
    player.touchSens = settings.touchSens ?? 1;
    if (!settings.touchSprintToggle && sprintToggled) { sprintToggled = false; player.touch.sprint = false; btns.sprint.classList.remove('on'); }
  }
  applySettings();

  let lastCtx = '';
  /** Per-frame context from main: {mode, vehicle, bike, creative, flying, panelOpen, interactLabel, rideLabel, impact} */
  function frame(ctx) {
    playing = ctx.mode === 'play';
    if (playing) wake();
    // Sprint-toggle is a latch the button shows lit, so the input must follow it: opening a
    // panel disables the player, whose update clears touch.sprint, and nothing restored it
    // on close — button lit, sprint off, next tap turned the latch off instead of sprinting.
    if (sprintToggled && playing && !ctx.panelOpen && !ctx.vehicle) player.touch.sprint = true;
    // Smooth analogue steering toward the held steer button, as a time
    // constant rather than 0.35 a frame. Off the vehicle the target is centre: exiting mid-steer used to freeze
    // touch.x at lock, and on-foot input sums touch.x, so the student
    // strafed sideways until the next ride.
    {
      const target = ctx.vehicle ? steerTarget : 0;
      const alpha = 1 - Math.exp(-25.85 * (ctx.dt ?? 1 / 60));
      player.touch.x += (target - player.touch.x) * alpha;
      if (Math.abs(player.touch.x) < 0.001) player.touch.x = 0;
    }
    if (ctx.impact > 0.6 && performance.now() - lastBuzz > 400) { lastBuzz = performance.now(); buzz(35); }
    const key2 = [ctx.mode, ctx.vehicle ? (ctx.bike ? 'bike' : 'car') : 'foot', ctx.creative, ctx.flying, ctx.panelOpen,
      ctx.interactLabel ?? '', ctx.rideLabel ?? ''].join('|');
    if (key2 === lastCtx) return;
    lastCtx = key2;
    if (ctx.panelOpen) releaseAll();
    // The sprint latch is on-foot only: carried into a vehicle it is permanent boost, and
    // boost's release preserves touch.sprint while the latch is on, so one boost tap would
    // stick forever. Mounting clears the latch.
    if (ctx.vehicle && sprintToggled) { sprintToggled = false; player.touch.sprint = false; btns.sprint.classList.remove('on'); }
    const show = ctx.mode === 'play' && !ctx.panelOpen;
    // The root stays up in spectate and while a gameplay panel is open: the
    // top buttons (phone/map/fullscreen) and the spectator stick live in it,
    // and gating the root on `show` hid the phone button that toggles the
    // phone shut and left the spectator camera with no way to move on touch.
    // The action clusters below still gate on `show`. (The big map pauses
    // the game and has its own close button, so it hides the root as before.)
    root.classList.toggle('on', ctx.mode === 'play' || ctx.mode === 'spectate');
    document.body?.classList.toggle('driving', !!ctx.vehicle && show);
    zone.style.display = (show && !ctx.vehicle) || ctx.mode === 'spectate' ? '' : 'none';
    for (const [act, , , c] of BUTTONS) {
      const b = btns[act];
      let vis = show;
      if (c === 'foot') vis = show && !ctx.vehicle;
      else if (c === 'vehicle') vis = show && !!ctx.vehicle;
      else if (c === 'bike') vis = show && !!ctx.vehicle && !!ctx.bike;
      else if (c === 'both') vis = show;
      else if (c === 'top') vis = ctx.mode === 'play' || ctx.mode === 'spectate';
      b.style.display = vis ? '' : 'none';
    }
    // Context labels: the interact button says what F would do; ride says Ride/Drive/Off/Stand/Lift.
    const il = btns.interact.querySelector('span');
    il.textContent = ctx.interactLabel || 'Interact';
    btns.interact.classList.toggle('dim', !ctx.interactLabel);
    btns.ride.querySelector('span').textContent = ctx.rideLabel || 'Ride';
    btns.ride.classList.toggle('dim', !ctx.rideLabel);
  }

  return { root, frame, applySettings, buzz, releaseAll, setInputMode, get inputMode() { return inputMode; }, get state() { return { ...player.touch, stickId, sprintToggled, inputMode }; } };
}

/** True while the touch controls are the live input (tablet finger, not keyboard/mouse). */
export const touchMode = () => typeof document !== 'undefined' && document.body?.classList.contains('touch-active');
/** A control hint that names the key on desktop and the button on a tablet: hint('F', 'Interact'). */
export const hint = (key, touchLabel) => touchMode() ? touchLabel : `(${key})`;
