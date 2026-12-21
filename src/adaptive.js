// Adaptive resolution for the Auto quality preset: judge the smoothed frame time, require it
// sustained, and cool down between changes. Reacting per frame meant a single hitch dropped
// the resolution, the next fast frames raised it again, and every change resized the renderer
// + post chain: visible sharpness flicker, worst at speed on a 120 Hz tablet where fast
// frames are 8 ms.
//
// The climb threshold must sit above a 60 Hz display's vsync interval (16.7 ms): it used to be
// 12.5 ms, which a 60 Hz panel (the iPad Air included) can never beat, so one sustained hitch
// ratcheted the resolution down for the whole session with no way back up. fastAt is now
// slowAt - 4 (17 ms on tablets, 20 ms elsewhere), and a drop cools down longer than a climb
// so a genuinely overloaded GPU does not oscillate around the limit.

export function makeAdaptive(dpr) {
  return { dpr, ema: 0, slow: 0, fast: 0, cool: 0 };
}

/** Advance one frame. Returns true when state.dpr changed (caller re-applies quality). */
export function stepAdaptive(state, rawDt, { tablet = false, maxDpr = 1.5 } = {}) {
  const real = rawDt * 1000;
  state.ema = state.ema === 0 ? real : state.ema * 0.92 + real * 0.08;
  state.cool = Math.max(0, state.cool - rawDt);
  const slowAt = tablet ? 21 : 24;
  const fastAt = slowAt - 4;
  state.slow = state.ema > slowAt ? state.slow + rawDt : 0;
  state.fast = state.ema < fastAt ? state.fast + rawDt : 0;
  if (state.cool === 0 && state.slow > 0.6 && state.dpr > 0.8) {
    state.dpr = Math.max(0.8, state.dpr - 0.1);
    state.slow = 0; state.fast = 0; state.cool = 6;
    return true;
  }
  if (state.cool === 0 && state.fast > 4 && state.dpr < maxDpr) {
    state.dpr = Math.min(maxDpr, state.dpr + 0.05);
    state.fast = 0; state.cool = 2;
    return true;
  }
  return false;
}
