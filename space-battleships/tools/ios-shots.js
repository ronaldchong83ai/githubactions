/* ios-shots.js — flies the ship by itself for App Store screenshots.
 * Injected into debug builds of the iPhone app by .github/workflows/ios.yml
 * (SB_SCRIPT); it only presses the controls a player has. Setting SB_FLY_AFTER
 * (milliseconds) leaves the start of the battle to someone else (ios-video.yml). */
'use strict';
(function () {
  let team = null, id = null, since = 0;
  const wait = setInterval(() => {
    if (!window.NET || !NET.handlers.snap || !NET.handlers.welcome) return;
    clearInterval(wait);
    const { snap, welcome } = NET.handlers;
    NET.handlers.welcome = (m) => { team = m.team; id = m.id; since = Date.now(); welcome(m); };
    NET.handlers.snap = (m) => { snap(m); if (Date.now() - since >= (window.SB_FLY_AFTER || 0)) fly(m.ents); };
  }, 20);
  function fly(ents) {
    const me = ents.find((e) => e[0] === id);
    if (!me) return;
    const seen = ents.filter((e) => e[2] !== team && !'MBR'.includes(e[1]))
      .map((e) => ({ dx: e[3] - me[3], dz: e[4] - me[4] }))
      .map((e) => Object.assign(e, { d: Math.hypot(e.dx, e.dz) || 1 })).sort((a, b) => a.d - b.d);
    // keep to the lane, behind the front-most friendly creep
    const front = Math.max(-1700, ...ents.filter((e) => e[2] === team && 'FC'.includes(e[1])).map((e) => e[3]));
    let x = Math.min(front - 60, 1500) - me[3], z = -me[4];
    const t = seen[0];
    if (t && t.d < 330) { x = -t.dx * 0.3 - t.dz; z = -t.dz * 0.3 + t.dx; }     // circle it
    const l = Math.hypot(x, z);
    INPUT.touchThrust = l > 40 ? [x / l, z / l] : [0, 0];
    INPUT.touchAimDir = t && t.d < 750 ? [t.dx / t.d, t.dz / t.d] : null;
    INPUT.touchFiring = !!INPUT.touchAimDir;
  }
})();
