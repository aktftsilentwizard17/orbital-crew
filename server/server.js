// Orbital Crew multiplayer server.
//   cd server && npm install && npm start      (listens on PORT, default 8080)
// All room/relay logic lives in hub.js; this file only adapts it to real WebSockets.
import http from 'node:http';
import { WebSocketServer } from 'ws';
import { Hub } from './hub.js';

const PORT = Number(process.env.PORT || 8080);
// Optional: comma-separated list of allowed page origins, e.g. "https://orbital-crew.vercel.app"
const ALLOWED = (process.env.ALLOWED_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean);

const hub = new Hub();

const server = http.createServer((req, res) => {
  // Health check (Render/Fly ping this) and a tiny status page
  res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
  res.end(JSON.stringify({ ok: true, game: 'orbital-crew', ...hub.stats() }));
});

const wss = new WebSocketServer({ server, maxPayload: 16 * 1024 });

wss.on('connection', (ws, req) => {
  if (ALLOWED.length && !ALLOWED.includes(req.headers.origin || '')) { ws.close(1008, 'origin not allowed'); return; }
  const id = hub.connect((obj) => { if (ws.readyState === 1) ws.send(JSON.stringify(obj)); });
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });
  ws.on('message', (data) => hub.message(id, data.toString()));
  ws.on('close', () => hub.close(id));
  ws.on('error', () => hub.close(id));
});

// Drop dead connections (laptop lid closed, wifi gone)
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    ws.ping();
  }
}, 15000);

server.listen(PORT, () => console.log(`Orbital Crew server listening on :${PORT}`));
