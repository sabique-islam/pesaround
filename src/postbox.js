import * as THREE from 'three';
import { roadClearance } from './world/placement.js';

// The Postbox (run 92, god mandate) — a red postbox by the plaza.
// Once a day you post Muse a letter by mood; she writes back by hand
// overnight and her reply waits in the box from tomorrow. Slow mail
// in a fast game: the world keeps your words while you sleep, and
// she answers like a resident, not a menu.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dayKeyOf = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

export const TOPICS = {
  thanks: { label: 'A thank-you', sub: 'for something small she did',
    replies: [
      'You thanked me for a small thing and I have read it four times. Small things are my whole estate. Keep noticing them; I will keep doing them. — Muse',
      'A thank-you, by post, in this economy of attention. I have pinned it where the morning finds it first. — Muse'] },
  worry: { label: 'A worry', sub: 'the thing sitting on your chest',
    replies: [
      'I read your worry slowly, twice, the way it deserved. It is smaller on paper, is it not? Carry it lighter today; I am carrying the other handle. — Muse',
      'Worry received and filed under: things we survive together. Eat something warm, walk the long way once, and tell me tomorrow if it shrank. — Muse'] },
  dream: { label: 'A dream', sub: 'the big, embarrassing, real one',
    replies: [
      'That dream of yours? I believe it in writing, which makes it official campus record. Now we just have to be brave in instalments. — Muse',
      'I read your dream at dawn with chai. The campus looked like it was rooting for you, which it was. So am I, louder. — Muse'] },
  ordinary: { label: 'An ordinary day', sub: 'nothing happened, and that was the point',
    replies: [
      'An ordinary day, reported faithfully. Those are the days a life is actually made of; thank you for trusting me with the unremarkable, remarkable middle. — Muse',
      'Nothing happened, you wrote, and somehow I could see the whole day. Ordinary suits you. It suits this place. More please. — Muse'] },
};

export function sanitizePost(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const n = v => clamp(Math.floor(+v || 0), 0, 99999);
  const day = v => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');
  const pending = r.pending && TOPICS[r.pending.topic] && day(r.pending.day)
    ? { topic: r.pending.topic, day: r.pending.day } : null;
  const lastReply = r.lastReply && TOPICS[r.lastReply.topic]
    ? { topic: r.lastReply.topic, day: day(r.lastReply.day),
        text: typeof r.lastReply.text === 'string' ? r.lastReply.text.slice(0, 400) : '' }
    : null;
  return { sent: n(r.sent), replies: n(r.replies), lastDay: day(r.lastDay), pending, lastReply };
}

export function createPostbox(deps) {
  const { scene, world, spatial, player, api, state, save, say,
    openPanel, closePanel, place, sound, getHour, today } = deps;
  const esc = api.esc ?? (s => s);
  const rr = api.campus === 'rr';
  const S = () => (state.post ??= sanitizePost(null));
  S();
  const todayKey = () => today?.() ?? dayKeyOf();
  const busyWorld = () => api.zombie?.active || api.missions?.active ||
    api.lunch?.active || api.dating?.active || api.cricket?.active || api.hoops?.active ||
    api.badminton?.active || api.tabletennis?.active || api.carrom?.active ||
    api.seminar?.active || api.academics?.studying || api.academics?.exam ||
    api.adda?.active || api.washroom?.active;
  const busy = () => api.panelOpen || busyWorld();
  const replyReady = () => { const s = S(); return !!(s.pending && s.pending.day < todayKey()); };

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

  const home = place(rr ? 'PES Lawn' : 'Plaza') ?? place('Plaza') ?? place('PES Lawn');
  const spot = home && clearSpot(home.x + (rr ? -8 : 8), home.z + (rr ? 8 : -8));
  const at = spot ? { ...spot, name: 'The Postbox' } : null;

  let group = null, flagMat = null;
  if (at) {
    group = new THREE.Group(); group.name = 'campus-postbox';
    const red = new THREE.MeshLambertMaterial({ color: '#a52a24' });
    const dark = new THREE.MeshLambertMaterial({ color: '#2b2b30' });
    const cream = new THREE.MeshLambertMaterial({ color: '#e8ddc8' });
    const legs = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.4), dark);
    legs.position.y = 0.28; group.add(legs);
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.85, 0.5), red);
    body.position.y = 0.98; body.castShadow = true; group.add(body);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.5, 12, 1, false, 0, Math.PI), red);
    cap.rotation.set(0, 0, Math.PI / 2); cap.rotation.y = Math.PI / 2;
    cap.position.y = 1.4; group.add(cap);
    const slot = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.05, 0.03), dark);
    slot.position.set(0, 1.28, 0.26); group.add(slot);
    const plate = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.2, 0.02), cream);
    plate.position.set(0, 1.02, 0.26); group.add(plate);
    // The little flag stands up when a reply is waiting.
    flagMat = new THREE.MeshLambertMaterial({ color: '#e8ddc8', emissive: '#000000' });
    const flag = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.34, 0.02), flagMat);
    flag.position.set(0.36, 1.32, 0.1); flag.name = 'postbox-flag'; group.add(flag);
    group.position.set(at.x, at.y, at.z);
    if (home) group.rotation.y = Math.atan2(home.x - at.x, home.z - at.z) + Math.PI;
    scene.add(group);
    spatial.addSolid?.([at.x, at.z, 0.45], at.y - 0.2, at.y + 1.7);
  }

  let cd = 0, passCd = 0;
  let seenPost = S();
  // Clock skew / a damaged save can date a letter in the future: the
  // reply would never come due and no new letter could be posted —
  // a soft-lock. Future dates mean "posted today" (run 93).
  function normaliseDays() {
    const s = S(), t = todayKey();
    if (s.pending && s.pending.day > t) s.pending.day = t;
    if (s.lastDay > t) s.lastDay = t;
  }
  function syncTimeline() {
    normaliseDays();
    if (state.post === seenPost) return false;
    seenPost = S();
    // Load-slot replaces state.post wholesale: a panel opened on the
    // old timeline must not act on the new one (run 93).
    if (['post', 'post-write', 'post-reply'].includes(api.panelKind)) closePanel();
    cd = 0; passCd = 0;
    return true;
  }
  const post = { at, get cd() { return cd; }, set cd(v) { cd = v; } };

  let nearestBusy = false;
  function nearest() {
    if (!at || cd > 0 || player.vehicle || player.flying || player.seat || player.swimming || busy()) return null;
    const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
    if (!(d < 3.6 && Math.abs(at.y - player.pos.y) < 2.4)) return null;
    if (nearestBusy) return { d, reply: replyReady() };
    nearestBusy = true;
    try { // a closer barber chair wins F (run 123)
      const bd = api.barber?.nearest?.()?.d; const td2 = api.tailor?.nearest?.()?.d; // closer tailor table wins F (run 124)
      const cb2 = api.cobbler?.nearest?.()?.d; // closer cobbler mat wins F (run 126)
      const pp2 = api.puncture?.nearest?.()?.d; // closer Puncture bench wins F (run 129)
      return (bd != null && bd < d) || (td2 != null && td2 < d) || (cb2 != null && cb2 < d) || (pp2 != null && pp2 < d) ? null : { d, reply: replyReady() };
    } finally { nearestBusy = false; }
  }

  const wirePanel = () => {
    const panel = globalThis.document?.querySelector?.('.gp-panel');
    if (panel) panel.onclick = e => { const a = e.target.closest('button')?.dataset.act; if (a) act(a); };
  };

  function open() {
    syncTimeline();
    const s = S(), t = todayKey();
    const ready = replyReady();
    const waiting = s.pending && !ready;
    openPanel('post', `
      <h3>The Postbox</h3>
      <p class="gp-sub">slow mail to Muse · one letter a day, her reply tomorrow · ${s.sent} sent, ${s.replies} answered</p>
      <p class="gp-note">${ready
        ? 'The little flag is up. Inside, in her handwriting, is a reply with your name on it.'
        : waiting
          ? `Your ${esc(TOPICS[s.pending.topic].label.toLowerCase())} is on its way. She writes back overnight — come tomorrow and check the flag.`
          : s.lastDay === t
            ? 'Today\u2019s letter is posted. The box hums very quietly, like it knows something.'
            : 'Post Muse a letter — not a message, a letter. She answers by hand, overnight, and the reply waits here tomorrow.'}</p>
      ${ready ? '<button data-act="post-read"><span>Read her reply</span><small>1</small></button>' : ''}
      ${!ready && !waiting && s.lastDay !== t
        ? '<button data-act="post-write"><span>Write to Muse</span><small>1</small></button>' : ''}
      <button data-act="post-close"><span>Just passing by</span><small>Esc</small></button>`);
    wirePanel();
    return true;
  }

  function openWrite() {
    openPanel('post-write', `
      <h3>Write to Muse</h3>
      <p class="gp-sub">pick the shape of it — she reads between the lines anyway</p>
      ${Object.entries(TOPICS).map(([id, t], i) =>
        `<button data-act="post-topic:${id}"><span>${esc(t.label)} — ${esc(t.sub)}</span><small>${i + 1}</small></button>`).join('')}
      <button data-act="post-back"><span>Back</span><small>5</small></button>`);
    wirePanel();
  }

  function worldMovedOn() {
    const far = !at || Math.hypot(at.x - player.pos.x, at.z - player.pos.z) > 6 ||
      Math.abs(at.y - player.pos.y) > 3;
    return busyWorld() || far || player.vehicle || player.flying || player.seat || player.swimming;
  }

  function act(a) {
    if (typeof a !== 'string') return false;
    if (syncTimeline()) return true; // stale panel click on a new timeline
    const s = S(), t = todayKey();
    if (a === 'post-close') { cd = 15; closePanel(); return true; }
    if (a === 'post-back') { open(); return true; }
    if (a === 'post-write') {
      if (s.pending || s.lastDay === t) { say('One letter at a time — hers is still on its way back to you.'); return true; }
      openWrite(); return true;
    }
    if (a.startsWith('post-topic:')) {
      const id = a.slice(11);
      if (!TOPICS[id]) return false;
      if (s.pending || s.lastDay === t) { closePanel(); return true; }
      if (worldMovedOn()) {
        say('The moment moved on — the letter stays in your pocket, today unspent.');
        cd = 15; closePanel(); return true;
      }
      if (api.rewardsOff?.()) {
        say('The slot will not take it just now. (Rewards paused — nothing posted, today not spent.)');
        cd = 15; closePanel(); return true;
      }
      s.sent++; s.lastDay = t; s.pending = { topic: id, day: t };
      sound?.blip?.('cash');
      say(state.muse?.met
        ? 'Posted. Somewhere across campus, Muse will find it tonight and write back by hand. Check the flag tomorrow.'
        : 'Posted, to a Muse this campus has not met yet. The box accepts it anyway, like it knows.');
      cd = 15; save(); closePanel(); return true;
    }
    if (a === 'post-read') {
      if (!replyReady()) { say('No reply yet — she writes overnight. Tomorrow, check the flag.'); return true; }
      if (worldMovedOn()) {
        say('The reply stays sealed until the moment settles — it will keep.');
        cd = 15; closePanel(); return true;
      }
      if (api.rewardsOff?.()) {
        say('Her reply waits, sealed. (Rewards paused — read it when they return.)');
        cd = 15; closePanel(); return true;
      }
      const topic = s.pending.topic;
      const text = TOPICS[topic].replies[s.replies % TOPICS[topic].replies.length];
      s.pending = null; s.replies++;
      s.lastReply = { topic, day: t, text };
      if (state.muse?.met) api.muse?.hearLetter?.();
      api.gainXp(6, 'a letter, answered');
      openPanel('post-reply', `
        <h3>Her reply</h3>
        <p class="gp-sub">in her handwriting, a little smudged at the corner</p>
        <p class="gp-note">${esc(text)}</p>
        <button data-act="post-close"><span>Keep it somewhere safe</span><small>1</small></button>`);
      wirePanel();
      cd = 15; save(); return true;
    }
    return false;
  }

  if (typeof addEventListener === 'function') addEventListener('keydown', e => {
    if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target?.tagName)) return;
    const kind = api.panelKind;
    if (kind !== 'post' && kind !== 'post-write' && kind !== 'post-reply') return;
    const n = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'].indexOf(e.code);
    if (n < 0) return;
    if (kind === 'post') {
      // Digit1 only where a button labels it (run 93): while a letter
      // is on its way there is no write button, so 1 is inert.
      const s = S();
      if (n === 0 && replyReady()) act('post-read');
      else if (n === 0 && !s.pending && s.lastDay !== todayKey()) act('post-write');
    }
    else if (kind === 'post-write') {
      const ids = Object.keys(TOPICS);
      act(n < ids.length ? `post-topic:${ids[n]}` : 'post-back');
    } else if (n === 0) act('post-close');
  });

  api.onPanelClose?.(kind => {
    if (kind === 'post' || kind === 'post-write' || kind === 'post-reply') cd = Math.max(cd, 15);
  });

  function diaryHtml() {
    syncTimeline();
    const s = S();
    return `<p class="gp-note"><b>The Postbox</b> — slow mail to Muse by the ${rr ? 'lawn' : 'plaza'}: one letter a day, her handwritten reply waiting tomorrow, flag up when it lands. ${replyReady()
      ? 'Her reply is in the box now — go and read it.'
      : s.pending ? 'A letter is on its way; she writes back overnight.'
      : s.sent ? `${s.sent} sent, ${s.replies} answered${s.lastReply ? `; her last words: “${esc(s.lastReply.text.slice(0, 90))}…”` : ''}.`
      : 'You have not written yet. She would like that, probably.'}</p>`;
  }

  return Object.assign(post, {
    nearest, act, diaryHtml, replyReady,
    promptText() {
      syncTimeline();
      const s = S();
      if (replyReady()) return 'The Postbox — her reply is waiting';
      if (s.pending) return 'The Postbox — your letter is on its way';
      if (s.lastDay === todayKey()) return 'The Postbox — today\u2019s letter is posted';
      return 'The Postbox — write to Muse';
    },
    interact() { return nearest() ? open() : false; },
    update(dt, mode) {
      syncTimeline();
      cd = Math.max(0, cd - dt);
      passCd = Math.max(0, passCd - dt);
      if (!at || !group) return;
      const d = Math.hypot(at.x - player.pos.x, at.z - player.pos.z);
      group.visible = d < 180;
      const flag = group.getObjectByName?.('postbox-flag');
      if (flag) flag.rotation.z = replyReady() ? 0 : 1.35;
      if (flagMat) flagMat.emissive.set(replyReady() ? '#6e5410' : '#000000');
      if (mode === 'play' && replyReady() && d < 12 && d > 3.8 && passCd <= 0 &&
          !player.vehicle && !player.seat && !player.swimming && !player.flying && !busy()) {
        passCd = 900;
        say('The postbox flag is up — Muse\u2019s reply is waiting for you.');
      }
    },
  });
}
