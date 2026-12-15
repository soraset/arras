/* AI tanks: perception, target choice, steering, aiming, dodging, spawning and the boss. */
(function (A) {
  'use strict';

  const gun = (angle, length, width, offset = 0) => ({ angle, length, width, offset });

  // range: detection radius. keep: preferred fighting distance. flee: health fraction that triggers retreat.
  const TYPES = {
    basic: {
      color: '#f06478', stroke: '#9e3d4c', radius: 27, health: 60, xp: 110, contact: 24, damage: 5,
      range: 700, keep: 380, flee: 0.3, error: 0.14, reaction: 0.45, lead: 0.3, dodge: false,
      spec: { name: 'Raider', reload: 0.85, moveSpeed: 200, bulletSpeed: 520, bulletLife: 1.5, recoil: 14,
        barrels: [gun(0, 1.9, 0.78)] },
    },
    aggressive: {
      color: '#f59f45', stroke: '#a3662a', radius: 29, health: 80, xp: 200, contact: 35, damage: 5,
      range: 850, keep: 120, flee: 0, error: 0.12, reaction: 0.3, lead: 0.6, dodge: true,
      spec: { name: 'Charger', reload: 0.55, moveSpeed: 265, bulletSpeed: 560, bulletLife: 0.9, recoil: 10,
        barrels: [gun(0, 1.7, 0.6, -0.32), gun(0, 1.7, 0.6, 0.32)] },
    },
    sniper: {
      color: '#b08cff', stroke: '#6f55ab', radius: 26, health: 50, xp: 230, contact: 18, damage: 16,
      range: 1150, keep: 760, flee: 0.45, error: 0.05, reaction: 0.6, lead: 0.9, dodge: true,
      spec: { name: 'Marksman', reload: 2, moveSpeed: 185, bulletSpeed: 900, bulletLife: 1.4, recoil: 40,
        barrels: [gun(0, 2.6, 0.55)] },
    },
    boss: {
      color: '#e0475f', stroke: '#ffd166', radius: 80, health: 1500, xp: 3000, contact: 70, damage: 10,
      range: 1100, keep: 420, flee: 0, error: 0.08, reaction: 0.4, lead: 0.5, dodge: false,
      spec: { name: 'Warden', reload: 1.1, moveSpeed: 120, bulletSpeed: 430, bulletLife: 2.4, recoil: 4,
        barrels: [gun(0, 1.6, 0.55), gun(1.2566, 1.4, 0.34), gun(2.5133, 1.4, 0.34),
          gun(-2.5133, 1.4, 0.34), gun(-1.2566, 1.4, 0.34)] },
    },
  };
  A.ENEMY_TYPES = TYPES;

  const DETOURS = [0, 0.6, -0.6, 1.2, -1.2, 1.9, -1.9, 2.7];

  A.Enemy = class extends A.Tank {
    constructor(x, y, typeId, level) {
      const t = TYPES[typeId];
      super(x, y, t.spec, t.color, t.stroke);
      this.typeId = typeId;
      this.type = t;
      this.team = 2;
      this.radius = t.radius;
      // Tougher and harder-hitting as the player levels up.
      const toughness = 1 + 0.015 * (level - 1);
      this.health = this.maxHealth = t.health * toughness;
      this.bulletDamage = t.damage * (1 + 0.012 * (level - 1));
      this.bodyDamage = t.contact;
      this.xp = Math.round(t.xp * toughness);
      this.regenRate = typeId === 'boss' ? 0.004 : 0.03;
      this.state = 'wander';
      this.target = null;
      this.think = Math.random() * 0.15;
      this.seen = 0;           // time the target has been in view (reaction delay)
      this.alert = 0;          // remembers an attacker for a while
      this.lastX = x; this.lastY = y;
      this.waypoint = null;
      this.side = Math.random() < 0.5 ? -1 : 1;
      this.sideTimer = A.rand(1, 3);
      this.dodge = 0;
      this.dodgeX = 0; this.dodgeY = 0;
      this.stuck = 0;
      this.path = null;
      this.repath = 0;
      this.aimError = 0;
      this.playerHit = 0;
    }

    takeDamage(amount, source) {
      super.takeDamage(amount, source);
      if (!source || source.team === this.team) return;
      if (source.isPlayer) this.playerHit = 6;
      // Being shot reveals the shooter, even from beyond detection range.
      if (source.alive) {
        this.alert = 5;
        this.lastX = source.x; this.lastY = source.y;
      }
    }

    control(dt, world) {
      this.playerHit = Math.max(0, this.playerHit - dt);
      this.alert = Math.max(0, this.alert - dt);
      this.dodge = Math.max(0, this.dodge - dt);
      if ((this.sideTimer -= dt) <= 0) { this.side = -this.side; this.sideTimer = A.rand(1, 3); }
      if ((this.think -= dt) <= 0) {
        this.think = 0.15;
        this._perceive(world);
        if (this.type.dodge) this._watchBullets(world);
      }
      this._act(dt, world);
    }

    /** Target priority: a player in sight, then the last known attacker position, then nearby shapes. */
    _perceive(world) {
      const { player, arena } = world;
      this.target = null;
      if (player.alive && player.invulnerable <= 0) {
        const d = Math.hypot(player.x - this.x, player.y - this.y);
        const range = this.type.range * (this.alert > 0 ? 1.5 : 1);
        if (d < range && arena.segmentClear(this.x, this.y, player.x, player.y, 6)) {
          this.target = player;
          this.alert = Math.max(this.alert, 2.5);
          this.lastX = player.x; this.lastY = player.y;
          this.state = this.health / this.maxHealth < this.type.flee ? 'retreat' : 'fight';
          return;
        }
      } else {
        this.alert = 0;
      }
      if (this.alert > 0) { this.state = 'hunt'; return; }
      if (this.typeId !== 'boss') {
        let best = 420 * 420;
        const near = world.bodies.query(this.x - 420, this.y - 420, this.x + 420, this.y + 420);
        for (let i = 0; i < near.length; i++) {
          const s = near[i];
          if (s.team !== 0 || s.dead) continue;
          const d = (s.x - this.x) ** 2 + (s.y - this.y) ** 2;
          if (d < best && arena.segmentClear(this.x, this.y, s.x, s.y, 4)) { best = d; this.target = s; }
        }
      }
      this.state = this.target ? 'farm' : 'wander';
    }

    /** Side-steps the first incoming bullet that is on course to hit. */
    _watchBullets(world) {
      if (this.dodge > 0) return;
      const pool = world.projectiles.pool;
      for (let i = 0; i < pool.count; i++) {
        const b = pool.items[i];
        if (b.team === this.team) continue;
        const rx = this.x - b.x, ry = this.y - b.y;
        if (rx * rx + ry * ry > 320 * 320) continue;
        const v = Math.hypot(b.vx, b.vy) || 1;
        const along = (rx * b.vx + ry * b.vy) / v;
        const across = (b.vx * ry - b.vy * rx) / v;
        if (along <= 0 || Math.abs(across) > this.radius + b.radius + 12) continue;
        const s = across >= 0 ? 1 : -1;
        this.dodgeX = (-b.vy / v) * s;
        this.dodgeY = (b.vx / v) * s;
        this.dodge = 0.3;
        return;
      }
    }

    _act(dt, world) {
      const t = this.type, it = this.intent, target = this.target;
      let mx = 0, my = 0, aim = null;
      it.fire = false;

      if (target && !target.dead) {
        const dx = target.x - this.x, dy = target.y - this.y;
        const d = Math.hypot(dx, dy) || 1;
        const ux = dx / d, uy = dy / d;
        // Lead the shot by part of the target's velocity.
        const flight = (d / this.spec.bulletSpeed) * t.lead;
        aim = Math.atan2(dy + target.vy * flight, dx + target.vx * flight);
        this.seen += dt;
        it.fire = this.seen > t.reaction && d < this.spec.bulletSpeed * this.spec.bulletLife;

        if (this.state === 'retreat') { mx = -ux; my = -uy; }
        else if (this.state === 'farm') { if (d > 260) { mx = ux; my = uy; } }
        else {
          const push = A.clamp((d - t.keep) / 160, -1, 1);
          const strafe = d < t.keep * 1.6 + 120 ? 0.8 * this.side : 0;
          mx = ux * push - uy * strafe;
          my = uy * push + ux * strafe;
        }
      } else {
        this.seen = 0;
        let gx, gy;
        if (this.state === 'hunt') { gx = this.lastX; gy = this.lastY; }
        else {
          if (!this.waypoint || Math.hypot(this.waypoint.x - this.x, this.waypoint.y - this.y) < 80) {
            this.waypoint = world.spawner.waypointFor(this, world);
          }
          gx = this.waypoint.x; gy = this.waypoint.y;
        }
        const d = Math.hypot(gx - this.x, gy - this.y);
        if (d > 40) {
          const next = this._route(dt, gx, gy, world.arena);
          mx = next.x - this.x; my = next.y - this.y;
          aim = Math.atan2(my, mx);
        }
        else if (this.state === 'hunt') this.alert = 0;
      }

      // The boss never strays far from its ground.
      if (this.typeId === 'boss') {
        const site = world.arena.bossSites[0];
        const dx = site.x - this.x, dy = site.y - this.y, d = Math.hypot(dx, dy);
        if (d > 800) { mx = dx / d; my = dy / d; }
        this.spec = this.health < this.maxHealth / 2 ? world.spawner.enragedBoss : t.spec;
      }

      if (this.dodge > 0) { mx = this.dodgeX; my = this.dodgeY; }
      this._steer(dt, mx, my, world.arena);

      if (aim !== null) {
        if (Math.random() < dt * 2) this.aimError = A.rand(-t.error, t.error);
        const turn = this.typeId === 'boss' ? 2.5 : 9;
        it.angle = A.lerpAngle(this.angle, aim + this.aimError, A.damp(turn, dt));
      }
    }

    /** The point to drive at: the goal itself, or the next corner of a path around walls. */
    _route(dt, gx, gy, arena) {
      const goal = { x: gx, y: gy };
      const pad = Math.min(this.radius, 30) - 3;
      this.repath -= dt;
      if (this.repath <= 0) {
        this.repath = A.rand(0.6, 0.9);
        this.path = arena.segmentClear(this.x, this.y, gx, gy, pad) ? null : arena.findPath(this.x, this.y, gx, gy);
      }
      const path = this.path;
      if (!path || !path.length) return goal;
      // Drop corners already reached or that can be cut.
      while (path.length > 1 && (Math.hypot(path[0].x - this.x, path[0].y - this.y) < 30 ||
          arena.segmentClear(this.x, this.y, path[1].x, path[1].y, pad))) path.shift();
      return path[0];
    }

    /** Probes ahead and takes the first heading that is not blocked by a wall. */
    _steer(dt, mx, my, arena) {
      const it = this.intent;
      it.mx = 0; it.my = 0;
      const len = Math.hypot(mx, my);
      if (len < 0.05) { this.stuck = 0; return; }
      const want = Math.atan2(my, mx);
      const reach = Math.min(this.radius + 90, Math.max(20, len > 2 ? len : Infinity));
      for (let i = 0; i < DETOURS.length; i++) {
        const a = want + DETOURS[i] * this.side;
        const x = this.x + Math.cos(a) * reach, y = this.y + Math.sin(a) * reach;
        if (x < this.radius || y < this.radius || x > arena.size - this.radius || y > arena.size - this.radius) continue;
        if (!arena.segmentClear(this.x, this.y, x, y, this.radius - 3)) continue;
        it.mx = Math.cos(a); it.my = Math.sin(a);
        break;
      }
      // Wedged: try the other way round and pick a new destination.
      this.stuck = Math.hypot(this.vx, this.vy) < 30 ? this.stuck + dt : 0;
      if (this.stuck > 0.8) { this.stuck = 0; this.side = -this.side; this.waypoint = null; }
    }
  };

  /** Keeps the arena populated; the mix and numbers grow with the player's level. */
  A.Spawner = class {
    constructor() {
      this.enabled = true;
      this.timer = 0;
      this.bossTimer = 0;
      const boss = TYPES.boss.spec;
      this.enragedBoss = Object.assign({}, boss, { reload: boss.reload * 0.6, moveSpeed: boss.moveSpeed * 1.4 });
    }
    wanted(level) { return Math.min(18, 8 + Math.floor(level / 4)); }
    pickType(level) {
      const roll = Math.random();
      if (level >= 10 && roll < 0.22) return 'sniper';
      if (level >= 5 && roll < 0.52) return 'aggressive';
      return 'basic';
    }
    /** A clear point away from the player and the spawn zones. */
    findSpot(world, radius, keepAway) {
      const { arena, player } = world;
      for (let i = 0; i < 40; i++) {
        const x = A.rand(120, arena.size - 120), y = A.rand(120, arena.size - 120);
        if (arena.hits(x, y, radius + 20)) continue;
        if (arena.spawnZones.some((z) => Math.hypot(x - z.x, y - z.y) < z.r + 150)) continue;
        if (Math.hypot(x - player.x, y - player.y) < keepAway) continue;
        return { x, y };
      }
      return null;
    }
    waypointFor(enemy, world) {
      const arena = world.arena;
      if (enemy.typeId === 'boss') {
        const s = arena.bossSites[0];
        return { x: s.x + A.rand(-300, 300), y: s.y + A.rand(-300, 300) };
      }
      // Half of the patrols drift towards the player's part of the map so the arena stays busy.
      const p = world.player, near = p.alive && Math.random() < 0.5;
      for (let i = 0; i < 10; i++) {
        const x = A.clamp(near ? p.x + A.rand(-900, 900) : enemy.x + A.rand(-900, 900), 100, arena.size - 100);
        const y = A.clamp(near ? p.y + A.rand(-900, 900) : enemy.y + A.rand(-900, 900), 100, arena.size - 100);
        if (!arena.hits(x, y, 60)) return { x, y };
      }
      return { x: arena.size / 2, y: arena.size / 2 };
    }
    spawn(world, typeId, keepAway = 1100) {
      const level = world.player.progress.level;
      const spot = typeId === 'boss' ? world.arena.bossSites[0]
        : this.findSpot(world, TYPES[typeId].radius, keepAway);
      if (!spot) return null;
      const e = new A.Enemy(spot.x, spot.y, typeId, level);
      world.enemies.push(e);
      return e;
    }
    populate(world) {
      for (let i = 0; i < this.wanted(1); i++) this.spawn(world, 'basic');
    }
    update(dt, world) {
      if (!this.enabled) return;
      const level = world.player.progress.level;
      let boss = false, count = 0;
      for (const e of world.enemies) { if (e.typeId === 'boss') boss = true; else count++; }
      this.timer -= dt;
      if (count < this.wanted(level) && this.timer <= 0) {
        this.spawn(world, this.pickType(level));
        this.timer = 1.5;
      }
      this.bossTimer = Math.max(0, this.bossTimer - dt);
      const site = world.arena.bossSites[0];
      if (!boss && level >= 10 && this.bossTimer === 0 &&
          Math.hypot(world.player.x - site.x, world.player.y - site.y) > 900) {
        this.spawn(world, 'boss');
        world.announce('The Warden has arrived at the boss ground');
      }
    }
  };
})(window.Arena = window.Arena || {});
