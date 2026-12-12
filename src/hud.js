import * as THREE from 'three';

const $ = (id) => document.getElementById(id);

export function createHUD() {
  const el = {
    root: $('hud'), title: $('m-title'), obj: $('m-obj'), sub: $('m-sub'), prompt: $('prompt'), radio: $('radio'),
    hull: $('g-hull'), fuel: $('g-fuel'), heat: $('g-heat'), spd: $('spd'), assist: $('assist'),
    role: $('role-chip'), wp: $('waypoint'), wpLabel: $('wp-label'), flash: $('damage-flash'), radar: $('radar'),
  };
  const rctx = el.radar.getContext('2d');
  const inv = new THREE.Quaternion();
  const tmp = new THREE.Vector3();
  let flashTimer = 0;
  let lastSub = '';

  return {
    show() { el.root.classList.remove('hidden'); },
    hide() { el.root.classList.add('hidden'); },
    setMission(title, obj, sub = '') { el.title.textContent = title; el.obj.textContent = obj; el.sub.textContent = sub; },
    setSub(s) { if (s !== lastSub) { lastSub = s; el.sub.textContent = s; } },
    prompt(text) { el.prompt.textContent = text || ''; },
    clearRadio() { el.radio.innerHTML = ''; },
    radio(who, text) {
      const d = document.createElement('div');
      d.className = `line ${who}`;
      const w = document.createElement('span');
      w.className = 'who'; w.textContent = who + ':';
      d.append(w, document.createTextNode(text));
      el.radio.appendChild(d);
      while (el.radio.children.length > 4) el.radio.removeChild(el.radio.firstChild);
      setTimeout(() => d.remove(), 11000);
    },
    flash() {
      el.flash.classList.add('on');
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => el.flash.classList.remove('on'), 60);
    },
    gauges(ship) {
      el.hull.style.width = `${(ship.hull / ship.maxHull) * 100}%`;
      el.hull.style.background = ship.hull < ship.maxHull * 0.3 ? 'var(--bad)' : '';
      el.fuel.style.width = `${ship.fuel}%`;
      el.fuel.style.background = ship.fuel < 20 ? 'var(--bad)' : '';
      el.heat.style.width = `${ship.heat}%`;
      el.heat.style.background = ship.overheated ? 'var(--bad)' : '';
      el.spd.textContent = ship.vel.length().toFixed(0);
      el.assist.textContent = ship.assist ? 'ASSIST ON' : 'ASSIST OFF';
      el.assist.classList.toggle('off', !ship.assist);
    },
    // Project a world point to the screen, clamping to the edges when off-screen.
    waypoint(camera, pos, label, shipPos) {
      if (!pos) { el.wp.style.display = 'none'; return; }
      const v = tmp.copy(pos).project(camera);
      let x = v.x, y = v.y;
      if (v.z > 1) { x = -x; y = -y; if (Math.abs(x) < 0.2 && Math.abs(y) < 0.2) y = -1; }
      const m = Math.max(Math.abs(x) / 0.92, Math.abs(y) / 0.88, 1);
      x /= m; y /= m;
      const px = (x * 0.5 + 0.5) * innerWidth, py = (-y * 0.5 + 0.5) * innerHeight;
      el.wp.style.display = 'block';
      el.wp.style.transform = `translate(${px - 40}px, ${py - 12}px)`;
      el.wp.style.width = '80px';
      el.wpLabel.textContent = `${label}  ${shipPos.distanceTo(pos).toFixed(0)}m`;
    },
    setRole(text) { el.role.textContent = text || ''; el.role.style.display = text ? 'block' : 'none'; },
    radar(ship, points, range = 1100) {
      const c = rctx, S = 320, R = 150;
      c.clearRect(0, 0, S, S);
      c.fillStyle = 'rgba(6,14,28,0.7)';
      c.beginPath(); c.arc(S / 2, S / 2, R + 6, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(95,216,255,0.4)'; c.lineWidth = 2;
      c.beginPath(); c.arc(S / 2, S / 2, R, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.arc(S / 2, S / 2, R / 2, 0, Math.PI * 2); c.stroke();
      c.beginPath(); c.moveTo(S / 2, S / 2 - R); c.lineTo(S / 2, S / 2 + R); c.moveTo(S / 2 - R, S / 2); c.lineTo(S / 2 + R, S / 2); c.stroke();
      inv.copy(ship.quat).invert();
      for (const p of points) {
        tmp.copy(p.pos).sub(ship.pos);
        const dist = tmp.length();
        tmp.applyQuaternion(inv);
        const flat = Math.hypot(tmp.x, tmp.z) || 1;
        const rr = Math.min(1, Math.sqrt(dist / range)) * R;
        const x = S / 2 + (tmp.x / flat) * rr, y = S / 2 + (tmp.z / flat) * rr;
        c.fillStyle = p.color;
        const s = p.size || 7;
        c.beginPath();
        if (p.square) c.rect(x - s, y - s, s * 2, s * 2); else c.arc(x, y, s, 0, Math.PI * 2);
        c.fill();
        // height stem
        if (Math.abs(tmp.y) > 20) {
          c.strokeStyle = p.color; c.lineWidth = 2;
          c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - Math.sign(tmp.y) * Math.min(18, Math.abs(tmp.y) / 20)); c.stroke();
        }
      }
      // own ship (forward = up)
      c.fillStyle = '#fff';
      c.beginPath(); c.moveTo(S / 2, S / 2 - 10); c.lineTo(S / 2 - 7, S / 2 + 8); c.lineTo(S / 2 + 7, S / 2 + 8); c.closePath(); c.fill();
    },
  };
}
