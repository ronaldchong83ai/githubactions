/* ============================================================
 * world3d.js — the 2.5D battle scene.
 * Builds the solar system + procedural ship models, renders the
 * interpolated entity list each frame, and runs combat effects.
 * ============================================================ */
'use strict';
(function () {
  const W = {};
  let R = null;                 // renderer
  let myTeam = -1, mode = 'coop';
  let T = 0;                    // scene clock

  /* relative team palette */
  const COL_ALLY = [0.25, 0.85, 1.0];
  const COL_ENEMY = [1.0, 0.42, 0.20];
  const COL_PIRATE = [1.0, 0.20, 0.45];
  W.colorFor = function (team) {
    if (team === myTeam) return COL_ALLY;
    if (team === 2) return COL_PIRATE;
    return COL_ENEMY;
  };

  function hex(c) { return [((c >> 16) & 255) / 255, ((c >> 8) & 255) / 255, (c & 255) / 255]; }

  /* ---------------- models & scenery ---------------- */
  const models = {};
  const scenery = { planets: [] };

  function buildFighter(dark) {
    const hull = dark ? [0.30, 0.27, 0.31] : [0.62, 0.66, 0.74];
    const g = new M3.Geo();
    g.cylinder(0, 6, 22, 8, { rz: -Math.PI / 2, x: 8, color: hull });
    g.box(18, 6, 10, { x: -4, color: hull.map(v => v * 0.9) });
    g.box(13, 1.6, 30, { x: -6, color: hull.map(v => v * 0.82) });
    g.box(4, 2.2, 4, { x: -6, z: 15, mask: 1 });
    g.box(4, 2.2, 4, { x: -6, z: -15, mask: 1 });
    g.box(7, 8, 1.6, { x: -11, y: 4, color: hull.map(v => v * 0.85) });
    g.cylinder(3.4, 4.4, 6, 6, { rz: -Math.PI / 2, x: -14, color: [0.2, 0.2, 0.24] });
    if (dark) { // pirate spikes
      g.cylinder(0, 2.2, 10, 5, { rz: Math.PI / 2, x: -2, z: 17, mask: 1 });
      g.cylinder(0, 2.2, 10, 5, { rz: Math.PI / 2, x: -2, z: -17, mask: 1 });
    }
    return g.build(R);
  }

  function buildHero() {
    const hull = [0.70, 0.74, 0.82];
    const g = new M3.Geo();
    g.cylinder(0, 7, 26, 8, { rz: -Math.PI / 2, x: 14, color: hull });
    g.box(26, 7, 14, { x: -2, color: hull.map(v => v * 0.92) });
    g.sphere(4.6, 8, 6, { x: 5, y: 4, color: [0.10, 0.30, 0.38] });
    g.box(15, 2, 17, { x: -6, z: 13, ry: 0.42, color: hull.map(v => v * 0.85) });
    g.box(15, 2, 17, { x: -6, z: -13, ry: -0.42, color: hull.map(v => v * 0.85) });
    g.box(5, 3, 5, { x: -9, z: 21, mask: 1 });
    g.box(5, 3, 5, { x: -9, z: -21, mask: 1 });
    g.box(22, 1.2, 15.5, { x: -2, y: 4, mask: 1 });
    g.cylinder(3.4, 4.4, 11, 6, { rz: -Math.PI / 2, x: -16, z: 7, color: [0.22, 0.22, 0.28] });
    g.cylinder(3.4, 4.4, 11, 6, { rz: -Math.PI / 2, x: -16, z: -7, color: [0.22, 0.22, 0.28] });
    g.box(9, 1.6, 1.6, { x: 12, z: 5, color: [0.3, 0.3, 0.34] });
    g.box(9, 1.6, 1.6, { x: 12, z: -5, color: [0.3, 0.3, 0.34] });
    return g.build(R);
  }

  /* projectile ship — bulky gunboat with twin long autocannon barrels */
  function buildHeroGun() {
    const hull = [0.58, 0.60, 0.64];
    const g = new M3.Geo();
    g.box(34, 9, 18, { x: 2, color: hull });                                     // slab hull
    g.box(16, 7, 12, { x: 22, color: hull.map(v => v * 0.9) });                  // armoured prow
    g.sphere(4.2, 8, 6, { x: 8, y: 5.5, color: [0.12, 0.26, 0.32] });            // canopy
    g.box(12, 3, 26, { x: -4, z: 0, color: hull.map(v => v * 0.8) });            // wing spar
    g.box(10, 4, 8, { x: -4, z: 16, color: hull.map(v => v * 0.85) });           // wing pods
    g.box(10, 4, 8, { x: -4, z: -16, color: hull.map(v => v * 0.85) });
    g.cylinder(1.7, 1.7, 26, 6, { rz: -Math.PI / 2, x: 26, z: 6.5, color: [0.18, 0.18, 0.22] });   // long barrels
    g.cylinder(1.7, 1.7, 26, 6, { rz: -Math.PI / 2, x: 26, z: -6.5, color: [0.18, 0.18, 0.22] });
    g.box(4, 3, 4, { x: -2, z: 20, mask: 1 });
    g.box(4, 3, 4, { x: -2, z: -20, mask: 1 });
    g.box(20, 1.4, 17, { x: 2, y: 5, mask: 1 });
    g.cylinder(3.8, 4.8, 10, 6, { rz: -Math.PI / 2, x: -15, z: 6, color: [0.22, 0.22, 0.28] });
    g.cylinder(3.8, 4.8, 10, 6, { rz: -Math.PI / 2, x: -15, z: -6, color: [0.22, 0.22, 0.28] });
    return g.build(R);
  }

  /* laser ship — sleek dart with a prism emitter and swept fins */
  function buildHeroLaser() {
    const hull = [0.74, 0.72, 0.86];
    const g = new M3.Geo();
    g.cylinder(0, 5.5, 34, 8, { rz: -Math.PI / 2, x: 16, color: hull });         // needle nose
    g.box(22, 6, 10, { x: -4, color: hull.map(v => v * 0.9) });                  // slim body
    g.sphere(3.6, 8, 6, { x: 2, y: 4, color: [0.30, 0.12, 0.36] });              // canopy
    g.sphere(3.2, 8, 6, { x: 26, mask: 1 });                                     // prism emitter
    g.box(16, 1.6, 14, { x: -8, z: 12, ry: 0.75, color: hull.map(v => v * 0.82) }); // swept fins
    g.box(16, 1.6, 14, { x: -8, z: -12, ry: -0.75, color: hull.map(v => v * 0.82) });
    g.box(3.5, 2, 3.5, { x: -13, z: 19, mask: 1 });
    g.box(3.5, 2, 3.5, { x: -13, z: -19, mask: 1 });
    g.box(6, 5, 1.4, { x: -12, y: 5, color: hull.map(v => v * 0.85) });          // dorsal fin
    g.cylinder(3.2, 4.2, 12, 6, { rz: -Math.PI / 2, x: -15, color: [0.22, 0.22, 0.28] });
    return g.build(R);
  }

  function buildCruiser(dark) {
    const hull = dark ? [0.27, 0.24, 0.29] : [0.55, 0.59, 0.68];
    const g = new M3.Geo();
    g.box(92, 14, 30, { color: hull });
    g.cylinder(2, 15, 34, 6, { rz: -Math.PI / 2, x: 60, color: hull.map(v => v * 0.94) });
    g.box(20, 12, 15, { x: -8, y: 12, color: hull.map(v => v * 0.86) });
    g.box(3, 16, 3, { x: -14, y: 22, color: [0.3, 0.3, 0.34] });
    g.box(58, 2, 31.5, { y: 7, mask: 1 });
    g.box(22, 7, 9, { z: 19, x: 8, color: hull.map(v => v * 0.8) });
    g.box(22, 7, 9, { z: -19, x: 8, color: hull.map(v => v * 0.8) });
    g.box(5, 4, 5, { z: 19, x: 20, mask: 1 });
    g.box(5, 4, 5, { z: -19, x: 20, mask: 1 });
    for (const zz of [-11, 0, 11])
      g.cylinder(4, 5.4, 9, 6, { rz: -Math.PI / 2, x: -50, z: zz, color: [0.2, 0.2, 0.24] });
    if (dark) {
      g.cylinder(0, 3.5, 16, 5, { x: 6, y: 12, mask: 1 });
      g.cylinder(0, 3, 13, 5, { rz: Math.PI / 2.4, x: 24, z: 20, mask: 1 });
      g.cylinder(0, 3, 13, 5, { rz: -Math.PI / 2.4, x: 24, z: -20, mask: 1 });
    }
    return g.build(R);
  }

  function buildBattery() {
    const steel = [0.46, 0.50, 0.58];
    const g = new M3.Geo();
    g.cylinder(26, 30, 8, 8, { y: -3, color: steel.map(v => v * 0.75) });   // platform
    g.box(22, 14, 22, { y: 8, color: steel });                              // housing
    g.cylinder(3, 3, 22, 6, { rz: -Math.PI / 2, x: 14, y: 14, z: 6, color: [0.24, 0.24, 0.30] });  // launch tubes
    g.cylinder(3, 3, 22, 6, { rz: -Math.PI / 2, x: 14, y: 14, z: -6, color: [0.24, 0.24, 0.30] });
    g.box(5, 5, 5, { y: 19, mask: 1 });                                     // sensor light
    return g.build(R);
  }

  function buildBaseCore() {
    const steel = [0.50, 0.55, 0.64];
    const g = new M3.Geo();
    g.sphere(62, 20, 14, { color: steel });
    g.torus(64, 5, 28, 8, { mask: 1 });
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2 + Math.PI / 4;
      g.box(84, 9, 9, { ry: -a, x: Math.cos(a) * 92, z: Math.sin(a) * 92, color: steel.map(v => v * 0.85) });
      g.box(18, 5, 18, { ry: -a, x: Math.cos(a) * 136, z: Math.sin(a) * 136, mask: 1 });
    }
    g.cylinder(2.5, 5, 55, 6, { y: 82, color: [0.32, 0.34, 0.4] });
    g.sphere(5, 6, 5, { y: 112, mask: 1 });
    g.cylinder(5, 2.5, 30, 6, { y: -70, color: [0.32, 0.34, 0.4] });
    return g.build(R);
  }

  function buildBaseRing() {
    const g = new M3.Geo();
    g.torus(112, 7, 36, 8, { color: [0.42, 0.46, 0.55] });
    for (let i = 0; i < 4; i++) {
      const a = i * Math.PI / 2;
      g.box(14, 10, 14, { x: Math.cos(a) * 112, z: Math.sin(a) * 112, mask: 1 });
    }
    return g.build(R);
  }

  function buildPirateBaseCore() {
    const dark = [0.26, 0.22, 0.27];
    const g = new M3.Geo();
    g.sphere(56, 16, 12, { color: dark });
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4;
      g.cylinder(0, 9, 60, 6, { rz: Math.PI / 2, ry: -a, x: Math.cos(a) * 76, z: Math.sin(a) * 76, mask: i % 2 ? 1 : 0, color: dark.map(v => v * 1.2) });
    }
    g.cylinder(0, 7, 45, 6, { y: 72, mask: 1 });
    g.cylinder(0, 7, 45, 6, { rx: Math.PI, y: -72, color: dark });
    return g.build(R);
  }

  function buildPirateBaseRing() {
    const g = new M3.Geo();
    g.torus(96, 4.5, 28, 6, { color: [0.35, 0.28, 0.33] });
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      g.box(16, 8, 16, { x: Math.cos(a) * 96, z: Math.sin(a) * 96, mask: 1 });
    }
    return g.build(R);
  }

  function buildRing(color) { // unit-radius ring, scaled at draw time
    const g = new M3.Geo();
    g.disc(0.90, 0.965, 48, { color, innerAlpha: 0, outerAlpha: 0.85 });
    g.disc(0.965, 1.03, 48, { color, innerAlpha: 0.85, outerAlpha: 0 });
    return g.build(R);
  }

  function buildScenery() {
    // sector grid + lane + border
    const g = new M3.Geo('lines');
    const B = C.BOUND, gridCol = [0.30, 0.48, 0.80];
    for (let v = -3000; v <= 3000; v += 500) {
      const a = (v % 1000 === 0) ? 0.16 : 0.07;
      g.line(v, -4, -3000, v, -4, 3000, gridCol, a);
      g.line(-3000, -4, v, 3000, -4, v, gridCol, a);
    }
    g.line(-2400, -2, -300, 2400, -2, -300, [0.35, 0.75, 1], 0.22);
    g.line(-2400, -2, 300, 2400, -2, 300, [0.35, 0.75, 1], 0.22);
    for (const s of [-1, 1]) {
      g.line(-B, 0, s * B, B, 0, s * B, [1, 0.3, 0.3], 0.30);
      g.line(s * B, 0, -B, s * B, 0, B, [1, 0.3, 0.3], 0.30);
    }
    scenery.grid = g.build(R);

    // starfield
    const pts = [];
    for (let i = 0; i < 1600; i++) {
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(Math.random() * 2 - 1);
      const rad = 6800 + Math.random() * 2600;
      const x = rad * Math.sin(ph) * Math.cos(th);
      const y = rad * Math.cos(ph);
      const z = rad * Math.sin(ph) * Math.sin(th);
      const w = Math.random();
      const col = w < 0.72 ? [1, 1, 1] : w < 0.86 ? [0.65, 0.78, 1] : [1, 0.83, 0.62];
      const b = 0.35 + Math.random() * 0.65;
      pts.push(x, y, z, 26 + Math.random() * 52, col[0], col[1], col[2], b * 0.85);
    }
    scenery.stars = R.buildPoints(pts);

    // nebulas (huge soft additive discs far below)
    const ng = new M3.Geo();
    const nebs = [
      [-3400, -2600, -2400, 2300, [0.42, 0.16, 0.75], 0.085],
      [3300, -2500, -1500, 1900, [0.10, 0.42, 0.80], 0.075],
      [800, -2800, 3400, 2500, [0.75, 0.16, 0.45], 0.065],
      [-1500, -2700, 2800, 1700, [0.12, 0.60, 0.60], 0.06],
      [2600, -2600, 2600, 1500, [0.55, 0.30, 0.85], 0.06]
    ];
    for (const [x, y, z, rad, col, a] of nebs)
      ng.disc(0, rad, 26, { x, y, z, innerColor: col, outerColor: col, innerAlpha: a, outerAlpha: 0 });
    scenery.nebula = ng.build(R);

    // the sun
    const sg = new M3.Geo();
    sg.sphere(C.SUN.r, 24, 16, {
      color: [1, 0.75, 0.3],
      colorFn: (y) => {
        const t = y / C.SUN.r;
        const b = 0.85 + 0.15 * Math.sin(t * 9);
        return [1 * b, (0.62 + 0.2 * (1 - Math.abs(t))) * b, 0.18 * b];
      }
    });
    scenery.sun = sg.build(R);
    const gg = new M3.Geo();
    gg.disc(0, C.SUN.r * 1.6, 32, { innerColor: [1, 0.62, 0.2], outerColor: [1, 0.45, 0.1], innerAlpha: 0.4, outerAlpha: 0 });
    gg.disc(0, C.SUN.r * 3.0, 32, { innerColor: [1, 0.5, 0.15], outerColor: [1, 0.35, 0.1], innerAlpha: 0.13, outerAlpha: 0 });
    scenery.sunGlow = gg.build(R);

    // planets
    for (const p of C.PLANETS) {
      const col = hex(p.color);
      const pg = new M3.Geo();
      const ph = Math.random() * 9;
      pg.sphere(p.r, 22, 15, {
        color: col,
        colorFn: (y) => {
          const t = y / p.r;
          const band = Math.sin(t * 6.5 + ph) * 0.5 + 0.5;
          const k = (0.70 + 0.30 * band) * (1 - 0.28 * Math.abs(t));
          return [col[0] * k, col[1] * k, col[2] * k];
        }
      });
      const entry = { mesh: pg.build(R), x: p.x, y: p.y, z: p.z, spin: 0.02 + Math.random() * 0.05, r: p.r };
      if (p.ring) {
        const rg = new M3.Geo();
        rg.disc(p.r * 1.4, p.r * 2.15, 40, { innerColor: col.map(v => v * 0.8 + 0.2), outerColor: col, innerAlpha: 0.05, outerAlpha: 0 });
        rg.disc(p.r * 1.45, p.r * 1.95, 40, { innerColor: [0.9, 0.85, 0.75], outerColor: col, innerAlpha: 0.22, outerAlpha: 0.04 });
        entry.ring = rg.build(R);
        entry.ringTilt = 0.22;
      }
      scenery.planets.push(entry);
    }

    // asteroid belt around the system edge
    const ag = new M3.Geo();
    for (let i = 0; i < 150; i++) {
      const a = Math.random() * Math.PI * 2;
      const rad = 3250 + (Math.random() - 0.5) * 500;
      const s = 8 + Math.random() * 22;
      const shade = 0.28 + Math.random() * 0.18;
      ag.box(s, s * (0.6 + Math.random() * 0.8), s * (0.6 + Math.random() * 0.8), {
        x: Math.cos(a) * rad, y: -30 + Math.random() * 90, z: Math.sin(a) * rad,
        ry: Math.random() * 6, rx: Math.random() * 6,
        color: [shade, shade * 0.96, shade * 0.9]
      });
    }
    scenery.belt = ag.build(R);

    // rings (unit radius, tinted variants)
    models.ringAlly = buildRing(COL_ALLY);
    models.ringEnemy = buildRing(COL_ENEMY);
    models.ringPirate = buildRing(COL_PIRATE);
    models.ringBoom = buildRing([1, 0.7, 0.35]);
    models.ringWhite = buildRing([0.9, 0.95, 1]);
  }

  /* ---------------- effects state ---------------- */
  let bolts = [];
  let booms = [];
  let sparks = [];
  let beams = [];
  let anim = new Map();       // id -> {bank, lastRot, flash, phase}
  let shakeAmt = 0;

  function animOf(id, rot) {
    let a = anim.get(id);
    if (!a) { a = { bank: 0, lastRot: rot, flash: 0, phase: Math.random() * 9 }; anim.set(id, a); }
    return a;
  }

  W.bolt = function (x, z, vx, vz, team, kind, ship) {
    if (bolts.length > 400) bolts.shift();
    const col = W.colorFor(team);
    let size = (kind === 'B' || kind === 'R') ? 40 : (kind === 'C' || kind === 'Q') ? 26 : 20;
    let r = col[0], g = col[1], b = col[2], style = 0;
    if (kind === 'H' && ship === 1) {          // autocannon tracer: small hot slug
      style = 1; size = 13;
      r = Math.min(1, col[0] * 0.5 + 0.6); g = Math.min(1, col[1] * 0.5 + 0.5); b = col[2] * 0.5 + 0.25;
    } else if (kind === 'H' && ship === 2) {   // pulse laser: short blue line
      style = 2; size = 7;
      r = 0.25; g = 0.55; b = 1;
    }
    const speed = Math.hypot(vx, vz) || 1;
    bolts.push({ x, z, vx, vz, ttl: 720 / speed, team, r, g, b, size, style });
  };

  W.beam = function (x0, z0, x1, z1, team) {
    if (beams.length > 24) beams.shift();
    const col = W.colorFor(team);
    beams.push({ x0, z0, x1, z1, age: 0, dur: 0.30, r: col[0], g: col[1], b: col[2] });
  };

  function spark(x, z, r, g, b) {
    if (sparks.length > 120) sparks.shift();
    sparks.push({ x, z, age: 0, r, g, b });
  }

  /* swept collision of a visual bolt against the rendered ships, so shots
   * visibly explode on their target instead of flying through it */
  function boltHits(b, x0, z0, ships) {
    for (const s of ships) {
      if (s.team === b.team || s.kind === 'M' || (s.mhp && s.hp <= 0)) continue;
      const rr = ((C.STATS[s.kind] && C.STATS[s.kind].radius) || 18) + 8;
      const dx = b.x - x0, dz = b.z - z0;
      const l2 = dx * dx + dz * dz;
      let t = l2 > 0 ? ((s.x - x0) * dx + (s.z - z0) * dz) / l2 : 0;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const ex = x0 + dx * t - s.x, ez = z0 + dz * t - s.z;
      if (ex * ex + ez * ez <= rr * rr) return true;
    }
    return false;
  }

  W.boom = function (x, z, r, camX, camZ) {
    if (booms.length > 60) booms.shift();
    const dur = r < 25 ? 0.55 : r < 60 ? 0.8 : 1.4;
    booms.push({ x, z, r, age: 0, dur, seed: Math.random() * 1000, n: r < 25 ? 14 : r < 60 ? 26 : 54 });
    const d = Math.hypot(x - camX, z - camZ);
    if (d < 1100) W.shake(Math.min(14, r * 0.12) * (1 - d / 1100));
  };

  W.hitFlash = function (id) {
    const a = anim.get(id);
    if (a) a.flash = 0.09;
  };

  W.shake = function (m) { shakeAmt = Math.min(20, shakeAmt + m); };

  W.reset = function () {
    bolts = []; booms = []; sparks = []; beams = []; anim = new Map(); shakeAmt = 0;
  };

  /* ---------------- per-kind render config ---------------- */
  const HERO_CFG = [
    { model: 'hero', engines: [[-24, 7], [-24, -7]], glow: 15, barH: 30 },
    { model: 'heroGun', engines: [[-21, 6], [-21, -6]], glow: 15, barH: 30 },
    { model: 'heroLaser', engines: [[-22, 0]], glow: 17, barH: 30 }
  ];
  const KIND_CFG = {
    H: { model: 'hero', engines: [[-24, 7], [-24, -7]], glow: 15, barH: 30 },
    F: { model: 'fighter', engines: [[-18, 0]], glow: 12, barH: 24 },
    C: { model: 'cruiser', engines: [[-56, -11], [-56, 0], [-56, 11]], glow: 16, barH: 42 },
    P: { model: 'pfighter', engines: [[-18, 0]], glow: 12, barH: 24 },
    Q: { model: 'pcruiser', engines: [[-56, -11], [-56, 0], [-56, 11]], glow: 16, barH: 42 },
    B: { model: null, barH: 190 },
    R: { model: null, barH: 170 },
    T: { model: 'battery', glow: 0, barH: 42 }
  };
  W.barHeight = function (kind) { return (KIND_CFG[kind] || KIND_CFG.F).barH; };

  /* ---------------- init / api ---------------- */
  W.init = function (canvas) {
    R = new M3.Renderer(canvas);
    models.fighter = buildFighter(false);
    models.pfighter = buildFighter(true);
    models.hero = buildHero();
    models.heroGun = buildHeroGun();
    models.heroLaser = buildHeroLaser();
    models.cruiser = buildCruiser(false);
    models.pcruiser = buildCruiser(true);
    models.baseCore = buildBaseCore();
    models.baseRing = buildBaseRing();
    models.battery = buildBattery();
    models.pbaseCore = buildPirateBaseCore();
    models.pbaseRing = buildPirateBaseRing();
    buildScenery();
  };

  W.setMode = function (m, team) { mode = m; myTeam = team; };
  W.resize = function () { R.resize(); };
  W.project = function (x, y, z) { return R.project(x, y, z); };
  W.screenToPlane = function (mx, my) { return R.screenToPlane(mx, my, 0); };

  const scratch = M3.m4ident();

  /* ---------------- main render ---------------- */
  W.render = function (dt, ships, view) {
    T += dt;
    // camera
    const zoom = view.zoom;
    let ex = view.tx, ez = view.tz + 420 * zoom, ey = 640 * zoom;
    if (shakeAmt > 0.05) {
      ex += (Math.random() - 0.5) * shakeAmt;
      ez += (Math.random() - 0.5) * shakeAmt;
      ey += (Math.random() - 0.5) * shakeAmt * 0.5;
      shakeAmt *= Math.pow(0.001, dt); // fast decay
      if (shakeAmt < 0.05) shakeAmt = 0;
    }
    R.beginFrame(ex, ey, ez, view.tx, 0, view.tz);

    /* --- opaque pass --- */
    R.drawMesh(scenery.sun, M3.m4compose(scratch, C.SUN.x, C.SUN.y, C.SUN.z, T * 0.01, 0, 0, 1), { emissive: 1.4, noFog: true });
    for (const p of scenery.planets)
      R.drawMesh(p.mesh, M3.m4compose(scratch, p.x, p.y, p.z, T * p.spin, 0, 0.1, 1), { emissive: 0.06 });
    R.drawMesh(scenery.belt, M3.m4compose(scratch, 0, 0, 0, T * 0.004, 0, 0, 1), {});

    let myBaseEnt = null, hostileBases = [];
    for (const s of ships) {
      if (s.kind === 'M') continue;               // missiles render as glows below
      const tint = W.colorFor(s.team);
      const a = animOf(s.id, s.rot);
      // banking from turn rate
      let dr = s.rot - a.lastRot;
      while (dr > Math.PI) dr -= Math.PI * 2;
      while (dr < -Math.PI) dr += Math.PI * 2;
      a.lastRot = s.rot;
      const targetBank = Math.max(-0.55, Math.min(0.55, dr / Math.max(dt, 0.001) * 0.06));
      a.bank += (targetBank - a.bank) * Math.min(1, dt * 7);
      if (a.flash > 0) a.flash -= dt;
      const emis = 0.06 + (a.flash > 0 ? 1.1 : 0);

      if (s.kind === 'B' || s.kind === 'R') {
        const core = s.kind === 'B' ? models.baseCore : models.pbaseCore;
        const ring = s.kind === 'B' ? models.baseRing : models.pbaseRing;
        R.drawMesh(core, M3.m4compose(scratch, s.x, 0, s.z, T * 0.03, 0, 0, 1), { tint, emissive: emis });
        R.drawMesh(ring, M3.m4compose(scratch, s.x, 0, s.z, T * (s.kind === 'B' ? 0.16 : -0.12), 0, 0, 1), { tint, emissive: emis });
        if (s.team === myTeam) myBaseEnt = s;
        else hostileBases.push(s);
      } else {
        const cfg = s.kind === 'H' ? (HERO_CFG[s.ship] || HERO_CFG[0]) : (KIND_CFG[s.kind] || KIND_CFG.F);
        R.drawMesh(models[cfg.model], M3.m4compose(scratch, s.x, 0, s.z, -s.rot, a.bank, 0, 1), { tint, emissive: emis });
      }
    }

    /* --- flat translucent pass --- */
    R.drawFlat(scenery.nebula, null, {});
    R.drawFlat(scenery.grid, null, {});
    R.drawFlat(scenery.sunGlow, M3.m4compose(scratch, C.SUN.x, C.SUN.y + 10, C.SUN.z, 0, 0, 0, 1), {});
    for (const p of scenery.planets)
      if (p.ring) R.drawFlat(p.ring, M3.m4compose(scratch, p.x, p.y, p.z, 0, 0, p.ringTilt, 1), {});

    // own base heal/shop aura
    if (myBaseEnt) {
      const rr = C.STATS.B.radius + C.HEAL_RADIUS;
      const pulse = 0.55 + 0.25 * Math.sin(T * 2.2);
      R.drawFlat(models.ringAlly, M3.m4compose(scratch, myBaseEnt.x, 3, myBaseEnt.z, 0, 0, 0, rr), { alpha: pulse });
    }
    // hostile base danger rings when near
    for (const hb of hostileBases) {
      const d = Math.hypot(view.tx - hb.x, view.tz - hb.z);
      const rr = C.STATS[hb.kind].range + C.STATS[hb.kind].radius;
      if (d < rr + 900) {
        const ring = hb.team === 2 ? models.ringPirate : models.ringEnemy;
        R.drawFlat(ring, M3.m4compose(scratch, hb.x, 3, hb.z, 0, 0, 0, rr), { alpha: 0.4 + 0.2 * Math.sin(T * 3) });
      }
    }
    // aim cursor
    if (view.aim) {
      R.drawFlat(models.ringWhite, M3.m4compose(scratch, view.aim[0], 1, view.aim[1], 0, 0, 0, 13), { alpha: 0.7 });
    }
    // explosion shockwaves
    for (const bm of booms) {
      if (bm.r >= 36) {
        const k = bm.age / bm.dur;
        R.drawFlat(models.ringBoom, M3.m4compose(scratch, bm.x, 2, bm.z, 0, 0, 0, bm.r * 0.7 + bm.r * 3.4 * k), { alpha: (1 - k) * 0.6 });
      }
    }

    /* --- points pass --- */
    R.drawPointMesh(scenery.stars);
    // sun corona sparkle
    R.pt(C.SUN.x, C.SUN.y, C.SUN.z, 700, 1, 0.55, 0.15, 0.35);
    R.pt(C.SUN.x, C.SUN.y, C.SUN.z, 380, 1, 0.75, 0.3, 0.5);

    // engine glows
    for (const s of ships) {
      const cfg = s.kind === 'H' ? (HERO_CFG[s.ship] || HERO_CFG[0]) : KIND_CFG[s.kind];
      if (!cfg || !cfg.engines) continue;
      const a = anim.get(s.id);
      const pulse = 0.7 + 0.3 * Math.sin(T * 11 + (a ? a.phase : 0));
      const tint = W.colorFor(s.team);
      const cs = Math.cos(s.rot), sn = Math.sin(s.rot);
      const boosting = s.kind === 'H' && s.boost;
      const glow = cfg.glow * (boosting ? 1.8 : 1);
      for (const [bx, bz] of cfg.engines) {
        const gx = s.x + bx * cs - bz * sn;
        const gz = s.z + bx * sn + bz * cs;
        R.pt(gx, 2, gz, glow * pulse, tint[0] * 0.5 + 0.5, tint[1] * 0.5 + 0.4, tint[2] * 0.5 + 0.3, 0.55);
      }
      // booster: the 360° drive vents a huge flame opposite the direction of travel
      if (boosting) {
        const sp = Math.hypot(s.vx || 0, s.vz || 0);
        const dx = sp > 25 ? s.vx / sp : cs;      // fall back to facing when nearly still
        const dz = sp > 25 ? s.vz / sp : sn;
        const flick = 0.8 + 0.2 * Math.sin(T * 42 + (a ? a.phase : 0));
        R.pt(s.x - dx * 26, 3, s.z - dz * 26, 46 * flick, 1, 1, 1, 0.9);                      // white-hot core
        for (let j = 1; j <= 6; j++) {
          const f = j / 6;
          const fx = s.x - dx * (26 + 78 * f), fz = s.z - dz * (26 + 78 * f);
          R.pt(fx, 3, fz, (40 - 26 * f) * flick, 1, 0.78 - f * 0.35, 0.30 - f * 0.15, (1 - f) * 0.8);
        }
        R.pt(s.x - dx * 20, 3, s.z - dz * 20, 70 * flick, tint[0] * 0.5 + 0.5, tint[1] * 0.5 + 0.4, 0.4, 0.30);
      }
    }
    // base beacon lights
    for (const s of ships) {
      if (s.kind !== 'B' && s.kind !== 'R') continue;
      const tint = W.colorFor(s.team);
      const rr = s.kind === 'B' ? 112 : 96;
      const spin = s.kind === 'B' ? -T * 0.16 : T * 0.12;
      const nb = s.kind === 'B' ? 4 : 3;
      for (let i = 0; i < nb; i++) {
        const ang = spin + i * Math.PI * 2 / nb;
        R.pt(s.x + Math.cos(ang) * rr, 8, s.z + Math.sin(ang) * rr, 16, tint[0], tint[1], tint[2], 0.8);
      }
      R.pt(s.x, s.kind === 'B' ? 116 : 78, s.z, 20, tint[0], tint[1], tint[2], 0.5 + 0.4 * Math.sin(T * 4));
    }

    // missiles (server-simulated homing rounds)
    for (const s of ships) {
      if (s.kind !== 'M') continue;
      const tint = W.colorFor(s.team);
      const cs = Math.cos(s.rot), sn = Math.sin(s.rot);
      R.pt(s.x, 5, s.z, 26, 1, 1, 1, 0.95);
      R.pt(s.x, 5, s.z, 44, tint[0], tint[1], tint[2], 0.7);
      for (let j = 1; j <= 4; j++) {
        const f = j / 4;
        R.pt(s.x - cs * 22 * j, 5, s.z - sn * 22 * j, 20 * (1 - f * 0.7), 1, 0.75 - f * 0.3, 0.3, 0.55 * (1 - f));
      }
      R.pt(s.x, 5, s.z, 14 + 8 * Math.sin(T * 30), 1, 0.85, 0.4, 0.8);
    }

    // projectile bolts (with visual impact detection)
    for (let i = bolts.length - 1; i >= 0; i--) {
      const b = bolts[i];
      const x0 = b.x, z0 = b.z;
      b.x += b.vx * dt; b.z += b.vz * dt; b.ttl -= dt;
      if (boltHits(b, x0, z0, ships)) {
        spark(b.x, b.z, b.r, b.g, b.b);
        bolts[i] = bolts[bolts.length - 1]; bolts.pop(); continue;
      }
      if (b.ttl <= 0) { bolts[i] = bolts[bolts.length - 1]; bolts.pop(); continue; }
      if (b.style === 2) {
        // pulse laser: a short crisp blue line along the flight direction
        const sp = Math.hypot(b.vx, b.vz) || 1;
        const lineLen = 48;                    // world units
        const segs = 6;
        for (let j = 0; j <= segs; j++) {
          const f = (j / segs) * (lineLen / sp);
          R.pt(b.x - b.vx * f, 4, b.z - b.vz * f, b.size, b.r, b.g, b.b, 0.95);
        }
      } else if (b.style === 1) {
        // autocannon tracer: compact slug with a short hot tail
        R.pt(b.x, 4, b.z, b.size, b.r, b.g, b.b, 0.95);
        R.pt(b.x - b.vx * 0.010, 4, b.z - b.vz * 0.010, b.size * 0.5, b.r, b.g, b.b, 0.4);
        R.pt(b.x, 4, b.z, b.size * 0.45, 1, 1, 0.9, 0.9);
      } else {
        R.pt(b.x, 4, b.z, b.size, b.r, b.g, b.b, 0.95);
        R.pt(b.x - b.vx * 0.014, 4, b.z - b.vz * 0.014, b.size * 0.62, b.r, b.g, b.b, 0.45);
        R.pt(b.x - b.vx * 0.028, 4, b.z - b.vz * 0.028, b.size * 0.36, b.r, b.g, b.b, 0.22);
        R.pt(b.x, 4, b.z, b.size * 0.4, 1, 1, 1, 0.8);
      }
    }

    // solar lance beams (laser ship Mk II)
    for (let i = beams.length - 1; i >= 0; i--) {
      const bm = beams[i];
      bm.age += dt;
      if (bm.age >= bm.dur) { beams[i] = beams[beams.length - 1]; beams.pop(); continue; }
      const k = 1 - bm.age / bm.dur;
      const dx = bm.x1 - bm.x0, dz = bm.z1 - bm.z0;
      const len = Math.hypot(dx, dz) || 1;
      const n = Math.min(40, Math.max(6, Math.floor(len / 34)));
      for (let j = 0; j <= n; j++) {
        const f = j / n;
        const bx = bm.x0 + dx * f, bz = bm.z0 + dz * f;
        R.pt(bx, 5, bz, 16 * k, 1, 1, 1, 0.85 * k);
        R.pt(bx, 5, bz, 30 * k, bm.r, bm.g, bm.b, 0.4 * k);
      }
      R.pt(bm.x1, 5, bm.z1, 60 * k, 1, 0.95, 0.8, 0.8 * k);   // impact flare
    }

    // impact sparks
    for (let i = sparks.length - 1; i >= 0; i--) {
      const sp = sparks[i];
      sp.age += dt;
      if (sp.age > 0.22) { sparks[i] = sparks[sparks.length - 1]; sparks.pop(); continue; }
      const k = sp.age / 0.22;
      R.pt(sp.x, 5, sp.z, 30 * (1 - k * 0.4), 1, 1, 1, (1 - k) * 0.9);
      R.pt(sp.x, 5, sp.z, 52 * (0.6 + k), sp.r, sp.g, sp.b, (1 - k) * 0.55);
    }

    // explosions (procedural particles from seed)
    for (let i = booms.length - 1; i >= 0; i--) {
      const bm = booms[i];
      bm.age += dt;
      if (bm.age >= bm.dur) { booms[i] = booms[booms.length - 1]; booms.pop(); continue; }
      const k = bm.age / bm.dur;
      const fade = 1 - k;
      if (k < 0.18) R.pt(bm.x, 6, bm.z, bm.r * 3.2 * (0.3 + k * 4), 1, 0.85, 0.5, 0.9 * (1 - k / 0.18));
      for (let j = 0; j < bm.n; j++) {
        const h1 = Math.sin(bm.seed + j * 12.9898) * 43758.5453;
        const h2 = Math.sin(bm.seed + j * 78.233) * 12543.123;
        const f1 = h1 - Math.floor(h1), f2 = h2 - Math.floor(h2);
        const ang = f1 * Math.PI * 2;
        const spd = bm.r * (1.2 + f2 * 2.6);
        const px = bm.x + Math.cos(ang) * spd * bm.age;
        const pz = bm.z + Math.sin(ang) * spd * bm.age;
        const py = 4 + f2 * 30 * bm.age * 3;
        const heat = f2;
        R.pt(px, py, pz, (5 + f1 * 9) * (1 + k), 1, 0.35 + heat * 0.55, 0.12 + heat * 0.25, fade * 0.85);
      }
    }

    R.flushPoints();

    // prune stale anim states
    if (anim.size > 400) {
      const keep = new Set(ships.map(s => s.id));
      for (const id of anim.keys()) if (!keep.has(id)) anim.delete(id);
    }
  };

  window.WORLD = W;
})();
