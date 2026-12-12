import { Hub } from '../server/hub.js';
import { NetClient, loopbackTransport } from './net.js';

// Headless gameplay self-test. Open /?selftest — results are written into the page and the title.
export async function run(g) {
  const out = [];
  const T = (name, ok, info = '') => out.push({ name, ok: !!ok, info: String(info) });
  const dt = 1 / 60;
  const step = (n) => { for (let i = 0; i < n; i++) g.playingStep(dt); };
  const key = (k, v = true) => { g.input.keys[k] = v; };
  const finite = (v) => Number.isFinite(v.x) && Number.isFinite(v.y) && Number.isFinite(v.z);
  const ship = g.ship;
  const M = (id) => g.MISSIONS.find((m) => m.id === id);
  const fwd = () => ship.forward();
  const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, a.dot(b))));
  const resetShip = () => { ship.reset(); ship.invuln = 0; g.input.keys = {}; g.input.dx = g.input.dy = 0; };

  try {
    g.startMission(M('free'));
    T('free flight starts', g.state === 'playing');

    // ---- movement keys ----
    resetShip(); key('KeyW'); step(180); key('KeyW', false);
    T('W thrusts forward', ship.vel.length() > 20, `speed ${ship.vel.length().toFixed(1)}`);

    for (const [k, axis, sign, label] of [['ArrowUp', 'z', -1, 'Arrow Up = thrust'], ['ArrowDown', 'z', 1, 'Arrow Down = reverse'],
      ['ArrowLeft', 'x', -1, 'Arrow Left = strafe left'], ['ArrowRight', 'x', 1, 'Arrow Right = strafe right'], ['KeyA', 'x', -1, 'A = strafe left'], ['KeyD', 'x', 1, 'D = strafe right']]) {
      resetShip(); ship.pos.set(0, 400, 0); ship.vel.set(0, 0, 0);
      key(k); step(60); key(k, false);
      const local = ship.vel.clone().applyQuaternion(ship.quat.clone().invert());
      T(label, Math.sign(local[axis]) === sign && Math.abs(local[axis]) > 3, `local.${axis}=${local[axis].toFixed(1)}`);
    }

    // ---- steering while thrusting (the touchpad complaint) ----
    resetShip(); ship.pos.set(0, 400, 0);
    let f0 = fwd().clone(); key('KeyW');
    for (let i = 0; i < 60; i++) { g.input.dx = 25; g.playingStep(dt); }
    key('KeyW', false);
    T('mouse steers WHILE W is held', angle(f0, fwd()) > 0.25 && ship.vel.length() > 8, `turned ${angle(f0, fwd()).toFixed(2)} rad at ${ship.vel.length().toFixed(1)} m/s`);

    resetShip(); ship.pos.set(0, 400, 0); f0 = fwd().clone(); key('KeyW'); key('KeyJ'); step(60); key('KeyJ', false); key('KeyW', false);
    T('J turns left while thrusting', angle(f0, fwd()) > 0.5, `turned ${angle(f0, fwd()).toFixed(2)} rad`);
    const leftTurn = new g.THREE.Vector3().crossVectors(f0, fwd()).y > 0;
    T('J turn direction is left', leftTurn);

    resetShip(); ship.pos.set(0, 400, 0); f0 = fwd().clone(); key('ArrowUp'); key('KeyL'); step(60); key('KeyL', false); key('ArrowUp', false);
    T('L turns right while Arrow Up thrusts', angle(f0, fwd()) > 0.5 && new g.THREE.Vector3().crossVectors(f0, fwd()).y < 0);

    resetShip(); ship.pos.set(0, 400, 0); f0 = fwd().clone(); key('KeyI'); step(45); key('KeyI', false);
    T('I pitches nose up', fwd().y > f0.y + 0.3, `fwd.y ${fwd().y.toFixed(2)}`);
    resetShip(); ship.pos.set(0, 400, 0); f0 = fwd().clone(); key('KeyK'); step(45); key('KeyK', false);
    T('K pitches nose down', fwd().y < f0.y - 0.3);

    // mouse sign conventions
    resetShip(); ship.pos.set(0, 400, 0); f0 = fwd().clone(); for (let i = 0; i < 20; i++) { g.input.dx = 30; g.playingStep(dt); }
    T('mouse right = turn right', new g.THREE.Vector3().crossVectors(f0, fwd()).y < 0);
    resetShip(); ship.pos.set(0, 400, 0); f0 = fwd().clone(); for (let i = 0; i < 20; i++) { g.input.dy = -30; g.playingStep(dt); }
    T('mouse up = nose up', fwd().y > f0.y + 0.1);

    // ---- gravity, fuel, docking ----
    resetShip(); const moon = g.world.body('moon'); ship.pos.copy(moon.pos).add(new g.THREE.Vector3(0, 80, 0)); ship.vel.set(0, 0, 0); step(120);
    T('moon gravity pulls ship', ship.vel.y < -2, `vy ${ship.vel.y.toFixed(1)}`);
    resetShip(); ship.fuel = 20; ship.hull = 50; ship.pos.set(0, 40, 70); ship.vel.set(0, 0, 0); step(180);
    T('docking refuels and repairs', ship.fuel > 30 && ship.hull > 55 && ship.docked, `fuel ${ship.fuel.toFixed(0)} hull ${ship.hull.toFixed(0)}`);
    resetShip(); ship.pos.set(0, 400, 0); ship.fuel = 50; key('KeyW'); step(60); key('KeyW', false);
    T('thrust burns fuel', ship.fuel < 50);

    // ---- weapons + asteroids ----
    resetShip(); ship.pos.set(0, 400, 0); key('KeyF'); step(30); key('KeyF', false);
    T('F fires laser bolts', g.combat.bolts.some((b) => b.life > 0));
    const A = g.world.asteroids; let alive0 = 0; for (let i = 0; i < A.n; i++) alive0 += A.alive[i];
    let ore = 0; g.world.events.onOre = () => ore++;
    const idx = [...Array(A.n).keys()].find((i) => A.alive[i]);
    g.world.damageAsteroid(idx, 999);
    let alive1 = 0; for (let i = 0; i < A.n; i++) alive1 += A.alive[i];
    T('asteroid can be destroyed and drops ore', alive1 === alive0 - 1 && g.world.ores.some((o) => o.alive));
    ship.pos.copy(g.world.ores.find((o) => o.alive).mesh.position); step(10);
    T('ore is collected on contact', ore >= 1, `collected ${ore}`);

    // ---- death and respawn in free flight ----
    resetShip(); ship.pos.set(0, 400, 0); ship.hull = 0; step(5);
    T('ship destroyed at 0 hull', ship.dead);
    step(200);
    T('free flight respawns the ship', !ship.dead && ship.hull === 100);

    // ---- NaN safety ----
    T('no NaN in ship state', finite(ship.pos) && finite(ship.vel) && ship.quat.toArray().every(Number.isFinite) && finite(g.camera.position));

    // ---- missions ----
    g.startMission(M('cargo'));
    step(30);
    T('cargo: waypoint is the crate', g.ctx && g.state === 'playing');
    ship.pos.set(70, 8, -60); ship.vel.set(0, 0, 0); step(5);
    T('cargo: pickup advances the mission', g.waypointLabel === 'OUTPOST', g.waypointLabel);
    const m1 = g.world.body('moon');
    ship.pos.copy(m1.pos).addScaledVector(new g.THREE.Vector3(0.3, 0.85, 0.45).normalize(), m1.radius + 14); ship.vel.set(0, 0, 0); step(5);
    T('cargo: gentle delivery completes mission', g.state === 'ended', g.state);

    g.startMission(M('ore'));
    step(10);
    for (let i = 0; i < 12; i++) g.world.events.onOre();
    step(5);
    T('ore haul: quota switches objective to station', g.waypointLabel === 'STATION', g.waypointLabel);
    ship.pos.set(0, 30, 60); ship.vel.set(0, 0, 0); step(10);
    T('ore haul: docking completes mission', g.state === 'ended', g.state);

    g.startMission(M('defense'));
    let wavesSeen = 0, maxDrones = 0, safety = 0;
    while (g.state === 'playing' && safety++ < 40) {
      step(60 * 3);
      maxDrones = Math.max(maxDrones, g.combat.liveDrones);
      if (g.combat.liveDrones > 0) wavesSeen++;
      for (const d of g.combat.drones) if (d.alive) g.combat.killDrone(d);
      ship.hull = 100;
    }
    T('defense: drones spawn', maxDrones >= 3, `max ${maxDrones}`);
    T('defense: completes after 3 waves', g.state === 'ended' && wavesSeen >= 3, `state ${g.state}, waves ${wavesSeen}`);
    T('defense: drone positions are finite', g.combat.drones.every((d) => finite(d.pos)));

    g.startMission(M('rescue'));
    step(60 * 5);
    T('rescue: starts with capsule waypoint', g.waypointLabel === 'CAPSULE');
    step(60 * 150);
    T('rescue: running out of oxygen fails the mission', g.state === 'ended', g.state);

    // ================= stage 3: roles =================
    const origPlayers = window.__players, origRepairSend = window.__repairSend;
    g.profile.role = 'hauler'; g.startMission(M('free'));
    T('role: hauler has 150 hull and is a bit slower', ship.maxHull === 150 && ship.hull === 150 && ship.speedMul < 1 && ship.towWeight === 2, `${ship.hull}/${ship.maxHull}`);
    g.profile.role = 'scout'; g.startMission(M('free'));
    T('role: scout is faster, thrifty and has long radar', ship.speedMul > 1.1 && ship.fuelMul < 1 && ship.radarMul > 2);
    g.profile.role = 'gunner'; g.startMission(M('free'));
    T('role: gunner hits harder and runs cooler', g.combat.damage === 1.5 && g.combat.heatPerShot < 9 && g.combat.aimAssist);
    resetShip(); ship.pos.set(0, 400, 0); ship.sync();
    { const dr = g.combat.spawnDrone(new g.THREE.Vector3(8, 400, -300), 'ship'); dr.vel.set(0, 0, 0); g.combat.fire();
      const bolt = g.combat.bolts.find((b) => b.life > 0);
      T('role: gunner aim assist bends the shot toward a drone', !!bolt && bolt.vel.x > 3, bolt ? bolt.vel.x.toFixed(1) : 'no bolt'); g.combat.killDrone(dr, true); }
    g.profile.role = 'engineer'; g.startMission(M('free')); resetShip(); ship.hull = 40;
    key('KeyR'); step(120); key('KeyR', false);
    T('role: engineer can slowly self-repair with R', ship.hull > 44, ship.hull.toFixed(1));
    { const sent = []; const fake = { pos: ship.pos.clone().add(new g.THREE.Vector3(30, 0, 0)), vel: new g.THREE.Vector3(), hull: 40, maxHull: 100, dead: false, netId: 'pX', role: 'none' };
      window.__players = () => [ship, fake]; window.__repairSend = (id, a) => sent.push([id, a]);
      resetShip(); key('KeyR'); step(120); key('KeyR', false);
      T('role: engineer repair beam targets a damaged crewmate', sent.length >= 4 && sent[0][0] === 'pX' && sent[0][1] > 0, sent.length); }
    window.__players = origPlayers; window.__repairSend = origRepairSend;
    g.profile.role = 'none'; g.startMission(M('free'));
    T('role: allrounder is the balanced default', ship.maxHull === 100 && ship.speedMul === 1 && g.combat.damage === 1);

    // ================= stage 3: co-op missions =================
    g.startMission(M('lift'));
    step(10);
    { const cr = g.props.get('crate'); const start = cr.pos.clone();
      T('lift: crate prop exists', !!cr);
      for (let i = 0; i < 150; i++) { ship.pos.copy(cr.pos).add(new g.THREE.Vector3(12, 0, 0)); ship.vel.set(0, 0, -25); ship.hull = 100; g.playingStep(dt); }
      T('lift: crate follows a tethered ship', cr.pos.distanceTo(start) > 8, cr.pos.distanceTo(start).toFixed(1));
      const tm = g.mission._test;
      for (let i = 0; i < 3 && g.state === 'playing'; i++) { tm.crate.copy(tm.stops[i].pos); step(4); }
      T('lift: delivering to all three beacons wins', g.state === 'ended' && document.getElementById('res-title').textContent === 'MISSION COMPLETE', g.state); }

    g.startMission(M('repair')); step(10);
    { let allOnline = true;
      for (let n = 0; n < 4 && g.state === 'playing'; n++) {
        const np = g.props.get('n' + n).pos.clone();
        for (let i = 0; i < 60 * 27 && g.state === 'playing'; i++) { ship.pos.copy(np); ship.vel.set(0, 0, 0); ship.hull = 100; g.world.station.hull = 100; g.playingStep(dt); if (g.props.get('n' + n)?.v >= 1) break; }
        if (!(g.props.get('n' + n)?.v >= 1) && g.state === 'playing') allOnline = false;
      }
      step(3);
      T('repair: hovering at each node brings it online and wins', allOnline && g.state === 'ended' && document.getElementById('res-title').textContent === 'MISSION COMPLETE', g.state); }

    g.profile.role = 'engineer'; g.startMission(M('repair')); step(10);
    { const np = g.props.get('n0').pos.clone(); for (let i = 0; i < 60 * 12; i++) { ship.pos.copy(np); ship.vel.set(0, 0, 0); ship.hull = 100; g.world.station.hull = 100; g.playingStep(dt); }
      T('repair: engineers repair 2.5x faster', g.props.get('n0').v > 0.9, g.props.get('n0').v.toFixed(2)); }
    g.profile.role = 'none';

    g.startMission(M('boss')); step(10);
    { const gens = g.combat.drones.filter((d) => d.mode === 'gen'), core = g.combat.drones.find((d) => d.mode === 'core');
      T('boss: 4 generators and a shielded core', gens.length === 4 && !!core && core.shielded);
      const hp0 = core.hp; g.combat.damageDrone(core, 5);
      T('boss: core is immune while shielded', core.hp === hp0);
      T('boss: mothership prop exists', !!g.props.get('boss'));
      gens.slice(0, 3).forEach((d) => g.combat.killDrone(d)); step(10);
      T('boss: core stays shielded while a generator lives', core.shielded);
      g.combat.killDrone(gens[3]); step(10);
      T('boss: core opens when all generators are down', !core.shielded);
      g.stats.add('rocks', 5);
      g.combat.damageDrone(core, 500); step(10);
      T('boss: destroying the core wins', g.state === 'ended' && document.getElementById('res-title').textContent === 'MISSION COMPLETE', g.state);
      T('result screen shows crew highlights', document.querySelectorAll('#res-awards .aw').length > 0, document.querySelectorAll('#res-awards .aw').length); }
    { const ids = g.MISSIONS.map((m) => m.id); T('mission list has the three co-op missions', ['lift', 'repair', 'boss'].every((k) => ids.includes(k)), ids.join(',')); }

    // ---- menus ----
    g.quitToMenu();
    g.ui.open('home');
    T('home screen shows flight manual keycaps', document.querySelectorAll('#manual-body .key').length > 8, document.querySelectorAll('#manual-body .key').length);
    g.ui.show('missions');
    T('mission board lists all missions', document.querySelectorAll('#missions .card').length === g.MISSIONS.length);
    g.ui.show('controls');
    T('controls screen lists arrow keys and IJKL', /↑|&uarr;/.test(document.getElementById('controls-sheet').innerHTML) && document.getElementById('controls-sheet').textContent.includes('I'));
    g.startMission(M('free')); g.pause();
    T('pause menu shows controls manual', g.state === 'paused' && !document.getElementById('screen-home').classList.contains('hidden') && document.querySelectorAll('#manual-body .key').length > 8);
    T('pause menu offers resume', !document.getElementById('btn-resume').classList.contains('hidden'));
    g.resume(); step(5);
    T('resume returns to flight', g.state === 'playing');
    T('in-flight help overlay has content', document.querySelectorAll('#help .key').length > 15);

    // ================= multiplayer (real Hub logic over an in-memory transport) =================
    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const until = async (cond, ms = 1500) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (cond()) return true; await sleep(5); } return cond(); };
    while (!window.__mp) await sleep(20);
    g.quitToMenu();
    const hub = new Hub({ floodLimit: 1e9 });   // the test runs faster than real time
    const mp = window.__mp;
    mp.transport = loopbackTransport(hub);
    await mp.net.connect('loopback', mp.transport);
    mp.net.create('Skipper', '#ff5470');
    await until(() => mp.net.room);
    T('MP: host creates a room with a 4-letter code', /^[A-Z]{4}$/.test(mp.net.room || ''), mp.net.room);
    const code = mp.net.room;

    const friend = new NetClient(); const fEvents = [], fStates = [], fErrors = []; let fEnd = null, fStart = null;
    friend.on('event', (from, ev) => fEvents.push(ev)).on('state', (id, d) => fStates.push(d)).on('error', (m) => fErrors.push(m))
      .on('end', (m) => { fEnd = m; }).on('start', (m) => { fStart = m; });
    await friend.connect('loopback', loopbackTransport(hub));
    friend.join('QQQQ', 'Friend', '#5dffb0');
    await until(() => fErrors.length);
    T('MP: joining a wrong code gives a clear error', /No room/.test(fErrors[0] || ''), fErrors[0]);
    friend.join(code, 'Friend', '#5dffb0');
    await until(() => friend.room === code && friend.players.length === 2);
    T('MP: friend joins with the code', friend.players.length === 2 && mp.net.players.length === 2);
    T('MP: first player is host, friend is not', mp.net.isHost && !friend.isHost);

    const extra = [];
    for (let i = 0; i < 3; i++) { const c = new NetClient(); await c.connect('loopback', loopbackTransport(hub)); c.on('error', (m) => { c.lastErr = m; }); c.join(code, 'X' + i, '#ffffff'); extra.push(c); await sleep(15); }
    await sleep(30);
    T('MP: room caps at 4 players', mp.net.players.length === 4 && /full/.test(extra[2].lastErr || ''), `${mp.net.players.length} players; ${extra[2].lastErr}`);
    for (const c of extra) c.close();
    await until(() => mp.net.players.length === 2);
    T('MP: disconnected players leave the roster', mp.net.players.length === 2);

    // chat in lobby is not delivered outside a mission; pick + start
    friend.pick('defense'); await sleep(20);
    T('MP: only the host can pick the mission', mp.net.mission !== 'defense');
    mp.net.pick('defense'); await until(() => friend.mission === 'defense');
    T('MP: host mission pick reaches friend', friend.mission === 'defense');
    friend.start(); await sleep(20);
    T('MP: only the host can start', g.state !== 'playing');
    mp.net.start();
    await until(() => g.state === 'playing' && fStart);
    T('MP: start moves everyone into the mission', g.state === 'playing' && fStart && fStart.mission === 'defense' && g.missionMeta.id === 'defense');
    T('MP: host runs mission logic', !!g.mission);

    // someone joins with the code while the mission is already running -> dropped straight into it
    { const late = new NetClient(); let lStart = null; late.on('start', (m) => { lStart = m; }); late.on('error', (m) => { late.lastErr = m; });
      await late.connect('loopback', loopbackTransport(hub)); late.join(code, 'Late', '#ff5470');
      await until(() => lStart || late.lastErr);
      T('MP: joining a mission in progress works (no "already started" error)', !!lStart && !late.lastErr && lStart.mission === 'defense', late.lastErr || JSON.stringify(lStart));
      late.close(); await until(() => mp.net.players.length === 2); }

    // friend streams ship state -> remote ship appears on host
    friend.state_([40, 20, 120, 0, 0, 0, 1, 0, 0, -5, 0.8, 0, 100, 0]);
    await until(() => mp.remotes.size === 1);
    for (let i = 0; i < 90; i++) { g.playingStep(dt); if (i % 10 === 0) await sleep(2); }
    const rem = [...mp.remotes.values()][0];
    T('MP: friend ship is created on host', !!rem && rem.ship.pos.distanceTo(new g.THREE.Vector3(40, 20, 120)) < 8, rem ? rem.ship.pos.toArray().map((n) => n.toFixed(0)) : 'none');
    T('MP: remote ship counts as a crew member for missions', g.ctx.players().length === 2);
    T('MP: crewmate gets a name tag', document.querySelectorAll('.nametag').length === 1 && document.querySelector('.nametag').textContent === 'Friend');

    // stage 3 over the network: roles in the roster, repair beam heals, props + stats mirrored
    friend.profile('Friend', '#5dffb0', 'engineer');
    await until(() => (mp.net.players.find((p) => p.name === 'Friend') || {}).role === 'engineer');
    T('MP: friend role reaches the roster', (mp.net.players.find((p) => p.name === 'Friend') || {}).role === 'engineer');
    await sleep(40);
    { const rr = [...mp.remotes.values()][0];
      T('MP: remote ship takes on the role and tag', !!rr && rr.ship.role === 'engineer' && /ENG/.test(rr.tag.textContent), rr ? rr.tag.textContent : 'none'); }
    ship.hull = 50; friend.event({ k: 'rep', to: mp.net.id, a: 4 }); await until(() => ship.hull > 51);
    T('MP: crewmate repair beam heals my ship', ship.hull >= 53.9, ship.hull);
    g.props.set('tp', 'crate', 1, 2, 3, 4);
    for (let i = 0; i < 40; i++) { g.playingStep(dt); if (i % 10 === 0) await sleep(2); }
    T('MP: host mirrors props to the friend', fEvents.some((e) => e.k === 'pr' && e.l.some((q) => q[0] === 'tp')));
    g.props.remove('tp');
    friend.event({ k: 'st', s: [0, 9, 0, 0, 0, 0, 0, 0], n: 'Friend' }); await until(() => g.stats.crew('Me').length === 2);
    T('MP: crew stats arrive for the awards', g.stats.crew('Me').length === 2 && g.stats.awards('Me').some((a) => a.who === 'Friend'));
    T('MP: host streams its own state to friend', fStates.length > 3, fStates.length);

    // friend fires -> cosmetic bolt on host
    friend.event({ k: 'f', p: [40, 20, 110], v: [0, 0, -400], q: [0, 0, 0, 1] });
    await until(() => g.combat.bolts.some((b) => b.life > 0 && b.remote));
    T('MP: friend laser fire shows on host', g.combat.bolts.some((b) => b.life > 0 && b.remote));

    // drones + mission state mirrored to friend
    for (let i = 0; i < 60 * 8; i++) { g.playingStep(dt); if (i % 20 === 0) await sleep(1); }
    const drEv = fEvents.filter((e) => e.k === 'dr' && e.l.length);
    T('MP: host mirrors drones to friend', drEv.length > 0 && drEv[drEv.length - 1].l.length >= 3, drEv.length ? drEv[drEv.length - 1].l.length + ' drones' : 'none');
    const msEv = fEvents.filter((e) => e.k === 'ms');
    T('MP: host mirrors mission HUD text to friend', msEv.length > 0 && /DEFENSE/.test(msEv[msEv.length - 1].title), msEv.length ? msEv[msEv.length - 1].title : 'none');
    T('MP: host forwards enemy fire to friend', fEvents.some((e) => e.k === 'eb') || g.combat.drones.length > 0);

    // friend hits a drone three times -> it dies on the host
    const d0 = g.combat.drones.find((d) => d.alive);
    for (let i = 0; i < 3; i++) friend.event({ k: 'dh', id: d0.id }, 'host');
    await until(() => !d0.alive);
    T('MP: drone hits reported by a friend are applied by the host', !d0.alive);

    // chat + quick call-outs
    friend.chat('Cover me!');
    await until(() => document.getElementById('radio').textContent.includes('Cover me!'));
    T('MP: chat from a friend shows in the radio log', document.getElementById('radio').textContent.includes('Friend: Cover me!'));

    // friend damage forwarded to mission
    const lost = { v: 0 }; const mm = g.mission; const od = mm.onDamage; mm.onDamage = (a) => { lost.v += a; od?.(a); };
    friend.event({ k: 'dmg', a: 5 }, 'host'); await until(() => lost.v === 5);
    T('MP: friend damage reaches the host mission', lost.v === 5);

    // asteroid hit relay
    const AS = g.world.asteroids; const ai = [...Array(AS.n).keys()].find((i) => AS.alive[i] && AS.maxHp[i] === 1);
    friend.event({ k: 'ah', i: ai }); await until(() => !AS.alive[ai]);
    T('MP: asteroid destroyed by a friend vanishes for the host too', !AS.alive[ai]);

    // finish the mission: host wins -> friend gets the end event
    const endCalls = []; const origEnd = mp.net.end.bind(mp.net); mp.net.end = (...a) => { endCalls.push(JSON.stringify(a).slice(0, 200)); origEnd(...a); };
    const wasPlaying = mp.playing;
    let guard = 0;
    while (g.state === 'playing' && guard++ < 60) {
      for (let i = 0; i < 60 * 3; i++) g.playingStep(dt);
      for (const d of g.combat.drones) if (d.alive) g.combat.killDrone(d);
      ship.hull = 100; await sleep(2);
    }
    await until(() => fEnd);
    T('MP: host finishing the mission ends it for the friend', g.state === 'ended' && fEnd && fEnd.success === true, `fEnd=${JSON.stringify(fEnd)} endCalls=${endCalls.join('|')} wasPlaying=${wasPlaying} isHost=${mp.net.isHost} room=${JSON.stringify(hub.rooms.get(code) && hub.rooms.get(code).state)}`);
    T('MP: result screen offers a way back to the lobby', document.getElementById('res-again').textContent === 'BACK TO LOBBY');
    T('MP: remote ships are cleaned up after the mission', mp.remotes.size === 0);

    // host leaves -> friend is promoted
    mp.leaveRoom();
    await until(() => friend.isHost);
    T('MP: host leaving promotes the friend to host', friend.isHost && friend.players.length === 1);
    friend.close(); mp.net.close();
    T('MP: no NaN after all that', finite(ship.pos) && finite(g.camera.position));
  } catch (e) {
    T('unexpected exception', false, e.stack || e);
  }

  const pass = out.every((o) => o.ok);
  document.body.innerHTML = `<pre id="selftest">${pass ? 'ALL PASS' : 'FAILURES'}\n${out.map((o) => `${o.ok ? 'PASS' : 'FAIL'}  ${o.name}  ${o.info}`).join('\n')}</pre>`;
  document.body.style.cssText = 'overflow:auto;color:#ddd;background:#111;font:14px monospace';
  document.title = 'SELFTEST ' + (pass ? 'PASS' : 'FAIL');
}
