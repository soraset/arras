/* Neutral destructible geometry. A fixed set of objects is recycled, never reallocated. */
(function (A) {
  'use strict';

  const TYPES = {
    square:   { sides: 4, radius: 22, health: 10,  xp: 10,  contact: 14, color: '#f2d45c', stroke: '#a8922f' },
    triangle: { sides: 3, radius: 25, health: 30,  xp: 30,  contact: 18, color: '#ff8fb1', stroke: '#ab5070' },
    pentagon: { sides: 5, radius: 42, health: 100, xp: 130, contact: 24, color: '#7d8cf5', stroke: '#4c57a8' },
  };
  A.SHAPE_TYPES = TYPES;

  class Shape {
    constructor() { this.team = 0; this.dead = true; this.settled = true; this.respawn = 0; }
    place(x, y, typeId) {
      const t = TYPES[typeId];
      this.type = t;
      this.x = this.px = x;
      this.y = this.py = y;
      this.vx = this.vy = 0;
      this.radius = t.radius;
      this.health = this.maxHealth = t.health;
      this.xp = t.xp;
      this.bodyDamage = t.contact;
      this.angle = this.pangle = A.rand(0, A.TAU);
      this.spin = A.rand(-0.5, 0.5);
      this.drift = A.rand(0, A.TAU);
      this.flash = 0;
      this.playerHit = 0;
      this.dead = false;
      this.settled = false;
    }
    takeDamage(amount, source) {
      if (this.dead) return;
      this.health -= amount;
      this.flash = 0.08;
      if (source && source.isPlayer) this.playerHit = 6;
      if (this.health <= 0) this.dead = true;
    }
    update(dt, arena) {
      this.px = this.x; this.py = this.y; this.pangle = this.angle;
      this.angle += this.spin * dt;
      this.flash = Math.max(0, this.flash - dt);
      this.playerHit = Math.max(0, this.playerHit - dt);
      // Knockback decays back to a slow drift.
      const k = A.damp(3, dt);
      this.vx += (Math.cos(this.drift) * 8 - this.vx) * k;
      this.vy += (Math.sin(this.drift) * 8 - this.vy) * k;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      arena.resolveBody(this);
    }
    draw(ctx, alpha) {
      const x = A.lerp(this.px, this.x, alpha), y = A.lerp(this.py, this.y, alpha);
      const a = A.lerp(this.pangle, this.angle, alpha);
      const n = this.type.sides, r = this.radius * 1.15;
      ctx.beginPath();
      for (let i = 0; i < n; i++) {
        const t = a + (i / n) * A.TAU;
        ctx[i ? 'lineTo' : 'moveTo'](x + Math.cos(t) * r, y + Math.sin(t) * r);
      }
      ctx.closePath();
      ctx.fillStyle = this.flash > 0 ? '#ffffff' : this.type.color;
      ctx.strokeStyle = this.type.stroke;
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.fill();
      ctx.stroke();
    }
  }

  A.Shapes = class {
    constructor(count) {
      this.list = Array.from({ length: count }, () => new Shape());
    }
    /** Fills the arena at start-up. */
    populate(world) { for (const s of this.list) this._place(s, world, 0); }
    _place(shape, world, keepAway) {
      const { arena, player } = world;
      for (let tries = 0; tries < 30; tries++) {
        const x = A.rand(80, arena.size - 80), y = A.rand(80, arena.size - 80);
        if (arena.hits(x, y, 70)) continue;
        if (arena.spawnZones.some((z) => Math.hypot(x - z.x, y - z.y) < z.r)) continue;
        if (keepAway && Math.hypot(x - player.x, y - player.y) < keepAway) continue;
        const roll = Math.random();
        shape.place(x, y, roll < 0.64 ? 'square' : roll < 0.9 ? 'triangle' : 'pentagon');
        return true;
      }
      return false;
    }
    update(dt, world) {
      for (const s of this.list) {
        if (!s.dead) s.update(dt, world.arena);
        else if ((s.respawn -= dt) <= 0) this._place(s, world, 1100);
      }
    }
    draw(ctx, alpha, view) {
      for (const s of this.list) {
        if (s.dead || s.x < view.x0 - 60 || s.x > view.x1 + 60 || s.y < view.y0 - 60 || s.y > view.y1 + 60) continue;
        s.draw(ctx, alpha);
      }
    }
  };
})(window.Arena = window.Arena || {});
