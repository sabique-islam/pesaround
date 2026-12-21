// Gamepads with the browser's standard mapping (Xbox, PlayStation and most others). Buttons press the keys they
// stand for, so every keyboard handler (ride, map, menu, camera, horn, lights) works unchanged; the sticks and
// triggers are analog and go straight to the player.
//
//   Left stick   move / steer (on a bike, up/down shifts your weight: stoppie / wheelie)   Right stick  look
//   RT / LT      throttle / brake (front brake on a bike); on foot LT is hold-to-aim (shoulder camera)
//   A (Cross)    jump, rear brake / handbrake, fly up, vault/mantle, swim climb-out
//   Y (Triangle) ride, get off, sit, lift   B (Circle)   wave / fly down
//   X (Square)   horn                    LB           headlights
//   RB or L3     run (sprint, stamina) / boost   R3   first / third person
//   D-pad up     phone (KeyP)            D-pad down   crouch toggle (KeyX)
//   D-pad left   swap aim shoulder (KeyZ)   D-pad right  hold to aim (KeyR)
//   View/Share   map                     Menu/Options pause

const BUTTONS = {
  0: 'Space', 1: 'KeyQ', 2: 'KeyH', 3: 'KeyE', 4: 'KeyL', 5: 'ShiftLeft', 8: 'KeyM', 9: 'Escape',
  10: 'ShiftLeft', 11: 'KeyC', 12: 'KeyP', 13: 'KeyX', 14: 'KeyZ', 15: 'KeyR',
};
const DEAD = 0.16;
const axis = v => (Math.abs(v) < DEAD ? 0 : Math.sign(v) * (Math.abs(v) - DEAD) / (1 - DEAD));
// Triggers get a deadzone too: a resting trigger reporting 0.03-0.04 crept a bike forward
// (0.85 m in 4 s) and dragged the front brake while coasting. Rescaled so full pull is still 1.
const trigger = v => (v < 0.06 ? 0 : Math.min(1, (v - 0.06) / 0.94));
export { axis as padAxis, trigger as padTrigger };

export function createGamepad(player, { onInput } = {}) {
  const held = new Set();
  let index = null;
  addEventListener('gamepadconnected', e => { if (e.gamepad.mapping === 'standard' || index == null) index = e.gamepad.index; });
  addEventListener('gamepaddisconnected', e => { if (e.gamepad.index === index) { index = null; release(); } });
  const key = (type, code) => dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  function release() {
    for (const c of held) key('keyup', c);
    held.clear();
    player.pad.x = player.pad.y = 0; player.trig.gas = player.trig.brake = 0;
  }
  return {
    get connected() { return index != null; },
    poll(dt) {
      if (index == null || !navigator.getGamepads) return;
      const gp = navigator.getGamepads()[index];
      // Pad vanished without a disconnect event: release everything rather than leaving
      // Shift/stick/triggers stuck on. If it comes back, the next poll re-presses cleanly.
      if (!gp || !gp.connected) { if (held.size || player.pad.x || player.pad.y || player.trig.gas || player.trig.brake) release(); return; }
      const want = new Set();
      let any = false;
      for (const [b, code] of Object.entries(BUTTONS)) if (gp.buttons[b]?.pressed) { want.add(code); any = true; }
      for (const c of want) if (!held.has(c)) key('keydown', c);
      for (const c of held) if (!want.has(c)) key('keyup', c);
      held.clear(); for (const c of want) held.add(c);
      player.pad.x = axis(gp.axes[0] ?? 0); player.pad.y = axis(gp.axes[1] ?? 0);
      player.trig.gas = trigger(gp.buttons[7]?.value ?? 0); player.trig.brake = trigger(gp.buttons[6]?.value ?? 0);
      const lx = axis(gp.axes[2] ?? 0), ly = axis(gp.axes[3] ?? 0);
      if (lx || ly) player.padLook(lx, ly, dt);
      if (any || lx || ly || player.pad.x || player.pad.y || player.trig.gas > 0.05 || player.trig.brake > 0.05) onInput?.();
    },
  };
}
