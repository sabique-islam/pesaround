// Reference sheets for characters, models and campus spots.
//   npm run sheets
//   node tools/sheets.mjs [characters|models|env|player|variants|...] [--gpu]
//
// Character and model sheets are renders of this repo. Environment sheets put Esri World Imagery
// (tools/fetch-imagery.mjs / the same tile service) next to a nadir in-game view of the same ground.
// Those environment PNGs embed third-party imagery, so they are written under sheets/ but gitignored.
// Google Earth 3D is attempted once; if it does not come up, the sheet says so and uses the satellite.
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { mkdir, writeFile, readFile, readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { PNG } from 'pngjs';
import jpeg from 'jpeg-js';
import { unproject, UA, RAW } from './config.mjs';

const args = process.argv.slice(2).filter(a => !a.startsWith('--'));
const gpu = process.argv.includes('--gpu');
const GROUPS = {
  characters: ['player', 'variants', 'npc'],
  models: ['vehicles', 'town', 'ground', 'props', 'people', 'furniture'],
  env: ['env'],
};

// Centres are local metres (+x east, +z south). `half` is the ground half-width of the nadir pair.
export const SPOTS = [
  { id: 'main-block', title: 'PES Main Block', x: 6, z: 0, half: 100 },
  { id: 'pixel-park', title: 'Pixel Park and food court', x: 34, z: -108, half: 85 },
  { id: 'mrd', title: 'MRD block and auditorium', x: 180, z: -245, half: 100 },
  { id: 'hospital', title: 'Hospital and KIMS', x: 205, z: -115, half: 120 },
  { id: 'cricket', title: 'Round cricket ground', x: -20, z: 138, half: 115 },
  { id: 'lake', title: 'Beratana Agrahara Lake', x: 250, z: 122, half: 110 },
  { id: 'flyover', title: 'Flyover and metro', x: -370, z: 170, half: 140 },
  { id: 'main-gate', title: 'Main gate', x: -220, z: 306, half: 80 },
  { id: 'streets-nagar', title: 'Lavakusha Nagar, streets outside the gate', x: -256, z: 21, half: 90 },
  { id: 'streets-north', title: 'North drive, between Pixel Park and the main block', x: 40, z: -58, half: 70 },
  { id: 'beratena-metro', title: 'Beratena Agrahara metro and Hindustan Petroleum', x: -700, z: -240, half: 150 },
  { id: 'ec-metro', title: 'Electronic City metro and Indian Oil', x: -90, z: 620, half: 150 },
  { id: 'nexa-lane', title: 'NEXA and the lane behind it', x: -680, z: -390, half: 140 },
  { id: 'lake-apts', title: 'SV Lake View, Adithya Garden and the lake', x: -480, z: -430, half: 160 },
];

const spotPick = new Set(args.filter(a => SPOTS.some(s => s.id === a)));
const wanted = (args.length ? args : ['characters', 'models', 'env']).flatMap(a => GROUPS[a] || [a]).filter(a => !spotPick.has(a));
const studio = wanted.filter(n => n !== 'env');
const doEnv = wanted.includes('env') || spotPick.size > 0;
const spots = spotPick.size ? SPOTS.filter(s => spotPick.has(s.id)) : SPOTS;

const OUT = 'sheets';
const Z = 19;
const VIEW = 860;

const server = await createServer({ logLevel: 'error', server: { port: 5177, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0];
const browser = await chromium.launch({
  executablePath: process.env.PW_CHROMIUM || undefined,
  args: gpu
    ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist']
    : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
});
await mkdir(OUT, { recursive: true });
const made = [];
const failed = [];
let earthNote = 'not attempted';

function pageErrors(page) {
  const errors = [];
  page.on('console', m => {
    const t = m.text();
    if (m.type() === 'error') errors.push(t);
    else if (/^render|^rendered|\.glb/.test(t)) console.log(' ', t);
  });
  page.on('pageerror', e => errors.push(e.message));
  return errors;
}

async function writeDataUrl(name, dataUrl) {
  const buf = Buffer.from(dataUrl.split(',')[1], 'base64');
  const path = `${OUT}/${name}.png`;
  await writeFile(path, buf);
  made.push({ file: path, bytes: buf.length });
  console.log(`${path}  ${(buf.length / 1024).toFixed(0)} KB`);
}

function sheetFile(name) {
  if (['player', 'variants', 'npc'].includes(name)) return `characters-${name}`;
  if (name === 'ground') return 'models-ground-street';
  return `models-${name}`;
}

if (studio.length) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
  const errors = pageErrors(page);
  await page.goto(`${base}tools/sheet-stage.html`);
  await page.waitForFunction(() => window.__sheetReady || window.__sheetError, null, { timeout: 120_000 });
  const boom = await page.evaluate(() => window.__sheetError || '');
  if (boom) { console.log(boom); failed.push('studio: ' + boom.split('\n')[0]); }
  else {
    for (const name of studio) {
      try {
        const url = await page.evaluate(n => window.__sheet.render(n), name);
        await writeDataUrl(sheetFile(name), url);
      } catch (e) {
        failed.push(`${name}: ${e.message.split('\n')[0]}`);
        console.log(`FAIL ${name}: ${e.message.split('\n')[0]}`);
      }
    }
  }
  const notes = await page.evaluate(() => window.__sheet?.notes?.() || []).catch(() => []);
  for (const n of notes) console.log('note:', n);
  const real = errors.filter(e => !/GPU stall|GL Driver|swiftshader|WebGL/i.test(e));
  for (const e of real) console.log('console:', e.slice(0, 300));
  await page.close();
}

await mkdir(`${RAW}/imagery/` + Z, { recursive: true });

function merc(lat, lon) {
  const n = 2 ** Z * 256;
  const x = ((lon + 180) / 360) * n;
  const s = Math.sin(lat * Math.PI / 180);
  const y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
  return [x, y];
}

async function tile(tx, ty) {
  const path = `${RAW}/imagery/${Z}/${tx}_${ty}.jpg`;
  if (existsSync(path)) return readFile(path);
  const url = `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${Z}/${ty}/${tx}`;
  const res = await fetch(url, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error(`${res.status} ${tx},${ty}`);
  const buf = Buffer.from(await res.arrayBuffer());
  await writeFile(path, buf);
  return buf;
}

function sample(src, sw, sh, u, v) {
  const x = Math.min(sw - 1, Math.max(0, u));
  const y = Math.min(sh - 1, Math.max(0, v));
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const x1 = Math.min(sw - 1, x0 + 1), y1 = Math.min(sh - 1, y0 + 1);
  const tx = x - x0, ty = y - y0;
  const at = (yy, xx) => (yy * sw + xx) * 4;
  const out = [0, 0, 0];
  for (let c = 0; c < 3; c++) {
    out[c] = src[at(y0, x0) + c] * (1 - tx) * (1 - ty) + src[at(y0, x1) + c] * tx * (1 - ty)
      + src[at(y1, x0) + c] * (1 - tx) * ty + src[at(y1, x1) + c] * tx * ty;
  }
  return out;
}

async function satellite(cx, cz, halfW, halfH) {
  const [latN, lonW] = unproject(cx - halfW, cz - halfH);
  const [latS, lonE] = unproject(cx + halfW, cz + halfH);
  const [x0, y0] = merc(latN, lonW);
  const [x1, y1] = merc(latS, lonE);
  const tx0 = Math.floor(x0 / 256), tx1 = Math.floor((x1 - 0.01) / 256);
  const ty0 = Math.floor(y0 / 256), ty1 = Math.floor((y1 - 0.01) / 256);
  const sw = Math.max(1, Math.ceil(x1 - x0)), sh = Math.max(1, Math.ceil(y1 - y0));
  const src = new Uint8Array(sw * sh * 4);
  src.fill(210);
  for (let i = 3; i < src.length; i += 4) src[i] = 255;
  const jobs = [];
  for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) jobs.push([tx, ty]);
  const decoded = await Promise.all(jobs.map(async ([tx, ty]) => {
    try { return { tx, ty, img: jpeg.decode(await tile(tx, ty), { useTArray: true, formatAsRGBA: true }) }; }
    catch (e) { console.log(`tile ${tx},${ty}: ${e.message}`); return null; }
  }));
  for (const hit of decoded) {
    if (!hit) continue;
    const ox = Math.round(hit.tx * 256 - x0), oy = Math.round(hit.ty * 256 - y0);
    const { width, height, data } = hit.img;
    for (let y = 0; y < height; y++) {
      const dy = oy + y;
      if (dy < 0 || dy >= sh) continue;
      const xStart = Math.max(0, -ox), xEnd = Math.min(width, sw - ox);
      for (let x = xStart; x < xEnd; x++) {
        const s = (y * width + x) * 4, d = (dy * sw + ox + x) * 4;
        src[d] = data[s]; src[d + 1] = data[s + 1]; src[d + 2] = data[s + 2]; src[d + 3] = 255;
      }
    }
  }
  const png = new PNG({ width: VIEW, height: VIEW });
  for (let y = 0; y < VIEW; y++) {
    const v = (y + 0.5) * sh / VIEW - 0.5;
    for (let x = 0; x < VIEW; x++) {
      const u = (x + 0.5) * sw / VIEW - 0.5;
      const p = sample(src, sw, sh, u, v);
      const o = (y * VIEW + x) * 4;
      png.data[o] = p[0]; png.data[o + 1] = p[1]; png.data[o + 2] = p[2]; png.data[o + 3] = 255;
    }
  }
  return PNG.sync.write(png);
}

async function probeEarth() {
  const [lat, lon] = unproject(6, 0);
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  try {
    await page.goto(`https://earth.google.com/web/@${lat.toFixed(5)},${lon.toFixed(5)},900a,400d,35y,200h,60t,0r`, { waitUntil: 'domcontentloaded', timeout: 25_000 });
    await page.waitForTimeout(12_000);
    const url = page.url();
    const buf = await page.screenshot({ type: 'png' });
    await writeFile('/tmp/earth-probe.png', buf);
    await page.keyboard.press('Escape').catch(() => {});
    const text = await page.locator('body').innerText({ timeout: 4_000 }).catch(() => '');
    const blocked = /not a robot|sign in|unsupported browser|WebGL/i.test(text) || buf.length < 20_000;
    // The web app comes up in 2D with a promo dialog over the campus. innerText often misses that dialog, so a loaded page is not treated as a 3D capture.
    if (blocked) return `Google Earth did not show the campus (${url.split('?')[0]}).`;
    return 'Google Earth web loaded the campus in 2D with a promo dialog over it, so the sheets use Esri World Imagery for a clean nadir pair.';
  } catch (e) {
    return `Google Earth capture failed: ${e.message.split('\n')[0]}.`;
  } finally { await page.close(); }
}

if (doEnv) {
  earthNote = await probeEarth();
  console.log(earthNote);
  const page = await browser.newPage({ viewport: { width: VIEW, height: VIEW }, deviceScaleFactor: 1 });
  const errors = pageErrors(page);
  // Low quality: the full campus still draws, and a software-GL boot finishes. Medium shadows did not become ready in five minutes.
  await page.goto(`${base}?shot&t=9.25&q=low`);
  let ready = false;
  try { await page.waitForFunction(() => window.pes?.ready, null, { timeout: 240_000 }); ready = true; }
  catch (e) { failed.push('game never became ready'); console.log(e.message); }
  if (!ready) {
    const real = errors.filter(e => !/GPU stall|GL Driver|swiftshader|WebGL|Automatic fallback/i.test(e));
    for (const e of real.slice(0, 12)) console.log('console:', e.slice(0, 240));
  } else {
  await page.evaluate(() => window.pes.frames(8));
  for (const spot of spots) {
    try {
      const cam = await page.evaluate(async ({ x, z, half }) => {
        const pes = window.pes;
        const g = pes.spatial.heightAt(x, z);
        pes.camera.up.set(0, 0, -1);
        const fov = pes.camera.fov * Math.PI / 180;
        const alt = half / Math.tan(fov / 2);
        pes.freeCam = [x, g + alt, z, x, g, z];
        pes.frames(12);
        pes.camera.up.set(0, 0, -1);
        pes.camera.position.set(x, g + alt, z);
        pes.camera.lookAt(x, g, z);
        pes.camera.updateProjectionMatrix();
        pes.frames(6);
        const alt2 = pes.camera.position.y - g;
        const halfV = alt2 * Math.tan(pes.camera.fov * Math.PI / 360);
        const halfH = halfV * pes.camera.aspect;
        return { halfH, halfV, g, fov: pes.camera.fov, alt: alt2 };
      }, spot);
      const sat = await satellite(spot.x, spot.z, cam.halfH, cam.halfV);
      const dataUrl = await page.evaluate(async ({ satB64, spot, cam, earthNote }) => {
        const img = new Image();
        img.src = `data:image/png;base64,${satB64}`;
        await img.decode();
        const gl = document.getElementById('gl');
        const W = 860, H = 860, gap = 28, head = 86, foot = 72;
        const c = document.createElement('canvas');
        c.width = W * 2 + gap + 36;
        c.height = head + H + foot;
        const g = c.getContext('2d');
        g.fillStyle = '#141414';
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#f2f2f2';
        g.font = '600 26px ui-monospace, monospace';
        g.fillText(spot.title, 18, 36);
        g.font = '14px ui-monospace, monospace';
        g.fillStyle = '#bdbdbd';
        g.fillText(`centre ${spot.x}, ${spot.z} m   ground ${cam.halfH.toFixed(0)} × ${cam.halfV.toFixed(0)} m   north up`, 18, 62);
        const x0 = 18, y0 = head;
        g.drawImage(img, x0, y0, W, H);
        g.drawImage(gl, x0 + W + gap, y0, W, H);
        const bar = 40 / (cam.halfH * 2) * W;
        g.strokeStyle = '#fff'; g.fillStyle = '#fff'; g.lineWidth = 2; g.font = '13px ui-monospace, monospace';
        for (const x of [x0 + 16, x0 + W + gap + 16]) {
          g.beginPath(); g.moveTo(x, y0 + H - 28); g.lineTo(x + bar, y0 + H - 28); g.stroke();
          g.fillText('40 m', x, y0 + H - 36);
          g.fillText('N', x + W / 2 - 40, y0 + 22);
        }
        g.fillStyle = '#ddd';
        g.fillText('Esri World Imagery · nadir · z19', x0, y0 + H + 24);
        g.fillText(`PES Around · nadir · 09:15 · fov ${cam.fov.toFixed(0)}°`, x0 + W + gap, y0 + H + 24);
        g.fillStyle = '#888';
        g.font = '12px ui-monospace, monospace';
        const credit = 'Esri World Imagery z19, nadir. Google Earth 3D did not yield a clean capture. Esri, Maxar, Earthstar Geographics.';
        g.fillText(credit, 18, c.height - 18);
        return c.toDataURL('image/png');
      }, { satB64: sat.toString('base64'), spot, cam, earthNote });
      await writeDataUrl(`env-${spot.id}`, dataUrl);
      console.log(`  game half ${cam.halfH.toFixed(1)} × ${cam.halfV.toFixed(1)} m  alt ${cam.alt.toFixed(0)} m`);
    } catch (e) {
      failed.push(`env ${spot.id}: ${e.message.split('\n')[0]}`);
      console.log(`FAIL env ${spot.id}: ${e.message.split('\n')[0]}`);
    }
  }
  const real = errors.filter(e => !/GPU stall|GL Driver|swiftshader|WebGL|Automatic fallback/i.test(e));
  for (const e of real.slice(0, 8)) console.log('console:', e.slice(0, 240));
  }
  await page.close();
}

const pngs = (await readdir(OUT)).filter(f => f.endsWith('.png')).sort().map(f => `${OUT}/${f}`);
const manifest = {
  made: pngs,
  failed,
  earth: earthNote,
  envCommitted: false,
  imagery: 'Esri World Imagery z19, nadir, matched to the in-game ground extent. Tiles are cached in data/<campus>/raw/imagery and are not committed.',
};
await writeFile(`${OUT}/manifest.json`, JSON.stringify(manifest, null, 2));
console.log(JSON.stringify(manifest, null, 2));
await browser.close();
await server.close();
process.exit(failed.length ? 1 : 0);
