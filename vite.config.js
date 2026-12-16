import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync, existsSync } from 'node:fs';

// Social crawlers ignore a relative og:image, and Vite's relative base rewrites "/og.png" into "./og.png".
const site = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'pesaround.vercel.app'}`;
// Vercel sets this when Web Analytics is enabled. It is the per-project script path.
// The public /_vercel/insights/script.js path is on ad-block lists, so laptop browsers never send a page view.
const analyticsConfig = process.env.VERCEL_OBSERVABILITY_CLIENT_CONFIG || '';
if (process.env.VERCEL) console.log(analyticsConfig ? 'analytics: project script path' : 'analytics: no VERCEL_OBSERVABILITY_CLIENT_CONFIG, using /_vercel/insights');

// Every campus with a baked world (public/data/<id>/world.json), each with a short hash of that world, built into
// the game so a browser drops its saved copy when the world changes and the menu knows which campuses exist.
const dataDir = new URL('./public/data/', import.meta.url);
const campuses = readdirSync(dataDir, { withFileTypes: true })
  .filter(d => d.isDirectory() && existsSync(new URL(`${d.name}/world.json`, dataDir))).map(d => d.name).sort();
const worldVersions = Object.fromEntries(campuses.map(c =>
  [c, createHash('sha1').update(readFileSync(new URL(`${c}/world.json`, dataDir))).digest('hex').slice(0, 12)]));

// A short hash of every baked world and the models. Model URLs carry it (src/url.js), which is what makes their
// cache immutable, so it changes whenever any of them does.
function assetVersion() {
  const hash = createHash('sha1');
  for (const c of campuses) hash.update(readFileSync(new URL(`${c}/world.json`, dataDir)));
  const dir = new URL('./public/models/', import.meta.url);
  for (const name of readdirSync(dir).filter(n => n.endsWith('.glb')).sort()) {
    hash.update(name);
    hash.update(readFileSync(new URL(name, dir)));
  }
  return hash.digest('hex').slice(0, 12);
}
const assetToken = assetVersion();

// One page per campus: index.html is Electronic City at /, rr.html is Ring Road at /rr (vercel.json cleanUrls).
const pages = { main: 'index.html', rr: 'rr.html' };
const input = Object.fromEntries(Object.entries(pages).filter(([, f]) => existsSync(new URL(`./${f}`, import.meta.url)))
  .map(([k, f]) => [k, fileURLToPath(new URL(`./${f}`, import.meta.url))]));

function absoluteSeo() {
  return {
    name: 'absolute-seo',
    transformIndexHtml: {
      order: 'post',
      handler: html => html.replaceAll('__SITE__', site),
    },
  };
}

export default defineConfig({
  base: './',
  define: { __PES_ANALYTICS_CONFIG__: JSON.stringify(analyticsConfig), __PES_WORLD_VERSIONS__: JSON.stringify(worldVersions), __PES_WORLD_VERSION__: JSON.stringify(assetToken) },
  plugins: [absoluteSeo()],
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900, rollupOptions: { input } },
  server: { headers: { 'Cache-Control': 'no-store' } },
});
