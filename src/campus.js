// Which campus this page shows. Each HTML entry sets <html data-campus="...">: index.html is Electronic City,
// rr.html (served at /rr) is Ring Road. Everything that differs between campuses on the client lives here;
// the world itself comes from public/data/<id>/world.json.

/** @typedef {{ id: string, name: string, short: string, path: string, banner: string, about: string }} Campus */

/** @type {Record<string, Campus>} */
const ALL = {
  ec: {
    id: 'ec', name: 'Electronic City', short: 'EC', path: './',
    banner: 'PES University · EC Campus',
    about: "An unofficial walk through PES University's Electronic City campus.",
  },
  rr: {
    id: 'rr', name: 'Ring Road', short: 'RR', path: './rr',
    banner: 'PES University · RR Campus',
    about: "An unofficial walk through PES University's Ring Road campus.",
  },
};

// The build lists the campuses that have a baked world (vite.config.js), with a hash of each world.
// eslint-disable-next-line no-undef
const VERSIONS = typeof __PES_WORLD_VERSIONS__ === 'object' ? __PES_WORLD_VERSIONS__ : {};

const id = document.documentElement.dataset.campus;
/** The campus on this page. */
export const CAMPUS = ALL[id] ?? ALL.ec;
/** Hash of this campus's baked world, so a saved copy from another build is dropped. */
export const WORLD_VERSION = VERSIONS[CAMPUS.id] ?? '';
/** Campuses that can be played in this build, for the switcher. */
export const CAMPUSES = Object.values(ALL).filter(c => c.id in VERSIONS || c.id === CAMPUS.id);
