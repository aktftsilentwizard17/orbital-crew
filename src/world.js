import * as THREE from 'three';
import { Lensflare, LensflareElement } from 'three/addons/Lensflare.js';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { glowTexture } from './fx.js';
import {
  bakeSky, makeStars, bakeMoon, bakeGasGiant, bakeOcean, oceanMaterial, halo, panelTextures, flareTextures,
} from './gfx.js';

const rand = (a, b) => a + Math.random() * (b - a);
// Deterministic PRNG: every player must see the same asteroid field in multiplayer.
function mulberry32(a) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const rng = mulberry32(20240607);
const srand = (a, b) => a + rng() * (b - a);

// ---- small JS value-noise for asteroid shapes ----
function h3(x, y, z) {
  const n = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return n - Math.floor(n);
}
function vn(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const xf = x - xi, yf = y - yi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf), w = zf * zf * (3 - 2 * zf);
  const l = (a, b, t) => a + (b - a) * t;
  return l(
    l(l(h3(xi, yi, zi), h3(xi + 1, yi, zi), u), l(h3(xi, yi + 1, zi), h3(xi + 1, yi + 1, zi), u), v),
    l(l(h3(xi, yi, zi + 1), h3(xi + 1, yi, zi + 1), u), l(h3(xi, yi + 1, zi + 1), h3(xi + 1, yi + 1, zi + 1), u), v),
    w
  );
}
function fbm3(x, y, z, o = 4) {
  let s = 0, a = 0.5;
  for (let i = 0; i < o; i++) { s += a * vn(x, y, z); x *= 2.03; y *= 2.03; z *= 2.03; a *= 0.5; }
  return s;
}

function makeRockGeometry(detail, seed) {
  let g = new THREE.IcosahedronGeometry(1, detail);
  g.deleteAttribute('uv'); g.deleteAttribute('normal');
  g = mergeVertices(g, 1e-4);
  const pos = g.attributes.position, n = pos.count;
  // a handful of impact craters per rock
  const craters = [];
  for (let i = 0; i < 7; i++) {
    const v = new THREE.Vector3(Math.sin(seed * 12.9 + i * 7.1), Math.sin(seed * 78.2 + i * 3.3), Math.sin(seed * 37.7 + i * 5.9)).normalize();
    craters.push({ v, r: 0.22 + 0.25 * Math.abs(Math.sin(seed + i * 2.1)) });
  }
  const col = new Float32Array(n * 3), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i).normalize();
    const o = seed * 7.3;
    let d = (fbm3(p.x * 1.3 + o, p.y * 1.3 + o, p.z * 1.3 + o, 4) - 0.5) * 0.8;
    d += (fbm3(p.x * 6 + o, p.y * 6 + o, p.z * 6 + o, 3) - 0.5) * 0.12;
    let dent = 0;
    for (const c of craters) {
      const dd = p.distanceTo(c.v) / c.r;
      if (dd < 1) dent -= (1 - dd * dd) * 0.22;
      else if (dd < 1.25) dent += Math.exp(-Math.pow((dd - 1.05) * 8, 2)) * 0.05;
    }
    const r = 1 + d + dent;
    pos.setXYZ(i, p.x * r, p.y * r, p.z * r);
    const shade = Math.min(1, Math.max(0.25, 0.62 + (d + dent) * 1.6)) * (0.8 + 0.4 * fbm3(p.x * 14, p.y * 14, p.z * 14, 2));
    col[i * 3] = shade; col[i * 3 + 1] = shade * 0.97; col[i * 3 + 2] = shade * 0.94;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function ringTexture() {
  const w = 1024, c = document.createElement('canvas');
  c.width = w; c.height = 2;
  const g = c.getContext('2d');
  let s = 7;
  const rnd = () => ((s = (s * 9301 + 49297) % 233280) / 233280);
  for (let x = 0; x < w; x++) {
    const t = x / w;
    let a = 0.55 + 0.35 * Math.sin(t * 60) * Math.sin(t * 17 + 1) + (rnd() - 0.5) * 0.35;
    a *= Math.min(1, t * 10, (1 - t) * 10);
    if (t > 0.48 && t < 0.54) a *= 0.08;   // Cassini-style gap
    if (t > 0.78 && t < 0.8) a *= 0.2;
    a = Math.max(0, Math.min(1, a));
    const tone = 0.78 + rnd() * 0.22;
    g.fillStyle = `rgba(${Math.floor(222 * tone)},${Math.floor(196 * tone)},${Math.floor(156 * tone)},${a})`;
    g.fillRect(x, 0, 1, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

function solarTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.fillStyle = '#12306b'; g.fillRect(0, 0, 256, 256);
  g.strokeStyle = 'rgba(160,200,255,0.55)'; g.lineWidth = 1.5;
  for (let i = 0; i <= 8; i++) { g.beginPath(); g.moveTo(i * 32, 0); g.lineTo(i * 32, 256); g.stroke(); g.beginPath(); g.moveTo(0, i * 32); g.lineTo(256, i * 32); g.stroke(); }
  g.strokeStyle = 'rgba(255,255,255,0.12)';
  for (let i = 0; i < 256; i += 8) { g.beginPath(); g.moveTo(i, 0); g.lineTo(i, 256); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------------------------------------------------------------------------
export function createWorld(scene, renderer) {
  const world = { events: {}, time: 0 };

  // ---- sun, sky, reflections ----
  const sunDir = new THREE.Vector3(0.4, 0.3, 0.5).normalize();
  world.sunDir = sunDir;
  const sun = new THREE.DirectionalLight(0xfff1de, 4.2);
  sun.position.copy(sunDir).multiplyScalar(1000);
  scene.add(sun);
  scene.add(new THREE.HemisphereLight(0x5d6fa8, 0x14141c, 0.18));

  const skyTex = bakeSky(renderer, sunDir);
  scene.background = skyTex;
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromCubemap(skyTex).texture;
  scene.environmentIntensity = 0.55;
  pmrem.dispose();

  // Stars + lens flare follow the camera (they live "at infinity")
  const sky = new THREE.Group();
  scene.add(sky);
  world.sky = sky;
  sky.add(makeStars());
  const ft = flareTextures();
  const lens = new Lensflare();
  lens.addElement(new LensflareElement(ft.glow, 700, 0, new THREE.Color(1, 0.86, 0.62)));
  lens.addElement(new LensflareElement(ft.ring, 110, 0.35, new THREE.Color(0.5, 0.7, 1)));
  lens.addElement(new LensflareElement(ft.hex, 70, 0.55, new THREE.Color(1, 0.7, 0.4)));
  lens.addElement(new LensflareElement(ft.hex, 130, 0.75, new THREE.Color(0.6, 0.8, 1)));
  lens.addElement(new LensflareElement(ft.ring, 200, 1.0, new THREE.Color(1, 0.6, 0.35)));
  lens.position.copy(sunDir).multiplyScalar(17000);
  sky.add(lens);

  // Dust motes for a sense of speed
  const dustN = 800, dp = new Float32Array(dustN * 3);
  for (let i = 0; i < dp.length; i++) dp[i] = rand(-220, 220);
  const dg = new THREE.BufferGeometry();
  dg.setAttribute('position', new THREE.BufferAttribute(dp, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ size: 0.35, color: 0xaebfd8, transparent: true, opacity: 0.55, depthWrite: false }));
  dust.frustumCulled = false;
  scene.add(dust);

  // ---- planets ----
  const bodies = [];
  const spinners = [];
  const addBody = (id, name, pos, radius, gm, mesh, extra = {}) => {
    bodies.push({ id, name, pos, radius, gm, mesh, ...extra });
  };

  // Moon
  {
    const t = bakeMoon(renderer);
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(45, 128, 96),
      new THREE.MeshStandardMaterial({ map: t.map, bumpMap: t.height, bumpScale: 3.2, roughness: 0.97, metalness: 0, envMapIntensity: 0.4 })
    );
    mesh.position.set(520, 40, -320);
    scene.add(mesh);
    spinners.push([mesh, 0.01]);
    addBody('moon', "Kepler's Folly", mesh.position, 45, 45 * 45 * 7, mesh);
  }

  // Aurelia: living ocean world
  {
    const t = bakeOcean(renderer);
    const R = 85, group = new THREE.Group();
    group.position.set(330, -40, -760);
    group.rotation.z = 0.35;
    const surf = new THREE.Mesh(new THREE.SphereGeometry(R, 128, 96), oceanMaterial(t, sunDir));
    group.add(surf);
    const clouds = new THREE.Mesh(
      new THREE.SphereGeometry(R * 1.012, 96, 72),
      new THREE.MeshStandardMaterial({ color: 0xffffff, alphaMap: t.clouds, transparent: true, depthWrite: false, roughness: 1, envMapIntensity: 0.2 })
    );
    group.add(clouds);
    group.add(halo(R, 1.12, [0.28, 0.55, 1.0], sunDir, 1.5, 1.8));
    scene.add(group);
    spinners.push([surf, 0.015], [clouds, 0.02]);
    addBody('ocean', 'Aurelia', group.position, R, R * R * 6.5, surf);
  }

  // Goliath: gas giant with rings
  let giantGroup;
  {
    const R = 170;
    giantGroup = new THREE.Group();
    giantGroup.position.set(-800, 100, -1100);
    giantGroup.rotation.set(0.28, 0, 0.18);
    const planet = new THREE.Mesh(
      new THREE.SphereGeometry(R, 128, 96),
      new THREE.MeshStandardMaterial({ map: bakeGasGiant(renderer), roughness: 0.92, metalness: 0, envMapIntensity: 0.3 })
    );
    giantGroup.add(planet);
    giantGroup.add(halo(R, 1.07, [0.95, 0.62, 0.32], sunDir, 1.1, 1.7));
    const inner = 235, outer = 345;
    const geo = new THREE.RingGeometry(inner, outer, 192, 1);
    const p = geo.attributes.position, uv = geo.attributes.uv, v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i); uv.setXY(i, (v.length() - inner) / (outer - inner), 0.5); }
    const ring = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: ringTexture(), transparent: true, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9, envMapIntensity: 0.2 }));
    ring.rotation.x = Math.PI / 2;
    giantGroup.add(ring);
    scene.add(giantGroup);
    spinners.push([planet, 0.03]);
    addBody('giant', 'Goliath', giantGroup.position, R, R * R * 9, planet, { group: giantGroup });
  }
  world.bodies = bodies;
  const bodyById = (id) => bodies.find((b) => b.id === id);
  world.body = bodyById;
  const giant = bodyById('giant');
  // Points in Goliath's ring plane (so the belt, rings and missions line up)
  world.giantPoint = (radius, angle, y = 0, out = new THREE.Vector3()) =>
    out.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius).applyQuaternion(giantGroup.quaternion).add(giantGroup.position);
  world.giantAngleToward = (target) => {
    const l = target.clone().sub(giantGroup.position).applyQuaternion(giantGroup.quaternion.clone().invert());
    return Math.atan2(l.z, l.x);
  };

  // ---- station ----
  const stationGroup = new THREE.Group();
  const hullTex = panelTextures('#aab3c0', 6, 3);
  const hullMat = new THREE.MeshStandardMaterial({ map: hullTex.map, bumpMap: hullTex.bump, bumpScale: 1.6, roughnessMap: hullTex.rough, metalness: 0.75, roughness: 1, envMapIntensity: 1.0 });
  for (const t of [hullTex.map, hullTex.bump, hullTex.rough]) t.repeat.set(4, 3);
  const darkTex = panelTextures('#3a4150', 8, 9);
  for (const t of [darkTex.map, darkTex.bump, darkTex.rough]) t.repeat.set(24, 2);
  const darkMat = new THREE.MeshStandardMaterial({ map: darkTex.map, bumpMap: darkTex.bump, bumpScale: 1.2, roughnessMap: darkTex.rough, metalness: 0.8, roughness: 1, envMapIntensity: 1.0 });
  const solarT = solarTexture(); solarT.repeat.set(4, 2);
  const solarMat = new THREE.MeshStandardMaterial({ map: solarT, metalness: 0.9, roughness: 0.22, emissive: 0x0a2250, emissiveIntensity: 0.6, envMapIntensity: 1.4 });

  const hub = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 6.5, 40, 32), hullMat);
  stationGroup.add(hub);
  for (const s of [-1, 1]) {
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(3.2, 6.5, 6, 24), darkMat);
    cap.position.y = s * 23; if (s < 0) cap.rotation.x = Math.PI;
    const port = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 3, 20), hullMat);
    port.position.y = s * 27.5;
    stationGroup.add(cap, port);
  }
  const ringGroup = new THREE.Group();
  const ringMesh = new THREE.Mesh(new THREE.TorusGeometry(28, 2.6, 20, 96), darkMat);
  ringMesh.rotation.x = Math.PI / 2;
  ringGroup.add(ringMesh);
  for (let i = 0; i < 4; i++) {
    const pivot = new THREE.Group();
    pivot.rotation.y = (i * Math.PI) / 2;
    const spoke = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 22, 10), hullMat);
    spoke.rotation.z = Math.PI / 2; spoke.position.x = 15;
    pivot.add(spoke);
    ringGroup.add(pivot);
  }
  const winMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.6, 2.0, 1.0) });
  const winGeo = new THREE.BoxGeometry(1.5, 0.45, 0.8);
  const wins = new THREE.InstancedMesh(winGeo, winMat, 36);
  const mm = new THREE.Matrix4(), qq = new THREE.Quaternion(), vv = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  for (let i = 0; i < 36; i++) {
    const a = (i / 36) * Math.PI * 2;
    qq.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2 - a);
    vv.set(Math.cos(a) * 30.6, 0.9, Math.sin(a) * 30.6);
    wins.setMatrixAt(i, mm.compose(vv, qq, one));
  }
  ringGroup.add(wins);
  // habitat pods on the ring
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + 0.3;
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 2.2, 6, 14), hullMat);
    pod.rotation.x = Math.PI / 2; pod.rotation.z = -a;
    pod.position.set(Math.cos(a) * 28, 3.4, Math.sin(a) * 28);
    pod.rotation.set(0, -a, 0); pod.rotateX(Math.PI / 2);
    ringGroup.add(pod);
  }
  stationGroup.add(ringGroup);
  for (const s of [-1, 1]) {
    const truss = new THREE.Mesh(new THREE.BoxGeometry(1.2, 14, 1.2), darkMat);
    truss.position.y = s * 33;
    stationGroup.add(truss);
    for (const side of [-1, 1]) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(24, 0.3, 10), solarMat);
      panel.position.set(side * 13.5, s * 36, 0);
      stationGroup.add(panel);
    }
  }
  const dish = new THREE.Mesh(new THREE.SphereGeometry(3.4, 20, 10, 0, Math.PI * 2, 0, 1.0), hullMat);
  dish.position.set(0, 25, 0); dish.rotation.x = -0.5;
  stationGroup.add(dish);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 9, 6), darkMat);
  mast.position.y = 30;
  stationGroup.add(mast);
  const navR = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.25, 0.25) });
  const navG = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 3, 0.4) });
  const navW = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 4, 4) });
  const lamp = (mat, x, y, z, r = 0.7) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 10, 8), mat); m.position.set(x, y, z); stationGroup.add(m); return m; };
  const lampR = lamp(navR, 0, 35, 0), lampG1 = lamp(navG, 25, 0, 0, 0.5), lampW = lamp(navW, 0, -33, 0, 0.5);
  void lampG1; void lampR;
  scene.add(stationGroup);
  world.station = { pos: stationGroup.position, group: stationGroup, hull: 100, dockRadius: 90, hubRadius: 12 };
  world.solids = [...bodies.map((b) => ({ pos: b.pos, radius: b.radius })), { pos: world.station.pos, radius: world.station.hubRadius }];

  // ---- asteroids (two levels of detail, non-uniform scale per rock) ----
  const N = 480;
  const A = {
    n: N, x: new Float32Array(N), y: new Float32Array(N), z: new Float32Array(N), r: new Float32Array(N),
    sx: new Float32Array(N), sy: new Float32Array(N), sz: new Float32Array(N),
    hp: new Float32Array(N), maxHp: new Float32Array(N), alive: new Uint8Array(N),
    spin: new Float32Array(N), phase: new Float32Array(N), axis: [],
  };
  for (let i = 0; i < N; i++) {
    if (i < N - 90) {
      const th = rng() * Math.PI * 2, rho = srand(450, 690);
      const p = world.giantPoint(rho, th, srand(-45, 45) + Math.sin(th * 2) * 20);
      A.x[i] = p.x; A.y[i] = p.y; A.z[i] = p.z;
    } else {
      let p;
      do { p = new THREE.Vector3(srand(-1, 1), srand(-0.3, 0.3), srand(-1, 1)).multiplyScalar(750); }
      while (p.length() < 220 || p.distanceTo(bodyById('moon').pos) < 120 || p.distanceTo(bodyById('ocean').pos) < 140);
      A.x[i] = p.x; A.y[i] = p.y; A.z[i] = p.z;
    }
    A.r[i] = 2 + Math.pow(rng(), 2.4) * 9;
    A.sx[i] = srand(0.78, 1.25); A.sy[i] = srand(0.7, 1.15); A.sz[i] = srand(0.78, 1.25);
    A.maxHp[i] = Math.max(1, Math.ceil(A.r[i] / 2.2));
    A.hp[i] = A.maxHp[i];
    A.alive[i] = 1;
    A.spin[i] = srand(0.04, 0.4);
    A.phase[i] = srand(0, 6.28);
    A.axis.push(new THREE.Vector3(srand(-1, 1), srand(-1, 1), srand(-1, 1)).normalize());
  }
  const rockMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0.05, envMapIntensity: 0.6 });
  const mkInst = (g) => {
    const m = new THREE.InstancedMesh(g, rockMat, N);
    m.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < N; i++) { c.setHSL(rand(0.04, 0.1), rand(0.06, 0.3), rand(0.55, 0.85)); m.setColorAt(i, c); }
    scene.add(m);
    return m;
  };
  const nearInst = mkInst(makeRockGeometry(4, 1.7));
  const farInst = mkInst(makeRockGeometry(2, 4.2));
  world.asteroids = A;

  const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _zero = new THREE.Vector3(0, 0, 0), _id = new THREE.Quaternion();
  const camP = new THREE.Vector3(1e9, 1e9, 1e9);
  function writeAsteroid(i, t) {
    const dx = A.x[i] - camP.x, dy = A.y[i] - camP.y, dz = A.z[i] - camP.z;
    const d2 = dx * dx + dy * dy + dz * dz;
    const near = d2 < 520 * 520;
    _q.setFromAxisAngle(A.axis[i], A.spin[i] * t + A.phase[i]);
    _p.set(A.x[i], A.y[i], A.z[i]);
    _s.set(A.r[i] * A.sx[i], A.r[i] * A.sy[i], A.r[i] * A.sz[i]);
    _m.compose(_p, _q, _s);
    (near ? nearInst : farInst).setMatrixAt(i, _m);
    _m.compose(_p, _id, _zero);
    (near ? farInst : nearInst).setMatrixAt(i, _m);
  }
  function killAsteroidMatrix(i) {
    _m.compose(_p.set(A.x[i], A.y[i], A.z[i]), _id, _zero);
    nearInst.setMatrixAt(i, _m); farInst.setMatrixAt(i, _m);
  }
  for (let i = 0; i < N; i++) writeAsteroid(i, 0);

  world.hitAsteroid = (p, radius) => {
    for (let i = 0; i < N; i++) {
      if (!A.alive[i]) continue;
      const dx = A.x[i] - p.x, dy = A.y[i] - p.y, dz = A.z[i] - p.z;
      const rr = A.r[i] * 0.9 + radius;
      if (dx * dx + dy * dy + dz * dz < rr * rr) return i;
    }
    return -1;
  };
  // returns true when destroyed. `quiet` = remote-driven (no ore / events fired here)
  world.damageAsteroid = (i, dmg, opts = {}) => {
    if (!A.alive[i]) return false;
    A.hp[i] -= dmg;
    if (A.hp[i] > 0) return false;
    world.destroyAsteroid(i, opts);
    return true;
  };
  world.destroyAsteroid = (i, { spawnOre = true } = {}) => {
    if (!A.alive[i]) return;
    A.alive[i] = 0;
    killAsteroidMatrix(i);
    nearInst.instanceMatrix.needsUpdate = farInst.instanceMatrix.needsUpdate = true;
    _p.set(A.x[i], A.y[i], A.z[i]);
    world.events.onAsteroidDestroyed?.(_p.clone(), A.r[i], i);
    if (spawnOre) {
      const n = 1 + (A.r[i] > 6 ? 1 : 0) + (A.r[i] > 9 ? 1 : 0);
      for (let k = 0; k < n; k++) world.spawnOre(_p);
    }
  };

  // ---- ore ----
  const oreGeo = new THREE.OctahedronGeometry(1, 0);
  const oreMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 2.6, 1.5) });
  const ores = [];
  for (let i = 0; i < 48; i++) {
    const mesh = new THREE.Mesh(oreGeo, oreMat);
    mesh.visible = false;
    scene.add(mesh);
    ores.push({ mesh, vel: new THREE.Vector3(), alive: false, age: 0 });
  }
  world.ores = ores;
  world.spawnOre = (p) => {
    const o = ores.find((x) => !x.alive);
    if (!o) return;
    o.alive = true; o.age = 0; o.mesh.visible = true;
    o.mesh.position.copy(p).add(_s.set(rand(-2, 2), rand(-2, 2), rand(-2, 2)));
    o.vel.set(rand(-8, 8), rand(-8, 8), rand(-8, 8));
  };

  world.reset = () => {
    for (let i = 0; i < N; i++) { A.alive[i] = 1; A.hp[i] = A.maxHp[i]; writeAsteroid(i, world.time); }
    nearInst.instanceMatrix.needsUpdate = farInst.instanceMatrix.needsUpdate = true;
    for (const o of ores) { o.alive = false; o.mesh.visible = false; }
    world.station.hull = 100;
  };

  // ---- per-frame ----
  const _d = new THREE.Vector3();
  world.update = (dt, ship, camPos) => {
    world.time += dt;
    const t = world.time;
    sky.position.copy(camPos);
    camP.copy(camPos);
    for (const [m, s] of spinners) m.rotation.y += dt * s;
    ringGroup.rotation.y += dt * 0.1;
    const blink = Math.sin(t * 2.2) > 0.82 ? 1 : 0.08;
    navR.color.setRGB(3 * (Math.sin(t * 3) > 0.5 ? 1 : 0.1), 0.25, 0.25);
    navW.color.setScalar(4 * blink);

    for (let i = 0; i < N; i++) {
      if (!A.alive[i]) continue;
      const dx = A.x[i] - camPos.x, dz = A.z[i] - camPos.z;
      if (dx * dx + dz * dz < 1700 * 1700) writeAsteroid(i, t);
    }
    nearInst.instanceMatrix.needsUpdate = farInst.instanceMatrix.needsUpdate = true;

    const cx = camPos.x, cy = camPos.y, cz = camPos.z;
    for (let i = 0; i < dustN; i++) {
      const k = i * 3;
      dp[k] = cx + ((((dp[k] - cx + 220) % 440) + 440) % 440) - 220;
      dp[k + 1] = cy + ((((dp[k + 1] - cy + 220) % 440) + 440) % 440) - 220;
      dp[k + 2] = cz + ((((dp[k + 2] - cz + 220) % 440) + 440) % 440) - 220;
    }
    dg.attributes.position.needsUpdate = true;

    for (const o of ores) {
      if (!o.alive) continue;
      o.age += dt;
      o.mesh.rotation.x += dt * 2; o.mesh.rotation.y += dt * 3;
      o.mesh.scale.setScalar(1.1 + Math.sin(o.age * 6) * 0.15);
      if (ship && !ship.dead) {
        _d.copy(ship.pos).sub(o.mesh.position);
        const dist = _d.length();
        if (dist < 55 * (world.oreMagnet || 1)) o.vel.lerp(_d.multiplyScalar(70 / Math.max(dist, 1)), 1 - Math.exp(-4 * dt));
        else o.vel.multiplyScalar(Math.exp(-1.2 * dt));
        if (dist < 6) {
          o.alive = false; o.mesh.visible = false;
          world.events.onOrePicked?.();
          for (let n = 0; n < (world.oreYield || 1); n++) world.events.onOre?.();
          continue;
        }
      }
      o.mesh.position.addScaledVector(o.vel, dt);
      if (o.age > 180) { o.alive = false; o.mesh.visible = false; }
    }
  };

  void glowTexture;
  return world;
}
