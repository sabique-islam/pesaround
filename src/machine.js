/** What this browser can spend on the first paint.
 *  deviceMemory is Chromium-only and in gigabytes; a missing value is treated as unknown, not weak.
 *  A phone (coarse pointer) or a machine with few cores starts smaller so the build does not hitch. */
export function readMachine() {
  const cores = navigator.hardwareConcurrency || 4;
  const mem = navigator.deviceMemory || 0;
  const coarse = matchMedia('(pointer: coarse)').matches;
  const dpr = window.devicePixelRatio || 1;
  const frail = (mem > 0 && mem <= 2) || cores <= 2;
  const weak = frail || coarse || (mem > 0 && mem <= 4) || cores <= 4;
  return {
    cores, mem, coarse, dpr, frail, weak,
    /** Largest ground texture this machine should allocate. */
    ground: frail ? 1024 : weak ? 2048 : 4096,
    /** How far from the player the first geometry is built. The rest streams in. */
    near: frail ? 240 : weak ? 340 : 480,
    /** Chunks of each layer mounted on one frame while walking. */
    perFrame: 1,
  };
}
