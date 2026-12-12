import * as THREE from 'three';
import { glowTexture } from './fx.js';
import { panelTextures } from './gfx.js';

const AX_X = new THREE.Vector3(1, 0, 0);
const AX_Y = new THREE.Vector3(0, 1, 0);
const AX_Z = new THREE.Vector3(0, 0, 1);
const clamp = THREE.MathUtils.clamp;

let SHARED = null;
function shared() {
  if (SHARED) return SHARED;
  const tex = panelTextures('#d9dde4', 6, 5);
  for (const t of [tex.map, tex.bump, tex.rough]) t.repeat.set(5, 2);
  const dark = panelTextures('#4b525e', 5, 11);
  for (const t of [dark.map, dark.bump, dark.rough]) t.repeat.set(2, 2);
  SHARED = { tex, dark, glow: glowTexture(64) };
  return SHARED;
}

const PLUME_VERT = `varying float vT; varying vec3 vN; varying vec3 vV;
  void main(){ vT=uv.y; vN=normalize(normalMatrix*normal); vec4 mv=modelViewMatrix*vec4(position,1.); vV=normalize(-mv.xyz); gl_Position=projectionMatrix*mv; }`;
const PLUME_FRAG = `uniform float uTime, uLevel, uBoost; varying float vT; varying vec3 vN; varying vec3 vV;
  void main(){
    float edge=pow(clamp(abs(dot(normalize(vN+vec3(1e-5)),normalize(vV+vec3(1e-5)))),1e-4,1.0),1.3);
    float core=pow(clamp(1.0-vT,1e-4,1.0),1.7);
    float flick=0.82+0.18*sin(uTime*70.0+vT*22.0)+0.08*sin(uTime*131.0+vT*9.0);
    vec3 hot=mix(vec3(0.55,0.85,2.6),vec3(2.2,2.6,3.6),uBoost*0.7);
    vec3 cool=mix(vec3(0.08,0.22,1.1),vec3(0.3,0.5,1.6),uBoost);
    vec3 col=mix(hot,cool,smoothstep(0.0,0.75,vT))*core*edge*flick*uLevel*2.0;
    col=clamp(col,vec3(0.0),vec3(8.0));
    if(!(col.r>=0.0)||!(col.g>=0.0)||!(col.b>=0.0)) col=vec3(0.0);
    gl_FragColor=vec4(col,1.0);
  }`;

function buildModel(color) {
  const { tex, dark: darkTex, glow } = shared();
  const g = new THREE.Group();
  const accentCol = new THREE.Color(color).offsetHSL(0, -0.1, 0.18);

  // NOTE: deliberately plain MeshStandardMaterials (colour map only). Bump/roughness maps, clearcoat and
  // high metalness made the ship render pitch black on some real GPUs at certain angles (NaN normals /
  // reflections that depend entirely on the environment map). Diffuse light + a small emissive floor
  // guarantees the ship is always visible.
  const floor = 0x0b0f16;
  const paint = new THREE.MeshStandardMaterial({
    color, map: tex.map, roughness: 0.55, metalness: 0.12, envMapIntensity: 1.0, emissive: floor, emissiveIntensity: 1,
  });
  const graphite = new THREE.MeshStandardMaterial({
    color: 0xc2c8d4, map: darkTex.map, roughness: 0.6, metalness: 0.25, envMapIntensity: 1.0, emissive: floor, emissiveIntensity: 1,
  });
  const accent = new THREE.MeshStandardMaterial({ color: accentCol, roughness: 0.45, metalness: 0.2, envMapIntensity: 1.0, emissive: floor, emissiveIntensity: 1 });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x0a1018, roughness: 0.12, metalness: 0.1, envMapIntensity: 2.2, emissive: 0x0a3550, emissiveIntensity: 0.9,
  });
  const lightStrip = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 1.8, 3.0) });

  // Fuselage: smooth lathe profile (tail -> nose), axis later rotated to Z
  const prof = new THREE.SplineCurve([
    [0.0, -3.7], [0.5, -3.6], [0.86, -3.3], [1.0, -2.6], [1.08, -1.2], [1.1, 0.4], [1.0, 1.7], [0.78, 2.8], [0.48, 3.6], [0.2, 4.15], [0.03, 4.45],
  ].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(60);
  const fgeo = new THREE.LatheGeometry(prof, 40);
  fgeo.rotateX(-Math.PI / 2);
  fgeo.scale(1.12, 0.6, 1);
  const body = new THREE.Mesh(fgeo, paint);
  g.add(body);

  // Canopy
  const canopy = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), glass);
  canopy.scale.set(0.55, 0.36, 1.45);
  canopy.position.set(0, 0.42, -1.55);
  g.add(canopy);

  // Dorsal spine + tail fin
  const spine = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.3, 3.4), graphite);
  spine.position.set(0, 0.66, 1.4);
  g.add(spine);
  const finShape = new THREE.Shape();
  finShape.moveTo(0, 0); finShape.lineTo(2.0, 0); finShape.lineTo(2.0, 1.5); finShape.lineTo(0.9, 1.5); finShape.closePath();
  const fin = new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, { depth: 0.1, bevelEnabled: false }), paint);
  fin.rotation.y = -Math.PI / 2; fin.position.set(0.05, 0.55, 1.5);
  g.add(fin);
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.2, 5), graphite);
  mast.position.set(0, 2.4, 3.1);
  g.add(mast);

  // Swept wings
  const ws = new THREE.Shape();
  ws.moveTo(0.7, 1.6); ws.lineTo(4.4, -1.5); ws.lineTo(4.4, -2.5); ws.lineTo(0.7, -2.3); ws.closePath();
  const wgeo = new THREE.ExtrudeGeometry(ws, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.04, bevelSegments: 1 });
  wgeo.rotateX(-Math.PI / 2);
  for (const s of [-1, 1]) {
    const wing = new THREE.Mesh(wgeo, graphite);
    wing.scale.x = s; wing.position.set(0, -0.12, 0.2); wing.rotation.z = -s * 0.07;
    g.add(wing);
    // leading-edge accent stripe
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(3.7, 0.045, 0.22), accent);
    stripe.position.set(s * 2.6, 0.06, 0.18); stripe.rotation.y = s * 0.78;
    g.add(stripe);
    // weapon pod
    const pod = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 2.5, 12), graphite);
    pod.rotation.x = Math.PI / 2; pod.position.set(s * 1.55, -0.05, -1.25);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.9, 8), graphite);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(s * 1.55, -0.05, -2.75);
    g.add(pod, barrel);
    // nav light
    const nav = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), new THREE.MeshBasicMaterial({ color: s < 0 ? new THREE.Color(3.5, 0.25, 0.25) : new THREE.Color(0.25, 3.5, 0.5) }));
    nav.position.set(s * 4.4, -0.05, -1.9);
    g.add(nav);
    // light strip along the body
    const strip = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 2.6), lightStrip);
    strip.position.set(s * 0.88, 0.0, 0.8);
    g.add(strip);
  }

  // Engines
  const plumes = [], plumeMats = [], flares = [];
  const bellProf = new THREE.SplineCurve([[0.44, 0], [0.41, 0.35], [0.46, 0.7], [0.58, 1.0]].map(([r, y]) => new THREE.Vector2(r, y))).getPoints(14);
  for (const s of [-1, 1]) {
    const nac = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.5, 2.8, 20), graphite);
    nac.rotation.x = Math.PI / 2; nac.position.set(s * 0.72, -0.05, 2.6);
    const bgeo = new THREE.LatheGeometry(bellProf, 20); bgeo.rotateX(Math.PI / 2);
    const bell = new THREE.Mesh(bgeo, graphite);
    bell.position.set(s * 0.72, -0.05, 3.95);
    const disc = new THREE.Mesh(new THREE.CircleGeometry(0.42, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 2.8, 4.5) }));
    disc.position.set(s * 0.72, -0.05, 3.85);
    g.add(nac, bell, disc);

    const pgeo = new THREE.CylinderGeometry(0.03, 0.4, 1, 20, 1, true);
    pgeo.translate(0, 0.5, 0); pgeo.rotateX(Math.PI / 2);   // base at z=0, tip toward +z
    const pm = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uLevel: { value: 0 }, uBoost: { value: 0 } },
      vertexShader: PLUME_VERT, fragmentShader: PLUME_FRAG,
      transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide,
    });
    const plume = new THREE.Mesh(pgeo, pm);
    plume.position.set(s * 0.72, -0.05, 4.0);
    g.add(plume);
    plumes.push(plume); plumeMats.push(pm);
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, color: new THREE.Color(0.5, 1.2, 2.4), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true }));
    sp.position.set(s * 0.72, -0.05, 4.1);
    g.add(sp); flares.push(sp);
  }
  const engineLight = new THREE.PointLight(0x66aaff, 0, 70, 2);
  engineLight.position.set(0, 0, 5.2);
  g.add(engineLight);

  // Greebles
  const gb = new THREE.BoxGeometry(1, 1, 1);
  for (let i = 0; i < 22; i++) {
    const m = new THREE.Mesh(gb, i % 3 ? graphite : accent);
    m.scale.set(0.12 + Math.random() * 0.25, 0.05 + Math.random() * 0.1, 0.2 + Math.random() * 0.5);
    m.position.set((Math.random() - 0.5) * 0.7, 0.58 + 0.04, -0.4 + Math.random() * 3.6);
    if (Math.abs(m.position.x) < 0.25) m.position.x += 0.3 * Math.sign(m.position.x || 1);
    g.add(m);
  }

  g.userData = { plumes, plumeMats, flares, engineLight };
  return g;
}

export class Ship {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.radius = 3;
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.quat = new THREE.Quaternion();
    this.assist = true;
    this.sens = 1;
    this.invertY = false;
    this.onDamage = null;
    // role-driven tuning (see roles.js)
    this.role = 'none'; this.maxHull = 100; this.speedMul = 1; this.hitMul = 1; this.fuelMul = 1; this.dockMul = 1; this.radarMul = 1; this.towWeight = 1;
    this.color = '#3ba7ff';
    this.setColor(this.color);
    this.reset();
  }

  setColor(css) {
    this.color = css;
    if (this.model) this.group.remove(this.model);
    this.model = buildModel(new THREE.Color(css));
    this.group.add(this.model);
  }

  reset() {
    this.pos.set(0, 14, 170);
    this.vel.set(0, 0, 0);
    this.quat.identity();
    this.yawRate = this.pitchRate = this.rollRate = 0;
    this.hull = this.maxHull; this.fuel = 100; this.heat = 0;
    this.overheated = false;
    this.invuln = 2;
    this.dead = false;
    this.docked = false;
    this.thrustLevel = 0;
    this.boosting = false;
    this.group.visible = true;
    this.sync();
  }

  sync() {
    this.group.position.copy(this.pos);
    this.group.quaternion.copy(this.quat);
  }

  forward(out = new THREE.Vector3()) { return out.set(0, 0, -1).applyQuaternion(this.quat); }

  hit(dmg) {
    if (this.dead || this.invuln > 0 || dmg <= 0) return;
    dmg *= this.hitMul;
    this.hull = Math.max(0, this.hull - dmg);
    this.onDamage?.(dmg);
  }

  // Engine visuals; also used for remote ships and the menu showcase
  setPlume(level, boost, time) {
    const u = this.model.userData;
    const len = 0.7 + level * (boost ? 7.5 : 4.2);
    for (let i = 0; i < u.plumes.length; i++) {
      u.plumes[i].scale.set(1, 1, len);
      u.plumeMats[i].uniforms.uTime.value = time;
      u.plumeMats[i].uniforms.uLevel.value = 0.25 + level * 0.9;
      u.plumeMats[i].uniforms.uBoost.value = boost ? 1 : 0;
      u.flares[i].scale.setScalar(1.6 + level * 3.2 * (boost ? 1.4 : 1));
      u.flares[i].material.opacity = 0.4 + level * 0.6;
    }
    u.engineLight.intensity = level * (boost ? 1400 : 700);
  }

  update(dt, input, world) {
    const k = input.keys, q = this.quat;
    const key = (a, b) => !!(k[a] || k[b]);
    this.invuln = Math.max(0, this.invuln - dt);

    // --- rotation: mouse + keyboard (I/K pitch, J/L yaw, Q/E/U/O roll) ---
    const sens = 0.0024 * this.sens, inv = this.invertY ? -1 : 1;
    const kYaw = ((k.KeyJ ? 1 : 0) - (k.KeyL ? 1 : 0)) * 1.7;
    const kPitch = ((k.KeyI ? 1 : 0) - (k.KeyK ? 1 : 0)) * 1.4 * inv;
    const a = 1 - Math.exp(-14 * dt);
    this.yawRate += (clamp((-input.dx * sens) / dt, -3, 3) + kYaw - this.yawRate) * a;
    this.pitchRate += (clamp((-input.dy * sens * inv) / dt, -3, 3) + kPitch - this.pitchRate) * a;
    const rollT = ((key('KeyQ', 'KeyU') ? 1 : 0) - (key('KeyE', 'KeyO') ? 1 : 0)) * 1.8;
    this.rollRate += (rollT - this.rollRate) * (1 - Math.exp(-6 * dt));
    const dq = new THREE.Quaternion();
    q.multiply(dq.setFromAxisAngle(AX_Y, this.yawRate * dt));
    q.multiply(dq.setFromAxisAngle(AX_X, this.pitchRate * dt));
    q.multiply(dq.setFromAxisAngle(AX_Z, this.rollRate * dt));
    q.normalize();

    // --- thrust (WASD or arrow keys) ---
    const acc = new THREE.Vector3();
    let lx = 0, ly = 0, lz = 0;
    if (key('KeyW', 'ArrowUp')) lz -= 1;
    if (key('KeyS', 'ArrowDown')) lz += 0.5;
    if (key('KeyA', 'ArrowLeft')) lx -= 0.55;
    if (key('KeyD', 'ArrowRight')) lx += 0.55;
    if (k.Space) ly += 0.55;
    if (k.KeyC) ly -= 0.55;
    const canThrust = this.fuel > 0 && !this.dead;
    const boost = (k.ShiftLeft || k.ShiftRight) && lz < 0;
    this.boosting = canThrust && boost;
    let used = 0, level = 0;
    const has = lx || ly || lz;
    if (canThrust && has) {
      const mult = boost ? 2.4 : 1;
      acc.set(lx * 26, ly * 26, lz * 30 * mult).multiplyScalar(this.speedMul).applyQuaternion(q);
      used += Math.abs(lz) * (boost ? 5 : 1.6) + (Math.abs(lx) + Math.abs(ly)) * 0.8;
      level = Math.min(1, Math.abs(lz) * (boost ? 1.6 : 1) + 0.4 * (Math.abs(lx) + Math.abs(ly)));
    }
    let braking = false;
    if (k.KeyX && canThrust) {
      const sp = this.vel.length();
      if (sp > 0.3) {
        braking = true;
        acc.addScaledVector(this.vel, (-1 / sp) * Math.min(38, (sp / dt) * 0.5));
        used += 1.4;
        level = Math.max(level, 0.3);
      }
    }
    this.fuel = Math.max(0, this.fuel - used * this.fuelMul * dt);
    this.thrustLevel = level;

    // --- gravity ---
    const d = new THREE.Vector3();
    for (const b of world.bodies) {
      d.copy(b.pos).sub(this.pos);
      const r2 = d.lengthSq(), r = Math.sqrt(r2);
      const g = Math.min(40, b.gm / Math.max(r2, b.radius * b.radius));
      acc.addScaledVector(d, g / r);
    }
    this.vel.addScaledVector(acc, dt);

    // --- flight assist & speed governor ---
    if (this.assist && !has && !braking) this.vel.multiplyScalar(Math.exp(-0.35 * dt));
    let sp = this.vel.length();
    const cap = this.speedMul;
    if (sp > 130 * cap && !boost) { this.vel.multiplyScalar(Math.exp(-0.6 * dt)); sp = this.vel.length(); }
    if (sp > 260 * cap) this.vel.multiplyScalar((260 * cap) / sp);
    this.pos.addScaledVector(this.vel, dt);

    // --- collisions: planets, moon, station hub ---
    const n = new THREE.Vector3();
    for (const s of world.solids) {
      n.copy(this.pos).sub(s.pos);
      const dist = n.length(), min = s.radius + this.radius;
      if (dist < min) {
        n.divideScalar(dist);
        this.pos.copy(s.pos).addScaledVector(n, min);
        this.bounce(n, dt);
      }
    }
    const ai = world.hitAsteroid(this.pos, this.radius);
    if (ai >= 0) {
      const A = world.asteroids;
      n.set(this.pos.x - A.x[ai], this.pos.y - A.y[ai], this.pos.z - A.z[ai]);
      const dist = Math.max(0.001, n.length());
      n.divideScalar(dist);
      this.pos.set(A.x[ai], A.y[ai], A.z[ai]).addScaledVector(n, A.r[ai] * 0.9 + this.radius);
      this.bounce(n, dt);
    }

    // --- docking ---
    const st = world.station;
    this.docked = !this.dead && this.pos.distanceTo(st.pos) < st.dockRadius && this.vel.length() < 35;
    if (this.docked) {
      this.fuel = Math.min(100, this.fuel + 22 * this.dockMul * dt);
      this.hull = Math.min(this.maxHull, this.hull + 8 * this.dockMul * dt);
    }

    // --- weapon heat ---
    this.heat = Math.max(0, this.heat - (this.overheated ? 22 : 30) * dt);
    if (this.overheated && this.heat < 40) this.overheated = false;

    this.sync();
    this.setPlume(level * (0.88 + Math.random() * 0.24), boost && canThrust, world.time);
  }

  bounce(n, dt) {
    const vn = this.vel.dot(n);
    if (vn < 0) {
      const impact = -vn;
      this.vel.addScaledVector(n, -vn * 1.35);
      if (impact > 14) {
        this.hit((impact - 14) * 1.1);
        this.onImpact?.(impact);
      }
    }
    const vt = this.vel.clone().addScaledVector(n, -this.vel.dot(n));
    this.vel.addScaledVector(vt, -Math.min(1, 3 * dt));
  }
}
