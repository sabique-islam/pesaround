import { inject } from '@vercel/analytics';

// The default /_vercel/insights/script.js is on ad-block lists. Phones have no blocker, so the
// dashboard was only mobile. Vercel injects a per-project path at build time (__PES_ANALYTICS_CONFIG__);
// local preview and the boot check have no collector.
const host = location.hostname;
const local = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]';
if (!local) inject({ framework: 'vite' }, __PES_ANALYTICS_CONFIG__ || undefined);

// index.html sets html.handheld (small phones only) before paint; tablets boot with touch controls.
if (!document.documentElement.classList.contains('handheld')) import('./main.js');
