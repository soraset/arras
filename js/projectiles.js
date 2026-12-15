/* Pooled bullets with swept wall and target collision. */
(function (A) {
  'use strict';

  const FADE = 0.15;

  A.Projectiles = class {
    constructor(arena, effects) {
      this.arena = arena;
      this.effects = effects;
      this.pool = new A.Pool(800, () => ({
        x: 0, y: 0, px: 0, py: 0, vx: 0, vy: 0, radius: 0, life: 0, color: '', stroke: '', owner: null,
        team: 0, damage: 0, hitsLeft: 1, last: null,
      }));
    }

    fire(owner, x, y, angle, speed, radius, life) {
      // A muzzle pressed into a wall sparks instead of firing through it.
      if (this.arena.hits(x, y, radius)) { this._impact(x, y, angle, owner.color); return null; }
      const b = this.pool.spawn();
      if (!b) return null;
      b.owner = owner;
      b.team = owner.team;
      b.damage = owner.bulletDamage;
      b.hitsLeft = owner.bulletPenetration;
      b.last = null;
      b.x = b.px = x;
      b.y = b.py = y;
      b.vx = Math.cos(angle) * speed;
      b.vy = Math.sin(angle) * speed;
      b.radius = radius;
      b.life = life;
      b.color = owner.color;
      b.stroke = owner.stroke;
      return b;
    }

    _impact(x, y, travelAngle, color) {
      this.effects.burst(x, y, color, 6, 260, travelAngle + Math.PI, 1.1);
    }

    /** Damages the first new opposing body under the bullet. Returns true once the bullet is used up. */
    _strike(b, bodies) {
      const near = bodies.query(b.x - b.radius, b.y - b.radius, b.x + b.radius, b.y + b.radius);
      for (let i = 0; i < near.length; i++) {
        const o = near[i];
        if (o.team === b.team || o.dead || o === b.last) continue;
        const dx = o.x - b.x, dy = o.y - b.y, reach = o.radius + b.radius;
        if (dx * dx + dy * dy >= reach * reach) continue;
        o.takeDamage(b.damage, b.owner);
        // Heavier bodies are shoved less.
        const shove = 2200 / (o.radius * o.radius);
        o.vx += b.vx * shove * 0.05;
        o.vy += b.vy * shove * 0.05;
        b.last = o;
        this._impact(b.x, b.y, Math.atan2(b.vy, b.vx), b.color);
        if (--b.hitsLeft <= 0) return true;
      }
      return false;
    }

    update(dt, bodies) {
      for (let i = this.pool.count - 1; i >= 0; i--) {
        const b = this.pool.items[i];
        b.px = b.x; b.py = b.y;
        b.life -= dt;
        if (b.life <= 0) { this.pool.release(i); continue; }
        // Sub-step so fast bullets cannot skip over an obstacle.
        const steps = Math.max(1, Math.ceil((Math.hypot(b.vx, b.vy) * dt) / b.radius));
        const sx = (b.vx * dt) / steps, sy = (b.vy * dt) / steps;
        for (let s = 0; s < steps; s++) {
          b.x += sx; b.y += sy;
          if (this.arena.hits(b.x, b.y, b.radius)) {
            this._impact(b.x, b.y, Math.atan2(b.vy, b.vx), b.color);
            this.pool.release(i);
            break;
          }
          if (bodies && this._strike(b, bodies)) { this.pool.release(i); break; }
        }
      }
    }

    draw(ctx, alpha, view) {
      ctx.lineWidth = 3.5;
      for (let i = 0; i < this.pool.count; i++) {
        const b = this.pool.items[i];
        const x = A.lerp(b.px, b.x, alpha), y = A.lerp(b.py, b.y, alpha);
        if (x < view.x0 || x > view.x1 || y < view.y0 || y > view.y1) continue;
        ctx.globalAlpha = Math.min(1, b.life / FADE);
        ctx.beginPath();
        ctx.arc(x, y, b.radius, 0, A.TAU);
        ctx.fillStyle = b.color;
        ctx.strokeStyle = b.stroke;
        ctx.fill();
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  };
})(window.Arena = window.Arena || {});
