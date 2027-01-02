/**
 * Procedural campus sound. No samples ship with the game: footsteps, engines, horns,
 * nearby chatter and impact thuds. The context starts on the first gesture (autoplay).
 *
 * Engine voices (run 294): a four-stroke fires each cylinder once per two revolutions, so the
 * exhaust pulse rate is rpm/60 * cyl/2 Hz — a single at 6,000 rpm thumps at 50 Hz, a four at
 * 12,000 rpm screams at 400 Hz. The note is built on that pulse rate, not a made-up mapping.
 * Horns are the Indian dual-tone pair (400 + 500 Hz windtone for cars, single disc ~420 Hz on
 * small bikes, dual-tone on bigger bikes), press-and-hold.
 */
export function enginePulseHz(cyl, rpm) { return Math.max(18, (rpm / 60) * (cyl / 2)); }
export function hornTones(kind, key) {
  if (kind === 'car') return key === 'bus' ? [370, 466] : [400, 500];
  if (key === 'scooter' || key === 'cycle') return [420];
  if (key === 'panigale' || key === 's1000rr' || key === 'rs457') return [410, 510];
  return [400, 500];
}
export function createSound() {
  let ctx = null, master = null, chatter = null, pan = null, engine = null, engineF = null, engineG = null;
  let engine2 = null, engine2G = null, screechG = null, screechF = null, windG = null, windF = null, radioG = null;
  let sub = null, subG = null, chainF = null, chainG = null, hornNodes = null, prevGear = null, prevInd = 0, wasVehicle = false;
  const want = new Map();
  let unlocked = false, dead = false, step = -1, cool = 0, voiceIn = 0, noise = null, white = null;
  let station = -1, radioStep = 0, radioNext = 0, prevThr = 0, prevRpm = 0, crackleCool = 0;

  const towards = (param, value, t = 0.2) => {
    if (!ctx) return;
    const prev = want.get(param);
    if (prev != null && Math.abs(prev - value) < 1e-4) return;
    want.set(param, value);
    param.setTargetAtTime(value, ctx.currentTime, t);
  };

  function noiseBuffer() {
    const len = ctx.sampleRate * 2;
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; b = b * 0.96 + w * 0.04; d[i] = b * 6; }
    return buf;
  }

  function burst(seconds, freq, q, gain, type = 'bandpass', when = 0, dest = null) {
    if (!ctx || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = freq > 3000 && white ? white : noise; src.loop = true; // brown noise has nothing up top for hats
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    const now = when || ctx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    src.connect(f); f.connect(g); g.connect(dest ?? master);
    src.start(now); src.stop(now + seconds + 0.03);
  }
  /** One enveloped oscillator note. The building block for radio, stings and blips: no samples anywhere. */
  function tone(freq, when, dur, type = 'sine', gain = 0.04, dest = null, slideTo = 0) {
    if (!ctx) return;
    const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, when);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), when + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, when);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), when + Math.min(0.03, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    o.connect(g); g.connect(dest ?? master);
    o.start(when); o.stop(when + dur + 0.03);
  }

  function ensure() {
    if (ctx || dead) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { dead = true; return; }
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      noise = noiseBuffer();
      white = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      { const d = white.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }

      chatter = ctx.createGain(); chatter.gain.value = 0;
      const cf = ctx.createBiquadFilter(); cf.type = 'lowpass'; cf.frequency.value = 2200;
      pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      chatter.connect(cf); cf.connect(pan ?? master); if (pan) pan.connect(master);

      engine = ctx.createOscillator(); engine.type = 'sine'; engine.frequency.value = 50;
      engineF = ctx.createBiquadFilter(); engineF.type = 'lowpass'; engineF.frequency.value = 240;
      engineG = ctx.createGain(); engineG.gain.value = 0;
      engine.connect(engineF); engineF.connect(engineG); engineG.connect(master); engine.start();
      // Exhaust harmonic an octave up, sawtooth through the same filter, well under the fundamental.
      engine2 = ctx.createOscillator(); engine2.type = 'sawtooth'; engine2.frequency.value = 100;
      engine2G = ctx.createGain(); engine2G.gain.value = 0;
      engine2.connect(engine2G); engine2G.connect(engineF); engine2.start();
      // Tyre screech: looped noise through a resonant bandpass, gain driven by s.screech.
      const loop = (type, freq, q, useWhite = false) => {
        const src = ctx.createBufferSource(); src.buffer = useWhite ? white : noise; src.loop = true;
        const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
        const g = ctx.createGain(); g.gain.value = 0;
        src.connect(f); f.connect(g); g.connect(master); src.start();
        return [f, g];
      };
      sub = ctx.createOscillator(); sub.type = 'triangle'; sub.frequency.value = 30;
      subG = ctx.createGain(); subG.gain.value = 0;
      sub.connect(subG); subG.connect(engineF); sub.start();
      [screechF, screechG] = loop('bandpass', 900, 7, true);
      [chainF, chainG] = loop('bandpass', 2400, 9, true); // chain/drivetrain whine at speed
      [windF, windG] = loop('lowpass', 380, 0.6); // wind rush at speed
      radioG = ctx.createGain(); radioG.gain.value = 0.9; radioG.connect(master);
    } catch {
      dead = true; ctx = null;
    }
  }

  /** Press-and-hold horn: dual-tone 400+500 Hz through a speaker-like bandpass (single 420 Hz
   *  disc on scooter/cycle). hornStart begins it, hornStop releases with a short fall. */
  function hornStart(kind = 'car', key = null) {
    if (!ctx || !master || hornNodes) return;
    const now = ctx.currentTime, tones = hornTones(kind, key);
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = tones.length > 1 ? 950 : 1400; f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(tones.length > 1 ? 0.17 : 0.13, now + 0.018);
    f.connect(g); g.connect(master);
    const oscs = tones.map(hz => {
      const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = hz;
      o.connect(f); o.start(now); return o;
    });
    hornNodes = { oscs, g };
  }
  function hornStop() {
    if (!ctx || !hornNodes) return;
    const now = ctx.currentTime, { oscs, g } = hornNodes; hornNodes = null;
    g.gain.cancelScheduledValues(now);
    g.gain.setTargetAtTime(0.0001, now, 0.03);
    for (const o of oscs) o.stop(now + 0.16);
  }
  function horn(kind = 'car', seconds = 0.45, key = null) {
    hornStart(kind, key);
    if (ctx) setTimeout(hornStop, seconds * 1000);
  }
  /** Starter crank then catch, and the kill-switch stop. Short, quiet, procedural. */
  function starter(cyl = 1) {
    if (!ctx || !master) return;
    const t = ctx.currentTime;
    for (let i = 0; i < 4; i++) burst(0.07, 300 + i * 60, 2, 0.05, 'bandpass', t + i * 0.11);
    tone(enginePulseHz(cyl, 900), t + 0.46, 0.3, 'sawtooth', 0.05, null, enginePulseHz(cyl, 1600));
  }
  function killSwitch() {
    if (!ctx || !master) return;
    tone(220, ctx.currentTime, 0.16, 'sawtooth', 0.04, null, 55);
  }
  function indicatorClick(on) {
    if (!ctx || !master) return;
    burst(0.018, on ? 2600 : 1900, 3, 0.035, 'bandpass');
  }
  // ---- radio: three procedural stations, scheduled a step ahead from update() ----
  // 0 lofi (dusty chords + bass + hats), 1 synthwave (arp + kick), 2 campus (plucked pentatonic + chime).
  const CHORDS = [[220, 261.6, 329.6, 392], [174.6, 220, 261.6, 349.2], [261.6, 329.6, 392, 493.9], [196, 246.9, 293.7, 329.6]];
  const ARP = [0, 3, 7, 12, 7, 3, 10, 7, 0, 3, 7, 12, 15, 12, 7, 3];
  const PLUCK = [523.3, 587.3, 659.3, 784, 880, 784, 659.3, 587.3, 440, 523.3, 587.3, 659.3, 587.3, 523.3, 440, 392];
  function radioTick() {
    if (!ctx || station < 0 || !radioG) return;
    const stepDur = station === 0 ? 60 / 72 / 2 : station === 1 ? 60 / 112 / 4 : 60 / 96 / 2;
    if (radioNext < ctx.currentTime) radioNext = ctx.currentTime + 0.06;
    while (radioNext < ctx.currentTime + 0.18) {
      const t = radioNext, s = radioStep, bar = Math.floor(s / 8) % 4, chord = CHORDS[bar];
      if (station === 0) {
        if (s % 8 === 0) for (const f of chord) tone(f, t, stepDur * 8.5, 'triangle', 0.016, radioG);
        if (s % 8 === 0 || s % 8 === 3 || s % 8 === 6) tone(chord[0] / 2, t, stepDur * 1.8, 'sine', 0.045, radioG);
        if (s % 2 === 1) burst(0.03, 6500, 0.8, 0.006, 'highpass', t, radioG);
        if (s % 16 === 4 || s % 16 === 12) burst(0.09, 1800, 1.2, 0.012, 'bandpass', t, radioG); // soft snare-ish
      } else if (station === 1) {
        const root = [110, 87.3, 130.8, 98][bar];
        const f = root * 2 * 2 ** (ARP[s % 16] / 12);
        tone(f, t, stepDur * 0.95, 'sawtooth', 0.014, radioG);
        if (s % 2 === 0) tone(root, t, stepDur * 1.7, 'square', 0.02, radioG);
        if (s % 4 === 0) tone(120, t, 0.16, 'sine', 0.07, radioG, 42); // kick
        if (s % 4 === 2) burst(0.04, 7000, 0.8, 0.008, 'highpass', t, radioG);
      } else {
        if (s % 8 === 0) for (const f of chord) tone(f * 2, t, stepDur * 8.5, 'sine', 0.008, radioG);
        const f = PLUCK[s % 16];
        tone(f, t, stepDur * 1.6, 'sine', 0.026, radioG);
        tone(f * 2, t, stepDur * 0.7, 'sine', 0.007, radioG);
        if (s % 32 === 24) { tone(659.3, t, 0.35, 'sine', 0.03, radioG); tone(523.3, t + 0.22, 0.45, 'sine', 0.03, radioG); } // announcement chime
      }
      radioStep++; radioNext += stepDur;
    }
  }
  /** Radio: -1 off, 0 lofi, 1 synthwave, 2 campus. Returns the station. Safe before unlock. */
  function radio(next) {
    station = next == null ? (station + 1 > 2 ? -1 : station + 1) : Math.max(-1, Math.min(2, next | 0));
    radioStep = 0; radioNext = 0;
    return station;
  }
  /** Short procedural jingles: mission pass / fail, cheat accepted, shop till, wanted up. */
  function sting(kind) {
    if (!ctx || !master) return false;
    const t = ctx.currentTime + 0.02;
    kind = { mission: 'pass', level: 'unlock', warn: 'wanted' }[kind] ?? kind;
    const seq = {
      pass: [[523.3, 0], [659.3, 0.11], [784, 0.22], [1046.5, 0.36]],
      fail: [[392, 0], [349.2, 0.16], [311.1, 0.32], [261.6, 0.5]],
      cheat: [[880, 0], [1174.7, 0.07], [1568, 0.14], [2093, 0.21]],
      shop: [[1318.5, 0], [1760, 0.09]],
      wanted: [[659.3, 0], [659.3, 0.14], [880, 0.28]],
      unlock: [[659.3, 0], [880, 0.1], [1318.5, 0.2]],
    }[kind] ?? [[880, 0]];
    for (const [f, d] of seq) tone(f, t + d, kind === 'fail' ? 0.34 : 0.24, kind === 'fail' ? 'triangle' : 'sine', 0.05);
    return true;
  }
  /** UI / interaction blips: ui, select, purchase, eat, drink, talk, error. */
  function blip(kind) {
    if (!ctx || !master) return false;
    const t = ctx.currentTime + 0.01;
    kind = { buy: 'purchase', deny: 'error', objective: 'select', camera: 'select', cheatOff: 'error', stunt: 'select' }[kind] ?? kind;
    if (kind === 'purchase' || kind === 'shop') { tone(1318.5, t, 0.09, 'sine', 0.04); tone(1760, t + 0.07, 0.16, 'sine', 0.04); }
    else if (kind === 'eat') { burst(0.07, 420, 1, 0.05, 'lowpass', t); burst(0.06, 520, 1, 0.04, 'lowpass', t + 0.13); }
    else if (kind === 'drink') tone(420, t, 0.22, 'sine', 0.035, null, 880);
    else if (kind === 'talk') { tone(660, t, 0.07, 'triangle', 0.025); tone(550, t + 0.09, 0.07, 'triangle', 0.025); }
    else if (kind === 'error') tone(196, t, 0.18, 'square', 0.018);
    else if (kind === 'metro-doors') { tone(1568, t, 0.16, 'sine', 0.035); tone(1175, t + 0.18, 0.22, 'sine', 0.035); tone(1568, t + 0.44, 0.16, 'sine', 0.03); }
    else if (kind === 'metro-arrive') { tone(659.3, t, 0.35, 'sine', 0.028); tone(523.3, t + 0.22, 0.45, 'sine', 0.028); }
    else if (kind === 'select') tone(1046.5, t, 0.08, 'sine', 0.03);
    else tone(880, t, 0.06, 'sine', 0.025);
    return true;
  }
  /** One guitar strum: chord tones staggered low-to-high, triangle-soft. */
  function strum(freqs, gain = 0.04) {
    if (!ctx || !master || !freqs?.length) return false;
    const t = ctx.currentTime + 0.01;
    freqs.forEach((f, i) => { tone(f, t + i * 0.035, 1.1, 'triangle', gain); tone(f * 2, t + i * 0.035, 0.4, 'sine', gain * 0.25); });
    return true;
  }
  /** A hand-clap: short filtered noise burst. */
  function clap(gain = 0.04) {
    if (!ctx || !master) return false;
    burst(0.09, 1600, 1.4, gain, 'bandpass');
    burst(0.05, 3200, 1.2, gain * 0.6, 'bandpass', ctx.currentTime + 0.015);
    return true;
  }
  return {
    horn, hornStart, hornStop, starter, killSwitch, indicatorClick, radio, sting, blip, strum, clap,
    station: () => station,
    /** Call from a click or key. Safe to call often. */
    unlock() {
      if (dead) return;
      ensure();
      if (!ctx) return;
      unlocked = true;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    /**
     * s: { muted, volume, mode, speed, vertical, alt, flying, grounded, onFoot, phase,
     *      vehicle, vSpeed, kind, rpm, throttle, screech, hit, land, impact, murmur, pan }
     */
    update(dt, s) {
      if (!unlocked || !ctx || ctx.state !== 'running') return;
      const hear = s.mode === 'title' || s.mode === 'play' || s.mode === 'spectate' || s.mode === 'paused' || s.mode === 'look';
      const vol = !hear || s.muted || document.hidden ? 0 : (s.volume ?? 0.75);
      towards(master.gain, vol, 0.4);

      const talk = Math.min(0.28, (s.murmur ?? 0) * 0.045);
      towards(chatter.gain, s.mode === 'play' || s.mode === 'spectate' ? talk : talk * 0.25, 0.35);
      if (pan) towards(pan.pan, s.pan ?? 0, 0.2);

      voiceIn -= dt;
      if (talk > 0.012 && voiceIn <= 0 && s.mode !== 'title') {
        voiceIn = 0.16 + Math.random() * (1.5 / Math.min(5, 1 + (s.murmur ?? 0)));
        const now = ctx.currentTime, dur = 0.07 + Math.random() * 0.18;
        const src = ctx.createBufferSource(); src.buffer = noise; src.loop = true;
        const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 280 + Math.random() * 1100; bp.Q.value = 5 + Math.random() * 6;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.12 + Math.random() * 0.18, now + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        src.connect(bp); bp.connect(g); g.connect(chatter);
        src.start(now); src.stop(now + dur + 0.02);
      }

      // Engine voice from the real pulse rate (run 294): fundamental = firing frequency,
      // sawtooth octave + triangle sub for body, filter opens with throttle load, idle lope
      // from a slow amplitude wobble on singles. Gear-shift cut: gain dips while shiftT runs.
      const bike = s.kind && s.kind !== 'car', revs = s.rpm;
      const cyl = s.cyl ?? (bike ? 1 : 4), rpmAbs = s.rpmAbs ?? (revs != null ? revs * 9000 : null);
      const load = Math.max(0, Math.min(1, s.throttle ?? 0.25));
      const shifting = (s.shiftT ?? 0) > 0;
      let eng = s.vehicle && s.kind !== 'cycle' && (s.mode === 'play' || s.mode === 'spectate')
        ? Math.min(0.11, 0.03 + (revs ?? 0.2) * 0.05 + load * 0.03) : 0;
      if (shifting) eng *= 0.25;
      if (s.vehicle && !wasVehicle && s.kind !== 'cycle') starter(cyl);
      if (!s.vehicle && wasVehicle) killSwitch();
      wasVehicle = !!s.vehicle;
      towards(engineG.gain, eng, shifting ? 0.015 : 0.09);
      const hz = rpmAbs != null ? enginePulseHz(cyl, Math.max(700, rpmAbs)) : (bike ? 62 : 40) + (s.vSpeed ?? 0) * (bike ? 3.4 : 1.8);
      const lope = cyl === 1 && (s.vSpeed ?? 0) < 1 && eng > 0 ? 1 + Math.sin(ctx.currentTime * 9) * 0.04 : 1;
      towards(engine.frequency, hz * lope + (s.flying ? 18 : 0), 0.045);
      engine.type = cyl >= 4 ? 'sawtooth' : 'square';
      towards(engineF.frequency, 220 + load * 1500 + (revs ?? 0) * 1400, 0.08);
      if (engine2) { towards(engine2.frequency, hz * 2.005, 0.045); towards(engine2G.gain, eng > 0 ? 0.34 + load * 0.2 : 0, 0.09); }
      if (sub) { towards(sub.frequency, hz / 2, 0.045); towards(subG.gain, eng > 0 ? (cyl === 1 ? 0.55 : 0.3) : 0, 0.09); }
      // Indicator relay click on each blink edge.
      const ind = s.indicator ? (Math.floor(ctx.currentTime / 0.45) % 2 ? 1 : -1) : 0;
      if (ind !== prevInd && s.vehicle) indicatorClick(ind > 0);
      prevInd = ind;
      if (chainG) {
        const chainOn = s.vehicle && bike && s.kind !== 'cycle' && (s.vSpeed ?? 0) > 4;
        towards(chainG.gain, chainOn ? Math.min(0.016, ((s.vSpeed ?? 0) - 4) * 0.0007) : 0, 0.2);
        towards(chainF.frequency, 1600 + Math.min(2600, (s.vSpeed ?? 0) * 55), 0.15);
      }
      // Exhaust crackle on lift-off: throttle snapped shut (or revs falling fast) at speed.
      crackleCool = Math.max(0, crackleCool - dt);
      const thr = s.throttle ?? null;
      const lifted = thr != null ? prevThr > 0.55 && thr < 0.15 : prevRpm - (revs ?? 0) > 0.22;
      if (lifted && s.vehicle && (revs ?? 0) > 0.32 && crackleCool <= 0) {
        crackleCool = 0.6;
        const t = ctx.currentTime;
        for (let i = 0; i < 3; i++) burst(0.035, 320 + i * 140, 2.2, 0.028 - i * 0.006, 'bandpass', t + i * 0.055);
      }
      if (thr != null) prevThr = thr;
      prevRpm = revs ?? 0;
      // Tyre screech (s.screech 0..1 from the handling model) and wind rush.
      const scr = Math.max(0, Math.min(1, (s.screech ?? 0) + Math.max(0, Math.abs(s.lean ?? 0) - 0.62) * 0.9 * Math.min(1, (s.vSpeed ?? 0) / 14)));
      if (screechG) {
        towards(screechG.gain, scr * 0.045, 0.05);
        towards(screechF.frequency, 760 + scr * 420 + Math.min(300, (s.vSpeed ?? 0) * 6), 0.08);
      }
      const spd = s.vSpeed ?? s.speed ?? 0;
      if (windG) {
        towards(windG.gain, Math.min(0.05, Math.max(0, spd - 8) * 0.0011) * (s.vehicle || s.flying ? 1 : 0.4), 0.25);
        towards(windF.frequency, 320 + Math.min(900, spd * 17), 0.2);
      }
      if (station >= 0 && hear && !s.muted && s.vehicle) radioTick(); // car radio: silent on foot, station remembered

      if (s.onFoot && s.grounded && (s.speed ?? 0) > 0.45 && s.phase != null) {
        const n = Math.floor(s.phase / Math.PI);
        if (n !== step) {
          step = n;
          const loud = Math.min(1, (s.speed - 0.4) / 5);
          burst(0.03, 140, 0.8, 0.035 + loud * 0.04, 'lowpass');
        }
      } else if (s.phase != null) step = Math.floor(s.phase / Math.PI);

      cool = Math.max(0, cool - dt);
      const power = Math.max(s.hit ?? 0, (s.land ?? 0) * 0.5, (s.impact ?? 0) * 7);
      if (power > 0.85 && cool <= 0) {
        cool = 0.11;
        const g = Math.min(0.4, 0.07 + power * 0.035);
        burst(0.08, 80, 0.7, g, 'lowpass');
      }
    },
  };
}
