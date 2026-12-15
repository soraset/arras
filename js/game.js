/* Bootstrap, camera, fixed-timestep loop, world update, pause, death and HUD. */
(function (A) {
  'use strict';

  const STEP = 1 / 60;
  const $ = (id) => document.getElementById(id);

  class Camera {
    constructor(x, y) {
      this.x = x; this.y = y;
      this.zoom = 1; this.width = 1; this.height = 1;
    }
    resize(width, height) {
      this.width = width;
      this.height = height;
      this.zoom = A.clamp(Math.max(width / 1600, height / 900), 0.5, 1.6);
    }
    follow(tx, ty, dt) {
      const k = A.damp(7, dt);
      this.x += (tx - this.x) * k;
      this.y += (ty - this.y) * k;
    }
    toWorld(sx, sy) {
      return {
        x: this.x + (sx - this.width / 2) / this.zoom,
        y: this.y + (sy - this.height / 2) / this.zoom,
      };
    }
  }

  class Game {
    constructor(canvas) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d', { alpha: false });
      this.input = new A.Input(canvas);
      this.arena = new A.Arena();
      this.effects = new A.Effects();
      this.projectiles = new A.Projectiles(this.arena, this.effects);
      const spawn = this.arena.randomSpawn();
      this.player = new A.Player(spawn.x, spawn.y);
      // Face the middle of the arena until the mouse takes over.
      this.player.intent.angle = Math.atan2(this.arena.size / 2 - spawn.y, this.arena.size / 2 - spawn.x);
      this.player.angle = this.player.pangle = this.player.intent.angle;
      this.camera = new Camera(spawn.x, spawn.y);
      this.bodies = new A.StaticGrid(this.arena.size, 200);   // refilled every step
      this.shapes = new A.Shapes(320);
      this.enemies = [];
      this.spawner = new A.Spawner();
      this.kills = 0;
      this.deadFor = 0;
      this.noticeFor = 0;
      this.shapes.populate(this);
      this.spawner.populate(this);
      A.indexBodies(this);
      this.view = { x0: 0, y0: 0, x1: 0, y1: 0 };
      this.paused = false;
      this.last = 0;
      this.accumulator = 0;
      this.frames = 0;
      this.fpsTime = 0;
      this.fps = 0;

      this.input.onPress('KeyE', () => this.toggle('autoFire', 'autofire'));
      this.input.onPress('KeyC', () => this.toggle('autoSpin', 'autospin'));
      this.input.onPress('KeyP', () => this.setPaused(!this.paused));
      this.input.onPress('Escape', () => this.setPaused(!this.paused));
      $('resume').addEventListener('click', () => this.setPaused(false));
      $('respawn').addEventListener('click', () => this.respawn());
      window.addEventListener('resize', () => this.resize());
      window.addEventListener('blur', () => this.setPaused(true));
      document.addEventListener('visibilitychange', () => { if (document.hidden) this.setPaused(true); });
      if (window.matchMedia('(pointer: coarse)').matches) $('touch-note').hidden = false;

      this.resize();
      requestAnimationFrame((t) => this.frame(t));
    }

    toggle(prop, id) {
      if (this.paused) return;
      const on = (this.player[prop] = !this.player[prop]);
      $(id).textContent = on ? 'on' : 'off';
      $(id).classList.toggle('on', on);
    }

    setPaused(paused) {
      this.paused = paused;
      this.input.reset();
      $('pause').hidden = !paused;
      if (paused) $('resume').focus();
      else this.canvas.focus();
    }

    resize() {
      this.dpr = Math.min(window.devicePixelRatio || 1, 2);
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
      this.canvas.width = Math.round(w * this.dpr);
      this.canvas.height = Math.round(h * this.dpr);
      this.camera.resize(w, h);
    }

    update(dt) {
      const player = this.player;
      if (player.alive) {
        player.control(dt, this.input, this.camera);
        player.update(dt, this);
      } else {
        this.deadFor += dt;
        // Short delay so a held or mashed Space cannot respawn by accident.
        const button = $('respawn');
        if (button.disabled && this.deadFor > 1) { button.disabled = false; button.focus(); }
      }
      for (const e of this.enemies) {
        e.control(dt, this);
        e.update(dt, this);
      }
      this.shapes.update(dt, this);
      A.collideBodies(dt, this);
      this.projectiles.update(dt, this.bodies);
      A.settleDeaths(this);
      this.spawner.update(dt, this);
      this.effects.update(dt);
      if (this.noticeFor > 0 && (this.noticeFor -= dt) <= 0) $('notice').textContent = '';
    }

    announce(text) {
      $('notice').textContent = text;
      this.noticeFor = 3;
    }

    reward(xp) {
      const p = this.player;
      if (!p.alive) return;
      if (p.progress.add(xp)) {
        p.applyLevel();
        this.effects.burst(p.x, p.y, '#6fdc8c', 40, 420, 0, Math.PI);
        this.announce(`Level ${p.progress.level}`);
      }
    }

    killPlayer() {
      const p = this.player;
      p.deathHandled = true;
      this.deadFor = 0;
      this.effects.burst(p.x, p.y, p.color, 40, 420, 0, Math.PI);
      $('summary').textContent =
        `Level ${p.progress.level} with ${p.progress.xp} XP and ${this.kills} tank kills. ` +
        `You respawn with half your XP.`;
      $('respawn').disabled = true;
      $('death').hidden = false;
    }

    respawn() {
      const p = this.player;
      if (p.alive) return;
      const spot = this.arena.randomSpawn();
      p.respawn(spot.x, spot.y);
      // Nothing may be waiting on the spawn point.
      this.enemies = this.enemies.filter((e) => e.typeId === 'boss' || Math.hypot(e.x - spot.x, e.y - spot.y) > 1200);
      this.camera.x = spot.x;
      this.camera.y = spot.y;
      this.input.reset();
      $('death').hidden = true;
      this.canvas.focus();
    }

    frame(time) {
      const elapsed = Math.min(0.1, this.last ? (time - this.last) / 1000 : 0);
      this.last = time;
      if (!this.paused) {
        this.accumulator += elapsed;
        while (this.accumulator >= STEP) {
          this.update(STEP);
          this.accumulator -= STEP;
        }
      }
      const alpha = this.accumulator / STEP;
      const p = this.player;
      if (!this.paused) this.camera.follow(A.lerp(p.px, p.x, alpha), A.lerp(p.py, p.y, alpha), elapsed);
      this.render(alpha);
      this.updateHud(elapsed);
      requestAnimationFrame((t) => this.frame(t));
    }

    render(alpha) {
      const { ctx, camera, view, dpr } = this;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = '#0b0e14';
      ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);

      const s = camera.zoom * dpr;
      ctx.setTransform(s, 0, 0, s,
        this.canvas.width / 2 - camera.x * s, this.canvas.height / 2 - camera.y * s);
      const hw = camera.width / 2 / camera.zoom + 40, hh = camera.height / 2 / camera.zoom + 40;
      view.x0 = camera.x - hw; view.x1 = camera.x + hw;
      view.y0 = camera.y - hh; view.y1 = camera.y + hh;

      this.arena.draw(ctx, view);
      this.shapes.draw(ctx, alpha, view);
      this.projectiles.draw(ctx, alpha, view);
      const inView = (o) => o.x > view.x0 - 200 && o.x < view.x1 + 200 && o.y > view.y0 - 200 && o.y < view.y1 + 200;
      for (const e of this.enemies) if (inView(e)) e.draw(ctx, alpha);
      if (this.player.alive) this.player.draw(ctx, alpha);
      this.effects.draw(ctx);
      for (const s of this.shapes.list) if (!s.dead && inView(s)) A.drawHealthBar(ctx, s, alpha);
      for (const e of this.enemies) if (inView(e)) A.drawHealthBar(ctx, e, alpha);
      if (this.player.alive) A.drawHealthBar(ctx, this.player, alpha);
    }

    updateStatus() {
      const p = this.player, g = p.progress;
      $('hp-fill').style.width = `${(100 * p.health) / p.maxHealth}%`;
      $('hp-text').textContent = `${Math.ceil(p.health)} / ${Math.round(p.maxHealth)} HP`;
      $('xp-fill').style.width = `${100 * g.fraction()}%`;
      $('xp-text').textContent = g.level >= A.MAX_LEVEL
        ? `Level ${g.level} (max)`
        : `Level ${g.level}: ${g.xp - A.xpForLevel(g.level)} / ${A.xpForLevel(g.level + 1) - A.xpForLevel(g.level)} XP`;
      $('tally').textContent = `${p.spec.name} · ${this.kills} kills · ${g.points} upgrade points banked`;
    }

    updateHud(elapsed) {
      this.updateStatus();
      this.frames++;
      this.fpsTime += elapsed;
      if (this.fpsTime < 0.25) return;
      this.fps = Math.round(this.frames / this.fpsTime);
      this.frames = 0;
      this.fpsTime = 0;
      $('stats').textContent =
        `${this.player.spec.name}\n` +
        `x ${Math.round(this.player.x)}  y ${Math.round(this.player.y)}\n` +
        `bullets ${this.projectiles.pool.count}\n` +
        `${this.fps} fps`;
    }
  }

  A.game = new Game($('game'));
})(window.Arena = window.Arena || {});
