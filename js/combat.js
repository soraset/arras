/* Body contact, health bars and death rewards. */
(function (A) {
  'use strict';

  /** Rebuilds the broad-phase grid from everything that can be hit. */
  A.indexBodies = function (world) {
    const g = world.bodies;
    g.clear();
    const add = (o) => g.insert(o, o.x - o.radius, o.y - o.radius, o.x + o.radius, o.y + o.radius);
    if (world.player.alive) add(world.player);
    for (const e of world.enemies) if (!e.dead) add(e);
    for (const s of world.shapes.list) if (!s.dead) add(s);
  };

  function push(a, b, dt, world) {
    let dx = b.x - a.x, dy = b.y - a.y;
    let d = Math.hypot(dx, dy);
    const overlap = a.radius + b.radius - d;
    if (overlap <= 0) return;
    if (!d) { dx = 1; dy = 0; d = 1; }
    const nx = dx / d, ny = dy / d;
    const ma = a.radius * a.radius, mb = b.radius * b.radius;
    const shareA = mb / (ma + mb), shareB = 1 - shareA;
    a.x -= nx * overlap * shareA; a.y -= ny * overlap * shareA;
    b.x += nx * overlap * shareB; b.y += ny * overlap * shareB;
    const kick = 900 * dt;
    a.vx -= nx * kick * shareA * 2; a.vy -= ny * kick * shareA * 2;
    b.vx += nx * kick * shareB * 2; b.vy += ny * kick * shareB * 2;
    // Pushing must never leave a body inside a wall.
    world.arena.resolveBody(a);
    world.arena.resolveBody(b);

    if (a.team === b.team) return;
    // Enemies do not grind themselves down on shapes.
    if (!(a.team === 2 && b.team === 0)) a.takeDamage(b.bodyDamage * dt, b);
    if (!(b.team === 2 && a.team === 0)) b.takeDamage(a.bodyDamage * dt, a);
  }

  A.collideBodies = function (dt, world) {
    A.indexBodies(world);
    const grid = world.bodies;
    for (let c = 0; c < grid.cells.length; c++) {
      const cell = grid.cells[c];
      for (let i = 0; i < cell.length; i++) {
        for (let j = i + 1; j < cell.length; j++) {
          const a = cell[i], b = cell[j];
          if (a.dead || b.dead) continue;
          // A pair can share several cells: handle it only in the one holding its overlap corner.
          const ox = Math.max(a.x - a.radius, b.x - b.radius);
          const oy = Math.max(a.y - a.radius, b.y - b.radius);
          if (grid._index(oy) * grid.cols + grid._index(ox) !== c) continue;
          push(a, b, dt, world);
        }
      }
    }
  };

  A.drawHealthBar = function (ctx, o, alpha) {
    if (o.health >= o.maxHealth) return;
    const x = A.lerp(o.px, o.x, alpha), y = A.lerp(o.py, o.y, alpha);
    const w = o.radius * 2, f = Math.max(0, o.health / o.maxHealth);
    const top = y + o.radius + 12;
    ctx.fillStyle = '#05070b';
    ctx.fillRect(x - w / 2 - 2, top - 2, w + 4, 10);
    ctx.fillStyle = f > 0.5 ? '#6fdc8c' : f > 0.25 ? '#f2d45c' : '#f06478';
    ctx.fillRect(x - w / 2, top, w * f, 6);
  };

  /** Removes the dead, pays out XP and handles the player's death. */
  A.settleDeaths = function (world) {
    const { player, effects } = world;
    for (const s of world.shapes.list) {
      if (!s.dead || s.settled) continue;
      s.settled = true;
      effects.burst(s.x, s.y, s.type.color, 10, 240, 0, Math.PI);
      if (s.playerHit > 0) world.reward(s.xp);
      s.respawn = A.rand(4, 10);
    }
    const list = world.enemies;
    for (let i = list.length - 1; i >= 0; i--) {
      const e = list[i];
      if (!e.dead) continue;
      effects.burst(e.x, e.y, e.color, e.typeId === 'boss' ? 120 : 28, e.typeId === 'boss' ? 700 : 380, 0, Math.PI);
      if (e.playerHit > 0) {
        world.reward(e.xp);
        world.kills++;
        if (e.typeId === 'boss') world.announce('You destroyed the Warden');
      }
      if (e.typeId === 'boss') world.spawner.bossTimer = 90;
      list.splice(i, 1);
    }
    if (player.dead && !player.deathHandled) world.killPlayer();
  };
})(window.Arena = window.Arena || {});
