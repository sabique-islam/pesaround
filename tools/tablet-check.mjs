// Tablet touch check: boot as an iPad, play with the virtual stick / look drag / touch buttons, open the
// shop, phone and big map by touch, mount and drive a vehicle with held touch buttons, then verify the
// iPadOS desktop-UA case still boots and a small phone still gets the gate. Frames are stepped on demand
// (?step) so slow software GL is fine; held touches go through CDP Input.dispatchTouchEvent.
//   node tools/tablet-check.mjs [--shots]     --shots also saves screenshots to ../../shots-tablet/
//   TABLET_PORT=5313 node tools/tablet-check.mjs   dev port (default 5199)
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const shots = process.argv.includes('--shots');
const shotDir = fileURLToPath(new URL('../../shots-tablet/', import.meta.url));
if (shots) mkdirSync(shotDir, { recursive: true });

const UA = {
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  androidTablet: 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
};
const EXPECTED_TC = ['jump', 'sprint', 'crouch', 'interact', 'ride', 'phone', 'map', 'aim', 'eat',
  'throttle', 'brake', 'steer-left', 'steer-right', 'handbrake', 'horn', 'lights', 'camera', 'radio', 'exit'];

const server = await createServer({ logLevel: 'error', server: { port: Number(process.env.TABLET_PORT || 5199), strictPort: true } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });

const errors = [];
const fails = [];
const check = (ok, msg) => { console.log(`${ok ? 'ok  ' : 'FAIL'} ${msg}`); if (!ok) fails.push(msg); return ok; };

async function newPage(opts) {
  const ctx = await browser.newContext(opts);
  const page = await ctx.newPage();
  page.setDefaultTimeout(30_000);
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  page.on('pageerror', e => errors.push(e.message));
  return { ctx, page };
}

// --- small helpers, all defensive: the touch layer is new, so retry with frames before believing a miss ---
const frames = (page, n = 2, withUI = true) => page.evaluate(([a, b]) => window.pes?.frames(a, b), [n, withUI]).catch(() => {});
const sim = (page, secs) => page.evaluate(s => window.pes?.sim(s), secs);
const pos = page => page.evaluate(() => { const p = window.pes.player.pos; return { x: p.x, y: p.y, z: p.z }; });
const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

async function box(page, selector) {
  const b = await page.locator(selector).first().boundingBox({ timeout: 4000 }).catch(() => null);
  return b && b.width > 2 && b.height > 2 ? b : null;
}
const centre = b => [b.x + b.width / 2, b.y + b.height / 2];

async function tapSelector(page, selector) {
  await page.locator(selector).first().scrollIntoViewIfNeeded({ timeout: 4000 }).catch(() => {});
  const b = await box(page, selector);
  if (!b) return false;
  await page.touchscreen.tap(...centre(b));
  await frames(page, 2, true);
  return true;
}

// Tap a [data-tc] button, giving contextual buttons (interact / ride) a few frames to appear first.
async function tapTc(page, action, retries = 4) {
  for (let i = 0; i < retries; i++) {
    if (await tapSelector(page, `[data-tc="${action}"]`)) return true;
    await frames(page, 3, true);
    await page.waitForTimeout(150);
  }
  return false;
}

// Held / multi touches through CDP. touchStart/touchMove carry every active point; touchEnd must
// carry the point(s) being released — carrying the fingers that remain (the old code) never fired
// pointerup for the ended finger, so a released steer button stayed held in the probe.
class TouchPad {
  constructor(cdp) { this.cdp = cdp; this.points = new Map(); }
  async #send(type, pts = [...this.points.values()]) { await this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts }); }
  async start(id, x, y) { this.points.set(id, { x: Math.round(x), y: Math.round(y), id, radiusX: 12, radiusY: 12, force: 1 }); await this.#send('touchStart'); }
  async move(id, x, y) { const p = this.points.get(id); if (!p) return; p.x = Math.round(x); p.y = Math.round(y); await this.#send('touchMove'); }
  async drag(page, id, x0, y0, x1, y1, steps = 8) {
    await this.start(id, x0, y0);
    for (let i = 1; i <= steps; i++) { await this.move(id, x0 + ((x1 - x0) * i) / steps, y0 + ((y1 - y0) * i) / steps); await page.waitForTimeout(30); }
  }
  async end(id) { const p = this.points.get(id); this.points.delete(id); await this.#send('touchEnd', p ? [p] : []); }
  async endAll() { if (!this.points.size) return; const pts = [...this.points.values()]; this.points.clear(); await this.#send('touchEnd', pts); }
}

// Snapshot of every input channel the touch layer might drive, so assertions don't depend on which one it uses.
const inputState = page => page.evaluate(() => {
  const clean = (v, d = 0) => {
    if (v == null || typeof v !== 'object') return typeof v === 'function' ? undefined : v;
    if (v instanceof Element) return `<${v.tagName.toLowerCase()}>`;
    if (d > 2) return Array.isArray(v) ? `[${v.length}]` : '{…}';
    if (v instanceof Set) return [...v].slice(0, 20).map(x => clean(x, d + 1));
    if (Array.isArray(v)) return v.slice(0, 20).map(x => clean(x, d + 1));
    const o = {};
    for (const k of Object.keys(v).slice(0, 30)) { const c = clean(v[k], d + 1); if (c !== undefined) o[k] = c; }
    return o;
  };
  const P = window.pes?.player;
  return {
    keys: P ? [...P.keys] : [],
    stick: P?.stick ? { x: P.stick.x, y: P.stick.y } : null,
    pad: P?.pad ? { x: P.pad.x, y: P.pad.y } : null,
    trig: P?.trig ? { gas: P.trig.gas, brake: P.trig.brake } : null,
    touch: window.pes?.touch ? clean(window.pes.touch) : null,
  };
}).catch(() => ({ keys: [], stick: null, pad: null, trig: null, touch: null }));

const stickMag = s => {
  for (const c of [s?.stick, s?.touch?.stick, s?.touch]) {
    if (c && typeof c.x === 'number' && typeof c.y === 'number' && Math.hypot(c.x, c.y) <= 2) return Math.hypot(c.x, c.y);
  }
  return null;
};

// Is an action currently pressed in whatever shape pes.touch exposes? ({throttle: true}, {pressed: ['throttle']}, …)
const touchPressed = (touch, action) => {
  const j = JSON.stringify(touch ?? {});
  return new RegExp(`"${action}"\\s*:\\s*true`).test(j)
    || new RegExp(`"(?:pressed|held|active|down)"\\s*:\\s*\\[[^\\]]*"${action}"`).test(j);
};

const panelState = page => page.evaluate(() => {
  const p = document.querySelector('.gp-panel');
  return p ? { exists: true, hidden: p.hidden, text: (p.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 200) }
    : { exists: false, hidden: true, text: '' };
}).catch(() => ({ exists: false, hidden: true, text: '' }));

// Real Escape first; synthetic fallback only if stillOpen() says it didn't land (a second Escape could
// otherwise open the pause menu).
async function escape(page, stillOpen = async () => false) {
  await page.keyboard.press('Escape').catch(() => {});
  await frames(page, 2, true);
  if (await stillOpen()) {
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Escape', key: 'Escape' }))).catch(() => {});
    await frames(page, 2, true);
  }
}

// Close the .gp-panel (shop / phone) via its own close control if it has one, else Escape. Also mop up a
// pause panel if Escape opened one on the way out, so later taps aren't blocked.
async function closePanel(page) {
  let st = await panelState(page);
  if (st.exists && !st.hidden) {
    for (const sel of ['.gp-panel [data-tc="close"]', '.gp-panel [data-act="close"]', '.gp-panel [data-close]',
      '.gp-panel button[aria-label*="close" i]', '.gp-panel .x']) {
      if (await tapSelector(page, sel)) break;
    }
    st = await panelState(page);
    if (!st.hidden) { await escape(page, async () => !(await panelState(page)).hidden); st = await panelState(page); }
  }
  const pauseOpen = () => page.evaluate(() => { const p = document.getElementById('panel'); return !!p && !p.hidden; }).catch(() => false);
  if (await pauseOpen()) { if (!await tapSelector(page, '#panel-close')) await escape(page, pauseOpen); }
  return (await panelState(page)).hidden;
}

async function shot(page, name) {
  if (!shots) return;
  try {
    await frames(page, 2, true);
    // CDP capture: page.screenshot stalls waiting for stability under SwiftShader at tablet sizes.
    const cdp = await page.context().newCDPSession(page);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false });
    mkdirSync(shotDir, { recursive: true });
    writeFileSync(`${shotDir}${name}`, Buffer.from(data, 'base64'));
    console.log(`     shot ${name}`);
  } catch (e) { check(false, `screenshot ${name}: ${String(e.message).split('\n')[0]}`); }
}

async function boot(page, label) {
  const t0 = Date.now();
  await page.goto(`${base}?q=low&step`, { timeout: 120_000 });
  const handheld = await page.evaluate(() => document.documentElement.classList.contains('handheld'));
  check(!handheld, `${label}: no html.handheld (tablet boots the game)`);
  if (handheld) throw new Error(`${label} was gated as a handheld; not waiting for pes.ready`);
  await page.waitForFunction(() => window.pes?.ready || document.documentElement.classList.contains('handheld'), null, { timeout: 300_000, polling: 500 });
  if (await page.evaluate(() => document.documentElement.classList.contains('handheld'))) throw new Error(`${label} became handheld while booting`);
  check(true, `${label}: window.pes.ready (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
  await page.waitForFunction(() => !document.getElementById('loader'), null, { timeout: 10_000, polling: 250 }).catch(() => {});
  return !handheld;
}

let pad = null;
let playing = false;
const onlySection = process.env.TABLET_ONLY || ''; // TABLET_ONLY=academics: boot + that section only (bounded subsets; the full suite exceeds SwiftShader budgets)
const section = async (name, fn, needsPlay = true) => {
  if (onlySection && name !== 'iPad boot' && !name.includes(onlySection)) { console.log(`skip ${name} (TABLET_ONLY=${onlySection})`); return; }
  if (needsPlay && !playing) { console.log(`skip ${name} (not in play)`); return; }
  try { await fn(); } catch (e) {
    check(false, `${name}: ${String(e.message ?? e).split('\n')[0]}`);
    await pad?.endAll().catch(() => {});
  }
};

try {
  // 1. iPad landscape: boot, tap play, HUD + touch overlay up.
  const { page } = await newPage({
    viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: UA.ipad,
  });
  pad = new TouchPad(await page.context().newCDPSession(page));

  await section('iPad boot', async () => {
    await boot(page, 'iPad landscape');
    check(await tapSelector(page, '[data-act="play"]') || await page.locator('[data-act="play"]').click().then(() => true).catch(() => false),
      'iPad landscape: tapped [data-act=play]');
    // touch-active / .tc may land on the first touch or a frame later; give them a few frames.
    let hud = false, tc = false, touchActive = false;
    for (let i = 0; i < 6 && !(hud && tc && touchActive); i++) {
      await frames(page, 3, true);
      hud = await page.locator('#hud').isVisible().catch(() => false);
      tc = await page.locator('#hud .tc').first().isVisible().catch(() => false);
      touchActive = await page.evaluate(() => document.body.classList.contains('touch-active'));
      if (!(hud && tc && touchActive)) await page.waitForTimeout(150);
    }
    playing = hud;
    check(hud, 'iPad landscape: #hud visible in play');
    check(tc, 'iPad landscape: touch overlay .tc inside #hud is visible');
    check(touchActive, 'iPad landscape: body.touch-active on a coarse-pointer device');
    const present = await page.evaluate(() => [...document.querySelectorAll('[data-tc]')].map(el => el.dataset.tc));
    const foot = ['jump', 'sprint', 'crouch', 'interact', 'ride', 'phone', 'map', 'aim', 'eat'];
    const missing = foot.filter(a => !present.includes(a));
    check(missing.length === 0, `on-foot touch buttons exist${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`);
    const visibleCount = await page.evaluate(() => [...document.querySelectorAll('[data-tc]')].filter(el => {
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      return r.width > 2 && r.height > 2 && s.display !== 'none' && s.visibility !== 'hidden';
    }).length);
    check(visibleCount >= 3, `touch buttons visible on foot (${visibleCount})`);
    await shot(page, '01-ipad-landscape.png');
  }, false);

  // 1b. iPad + keyboard/mouse (run 57, Ivy): real key/mouse input must take over
  // from touch (desktop controls, keyboard prompts, touch UI hidden), a finger
  // touch must take it back, and synthetic keys (touch buttons/gamepad) must
  // never flip the mode. TABLET_ONLY=kbmouse runs boot + this section only.
  await section('kbmouse takeover', async () => {
    const mode = () => page.evaluate(() => ({
      input: window.pes.touch.inputMode,
      touchActive: document.body.classList.contains('touch-active'),
      kbActive: document.body.classList.contains('kb-active'),
      tcVisible: (() => { const el = document.querySelector('#hud .tc'); return !!el && getComputedStyle(el).display !== 'none'; })(),
      hint: (() => { const el = document.getElementById('hint'); return el ? { display: getComputedStyle(el).display, text: el.textContent } : null; })(),
      yaw: window.pes.player.yaw,
    }));
    // Stage somewhere with nothing to interact with (the outfield staging
    // point is inside cricket's F radius; a synthetic F there starts an innings).
    const clear = await page.evaluate(() => {
      const G = window.pes.gameplay;
      for (let x = -160; x <= 160; x += 20) for (let z = -160; z <= 220; z += 20) {
        window.pes.tp(x, z, 0);
        if (!G.cricket?.nearest() && !G.shops?.nearest() && !G.missions?.nearestGiver()
          && !G.social?.nearestStudent() && !G.animals?.nearest() && !G.hoops?.nearest()
          && !G.badminton?.nearest() && !G.tabletennis?.nearest() && !G.carrom?.nearest()
          && !G.washroom?.nearest() && !window.pes.player.vehicle) return [x, z];
      }
      return null;
    });
    check(!!clear, `kbmouse: clear staging point (${clear})`);
    await sim(page, 0.2); await frames(page, 2, true);
    let m = await mode();
    check(m.touchActive && m.tcVisible, `kbmouse: boots in touch mode (${m.input})`);
    // Synthetic key (what touch buttons/gamepad dispatch) must not flip.
    await page.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyF', key: 'f', bubbles: true })));
    await frames(page, 2, true);
    m = await mode();
    check(m.touchActive, 'kbmouse: synthetic keydown does not flip out of touch mode');
    // Real keyboard: W walks, touch UI yields, keyboard hint shows.
    const p0 = await pos(page);
    await page.keyboard.down('w');
    await sim(page, 1.5);
    await page.keyboard.up('w');
    await frames(page, 2, true);
    const p1 = await pos(page);
    m = await mode();
    check(Math.hypot(p1.x - p0.x, p1.z - p0.z) > 1, `kbmouse: WASD walks on a tablet boot (${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(1)} m)`);
    check(!m.touchActive && m.kbActive && !m.tcVisible, `kbmouse: keyboard hides touch UI (${m.input})`);
    check(m.hint && m.hint.display !== 'none' && /WASD/.test(m.hint.text), `kbmouse: keyboard hint wording (${m.hint?.text?.slice(0, 40)})`);
    // Real mouse drag looks.
    const yaw0 = m.yaw;
    await page.mouse.move(760, 400); await page.mouse.down();
    await page.mouse.move(900, 400, { steps: 6 }); await page.mouse.up();
    await frames(page, 2, true);
    m = await mode();
    check(angDiff(m.yaw, yaw0) > 0.2, `kbmouse: mouse drag looks (dyaw ${angDiff(m.yaw, yaw0).toFixed(2)})`);
    // Still click interacts like F (nothing in the outfield: keyboard-worded toast).
    await page.mouse.click(760, 400);
    await frames(page, 2, true);
    const toast = await page.evaluate(() => document.querySelector('.toast')?.textContent ?? '');
    check(/Nothing here — F near/.test(toast), `kbmouse: click interacts with keyboard wording (${toast.slice(0, 50)})`);
    // iPad fullscreen + cursor (run 79, Ivy: "i see the cursor even after
    // clicking"): iPadOS Safari has element fullscreen but NO Pointer Lock
    // API, so clicking in must fullscreen + hide the cursor + free mouse-look
    // without a held drag. Simulate that browser: stub fullscreen, remove
    // pointer lock, allow the scripted immerse path to call the stubs.
    await page.evaluate(() => {
      window.__fsCalls = 0; window.__allowImmerse = true;
      document.documentElement.requestFullscreen = () => { window.__fsCalls++; return Promise.resolve(); };
      HTMLCanvasElement.prototype.requestPointerLock = undefined;
    });
    await page.mouse.click(760, 400);
    await frames(page, 2, true);
    let cap = await page.evaluate(() => ({
      fs: window.__fsCalls, captured: document.body.classList.contains('mouse-captured'),
      cursor: getComputedStyle(document.getElementById('gl')).cursor,
      bodyCursor: getComputedStyle(document.body).cursor,
    }));
    check(cap.fs > 0, `kbmouse: click requests fullscreen on a no-pointer-lock browser (${cap.fs})`);
    check(cap.captured && cap.cursor === 'none' && cap.bodyCursor === 'none',
      `kbmouse: cursor hidden while playing without pointer lock (captured ${cap.captured}, cursor ${cap.cursor}/${cap.bodyCursor})`);
    const yawCap = (await mode()).yaw;
    await page.mouse.move(900, 400, { steps: 6 }); // no button held: free look, not drag
    await frames(page, 2, true);
    m = await mode();
    check(angDiff(m.yaw, yawCap) > 0.2, `kbmouse: free mouse-look turns without drag or lock (dyaw ${angDiff(m.yaw, yawCap).toFixed(2)})`);
    // Esc: pause panel shows the cursor again; Resume re-captures.
    await page.keyboard.press('Escape');
    await frames(page, 2, true);
    cap = await page.evaluate(() => ({
      captured: document.body.classList.contains('mouse-captured'),
      cursor: getComputedStyle(document.getElementById('gl')).cursor,
      panel: !document.getElementById('panel').hidden,
      btnCursor: getComputedStyle(document.querySelector('[data-p="resume"]')).cursor,
    }));
    check(cap.panel && !cap.captured && cap.cursor !== 'none' && cap.btnCursor !== 'none',
      `kbmouse: Esc pause restores cursor (panel ${cap.panel}, captured ${cap.captured}, cursor ${cap.cursor}/${cap.btnCursor})`);
    await page.locator('[data-p="resume"]').click();
    await frames(page, 2, true);
    cap = await page.evaluate(() => ({ captured: document.body.classList.contains('mouse-captured'), cursor: getComputedStyle(document.getElementById('gl')).cursor }));
    check(cap.captured && cap.cursor === 'none', `kbmouse: Resume re-captures and hides cursor (captured ${cap.captured}, cursor ${cap.cursor})`);
    // Gameplay panel + big map also hand the cursor back and re-capture on close.
    await page.keyboard.press('p');
    await frames(page, 2, true);
    cap = await page.evaluate(() => ({
      captured: document.body.classList.contains('mouse-captured'),
      cursor: getComputedStyle(document.getElementById('gl')).cursor,
      panel: !document.querySelector('.gp-panel').hidden,
    }));
    check(cap.panel && !cap.captured && cap.cursor !== 'none',
      `kbmouse: phone panel restores cursor (panel ${cap.panel}, captured ${cap.captured}, cursor ${cap.cursor})`);
    await page.keyboard.press('Escape');
    await frames(page, 2, true);
    cap = await page.evaluate(() => ({
      captured: document.body.classList.contains('mouse-captured'),
      panel: !document.querySelector('.gp-panel').hidden,
    }));
    check(!cap.panel && cap.captured, `kbmouse: closing phone re-captures (panel ${cap.panel}, captured ${cap.captured})`);
    await page.keyboard.press('m');
    await frames(page, 2, true);
    cap = await page.evaluate(() => ({
      captured: document.body.classList.contains('mouse-captured'),
      map: !document.getElementById('bigmap').hidden,
      cursor: getComputedStyle(document.getElementById('bigmap-c')).cursor,
    }));
    check(cap.map && !cap.captured && cap.cursor !== 'none',
      `kbmouse: big map restores cursor (map ${cap.map}, captured ${cap.captured}, cursor ${cap.cursor})`);
    await page.keyboard.press('m');
    await frames(page, 2, true);
    cap = await page.evaluate(() => ({
      captured: document.body.classList.contains('mouse-captured'),
      map: !document.getElementById('bigmap').hidden,
    }));
    check(!cap.map && cap.captured, `kbmouse: closing big map re-captures (map ${cap.map}, captured ${cap.captured})`);
    // Finger touch reclaims: first touch in the stick zone drives the stick.
    const p2 = await pos(page); const yaw1 = (await mode()).yaw;
    await pad.drag(page, 7, 150, 650, 150, 540);
    await page.waitForTimeout(80);
    const stick = await page.evaluate(() => ({ x: window.pes.player.stick.x, y: window.pes.player.stick.y }));
    await sim(page, 1.2);
    await pad.end(7);
    await frames(page, 2, true);
    const p3 = await pos(page); m = await mode();
    check(m.touchActive && m.tcVisible, 'kbmouse: touch reclaims touch UI');
    check(await page.evaluate(() => !document.body.classList.contains('mouse-captured')),
      'kbmouse: touch reclaim releases mouse capture (cursor back)');
    check(Math.hypot(stick.x, stick.y) > 0.4 && Math.hypot(p3.x - p2.x, p3.z - p2.z) > 0.5,
      `kbmouse: reclaim touch drives stick, not look (stick ${stick.x.toFixed(2)},${stick.y.toFixed(2)}, moved ${Math.hypot(p3.x - p2.x, p3.z - p2.z).toFixed(1)} m, dyaw ${angDiff(m.yaw, yaw1).toFixed(2)})`);
    // Mouse press landing on the touch overlay (no prior move): desktop + look drag, no stick.
    const cdp = await page.context().newCDPSession(page);
    const yaw2 = m.yaw;
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 150, y: 650, button: 'left', clickCount: 1 });
    for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 150 + i * 30, y: 650, button: 'left' });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 300, y: 650, button: 'left', clickCount: 1 });
    await frames(page, 2, true);
    m = await mode();
    const stick2 = await page.evaluate(() => Math.hypot(window.pes.player.stick.x, window.pes.player.stick.y));
    check(!m.touchActive && angDiff(m.yaw, yaw2) > 0.2 && stick2 < 0.05,
      `kbmouse: mouse press on overlay switches + looks (dyaw ${angDiff(m.yaw, yaw2).toFixed(2)}, stick ${stick2.toFixed(2)})`);
    // Restore touch mode for the sections that follow.
    await page.touchscreen.tap(900, 300);
    await frames(page, 2, true);
    m = await mode();
    check(m.touchActive, 'kbmouse: touch restored for following sections');
  });

  // 2. Virtual stick: drag up in the stick zone, the student walks; release and the stick recentres.
  await section('virtual stick', async () => {
    await page.evaluate(() => window.pes.tp(-20, 140, 0)); // open outfield, nothing to bump into
    await sim(page, 0.2); await frames(page, 2, true);
    const zone = await box(page, '[data-tc="stick-zone"]');
    check(!!zone, 'stick zone [data-tc="stick-zone"] is present and visible');
    const [zx, zy] = zone ? centre(zone) : [150, 670];
    const sx = Math.min(Math.max(zx, 60), 1120), sy = Math.min(Math.max(zy, 200), 760);
    // Analogue band: a ~0.6 deflection (35 px of the 54 px radius) walks, it
    // must not sprint. Regression: the stick wrote both player.stick and
    // player.touch while #input sums them, so 0.6 already sprinted at
    // 6.4 m/s and drained stamina.
    await page.evaluate(() => { window.pes.player.stamina = 100; });
    await pad.drag(page, 1, sx, sy, sx, sy - 35);
    await page.waitForTimeout(100);
    await sim(page, 1.5);
    const gait = await page.evaluate(() => ({
      speed: Math.hypot(window.pes.player.vel.x, window.pes.player.vel.z),
      sprinting: window.pes.player.sprinting, stamina: window.pes.player.stamina,
    }));
    check(gait.speed > 0.5 && gait.speed < 3.4 && !gait.sprinting && gait.stamina > 99,
      `half stick walks without sprinting (${gait.speed.toFixed(1)} m/s, sprinting=${gait.sprinting}, stamina ${gait.stamina.toFixed(0)})`);
    await pad.end(1);
    await page.evaluate(() => { window.pes.tp(-20, 140, 0); window.pes.player.vel.set(0, 0, 0); window.pes.player.stamina = 100; });
    await sim(page, 0.2); await frames(page, 2, true);
    const p0 = await pos(page);
    await pad.drag(page, 1, sx, sy, sx, sy - 110);
    await page.waitForTimeout(100);
    const held = await inputState(page);
    await sim(page, 1.2);
    const p1 = await pos(page);
    const moved = Math.hypot(p1.x - p0.x, p1.z - p0.z);
    check(moved > 0.8, `stick drag up walks the student (${moved.toFixed(1)} m, stick magnitude ${stickMag(held)?.toFixed(2) ?? 'n/a'})`);
    await pad.end(1);
    await sim(page, 0.3); await frames(page, 2, true);
    const mag = stickMag(await inputState(page));
    check(mag !== null && mag < 0.15, `stick resets on release (magnitude ${mag?.toFixed(2) ?? 'unexposed'})`);
  });

  // 3. Look drag on the right side of the canvas turns the camera.
  await section('look drag', async () => {
    const yaw0 = await page.evaluate(() => window.pes.player.yaw);
    await pad.drag(page, 2, 620, 340, 920, 340, 10);
    await pad.end(2);
    await frames(page, 2, true);
    const yaw1 = await page.evaluate(() => window.pes.player.yaw);
    check(angDiff(yaw1, yaw0) > 0.15, `look drag turns the camera (${angDiff(yaw1, yaw0).toFixed(2)} rad)`);
  });

  // 3b. Stick edge + pinch release. A thumb landing at the screen edge with no drag must
  // not deflect (deflection was measured from the clamped base graphic, so an edge
  // touch-down read -0.48 and walked the student on its own). After a pinch, releasing
  // one finger must hand look-drag back to the finger still down (it stayed dead).
  await section('stick edge + pinch resume', async () => {
    await page.evaluate(() => { window.pes.tp(-20, 140, 0); window.pes.player.vel.set(0, 0, 0); });
    await sim(page, 0.2); await frames(page, 2, true);
    const p0 = await pos(page);
    await pad.start(11, 8, 760);
    await page.waitForTimeout(80);
    const edge = await page.evaluate(() => ({ ...window.pes.player.stick }));
    await sim(page, 1.0);
    const p1 = await pos(page);
    await pad.end(11); await sim(page, 0.3);
    check(Math.hypot(edge.x, edge.y) < 0.05 && Math.hypot(p1.x - p0.x, p1.z - p0.z) < 0.2,
      `stick edge touch-down does not self-deflect (stick ${edge.x.toFixed(2)},${edge.y.toFixed(2)}, moved ${Math.hypot(p1.x - p0.x, p1.z - p0.z).toFixed(2)} m)`);
    await page.evaluate(() => { window.pes.player.dist = window.pes.player.distNow = 8; });
    await pad.start(12, 700, 300); await pad.start(13, 840, 300);
    for (let i = 1; i <= 5; i++) { await pad.move(13, 840 + i * 20, 300); await page.waitForTimeout(30); }
    const dist = await page.evaluate(() => window.pes.player.dist);
    check(dist < 7, `pinch zooms (dist 8 -> ${dist.toFixed(2)})`);
    await pad.end(12);
    const yaw0 = await page.evaluate(() => window.pes.player.yaw);
    for (let i = 1; i <= 5; i++) { await pad.move(13, 940 - i * 20, 300); await page.waitForTimeout(30); }
    const yaw1 = await page.evaluate(() => window.pes.player.yaw);
    await pad.end(13);
    check(angDiff(yaw1, yaw0) > 0.15, `remaining finger resumes look after pinch (yaw Δ${angDiff(yaw1, yaw0).toFixed(2)} rad)`);
  });

  // 4. Interact at a shop opens the menu panel; close it again.
  await section('shop interact', async () => {
    const shop = await page.evaluate(() => { const s = window.pes.gameplay.shops.shops[0]; return s && { x: s.x, z: s.z, name: s.name }; });
    if (!shop) throw new Error('gameplay.shops.shops[0] missing');
    await page.evaluate(([x, z]) => window.pes.tp(x, z, 0), [shop.x, shop.z]);
    await sim(page, 0.2); await frames(page, 3, true);
    let st = await panelState(page), tapped = false;
    for (let i = 0; i < 3 && !(st.exists && !st.hidden); i++) {
      tapped = await tapTc(page, 'interact') || tapped;
      await sim(page, 0.2); await frames(page, 2, true);
      st = await panelState(page);
    }
    check(tapped, 'tapped [data-tc="interact"] at the shop');
    check(st.exists && !st.hidden && st.text.length > 20 && /dosa|coffee|thali|menu|₹|buy|eat|drink/i.test(st.text),
      `interact opens the shop menu (.gp-panel: "${st.text.slice(0, 60)}")`);
    await shot(page, '03-ipad-shop.png');
    // Tap buttons must not leave their key stuck in player.keys (interact/
    // ride/exit once sent keydown with no keyup).
    const stuck = await page.evaluate(() => [...window.pes.player.keys].filter(k => ['KeyF', 'KeyE'].includes(k)));
    check(stuck.length === 0, `no stuck KeyF/KeyE after interact tap (${stuck.join(',') || 'none'})`);
    check(await closePanel(page), 'shop panel closes');
  });

  // 5. Phone button opens the phone in the same panel system.
  await section('phone', async () => {
    check(await tapTc(page, 'phone'), 'tapped [data-tc="phone"]');
    await sim(page, 0.2); await frames(page, 2, true);
    const st = await panelState(page);
    check(st.exists && !st.hidden && st.text.length > 10, `phone opens a panel ("${st.text.slice(0, 60)}")`);
    await shot(page, '04-ipad-phone.png');
    // The phone button itself must stay tappable while the phone is open so
    // it can toggle it shut (the .tc root once hid with the panel).
    check(await tapTc(page, 'phone'), 'phone button still visible with phone open');
    await frames(page, 3, true);
    check((await panelState(page)).hidden, 'second phone tap closes the phone');
    check(await closePanel(page), 'phone panel closes');
  });

  // 5b. Sprint-toggle latch + two fingers on one held button. The latch desynced across
  // a panel (button lit, sprint off); releasing one of two fingers on Aim dropped aim.
  // Academics + cricket on touch only, at night (run 33): sit/study/refocus/exam by
  // tap, exam walk-out is not a soft-lock, stick picks the cricket shot.
  await section('academics + cricket touch', async () => {
    const label = act => page.evaluate(a => document.querySelector(`[data-tc="${a}"] span`)?.textContent ?? null, act);
    await page.evaluate(() => window.pes.time(23.2));
    const candidates = await page.evaluate(() => {
      const pes = window.pes, P = pes.player, out = [];
      for (const [x, y, z, rot] of P.benches) {
        const px = x + Math.sin(rot) * 0.9, pz = z + Math.cos(rot) * 0.9;
        pes.tp(px, pz, 0); pes.sim(0.15); pes.frames(2, true);
        if (P.vehicle) { P.dismount(); pes.sim(0.2); continue; }
        if (!P.benchNear((sx, sz) => pes.crowd?.occupied(sx, sz))) continue;
        if (pes.garage.nearest(P.pos.x, P.pos.z, 2.6, P.pos.y)) continue; // car in reach mounts instead of sitting
        out.push([+px.toFixed(2), +pz.toFixed(2)]);
        if (out.length >= 8) break;
      }
      return out;
    });
    let seated = false;
    for (const [px, pz] of candidates) {
      await page.evaluate(([x, z]) => { const pes = window.pes; pes.tp(x, z, 0); pes.sim(0.15); pes.frames(3, true); }, [px, pz]);
      if (await label('ride') !== 'Sit') continue;
      await tapTc(page, 'ride'); await sim(page, 0.4); await frames(page, 3);
      seated = await page.evaluate(() => !!window.pes.player.seat);
      if (seated) break;
      if (await page.evaluate(() => !!window.pes.player.vehicle)) await page.evaluate(() => window.pes.player.dismount());
    }
    check(seated && await label('interact') === 'Study' && await label('ride') === 'Stand',
      'academics touch: Sit tap seats, buttons read Study/Stand');
    await tapTc(page, 'interact'); await sim(page, 0.2); await frames(page, 2);
    const note = await page.evaluate(() => document.querySelector('.gp-panel .gp-note')?.textContent ?? '');
    check(await page.evaluate(() => window.pes.gameplay.panelKind) === 'study' && note.includes('tap Refocus'),
      'academics touch: Study tap opens panel with touch wording');
    await tapSelector(page, '[data-study="dsa"]'); await sim(page, 0.3); await frames(page, 3);
    check(await page.evaluate(() => window.pes.gameplay.academics.studying) && await label('interact') === 'Refocus',
      'academics touch: subject tap starts session, button reads Refocus');
    const distracted = await page.evaluate(() => {
      const pes = window.pes, A = pes.gameplay.academics;
      for (let i = 0; i < 80 && A.studying && !A.session?.distracted; i++) pes.sim(0.25);
      return !!A.session?.distracted;
    });
    await frames(page, 2);
    const objective = await page.evaluate(() => document.querySelector('.gp-objective')?.textContent ?? '');
    await tapTc(page, 'interact'); await sim(page, 0.2);
    check(distracted && objective.includes('tap Refocus') && !objective.includes('press F') &&
      await page.evaluate(() => !window.pes.gameplay.academics.session?.distracted && window.pes.gameplay.academics.studying),
      'academics touch: distraction objective says tap Refocus, tap refocuses');
    await tapTc(page, 'ride'); await sim(page, 0.4); await frames(page, 2);
    check(await page.evaluate(() => !window.pes.player.seat && !window.pes.gameplay.academics.studying),
      'academics touch: Stand tap ends session');
    await tapTc(page, 'phone'); await sim(page, 0.2); await frames(page, 2);
    await tapSelector(page, '[data-tab="study"]'); await sim(page, 0.2); await frames(page, 2);
    const phoneText = await page.evaluate(() => document.querySelector('.gp-panel')?.textContent ?? '');
    check(phoneText.includes('tap Study') && !phoneText.includes('then F'),
      'academics touch: phone study tab uses touch wording');
    await closePanel(page);
    // Exam by tap, walk out, study again (the run-33 soft-lock).
    await page.evaluate(() => { const S = window.pes.gameplay.state; S.academics.know.dsa = 80; S.energy = 90; });
    await frames(page, 3);
    if (!await page.evaluate(() => !!window.pes.player.seat)) { await tapTc(page, 'ride'); await sim(page, 0.4); await frames(page, 3); }
    await tapTc(page, 'interact'); await sim(page, 0.2); await frames(page, 2);
    await tapSelector(page, '[data-exam="dsa"]'); await sim(page, 0.2); await frames(page, 2);
    const ans = await page.evaluate(() => window.pes.gameplay.academics.exam?.answer);
    await tapSelector(page, `[data-answer="${ans}"]`); await sim(page, 0.2); await frames(page, 2);
    check(await page.evaluate(() => window.pes.gameplay.academics.exam?.answered === true),
      'academics touch: exam answer tap registers');
    await tapSelector(page, '[data-walkout]'); await sim(page, 0.2); await frames(page, 3);
    const walkedOut = await page.evaluate(() => !window.pes.gameplay.academics.exam && !window.pes.gameplay.panelOpen);
    await tapTc(page, 'interact'); await sim(page, 0.2); await frames(page, 2);
    await tapSelector(page, '[data-study="os"]'); await sim(page, 0.4); await frames(page, 2);
    check(walkedOut && await page.evaluate(() => window.pes.gameplay.academics.studying),
      'academics touch: exam walk-out clears exam, study rows work again');
    await tapTc(page, 'ride'); await sim(page, 0.4); await frames(page, 2);
    // Cricket: stick up = loft.
    await page.evaluate(() => { const pes = window.pes, g = pes.gameplay.cricket.ground; pes.tp(g.x, g.z, 0); pes.sim(0.3); pes.frames(3, true); });
    check(await label('interact') === 'Cricket', 'cricket touch: button reads Cricket at the ground');
    await tapTc(page, 'interact'); await sim(page, 0.3); await frames(page, 3);
    const cObjective = await page.evaluate(() => document.querySelector('.gp-objective')?.textContent ?? '');
    check(await page.evaluate(() => window.pes.gameplay.cricket.active) && cObjective.includes('stick picks side') &&
      await label('ride') === 'Walk off',
      'cricket touch: innings starts by tap, objective + Walk off label are touch wording');
    const zone = await box(page, '[data-tc="stick-zone"]');
    const sx = zone.x + zone.width * 0.5, sy = zone.y + zone.height * 0.75;
    await pad.start(1, sx, sy); await pad.move(1, sx, sy - 70); await frames(page, 2);
    const atCrease = await page.evaluate(() => {
      const pes = window.pes, C = pes.gameplay.cricket;
      for (let i = 0; i < 600; i++) {
        pes.sim(0.04);
        const b = C.ballPos();
        if (C.phase === 'delivery' && Math.hypot(b.x - pes.player.pos.x, b.z - pes.player.pos.z) < 1.7) return true;
        if (C.phase !== 'delivery' && C.phase !== 'ready') return false;
      }
      return false;
    });
    const btn = await box(page, '[data-tc="interact"]');
    if (btn) { await pad.start(2, ...centre(btn)); await pad.end(2); }
    await frames(page, 2);
    const shotInfo = await page.evaluate(() => {
      const pes = window.pes, C = pes.gameplay.cricket;
      const gy = pes.spatial.heightAt(pes.player.pos.x, pes.player.pos.z);
      let maxH = 0;
      for (let i = 0; i < 16; i++) { pes.sim(0.1); maxH = Math.max(maxH, C.ballPos().y - gy); }
      return { phase: C.phase, loft: C.shot?.loft ?? null, maxH: +maxH.toFixed(2) };
    });
    await pad.end(1);
    check(atCrease && shotInfo.loft === true && shotInfo.maxH > 3,
      `cricket touch: stick-up swing lofts (max height ${shotInfo.maxH} m)`);
    await tapTc(page, 'ride'); await sim(page, 0.3); await frames(page, 2);
    check(!await page.evaluate(() => window.pes.gameplay.cricket.active),
      'cricket touch: Walk off tap ends the innings');
    await page.evaluate(() => { window.pes.settings.clock = 'real'; });
  });

  // Run 41: sem-hall guest talk on touch (label Seminar/Note, tap flow,
  // seated camera clear of the row behind, Stand tap slips out).
  await section('seminar touch', async () => {
    const label = act => page.evaluate(a => document.querySelector(`[data-tc="${a}"] span`)?.textContent ?? null, act);
    await page.evaluate(() => {
      const pes = window.pes, S = pes.gameplay.state;
      S.seminars = { attended: 0, best: 0, nextAt: 0 }; S.energy = 90; S.hunger = 90;
      pes.player.creative = false;
    });
    let seated = false;
    for (let i = 0; i < 12 && !seated; i++) {
      await page.evaluate(idx => {
        const pes = window.pes, P = pes.player, SEM = pes.gameplay.seminar, v = SEM.venue;
        if (P.seat) { P.standUp(); pes.sim(0.3); }
        const spots = pes.world.spots.filter(q => q.k === 'sit' && q.y > v.y0 + 0.5 && q.y < v.y1
          && Math.hypot(q.x - v.x, q.z - v.z) < v.r)
          .sort((a, b) => a.y - b.y || Math.hypot(a.x - v.x, a.z - v.z) - Math.hypot(b.x - v.x, b.z - v.z));
        const spot = spots[idx];
        if (spot) { P.place(spot.x + Math.sin(spot.f) * 0.9, spot.z + Math.cos(spot.f) * 0.9, 0, spot.y); pes.sim(0.2); pes.frames(3, true); }
      }, i);
      if (await label('ride') !== 'Sit') continue;
      await tapTc(page, 'ride'); await sim(page, 0.4); await frames(page, 3);
      seated = await page.evaluate(() => !!window.pes.player.seat && window.pes.gameplay.seminar.near());
    }
    check(seated && await label('interact') === 'Seminar' && await label('ride') === 'Stand',
      'seminar touch: Sit tap seats in hall, buttons read Seminar/Stand');
    const cam = await page.evaluate(() => {
      const pes = window.pes, P = pes.player;
      P.yaw = P.seat.yaw + Math.PI; P.pitch = 0.24; pes.sim(1.5); pes.frames(2, true);
      const c = pes.camera.position;
      const near = pes.crowd.list.filter(q => Math.hypot(q.x - P.pos.x, q.z - P.pos.z) < 3)
        .map(q => [q.mode, +Math.hypot(q.x - P.pos.x, q.z - P.pos.z).toFixed(2), +(q.y - P.pos.y).toFixed(2)]);
      return { dist: +P.distNow.toFixed(2), blocked: pes.spatial.camBlocked(c.x, c.y, c.z, 0), near };
    });
    check(cam.dist > 1.2 && !cam.blocked,
      `seminar touch: seated camera clear of row behind (dist ${cam.dist}, was 0.16 collapsed, near ${JSON.stringify(cam.near)})`);
    await shot(page, 'seminar-seated.png');
    await tapTc(page, 'interact'); await sim(page, 0.2); await frames(page, 2);
    const board = await page.evaluate(() => ({
      kind: window.pes.gameplay.panelKind,
      note: document.querySelector('.gp-panel .gp-note')?.textContent ?? '',
    }));
    check(board.kind === 'seminar' && board.note.includes('tap Note'),
      'seminar touch: Seminar tap opens board with tap-Note wording');
    await tapSelector(page, '[data-attend]'); await sim(page, 0.3); await frames(page, 3);
    check(await page.evaluate(() => window.pes.gameplay.seminar.active) && await label('interact') === 'Note',
      'seminar touch: attend tap starts talk, button reads Note');
    // Wait for a note window in sim time, then tap Note for real.
    const windowOpen = await page.evaluate(() => {
      const pes = window.pes, SEM = pes.gameplay.seminar;
      for (let i = 0; i < 160 && SEM.active && SEM.state.phase === 'talk' && !SEM.state.noteWindow; i++) pes.sim(0.25);
      return !!SEM.state?.noteWindow;
    });
    await frames(page, 2);
    const objective = await page.evaluate(() => document.querySelector('.gp-objective')?.textContent ?? '');
    await tapTc(page, 'interact'); await sim(page, 0.2); await frames(page, 2);
    check(windowOpen && objective.includes('Tap Note') &&
      await page.evaluate(() => window.pes.gameplay.seminar.state.notes >= 1),
      'seminar touch: objective says Tap Note, tap takes the note');
    await tapTc(page, 'ride'); await sim(page, 0.4); await frames(page, 2);
    check(await page.evaluate(() => !window.pes.player.seat && !window.pes.gameplay.seminar.active
      && window.pes.gameplay.state.seminars.attended === 0),
      'seminar touch: Stand tap slips out, no credit');
  });

  await section('sprint latch + two-finger hold', async () => {
    await page.evaluate(() => { window.pes.settings.touchSprintToggle = true; });
    check(await tapTc(page, 'sprint'), 'tapped [data-tc="sprint"] (toggle mode)');
    await frames(page, 2, true);
    check(await page.evaluate(() => window.pes.player.touch.sprint), 'sprint latch on');
    await tapTc(page, 'phone'); await frames(page, 3, true);
    await tapTc(page, 'phone'); await frames(page, 3, true); await sim(page, 0.3);
    const latch = await page.evaluate(() => ({
      sprint: window.pes.player.touch.sprint,
      on: document.querySelector('[data-tc="sprint"]').classList.contains('on'),
    }));
    check(latch.sprint && latch.on, `sprint latch survives phone open/close (sprint=${latch.sprint}, button lit=${latch.on})`);
    await tapTc(page, 'sprint'); await frames(page, 2, true);
    await page.evaluate(() => { window.pes.settings.touchSprintToggle = false; window.pes.touch.applySettings(); });
    const aim = await box(page, '[data-tc="aim"]');
    if (aim) {
      await pad.start(14, aim.x + 18, aim.y + aim.height / 2);
      await pad.start(15, aim.x + aim.width - 18, aim.y + aim.height / 2);
      await page.waitForTimeout(60);
      await pad.end(14); await page.waitForTimeout(60);
      check(await page.evaluate(() => window.pes.player.touch.aim), 'aim held by second finger after first releases');
      await pad.end(15);
    }
  });

  // 6. Map button opens the big map; its close button (or Escape) hides it.
  await section('big map', async () => {
    check(await tapTc(page, 'map'), 'tapped [data-tc="map"]');
    await frames(page, 3, true);
    const open = await page.evaluate(() => { const m = document.getElementById('bigmap'); return !!m && !m.hidden; });
    check(open, 'map button shows #bigmap');
    await shot(page, '05-ipad-map.png');
    // The big map pauses the game and carries its own close button (the
    // phone, which stays in play mode, toggles via its top button instead).
    let closed = false;
    for (const sel of ['[data-tc="map-close"]', '#bigmap-close']) {
      if (await tapSelector(page, sel)) { closed = true; break; }
    }
    if (!closed) await escape(page, () => page.evaluate(() => !document.getElementById('bigmap')?.hidden).catch(() => false));
    await frames(page, 2, true);
    const hidden = await page.evaluate(() => document.getElementById('bigmap')?.hidden);
    check(hidden === true, `big map closes (${closed ? 'close button' : 'Escape'})`);
    await closePanel(page); // mop up any pause panel Escape may have raised
  });

  // 6b. Spectate on touch: the stick zone and top buttons stay up and the
  // stick flies the camera (the .tc root once hid entirely in spectate, so
  // the camera could not move). Entry is staged; the pause-menu row that a
  // finger uses calls the same setMode.
  await section('spectate stick', async () => {
    await page.evaluate(() => window.pes.spectate(true));
    await frames(page, 3, true);
    let zone = await box(page, '[data-tc="stick-zone"]');
    for (let i = 0; i < 4 && !zone; i++) { await frames(page, 3, true); await page.waitForTimeout(150); zone = await box(page, '[data-tc="stick-zone"]'); }
    const diag = zone ? '' : await page.evaluate(() => {
      const z = document.querySelector('[data-tc="stick-zone"]'), tc = document.querySelector('.tc');
      return ` body="${document.body.className}" tc="${tc.className}/${getComputedStyle(tc).display}" zone="${z.style.display}" hudHidden=${document.getElementById('hud').hidden} spec=${window.pes.spectator.enabled}`;
    }).catch(() => ' (diag failed)');
    check(!!zone, `stick zone visible in spectate${diag}`);
    const cam0 = await page.evaluate(() => ({ x: window.pes.camera.position.x, z: window.pes.camera.position.z }));
    await pad.drag(page, 5, 200, 620, 200, 524);
    await sim(page, 1.2); // sim steps the spectator; no render frames needed
    const cam1 = await page.evaluate(() => ({ x: window.pes.camera.position.x, z: window.pes.camera.position.z }));
    const moved = Math.hypot(cam1.x - cam0.x, cam1.z - cam0.z);
    check(moved > 1, `spectator stick flies the camera (${moved.toFixed(1)} m)`);
    await pad.end(5);
    await page.evaluate(() => window.pes.spectate(false));
    await frames(page, 3, true);
  });

  // 7. Ride by touch, hold throttle to drive, steer while holding, release with nothing stuck.
  await section('vehicle', async () => {
    // Stand beside a vehicle that is actually parked there now: the Duke baked at (47,-60)
    // is routinely taken by student traffic before this section runs, so the old fixed
    // teleport landed 1.6 m from an empty bay -- ride button dim, tap correctly did nothing,
    // and the section failed as "button visible but ineffective".
    const beside = await page.evaluate(() => {
      const parked = window.pes.garage.parked.filter(r => !r.taken);
      parked.sort((a, b) => Math.hypot(a.x - 47.5, a.z + 58.5) - Math.hypot(b.x - 47.5, b.z + 58.5));
      const v = parked[0];
      window.pes.tp(v.x + 1.1, v.z, 2.4);
      return { key: v.key, x: v.x, z: v.z };
    });
    console.log(`     vehicle section: standing beside parked ${beside.key} at (${beside.x}, ${beside.z})`);
    await sim(page, 0.2); await frames(page, 3, true);
    const mounted = () => page.evaluate(() => !!window.pes.player.vehicle);
    let sawRide = false, via = null;
    for (let i = 0; i < 4 && !await mounted(); i++) {
      const b = await box(page, '[data-tc="ride"]');
      // The ride button is always rendered, dimmed when nothing is in reach: only a lit
      // button counts as "visible" for the mount assertion.
      const lit = await page.evaluate(() => !document.querySelector('[data-tc="ride"]')?.classList.contains('dim'));
      if (b && lit) {
        sawRide = true;
        await page.touchscreen.tap(...centre(b));
        via = 'touch ride button';
      }
      await frames(page, 3, true); await sim(page, 0.2);
      if (!b) await page.waitForTimeout(150);
    }
    if (!await mounted()) {
      if (sawRide) check(false, 'touch ride button was visible but tapping it did not mount');
      via = sawRide ? 'pes.ride() fallback (button visible but ineffective)' : 'pes.ride() fallback (ride button hidden)';
      await page.evaluate(() => window.pes.ride());
      await frames(page, 3, true);
    }
    const veh = await page.evaluate(() => window.pes.player.vehicle?.m?.name ?? null);
    check(!!veh, `mounted a vehicle via ${via} (${veh})`);
    if (!veh) throw new Error('no vehicle to drive');

    const present = await page.evaluate(() => [...document.querySelectorAll('[data-tc]')].map(el => el.dataset.tc));
    const missing = EXPECTED_TC.filter(a => !present.includes(a));
    check(missing.length === 0, `all expected touch buttons exist${missing.length ? ` (missing: ${missing.join(', ')})` : ''}`);

    let throttle = null;
    for (let i = 0; i < 5 && !throttle; i++) { throttle = await box(page, '[data-tc="throttle"]'); if (!throttle) await frames(page, 3, true); }
    check(!!throttle, '[data-tc="throttle"] visible in the vehicle');
    if (!throttle) throw new Error('throttle button hidden, cannot drive by touch');
    for (const a of ['brake', 'steer-left', 'steer-right']) {
      check(!!await box(page, `[data-tc="${a}"]`), `[data-tc="${a}"] visible in the vehicle`);
    }

    await pad.start(3, ...centre(throttle));
    await page.waitForTimeout(100);
    await sim(page, 2.5);
    const speed = await page.evaluate(() => {
      const v = window.pes.player.vehicle;
      return v ? Math.abs(v.v ?? v.speed ?? Math.hypot(v.vx ?? 0, v.vz ?? 0)) : 0;
    });
    check(speed > 3, `held throttle drives (${speed.toFixed(1)} m/s)`);
    await shot(page, '02-ipad-driving.png');

    const heading0 = await page.evaluate(() => window.pes.player.vehicle?.heading ?? 0);
    const steer = await box(page, '[data-tc="steer-left"]');
    let steerRegistered = false;
    if (steer) {
      await pad.start(4, ...centre(steer)); // second finger, throttle still held
      await page.waitForTimeout(100);
      const held = await inputState(page);
      steerRegistered = held.keys.includes('KeyA') || held.keys.includes('ArrowLeft')
        || (held.stick?.x ?? 0) < -0.2 || (held.pad?.x ?? 0) < -0.2
        || touchPressed(held.touch, 'steer-left');
      await sim(page, 0.8);
    }
    const heading1 = await page.evaluate(() => window.pes.player.vehicle?.heading ?? 0);
    check(angDiff(heading1, heading0) > 0.04 || steerRegistered,
      `steer-left while holding throttle (heading Δ${angDiff(heading1, heading0).toFixed(2)} rad, input registered: ${steerRegistered})`);

    await pad.endAll();
    await sim(page, 0.3); await frames(page, 2, true);
    const after = await inputState(page);
    const stuckKeys = after.keys.filter(k => ['KeyW', 'ArrowUp', 'KeyA', 'ArrowLeft'].includes(k));
    const stuckTouch = touchPressed(after.touch, 'throttle') || touchPressed(after.touch, 'steer-left');
    check(stuckKeys.length === 0 && (after.trig?.gas ?? 0) < 0.05 && (stickMag(after) ?? 0) < 0.15 && !stuckTouch,
      `no stuck throttle/steer after release (keys: ${after.keys.join(',') || 'none'}, gas ${after.trig?.gas ?? 'n/a'})`);

    // Both steer buttons: releasing the second must fall back to the finger
    // still held (it used to zero the axis, leaving the car steering the
    // wrong way then straight with the left thumb still down).
    const sl = await box(page, '[data-tc="steer-left"]'), sr = await box(page, '[data-tc="steer-right"]');
    if (sl && sr) {
      await pad.start(6, ...centre(sl)); await page.waitForTimeout(60);
      await pad.start(7, ...centre(sr)); await page.waitForTimeout(60);
      await pad.end(7); await page.waitForTimeout(60); await frames(page, 2, true);
      const x = await page.evaluate(() => window.pes.player.touch.x);
      check(x < -0.5, `releasing steer-right falls back to held steer-left (touch.x ${x.toFixed(2)})`);
      await pad.end(6); await frames(page, 2, true);
    }

    // Night: student traffic runs with head/tail lamps lit (they only ever
    // lit for indicating/braking, so campus traffic drove pitch dark).
    await page.evaluate(() => window.pes.time(21));
    await frames(page, 3, true); await sim(page, 0.5);
    const lampScales = await page.evaluate(() => {
      const st = window.pes.studentTraffic, p = window.pes.player.pos;
      let ai = 0, bd = 1e9;
      st.agents.forEach((a, i) => { if (a.state === 'parked') return; const d = Math.hypot(a.x - p.x, a.z - p.z); if (d < bd) { bd = d; ai = i; } });
      const m = st.lamps.instanceMatrix.array, out = [];
      for (let li = 0; li < 4; li++) { const o = (ai * 4 + li) * 16; out.push(Math.hypot(m[o], m[o + 1], m[o + 2])); }
      return out;
    });
    check(lampScales.every(s => s > 0.5), `student traffic lamps lit at night (scales ${lampScales.map(s => s.toFixed(2)).join(',')})`);
    // Exit by touch, then dawn: the abandoned vehicle's auto lights go out.
    // Stage a stopped vehicle first: exit is refused above 3 m/s by design.
    const brkBtn = await box(page, '[data-tc="brake"]');
    if (brkBtn) { await pad.start(8, ...centre(brkBtn)); await sim(page, 2.5); await pad.endAll(); }
    await sim(page, 0.5);
    check(await tapTc(page, 'exit'), 'tapped [data-tc="exit"]');
    await sim(page, 0.3); await frames(page, 2, true);
    check(await page.evaluate(() => !window.pes.player.vehicle), 'exit button dismounts');
    await page.evaluate(() => window.pes.time(10));
    await frames(page, 3, true);
    const abandoned = await page.evaluate(() => {
      const v = window.pes.garage.live[window.pes.garage.live.length - 1];
      return v ? { lightsOn: v.lightsOn, cone: v.cone?.visible } : null;
    });
    check(abandoned && !abandoned.lightsOn && !abandoned.cone,
      `abandoned auto lights off by day (lightsOn=${abandoned?.lightsOn}, cone=${abandoned?.cone})`);
  });

  await page.context().close().catch(() => {});

  // 8. iPadOS desktop-UA: Macintosh UA + touch must still boot (not gated as a phone, not a plain desktop).
  await section('iPadOS desktop UA', async () => {
    const { ctx, page: p } = await newPage({
      viewport: { width: 1180, height: 820 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: UA.mac,
    });
    try { await boot(p, 'iPadOS desktop-UA'); } finally { await ctx.close().catch(() => {}); }
  }, false);

  // 9. Small phone: gated, game never loads.
  await section('phone gate', async () => {
    const { ctx, page: p } = await newPage({
      viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, userAgent: UA.iphone,
    });
    try {
      await p.goto(`${base}?q=low&step`, { timeout: 120_000 });
      await p.waitForTimeout(2500);
      const st = await p.evaluate(() => ({
        handheld: document.documentElement.classList.contains('handheld'),
        pes: typeof window.pes,
      }));
      check(st.handheld, 'phone: html.handheld set');
      check(await p.locator('#gate').isVisible().catch(() => false), 'phone: #gate visible');
      check(st.pes === 'undefined', `phone: window.pes undefined (game not loaded, got ${st.pes})`);
    } finally { await ctx.close().catch(() => {}); }
  }, false);

  // 11. Extra screenshot contexts: iPad portrait and an Android tablet.
  if (shots) {
    for (const [name, opts] of [
      ['06-ipad-portrait.png', { viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: UA.ipad }],
      ['07-android-landscape.png', { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true, userAgent: UA.androidTablet }],
    ]) {
      await section(`shot ${name}`, async () => {
        const { ctx, page: p } = await newPage(opts);
        try {
          await boot(p, name);
          await tapSelector(p, '[data-act="play"]');
          await frames(p, 3, true);
          await shot(p, name);
        } finally { await ctx.close().catch(() => {}); }
      }, false);
    }
  }

  // 10. Console / page errors from every context.
  const real = errors.filter(e => !e.includes('ERR_TUNNEL_CONNECTION_FAILED'));
  check(real.length === 0, `no console errors${real.length ? ': ' + real.slice(0, 3).join(' | ') : ''}`);
} finally {
  await browser.close().catch(() => {});
  await server.close().catch(() => {});
}

console.log(fails.length ? `\n${fails.length} FAIL(s):\n- ${fails.join('\n- ')}` : '\nall tablet checks passed');
process.exit(fails.length ? 1 : 0);
