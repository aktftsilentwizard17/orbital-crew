// Multiplayer glue: lobby UI, remote ships, and the event protocol.
//
// Authority model:
//   * every player owns and simulates their own ship and streams its state (~15 Hz)
//   * the HOST also runs mission logic + drones and mirrors that state to everyone
//   * players report things the host must know (drone hits, ore pickups, damage) as events
//   * all clients see the same asteroid field (seeded) and relay asteroid hits to each other
import { NetClient } from './net.js';
import { Ship } from './ship.js';
import { ROLES, ROLE_IDS, roleOf } from './roles.js';

const QUICK = ['On my way!', 'Need help over here!', 'Nice shot!', 'Follow me.'];

export function initMultiplayer(g, opts = {}) {
  const { THREE, ship, world, combat, hud, ui, audio, fx, camera, scene, profile, MISSIONS, props, stats, pebble } = g;
  const $ = (id) => document.getElementById(id);
  const net = new NetClient();
  const remotes = new Map();
  const mp = { net, remotes, transport: opts.transport || null, playing: false };
  let sendT = 0, droneT = 0, mstT = 0, stT = 0, rwT = 0, lobbyMsg = '';
  const remoteBeams = new Map();   // from-id -> { to, until }
  const repairCredit = {};          // host: net id -> repair progress done by that pilot
  const v3 = (a) => new THREE.Vector3(a[0], a[1], a[2]);
  const r1 = (n) => Math.round(n * 10) / 10;

  // ------------------------------------------------------------ server address
  function serverUrl() {
    const q = new URLSearchParams(location.search).get('server');
    if (q) return q;
    const saved = localStorage.getItem('oc_server');
    if (saved) return saved;
    if (['localhost', '127.0.0.1', ''].includes(location.hostname)) return 'ws://localhost:8080';
    return window.ORBITAL_SERVER || '';
  }

  async function ensureConnected() {
    if (net.state === 'online') return;
    const url = serverUrl();
    if (!url && !mp.transport) throw new Error('No multiplayer server is configured yet. Open Lobby > Server address and paste your server URL (see README).');
    await net.connect(url, mp.transport);
  }

  // ------------------------------------------------------------ lobby UI
  function renderLobby() {
    const el = $('screen-lobby');
    if (!net.inRoom) {
      el.innerHTML = `<div class="lobby">
        <h2>PLAY WITH FRIENDS</h2>
        <p class="hint">Up to 4 pilots fly the same mission together. One of you creates a room, everyone else joins with the 4-letter code.</p>
        <div class="btnrow"><button class="mid" id="lb-create">CREATE ROOM</button></div>
        <label class="lbl">OR JOIN WITH A CODE</label>
        <div class="btnrow"><input class="code" id="lb-code" maxlength="4" placeholder="ABCD" autocomplete="off" spellcheck="false"><button class="mid" id="lb-join">JOIN</button></div>
        <p class="hint" id="lb-msg">${lobbyMsg}</p>
        <label class="lbl">SERVER ADDRESS</label>
        <input id="lb-server" style="width:100%;padding:8px 10px;background:rgba(255,255,255,.08);border:2px solid var(--line);border-radius:10px;color:#fff;font:600 16px var(--body)" value="${serverUrl()}" placeholder="wss://your-server.onrender.com" spellcheck="false">
        <div class="btnrow" style="margin-top:18px"><button class="back" id="lb-back">&#9664; BACK</button></div>
      </div>`;
      $('lb-back').onclick = () => ui.open(ui.mode);
      $('lb-server').onchange = (e) => { localStorage.setItem('oc_server', e.target.value.trim()); };
      $('lb-create').onclick = () => go(() => net.create(profile.callsign, profile.color, profile.role));
      const join = () => { const c = $('lb-code').value.trim().toUpperCase(); if (c.length === 4) go(() => net.join(c, profile.callsign, profile.color, profile.role)); else { lobbyMsg = 'Enter the 4-letter code.'; $('lb-msg').textContent = lobbyMsg; } };
      $('lb-join').onclick = join;
      $('lb-code').onkeydown = (e) => { if (e.key === 'Enter') join(); };
      return;
    }
    const host = net.isHost;
    const link = `${location.origin}${location.pathname}?room=${net.room}`;
    el.innerHTML = `<div class="lobby">
      <h2>CREW LOBBY</h2>
      <div class="hint">Room code (click to copy invite link)</div>
      <div class="roomcode" id="lb-roomcode" title="${link}">${net.room}</div>
      <div class="players">${net.players.map((p) => `<div class="pl"><span class="dot" style="background:${p.color};color:${p.color}"></span>${escapeHtml(p.name)}${p.role && p.role !== 'none' ? `<span class="rtag" style="background:${roleOf(p.role).color}">${roleOf(p.role).short}</span>` : ''}${p.id === net.host ? '<span class="tagh">HOST</span>' : ''}${p.id === net.id ? '<span class="tagh" style="background:#46d9ff">YOU</span>' : ''}</div>`).join('')}</div>
      <label class="lbl">YOUR ROLE <span class="opt">(optional)</span></label>
      <div class="roles">${ROLE_IDS.map((id) => `<button data-r="${id}" class="${profile.role === id ? 'sel' : ''}" style="--rc:${ROLES[id].color}">${ROLES[id].icon} <b>${ROLES[id].name}</b></button>`).join('')}</div>
      <p class="hint" style="margin:2px 0 0">${roleOf(profile.role).blurb}</p>
      <label class="lbl">${host ? 'PICK THE MISSION' : 'MISSION (HOST CHOOSES)'}</label>
      <div class="btnrow">${MISSIONS.map((m) => `<button class="mid" data-m="${m.id}" style="${m.id === net.mission ? 'filter:brightness(1.35) saturate(1.3);outline:3px solid #fff;' : 'opacity:.75'}" ${host ? '' : 'disabled'}>${m.title.toUpperCase()}</button>`).join('')}</div>
      <p class="hint" id="lb-msg">${lobbyMsg}</p>
      <div class="btnrow" style="margin-top:14px;align-items:center">
        ${host ? '<button class="bigbtn" id="lb-start" style="font-size:28px">START</button>' : '<span class="hint">Waiting for the host to start...</span>'}
        <button class="mid share" id="lb-invite">&#10148; INVITE FRIENDS</button>
        <button class="back" id="lb-leave">LEAVE</button>
      </div></div>`;
    $('lb-roomcode').onclick = () => { navigator.clipboard?.writeText(link); lobbyMsg = 'Invite link copied!'; $('lb-msg').textContent = lobbyMsg; };
    el.querySelectorAll('[data-m]').forEach((b) => { b.onclick = () => net.pick(b.dataset.m); });
    el.querySelectorAll('[data-r]').forEach((b) => { b.onclick = () => { profile.role = b.dataset.r; localStorage.setItem('oc_role', profile.role); ui.buildRoles?.(); net.profile(profile.callsign, profile.color, profile.role); }; });
    if (host) $('lb-start').onclick = () => net.start();
    $('lb-invite').onclick = () => window.__share?.({ room: net.room });
    $('lb-leave').onclick = () => { leaveRoom(); renderLobby(); };
  }
  function escapeHtml(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

  async function go(fn) {
    lobbyMsg = 'Connecting...';
    const m = $('lb-msg'); if (m) m.textContent = lobbyMsg;
    try { await ensureConnected(); fn(); lobbyMsg = ''; } catch (e) { lobbyMsg = e.message; if ($('lb-msg')) $('lb-msg').textContent = lobbyMsg; }
  }

  function openLobby() { ui.show('lobby'); renderLobby(); }
  function leaveRoom() {
    if (net.state === 'online') net.leave();
    mp.playing = false;
    clearRemotes();
    resetHooks();
  }

  // ------------------------------------------------------------ remote ships
  function ensureRemote(id) {
    let r = remotes.get(id);
    if (r) return r;
    const info = net.players.find((p) => p.id === id) || { name: 'Pilot', color: '#3ba7ff' };
    const s = new Ship(scene);
    s.setColor(info.color);
    s.dead = false;
    s.netId = id;
    setRemoteRole(s, info.role);
    const tag = document.createElement('div');
    tag.className = 'nametag';
    tag.style.color = info.color;
    tag.textContent = tagText(info);
    $('hud').appendChild(tag);
    r = { id, ship: s, tag, color: info.color, tpos: new THREE.Vector3(), tvel: new THREE.Vector3(), tq: new THREE.Quaternion(), tt: 0, thrust: 0, boost: false, snapped: false };
    remotes.set(id, r);
    return r;
  }
  function tagText(p) { const r = roleOf(p.role); return r.short ? `${p.name} · ${r.short}` : p.name; }
  function setRemoteRole(s, role) { const r = roleOf(role); s.role = r.id; s.maxHull = r.hull ?? 100; s.towWeight = r.towWeight ?? 1; }
  function removeRemote(id) {
    const r = remotes.get(id);
    if (!r) return;
    scene.remove(r.ship.group);
    r.tag.remove();
    remotes.delete(id);
  }
  function clearRemotes() { for (const id of [...remotes.keys()]) removeRemote(id); }

  function onState(id, d) {
    if (!mp.playing || id === net.id) return;
    const r = ensureRemote(id);
    r.tpos.set(d[0], d[1], d[2]);
    r.tq.set(d[3], d[4], d[5], d[6]);
    r.tvel.set(d[7], d[8], d[9]);
    r.thrust = d[10]; r.boost = !!d[11];
    r.ship.hull = d[12];
    const dead = !!d[13];
    if (dead && !r.ship.dead) {
      fx.burst(r.ship.pos, 160, 55, 1.4, [3, 1.2, 0.5]);
      audio.explosion(1.5);
    }
    r.ship.dead = dead;
    r.tt = performance.now();
    if (!r.snapped) { r.ship.pos.copy(r.tpos); r.ship.quat.copy(r.tq); r.snapped = true; }
  }

  function updateRemotes(dt) {
    const k = 1 - Math.exp(-12 * dt), kq = 1 - Math.exp(-14 * dt);
    const tmp = new THREE.Vector3();
    const st = world.station;
    const w = innerWidth, h = innerHeight;
    for (const r of remotes.values()) {
      const s = r.ship;
      const age = Math.min(0.3, (performance.now() - r.tt) / 1000);
      tmp.copy(r.tpos).addScaledVector(r.tvel, age);
      s.pos.lerp(tmp, k);
      s.quat.slerp(r.tq, kq);
      s.vel.copy(r.tvel);
      s.group.visible = !s.dead;
      s.sync();
      s.setPlume(r.thrust, r.boost, world.time);
      s.docked = !s.dead && s.pos.distanceTo(st.pos) < st.dockRadius && s.vel.length() < 35;
      // name tag
      const p = tmp.copy(s.pos); p.y += 6.5;
      p.project(camera);
      const dist = s.pos.distanceTo(camera.position);
      const show = !s.dead && p.z < 1 && dist < 2500;
      r.tag.style.display = show ? 'block' : 'none';
      if (show) r.tag.style.transform = `translate(${(p.x * 0.5 + 0.5) * w}px, ${(-p.y * 0.5 + 0.5) * h}px) translate(-50%,-100%)`;
    }
  }

  // ------------------------------------------------------------ hooks into the game
  function resetHooks() {
    combat.players = () => [ship];
    combat.onDroneHit = null;
    combat.events.onEnemyFire = null;
    combat.events.onFire = null;
    combat.events.onAsteroidHit = null;
  }
  window.__mpActive = () => net.inRoom;
  window.__mpLobby = () => { if (net.inRoom) openLobby(); };
  window.__crewSize = () => (mp.playing ? Math.max(1, net.players.length) : 1);
  window.__repairSend = (id, a) => net.event({ k: 'rep', to: id, a: Math.round(a * 10) / 10 });
  window.__creditRepair = (id, v) => { repairCredit[id] = (repairCredit[id] || 0) + v; };
  window.__beamsExtra = (beams, time) => {
    const now = performance.now();
    for (const [from, b] of remoteBeams) {
      if (b.until < now) { remoteBeams.delete(from); continue; }
      const a = remotes.get(from)?.ship.pos, c = b.to === net.id ? ship.pos : remotes.get(b.to)?.ship.pos;
      if (a && c) beams.add(a, c, time);
    }
  };
  window.__mpIndex = () => (mp.playing ? net.index : undefined);
  window.__respawnAllowed = () => mp.playing;
  window.__players = () => [ship, ...[...remotes.values()].map((r) => r.ship)];
  window.__openLobby = openLobby;
  window.__profileChanged = () => { if (net.inRoom) net.profile(profile.callsign, profile.color, profile.role); };
  window.__onSay = (who, text) => { if (mp.playing && net.isHost) net.event({ k: 'say', who, text }); };
  window.__onQuit = () => leaveRoom();
  window.__radarExtra = () => [...remotes.values()].filter((r) => !r.ship.dead).map((r) => ({ pos: r.ship.pos, color: r.color, size: 6 }));
  window.__hudExtra = () => {};
  window.__onMissionEnd = (success, info) => {
    if (mp.playing) net.event({ k: 'st', s: stats.pack(), n: profile.callsign });
    if (mp.playing && net.isHost) net.end(success, info);
    mp.playing = false;
    clearRemotes();
    resetHooks();
    const again = $('res-again');
    if (net.inRoom) again.textContent = 'BACK TO LOBBY'; else again.textContent = 'PLAY AGAIN';
  };
  window.__onShipDestroyed = () => {};

  const origDamage = ship.onDamage;
  ship.onDamage = (a) => { origDamage?.(a); if (mp.playing && !net.isHost) net.event({ k: 'dmg', a }, 'host'); };

  window.__onMissionStart = (meta, o) => {
    resetHooks();
    if (!mp.playing) return;
    combat.players = () => window.__players();
    combat.events.onFire = (p, v, q) => net.event({ k: 'f', p: [r1(p.x), r1(p.y), r1(p.z)], v: [r1(v.x), r1(v.y), r1(v.z)], q: [q.x, q.y, q.z, q.w].map((n) => Math.round(n * 1000) / 1000) });
    combat.events.onAsteroidHit = (i) => net.event({ k: 'ah', i, d: combat.damage });
    if (net.isHost) {
      combat.events.onEnemyFire = (from, vel) => net.event({ k: 'eb', p: [r1(from.x), r1(from.y), r1(from.z)], v: [r1(vel.x), r1(vel.y), r1(vel.z)] });
    } else {
      combat.onDroneHit = (d, dm = 1) => net.event({ k: 'dh', id: d.id, dm }, 'host');
      world.events.onOre = () => { audio.pickup(); net.event({ k: 'ore' }, 'host'); };
    }
    sendT = droneT = mstT = stT = rwT = 0;
    for (const k of Object.keys(repairCredit)) delete repairCredit[k];
    remoteBeams.clear();
    void meta; void o;
    setTimeout(clickToFly, 250);
  };

  function clickToFly() {
    if (document.pointerLockElement === $('game') || g.state !== 'playing' || new URLSearchParams(location.search).has('autostart') || new URLSearchParams(location.search).has('selftest')) return;
    if ($('click-fly')) return;
    const d = document.createElement('div');
    d.id = 'click-fly';
    d.style.cssText = 'position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(2,5,16,.55);font:900 clamp(28px,4vw,56px) var(--head);letter-spacing:8px;color:#ffe45c;text-shadow:0 0 30px #ff9d00;cursor:pointer';
    d.textContent = 'CLICK TO TAKE CONTROL';
    d.onclick = () => { try { $('game').requestPointerLock()?.catch?.(() => {}); } catch { /* */ } d.remove(); };
    document.body.appendChild(d);
    const t = setInterval(() => { if (g.state !== 'playing') { d.remove(); clearInterval(t); } }, 500);
  }

  // per-frame
  window.__netAfter = (dt) => {
    if (!mp.playing || !net.inRoom) return;
    updateRemotes(dt);
    sendT -= dt;
    if (sendT <= 0) {
      sendT = 1 / 15;
      const s = ship;
      net.state_([r1(s.pos.x), r1(s.pos.y), r1(s.pos.z),
        Math.round(s.quat.x * 1e4) / 1e4, Math.round(s.quat.y * 1e4) / 1e4, Math.round(s.quat.z * 1e4) / 1e4, Math.round(s.quat.w * 1e4) / 1e4,
        r1(s.vel.x), r1(s.vel.y), r1(s.vel.z), Math.round(s.thrustLevel * 100) / 100, s.boosting ? 1 : 0, Math.round(s.hull), s.dead ? 1 : 0]);
    }
    stT -= dt;
    if (stT <= 0) { stT = 2; net.event({ k: 'st', s: stats.pack(), n: profile.callsign }); }
    if (net.isHost) {
      rwT -= dt;
      if (rwT <= 0) {
        rwT = 1;
        for (const [id, v] of Object.entries(repairCredit)) if (v >= 1) { net.event({ k: 'rw', to: id, v: Math.round(v) }); repairCredit[id] = 0; }
      }
      droneT -= dt; mstT -= dt;
      if (droneT <= 0) {
        droneT = 0.1;
        net.event({ k: 'dr', l: combat.drones.filter((d) => d.alive).map((d) => [d.id, r1(d.pos.x), r1(d.pos.y), r1(d.pos.z), Math.round(d.hp * 10) / 10, combat.modeCode(d)]) });
        net.event({ k: 'pr', l: props.snapshot() });
      }
      if (mstT <= 0) {
        mstT = 0.2;
        const m = g.mstate, wp = g.waypoint;
        net.event({ k: 'ms', title: m.title, obj: m.obj, sub: m.sub, wp: wp ? [r1(wp.x), r1(wp.y), r1(wp.z)] : null, wl: g.waypointLabel, ten: Math.round(g.tension * 100) / 100 });
      }
    }
  };

  // ------------------------------------------------------------ incoming events
  function onEvent(from, ev) {
    if (!mp.playing) return;
    switch (ev.k) {
      case 'f': combat.spawnRemoteBolt(ev.p, ev.v, ev.q); break;
      case 'ah': world.damageAsteroid(ev.i, Math.min(2, Math.max(0.1, ev.d || 1)), { spawnOre: false }); break;
      case 'eb': if (!net.isHost) combat.spawnEnemyBolt(ev.p, ev.v); break;
      case 'dr': if (!net.isHost) combat.syncDrones(ev.l); break;
      case 'dh': if (net.isHost) combat.damageDrone(combat.drones.find((d) => d.id === ev.id), Math.min(2, Math.max(0.1, ev.dm || 1))); break;
      case 'pr': if (!net.isHost) props.apply(ev.l); break;
      case 'st': stats.receive(from, ev.n || net.players.find((p) => p.id === from)?.name || 'Pilot', ev.s); break;
      case 'rw': if (ev.to === net.id) stats.add('nodes', Number(ev.v) || 0); break;
      case 'rep':
        if (ev.to === net.id) {
          const a = Math.min(6, Math.max(0, Number(ev.a) || 0));
          ship.hull = Math.min(ship.maxHull, ship.hull + a); ship.fuel = Math.min(100, ship.fuel + a * 0.8);
          pebble.note('healed');
        }
        remoteBeams.set(from, { to: ev.to, until: performance.now() + 450 });
        break;
      case 'ore': if (net.isHost) world.events.onOre?.(); break;
      case 'dmg': if (net.isHost) g.mission?.onDamage?.(ev.a); break;
      case 'say': if (!net.isHost) { hud.radio(ev.who, ev.text); audio.radio?.(); } break;
      case 'ms':
        if (!net.isHost) {
          g.ctx.objective(ev.title, ev.obj, ev.sub);
          g.ctx.waypoint(ev.wp ? v3(ev.wp) : null, ev.wl);
          g.ctx.setTension(ev.ten);
        }
        break;
      default: break;
    }
  }

  // ------------------------------------------------------------ net wiring
  net.on('roster', (m) => {
    // refresh colours / names of remote ships
    for (const p of m.players) {
      const r = remotes.get(p.id);
      if (r) { if (r.color !== p.color) { r.color = p.color; r.ship.setColor(p.color); r.tag.style.color = p.color; } r.tag.textContent = tagText(p); setRemoteRole(r.ship, p.role); }
    }
    if (!ui || !$('screen-lobby').classList.contains('hidden')) renderLobby();
  });
  net.on('error', (msg) => { lobbyMsg = msg; if ($('lb-msg')) $('lb-msg').textContent = msg; });
  net.on('joined', () => { lobbyMsg = ''; renderLobby(); });
  net.on('start', (m) => {
    const meta = MISSIONS.find((x) => x.id === m.mission) || MISSIONS[0];
    mp.playing = true;
    clearRemotes();
    g.startMission(meta, { client: !net.isHost });
  });
  net.on('end', (m) => {
    if (g.state === 'playing') g.endMission(!!m.success, m.info || { reason: 'Mission ended.', lines: [] });
    mp.playing = false;
  });
  net.on('state', onState);
  net.on('event', onEvent);
  net.on('chat', (m) => { hud.radio('CREW', `${m.name}: ${m.text}`); audio.radio?.(); });
  net.on('left', (id) => {
    const r = remotes.get(id);
    if (r) hud.radio('CREW', `${r.tag.textContent} left the crew.`);
    removeRemote(id);
  });
  net.on('close', () => {
    const was = mp.playing;
    mp.playing = false; clearRemotes(); resetHooks();
    lobbyMsg = 'Disconnected from the server.';
    if (was && g.state === 'playing') { g.quitToMenu(); }
    if (!$('screen-lobby').classList.contains('hidden')) renderLobby();
  });

  // ------------------------------------------------------------ chat + quick call-outs
  let chatEl = null;
  function openChat() {
    if (chatEl) return;
    chatEl = document.createElement('div');
    chatEl.id = 'chat'; chatEl.className = 'on';
    chatEl.innerHTML = '<input maxlength="140" placeholder="Message your crew... (Enter to send, Esc to cancel)">';
    $('hud').appendChild(chatEl);
    window.__chatOpen = true;
    g.input.keys = {};
    const inp = chatEl.firstChild;
    inp.focus();
    inp.onkeydown = (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') { const t = inp.value.trim(); if (t) net.chat(t); closeChat(); }
      else if (e.key === 'Escape') closeChat();
    };
    inp.onblur = () => closeChat();
  }
  function closeChat() { if (!chatEl) return; chatEl.remove(); chatEl = null; window.__chatOpen = false; }
  addEventListener('keydown', (e) => {
    if (!mp.playing || !net.inRoom || g.state !== 'playing' || chatEl) return;
    if (e.target.tagName === 'INPUT') return;
    if (e.code === 'KeyT') { e.preventDefault(); openChat(); }
    else if (/^Digit[1-4]$/.test(e.code) && !e.repeat) net.chat(QUICK[Number(e.code.slice(5)) - 1]);
  });

  // ------------------------------------------------------------ invite links (?room=ABCD)
  const inviteRoom = new URLSearchParams(location.search).get('room');
  if (inviteRoom && !new URLSearchParams(location.search).has('selftest')) {
    openLobby();
    const c = $('lb-code'); if (c) c.value = inviteRoom.toUpperCase().slice(0, 4);
    lobbyMsg = 'Press JOIN to enter the room.';
    $('lb-msg').textContent = lobbyMsg;
  }

  mp.openLobby = openLobby;
  mp.leaveRoom = leaveRoom;
  mp.onState = onState;
  mp.onEvent = onEvent;
  window.__mp = mp;
  return mp;
}
