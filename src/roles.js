// Pilot roles. Totally optional: "Allrounder" is a balanced ship, the others trade a little for a speciality.
// Roles are per-pilot (two crewmates may pick the same role) and are shown on name tags in multiplayer.
import * as THREE from 'three';

export const ROLE_IDS = ['none', 'gunner', 'engineer', 'scout', 'hauler'];

export const ROLES = {
  none: {
    id: 'none', name: 'Allrounder', short: '', icon: '&#9733;', color: '#c8d6e5',
    blurb: 'No speciality, no weaknesses. Just vibes.',
    perks: ['Balanced ship'],
    hint: '',
  },
  gunner: {
    id: 'gunner', name: 'Gunner', short: 'GUN', icon: '&#127919;', color: '#ff6b6b',
    blurb: 'Hits harder, shoots faster and runs cooler. Your lasers gently steer toward drones.',
    perks: ['+50% laser damage', 'Faster fire rate, much less heat', 'Aim assist on drones'],
    hint: 'Gunner: your lasers hit harder and gently home in on drones',
    hull: 100, speed: 0.98, damage: 1.5, heatPerShot: 5, fireCd: 0.1, assist: true,
  },
  engineer: {
    id: 'engineer', name: 'Engineer', short: 'ENG', icon: '&#128295;', color: '#5dffb0',
    blurb: 'Keeps the crew alive. Hold R near a crewmate to repair their hull and refuel them.',
    perks: ['Hold R: repair beam (hull + fuel)', 'Self-repair when alone', '2x faster station repair', 'Docks twice as fast'],
    hint: 'Engineer: hold R near a crewmate to repair and refuel them',
    hull: 100, speed: 1, repairRate: 12, dockMul: 2, stationRepair: 2.5,
  },
  scout: {
    id: 'scout', name: 'Scout', short: 'SCT', icon: '&#128301;', color: '#6bc7ff',
    blurb: 'Fast and efficient, with a long-range radar that shows asteroids and enemies far away.',
    perks: ['+15% speed', '30% less fuel burn', 'Radar range x2, shows asteroids'],
    hint: 'Scout: long-range radar, faster ship, thrifty engines',
    hull: 90, speed: 1.15, fuelMul: 0.7, radar: 2.1,
  },
  hauler: {
    id: 'hauler', name: 'Hauler', short: 'HLR', icon: '&#128667;', color: '#ffb347',
    blurb: 'A flying tank. Big hull, shrugs off bumps, scoops up ore faster and counts double when towing.',
    perks: ['+50% hull, 30% less impact damage', 'Ore magnet x2 and double ore yield', 'Counts as 2 ships on a Heavy Lift', '8% slower'],
    hint: 'Hauler: tough hull, big ore magnet, tows heavy loads',
    hull: 150, speed: 0.92, hitMul: 0.7, oreYield: 2, oreMagnet: 2.2, towWeight: 2,
  },
};

export const roleOf = (id) => ROLES[id] || ROLES.none;
export const cleanRole = (id) => (ROLE_IDS.includes(id) ? id : 'none');

// Applies a role's numbers to this player's ship / weapons / world.
export function applyRole(id, { ship, combat, world }) {
  const r = roleOf(id);
  ship.role = r.id;
  ship.maxHull = r.hull ?? 100;
  ship.speedMul = r.speed ?? 1;
  ship.hitMul = r.hitMul ?? 1;
  ship.fuelMul = r.fuelMul ?? 1;
  ship.dockMul = r.dockMul ?? 1;
  ship.radarMul = r.radar ?? 1;
  ship.towWeight = r.towWeight ?? 1;
  combat.damage = r.damage ?? 1;
  combat.heatPerShot = r.heatPerShot ?? 9;
  combat.fireCd = r.fireCd ?? 0.13;
  combat.aimAssist = !!r.assist;
  world.oreYield = r.oreYield ?? 1;
  world.oreMagnet = r.oreMagnet ?? 1;
  return r;
}

// A glowing beam between two points (repair beam, tow tethers).
export class BeamPool {
  constructor(scene, color = [0.4, 3.0, 1.4], width = 0.35, n = 8) {
    this.items = Array.from({ length: n }, () => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(width, width, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(...color), transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
      m.visible = false; m.frustumCulled = false; scene.add(m);
      return m;
    });
    this.used = 0;
  }
  begin() { this.used = 0; }
  add(a, b, t = 0) {
    if (this.used >= this.items.length) return;
    const m = this.items[this.used++];
    const len = a.distanceTo(b);
    m.visible = true;
    m.position.copy(a).add(b).multiplyScalar(0.5);
    m.scale.set(1 + 0.25 * Math.sin(t * 40), 1 + 0.25 * Math.cos(t * 33), Math.max(0.01, len));
    m.lookAt(b);
  }
  end() { for (let i = this.used; i < this.items.length; i++) this.items[i].visible = false; }
}
