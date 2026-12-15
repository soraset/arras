/* World layout, obstacle collision and arena rendering. */
(function (A) {
  'use strict';

  const SIZE = 6000;
  const GRID_STEP = 40;
  const NAV = 60;              // pathfinding cell size
  const NAV_CLEAR = 30;        // fits an ordinary tank

  // Layout for one quadrant; it is mirrored to the other three so no side is favoured.
  const QUAD_WALLS = [
    // x, y, width, height
    [1000, 1250, 520, 90],
    [1430, 1340, 90, 340],
    [2250, 700, 90, 620],
    [700, 2350, 620, 90],
    [2200, 2200, 260, 90],
    [2200, 2290, 90, 170],
  ];
  const QUAD_PILLARS = [
    // x, y, radius
    [1900, 1850, 110],
    [2750, 1700, 70],
    [1100, 3000, 90],
  ];

  A.Arena = class {
    constructor() {
      this.size = SIZE;
      this.obstacles = [];
      const seen = new Set();
      const add = (o) => {
        const key = [o.x, o.y, o.w, o.h, o.r].join();
        if (!seen.has(key)) { seen.add(key); this.obstacles.push(o); }
      };
      for (const [x, y, w, h] of QUAD_WALLS) {
        for (const fx of [false, true]) {
          for (const fy of [false, true]) {
            add({ type: 'rect', x: fx ? SIZE - x - w : x, y: fy ? SIZE - y - h : y, w, h });
          }
        }
      }
      for (const [x, y, r] of QUAD_PILLARS) {
        for (const fx of [false, true]) {
          for (const fy of [false, true]) {
            add({ type: 'circle', x: fx ? SIZE - x : x, y: fy ? SIZE - y : y, r });
          }
        }
      }

      this.grid = new A.StaticGrid(SIZE, 400);
      for (const o of this.obstacles) {
        if (o.type === 'rect') this.grid.insert(o, o.x, o.y, o.x + o.w, o.y + o.h);
        else this.grid.insert(o, o.x - o.r, o.y - o.r, o.x + o.r, o.y + o.r);
      }

      this.spawnZones = [
        { x: 500, y: 500, r: 300 }, { x: SIZE - 500, y: 500, r: 300 },
        { x: 500, y: SIZE - 500, r: 300 }, { x: SIZE - 500, y: SIZE - 500, r: 300 },
      ];
      // Walkable cells, computed once; search buffers are reused by every path request.
      this.navCols = SIZE / NAV;
      const cells = this.navCols * this.navCols;
      this.blocked = new Uint8Array(cells);
      for (let i = 0; i < cells; i++) {
        const x = (i % this.navCols + 0.5) * NAV, y = (Math.floor(i / this.navCols) + 0.5) * NAV;
        this.blocked[i] = this.hits(x, y, NAV_CLEAR) ? 1 : 0;
      }
      this.navCost = new Float32Array(cells);
      this.navFrom = new Int32Array(cells);

      // Boss spawn point, kept clear of walls.
      this.bossSites = [{ x: SIZE / 2, y: SIZE / 2, r: 420 }];
    }

    randomSpawn() {
      const z = this.spawnZones[Math.floor(Math.random() * this.spawnZones.length)];
      const a = Math.random() * A.TAU, d = Math.sqrt(Math.random()) * z.r * 0.6;
      return { x: z.x + Math.cos(a) * d, y: z.y + Math.sin(a) * d };
    }

    /**
     * Pushes a circular body out of walls and keeps it inside the world.
     * Cancels only the velocity pointing into the surface, so bodies slide along walls.
     */
    resolveBody(body) {
      const r = body.radius;
      // Two passes settle inside corners.
      for (let pass = 0; pass < 2; pass++) {
        const near = this.grid.query(body.x - r, body.y - r, body.x + r, body.y + r);
        for (let i = 0; i < near.length; i++) {
          const o = near[i];
          let nx, ny, depth;
          if (o.type === 'circle') {
            const dx = body.x - o.x, dy = body.y - o.y;
            const d = Math.hypot(dx, dy);
            depth = o.r + r - d;
            if (depth <= 0) continue;
            nx = d ? dx / d : 1;
            ny = d ? dy / d : 0;
          } else {
            const cx = A.clamp(body.x, o.x, o.x + o.w);
            const cy = A.clamp(body.y, o.y, o.y + o.h);
            const dx = body.x - cx, dy = body.y - cy;
            const d = Math.hypot(dx, dy);
            if (d > 0) {
              depth = r - d;
              if (depth <= 0) continue;
              nx = dx / d;
              ny = dy / d;
            } else {
              // Centre is inside the wall: leave by the nearest face.
              const left = body.x - o.x, right = o.x + o.w - body.x;
              const top = body.y - o.y, bottom = o.y + o.h - body.y;
              const min = Math.min(left, right, top, bottom);
              nx = min === left ? -1 : min === right ? 1 : 0;
              ny = nx ? 0 : min === top ? -1 : 1;
              depth = min + r;
            }
          }
          body.x += nx * depth;
          body.y += ny * depth;
          const into = body.vx * nx + body.vy * ny;
          if (into < 0) { body.vx -= into * nx; body.vy -= into * ny; }
        }
      }
      if (body.x < r) { body.x = r; if (body.vx < 0) body.vx = 0; }
      if (body.y < r) { body.y = r; if (body.vy < 0) body.vy = 0; }
      if (body.x > SIZE - r) { body.x = SIZE - r; if (body.vx > 0) body.vx = 0; }
      if (body.y > SIZE - r) { body.y = SIZE - r; if (body.vy > 0) body.vy = 0; }
    }

    /** True if a circle overlaps a wall, a pillar or the world edge. */
    hits(x, y, r) {
      if (x < r || y < r || x > SIZE - r || y > SIZE - r) return true;
      const near = this.grid.query(x - r, y - r, x + r, y + r);
      for (let i = 0; i < near.length; i++) {
        const o = near[i];
        let dx, dy, reach = r;
        if (o.type === 'circle') { dx = x - o.x; dy = y - o.y; reach += o.r; }
        else { dx = x - A.clamp(x, o.x, o.x + o.w); dy = y - A.clamp(y, o.y, o.y + o.h); }
        if (dx * dx + dy * dy < reach * reach) return true;
      }
      return false;
    }

    /** True if a straight corridor of half-width pad between two points is free of obstacles. */
    segmentClear(x1, y1, x2, y2, pad) {
      const dx = x2 - x1, dy = y2 - y1;
      const near = this.grid.query(Math.min(x1, x2) - pad, Math.min(y1, y2) - pad,
        Math.max(x1, x2) + pad, Math.max(y1, y2) + pad);
      for (let i = 0; i < near.length; i++) {
        const o = near[i];
        if (o.type === 'circle') {
          const t = A.clamp(((o.x - x1) * dx + (o.y - y1) * dy) / (dx * dx + dy * dy || 1), 0, 1);
          if (Math.hypot(x1 + dx * t - o.x, y1 + dy * t - o.y) < o.r + pad) return false;
        } else {
          // Slab test against the wall grown by the padding.
          let t0 = 0, t1 = 1;
          const clip = (start, delta, lo, hi) => {
            if (!delta) return start > lo && start < hi;
            let a = (lo - start) / delta, b = (hi - start) / delta;
            if (a > b) { const s = a; a = b; b = s; }
            t0 = Math.max(t0, a); t1 = Math.min(t1, b);
            return t0 < t1;
          };
          if (clip(x1, dx, o.x - pad, o.x + o.w + pad) && clip(y1, dy, o.y - pad, o.y + o.h + pad)) return false;
        }
      }
      return true;
    }

    /** A* around obstacles. Returns a list of points ending at the goal, or null. */
    findPath(x0, y0, x1, y1) {
      const n = this.navCols, cell = (v) => A.clamp(Math.floor(v / NAV), 0, n - 1);
      const start = cell(y0) * n + cell(x0), goal = cell(y1) * n + cell(x1);
      const cost = this.navCost, from = this.navFrom;
      cost.fill(Infinity);
      cost[start] = 0;
      const gx = goal % n, gy = Math.floor(goal / n);
      const heap = [];               // [priority, cell] pairs, smallest first
      const push = (p, c) => {
        let i = heap.push([p, c]) - 1;
        while (i > 0) {
          const up = (i - 1) >> 1;
          if (heap[up][0] <= heap[i][0]) break;
          [heap[up], heap[i]] = [heap[i], heap[up]];
          i = up;
        }
      };
      const pop = () => {
        const top = heap[0], last = heap.pop();
        if (heap.length) {
          heap[0] = last;
          let i = 0;
          for (;;) {
            let m = i * 2 + 1;
            if (m >= heap.length) break;
            if (m + 1 < heap.length && heap[m + 1][0] < heap[m][0]) m++;
            if (heap[i][0] <= heap[m][0]) break;
            [heap[i], heap[m]] = [heap[m], heap[i]];
            i = m;
          }
        }
        return top[1];
      };
      push(0, start);
      for (let visited = 0; heap.length && visited < 2500; visited++) {
        const c = pop();
        if (c === goal) {
          const path = [{ x: x1, y: y1 }];
          for (let k = from[c]; k !== start && c !== start; k = from[k]) {
            path.push({ x: (k % n + 0.5) * NAV, y: (Math.floor(k / n) + 0.5) * NAV });
          }
          return path.reverse();
        }
        const cx = c % n, cy = Math.floor(c / n);
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const x = cx + dx, y = cy + dy;
            if ((!dx && !dy) || x < 0 || y < 0 || x >= n || y >= n) continue;
            const next = y * n + x;
            if (this.blocked[next] && next !== goal) continue;
            // No cutting across wall corners.
            if (dx && dy && (this.blocked[cy * n + x] || this.blocked[y * n + cx])) continue;
            const total = cost[c] + (dx && dy ? 1.414 : 1);
            if (total >= cost[next]) continue;
            cost[next] = total;
            from[next] = c;
            push(total + Math.hypot(gx - x, gy - y), next);
          }
        }
      }
      return null;
    }

    /** view = visible world rectangle {x0, y0, x1, y1}. */
    draw(ctx, view) {
      ctx.fillStyle = '#151a24';
      ctx.fillRect(0, 0, SIZE, SIZE);

      const x0 = Math.max(0, view.x0), x1 = Math.min(SIZE, view.x1);
      const y0 = Math.max(0, view.y0), y1 = Math.min(SIZE, view.y1);
      ctx.beginPath();
      for (let x = Math.ceil(x0 / GRID_STEP) * GRID_STEP; x <= x1; x += GRID_STEP) {
        ctx.moveTo(x, y0); ctx.lineTo(x, y1);
      }
      for (let y = Math.ceil(y0 / GRID_STEP) * GRID_STEP; y <= y1; y += GRID_STEP) {
        ctx.moveTo(x0, y); ctx.lineTo(x1, y);
      }
      ctx.strokeStyle = '#1f2633';
      ctx.lineWidth = 2;
      ctx.stroke();

      this._drawZones(ctx, this.spawnZones, 'rgba(53,196,232,', 'SPAWN');
      this._drawZones(ctx, this.bossSites, 'rgba(240,100,120,', 'BOSS GROUND');

      const near = this.grid.query(view.x0, view.y0, view.x1, view.y1);
      ctx.lineWidth = 6;
      ctx.lineJoin = 'round';
      // Shadows first so no shadow lands on a neighbouring wall.
      ctx.fillStyle = 'rgba(0,0,0,0.3)';
      for (const o of near) this._shape(ctx, o, 10, false);
      ctx.fillStyle = '#3a4459';
      ctx.strokeStyle = '#57647f';
      for (const o of near) this._shape(ctx, o, 0, true);

      ctx.strokeStyle = '#f06478';
      ctx.lineWidth = 10;
      ctx.strokeRect(-5, -5, SIZE + 10, SIZE + 10);
    }

    _shape(ctx, o, offset, stroke) {
      ctx.beginPath();
      if (o.type === 'rect') ctx.rect(o.x + offset, o.y + offset, o.w, o.h);
      else ctx.arc(o.x + offset, o.y + offset, o.r, 0, A.TAU);
      ctx.fill();
      if (stroke) ctx.stroke();
    }

    _drawZones(ctx, zones, rgb, label) {
      ctx.font = '700 34px Ubuntu, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (const z of zones) {
        ctx.beginPath();
        ctx.arc(z.x, z.y, z.r, 0, A.TAU);
        ctx.fillStyle = rgb + '0.06)';
        ctx.fill();
        ctx.strokeStyle = rgb + '0.3)';
        ctx.lineWidth = 4;
        ctx.stroke();
        ctx.fillStyle = rgb + '0.35)';
        ctx.fillText(label, z.x, z.y);
      }
    }
  };
})(window.Arena = window.Arena || {});
