import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

import { AudioEngine } from './audio.js';
import { Particles } from './fx.js';
import { createWorld } from './world.js';
import { Ship } from './ship.js';
import { Combat } from './combat.js';
import { createHUD } from './hud.js';
import { createUI } from './ui.js';
import { createCinematicPass } from './post.js';
import { MISSIONS } from './missions.js';
import { ROLES, roleOf, cleanRole, applyRole, BeamPool } from './roles.js';
import { createProps } from './props.js';
import { createStats } from './stats.js';
import { createPebble } from './pebble.js';
import { createShare } from './share.js';
import { initMultiplayer } from './multiplayer.js';
import { run as runSelfTest } from './selftest.js';

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const AUTOSTART = params.get('autostart');     // ?autostart=cargo  (skips menu, no pointer lock)
const DEBUG = params.has('debug');
const NOFX = params.has('nofx');
const SELFTEST = params.has('selftest');
let frames = 0, dbg = null;

// ---------- profile / settings ----------
const profile = {
  callsign: localStorage.getItem('oc_callsign') || 'Rookie',
  color: localStorage.getItem('oc_color') || '#3ba7ff',
  role: cleanRole(localStorage.getItem('oc_role')),
  volume: Number(localStorage.getItem('oc_volume') ?? 60),
  sens: Number(localStorage.getItem('oc_sens') ?? 1),
  invertY: localStorage.getItem('oc_invert') === '1',
  fx: localStorage.getItem('oc_fx') !== '0',
  scale: Number(localStorage.getItem('oc_scale') ?? 1),
};

// ---------- renderer / scene ----------
const canvas = $('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const pixelRatio = () => Math.min(window.devicePixelRatio, 2) * profile.scale;
renderer.setPixelRatio(pixelRatio());
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.5, 60000);

const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: 4 });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.7, 0.7, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const cin = createCinematicPass();
composer.addPass(cin);

function applySettings() {
  renderer.setPixelRatio(pixelRatio());
  composer.setPixelRatio(pixelRatio());
  composer.setSize(innerWidth, innerHeight);
  bloom.enabled = profile.fx;
  cin.enabled = profile.fx;
  audio.volume = profile.volume / 100;
  audio.setVolume(audio.volume);
  ship.sens = profile.sens;
  ship.invertY = profile.invertY;
}
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  composer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

// ---------- game objects ----------
const audio = new AudioEngine();
const fx = new Particles(scene);
const world = createWorld(scene, renderer);
const ship = new Ship(scene);
const combat = new Combat({ scene, fx, audio, world, ship });
const hud = createHUD();
const props = createProps(scene);
const stats = createStats();
const beams = new BeamPool(scene, [0.3, 3.0, 1.2], 0.28, 6);
let pebbleTension = () => tension;
const pebble = createPebble({ say: (w, t) => { hud.radio(w, t); audio.radio?.(); }, tension: () => pebbleTension() });
ship.setColor(profile.color);

// ---------- state ----------
let state = 'menu'; // menu | playing | paused | ended | debugcam
let mission = null, missionMeta = null;
let waypoint = null, waypointLabel = '';
let tension = 0;
let deadTimer = 0;
let boostK = 0, dmgK = 0;
const input = { dx: 0, dy: 0, fire: false, keys: {} };

const mstate = { title: '', obj: '', sub: '' };   // mirrored to crewmates by the host
const ctx = {
  scene, camera, ship, world, combat, audio, fx, hud,
  time: 0,
  get callsign() { return profile.callsign; },
  props, pebble,
  crewSize() { return window.__crewSize ? window.__crewSize() : 1; },
  repairWork(p, amt) { if (p === ship) stats.add('nodes', amt); else if (p.netId) window.__creditRepair?.(p.netId, amt); },
  players() { return window.__players ? window.__players() : [ship]; },
  say(who, text) { hud.radio(who, text); audio.radio?.(); window.__onSay?.(who, text); },
  objective(title, obj, sub = '') { mstate.title = title; mstate.obj = obj; mstate.sub = sub; hud.setMission(title, obj, sub); },
  sub(text) { mstate.sub = text; hud.setSub(text); },
  waypoint(pos, label) { waypoint = pos; waypointLabel = label; },
  setTension(t) { tension = t; },
  win(info) { endMission(true, info); },
  lose(reason) { endMission(false, { reason }); },
};

// ---------- events ----------
ship.onDamage = (amt) => {
  stats.add('taken', amt);
  if (ship.hull < ship.maxHull * 0.3 && ship.hull > 0) pebble.note('lowHull');
  hud.flash();
  dmgK = Math.min(1, dmgK + 0.4 + amt * 0.02);
  audio.impact(amt);
  fx.burst(ship.pos, 14, 18, 0.6, [3, 1.1, 0.4], ship.vel);
  mission?.onDamage?.(amt);
};
world.events.onOrePicked = () => stats.add('ore');
combat.events.onRockBroken = () => { stats.add('rocks'); if (stats.me.rocks % 8 === 3) pebble.note('rocks'); };
combat.events.onDroneStruck = () => { stats.add('hits'); pebble.note('firstKill', { once: true }); };
world.events.onAsteroidDestroyed = (p, r) => {
  fx.burst(p, Math.min(120, 30 + r * 8), 14 + r * 2, 1.2, [1.6, 1.2, 0.8]);
  audio.explosion(Math.min(1.2, 0.3 + r / 8));
};

// ---------- menus ----------
const rankOf = (s) => (s >= 900 ? 'S' : s >= 700 ? 'A' : s >= 450 ? 'B' : 'C');

let lastResult = {};
function captureShot() {
  if (NOFX) renderer.render(scene, camera); else composer.render();
  const c = document.createElement('canvas'); c.width = canvas.width; c.height = canvas.height;
  c.getContext('2d').drawImage(canvas, 0, 0);
  return c;
}
const share = createShare({ capture: captureShot, getProfile: () => profile });
window.__share = (o) => share.open(o);

const ui = createUI({
  missions: MISSIONS, profile, ship,
  cb: {
    start: (meta) => startMission(meta),
    resume: () => resume(),
    quit: () => quitToMenu(),
    again: () => { if (window.__mpActive?.()) window.__mpLobby?.(); else startMission(missionMeta); },
    settings: () => applySettings(),
    friends: () => window.__openLobby?.(),
    share: (withResult) => share.open(withResult ? lastResult : {}),
    profileChanged: () => window.__profileChanged?.(),
  },
});

function lockPointer() {
  if (AUTOSTART || SELFTEST) return;
  try { const p = canvas.requestPointerLock(); p?.catch?.(() => {}); } catch { /* ignore */ }
}

// In multiplayer each player gets their own spawn slot beside the station.
function placeSpawn() {
  const i = window.__mpIndex?.();
  if (typeof i === 'number') { ship.pos.x += (i - 1.5) * 22; ship.sync(); }
}

function startMission(meta, opts = {}) {
  audio.start();
  applySettings();
  if (mission) mission.dispose?.();
  combat.clear();
  props.clear(); props.host = !opts.client;
  stats.reset(); pebble.reset();
  world.reset();
  world.events.onOre = null;
  applyRole(profile.role, { ship, combat, world });
  audio.setMood(meta.mood || 'default');
  hud.setRole(roleOf(profile.role).hint);
  ship.reset();
  placeSpawn();
  ship.assist = true;
  ctx.time = 0; tension = 0; waypoint = null; deadTimer = 0;
  input.keys = {}; input.fire = false;
  hud.clearRadio();
  missionMeta = meta;
  if (opts.client) {
    // a crewmate (not the host): the host runs the mission and mirrors its state to us
    mission = null;
    ctx.objective(meta.title.toUpperCase(), 'Waiting for the host...', '');
  } else {
    mission = meta.create(ctx);
    mission.init();
  }
  window.__onMissionStart?.(meta, opts);
  state = 'playing';
  ui.hide();
  hud.show();
  ui.flashHelp();
  lockPointer();
}

function resume() {
  audio.start();
  state = 'playing';
  ui.hide();
  hud.show();
  lockPointer();
}

function quitToMenu() {
  if (mission) mission.dispose?.();
  mission = null; tension = 0;
  combat.clear(); props.clear(); beams.begin(); beams.end();
  audio.setMood('chill');
  hud.hide();
  state = 'menu';
  window.__onQuit?.();
  ui.open('home');
}

function endMission(success, info) {
  if (state !== 'playing') return;
  state = 'ended';
  mission?.dispose?.();
  mission = null;
  tension = 0;
  document.exitPointerLock?.();
  hud.hide();
  $('help').classList.add('hidden');
  let lines = [], rank = 'C';
  if (success) {
    audio.complete();
    const key = 'oc_best_' + missionMeta.id;
    const prev = Number(localStorage.getItem(key) || 0);
    if (info.score > prev) localStorage.setItem(key, info.score);
    rank = rankOf(info.score);
    lines = [`Score ${info.score}${info.score > prev ? '  (new best!)' : ''}`, ...info.lines.filter((l) => !l.startsWith('Rank'))];
  } else {
    audio.fail();
    lines = [info.reason];
  }
  lastResult = success ? { score: info.score, rank, title: missionMeta.title, role: profile.role } : {};
  ui.showResult({ success, title: success ? 'MISSION COMPLETE' : 'MISSION FAILED', rank, lines, awards: stats.awards(profile.callsign) });
  props.clear(); beams.begin(); beams.end();
  window.__onMissionEnd?.(success, info);
  setTimeout(() => { if (state === 'ended') ui.setAwards(stats.awards(profile.callsign)); }, 1800);
}

document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement !== canvas && state === 'playing' && !AUTOSTART && !SELFTEST) pause();
});
function pause() {
  state = 'paused';
  hud.hide();
  input.keys = {}; input.fire = false;
  ui.open('paused');
}

// ---------- input ----------
addEventListener('keydown', (e) => {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
  input.keys[e.code] = true;
  if (['Space', 'Tab', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (state !== 'playing' && state !== 'paused') return;
  if (e.repeat) return;
  if (e.code === 'KeyZ') ship.assist = !ship.assist;
  if (e.code === 'KeyM') audio.toggleMute();
  if (e.code === 'KeyH' && state === 'playing') ui.toggleHelp();
  if (e.code === 'Escape' && (AUTOSTART || SELFTEST) && state === 'playing') pause();
});
addEventListener('keyup', (e) => { input.keys[e.code] = false; });
addEventListener('blur', () => { input.keys = {}; input.fire = false; });
addEventListener('mousemove', (e) => {
  if (document.pointerLockElement === canvas && !window.__chatOpen) { input.dx += e.movementX; input.dy += e.movementY; }
});
addEventListener('mousedown', (e) => { if (e.button === 0 && state === 'playing') input.fire = true; });
addEventListener('mouseup', (e) => { if (e.button === 0) input.fire = false; });

// ---------- per-frame ----------
const clock = new THREE.Clock();
const camOffset = new THREE.Vector3();
let fov = 70, idleT = 0;

const _ap = new THREE.Vector3();
function radarPoints() {
  const pts = [{ pos: world.station.pos, color: '#ffffff', square: true, size: 7 }];
  for (const b of world.bodies) pts.push({ pos: b.pos, color: '#4a86ff', size: b.id === 'giant' ? 11 : 7 });
  for (const d of combat.drones) if (d.alive) pts.push({ pos: d.pos, color: '#ff4a5a', size: 6 });
  for (const o of world.ores) if (o.alive) pts.push({ pos: o.mesh.position, color: '#5dffb0', size: 4 });
  for (const e of props.map.values()) pts.push({ pos: e.pos, color: e.type === 'node' ? (e.v >= 1 ? '#5dffb0' : '#ff7a4a') : e.type === 'boss' ? '#ff3a4a' : '#ffb347', size: e.type === 'boss' ? 10 : 6, square: true });
  if (ship.radarMul > 1) {
    const A = world.asteroids, rr = 1100 * ship.radarMul;
    let n = 0;
    for (let i = 0; i < A.n && n < 140; i++) {
      if (!A.alive[i] || A.r[i] < 4) continue;
      const dx = A.x[i] - ship.pos.x, dy = A.y[i] - ship.pos.y, dz = A.z[i] - ship.pos.z;
      if (dx * dx + dy * dy + dz * dz < rr * rr) { pts.push({ pos: _ap.set(A.x[i], A.y[i], A.z[i]).clone(), color: '#9a9a8a', size: 2.5 }); n++; }
    }
  }
  for (const p of window.__radarExtra?.() ?? []) pts.push(p);
  if (waypoint) pts.push({ pos: waypoint, color: '#ffb347', size: 7, square: true });
  return pts;
}

let wasDocked = false, repairAcc = 0;
// Engineer repair beam: hold R near a crewmate (or alone to slowly patch yourself up)
function roleStep(dt) {
  beams.begin();
  const role = roleOf(ship.role);
  if (ship.role === 'engineer' && !ship.dead && input.keys.KeyR && !window.__chatOpen) {
    let tgt = null, bd = 80;
    for (const p of ctx.players()) {
      if (p === ship || p.dead || !p.netId || p.hull >= p.maxHull - 0.5) continue;
      const d = p.pos.distanceTo(ship.pos);
      if (d < bd) { bd = d; tgt = p; }
    }
    if (tgt) {
      beams.add(ship.pos, tgt.pos, world.time);
      repairAcc += dt;
      stats.add('healed', role.repairRate * dt);
      if (repairAcc >= 0.25) { repairAcc = 0; window.__repairSend?.(tgt.netId, role.repairRate * 0.25); }
      pebble.note('repair');
    } else if (ship.hull < ship.maxHull) {
      ship.hull = Math.min(ship.maxHull, ship.hull + 2.5 * dt);
      hud.prompt('Self-repair…');
    }
  }
  window.__beamsExtra?.(beams, world.time);
  beams.end();
}

function playingStep(dt) {
  ctx.time += dt;
  window.__netBefore?.(dt);
  if (!ship.dead) {
    ship.update(dt, input, world);
    if (input.fire || input.keys.KeyF) { const c0 = combat.cool; combat.fire(); if (combat.cool > c0 + 1e-6) stats.add('shots'); }
  } else {
    ship.thrustLevel = 0;
    deadTimer -= dt;
    if (deadTimer <= 0) {
      if (window.__respawnAllowed?.() || missionMeta.id === 'free') { ship.reset(); placeSpawn(); }
      else ctx.lose('Your ship was destroyed. Pebble has filed a strongly worded report.');
    }
  }
  input.dx = input.dy = 0;

  if (ship.hull <= 0 && !ship.dead) {
    ship.dead = true; deadTimer = 2.2;
    stats.add('deaths'); pebble.note('death', { force: true });
    ship.group.visible = false;
    fx.burst(ship.pos, 200, 60, 1.6, [3, 1.2, 0.5], ship.vel);
    fx.burst(ship.pos, 80, 25, 2.2, [1.5, 0.5, 0.3], ship.vel);
    audio.explosion(2);
    window.__onShipDestroyed?.();
  }

  combat.update(dt);
  world.update(dt, ship, camera.position);
  roleStep(dt);
  props.update(dt, camera, ctx.players(), world.time);
  pebble.update(dt, true);
  if (ship.docked && !wasDocked) pebble.note('dock');
  wasDocked = ship.docked;
  mission?.update(dt);
  window.__netAfter?.(dt);

  // exhaust sparks
  if (!ship.dead && ship.thrustLevel > 0.05) {
    const back = new THREE.Vector3(0, 0, 1).applyQuaternion(ship.quat);
    const right = new THREE.Vector3(1, 0, 0).applyQuaternion(ship.quat);
    const n = Math.ceil(ship.thrustLevel * (ship.boosting ? 4 : 2));
    for (let i = 0; i < n; i++) {
      const s = i % 2 ? 1 : -1;
      const p = ship.pos.clone().addScaledVector(back, 4.2).addScaledVector(right, s * 0.72);
      const v = back.clone().multiplyScalar(26 + Math.random() * 20).add(ship.vel);
      v.x += (Math.random() - 0.5) * 2.5; v.y += (Math.random() - 0.5) * 2.5; v.z += (Math.random() - 0.5) * 2.5;
      fx.emit(p.x, p.y, p.z, v.x, v.y, v.z, 0.3 + Math.random() * 0.3, 0.25, 0.7, 1.5);
    }
  }
  audio.setThrust(ship.thrustLevel);
  audio.setTension(tension);

  // chase camera
  camera.quaternion.slerp(ship.quat, 1 - Math.exp(-9 * dt));
  const sf = Math.min(1, ship.vel.length() / 200);
  camOffset.set(0, 4.4, 15 + sf * 7).applyQuaternion(camera.quaternion);
  camera.position.copy(ship.pos).add(camOffset);
  const targetFov = 70 + (ship.boosting ? 14 : 0) + sf * 6;
  fov += (targetFov - fov) * (1 - Math.exp(-5 * dt));
  camera.fov = fov;
  camera.updateProjectionMatrix();

  boostK += ((ship.boosting ? 1 : 0) - boostK) * (1 - Math.exp(-4 * dt));
  dmgK = Math.max(0, dmgK - dt * 1.4);

  hud.gauges(ship);
  hud.waypoint(camera, waypoint, waypointLabel, ship.pos);
  hud.radar(ship, radarPoints(), 1100 * ship.radarMul);
  window.__hudExtra?.(camera);
  hud.prompt(ship.docked ? 'DOCKED — refuelling and repairing' : ship.overheated ? 'LASER OVERHEATED' : ship.fuel <= 0 ? 'OUT OF FUEL — drift to the station!' : '');
}

// Menu backdrop: the player's ship parked in front of Goliath, camera drifting around it.
const showcase = { pos: new THREE.Vector3(), dir: new THREE.Vector3(), ready: false };
function setupShowcase() {
  const giant = world.body('giant');
  const ang = world.giantAngleToward(world.station.pos);
  world.giantPoint(790, ang, 40, showcase.pos);
  showcase.dir.copy(showcase.pos).sub(giant.pos).normalize();
  showcase.ready = true;
}
const _up = new THREE.Vector3(0, 1, 0), _t = new THREE.Vector3(), _r = new THREE.Vector3();
function idleStep(dt) {
  if (!showcase.ready) setupShowcase();
  idleT += dt;
  world.update(dt, null, camera.position);
  ship.group.visible = true;
  ship.pos.copy(showcase.pos);
  ship.quat.setFromEuler(new THREE.Euler(0.1 * Math.sin(idleT * 0.5), idleT * 0.32 + 2.3, -0.12 * Math.sin(idleT * 0.4)));
  ship.sync();
  ship.setPlume(0.42 + 0.06 * Math.sin(idleT * 3), false, world.time);
  const swing = Math.sin(idleT * 0.12) * 0.55;
  _t.copy(showcase.dir).applyAxisAngle(_up, swing).multiplyScalar(30);
  camera.position.copy(showcase.pos).add(_t); camera.position.y += 4.2 + Math.sin(idleT * 0.2) * 1.2;
  const fwd = _r.copy(showcase.pos).sub(camera.position).normalize();
  const right = new THREE.Vector3().crossVectors(fwd, _up).normalize();
  camera.lookAt(_t.copy(showcase.pos).addScaledVector(right, -0.6).add(new THREE.Vector3(0, -0.5, 0)));
  fov = 52; camera.fov = 52; camera.updateProjectionMatrix();
  boostK = 0;
  audio.setThrust(0);
  audio.setTension(0);
}

// Fill light that rides with the camera so the ship never turns into a black silhouette
// when it spins away from the sun (menu) or flies with the sun behind it (chase view).
const shipFill = new THREE.DirectionalLight(0xcfe0ff, 1.4);
const shipRim = new THREE.PointLight(0xffe2c0, 0, 90, 1.6);
scene.add(shipFill, shipFill.target, shipRim);
function updateShipFill() {
  const menu = state !== 'playing' && state !== 'paused';
  shipFill.intensity = menu ? 2.6 : 1.3;
  shipFill.position.copy(camera.position).add(_t.set(0, 6, 0));
  shipFill.target.position.copy(ship.pos);
  shipFill.target.updateMatrixWorld();
  shipRim.intensity = menu ? 14 : 0;
  shipRim.position.copy(ship.pos).add(_t.set(-9, 5, -8));
}

function frame() {
  requestAnimationFrame(frame);
  if (SELFTEST) return;
  const dt = Math.min(Math.max(clock.getDelta(), 0.001), 0.05);
  fx.update(dt);
  if (state === 'playing') playingStep(dt);
  else if (state === 'paused') { /* frozen */ }
  else if (state === 'debugcam') world.update(dt, null, camera.position);
  else idleStep(dt);
  updateShipFill();
  cin.uniforms.time.value = (performance.now() * 0.001) % 100;
  cin.uniforms.boost.value = profile.fx ? boostK * 0.7 : 0;
  cin.uniforms.damage.value = dmgK;
  if (NOFX) renderer.render(scene, camera); else composer.render();
  if (DEBUG) {
    frames++;
    if (!dbg) { dbg = document.createElement('pre'); dbg.style.cssText = 'position:fixed;left:10px;top:120px;color:#0f0;font:12px monospace;z-index:99;background:#000a'; document.body.appendChild(dbg); }
    dbg.textContent = `frames ${frames} state ${state} t ${ctx.time.toFixed(2)}\ncam ${camera.position.toArray().map((n) => n.toFixed(0))}\nship ${ship.pos.toArray().map((n) => n.toFixed(0))} glErr ${renderer.getContext().getError()}`;
  }
}

// ---------- boot ----------
applySettings();
if (params.has('cam')) {
  // debug: ?cam=x,y,z&look=x,y,z  shows the world from a fixed viewpoint (menu hidden)
  const c = params.get('cam').split(',').map(Number), l = (params.get('look') || '0,0,0').split(',').map(Number);
  ui.hide();
  state = 'debugcam';
  camera.position.set(...c);
  camera.lookAt(...l);
  if (params.has('shipat')) {
    const s = params.get('shipat').split(',').map(Number);
    ship.pos.set(...s); ship.sync();
  }
} else if (AUTOSTART) {
  startMission(MISSIONS.find((x) => x.id === AUTOSTART) || MISSIONS[0]);
  // debug: ?autostart=cargo&shot=pause | help  -> opens that overlay for screenshots
  if (params.has('tp')) { ship.pos.set(...params.get('tp').split(',').map(Number)); if (params.has('flip')) ship.quat.setFromAxisAngle(_up, Math.PI); ship.sync(); camera.quaternion.copy(ship.quat); }
  if (params.get('shot') === 'pause') setTimeout(() => pause(), 1500);
  if (params.get('shot') === 'help') setTimeout(() => ui.toggleHelp(true), 1500);
} else {
  ui.open('home');
  if (params.has('card')) { if (params.get('card') !== 'modal') ui.hide(); setTimeout(() => share.debugCard(params.get('card')), 4000); }
  if (params.has('screen')) ui.show(params.get('screen'));   // debug: ?screen=hangar|missions|controls
}
frame();

window.__game = {
  THREE, ship, world, combat, ctx, hud, ui, audio, fx, input, camera, scene, renderer, profile, MISSIONS,
  get state() { return state; },
  get mission() { return mission; },
  get missionMeta() { return missionMeta; },
  props, stats, pebble, beams, ROLES, roleOf, applyRole,
  startMission, playingStep, idleStep, endMission, pause, resume, quitToMenu, applySettings,
  get waypoint() { return waypoint; },
  get waypointLabel() { return waypointLabel; },
  get mstate() { return mstate; },
  get tension() { return tension; },
  placeSpawn,
};

try { initMultiplayer(window.__game); } catch (e) { console.error('multiplayer init failed', e); }
if (SELFTEST) runSelfTest(window.__game);
