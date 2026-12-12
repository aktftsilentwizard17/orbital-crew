// Orbital Crew room hub: pure logic, no Node or browser APIs.
// The Node server (server.js) wraps this around real WebSockets; the in-browser self-test
// wraps it around a loopback transport. Same code, same behaviour.
//
// Design: rooms of up to 4 players. The server is a relay + room manager:
//   - each client owns its own ship and streams state ('s') at ~15 Hz
//   - the HOST client runs mission logic and drones, and broadcasts their state as events ('ev')
//   - the hub never trusts message sizes/shapes: everything is validated and clamped

const CODE_CHARS = 'BCDFGHJKLMNPQRSTVWXZ';
export const MAX_PLAYERS = 4;
const COLOR_RE = /^#[0-9a-fA-F]{6}$/;

function cleanName(n) {
  const s = String(n ?? '').replace(/[^\w \-.!?]/g, '').trim().slice(0, 14);
  return s || 'Pilot';
}
function cleanColor(c) { return COLOR_RE.test(c) ? c : '#3ba7ff'; }
const ROLES = ['none', 'gunner', 'engineer', 'scout', 'hauler'];
function cleanRole(r) { return ROLES.includes(r) ? r : 'none'; }

export class Hub {
  constructor({ floodLimit = 200 } = {}) {
    this.floodLimit = floodLimit;   // max messages per second per connection
    this.rooms = new Map();
    this.conns = new Map();
    this.nextId = 1;
  }

  // `send(obj)` delivers a JSON-serialisable object to that connection.
  connect(send) {
    const id = 'p' + this.nextId++;
    this.conns.set(id, { id, send, room: null, name: 'Pilot', color: '#3ba7ff', role: 'none', msgs: 0, windowStart: Date.now() });
    return id;
  }

  close(id) {
    this._leave(id);
    this.conns.delete(id);
  }

  message(id, raw) {
    const c = this.conns.get(id);
    if (!c) return;
    // flood guard
    const now = Date.now();
    if (now - c.windowStart > 1000) { c.windowStart = now; c.msgs = 0; }
    if (++c.msgs > this.floodLimit) return;
    let m = raw;
    if (typeof raw === 'string') {
      if (raw.length > 8192) return;
      try { m = JSON.parse(raw); } catch { return; }
    }
    if (!m || typeof m !== 'object' || typeof m.t !== 'string') return;
    const room = c.room ? this.rooms.get(c.room) : null;

    switch (m.t) {
      case 'create': {
        this._leave(id);
        c.name = cleanName(m.name); c.color = cleanColor(m.color); c.role = cleanRole(m.role);
        const code = this._newCode();
        const r = { code, host: id, members: [id], state: 'lobby', mission: 'cargo' };
        this.rooms.set(code, r);
        c.room = code;
        this._sendJoined(c, r);
        this._roster(r);
        break;
      }
      case 'join': {
        const code = String(m.room ?? '').toUpperCase().trim();
        const r = this.rooms.get(code);
        if (!r) return this._err(c, 'No room with that code.');
        if (r.members.includes(id)) return;
        if (r.members.length >= MAX_PLAYERS) return this._err(c, 'That room is full (4 players max).');
        this._leave(id);
        c.name = cleanName(m.name); c.color = cleanColor(m.color); c.role = cleanRole(m.role);
        r.members.push(id);
        c.room = code;
        this._sendJoined(c, r);
        this._roster(r);
        // joining a mission already in progress: drop the newcomer straight into it
        if (r.state === 'playing') this._to(id, { t: 'start', mission: r.mission, order: r.members.slice(), late: true });
        break;
      }
      case 'profile': {
        c.name = cleanName(m.name); c.color = cleanColor(m.color); c.role = cleanRole(m.role);
        if (room) this._roster(room);
        break;
      }
      case 'pick': {
        if (room && room.host === id && room.state === 'lobby') { room.mission = String(m.mission ?? '').slice(0, 16); this._roster(room); }
        break;
      }
      case 'start': {
        if (!room || room.host !== id || room.state !== 'lobby') break;
        room.state = 'playing';
        this._roster(room);
        this._all(room, { t: 'start', mission: room.mission, order: room.members.slice() });
        break;
      }
      case 'end': {
        if (!room || room.host !== id || room.state !== 'playing') break;
        room.state = 'lobby';
        this._all(room, { t: 'end', success: !!m.success, info: this._cleanInfo(m.info) }, id);
        this._roster(room);
        break;
      }
      case 's': { // ship state
        if (!room || !Array.isArray(m.d) || m.d.length > 20) break;
        this._all(room, { t: 's', id, d: m.d }, id);
        break;
      }
      case 'ev': { // generic event relay
        if (!room || !m.ev || typeof m.ev.k !== 'string' || m.ev.k.length > 12) break;
        if (JSON.stringify(m.ev).length > 4096) break;
        if (m.to === 'host') {
          if (room.host !== id) this._to(room.host, { t: 'ev', from: id, ev: m.ev });
        } else this._all(room, { t: 'ev', from: id, ev: m.ev }, id);
        break;
      }
      case 'chat': {
        if (!room) break;
        const text = String(m.text ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, 140);
        if (text) this._all(room, { t: 'chat', id, name: c.name, color: c.color, text });
        break;
      }
      case 'leave': this._leave(id); break;
      case 'ping': c.send({ t: 'pong', ts: m.ts }); break;
      default: break;
    }
  }

  // ---- internals ----
  _cleanInfo(info) {
    if (!info || typeof info !== 'object') return {};
    return {
      score: Number(info.score) || 0,
      reason: String(info.reason ?? '').slice(0, 200),
      lines: Array.isArray(info.lines) ? info.lines.slice(0, 8).map((l) => String(l).slice(0, 120)) : [],
    };
  }
  _newCode() {
    for (let i = 0; i < 50; i++) {
      let code = '';
      for (let k = 0; k < 4; k++) code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      if (!this.rooms.has(code)) return code;
    }
    return 'ZZZZ';
  }
  _err(c, msg) { c.send({ t: 'error', msg }); }
  _to(id, obj) { this.conns.get(id)?.send(obj); }
  _all(room, obj, except) { for (const id of room.members) if (id !== except) this._to(id, obj); }
  _sendJoined(c, r) { c.send({ t: 'joined', id: c.id, room: r.code }); }
  _roster(room) {
    this._all(room, {
      t: 'roster', room: room.code, host: room.host, state: room.state, mission: room.mission,
      players: room.members.map((id) => { const p = this.conns.get(id); return { id, name: p.name, color: p.color, role: p.role }; }),
    });
  }
  _leave(id) {
    const c = this.conns.get(id);
    if (!c || !c.room) return;
    const room = this.rooms.get(c.room);
    c.room = null;
    if (!room) return;
    room.members = room.members.filter((m) => m !== id);
    if (!room.members.length) { this.rooms.delete(room.code); return; }
    this._all(room, { t: 'left', id });
    if (room.host === id) {
      room.host = room.members[0];
      if (room.state === 'playing') {
        room.state = 'lobby';
        this._all(room, { t: 'end', success: false, hostLeft: true, info: { reason: 'The host left, so the mission was called off.', lines: [] } });
      }
    }
    this._roster(room);
  }

  stats() { return { rooms: this.rooms.size, players: this.conns.size }; }
}
