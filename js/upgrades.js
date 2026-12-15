/* XP, levels and banked upgrade points. Stage 3 adds stats and class branches here. */
(function (A) {
  'use strict';

  A.MAX_LEVEL = 45;
  /** Total XP needed to reach a level. */
  A.xpForLevel = (level) => Math.round(12 * Math.pow(level - 1, 2.1));

  A.Progress = class {
    constructor() { this.reset(0); }
    reset(xp) {
      this.xp = 0;
      this.level = 1;
      this.points = 0;
      this.add(xp);
    }
    /** Returns the number of levels gained. */
    add(amount) {
      const before = this.level;
      this.xp = Math.min(this.xp + amount, A.xpForLevel(A.MAX_LEVEL));
      while (this.level < A.MAX_LEVEL && this.xp >= A.xpForLevel(this.level + 1)) {
        this.level++;
        this.points++;
      }
      return this.level - before;
    }
    /** 0..1 towards the next level. */
    fraction() {
      if (this.level >= A.MAX_LEVEL) return 1;
      const lo = A.xpForLevel(this.level), hi = A.xpForLevel(this.level + 1);
      return (this.xp - lo) / (hi - lo);
    }
  };
})(window.Arena = window.Arena || {});
