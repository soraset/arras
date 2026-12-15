/* Pooled spark particles for muzzle and impact feedback. */
(function (A) {
  'use strict';

  A.Effects = class {
    constructor() {
      this.pool = new A.Pool(600, () => ({ x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 0, color: '' }));
    }
    burst(x, y, color, count, speed, dir, spread) {
      for (let i = 0; i < count; i++) {
        const p = this.pool.spawn();
        if (!p) return;
        const a = dir + A.rand(-spread, spread), s = speed * A.rand(0.35, 1);
        p.x = x; p.y = y;
        p.vx = Math.cos(a) * s; p.vy = Math.sin(a) * s;
        p.max = p.life = A.rand(0.18, 0.42);
        p.size = A.rand(3, 6);
        p.color = color;
      }
    }
    update(dt) {
      const drag = Math.exp(-6 * dt);
      for (let i = this.pool.count - 1; i >= 0; i--) {
        const p = this.pool.items[i];
        p.life -= dt;
        if (p.life <= 0) { this.pool.release(i); continue; }
        p.x += p.vx * dt; p.y += p.vy * dt;
        p.vx *= drag; p.vy *= drag;
      }
    }
    draw(ctx) {
      for (let i = 0; i < this.pool.count; i++) {
        const p = this.pool.items[i];
        ctx.globalAlpha = p.life / p.max;
        ctx.fillStyle = p.color;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
      }
      ctx.globalAlpha = 1;
    }
  };
})(window.Arena = window.Arena || {});
