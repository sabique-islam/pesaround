/** A public file, with a query that changes when the baked world or the models change.
 *  Browsers and the CDN can keep the response forever; the next deploy asks for a new URL. */
export function asset(file) {
  const path = `${import.meta.env.BASE_URL}${String(file).replace(/^\//, '')}`;
  // eslint-disable-next-line no-undef
  const v = typeof __PES_WORLD_VERSION__ === 'string' ? __PES_WORLD_VERSION__ : '';
  return v ? `${path}?v=${v}` : path;
}
