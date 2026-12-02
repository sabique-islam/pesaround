/**
 * Procedural campus sound. No samples ship with the game: a slow drone, air, footsteps, a quiet engine,
 * nearby chatter and impact thuds are all synthesised. The context starts on the first gesture (autoplay).
 */
export function createSound() {
  let ctx = null, master = null, wind = null, windF = null, chatter = null, pan = null, engine = null, engineF = null, engineG = null;
  const want = new Map();
  let unlocked = false, dead = false, step = -1, cool = 0, voiceIn = 0, noise = null;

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

  function burst(seconds, freq, q, gain, type = 'bandpass') {
    if (!ctx || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    const now = ctx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), now + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, now + seconds);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(now); src.stop(now + seconds + 0.03);
  }

  function ensure() {
    if (ctx || dead) return;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { dead = true; return; }
    try {
      ctx = new AC();
      master = ctx.createGain(); master.gain.value = 0; master.connect(ctx.destination);
      noise = noiseBuffer();

      const bed = ctx.createGain(); bed.gain.value = 0.22; bed.connect(master);
      for (const [freq, amp] of [[98, 0.09], [146.83, 0.05], [220, 0.028]]) {
        const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = freq;
        const g = ctx.createGain(); g.gain.value = amp;
        const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420;
        o.connect(lp); lp.connect(g); g.connect(bed); o.start();
      }
      const lfo = ctx.createOscillator(); lfo.frequency.value = 0.045;
      const lfoG = ctx.createGain(); lfoG.gain.value = 0.04;
      lfo.connect(lfoG); lfoG.connect(bed.gain); lfo.start();

      windF = ctx.createBiquadFilter(); windF.type = 'bandpass'; windF.frequency.value = 640; windF.Q.value = 0.55;
      wind = ctx.createGain(); wind.gain.value = 0;
      const air = ctx.createBufferSource(); air.buffer = noise; air.loop = true;
      air.connect(windF); windF.connect(wind); wind.connect(master); air.start();

      chatter = ctx.createGain(); chatter.gain.value = 0;
      const cf = ctx.createBiquadFilter(); cf.type = 'lowpass'; cf.frequency.value = 2200;
      pan = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
      chatter.connect(cf); cf.connect(pan ?? master); if (pan) pan.connect(master);

      engine = ctx.createOscillator(); engine.type = 'sine'; engine.frequency.value = 50;
      engineF = ctx.createBiquadFilter(); engineF.type = 'lowpass'; engineF.frequency.value = 240;
      engineG = ctx.createGain(); engineG.gain.value = 0;
      engine.connect(engineF); engineF.connect(engineG); engineG.connect(master); engine.start();
    } catch {
      dead = true; ctx = null;
    }
  }

  return {
    /** Call from a click or key. Safe to call often. */
    unlock() {
      if (dead) return;
      ensure();
      if (!ctx) return;
      unlocked = true;
      if (ctx.state === 'suspended') ctx.resume().catch(() => {});
    },
    /** A short rush of air when flight starts or stops. */
    gust(amount = 0.5) {
      if (!unlocked) return;
      burst(0.35, 900, 0.4, 0.08 * amount, 'bandpass');
    },
    /**
     * s: { muted, volume, mode, speed, vertical, alt, flying, grounded, onFoot, phase,
     *      vehicle, vSpeed, kind, hit, land, impact, murmur, pan }
     */
    update(dt, s) {
      if (!unlocked || !ctx || ctx.state !== 'running') return;
      const hear = s.mode === 'title' || s.mode === 'play' || s.mode === 'spectate' || s.mode === 'paused' || s.mode === 'look';
      const vol = !hear || s.muted || document.hidden ? 0 : (s.volume ?? 0.75);
      towards(master.gain, vol, 0.4);

      const moving = (s.speed ?? 0) + Math.abs(s.vertical ?? 0) * 0.65;
      const breeze = Math.min(0.11, (s.mode === 'title' ? 0.022 : 0.014) + moving * 0.0032 + Math.max(0, s.alt ?? 0) * 0.00028 + (s.flying ? 0.028 : 0));
      towards(wind.gain, breeze, 0.25);
      towards(windF.frequency, 520 + Math.min(1600, moving * 28) + (s.flying ? 380 : 0), 0.3);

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

      const eng = s.vehicle && (s.mode === 'play' || s.mode === 'spectate') ? Math.min(0.055, 0.01 + (s.vSpeed ?? 0) * 0.0011) : 0;
      towards(engineG.gain, eng, 0.15);
      const bike = s.kind && s.kind !== 'car';
      towards(engine.frequency, (bike ? 62 : 40) + (s.vSpeed ?? 0) * (bike ? 3.4 : 1.8) + (s.flying ? 18 : 0), 0.12);
      towards(engineF.frequency, 160 + Math.min(900, (s.vSpeed ?? 0) * 16), 0.15);

      if (s.onFoot && s.grounded && (s.speed ?? 0) > 0.45 && s.phase != null) {
        const n = Math.floor(s.phase / Math.PI);
        if (n !== step) {
          step = n;
          const loud = Math.min(1, (s.speed - 0.4) / 5);
          burst(0.045, 180 + loud * 220, 0.7, 0.05 + loud * 0.07, 'lowpass');
        }
      } else if (s.phase != null) step = Math.floor(s.phase / Math.PI);

      cool = Math.max(0, cool - dt);
      const power = Math.max(s.hit ?? 0, (s.land ?? 0) * 0.5, (s.impact ?? 0) * 7);
      if (power > 0.85 && cool <= 0) {
        cool = 0.11;
        const g = Math.min(0.45, 0.08 + power * 0.04);
        burst(0.09, 90 + Math.min(180, power * 12), 0.6, g, 'lowpass');
        burst(0.05, 1400, 0.8, g * 0.35, 'highpass');
      }
    },
  };
}
