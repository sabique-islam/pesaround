import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// Fireflies (run 96, god mandate) — the grove lights. After dusk a
// named swarm drifts over the theatre trees (the lawn at RR), Minnu
// brightest among them. Gentle hands catch: stand still and one
// settles into your jar; charge and the whole grove scatters. A jar
// of up to five glows at your side, and letting them go is a wish —
// once a night it counts, and if Muse is near she watches it rise.
// They shelter in drizzle, sleep by day, and vanish in an outbreak:
// fellow residents with hours of their own, not decoration.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const JAR_MAX = 5;

export function sanitizeFireflies(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  return { caught: n(r.caught), released: n(r.released), wishes: n(r.wishes),
    bestJar: clamp(Math.floor(+r.bestJar || 0), 0, JAR_MAX),
    lastWish: typeof r.lastWish === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(r.lastWish) ? r.lastWish : '' };
}

export function createFireflies(deps) {
  const { scene, world, spatial, player, api, state, save, say,
    openPanel, closePanel, place, sound, getHour, today, dialogueBusy } = deps;
  const esc = api.esc ?? (s => s);
  const rr = api.campus === 'rr';
  const S = () => (state.fireflies ??= sanitizeFireflies(null));
  S();
  const todayKey = () => today?.() ?? dayKeyOf();
  // A night belongs to the evening it began: a wish at 2 a.m. is the
  // same night as the one at 9 p.m., not a fresh allowance (run 81's
  // lesson from Nila's cap).
  const nightKey = () => {
    const t = todayKey();
    if ((getHour?.() ?? 20) >= 12) return t;
    const d = new Date(`${t}T12:00:00`); d.setDate(d.getDate() - 1);
    return dayKeyOf(d);
  };
  const hour = () => getHour?.() ?? 20;
  const night = () => hour() >= 18.2 || hour() < 5.4;
  const drizzle = () => api.life?.today?.().weather === 'drizzle';
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active || api.kite?.active;
  const busy = () => api.panelOpen || busyWorld();
  const speed = () => Math.hypot(player.vel?.x ?? 0, player.vel?.z ?? 0);

  function clearSpot(cx, cz) {
    for (let r = 0; r <= 24; r += 2.4) {
      const steps = r === 0 ? 1 : 10;
      for (let k = 0; k < steps; k++) {
        const a = (k / steps) * Math.PI * 2 + r * 0.7;
        const x = cx + Math.sin(a) * r, z = cz + Math.cos(a) * r;
        const y = spatial.groundAt(x, z);
        if (spatial.solidAt?.(x, z, y + 0.5) > 0) continue;
        if (roadClearance(world, x, z).clearance < 1.8) continue;
        const probe = { x, z };
        spatial.collide?.(probe, 0.7, y + 0.1, y + 1.8);
        if (Math.hypot(probe.x - x, probe.z - z) > 0.08) continue;
        return { x, z, y };
      }
    }
    return null;
  }

  const home = place('Open-Air Theatre') ?? place(rr ? 'PES Lawn' : 'Plaza') ??
    place('Plaza') ?? place('PES Lawn');
  const spot = home && clearSpot(home.x + (rr ? -7 : 7), home.z + (rr ? 7 : -7));
  const at = spot ? { ...spot, name: 'The Firefly Grove' } : null;

  // The grove itself: a ring of low stones and a little sign, so the
  // place exists by day too — the lights just keep their own hours.
  let group = null, points = null, jarGlow = null;
  const FLIES = 42;
  const seeds = Array.from({ length: FLIES }, (_, i) => ({
    a: (i * 2.399963) % (Math.PI * 2), r: 1.5 + ((i * 37) % 70) / 10,
    h: 0.5 + ((i * 53) % 17) / 10, p: (i * 0.618) % 1, s: 0.5 + ((i * 29) % 10) / 12,
  }));
  if (at) {
    group = new THREE.Group(); group.name = 'firefly-grove';
    const stone = new THREE.MeshLambertMaterial({ color: '#6b6f72' });
    for (let i = 0; i < 7; i++) {
      const a = (i / 7) * Math.PI * 2;
      const rock = new THREE.Mesh(new THREE.DodecahedronGeometry(0.32), stone);
      rock.position.set(Math.sin(a) * 2.6, 0.16, Math.cos(a) * 2.6);
      rock.rotation.set(i, i * 2.1, 0); rock.castShadow = true; group.add(rock);
    }
    const post = new THREE.Mesh(new THREE.BoxGeometry(0.09, 1.05, 0.09),
      new THREE.MeshLambertMaterial({ color: '#5a4632' }));
    post.position.set(2.9, 0.52, 0.4); group.add(post);
    const board = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.42, 0.05),
      new THREE.MeshLambertMaterial({ color: '#e8ddc8' }));
    board.position.set(2.9, 1.12, 0.4); board.rotation.y = -0.5; group.add(board);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(FLIES * 3), 3));
    points = new THREE.Points(geo, new THREE.PointsMaterial({
      color: '#ffe98a', size: 0.16, transparent: true, opacity: 0,
      depthWrite: false, blending: THREE.AdditiveBlending }));
    points.name = 'fireflies'; points.frustumCulled = false; group.add(points);
    group.position.set(at.x, at.y, at.z);
    scene.add(group);
    spatial.addSolid?.([at.x + 2.9, at.z + 0.4, 0.3], at.y - 0.2, at.y + 1.4);
    // The jar at your side: a small warm glow that grows with its tenants.
    jarGlow = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8),
      new THREE.MeshBasicMaterial({ color: '#ffdf7e', transparent: true, opacity: 0.85 }));
    jarGlow.name = 'firefly-jar'; jarGlow.visible = false; scene.add(jarGlow);
  }

  let jar = 0, cd = 0, passCd = 0, seenNight = '', chargedIn = false;
  let seenState = S();
  function syncTimeline() {
    if (state.fireflies === seenState) return false;
    seenState = S();
    // Load-slot: the jar in your hand belongs to the old timeline.
    jar = 0; cd = 0; passCd = 0; chargedIn = false; seenNight = '';
    if (api.panelKind === 'fireflies') closePanel();
    return true;
  }
  const ff = { at, get jar() { return jar; }, get cd() { return cd; }, set cd(v) { cd = v; } };

  function nearest() {
    if (!at || cd > 0 || !night() || drizzle() || busy() ||
        player.vehicle || player.flying || player.seat || player.swimming) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 4.5 && Math.abs(at.y - player.pos.y) < 3)) return null;
    const td = api.tale?.nearest?.()?.d; // closer Story Hour wins F (run 117)
    const tl2 = api.tailor?.nearest?.()?.d; // closer tailor table wins F (run 125)
    const cb2 = api.cobbler?.nearest?.()?.d; // closer cobbler mat wins F (run 126)
    const pp2 = api.puncture?.nearest?.()?.d; // closer Puncture bench wins F (run 129)
    return (td != null && td < d) || (tl2 != null && tl2 < d) || (cb2 != null && cb2 < d) || (pp2 != null && pp2 < d) ? null : { d, jar };
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S();
    const wished = s.lastWish === nightKey();
    openPanel('fireflies', `
      <h3>The Firefly Grove</h3>
      <p class="gp-sub">Minnu and her forty-one cousins · jar ${jar}/${JAR_MAX} · ${s.wishes} wishes let go</p>
      <p class="gp-note">${jar >= JAR_MAX
        ? 'The jar is a small lantern now, five lights breathing slow. Let them go with a wish, or just stand here a while.'
        : jar > 0
          ? `${jar} light${jar > 1 ? 's' : ''} in the jar, patient as held breath. Gentle hands, still feet — there is room for ${JAR_MAX - jar} more.`
          : 'They drift over the stones like the campus is thinking in sparks. Stand still, cup your hands, and one will choose you.'}${wished ? ' Tonight\u2019s wish is already on its way up.' : ''}</p>
      ${jar < JAR_MAX ? '<button data-act="ff-catch"><span>Cup your hands — catch one gently</span><small>1</small></button>' : ''}
      ${jar > 0 ? `<button data-act="ff-release"><span>Let them go${wished ? '' : ' with a wish'}</span><small>2</small></button>` : ''}
      <button data-act="ff-leave"><span>Just watching</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 6.5 ||
      Math.abs(at.y - player.pos.y) > 3.5;
    return busyWorld() || far || !night() || drizzle() ||
      player.vehicle || player.flying || player.seat || player.swimming;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true; // stale panel click on a new timeline
    const s = S();
    if (a === 'ff-leave') { cd = 6; closePanel(); return true; }
    if (a === 'ff-catch') {
      if (jar >= JAR_MAX) { say('The jar is full of light already — five is a lantern, six is greed.'); return true; }
      if (worldMovedOn()) {
        say('The moment moved on — the lights keep their distance tonight.');
        cd = 6; closePanel(); return true;
      }
      if (api.rewardsOff?.()) {
        say('Your hands close on warm air. (Rewards paused — nothing caught, nothing spent.)');
        return true;
      }
      if (chargedIn || speed() > 2.2) {
        chargedIn = false;
        say('Too fast — the whole grove scatters like startled punctuation. Slow feet, gentle hands.');
        return true;
      }
      jar++; s.caught++; s.bestJar = Math.max(s.bestJar, jar);
      sound?.blip?.('cash');
      say(jar === 1
        ? 'One settles into the jar, blinking slow. Minnu, probably. She approves of stillness.'
        : `${jar} lights in the jar now, breathing in turns.`);
      save(); open(); return true;
    }
    if (a === 'ff-release') {
      if (jar <= 0) { say('The jar is empty — catch a light first, gently.'); return true; }
      if (worldMovedOn()) {
        say('Not like this — the jar stays shut until the moment settles.');
        cd = 6; closePanel(); return true;
      }
      if (api.rewardsOff?.()) {
        say('The lid stays on. (Rewards paused — they keep, and so does the wish.)');
        return true;
      }
      const letGo = jar; jar = 0; s.released += letGo;
      const firstTonight = s.lastWish !== nightKey();
      if (firstTonight) {
        s.lastWish = nightKey(); s.wishes++;
        api.gainXp(3 + letGo, 'a wish, let go');
        const mp = api.muse?.person?.();
        const museNear = state.muse?.met && mp &&
          Math.hypot(mp.x - player.pos.x, mp.z - player.pos.z) < 14 &&
          Math.abs((mp.y ?? player.pos.y) - player.pos.y) < 4;
        if (museNear) api.muse?.hearFireflies?.();
        say(museNear
          ? 'You open the jar and the lights rise in a slow spiral. Beside you, Muse watches your wish go up and says nothing at all, which is her loudest yes.'
          : 'You open the jar and the lights rise in a slow spiral, carrying the wish exactly where wishes go.');
      } else {
        say('The lights pour out and rejoin the grove. Tonight\u2019s wish is already travelling; these are just free.');
      }
      sound?.blip?.('cash');
      cd = 6; save(); closePanel(); return true;
    }
    return false;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    if (api.panelKind !== 'fireflies') return;
    const n = ['Digit1', 'Digit2', 'Digit3'].indexOf(e.code);
    if (n < 0) return;
    // Digits only where a button labels them: 1 catches while there is
    // room, 2 releases while the jar holds light, 3 always leaves.
    if (n === 0 && jar < JAR_MAX) act('ff-catch');
    else if (n === 1 && jar > 0) act('ff-release');
    else if (n === 2) act('ff-leave');
  });

  api.onPanelClose?.(kind => { if (kind === 'fireflies') cd = Math.max(cd, 6); });

  function diaryHtml() {
    syncTimeline();
    const s = S();
    return `<p class="gp-note"><b>The Firefly Grove</b> — Minnu and her cousins drift over the ${rr ? 'lawn' : 'theatre'} stones after dusk (never in drizzle). Still feet and cupped hands catch one; a jar of ${JAR_MAX} is a lantern; letting them go is a wish, once a night. ${s.wishes
      ? `${s.wishes} wish${s.wishes > 1 ? 'es' : ''} let go, ${s.caught} caught gently, fullest jar ${s.bestJar}/${JAR_MAX}.`
      : 'You have not wished on them yet. They are patient.'}</p>`;
  }

  return Object.assign(ff, {
    nearest, act, diaryHtml, night,
    promptText() {
      return jar > 0
        ? `Fireflies — jar ${jar}/${JAR_MAX}, let them go with a wish`
        : 'Fireflies — cup your hands, gently';
    },
    interact() { if (!nearest()) return false; chargedIn = speed() > 2.2; return open(); },
    update(dt, mode) {
      syncTimeline();
      // Dawn: whoever is still in the jar slips out on their own —
      // no wish, no keeping yesterday's lights for tonight's.
      if (jar > 0 && !night()) {
        S().released += jar; jar = 0; save();
        if (api.panelKind === 'fireflies') closePanel();
        if (mode === 'play') say('Dawn. The jar is empty — they let themselves out while you were not looking, which is fair.');
      }
      cd = Math.max(0, cd - dt);
      passCd = Math.max(0, passCd - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 180;
      const awake = night() && !drizzle() && !api.zombie?.active;
      if (points) {
        points.visible = awake && d < 160;
        if (points.visible) {
          const t = player.time ?? 0;
          const pos = points.geometry.attributes.position;
          for (let i = 0; i < FLIES; i++) {
            const sd = seeds[i];
            const a = sd.a + t * 0.05 * sd.s;
            const r = sd.r + Math.sin(t * 0.23 * sd.s + sd.p * 9) * 0.8;
            pos.setXYZ(i, Math.sin(a) * r,
              sd.h + Math.sin(t * 0.7 * sd.s + sd.p * 20) * 0.35, Math.cos(a) * r);
          }
          pos.needsUpdate = true;
          // Each light breathes; the swarm as a whole never quite goes out.
          points.material.opacity = 0.55 + Math.sin(t * 1.7) * 0.3;
          points.material.size = 0.15 + Math.sin(t * 2.3) * 0.03;
        }
      }
      if (jarGlow) {
        jarGlow.visible = jar > 0 && mode === 'play' && !player.vehicle &&
          !player.swimming && !player.seat && !player.flying;
        if (jarGlow.visible) {
          jarGlow.position.set(player.pos.x + 0.38, player.pos.y + 1.05, player.pos.z + 0.15);
          const sc = 0.7 + jar * 0.22 + Math.sin((player.time ?? 0) * 3) * 0.06;
          jarGlow.scale.set(sc, sc, sc);
        }
      }
      // First sighting of the evening: the grove introduces itself once.
      if (mode === 'play' && awake && d < 16 && d > 7.5 && passCd <= 0 &&
          seenNight !== nightKey() && !player.vehicle && !player.seat &&
          !player.swimming && !player.flying && !busy() && !dialogueBusy?.()) {
        seenNight = nightKey(); passCd = 900;
        say('Over the stones, the fireflies are out — Minnu first, as always. Still feet, gentle hands.');
      }
    },
  });
}
