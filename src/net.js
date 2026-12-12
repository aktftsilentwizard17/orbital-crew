// Thin WebSocket client for the Orbital Crew hub, plus a loopback transport for tests.

export class NetClient {
  constructor() {
    this.ws = null;
    this.id = null;
    this.room = null;
    this.host = null;
    this.players = [];
    this.state = 'offline';     // offline | connecting | online
    this.handlers = {};
  }
  get isHost() { return !!this.id && this.host === this.id; }
  get inRoom() { return !!this.room; }
  get index() { return Math.max(0, this.players.findIndex((p) => p.id === this.id)); }

  on(name, fn) { (this.handlers[name] ||= []).push(fn); return this; }
  _emit(name, ...a) { for (const fn of this.handlers[name] || []) fn(...a); }

  // transport: optional factory (url) => WebSocket-like object (used by tests)
  connect(url, transport) {
    return new Promise((resolve, reject) => {
      this.state = 'connecting';
      let ws;
      try { ws = transport ? transport(url) : new WebSocket(url); } catch (e) { this.state = 'offline'; reject(e); return; }
      this.ws = ws;
      let opened = false;
      const timer = setTimeout(() => { if (!opened) { try { ws.close(); } catch { /* */ } reject(new Error('Timed out. Is the server running? (Free servers can take ~30s to wake up.)')); } }, 25000);
      ws.onopen = () => { opened = true; clearTimeout(timer); this.state = 'online'; resolve(); };
      ws.onerror = () => { if (!opened) { clearTimeout(timer); this.state = 'offline'; reject(new Error('Could not reach the multiplayer server.')); } };
      ws.onclose = () => {
        clearTimeout(timer);
        const was = this.state;
        this.state = 'offline'; this.room = null; this.id = null; this.players = [];
        if (was === 'online') this._emit('close');
      };
      ws.onmessage = (e) => {
        let m; try { m = JSON.parse(e.data); } catch { return; }
        this._handle(m);
      };
    });
  }

  _handle(m) {
    switch (m.t) {
      case 'joined': this.id = m.id; this.room = m.room; this._emit('joined', m); break;
      case 'roster':
        this.room = m.room; this.host = m.host; this.players = m.players; this.mission = m.mission; this.roomState = m.state;
        this._emit('roster', m); break;
      case 'start': this._emit('start', m); break;
      case 'end': this._emit('end', m); break;
      case 's': this._emit('state', m.id, m.d); break;
      case 'ev': this._emit('event', m.from, m.ev); break;
      case 'chat': this._emit('chat', m); break;
      case 'left': this._emit('left', m.id); break;
      case 'error': this._emit('error', m.msg); break;
      case 'pong': this._emit('pong', m); break;
      default: break;
    }
  }

  send(obj) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(obj)); }
  create(name, color, role) { this.send({ t: 'create', name, color, role }); }
  join(room, name, color, role) { this.send({ t: 'join', room, name, color, role }); }
  profile(name, color, role) { this.send({ t: 'profile', name, color, role }); }
  pick(mission) { this.send({ t: 'pick', mission }); }
  start() { this.send({ t: 'start' }); }
  end(success, info) { this.send({ t: 'end', success, info }); }
  state_(d) { this.send({ t: 's', d }); }
  event(ev, to = 'all') { this.send({ t: 'ev', ev, to }); }
  chat(text) { this.send({ t: 'chat', text }); }
  leave() { this.send({ t: 'leave' }); this.room = null; this.host = null; this.players = []; }
  close() { try { this.ws?.close(); } catch { /* */ } }
}

// In-memory "WebSocket" that talks straight to a Hub instance (tests only).
export function loopbackTransport(hub) {
  return () => {
    const sock = { readyState: 0, onopen: null, onmessage: null, onclose: null, onerror: null };
    const id = hub.connect((obj) => {
      const data = JSON.stringify(obj);
      setTimeout(() => sock.onmessage?.({ data }), 0);
    });
    sock.send = (data) => { const d = typeof data === 'string' ? data : JSON.stringify(data); setTimeout(() => hub.message(id, d), 0); };
    sock.close = () => { sock.readyState = 3; hub.close(id); setTimeout(() => sock.onclose?.(), 0); };
    setTimeout(() => { sock.readyState = 1; sock.onopen?.(); }, 0);
    return sock;
  };
}
