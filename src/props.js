// Mission props (heavy crate, repair nodes, mothership, zones).
// The HOST drives them with set(); everyone else mirrors them from snapshot() events, so one class serves both.
import * as THREE from 'three';
import { BeamPool } from './roles.js';

export const TETHER_RANGE = 45;
const TYPES = ['crate', 'node', 'zone', 'boss'];

function makeCrate() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(18, 12, 26), new THREE.MeshStandardMaterial({ color: 0x59606c, metalness: 0.5, roughness: 0.55, emissive: 0x10141a }));
  g.add(body);
  const stripeMat = new THREE.MeshStandardMaterial({ color: 0xffa31a, emissive: 0x6a3a00, roughness: 0.5 });
  for (const z of [-8, 0, 8]) { const s = new THREE.Mesh(new THREE.BoxGeometry(18.4, 12.4, 2.2), stripeMat); s.position.z = z; g.add(s); }
  const beacon = new THREE.Mesh(new THREE.SphereGeometry(1.1, 10, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.7, 0.2) }));
  beacon.position.y = 7.5; g.add(beacon);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 14, 6), new THREE.MeshStandardMaterial({ color: 0x8a919e, metalness: 0.8, roughness: 0.4 }));
    post.position.set(sx * 9.4, 0, sz * 13.4); g.add(post);
  }
  g.userData.beacon = beacon;
  return g;
}

function makeNode() {
  const g = new THREE.Group();
  const core = new THREE.Mesh(new THREE.OctahedronGeometry(3.2, 1), new THREE.MeshStandardMaterial({ color: 0x333a44, emissive: 0xff3322, emissiveIntensity: 1.2, metalness: 0.6, roughness: 0.4 }));
  const ring = new THREE.Mesh(new THREE.TorusGeometry(7, 0.25, 8, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.5, 0.3) }));
  ring.rotation.x = Math.PI / 2;
  const halo = new THREE.Mesh(new THREE.SphereGeometry(22, 20, 14), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 0.3, 0.2), transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false }));
  g.add(core, ring, halo);
  g.userData = { core, ring, halo };
  return g;
}

function makeZone() {
  const g = new THREE.Group();
  const col = new THREE.Color(2.6, 1.8, 0.4);
  g.add(new THREE.Mesh(new THREE.TorusGeometry(30, 0.9, 8, 56), new THREE.MeshBasicMaterial({ color: col })));
  g.add(new THREE.Mesh(new THREE.SphereGeometry(30, 24, 16), new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.06, blending: THREE.AdditiveBlending, depthWrite: false })));
  return g;
}

// The mothership: glowing hub with four spokes. (The generators and the core themselves are "drones" so
// that shooting, syncing and hit reporting all reuse the normal combat code.)
function makeBoss() {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: 0x2a2f3a, metalness: 0.85, roughness: 0.35, emissive: 0x0a0c12 });
  const hub = new THREE.Mesh(new THREE.IcosahedronGeometry(28, 1), new THREE.MeshStandardMaterial({ color: 0x4a5266, metalness: 0.8, roughness: 0.4, wireframe: true, emissive: 0x151a26 }));
  g.add(hub);
  const ring1 = new THREE.Mesh(new THREE.TorusGeometry(46, 2.2, 10, 64), metal);
  const ring2 = ring1.clone(); ring2.rotation.x = Math.PI / 2;
  g.add(ring1, ring2);
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.5, 0.35) });
  for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 2.4, 70, 8), metal);
    spoke.position.set(x * 62, y * 62, 0);
    spoke.rotation.z = x ? Math.PI / 2 : 0;
    g.add(spoke);
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(1.5, 8, 6), glow);
    lamp.position.set(x * 40, y * 40, 0); g.add(lamp);
  }
  const eye = new THREE.Mesh(new THREE.SphereGeometry(5, 16, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 0.4, 0.3) }));
  g.add(eye);
  g.userData = { ring1, ring2, eye };
  return g;
}

const MAKERS = { crate: makeCrate, node: makeNode, zone: makeZone, boss: makeBoss };

export function createProps(scene) {
  const map = new Map();
  const tether = new BeamPool(scene, [0.5, 2.2, 3.2], 0.3, 10);
  const props = {
    host: true,
    map,
    // v = a mission-defined scalar (node progress, crate speed ...)
    set(id, type, x, y, z, v = 0) {
      let e = map.get(id);
      if (!e) {
        const mesh = MAKERS[type]();
        scene.add(mesh);
        e = { id, type, mesh, pos: new THREE.Vector3(x, y, z), target: new THREE.Vector3(x, y, z), v };
        mesh.position.copy(e.pos);
        map.set(id, e);
      }
      e.target.set(x, y, z); e.v = v;
      if (props.host) e.pos.copy(e.target);
      return e;
    },
    get(id) { return map.get(id); },
    remove(id) { const e = map.get(id); if (e) { scene.remove(e.mesh); map.delete(id); } },
    clear() { for (const e of map.values()) scene.remove(e.mesh); map.clear(); },
    snapshot() {
      const r1 = (n) => Math.round(n * 10) / 10;
      return [...map.values()].map((e) => [e.id, TYPES.indexOf(e.type), r1(e.pos.x), r1(e.pos.y), r1(e.pos.z), Math.round(e.v * 1000) / 1000]);
    },
    apply(list) {
      const seen = new Set();
      for (const [id, t, x, y, z, v] of list) { seen.add(id); if (TYPES[t]) props.set(id, TYPES[t], x, y, z, v); }
      for (const id of [...map.keys()]) if (!seen.has(id)) props.remove(id);
    },
    update(dt, camera, players = [], time = 0) {
      const k = 1 - Math.exp(-10 * dt);
      tether.begin();
      for (const e of map.values()) {
        if (!props.host) e.pos.lerp(e.target, k);
        e.mesh.position.copy(e.pos);
        const u = e.mesh.userData;
        if (e.type === 'crate') {
          u.beacon.visible = Math.sin(time * 6) > 0;
          e.mesh.rotation.y += dt * 0.15 * Math.min(1, e.v / 20);
          for (const p of players) if (p && !p.dead && p.pos.distanceTo(e.pos) < TETHER_RANGE) tether.add(p.pos, e.pos, time);
        } else if (e.type === 'node') {
          const done = e.v >= 1;
          const c = done ? [0.3, 2.2, 1.0] : [2.4 * (1 - e.v) + 0.3, 0.4 + 1.8 * e.v, 0.3];
          u.core.material.emissive.setRGB(c[0] * 0.5, c[1] * 0.5, c[2] * 0.5);
          u.ring.material.color.setRGB(c[0], c[1], c[2]);
          u.halo.material.color.setRGB(c[0], c[1], c[2]);
          u.ring.rotation.z += dt * (1 + e.v * 3);
          u.core.rotation.y += dt;
          u.ring.scale.setScalar(0.6 + 0.4 * Math.sin(time * 3) * (done ? 0 : 1) + 0.4);
        } else if (e.type === 'zone') {
          e.mesh.quaternion.copy(camera.quaternion);
        } else if (e.type === 'boss') {
          u.ring1.rotation.z += dt * 0.25;
          u.ring2.rotation.y += dt * 0.18;
          u.eye.scale.setScalar(1 + 0.1 * Math.sin(time * 3));
        }
      }
      tether.end();
    },
  };
  return props;
}
