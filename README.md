# Orbital Crew

A 3D co-op space-mission game that runs in the browser. Fly solo, or create a room and fly with up to 3 friends.

**Designed by Arnav K.**

**Play it: https://aktftsilentwizard17.github.io/orbital-crew/**

## Status
| Stage | What | State |
|---|---|---|
| 1 | Single-player flight, missions, cinematic space visuals, procedural music | done |
| 2 | Multiplayer rooms (up to 4), shared world, chat, call-outs | done |
| 3 | Pilot roles, 3 co-op missions, Pebble reactions, music moods, crew awards | done |
| 4 | Polish, tutorial, performance options, deployment | next |

* **Game (static site)**: plain ES modules + a vendored copy of Three.js. No build step.
* **Multiplayer server (`server/`)**: a small Node.js WebSocket relay. Needed only for "Play with friends".

## Run locally
1. Game: double-click `start.bat` (needs Python), or run `python -m http.server 8000` here, then open http://localhost:8000
   (Opening `index.html` directly will NOT work: browsers block ES modules on `file://`.)
2. Multiplayer (optional): install Node.js 18+ from https://nodejs.org, then
   ```
   cd server
   npm install
   npm start        # listens on :8080
   ```
   Open the game in two browser tabs, click PLAY WITH FRIENDS, create a room in one and join with the code in the other.
   (On localhost the game automatically uses `ws://localhost:8080`.)

## Controls
Everything is also shown in-game (menu, pause screen, and `H` while flying).
* Thrust: `W`/`Up`, reverse `S`/`Down`, strafe `A` `D` or `Left` `Right`, up/down `Space`/`C`, boost `Shift`, brake `X`
* Steer: mouse/touchpad, or **no mouse needed**: `I` `K` pitch, `J` `L` turn, `Q` `E` (or `U` `O`) roll
* Fire: left click or `F` · Flight assist `Z` · Help `H` · Mute `M` · Pause `Esc`
* Multiplayer: `T` chat, `1`-`4` quick call-outs

## Share
The SHARE button (home, result screen, and INVITE FRIENDS in the lobby) opens a share sheet: WhatsApp, Instagram Story, X, Reddit, copy link, save image, and the phone's native share menu.
It builds a 9:16 story card from a real screenshot of the game (with your rank and score after a mission, or the room code for invites). Link previews use `assets/og.png`.
Debug: `?card=og|story|modal` shows the generated cards.

## Roles and co-op missions (Stage 3)

Pick an optional role in the Hangar or the multiplayer lobby: **Gunner** (harder, cooler lasers + aim assist), **Engineer** (hold `R` near a crewmate to repair/refuel them),
**Scout** (fast, thrifty, long-range radar), **Hauler** (tanky, ore magnet, counts as two ships on a tow). Co-op missions: **Heavy Lift**, **Station Repair**, **Mothership**.
Pebble (the ship AI) reacts to what you do, each mission has its own music mood, and the result screen shows silly crew awards.
New debug URLs: `?autostart=boss&tp=-230,70,640&flip=1` (teleport/turn the ship), `?screen=hangar|missions|controls`.

## Deploy

### 1. The game -> Vercel (free)
1. This folder is already a GitHub repo, so just import it (see below).
2. vercel.com > Add New Project > import the repo. Framework preset: **Other**. No build command. Output directory: root. Deploy.

### 2. The multiplayer server -> Render (free tier)
Vercel cannot hold WebSocket connections, so the server lives elsewhere.
1. render.com > New > **Web Service** > connect the same repo.
2. Root directory: `server` · Build command: `npm install` · Start command: `npm start`.
3. When it is live you get a URL like `https://orbital-crew-server.onrender.com`. The game needs the **wss** form:
   `wss://orbital-crew-server.onrender.com`
4. Put that in `config.js`:
   ```js
   window.ORBITAL_SERVER = 'wss://orbital-crew-server.onrender.com';
   ```
   commit + push, Vercel redeploys, and PLAY WITH FRIENDS works for everyone with the link.
   (Players can also paste a server address into the lobby, or use `?server=wss://...`.)
5. Optional hardening: set env var `ALLOWED_ORIGINS=https://your-game.vercel.app` on Render.

Note: Render's free tier sleeps after ~15 minutes idle; the first connection after that can take ~30 seconds.

## How multiplayer works
* Each player flies their own ship and streams its state ~15 times/second.
* The **host** runs mission logic and the enemy drones and mirrors them to everyone; other players report hits, ore pickups and damage to the host.
* Everyone sees the same asteroid field (seeded), and asteroid hits are relayed so rocks break for all.
* The server only manages rooms (4 players max) and relays messages. If the host leaves mid-mission, the mission is called off.

## Debug / test URLs
* `?autostart=cargo|ore|rescue|defense|lift|repair|boss|free` skip the menu (no pointer lock)
* `?selftest` runs the automated gameplay + multiplayer test suite and prints PASS/FAIL
* `?debug`, `?nofx`, `?cam=x,y,z&look=x,y,z`

## Project layout
```
index.html  style.css  config.js      page, styles, multiplayer server address
src/        game code (main, ship, world, combat, missions, roles, props, multiplayer, ...)
server/     Node WebSocket relay (hub.js is the pure room logic, shared with the in-browser tests)
vendor/     Three.js (vendored, no build step)    fonts/   Orbitron + Rajdhani
```
