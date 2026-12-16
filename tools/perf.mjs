// Headless performance probe. SwiftShader by default, so a machine without a GPU still
// produces numbers that can be compared before and after a change.
//   node tools/perf.mjs [--dist] [--gpu] [--label=before]
// Writes /tmp/pes-perf-<label>.json and prints the same object.
import { createServer, preview } from 'vite';
import { chromium } from 'playwright';
import { writeFileSync } from 'node:fs';

const useDist = process.argv.includes('--dist');
const gpu = process.argv.includes('--gpu');
const label = process.argv.find(a => a.startsWith('--label='))?.slice(8) || (useDist ? 'dist' : 'dev');
const port = 5197;

const server = useDist
  ? await preview({ preview: { port, strictPort: true }, logLevel: 'error' })
  : await createServer({ logLevel: 'error', server: { port, strictPort: true } });
if (!useDist) await server.listen();
const base = server.resolvedUrls.local[0];

const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || '/usr/local/bin/google-chrome',
  args: [
    ...(gpu ? ['--use-angle=metal', '--enable-gpu'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']),
    '--ignore-gpu-blocklist',
    '--enable-precise-memory-info',
    '--disable-dev-shm-usage',
  ],
});

function pct(sorted, p) {
  if (!sorted.length) return null;
  const i = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[i];
}
function summarise(samples) {
  const s = samples.filter(n => n > 0 && n < 5000).sort((a, b) => a - b);
  const sum = s.reduce((a, b) => a + b, 0);
  return {
    n: s.length,
    avg: s.length ? +(sum / s.length).toFixed(2) : null,
    p95: s.length ? +pct(s, 95).toFixed(2) : null,
    min: s.length ? +s[0].toFixed(2) : null,
    max: s.length ? +s[s.length - 1].toFixed(2) : null,
  };
}

async function scenario(quality) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1 });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
  const req = new Map();
  const finished = [];
  cdp.on('Network.responseReceived', e => {
    req.set(e.requestId, { url: e.response.url, mime: e.response.mimeType, status: e.response.status });
  });
  cdp.on('Network.loadingFinished', e => {
    const r = req.get(e.requestId);
    if (r) finished.push({ ...r, encoded: e.encodedDataLength });
  });

  await page.addInitScript(() => {
    window.__firstGL = 0;
    const mark = () => { if (!window.__firstGL) window.__firstGL = performance.now(); };
    for (const Ctor of [window.WebGL2RenderingContext, window.WebGLRenderingContext]) {
      if (!Ctor) continue;
      for (const name of ['drawElements', 'drawArrays', 'drawElementsInstanced', 'drawArraysInstanced']) {
        const orig = Ctor.prototype[name];
        if (!orig) continue;
        Ctor.prototype[name] = function (...args) { mark(); return orig.apply(this, args); };
      }
    }
    window.__long = [];
    try {
      const po = new PerformanceObserver(list => {
        for (const e of list.getEntries()) if (e.duration > 50) window.__long.push({ name: e.name, dur: Math.round(e.duration), start: Math.round(e.startTime) });
      });
      po.observe({ type: 'longtask', buffered: true });
    } catch { /* longtask not supported */ }
  });

  const t0 = Date.now();
  const url = `${base}${process.env.PERF_PAGE ?? ''}?play&q=${quality}&t=9.25`;
  console.log(`→ ${quality} ${url}`);
  await page.goto(url, { waitUntil: 'commit' });
  await page.waitForFunction(() => window.pes?.ready, null, { timeout: 300_000 });
  const loadMs = Date.now() - t0;
  console.log(`  ready in ${(loadMs / 1000).toFixed(1)} s`);

  // Let the loop settle, then read a real rendered frame.
  await page.waitForTimeout(400);
  const boot = await page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const resources = performance.getEntriesByType('resource').map(r => ({
      name: r.name, type: r.initiatorType, transfer: r.transferSize, decoded: r.decodedBodySize, dur: Math.round(r.duration),
    }));
    const mem = performance.memory ? { used: performance.memory.usedJSHeapSize, total: performance.memory.totalJSHeapSize } : null;
    return {
      firstGL: window.__firstGL,
      ready: performance.now(),
      nav: nav && { dcl: Math.round(nav.domContentLoadedEventEnd), load: Math.round(nav.loadEventEnd), response: Math.round(nav.responseEnd) },
      resources,
      mem,
      long: window.__long,
      stats: window.pes.stats(),
      boot: window.pes.boot?.() ?? null,
      triangles: window.pes.triangles?.() ?? null,
      bench: window.pes.bench(4),
    };
  });
  console.log('  phases', JSON.stringify(boot.boot), 'gpu-bench', boot.bench?.msPerFrame, 'stats', JSON.stringify(boot.stats));
  console.log('  triangles', JSON.stringify(boot.triangles));

  async function frames(n, hold) {
    if (hold) await page.keyboard.down(hold);
    const samples = await page.evaluate(async count => {
      const out = [];
      let prev = performance.now();
      await new Promise(resolve => {
        function tick(t) {
          out.push(t - prev); prev = t;
          if (out.length >= count) resolve(); else requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
      });
      return out;
    }, n);
    const mid = await page.evaluate(() => window.pes.stats());
    if (hold) await page.keyboard.up(hold);
    return { ...summarise(samples), stats: mid };
  }

  await page.click('#gl').catch(() => {});
  const idle = await frames(10);
  console.log(`  idle avg ${idle.avg} p95 ${idle.p95}`);
  const walk = await frames(12, 'KeyW');
  await page.keyboard.up('KeyW');
  console.log(`  walk avg ${walk.avg} p95 ${walk.p95}`);
  const mounted = await page.evaluate(() => {
    window.pes.tp(47.5, -58.5, 2.4);
    const ok = window.pes.ride();
    return { ok, name: window.pes.player.vehicle?.m?.name ?? null };
  });
  const drive = await frames(12, 'KeyW');
  console.log(`  drive avg ${drive.avg} p95 ${drive.p95} (${mounted.name})`);
  await page.keyboard.up('KeyW');
  const heapAfter = await page.evaluate(() => performance.memory ? performance.memory.usedJSHeapSize : null);

  const groups = { js: 0, world: 0, glb: 0, css: 0, font: 0, other: 0 };
  const decoded = { js: 0, world: 0, glb: 0 };
  for (const r of finished) {
    const u = r.url.split('?')[0];
    const n = r.encoded || 0;
    let k = 'other';
    if (u.endsWith('.glb')) k = 'glb';
    else if (/\/data\/(?:[^/]+\/)?world\.json/.test(u)) k = 'world';
    else if (u.endsWith('.js') || u.includes('/src/') || r.mime?.includes('javascript')) k = 'js';
    else if (u.endsWith('.css') || r.mime?.includes('css')) k = 'css';
    else if (/font|\.woff/.test(u)) k = 'font';
    groups[k] += n;
  }
  for (const r of boot.resources) {
    const u = r.name.split('?')[0];
    const n = r.decoded || 0;
    if (u.endsWith('.glb')) decoded.glb += n;
    else if (/\/data\/(?:[^/]+\/)?world\.json/.test(u)) decoded.world += n;
    else if (u.endsWith('.js') || u.includes('/src/')) decoded.js += n;
  }

  await context.close();
  return {
    quality,
    loadMs,
    timeToFirstFrameMs: boot.firstGL ? +boot.firstGL.toFixed(1) : null,
    readyMs: +boot.ready.toFixed(1),
    nav: boot.nav,
    wire: groups,
    decoded,
    heapBoot: boot.mem?.used ?? null,
    heapAfter,
    stats: boot.stats,
    bench: boot.bench,
    phases: boot.boot,
    triangles: boot.triangles,
    errors: errors.filter(e => !/GPU stall|GL Driver|swiftshader|WebGL warning/i.test(e)).slice(0, 8),
    idle, walk, drive,
    vehicle: mounted,
    longTasks: (boot.long || []).sort((a, b) => b.dur - a.dur).slice(0, 8),
  };
}

const report = { label, gpu: gpu ? 'metal' : 'swiftshader', at: new Date().toISOString(), base, scenarios: [] };
const only = process.argv.find(a => a.startsWith('--only='))?.slice(7);
const qualities = only ? [only] : ['low', 'high'];
for (const q of qualities) report.scenarios.push(await scenario(q));
const out = `/tmp/pes-perf-${label}.json`;
writeFileSync(out, JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
console.log('wrote', out);
await browser.close();
await server.close();
