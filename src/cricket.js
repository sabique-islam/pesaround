import * as THREE from 'three';
import { hint, touchMode } from './touch.js';

// Playable cricket at the campus ground (Ivy's god-mode licence, run 24): a
// two-over chase at the real pitch the props already draw — stumps, creases,
// sightscreens, scoreboard, and the athlete side the crowd spawns as fielders.
// Walk to the pitch, F to take guard. The bowler sends down 12 balls (3
// wickets, target 36): Space/F (or the touch Interact button) swings, A/D
// pick the side, W lofts it, S blocks. Timing is the skill — swing as the
// ball reaches the crease. Boundaries, catches, bowled, wides and fielded
// singles all come out of the ball's actual flight past the actual fielders,
// not a dice roll. Best score persists in state.best.cricket; a win pays
// cash + XP through the usual rewards gate (cheats/creative pause it).

const ROT = 0.041; // pitch axis, shared with props.js cricket() frame
const BALLS = 12, WICKETS = 3, TARGET = 36;

export function createCricket(deps) {
  const { api, state, save, say, dialogue, banner, player, crowd, spatial, scene, sound, getMode } = deps;
  const ground = api.place('PES Cricket Ground') ?? api.place('PES University Cricket Ground');
  if (!ground) return { active: false, nearest: () => null, start: () => false, update() {} };

  const c = Math.cos(ROT), s = Math.sin(ROT);
  // Pitch frame: u across, v along (bowler at v=-10, batsman at v=+8.4).
  const at = (u, v) => [ground.x + u * c + v * s, ground.z - u * s + v * c];
  const toUV = (x, z) => {
    const dx = x - ground.x, dz = z - ground.z;
    return [dx * c - dz * s, dx * s + dz * c];
  };
  const groundY = spatial.heightAt(ground.x, ground.z);

  // The ball: a small red sphere with a seam ring, hidden between matches.
  const ball = new THREE.Group(); ball.name = 'cricket-ball'; ball.visible = false;
  const leather = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 10),
    new THREE.MeshStandardMaterial({ color: '#a51f24', roughness: 0.45 }));
  leather.castShadow = true;
  const seam = new THREE.Mesh(new THREE.TorusGeometry(0.055, 0.006, 6, 24),
    new THREE.MeshStandardMaterial({ color: '#f0e6d2', roughness: 0.8 }));
  ball.add(leather, seam);
  scene.add(ball);

  let phase = 'idle'; // idle | ready | delivery | shot | dead | done
  let t = 0, runs = 0, wkts = 0, balls = 0, last = '';
  let delivery = null, shot = null, swung = false, hudT = 0;
  const vel = new THREE.Vector3();
  let bouncedAfterShot = false;

  // Fixed spots in the pitch frame, computed once (ground never moves).
  const [creaseX, creaseZ] = at(0.45, 8.4);
  const [bowlerX, bowlerZ] = at(-0.3, -9.2);
  // Fielders are picked once per innings, not re-filtered from the whole
  // crowd (~1,179 students, ~33 us + an array) on every shot frame. The
  // refs stay live, so a fielder who reacts/follows still fields where he
  // actually stands.
  let fielderList = [];
  const pickFielders = () => {
    fielderList = (crowd?.list ?? []).filter(p =>
      p.archetype === 'athlete' &&
      (p.x - ground.x) ** 2 + (p.z - ground.z) ** 2 < 75 * 75);
  };

  function objective() {
    if (phase === 'idle') return;
    const over = `${Math.floor(balls / 6)}.${balls % 6}`;
    const need = Math.max(0, TARGET - runs), left = BALLS - balls;
    api.setObjective(`<b>CRICKET</b> ${runs}/${wkts} · ov ${over} · need ${need} off ${left}` +
      (last ? `<br>${last}` : '') +
      `<br><small>${touchMode() ? 'Swing tap · stick picks side, push up to loft, pull down to block · Walk off ends it'
        : `${hint('Space', 'Swing')} swing · A/D side · W loft · S block · E walk off`}</small>`);
  }

  function nearest() {
    // An innings and a mission are exclusive: both own the objective HUD, and
    // a mission timer (or a photo objective at the ground) would run on while
    // the student is pinned to the crease.
    if (phase !== 'idle' || player.vehicle || player.flying || player.seat || api.missions?.active || api.zombie?.active || api.lunch?.active || api.academics?.studying || api.academics?.exam || api.seminar?.active || api.dating?.active || api.hoops?.active || api.badminton?.active || api.tabletennis?.active || api.carrom?.active || api.washroom?.active) return null;
    const d = Math.hypot(player.pos.x - ground.x, player.pos.z - ground.z);
    return d < 16 ? { dist: d } : null;
  }

  function start() {
    if (phase !== 'idle' || player.vehicle || player.flying || player.seat) return false;
    if (api.missions?.active) { say(`Finish or abandon “${api.missions.active.def.title}” first (phone, P)`); return false; }
    if (api.zombie?.active) { say('Survive the outbreak first — the chase can wait'); return false; }
    if (api.lunch?.active) { say('Finish lunch first — the chase can wait'); return false; }
    if (api.academics?.studying || api.academics?.exam) { say('Finish studying first — the chase can wait'); return false; }
    if (api.seminar?.active) { say('Finish the guest talk first — the chase can wait'); return false; }
    if (api.dating?.active) { say('Finish the coffee date first — the chase can wait'); return false; }
    if (api.hoops?.active) { say('Finish the hoops round first — the chase can wait'); return false; }
    if (api.badminton?.active) { say('Finish the badminton match first — the chase can wait'); return false; }
    if (api.tabletennis?.active) { say('Finish the table tennis match first — the chase can wait'); return false; }
    if (api.carrom?.active) { say('Finish the carrom board first — the chase can wait'); return false; }
    api.setMarker(null); // the next-mission beacon is not part of the match
    runs = 0; wkts = 0; balls = 0; last = '';
    pickFielders();
    player.place(creaseX, creaseZ, ROT); // yaw ROT -> facing ROT+PI, down the pitch at the bowler
    player.held = 'bat';
    ball.visible = true;
    banner('PES CRICKET', `Chase ${TARGET} off ${BALLS} balls`, `${WICKETS} wickets · time the swing as it reaches you`);
    dialogue('Captain', touchMode() ? 'Two overs, three wickets. Watch the ball, swing late, stick picks your side — push up to loft it.'
      : 'Two overs, three wickets. Watch the ball, swing late, pick your side with A and D.', 4.5);
    nextBall(2.2);
    return true;
  }

  function nextBall(wait = 1.6) {
    phase = 'ready'; t = wait; swung = false; shot = null;
    ball.position.set(bowlerX, groundY + 2.05, bowlerZ);
    vel.set(0, 0, 0);
    objective();
  }

  function release() {
    // Line, length and pace vary; ~1 in 10 is a wide down the leg side.
    const wide = Math.random() < 0.1;
    const line = wide ? 1.15 + Math.random() * 0.4 : (Math.random() * 2 - 1) * 0.62;
    const pace = 21 + Math.random() * 6; // 76-97 km/h: quick enough to read, slow enough to hit
    const bounceV = 1.5 + Math.random() * 5.5; // full to short of a length
    ball.position.set(bowlerX, groundY + 2.05, bowlerZ);
    // Aim so the ball pitches at bounceV on the chosen line, then carries on.
    const [tx, tz] = at(line, bounceV);
    const flight = (bounceV + 9.2) / pace;
    vel.set((tx - bowlerX) / flight, (groundY + 0.06 - ball.position.y) / flight + 4.9 * flight, (tz - bowlerZ) / flight);
    delivery = { line, pace, wide, bounced: false };
    phase = 'delivery'; t = 0;
    sound?.blip?.('select');
  }

  function swing() {
    // The match freezes behind a panel / in pause; the swing must too, or
    // Space/F behind the phone consumed the shot (and F never closed it).
    if (phase !== 'delivery' || swung || api.panelOpen || (getMode && getMode() !== 'play')) return false;
    swung = true;
    player.act?.('bat', 0.55);
    sound?.blip?.('ui');
    const [bu, bv] = toUV(ball.position.x, ball.position.z);
    const err = bv - 8.2; // ideal contact just in front of the crease; + = late
    if (Math.abs(err) > 2.6 || Math.abs(bu - 0.45) > 1.15) {
      last = err < -2.6 ? 'Swung too early — beaten!' : 'Beaten!'; // ball plays on to the stumps/keeper
      objective();
      return true;
    }
    const q = Math.max(0, 1 - Math.abs(err) / 2.4); // timing quality 0..1
    const k = player.keys;
    // Touch: the stick is free while pinned to the crease, so it picks the
    // shot — left/right side, push up to loft, pull down to block. Without
    // this a tablet player could only ever play the straight ground shot.
    const st = player.stick ?? { x: 0, y: 0 };
    const side = ((k.has('KeyD') || k.has('ArrowRight')) ? 0.85 : 0) - ((k.has('KeyA') || k.has('ArrowLeft')) ? 0.85 : 0)
      || (Math.abs(st.x) > 0.35 ? Math.sign(st.x) * 0.85 : 0);
    const loft = k.has('KeyW') || k.has('ArrowUp') || st.y < -0.55;
    const block = k.has('KeyS') || k.has('ArrowDown') || st.y > 0.55;
    // Shot direction: down the ground is -v; side rotates it toward cover/leg.
    const ang = Math.atan2(-s, -c) + side; // world heading of -v, rotated
    const speed = block ? 5 + q * 3 : 13 + q * 25 + (loft ? 3 : 0);
    const elev = block ? 0.03 : loft ? 0.42 + q * 0.3 : 0.1 + q * 0.22;
    vel.set(Math.sin(ang) * Math.cos(elev) * speed, Math.sin(elev) * speed, Math.cos(ang) * Math.cos(elev) * speed);
    shot = { q, loft, block, from: ball.position.clone() };
    bouncedAfterShot = false;
    phase = 'shot'; t = 0;
    sound?.blip?.(q > 0.8 ? 'stunt' : 'talk');
    return true;
  }

  function endBall(result, scored, out) {
    runs += scored;
    if (out) wkts++;
    if (!delivery?.wide) balls++;
    last = result;
    if (runs >= TARGET || wkts >= WICKETS || balls >= BALLS) return finish();
    phase = 'dead'; t = 1.5;
    objective();
  }

  function finish() {
    phase = 'done'; t = 0;
    const won = runs >= TARGET;
    const best = Math.max(state.best.cricket ?? 0, runs);
    state.best.cricket = best;
    if (!player.creative) { // creative pauses needs as well as rewards
      state.energy = Math.max(0, state.energy - 6);
      state.thirst = Math.max(0, state.thirst - 5);
    }
    save();
    banner(won ? 'CHASED IT DOWN' : 'INNINGS OVER', `${runs}/${wkts} · target ${TARGET}`,
      won ? `The dugout goes mad. Best: ${best}` : `Short by ${TARGET - runs}. Best: ${best}`, 4.5);
    crowd?.reactNear?.(ground.x, ground.z, 60, won ? 'cheer' : 'shrug', 10);
    sound?.sting?.(won ? 'mission' : 'fail');
    api.earn(won ? 150 + runs * 5 : runs * 2, won ? 'Cricket chase won' : 'Cricket innings');
    api.gainXp(won ? 60 : 20, 'cricket');
    last = won ? 'You win the chase!' : 'Innings over.';
    objective();
    phase = 'dead'; t = 3.2; delivery = null; // linger on the score, then hand control back
  }

  function quit(why) {
    if (phase === 'idle') return false;
    phase = 'idle'; delivery = null; shot = null;
    ball.visible = false;
    if (player.held === 'bat') player.held = null;
    api.setObjective(null);
    if (why) say(why);
    return true;
  }

  // Ball physics shared by delivery and shot: gravity, one honest bounce
  // (pace off the pitch), then roll-out with friction.
  function stepBall(dt) {
    vel.y -= 9.81 * dt;
    ball.position.addScaledVector(vel, dt);
    seam.rotation.x += dt * 18; seam.rotation.y += dt * 7;
    const gy = spatial.heightAt(ball.position.x, ball.position.z) + 0.055;
    if (ball.position.y < gy) {
      ball.position.y = gy;
      if (vel.y < -1.6) {
        vel.y = -vel.y * 0.52;
        vel.x *= 0.86; vel.z *= 0.86;
        if (phase === 'delivery' && delivery) delivery.bounced = true;
        if (phase === 'shot') bouncedAfterShot = true;
      } else {
        vel.y = 0;
        const damp = Math.max(0, 1 - dt * 1.6);
        vel.x *= damp; vel.z *= damp;
      }
    }
  }

  function update(dt, mode) {
    if (phase === 'idle') return;
    if (mode !== 'play' || api.panelOpen) return; // phone/pause freezes the match
    if (player.vehicle || player.flying || player.seat) { quit('You walked off mid-innings.'); return; }
    const cx = creaseX, cz = creaseZ;
    // Anything that moves the student well away from the crease ends the
    // innings instead of being undone by the pin below: a 3-star security
    // escort to the gate, a map/place/tour teleport, a spectate drop. (One
    // frame of movement keys is centimetres; 2.5 m is a teleport.)
    if (Math.hypot(player.pos.x - cx, player.pos.z - cz) > 2.5) { quit('You left the ground — innings over.'); return; }
    // Take guard every frame: pinned to the crease, facing the bowler,
    // broadcast camera behind. Movement keys pick the shot, not footsteps.
    player.pos.x = cx; player.pos.z = cz;
    player.vel.x = 0; player.vel.z = 0; if (player.vel.y > 0) player.vel.y = 0;
    player.facing = ROT + Math.PI;
    player.yaw = ROT; player.pitch = 0.16; player.dist = 7.5;
    player.lastLook = player.time;
    hudT -= dt;
    if (hudT <= 0) { hudT = 0.25; objective(); }

    if (phase === 'ready') {
      // Bowler's run-up: ball bobbing in hand at the far end.
      ball.position.set(bowlerX, groundY + 2.05 + Math.sin(player.time * 9) * 0.08, bowlerZ);
      if ((t -= dt) <= 0) release();
      return;
    }
    if (phase === 'dead') {
      if ((t -= dt) <= 0) {
        if (!delivery && balls >= BALLS || wkts >= WICKETS || runs >= TARGET) quit();
        else nextBall();
      }
      return;
    }
    if (phase === 'delivery') {
      stepBall(dt);
      const [bu, bv] = toUV(ball.position.x, ball.position.z);
      if (bv > 10.06) { // past the stumps: bowled, wide, or through to the keeper
        const hitStumps = Math.abs(bu) < 0.34 && ball.position.y - groundY < 0.78;
        if (delivery.wide) endBall('Wide — extra run, ball again.', 1, false);
        else if (hitStumps) { sound?.sting?.('fail'); crowd?.reactNear?.(cx, cz, 40, 'surprised', 6); endBall('BOWLED! The stumps are rattled.', 0, true); }
        else endBall(swung ? 'Beaten — dot ball.' : 'Left alone — dot ball.', 0, false);
      }
      return;
    }
    if (phase === 'shot') {
      t += dt;
      stepBall(dt);
      const p = ball.position;
      const fromCrease = Math.hypot(p.x - cx, p.z - cz);
      const fromCentre = Math.hypot(p.x - ground.x, p.z - ground.z);
      if (fromCentre > 56) { // over / into the rope
        const six = !bouncedAfterShot && p.y > groundY + 0.4;
        crowd?.reactNear?.(ground.x, ground.z, 65, 'cheer', 10);
        sound?.sting?.('mission');
        endBall(six ? 'SIX! Launched over the rope!' : 'FOUR! Races to the boundary.', six ? 6 : 4, false);
        return;
      }
      for (const f of fielderList) {
        if ((f.x - p.x) ** 2 + (f.z - p.z) ** 2 < 1.7 * 1.7 && p.y - groundY < 2.3 && fromCrease > 6) {
          const caught = !bouncedAfterShot && p.y - groundY > 0.5 && shot.q < 0.82 && !shot.block;
          if (caught) { sound?.sting?.('fail'); endBall(`Caught! ${f.name.split(' ')[0]} pouches it.`, 0, true); }
          else {
            const scored = Math.min(3, Math.max(0, Math.round(fromCrease / 16)));
            endBall(scored ? `Fielded — ${scored} run${scored > 1 ? 's' : ''}.` : 'Straight to the fielder — dot.', scored, false);
          }
          return;
        }
      }
      const speed = Math.hypot(vel.x, vel.z);
      if ((speed < 1.6 && p.y - groundY < 0.3) || t > 5) {
        const scored = shot.block ? 0 : Math.min(3, Math.max(0, Math.round(fromCrease / 16)));
        endBall(scored ? `Into the gap — ${scored} run${scored > 1 ? 's' : ''}.` : 'Dead bat — no run.', scored, false);
      }
    }
  }

  // Swing keys: Space is jump everywhere else, so it only swings mid-match
  // (the pin above eats the jump). F is routed here by main's interact.
  addEventListener('keydown', e => {
    if (phase === 'delivery' && (e.code === 'Space') && !e.repeat) { e.preventDefault(); swing(); }
  });

  return {
    get active() { return phase !== 'idle'; },
    get phase() { return phase; },
    get score() { return { runs, wkts, balls, target: TARGET, last }; },
    get shot() { return shot && { q: shot.q, loft: shot.loft, block: shot.block }; },
    ground, nearest, start, swing, quit, update,
    // Probe hook: the delivery's line/pace so a check can time a real swing.
    get delivery() { return delivery; },
    ballPos: () => ball.position,
  };
}
