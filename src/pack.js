// The world pack stays in the browser for a week, so a return visit does not download it again.
// Localhost and the boot check always fetch, otherwise a rebake would be invisible for seven days.
const CACHE = 'pes-world';
const WEEK = 7 * 24 * 60 * 60 * 1000;
const KEY = 'https://pes.local/data/world.json';

async function open() {
  try { return 'caches' in self ? await caches.open(CACHE) : null; } catch { return null; }
}

async function read(allowStale) {
  const cache = await open(); if (!cache) return null;
  const hit = await cache.match(KEY).catch(() => null); if (!hit) return null;
  const saved = Number(hit.headers.get('x-saved') || 0);
  if (!allowStale && (!saved || Date.now() - saved >= WEEK)) return null;
  try { return await hit.json(); } catch { return null; }
}

async function save(text) {
  const cache = await open(); if (!cache) return;
  await cache.put(KEY, new Response(text, {
    headers: { 'content-type': 'application/json', 'x-saved': String(Date.now()) },
  })).catch(() => {});
}

/** @param {string} url @param {{ fresh?: boolean }} [opt] */
export async function loadPack(url, opt = {}) {
  if (!opt.fresh) {
    const hit = await read(false);
    if (hit) return hit;
  }
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`world data ${res.status}`);
    const text = await res.text();
    const data = JSON.parse(text);
    if (!opt.fresh) save(text);
    return data;
  } catch (e) {
    const stale = await read(true);
    if (stale) return stale;
    throw e;
  }
}
