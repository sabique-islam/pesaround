// Fallback mouse capture for browsers without the Pointer Lock API — iPadOS
// Safari has element fullscreen but no pointer lock in any version (WebKit
// bug 272168), so requestPointerLock silently no-ops and the cursor stays on
// screen over the game. Capture is the closest honest equivalent: the cursor
// hides (body.mouse-captured, style.css) and plain mouse movement steers the
// camera from relative deltas, no held drag. It engages alongside a real
// pointer-lock request where one exists (lock hides the cursor natively;
// the delta path below is only read while unlocked) and releases wherever
// lock would: panels, big map, Esc/pause, finger touch, fullscreen exit,
// window blur. The one thing it cannot do is stop the OS cursor reaching a
// screen edge — movementX keeps reporting past the edge where the browser
// provides it, client deltas are the fallback where it does not.
let captured = false, engagedAt = 0, last = null;

export const mouseCaptured = () => captured;
/** When capture last engaged, so the click that engaged it is not also an interact. */
export const captureEngagedAt = () => engagedAt;

export function setMouseCapture(on) {
  on = !!on;
  if (on && !captured) engagedAt = performance.now();
  captured = on;
  last = null; // first move after (re)engage only re-seeds, never jumps the camera
  if (typeof document !== 'undefined') document.body?.classList.toggle('mouse-captured', captured);
}

/** Relative mouse delta for free look, or null while not captured. */
export function captureDelta(e) {
  if (!captured) return null;
  const prev = last;
  last = { x: e.clientX, y: e.clientY };
  if (!prev) return [0, 0];
  let dx = e.movementX, dy = e.movementY;
  if (!Number.isFinite(dx) || !Number.isFinite(dy) || (!dx && !dy)) {
    dx = e.clientX - prev.x; dy = e.clientY - prev.y;
  }
  const clamp = v => Math.max(-160, Math.min(160, v)); // a reappearing cursor must not spin the world
  return [clamp(dx), clamp(dy)];
}

// Leaving the window/app must never strand a hidden cursor.
if (typeof addEventListener !== 'undefined') addEventListener('blur', () => setMouseCapture(false));
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (document.hidden) setMouseCapture(false); });
