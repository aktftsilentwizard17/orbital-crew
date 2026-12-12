import * as THREE from 'three';

export function glowTexture(size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, size, size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

// One pooled, additive particle system shared by thrusters, sparks and explosions.
export class Particles {
  constructor(scene, max = 4000) {
    this.max = max;
    this.i = 0;
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.base = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.age = new Float32Array(max);
    this.life = new Float32Array(max); // 0 = dead
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo = geo;
    this.points = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        size: 1.7, map: glowTexture(), vertexColors: true, transparent: true,
        blending: THREE.AdditiveBlending, depthWrite: false, sizeAttenuation: true,
      })
    );
    this.points.frustumCulled = false;
    scene.add(this.points);
  }

  emit(x, y, z, vx, vy, vz, life, r, g, b) {
    const i = this.i;
    this.i = (i + 1) % this.max;
    const k = i * 3;
    this.pos[k] = x; this.pos[k + 1] = y; this.pos[k + 2] = z;
    this.vel[k] = vx; this.vel[k + 1] = vy; this.vel[k + 2] = vz;
    this.base[k] = r; this.base[k + 1] = g; this.base[k + 2] = b;
    this.age[i] = 0;
    this.life[i] = life;
  }

  burst(p, count, speed, life, c, baseVel) {
    for (let n = 0; n < count; n++) {
      const u = Math.random() * 2 - 1;
      const th = Math.random() * Math.PI * 2;
      const s = Math.sqrt(1 - u * u);
      const sp = speed * (0.3 + Math.random() * 0.7);
      this.emit(
        p.x, p.y, p.z,
        s * Math.cos(th) * sp + (baseVel ? baseVel.x : 0),
        u * sp + (baseVel ? baseVel.y : 0),
        s * Math.sin(th) * sp + (baseVel ? baseVel.z : 0),
        life * (0.6 + Math.random() * 0.8), c[0], c[1], c[2]
      );
    }
  }

  update(dt) {
    const { pos, col, base, vel, age, life } = this;
    for (let i = 0; i < this.max; i++) {
      if (life[i] <= 0) continue;
      const k = i * 3;
      age[i] += dt;
      if (age[i] >= life[i]) {
        life[i] = 0;
        col[k] = col[k + 1] = col[k + 2] = 0;
        continue;
      }
      const f = 1 - age[i] / life[i];
      const f2 = f * f;
      pos[k] += vel[k] * dt; pos[k + 1] += vel[k + 1] * dt; pos[k + 2] += vel[k + 2] * dt;
      col[k] = base[k] * f2; col[k + 1] = base[k + 1] * f2; col[k + 2] = base[k + 2] * f2;
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
  }
}
