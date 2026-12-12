import * as THREE from 'three';
import { TETHER_RANGE } from './props.js';

const rand = (a, b) => a + Math.random() * (b - a);
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
const rank = (score) => (score >= 900 ? 'S' : score >= 700 ? 'A' : score >= 450 ? 'B' : 'C');

// A glowing ring + faint sphere that always faces the camera.
function makeMarker(color, radius) {
  const g = new THREE.Group();
  const col = new THREE.Color(...color);
  g.add(new THREE.Mesh(new THREE.TorusGeometry(radius, radius * 0.05, 8, 48), new THREE.MeshBasicMaterial({ color: col })));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(radius, 24, 16), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.07, blending: THREE.AdditiveBlending, depthWrite: false })));
  return g;
}
function disposeObj(scene, o) { if (o) scene.remove(o); }

// ---------------------------------------------------------------------------
export const cargoRun = {
  id: 'cargo', mood: 'playful', title: 'Cargo Run', tag: 'Chill',
  blurb: "Pick up a suspiciously warm crate and deliver it to the outpost on Kepler's Folly. Gently. It's fragile. Probably.",
  create(ctx) {
    const moon = ctx.world.body('moon');
    const pickup = new THREE.Vector3(70, 8, -60);
    const drop = moon.pos.clone().addScaledVector(new THREE.Vector3(0.3, 0.85, 0.45).normalize(), moon.radius + 14);
    const mPick = makeMarker([0.4, 2.5, 1.2], 14);
    const mDrop = makeMarker([2.6, 1.8, 0.4], 16);
    mPick.position.copy(pickup); mDrop.position.copy(drop);
    let stage = 0, integrity = 100, t = 0, lastJoke = -99;
    return {
      init() {
        ctx.scene.add(mPick);
        ctx.setTension(0.05);
        ctx.objective('CARGO RUN', 'Fly into the green ring to load the crate.', '');
        ctx.waypoint(pickup, 'CRATE');
        ctx.say('CONTROL', `Evening, ${ctx.callsign}. Crate's by the station. Don't ask what's in it.`);
        ctx.say('PEBBLE', "I've scanned it. It's ticking. Gently ticking. Probably fine.");
      },
      update(dt) {
        t += dt;
        mPick.quaternion.copy(ctx.camera.quaternion);
        mDrop.quaternion.copy(ctx.camera.quaternion);
        const sh = ctx.ship;
        if (stage === 0) {
          ctx.sub(`Time ${fmt(t)}`);
          if (ctx.players().some((p) => !p.dead && p.pos.distanceTo(pickup) < 16)) {
            stage = 1;
            ctx.scene.remove(mPick); ctx.scene.add(mDrop);
            ctx.audio.pickup();
            ctx.waypoint(drop, 'OUTPOST');
            ctx.objective('CARGO RUN', "Deliver the crate to the outpost beacon above Kepler's Folly. Arrive slowly!", '');
            ctx.say('CONTROL', "Crate loaded. Outpost is on the moon's sunny side. Land soft.");
          }
        } else {
          ctx.sub(`Crate integrity ${Math.round(integrity)}%   ·   ${fmt(t)}`);
          if (ctx.players().some((p) => !p.dead && p.pos.distanceTo(drop) < 18 && p.vel.length() < 28)) {
            const score = Math.max(0, Math.round(1000 - Math.max(0, t - 60) * 4 - (100 - integrity) * 5));
            ctx.win({ score, lines: [`Time ${fmt(t)}`, `Crate integrity ${Math.round(integrity)}%`, `Rank ${rank(score)}`] });
          }
        }
      },
      onDamage(a) {
        if (stage !== 1) return;
        integrity = Math.max(0, integrity - a * 1.5);
        if (ctx.time - lastJoke > 8) {
          lastJoke = ctx.time;
          ctx.say('PEBBLE', ['Ow. That was the crate talking, by the way.', "Fun fact: 'fragile' was in the label. In bold.", 'On the bright side, the ticking stopped. Wait, no, it sped up.'][Math.floor(Math.random() * 3)]);
        }
        if (integrity <= 0) ctx.lose('The crate did not survive. Pebble is pretending he was never here.');
      },
      dispose() { ctx.scene.remove(mPick); ctx.scene.remove(mDrop); },
    };
  },
};

// ---------------------------------------------------------------------------
export const rescue = {
  id: 'rescue', mood: 'serious', title: 'Deep Rescue', tag: 'Critical',
  blurb: 'An escape capsule is drifting in the gap between the rings of Goliath and its asteroid belt. Oxygen is running out. Match speed, dock, bring them home.',
  create(ctx) {
    const startPos = ctx.world.giantPoint(395, ctx.world.giantAngleToward(ctx.world.station.pos), 25);
    const capVel = new THREE.Vector3(4, 0, -3);
    const O2_MAX = 150;
    let o2 = O2_MAX, stage = 0, prog = 0, t = 0, warnT = 0, bump = 0;
    const cap = new THREE.Group();
    cap.add(new THREE.Mesh(new THREE.CapsuleGeometry(2, 4, 4, 12), new THREE.MeshStandardMaterial({ color: 0xe8e8ee, metalness: 0.4, roughness: 0.4 })));
    const blink = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.4, 0.3) }));
    blink.position.y = 3.4;
    cap.add(blink);
    cap.position.copy(startPos);
    const mark = makeMarker([3, 0.4, 0.4], 20);
    return {
      init() {
        ctx.scene.add(cap); ctx.scene.add(mark);
        ctx.setTension(0.5);
        ctx.objective('DEEP RESCUE', 'Reach the capsule near Goliath. Match its speed, get within range, hold steady.', '');
        ctx.waypoint(cap.position, 'CAPSULE');
        ctx.say('CONTROL', `${ctx.callsign}, this is not a drill. Capsule is past Goliath's rings. They have ${O2_MAX} seconds of air.`);
        ctx.say('PEBBLE', "Switching to serious mode. I'm told it exists. Flight assist will help you match speed.");
      },
      update(dt) {
        t += dt; bump = Math.max(0, bump - dt * 0.15);
        const sh = ctx.ship;
        mark.quaternion.copy(ctx.camera.quaternion);
        cap.rotation.y += dt * 0.5;
        blink.visible = Math.sin(t * 6) > 0;

        if (stage === 0) {
          cap.position.addScaledVector(capVel, dt);
          mark.position.copy(cap.position);
          o2 -= dt;
          const pl = ctx.players().filter((p) => !p.dead).sort((a, b) => a.pos.distanceTo(cap.position) - b.pos.distanceTo(cap.position))[0] || sh;
          const rel = pl.vel.distanceTo(capVel);
          const dist = pl.pos.distanceTo(cap.position);
          const close = dist < 22 && rel < 7;
          prog = close ? Math.min(1, prog + dt / 3) : Math.max(0, prog - dt * 1.5);
          ctx.sub(`O₂ ${Math.max(0, o2).toFixed(0)}s   ·   dist ${dist.toFixed(0)}   ·   rel. speed ${rel.toFixed(1)}   ·   lock ${(prog * 100).toFixed(0)}%`);
          ctx.setTension(Math.min(1, 0.45 + 0.4 * (1 - o2 / O2_MAX) + bump));
          if (o2 < 30 && ctx.time - warnT > 2) { warnT = ctx.time; ctx.audio.warn(); }
          if (o2 === Math.floor(o2)) { /* noop */ }
          if (prog >= 1) {
            stage = 1;
            ctx.scene.remove(cap); ctx.scene.remove(mark);
            ctx.audio.pickup();
            ctx.waypoint(ctx.world.station.pos, 'STATION');
            ctx.objective('DEEP RESCUE', 'Survivor aboard! Get back to the station and dock.', '');
            ctx.say('CONTROL', "We have a heartbeat. Bring 'em home, " + ctx.callsign + '.');
            ctx.say('PEBBLE', "Survivor says thanks. Also asks if you're always this... bumpy.");
          } else if (o2 <= 0) {
            ctx.lose('Oxygen ran out. The capsule drifted on. It was not your fault. It was a little your fault.');
          }
        } else {
          const d = Math.min(...ctx.players().map((p) => p.pos.distanceTo(ctx.world.station.pos)));
          ctx.sub(`Distance to station ${d.toFixed(0)}`);
          ctx.setTension(0.4 + bump);
          if (ctx.players().some((p) => p.docked)) {
            const score = Math.round(300 + Math.max(0, o2) * 4 + sh.hull * 1);
            ctx.win({ score, lines: [`Oxygen left ${Math.max(0, o2).toFixed(0)}s`, `Hull ${Math.round(sh.hull)}%`, `Rank ${rank(score)}`] });
          }
        }
      },
      onDamage(a) { bump = Math.min(0.4, bump + a * 0.02); },
      dispose() { ctx.scene.remove(cap); ctx.scene.remove(mark); },
    };
  },
};

// ---------------------------------------------------------------------------
export const defense = {
  id: 'defense', mood: 'epic', title: 'Station Defense', tag: 'Critical',
  blurb: 'Hostile drones are inbound. Some go for the station, some go for you. Three waves. Do not let the lights go out.',
  create(ctx) {
    const WAVES = [3, 5, 7];
    let wave = -1, phase = 'prep', timer = 6, t = 0, kills = 0, shieldLost = 0;
    const spawnWave = () => {
      const n = WAVES[wave];
      for (let i = 0; i < n; i++) {
        const dir = new THREE.Vector3(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).normalize();
        const mode = i % 3 === 0 ? 'station' : 'ship';
        ctx.combat.spawnDrone(ctx.world.station.pos.clone().addScaledVector(dir, rand(420, 560)), mode);
      }
    };
    return {
      init() {
        ctx.setTension(0.5);
        ctx.objective('STATION DEFENSE', 'Brace. First wave incoming.', '');
        ctx.say('CONTROL', `${ctx.callsign}, long-range scanners just lit up. Hostiles. Get your guns warm.`);
        ctx.say('PEBBLE', "I'd make a joke, but I'm told this one's not the time. ...Okay, one: pew pew.");
        ctx.combat.events.onDroneKilled = () => { kills++; };
        ctx.combat.events.onStationHit = () => { shieldLost++; };
      },
      update(dt) {
        t += dt;
        const st = ctx.world.station;
        const live = ctx.combat.liveDrones;
        ctx.sub(`Wave ${Math.max(1, wave + 1)}/${WAVES.length}   ·   Hostiles ${live}   ·   Station ${Math.round(st.hull)}%`);
        if (phase === 'prep' || phase === 'break') {
          timer -= dt;
          ctx.setTension(0.35);
          if (timer <= 0) {
            wave++; phase = 'fight'; spawnWave();
            ctx.say('ALERT', `Wave ${wave + 1}: ${WAVES[wave]} hostiles detected.`);
            ctx.audio.warn();
            ctx.objective('STATION DEFENSE', 'Destroy all drones. Protect the station.', '');
          }
        } else if (phase === 'fight') {
          ctx.setTension(Math.min(1, 0.65 + wave * 0.12 + (1 - st.hull / 100) * 0.2));
          if (live === 0) {
            if (wave === WAVES.length - 1) {
              const score = Math.round(400 + st.hull * 4 + ctx.ship.hull * 2 + Math.max(0, 200 - t));
              ctx.win({ score, lines: [`Drones destroyed ${kills}`, `Station integrity ${Math.round(st.hull)}%`, `Rank ${rank(score)}`] });
            } else {
              phase = 'break'; timer = 9;
              ctx.say('CONTROL', 'Wave cleared. Dock if you need repairs. Next group in a few seconds.');
              ctx.objective('STATION DEFENSE', 'Wave cleared. Dock to repair and refuel. Next wave soon.', '');
            }
          }
        }
        if (st.hull <= 0) ctx.lose('The station went dark. The crew made it out, but the coffee machine did not.');
      },
      dispose() { ctx.combat.events.onDroneKilled = null; ctx.combat.events.onStationHit = null; },
    };
  },
};

// ---------------------------------------------------------------------------
export const oreHaul = {
  id: 'ore', mood: 'chill', title: 'Ore Haul', tag: 'Chill',
  blurb: 'Blast rocks, scoop up the glowing ore, bring 12 pieces home. Asteroids are rude. Shoot first.',
  create(ctx) {
    const GOAL = 12;
    let ore = 0, stage = 0, t = 0;
    const beltPoint = ctx.world.giantPoint(570, ctx.world.giantAngleToward(ctx.world.station.pos), 0);
    return {
      init() {
        ctx.setTension(0.15);
        ctx.objective('ORE HAUL', `Shoot asteroids with your laser and collect ${GOAL} ore. Rocks near the station work too.`, '');
        ctx.waypoint(beltPoint, 'BELT');
        ctx.say('CONTROL', "Ore prices are up. Go crack some rocks. Mind the big ones.");
        ctx.say('PEBBLE', "Pro tip: asteroids don't dodge. They're basically free money with attitude.");
        ctx.world.events.onOre = () => {
          ore++;
          ctx.audio.pickup();
          if (ore === 1) ctx.say('PEBBLE', "First ore! I'd high-five you if I had hands.");
        };
      },
      update(dt) {
        t += dt;
        if (stage === 0) {
          ctx.sub(`Ore ${ore}/${GOAL}`);
          if (ore >= GOAL) {
            stage = 1;
            ctx.waypoint(ctx.world.station.pos, 'STATION');
            ctx.objective('ORE HAUL', 'Cargo full. Return to the station and dock.', '');
            ctx.say('CONTROL', 'Great haul. Come on home.');
          }
        } else {
          ctx.sub(`Ore ${ore}/${GOAL}   ·   dock at station`);
          if (ctx.players().some((p) => p.docked)) {
            const score = Math.round(Math.max(200, 1000 - t * 3) + ctx.ship.hull);
            ctx.win({ score: Math.min(1000, score), lines: [`Time ${fmt(t)}`, `Hull ${Math.round(ctx.ship.hull)}%`, `Rank ${rank(score)}`] });
          }
        }
      },
      onDamage(a) { if (ctx.ship.hull < 40) ctx.setTension(0.5); },
      dispose() { ctx.world.events.onOre = null; },
    };
  },
};

// ---------------------------------------------------------------------------
export const freeFlight = {
  id: 'free', mood: 'chill', title: 'Free Flight', tag: 'Sandbox',
  blurb: 'No objectives, no clock. Fly wherever you like: the station, a cratered moon, an ocean world and a ringed gas giant. Pebble has opinions about all of it.',
  create(ctx) {
    const spots = [
      { b: () => ctx.world.station, name: 'the station', r: 150, line: "Home sweet home. Smells like recycled air and burnt coffee." },
      { b: () => ctx.world.body('moon'), name: "Kepler's Folly", r: 130, line: "Kepler's Folly. Named after a man who tripped over it. Allegedly." },
      { b: () => ctx.world.body('ocean'), name: 'Aurelia', r: 120, line: "Aurelia. Oceans, city lights, and zero parking. Respect." },
      { b: () => ctx.world.body('giant'), name: 'Goliath', r: 330, line: "Goliath. Big. Gassy. Relatable." },
    ];
    const found = new Set();
    return {
      init() {
        ctx.setTension(0);
        ctx.objective('FREE FLIGHT', 'Explore. Visit the station, the moon, Aurelia and Goliath. No pressure.', '');
        ctx.say('PEBBLE', "No mission. No deadline. My favourite kind of day.");
      },
      update() {
        ctx.sub(`Discovered ${found.size}/${spots.length}`);
        spots.forEach((s, i) => {
          if (found.has(i)) return;
          const b = s.b();
          if (ctx.ship.pos.distanceTo(b.pos) < (b.radius || 0) + s.r) {
            found.add(i);
            ctx.audio.pickup();
            ctx.say('PEBBLE', s.line);
          }
        });
      },
      dispose() {},
    };
  },
};


// ===========================================================================
// STAGE 3: crew missions. They work solo too, but they are built for 2-4 pilots with different roles.
// ===========================================================================
const dirTo = (from, to) => to.clone().sub(from).normalize();

export const heavyLift = {
  id: 'lift', mood: 'playful', title: 'Heavy Lift', tag: 'Co-op', coop: true,
  blurb: 'A container the size of a house must reach three beacons. It only moves while ships are tethered to it (two ships needed in a crew; a Hauler counts as two). Raiders will want it.',
  create(ctx) {
    const W = ctx.world;
    const moon = W.body('moon'), ocean = W.body('ocean'), st = W.station.pos;
    const crate = new THREE.Vector3(150, 6, -120), vel = new THREE.Vector3();
    const stops = [
      { name: 'KEPLER BEACON', pos: moon.pos.clone().addScaledVector(dirTo(moon.pos, st), moon.radius + 95) },
      { name: 'AURELIA BEACON', pos: ocean.pos.clone().addScaledVector(dirTo(ocean.pos, moon.pos), ocean.radius + 120) },
      { name: 'STATION DROP', pos: st.clone().add(new THREE.Vector3(60, 0, -140)) },
    ];
    let leg = 0, t = 0, raidT = 22, started = false, lastAtt = -1, praised = false;
    return {
      init() {
        ctx.props.set('crate', 'crate', crate.x, crate.y, crate.z, 0);
        ctx.props.set('zone', 'zone', stops[0].pos.x, stops[0].pos.y, stops[0].pos.z, 0);
        ctx.setTension(0.2);
        ctx.objective('HEAVY LIFT', 'Fly close to the crate (within 45m) to tether on. Then drag it to the beacons.', '');
        ctx.waypoint(crate, 'CRATE');
        ctx.say('CONTROL', 'That container weighs about as much as a small moon. Tether on, then everybody pull the same way.');
        ctx.say('PEBBLE', 'Pro tip: Haulers count as two ships. Engineers can patch you up when raiders show up.');
      },
      update(dt) {
        t += dt;
        const alive = ctx.players().filter((p) => !p.dead);
        const crew = ctx.crewSize();
        const need = crew >= 2 ? 2 : 1;
        let weight = 0, att = 0; const vs = new THREE.Vector3();
        for (const p of alive) if (p.pos.distanceTo(crate) < TETHER_RANGE) { weight += p.towWeight || 1; att++; vs.add(p.vel); }
        if (att) started = true;
        if (weight >= need) {
          vs.divideScalar(att).multiplyScalar(0.92);
          if (vs.length() > 60) vs.setLength(60);
          vel.lerp(vs, 1 - Math.exp(-1.8 * dt));
          if (!praised && vel.length() > 15 && crew > 1) { praised = true; ctx.pebble?.note('lift', { force: true }); }
        } else vel.multiplyScalar(Math.exp(-1.4 * dt));
        crate.addScaledVector(vel, dt);
        ctx.props.set('crate', 'crate', crate.x, crate.y, crate.z, vel.length());
        const stop = stops[leg];
        ctx.props.set('zone', 'zone', stop.pos.x, stop.pos.y, stop.pos.z, 0);
        ctx.waypoint(started ? stop.pos : crate, started ? stop.name : 'CRATE');
        ctx.sub(`Leg ${leg + 1}/${stops.length}   ·   Tethered ${weight}/${need}   ·   Crate ${vel.length().toFixed(0)} m/s   ·   ${fmt(t)}`);
        if (att !== lastAtt) {
          lastAtt = att;
          if (started && weight < need) ctx.objective('HEAVY LIFT', `Not enough ships tethered (${weight}/${need}). Get closer to the crate!`, '');
          else if (started) ctx.objective('HEAVY LIFT', `Tow the crate to the ${stop.name.toLowerCase()}. Stay within 45m of it.`, '');
        }
        if (crate.distanceTo(stop.pos) < 36) {
          leg++;
          ctx.audio.pickup();
          if (leg >= stops.length) {
            const score = Math.max(200, Math.round(1000 - Math.max(0, t - 200) * 2));
            ctx.win({ score, lines: [`Time ${fmt(t)}`, `${crew} pilot${crew > 1 ? 's' : ''} on the tow line`, `Rank ${rank(score)}`] });
            return;
          }
          ctx.say('CONTROL', `Beacon reached. Next stop: ${stops[leg].name}.`);
        }
        // raiders
        raidT -= dt;
        const raiders = ctx.combat.drones.filter((d) => d.alive && !d.isStatic).length;
        ctx.setTension(Math.min(0.9, 0.2 + raiders * 0.12));
        if (started && raidT <= 0 && raiders < 3 + crew) {
          raidT = 26;
          const n = 1 + Math.floor(crew / 2) + (leg > 1 ? 1 : 0);
          for (let i = 0; i < n; i++) {
            const dir = new THREE.Vector3(rand(-1, 1), rand(-0.3, 0.3), rand(-1, 1)).normalize();
            ctx.combat.spawnDrone(crate.clone().addScaledVector(dir, rand(280, 380)), 'ship');
          }
          ctx.say('ALERT', 'Raiders on the scanner! Escorts, clear the path. Tow ships, keep pulling.');
          ctx.audio.warn();
        }
        if (t > 660) ctx.lose('Out of time. The crate is still out there, getting dusty.');
      },
      _test: { crate, stops },
      dispose() { ctx.props.clear(); },
    };
  },
};

export const stationRepair = {
  id: 'repair', mood: 'serious', title: 'Station Repair', tag: 'Co-op', coop: true,
  blurb: 'Four systems around the station are fried. Hover next to each glowing node to repair it, while drone raids try to finish the job. Engineers repair 2.5x faster.',
  create(ctx) {
    const st = ctx.world.station;
    const OFFS = [[85, 12, 0], [-85, -12, 0], [0, 26, 85], [0, -26, -85]];
    const prog = OFFS.map(() => 0);
    let t = 0, waveT = 14, wave = 0, warned = false;
    const nodePos = (i) => st.pos.clone().add(new THREE.Vector3(...OFFS[i]));
    return {
      init() {
        OFFS.forEach((o, i) => { const p = nodePos(i); ctx.props.set('n' + i, 'node', p.x, p.y, p.z, 0); });
        ctx.setTension(0.45);
        ctx.objective('STATION REPAIR', 'Hover (slowly!) within 22m of each red node until it turns green. Spread out to go faster.', '');
        ctx.waypoint(nodePos(0), 'NODE');
        ctx.say('CONTROL', 'Station systems are failing. Get the nodes back online before the next raid.');
        ctx.say('PEBBLE', 'Engineers fix things 2.5 times faster. I am not saying who should be the engineer. I am just saying.');
      },
      update(dt) {
        t += dt;
        const alive = ctx.players().filter((p) => !p.dead);
        const crew = ctx.crewSize();
        let done = 0, nearest = null, nd = Infinity;
        for (let i = 0; i < OFFS.length; i++) {
          const np = nodePos(i);
          if (prog[i] < 1) {
            for (const p of alive) {
              if (p.pos.distanceTo(np) < 22 && p.vel.length() < 14) {
                const r = (p.role === 'engineer' ? 0.1 : 0.04) * dt;
                prog[i] = Math.min(1, prog[i] + r);
                ctx.repairWork?.(p, r * 100);
              }
            }
            const d = ctx.ship.pos.distanceTo(np);
            if (d < nd) { nd = d; nearest = np; }
          } else done++;
          ctx.props.set('n' + i, 'node', np.x, np.y, np.z, prog[i]);
        }
        ctx.waypoint(nearest, 'NODE');
        const live = ctx.combat.drones.filter((d) => d.alive && !d.isStatic).length;
        ctx.sub(`Nodes online ${done}/${OFFS.length}   ·   Station ${Math.round(st.hull)}%   ·   Raiders ${live}   ·   ${fmt(t)}`);
        ctx.setTension(Math.min(0.95, 0.4 + live * 0.08 + (1 - st.hull / 100) * 0.3));
        waveT -= dt;
        if (waveT <= 0 && live < 8) {
          wave++;
          waveT = Math.max(16, 28 - wave * 1.5);
          const n = Math.min(6, 2 + Math.floor(wave / 2) + (crew > 2 ? 1 : 0));
          for (let i = 0; i < n; i++) {
            const dir = new THREE.Vector3(rand(-1, 1), rand(-0.4, 0.4), rand(-1, 1)).normalize();
            ctx.combat.spawnDrone(st.pos.clone().addScaledVector(dir, rand(420, 540)), i % 2 === 0 ? 'station' : 'ship');
          }
          ctx.say('ALERT', `Raid ${wave}: ${n} hostiles inbound. Keep the nodes alive!`);
          ctx.audio.warn();
        }
        if (!warned && st.hull < 40) { warned = true; ctx.say('CONTROL', 'Station hull below 40%. Somebody shoot those things!'); }
        if (done >= OFFS.length) {
          const score = Math.round(300 + st.hull * 4 + Math.max(0, 300 - t) * 1.5);
          ctx.win({ score: Math.min(1000, score), lines: [`Time ${fmt(t)}`, `Station integrity ${Math.round(st.hull)}%`, `Raids survived ${wave}`, `Rank ${rank(score)}`] });
        } else if (st.hull <= 0) ctx.lose('The station went dark mid-repair. The nodes are fine. The station, less so.');
        else if (t > 600) ctx.lose('Out of time. The station is now a very large paperweight.');
      },
      dispose() { ctx.props.clear(); },
    };
  },
};

export const mothership = {
  id: 'boss', mood: 'epic', title: 'Mothership', tag: 'Co-op', coop: true,
  blurb: 'An enemy mothership hangs in the dark. Four shield generators guard its core, one on every side. Split up, take them out, then crack the core. Gunners hit hardest.',
  create(ctx) {
    const center = new THREE.Vector3(-260, 90, 820);
    const OFFS = [[100, 0, 0], [-100, 0, 0], [0, 100, 0], [0, -100, 0]];
    let gens = [], core = null, phase = 'gens', t = 0, reinT = 30, announced = false;
    return {
      init() {
        const crew = ctx.crewSize();
        ctx.props.set('boss', 'boss', center.x, center.y, center.z, 0);
        gens = OFFS.map((o) => ctx.combat.spawnDrone(center.clone().add(new THREE.Vector3(...o)), 'gen', 10 + 3 * (crew - 1)));
        core = ctx.combat.spawnDrone(center.clone(), 'core', 25 + 10 * (crew - 1));
        ctx.setTension(0.6);
        ctx.objective('MOTHERSHIP', 'Fly to the mothership. Destroy its 4 shield generators (one on each side).', '');
        ctx.waypoint(center, 'MOTHERSHIP');
        ctx.say('CONTROL', 'That is the mothership. Its core is shielded by four generators. Spread out and hit them from different sides.');
        ctx.say('PEBBLE', 'Serious mode engaged. Also: it has a face. I do not like the face.');
      },
      update(dt) {
        t += dt;
        const crew = ctx.crewSize();
        const live = ctx.combat.drones.filter((d) => d.alive && !d.isStatic).length;
        if (phase === 'gens') {
          const left = gens.filter((g) => g.alive).length;
          ctx.sub(`Generators ${left}/4   ·   Core shielded   ·   ${fmt(t)}`);
          ctx.setTension(Math.min(1, 0.6 + (4 - left) * 0.08 + live * 0.04));
          reinT -= dt;
          if (reinT <= 0 && live < 4 + crew && ctx.players().some((p) => !p.dead && p.pos.distanceTo(center) < 700)) {
            reinT = 32;
            for (let i = 0; i < 1 + Math.floor(crew / 2); i++) ctx.combat.spawnDrone(center.clone().add(new THREE.Vector3(rand(-60, 60), rand(-60, 60), rand(-60, 60)).setLength(rand(140, 190))), 'ship');
          }
          if (!announced && ctx.players().some((p) => p.pos.distanceTo(center) < 600)) {
            announced = true;
            ctx.say('ALERT', 'Generators are firing! Approach from different sides to split their aim.');
            ctx.audio.warn();
          }
          if (left === 0) {
            phase = 'core';
            core.setShield(false);
            reinT = 12;
            ctx.audio.warn();
            ctx.objective('MOTHERSHIP', 'Shields are down! Destroy the core!', '');
            ctx.say('CONTROL', 'Shields are down! All guns on the core!');
            ctx.say('PEBBLE', 'Core exposed. Please hit it a lot. Thanks.');
          }
        } else {
          ctx.sub(`Core ${Math.max(0, Math.ceil(core.hp))} HP   ·   ${fmt(t)}`);
          ctx.setTension(1);
          reinT -= dt;
          if (reinT <= 0 && live < 5 + crew) {
            reinT = 14;
            for (let i = 0; i < 2; i++) ctx.combat.spawnDrone(center.clone().add(new THREE.Vector3(rand(-1, 1), rand(-1, 1), rand(-1, 1)).setLength(rand(60, 90))), 'ship');
          }
          if (!core.alive) {
            const score = Math.round(Math.max(250, 1000 - Math.max(0, t - 150) * 1.4));
            ctx.win({ score, lines: [`Time ${fmt(t)}`, `Crew of ${crew}`, `Rank ${rank(score)}`] });
          }
        }
        if (t > 900) ctx.lose('Out of time. The mothership wandered off, probably to find snacks.');
      },
      dispose() { ctx.props.clear(); },
    };
  },
};

export const MISSIONS = [cargoRun, oreHaul, rescue, defense, heavyLift, stationRepair, mothership, freeFlight];
