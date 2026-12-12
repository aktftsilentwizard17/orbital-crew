import * as THREE from 'three';

const rand = (a, b) => a + Math.random() * (b - a);
let DRONE_ID = 1;

const STATIC_KINDS = ['gen', 'core'];

class Drone {
  constructor(scene, pos, mode, id, remote = false, hp = null) {
    this.id = id ?? DRONE_ID++;
    this.mode = mode; // 'ship' | 'station' | 'gen' (mothership generator) | 'core' (mothership core)
    this.isStatic = STATIC_KINDS.includes(mode);
    this.remote = remote;       // true on non-host clients: position comes from the host
    this.pos = pos.clone();
    this.target = pos.clone();
    this.vel = new THREE.Vector3();
    this.hp = hp ?? (mode === 'gen' ? 10 : mode === 'core' ? 25 : 3);
    this.hitR = mode === 'core' ? 17 : mode === 'gen' ? 7.5 : 4.4;
    this.shielded = mode === 'core';
    this.alive = true;
    this.phase = rand(0, 6.28);
    this.fireCd = rand(1.2, 3);
    this.mesh = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: 0x2a2f38, emissive: 0xff2a3a, emissiveIntensity: 0.9, metalness: 0.85, roughness: 0.35 });
    if (mode === 'core') {
      this.mesh.add(new THREE.Mesh(new THREE.IcosahedronGeometry(12, 2), new THREE.MeshStandardMaterial({ color: 0x401018, emissive: 0xff2a1a, emissiveIntensity: 1.6, metalness: 0.5, roughness: 0.4 })));
      this.bubble = new THREE.Mesh(new THREE.SphereGeometry(18, 28, 18), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.1, 2.6), transparent: true, opacity: 0.22, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.mesh.add(this.bubble);
    } else if (mode === 'gen') {
      this.mesh.add(new THREE.Mesh(new THREE.SphereGeometry(4.6, 18, 12), red));
      const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.9, 6, 8), new THREE.MeshStandardMaterial({ color: 0x555b66, metalness: 0.9, roughness: 0.3 }));
      barrel.rotation.x = Math.PI / 2; barrel.position.z = -5; this.mesh.add(barrel);
      this.bubble = new THREE.Mesh(new THREE.SphereGeometry(7.4, 18, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 1.1, 2.6), transparent: true, opacity: 0.12, blending: THREE.AdditiveBlending, depthWrite: false }));
      this.mesh.add(this.bubble);
    } else {
      const core = new THREE.Mesh(new THREE.OctahedronGeometry(2.2, 1), red);
      const ring = new THREE.Mesh(new THREE.TorusGeometry(3.4, 0.22, 10, 36), new THREE.MeshStandardMaterial({ color: 0x555b66, metalness: 0.9, roughness: 0.3, emissive: 0xff2030, emissiveIntensity: 0.6 }));
      ring.rotation.x = Math.PI / 2;
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.7, 12, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.3, 0.3) }));
      eye.position.z = -2.0;
      this.mesh.add(core, ring, eye);
    }
    this.setShield(mode === 'core');
    this.mesh.position.copy(this.pos);
    scene.add(this.mesh);
  }
  setShield(on) {
    this.shielded = on;
    if (this.bubble && this.mode === 'core') this.bubble.visible = on;
    if (this.bubble && this.mode === 'gen') this.bubble.visible = false;
  }
}

export class Combat {
  constructor({ scene, fx, audio, world, ship }) {
    this.scene = scene; this.fx = fx; this.audio = audio; this.world = world; this.ship = ship;
    this.events = {};
    this.cool = 0;
    this.side = 1;
    // role tuning (roles.js)
    this.damage = 1; this.heatPerShot = 9; this.fireCd = 0.13; this.aimAssist = false;
    this.drones = [];
    this.players = () => [ship];     // multiplayer swaps this for the whole crew
    this.onDroneHit = null;          // multiplayer clients report hits instead of applying them

    const pg = new THREE.BoxGeometry(0.3, 0.3, 5);
    const pm = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 3.2, 1.3) });
    this.bolts = Array.from({ length: 80 }, () => {
      const m = new THREE.Mesh(pg, pm);
      m.visible = false; scene.add(m);
      return { m, vel: new THREE.Vector3(), life: 0, remote: false };
    });
    const eg = new THREE.SphereGeometry(0.9, 8, 8);
    const em = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.9, 0.4) });
    this.ebolts = Array.from({ length: 100 }, () => {
      const m = new THREE.Mesh(eg, em);
      m.visible = false; scene.add(m);
      return { m, vel: new THREE.Vector3(), life: 0, noStation: false };
    });
  }

  clear() {
    for (const b of this.bolts) { b.life = 0; b.m.visible = false; }
    for (const b of this.ebolts) { b.life = 0; b.m.visible = false; }
    for (const d of this.drones) this.scene.remove(d.mesh);
    this.drones = [];
  }

  get liveDrones() { return this.drones.filter((d) => d.alive).length; }

  spawnDrone(pos, mode = 'ship', hp = null) { const d = new Drone(this.scene, pos, mode, undefined, false, hp); this.drones.push(d); return d; }

  // numeric code used when the host mirrors drones to its crew
  modeCode(d) { return d.mode === 'station' ? 1 : d.mode === 'gen' ? 2 : d.mode === 'core' ? (d.shielded ? 4 : 3) : 0; }

  fire() {
    const ship = this.ship;
    if (this.cool > 0 || ship.overheated || ship.dead) return;
    const b = this.bolts.find((x) => x.life <= 0);
    if (!b) return;
    this.cool = this.fireCd;
    this.side *= -1;
    const fwd = ship.forward();
    let dir = fwd;
    if (this.aimAssist) {
      let bc = 0.985, tgt = null;
      for (const d of this.drones) {
        if (!d.alive || d.shielded) continue;
        const to = d.pos.clone().sub(ship.pos), dist = to.length();
        if (dist > 700 || dist < 5) continue;
        const c = fwd.dot(to) / dist;
        if (c > bc) { bc = c; tgt = to.divideScalar(dist); }
      }
      if (tgt) dir = fwd.clone().lerp(tgt, 0.75).normalize();
    }
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(ship.quat);
    b.remote = false;
    b.m.position.copy(ship.pos).addScaledVector(fwd, 3.2).addScaledVector(right, 1.55 * this.side);
    b.m.quaternion.copy(ship.quat);
    if (dir !== fwd) b.m.quaternion.premultiply(new THREE.Quaternion().setFromUnitVectors(fwd, dir));
    b.vel.copy(dir).multiplyScalar(430).add(ship.vel);
    b.life = 1.6;
    b.m.visible = true;
    ship.heat += this.heatPerShot;
    if (ship.heat >= 100) { ship.heat = 100; ship.overheated = true; }
    this.audio.laser();
    this.events.onFire?.(b.m.position, b.vel, b.m.quaternion);
  }

  // Another player's laser: visual only (the shooter's client does the hit detection)
  spawnRemoteBolt(p, v, q) {
    const b = this.bolts.find((x) => x.life <= 0);
    if (!b) return;
    b.remote = true;
    b.m.position.set(p[0], p[1], p[2]);
    b.m.quaternion.set(q[0], q[1], q[2], q[3]);
    b.vel.set(v[0], v[1], v[2]);
    b.life = 1.6;
    b.m.visible = true;
  }

  killDrone(d, silentEvents = false) {
    if (!d.alive) return;
    d.alive = false;
    this.scene.remove(d.mesh);
    this.fx.burst(d.pos, 90, 55, 1.1, [3, 1.2, 0.5]);
    this.fx.burst(d.pos, 40, 25, 1.6, [1.5, 0.4, 0.2]);
    this.audio.explosion(1.2);
    if (!silentEvents) this.events.onDroneKilled?.(d);
  }

  // Host-side damage application (also used for hits reported by other players)
  damageDrone(d, dmg = 1) {
    if (!d || !d.alive) return;
    if (d.shielded) { this.fx.burst(d.pos, 6, 30, 0.4, [0.5, 1.2, 3]); return; }
    d.hp -= dmg;
    this.fx.burst(d.pos, 14, 25, 0.5, [3, 1, 0.5]);
    if (d.hp <= 0) this.killDrone(d);
  }

  fireEnemy(from, target, targetVel) {
    const b = this.ebolts.find((x) => x.life <= 0);
    if (!b) return;
    const speed = 115;
    const dist = from.distanceTo(target);
    const aim = target.clone().addScaledVector(targetVel || new THREE.Vector3(), (dist / speed) * 0.7);
    aim.add(new THREE.Vector3(rand(-7, 7), rand(-7, 7), rand(-7, 7)));
    b.vel.copy(aim).sub(from).normalize().multiplyScalar(speed);
    b.m.position.copy(from);
    b.life = 3.5;
    b.noStation = false;
    b.m.visible = true;
    this.events.onEnemyFire?.(from, b.vel);
  }

  // Enemy shot fired by the host's drones; this client only needs to check it against its own ship
  spawnEnemyBolt(p, v) {
    const b = this.ebolts.find((x) => x.life <= 0);
    if (!b) return;
    b.m.position.set(p[0], p[1], p[2]);
    b.vel.set(v[0], v[1], v[2]);
    b.life = 3.5;
    b.noStation = true;
    b.m.visible = true;
  }

  // Non-host clients mirror the host's drones: list of [id, x, y, z, hp, mode]
  syncDrones(list) {
    const seen = new Set();
    for (const [id, x, y, z, hp, mode] of list) {
      seen.add(id);
      let d = this.drones.find((q) => q.id === id);
      const kind = ['ship', 'station', 'gen', 'core', 'core'][mode] || 'ship';
      if (!d) { d = new Drone(this.scene, new THREE.Vector3(x, y, z), kind, id, true, hp); this.drones.push(d); }
      d.target.set(x, y, z); d.hp = hp;
      if (kind === 'core') d.setShield(mode === 4);
    }
    for (const d of this.drones) if (d.alive && d.remote && !seen.has(d.id)) this.killDrone(d, true);
    this.drones = this.drones.filter((d) => d.alive);
  }

  nearestPlayer(p) {
    let best = null, bd = Infinity;
    for (const pl of this.players()) {
      if (pl.dead) continue;
      const d = pl.pos.distanceToSquared(p);
      if (d < bd) { bd = d; best = pl; }
    }
    return best;
  }

  update(dt) {
    const { ship, world, fx } = this;
    this.cool -= dt;

    // player bolts
    for (const b of this.bolts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.m.position.addScaledVector(b.vel, dt);
      let hit = false;
      if (!b.remote) {
        const ai = world.hitAsteroid(b.m.position, 0.5);
        if (ai >= 0) {
          hit = true;
          fx.burst(b.m.position, 10, 18, 0.5, [2.4, 1.6, 0.8]);
          this.events.onAsteroidHit?.(ai);
          if (world.damageAsteroid(ai, this.damage)) this.events.onRockBroken?.(ai);
        }
        if (!hit) {
          for (const d of this.drones) {
            if (d.alive && d.pos.distanceToSquared(b.m.position) < d.hitR * d.hitR) {
              hit = true;
              this.events.onDroneStruck?.(d);
              if (this.onDroneHit) { fx.burst(b.m.position, 14, 25, 0.5, [3, 1, 0.5]); this.onDroneHit(d, this.damage); }
              else this.damageDrone(d, this.damage);
              break;
            }
          }
        }
      }
      if (!hit) {
        for (const s of world.solids) {
          if (s.pos.distanceToSquared(b.m.position) < s.radius * s.radius) { hit = true; fx.burst(b.m.position, 8, 12, 0.4, [1, 1, 1]); break; }
        }
      }
      if (hit || b.life <= 0) { b.life = 0; b.m.visible = false; }
    }

    // enemy bolts
    const st = world.station;
    for (const b of this.ebolts) {
      if (b.life <= 0) continue;
      b.life -= dt;
      b.m.position.addScaledVector(b.vel, dt);
      let hit = false;
      if (!ship.dead && b.m.position.distanceToSquared(ship.pos) < (ship.radius + 1.2) ** 2) {
        hit = true;
        ship.hit(7);
        fx.burst(b.m.position, 16, 20, 0.5, [3, 1, 0.5]);
      } else if (!b.noStation && b.m.position.distanceToSquared(st.pos) < 36 * 36) {
        hit = true;
        st.hull = Math.max(0, st.hull - 3);
        fx.burst(b.m.position, 16, 20, 0.5, [3, 1, 0.5]);
        this.audio.impact(6);
        this.events.onStationHit?.();
      } else if (b.noStation && b.m.position.distanceToSquared(st.pos) < 36 * 36) {
        hit = true; fx.burst(b.m.position, 12, 16, 0.4, [3, 1, 0.5]);
      }
      if (hit || b.life <= 0) { b.life = 0; b.m.visible = false; }
    }

    // drones
    const to = new THREE.Vector3(), side = new THREE.Vector3();
    for (const d of this.drones) {
      if (!d.alive) continue;
      if (d.remote) {
        // mirror host: glide toward the last reported position
        const prev = d.pos.clone();
        d.pos.lerp(d.target, 1 - Math.exp(-10 * dt));
        d.mesh.position.copy(d.pos);
        if (d.isStatic) { d.mesh.rotation.y += dt * (d.mode === 'core' ? 0.4 : 0.8); continue; }
        if (d.pos.distanceToSquared(prev) > 1e-6) d.mesh.lookAt(d.pos.clone().add(d.pos.clone().sub(prev)));
        d.mesh.rotateZ(world.time * 3);
        continue;
      }
      if (d.isStatic) {
        d.mesh.rotation.y += dt * (d.mode === 'core' ? 0.4 : 0.8);
        if (d.mode === 'gen') {
          const gp = this.nearestPlayer(d.pos);
          if (gp) {
            d.mesh.lookAt(gp.pos);
            d.fireCd -= dt;
            const gd = gp.pos.distanceTo(d.pos);
            if (gd < 520 && d.fireCd <= 0) { d.fireCd = rand(1.0, 1.9); this.fireEnemy(d.pos, gp.pos, gp.vel); }
          }
        }
        continue;
      }
      let targetPos, targetVel = null, pl = null;
      if (d.mode === 'station') targetPos = st.pos;
      else {
        pl = this.nearestPlayer(d.pos);
        if (!pl) { d.vel.multiplyScalar(Math.exp(-1 * dt)); d.pos.addScaledVector(d.vel, dt); d.mesh.position.copy(d.pos); continue; }
        targetPos = pl.pos; targetVel = pl.vel;
      }
      to.copy(targetPos).sub(d.pos);
      const dist = to.length();
      to.divideScalar(dist || 1);
      const want = d.mode === 'station' ? 95 : 60;
      const push = dist > want ? 1 : -0.7;
      side.crossVectors(to, new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(Math.sin(world.time * 1.3 + d.phase) * 0.9);
      d.vel.addScaledVector(to, push * 42 * dt).addScaledVector(side, 42 * dt);
      d.vel.multiplyScalar(Math.exp(-0.7 * dt));
      if (d.vel.length() > 75) d.vel.setLength(75);
      d.pos.addScaledVector(d.vel, dt);
      d.mesh.position.copy(d.pos);
      d.mesh.lookAt(targetPos);
      d.mesh.rotateZ(world.time * 3);

      if (!ship.dead && d.pos.distanceToSquared(ship.pos) < 6.5 * 6.5) {
        ship.hit(12);
        this.killDrone(d);
        continue;
      }
      d.fireCd -= dt;
      if (dist < 280 && d.fireCd <= 0) {
        d.fireCd = rand(1.3, 2.6);
        this.fireEnemy(d.pos, targetPos, targetVel);
      }
    }
  }
}
