/* ============================================================
 * input.js — keyboard + mouse state.
 * WASD/arrows move, mouse aims, LMB/Space fires,
 * B shop, M map, Tab scores, N mute, H help, wheel zoom.
 * ============================================================ */
'use strict';
(function () {
  const keys = {};
  const INPUT = {
    mouseX: innerWidth / 2,
    mouseY: innerHeight / 2,
    mouseDown: false,
    zoom: 1,
    onKey: null,          // (action) => {} for one-shot actions
    enabled: false,       // set true once in game
    touchThrust: [0, 0],  // virtual left stick (touch.js)
    touchAimDir: null,    // virtual right stick unit vector, or null
    touchFiring: false,

    thrust() {
      let tx = this.touchThrust[0], tz = this.touchThrust[1];
      if (keys.KeyW || keys.ArrowUp) tz -= 1;
      if (keys.KeyS || keys.ArrowDown) tz += 1;
      if (keys.KeyA || keys.ArrowLeft) tx -= 1;
      if (keys.KeyD || keys.ArrowRight) tx += 1;
      return [tx, tz];
    },
    firing() { return this.mouseDown || this.touchFiring || !!keys.Space; }
  };

  addEventListener('keydown', (e) => {
    if (e.repeat) return;
    const tag = document.activeElement && document.activeElement.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    keys[e.code] = true;
    if (!INPUT.enabled) return;
    const map = {
      KeyB: 'shop', KeyM: 'map', KeyN: 'mute', KeyH: 'help',
      Escape: 'esc', Tab: 'scores', Digit1: 'buy1', Digit2: 'buy2',
      Digit3: 'buy3', Digit4: 'buy4', Digit5: 'buy5',
      KeyE: 'missile', ShiftLeft: 'boost', ShiftRight: 'boost', KeyR: 'torpedo'
    };
    if (e.code === 'Tab' || e.code === 'Space') e.preventDefault();
    if (map[e.code] && INPUT.onKey) INPUT.onKey(map[e.code]);
  });

  addEventListener('keyup', (e) => {
    keys[e.code] = false;
    if (e.code === 'Tab' && INPUT.enabled) {
      e.preventDefault();
      if (INPUT.onKey) INPUT.onKey('scoresUp');
    }
  });

  addEventListener('blur', () => { for (const k in keys) keys[k] = false; INPUT.mouseDown = false; });

  addEventListener('mousemove', (e) => {
    INPUT.mouseX = e.clientX;
    INPUT.mouseY = e.clientY;
  });

  addEventListener('mousedown', (e) => {
    if (!INPUT.enabled) return;
    if (e.target && (e.target.closest('#hudUi') || e.target.closest('#menu'))) return;
    if (e.button === 0) INPUT.mouseDown = true;
    if (e.button === 2 && INPUT.onKey) INPUT.onKey('missile');
  });
  addEventListener('mouseup', (e) => {
    if (e.button === 0) INPUT.mouseDown = false;
  });

  addEventListener('wheel', (e) => {
    if (!INPUT.enabled) return;
    INPUT.zoom = Math.max(0.62, Math.min(1.7, INPUT.zoom * (e.deltaY > 0 ? 1.09 : 0.92)));
  }, { passive: true });

  addEventListener('contextmenu', (e) => { if (INPUT.enabled) e.preventDefault(); });

  window.INPUT = INPUT;
})();
