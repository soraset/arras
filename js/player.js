/* Human-controlled tank: turns input into movement, aim and fire intent. */
(function (A) {
  'use strict';

  const SPIN_SPEED = 2.2; // radians per second

  A.Player = class extends A.Tank {
    constructor(x, y) {
      super(x, y, 'tank', '#35c4e8', '#1c87a3');
      this.autoFire = false;
      this.autoSpin = false;
      this.isPlayer = true;
      this.progress = new A.Progress();
      this.invulnerable = 3;
    }

    /** Max health grows with level; the gain is added to current health too. */
    applyLevel() {
      const max = 100 + 3 * (this.progress.level - 1);
      this.health = Math.min(max, this.health + Math.max(0, max - this.maxHealth));
      this.maxHealth = max;
      this.bulletDamage = 20 + 0.25 * (this.progress.level - 1);
    }

    respawn(x, y) {
      this.progress.reset(Math.floor(this.progress.xp / 2));
      this.x = this.px = x;
      this.y = this.py = y;
      this.vx = this.vy = this.cooldown = this.flash = 0;
      this.kick.fill(0);
      this.dead = this.deathHandled = false;
      this.maxHealth = this.health = 100;
      this.applyLevel();
      this.health = this.maxHealth;
      this.invulnerable = 3;
      this.sinceHit = 99;
    }

    control(dt, input, camera) {
      const it = this.intent;
      it.mx = (input.isDown('KeyD', 'ArrowRight') ? 1 : 0) - (input.isDown('KeyA', 'ArrowLeft') ? 1 : 0);
      it.my = (input.isDown('KeyS', 'ArrowDown') ? 1 : 0) - (input.isDown('KeyW', 'ArrowUp') ? 1 : 0);
      if (this.autoSpin) {
        it.angle = this.angle + SPIN_SPEED * dt;
      } else if (input.hasMouse) {
        const w = camera.toWorld(input.mouseX, input.mouseY);
        it.angle = Math.atan2(w.y - this.y, w.x - this.x);
      }
      // Every source only raises the same flag, so the reload in Tank.update caps them all.
      it.fire = input.mouseDown || input.clicked || this.autoFire ||
        input.isDown('Space') || input.spaceTapped;
      input.spaceTapped = false;
      // A quick tap during reload stays queued until the shot goes out.
      if (this.cooldown <= dt) input.clicked = false;
    }
  };
})(window.Arena = window.Arena || {});
