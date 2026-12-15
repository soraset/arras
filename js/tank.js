/* Base tank: movement physics, barrels, firing, recoil and drawing. Enemies will extend this. */
(function (A) {
  'use strict';

  // Stage 3 adds more classes as data; lengths and widths are multiples of the body radius.
  A.TANK_CLASSES = {
    tank: {
      name: 'Tank',
      reload: 0.32,          // seconds between shots
      moveSpeed: 330,        // world units per second
      bulletSpeed: 720,
      bulletLife: 1.25,
      recoil: 26,            // backwards impulse per shot
      barrels: [{ angle: 0, offset: 0, length: 1.9, width: 0.78 }],
    },
  };

  A.Tank = class {
    constructor(x, y, classId, color, stroke) {
      this.x = this.px = x;
      this.y = this.py = y;
      this.vx = 0;
      this.vy = 0;
      this.radius = 28;
      this.angle = this.pangle = 0;
      this.color = color;
      this.stroke = stroke;
      this.cooldown = 0;
      // What the controller (human or AI) wants this step.
      this.intent = { mx: 0, my: 0, angle: 0, fire: false };
      this.team = 1;
      this.health = this.maxHealth = 100;
      this.bulletDamage = 20;
      this.bulletPenetration = 1;   // targets a bullet can strike before breaking
      this.bodyDamage = 30;         // per second of contact
      this.regenRate = 0.06;        // fraction of max health per second once out of combat
      this.invulnerable = 0;
      this.sinceHit = 99;
      this.flash = 0;
      this.dead = false;
      this.setClass(classId);
    }

    get alive() { return !this.dead; }

    takeDamage(amount) {
      if (this.dead || this.invulnerable > 0) return;
      this.health -= amount;
      this.sinceHit = 0;
      this.flash = 0.08;
      if (this.health <= 0) { this.health = 0; this.dead = true; }
    }

    regenerate(dt) {
      this.sinceHit += dt;
      this.flash = Math.max(0, this.flash - dt);
      this.invulnerable = Math.max(0, this.invulnerable - dt);
      // A trickle during combat, full speed after four quiet seconds.
      const rate = this.sinceHit > 4 ? this.regenRate : this.regenRate * 0.12;
      this.health = Math.min(this.maxHealth, this.health + this.maxHealth * rate * dt);
    }

    setClass(classId) {
      this.spec = typeof classId === 'string' ? A.TANK_CLASSES[classId] : classId;
      this.kick = this.spec.barrels.map(() => 0);
    }

    update(dt, world) {
      const { mx, my, angle, fire } = this.intent;
      this.px = this.x; this.py = this.y; this.pangle = this.angle;
      this.angle = angle;

      const len = Math.hypot(mx, my) || 1;     // diagonals are no faster
      const k = A.damp(8, dt);
      this.vx += ((mx / len) * this.spec.moveSpeed - this.vx) * k;
      this.vy += ((my / len) * this.spec.moveSpeed - this.vy) * k;
      this.x += this.vx * dt;
      this.y += this.vy * dt;
      world.arena.resolveBody(this);
      this.regenerate(dt);

      for (let i = 0; i < this.kick.length; i++) this.kick[i] *= Math.exp(-12 * dt);
      this.cooldown = Math.max(0, this.cooldown - dt);
      if (fire && this.cooldown === 0) this.shoot(world);
    }

    shoot(world) {
      const { barrels, bulletSpeed, bulletLife, recoil, reload } = this.spec;
      this.cooldown = reload;
      this.invulnerable = 0;        // firing gives up spawn protection
      for (let i = 0; i < barrels.length; i++) {
        const b = barrels[i];
        const a = this.angle + b.angle;
        const cos = Math.cos(a), sin = Math.sin(a);
        const reach = b.length * this.radius, side = b.offset * this.radius;
        const x = this.x + cos * reach - sin * side;
        const y = this.y + sin * reach + cos * side;
        const size = (b.width * this.radius) / 2;
        world.projectiles.fire(this, x, y, a, bulletSpeed, size, bulletLife);
        this.kick[i] = 8;
        this.vx -= cos * recoil;
        this.vy -= sin * recoil;
      }
    }

    draw(ctx, alpha) {
      const x = A.lerp(this.px, this.x, alpha), y = A.lerp(this.py, this.y, alpha);
      const r = this.radius;

      ctx.beginPath();
      ctx.arc(x + 6, y + 8, r, 0, A.TAU);
      ctx.fillStyle = 'rgba(0,0,0,0.28)';
      ctx.fill();

      ctx.save();
      ctx.globalAlpha = this.invulnerable > 0 && Math.floor(this.invulnerable * 8) % 2 ? 0.45 : 1;
      ctx.translate(x, y);
      ctx.rotate(A.lerpAngle(this.pangle, this.angle, alpha));
      ctx.lineWidth = 4;
      ctx.lineJoin = 'round';
      ctx.fillStyle = '#9aa3b5';
      ctx.strokeStyle = '#676f80';
      for (let i = 0; i < this.spec.barrels.length; i++) {
        const b = this.spec.barrels[i];
        ctx.save();
        ctx.rotate(b.angle);
        const h = b.width * r;
        const top = b.offset * r - h / 2;
        ctx.fillRect(0, top, b.length * r - this.kick[i], h);
        ctx.strokeRect(0, top, b.length * r - this.kick[i], h);
        ctx.restore();
      }
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, A.TAU);
      ctx.fillStyle = this.flash > 0 ? '#ffffff' : this.color;
      ctx.strokeStyle = this.stroke;
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  };
})(window.Arena = window.Arena || {});
