import { defineConfig } from 'vite';

// Social crawlers ignore a relative og:image, and Vite's relative base rewrites "/og.png" into "./og.png".
const site = `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL || 'pesaround.vercel.app'}`;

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
  plugins: [absoluteSeo()],
  build: { target: 'es2022', assetsInlineLimit: 0, chunkSizeWarningLimit: 900 },
  server: { headers: { 'Cache-Control': 'no-store' } },
});
