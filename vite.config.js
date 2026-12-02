import { defineConfig } from 'vite';

// Social crawlers ignore a relative og:image, and Vite's relative base rewrites "/og.png" into "./og.png".
const site = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'pesaround.vercel.app'}`;
// Vercel sets this when Web Analytics is enabled. It is the per-project script path.
// The public /_vercel/insights/script.js path is on ad-block lists, so laptop browsers never send a page view.
const analyticsConfig = process.env.VERCEL_OBSERVABILITY_CLIENT_CONFIG || '';
if (process.env.VERCEL) console.log(analyticsConfig ? 'analytics: project script path' : 'analytics: no VERCEL_OBSERVABILITY_CLIENT_CONFIG, using /_vercel/insights');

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
  define: { __PES_ANALYTICS_CONFIG__: JSON.stringify(analyticsConfig) },
  plugins: [absoluteSeo()],
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { headers: { 'Cache-Control': 'no-store' } },
});
