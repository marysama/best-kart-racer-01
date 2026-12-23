// Juice layer: trauma shake, particles, popups, confetti. Render-only;
// the simulation never reads anything from here, so effects cannot change
// a race result. Shake offset scales with trauma^2 and uses summed sines
// (per-frame random buzzes like static).
export class Juice {
  constructor() {
    this.trauma = 0;
    this.particles = [];
    this.popups = [];
    this.time = 0;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  shake(amount) { if (!this.reduced) this.trauma = Math.min(1, this.trauma + amount); }
  offset() {
    const t = this.trauma * this.trauma, s = this.time;
    return {
      x: 14 * t * (Math.sin(s * 91.7) + 0.6 * Math.sin(s * 47.3)),
      y: 11 * t * (Math.cos(s * 83.1) + 0.6 * Math.sin(s * 59.9)),
      rot: 0.012 * t * Math.sin(s * 67.7),
    };
  }
  burst(x, y, n, colors, speed = 130, life = 0.6, size = 4, gravity = 0) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, v = speed * (0.3 + Math.random() * 0.9);
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.25,
        life: life * (0.6 + Math.random() * 0.8), age: 0,
        size: size * (0.6 + Math.random()), color: colors[(Math.random() * colors.length) | 0],
        gravity, shape: 'dot', rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 12,
      });
    }
  }
  smoke(x, y, n = 2) {
    for (let i = 0; i < n; i++) this.particles.push({
      x: x + (Math.random() - 0.5) * 10, y: y + (Math.random() - 0.5) * 10,
      vx: (Math.random() - 0.5) * 34, vy: -18 - Math.random() * 26,
      life: 0.55 + Math.random() * 0.4, age: 0, size: 5 + Math.random() * 7,
      color: 'rgba(235,240,245,0.55)', gravity: -30, shape: 'puff', rot: 0, vr: 0,
    });
  }
  confetti(x, y, n = 90) {
    const colors = ['#ffd166', '#ef476f', '#06d6a0', '#4cc9f0', '#f78c6b', '#c77dff'];
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * 1.7, v = 260 + Math.random() * 330;
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v,
        life: 1.6 + Math.random() * 1.4, age: 0, size: 5 + Math.random() * 6,
        color: colors[(Math.random() * colors.length) | 0], gravity: 330,
        shape: 'rect', rot: Math.random() * 6.28, vr: (Math.random() - 0.5) * 16,
      });
    }
  }
  popup(x, y, text, color = '#ffd166', size = 26) {
    this.popups.push({ x, y, text, color, size, age: 0, life: 1.15 });
  }
  update(dt) {
    this.time += dt;
    this.trauma = Math.max(0, this.trauma - dt * 1.7);
    for (const p of this.particles) {
      p.age += dt; p.vy += p.gravity * dt; p.x += p.vx * dt; p.y += p.vy * dt;
      p.vx *= (1 - 1.4 * dt); p.rot += p.vr * dt;
    }
    this.particles = this.particles.filter(p => p.age < p.life);
    for (const p of this.popups) { p.age += dt; p.y -= 42 * dt; }
    this.popups = this.popups.filter(p => p.age < p.life);
  }
  draw(ctx) {
    for (const p of this.particles) {
      const k = 1 - p.age / p.life;
      ctx.save(); ctx.globalAlpha = Math.min(1, k * 1.6); ctx.translate(p.x, p.y); ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      else { ctx.beginPath(); ctx.arc(0, 0, p.size * (p.shape === 'puff' ? (1.6 - k * 0.6) : k), 0, 6.29); ctx.fill(); }
      ctx.restore();
    }
    ctx.textAlign = 'center';
    for (const p of this.popups) {
      const k = p.age / p.life, pop = 1 + 0.45 * Math.exp(-p.age * 9);
      ctx.save(); ctx.globalAlpha = 1 - k * k; ctx.translate(p.x, p.y); ctx.scale(pop, pop);
      ctx.font = `900 ${p.size}px Verdana, sans-serif`;
      ctx.lineWidth = 5; ctx.strokeStyle = 'rgba(6,24,38,0.9)';
      ctx.strokeText(p.text, 0, 0); ctx.fillStyle = p.color; ctx.fillText(p.text, 0, 0);
      ctx.restore();
    }
  }
}
export const easeOutBack = t => 1 + 2.7 * Math.pow(t - 1, 3) + 1.7 * Math.pow(t - 1, 2);
export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export const lerp = (a, b, t) => a + (b - a) * t;
