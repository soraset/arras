/* Shared namespace, math helpers, object pool and static spatial grid. */
(function (A) {
  'use strict';

  A.TAU = Math.PI * 2;
  A.clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
  A.lerp = (a, b, t) => a + (b - a) * t;
  A.lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;
  /** Frame-rate independent smoothing factor. */
  A.damp = (rate, dt) => 1 - Math.exp(-rate * dt);
  A.rand = (lo, hi) => lo + Math.random() * (hi - lo);

  /** Fixed-capacity pool: live items occupy items[0..count), so nothing is allocated in play. */
  A.Pool = class {
    constructor(capacity, factory) {
      this.items = Array.from({ length: capacity }, factory);
      this.count = 0;
    }
    spawn() {
      return this.count < this.items.length ? this.items[this.count++] : null;
    }
    /** Swap-remove. Iterate backwards when releasing inside a loop. */
    release(i) {
      const last = --this.count;
      const dead = this.items[i];
      this.items[i] = this.items[last];
      this.items[last] = dead;
    }
    clear() { this.count = 0; }
  };

  /** Uniform grid for things that never move (walls, pillars). */
  A.StaticGrid = class {
    constructor(worldSize, cellSize) {
      this.cell = cellSize;
      this.cols = Math.ceil(worldSize / cellSize);
      this.cells = Array.from({ length: this.cols * this.cols }, () => []);
      this.result = [];
      this.stamp = 0;
    }
    _index(v) { return A.clamp(Math.floor(v / this.cell), 0, this.cols - 1); }
    insert(item, minX, minY, maxX, maxY) {
      item._stamp = 0;
      for (let y = this._index(minY); y <= this._index(maxY); y++) {
        for (let x = this._index(minX); x <= this._index(maxX); x++) {
          this.cells[y * this.cols + x].push(item);
        }
      }
    }
    clear() { for (let i = 0; i < this.cells.length; i++) this.cells[i].length = 0; }
    /** Returns a reused array: consume it before the next query. */
    query(minX, minY, maxX, maxY) {
      const out = this.result;
      out.length = 0;
      const stamp = ++this.stamp;
      const x1 = this._index(maxX), y1 = this._index(maxY);
      for (let y = this._index(minY); y <= y1; y++) {
        for (let x = this._index(minX); x <= x1; x++) {
          const bucket = this.cells[y * this.cols + x];
          for (let i = 0; i < bucket.length; i++) {
            const item = bucket[i];
            if (item._stamp !== stamp) { item._stamp = stamp; out.push(item); }
          }
        }
      }
      return out;
    }
  };
})(window.Arena = window.Arena || {});
