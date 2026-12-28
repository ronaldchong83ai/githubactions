/* ============================================================
 * touch.js — mobile touch controls.
 * Left stick: thrust. Right stick: aim + fire while pushed.
 * Buttons: missile / boost / shop / scores.
 * ============================================================ */
'use strict';
(function () {
  const TOUCH = {};
  TOUCH.isTouch = ('ontouchstart' in window) ||
    (navigator.maxTouchPoints > 0) ||
    matchMedia('(pointer: coarse)').matches;

  TOUCH.show = function () {
    if (!TOUCH.isTouch) return;
    document.getElementById('touchUi').classList.remove('hidden');
  };

  window.TOUCH = TOUCH;
  if (!TOUCH.isTouch) return;
  document.documentElement.classList.add('touch');

  function wire() {
    const ui = document.getElementById('touchUi');
    if (!ui) return;

    /* generic virtual stick: tracks one touch, reports a clamped
     * unit vector, recenters the knob on release */
    function stick(zoneId, onChange) {
      const zone = document.getElementById(zoneId);
      const knob = zone.querySelector('.joyKnob');
      let tid = null;

      function update(t) {
        const r = zone.getBoundingClientRect();
        const rad = r.width / 2;
        let dx = (t.clientX - (r.left + rad)) / rad;
        let dy = (t.clientY - (r.top + rad)) / rad;
        const l = Math.hypot(dx, dy);
        if (l > 1) { dx /= l; dy /= l; }
        knob.style.transform = 'translate(' + (dx * rad * 0.55) + 'px,' + (dy * rad * 0.55) + 'px)';
        onChange(dx, dy);
      }
      function end() {
        tid = null;
        knob.style.transform = '';
        onChange(0, 0);
      }
      zone.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (tid !== null) return;
        const t = e.changedTouches[0];
        tid = t.identifier;
        update(t);
      }, { passive: false });
      zone.addEventListener('touchmove', (e) => {
        e.preventDefault();
        for (const t of e.changedTouches) if (t.identifier === tid) update(t);
      }, { passive: false });
      const done = (e) => {
        for (const t of e.changedTouches) if (t.identifier === tid) end();
      };
      zone.addEventListener('touchend', done);
      zone.addEventListener('touchcancel', done);
    }

    // left stick — thrust
    stick('joyL', (x, y) => {
      const dead = 0.18;
      INPUT.touchThrust[0] = Math.abs(x) > dead ? x : 0;
      INPUT.touchThrust[1] = Math.abs(y) > dead ? y : 0;
    });

    // right stick — aim direction + fire while engaged
    stick('joyR', (x, y) => {
      const l = Math.hypot(x, y);
      if (l > 0.25) {
        INPUT.touchAimDir = [x / l, y / l];
        INPUT.touchFiring = true;
      } else {
        INPUT.touchFiring = false;
        if (l < 0.05) INPUT.touchAimDir = null; // released
      }
    });

    // action buttons — fire one-shot key actions
    function btn(id, action) {
      const b = document.getElementById(id);
      b.addEventListener('touchstart', (e) => {
        e.preventDefault();
        if (INPUT.onKey) INPUT.onKey(action);
      }, { passive: false });
    }
    btn('tMissile', 'missile');
    btn('tBoost', 'boost');
    btn('tTorp', 'torpedo');
    btn('tShop', 'shop');

    // During a battle iOS delivers the touch but often no click (seen on iOS 26:
    // Quit and Map did nothing), so press these buttons on touchend ourselves.
    // preventDefault stops the browser from adding a second click.
    const TAPS = '#hudUi button, #payPanel button, #dcOverlay button';
    let tap = null;
    const tapTarget = (t) => (t.id === 'mapOverlay' ? t : t.closest && t.closest(TAPS));
    document.addEventListener('touchstart', (e) => {
      const t = e.changedTouches[0], el = tapTarget(t.target);
      if (el) tap = { el, id: t.identifier, x: t.clientX, y: t.clientY };
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
      if (!tap) return;
      const t = [...e.changedTouches].find((c) => c.identifier === tap.id);
      if (!t) return;
      const { el, x, y } = tap;
      tap = null;
      if (!e.cancelable || Math.hypot(t.clientX - x, t.clientY - y) > 12) return;   // a scroll, not a tap
      e.preventDefault();
      el.click();
    }, { passive: false });
    document.addEventListener('touchcancel', () => { tap = null; });

    // block browser gestures (pinch zoom, pull-to-refresh) over the game
    document.addEventListener('touchmove', (e) => {
      if (INPUT.enabled && e.target.closest && !e.target.closest('#shop, #mapOverlay, #menu')) e.preventDefault();
    }, { passive: false });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wire);
  else wire();
})();
