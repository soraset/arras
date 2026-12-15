/* Keyboard and mouse state. Uses physical key codes, so WASD works on any layout. */
(function (A) {
  'use strict';

  A.Input = class {
    constructor(canvas) {
      this.keys = new Set();
      this.mouseX = 0;
      this.mouseY = 0;
      this.hasMouse = false;
      this.mouseDown = false;
      this.clicked = false;          // latches clicks shorter than one simulation step
      this.spaceTapped = false;      // same for Space, but never carried past one step
      this.pressHandlers = {};

      window.addEventListener('keydown', (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey) return;
        if (e.code === 'Space') {
          // Stop page scrolling. A fresh press on a focused button still activates it.
          if (e.repeat || e.target.tagName !== 'BUTTON') e.preventDefault();
          if (!e.repeat) this.spaceTapped = true;
        }
        this.keys.add(e.code);
        if (!e.repeat && this.pressHandlers[e.code]) this.pressHandlers[e.code]();
      });
      window.addEventListener('keyup', (e) => this.keys.delete(e.code));
      window.addEventListener('blur', () => this.reset());

      window.addEventListener('mousemove', (e) => this._point(e));
      canvas.addEventListener('mousedown', (e) => {
        if (e.button !== 0) return;
        this._point(e);
        this.mouseDown = true;
        this.clicked = true;
        canvas.focus();
      });
      window.addEventListener('mouseup', (e) => { if (e.button === 0) this.mouseDown = false; });
      canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    }
    _point(e) {
      this.mouseX = e.clientX;
      this.mouseY = e.clientY;
      this.hasMouse = true;
    }
    onPress(code, fn) { this.pressHandlers[code] = fn; }
    isDown(a, b) { return this.keys.has(a) || this.keys.has(b); }
    reset() {
      this.keys.clear();
      this.mouseDown = false;
      this.clicked = false;
      this.spaceTapped = false;
    }
  };
})(window.Arena = window.Arena || {});
