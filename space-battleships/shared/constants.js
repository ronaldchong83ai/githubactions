/* ============================================================
 * Space Battleships — shared constants
 * Loaded by the Node server (require) AND the browser (<script>).
 * ============================================================ */
(function (root, factory) {
  if (typeof module !== 'undefined' && module.exports) module.exports = factory();
  else root.C = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  var C = {};

  /* ---- simulation timing ---- */
  C.TICK_MS = 33;            // ~30 Hz server simulation
  C.SNAP_EVERY = 2;          // snapshot every N ticks (~15 Hz)

  /* ---- map ---- */
  C.MAP_W = 6000;            // world spans x,z in [-3000, 3000]
  C.MAP_H = 6000;
  C.BOUND = 2950;            // playable clamp
  C.FOG_CELL = 100;          // fog-of-war exploration grid cell size

  C.BASE_A = { x: -2550, z: 0 };
  C.BASE_B = { x: 2550, z: 0 };
  C.PIRATE_BASE = { x: 0, z: -2350 };    // north of the battle lane
  C.PIRATE_BASE_S = { x: 0, z: 2350 };   // southern pirate starbase
  C.PIRATE_DEN = { x: 0, z: 2350 };      // southern den (guards the south base)
  C.PIRATE_CORNERS = [                    // one extra pirate starbase in each map corner
    { x: -2550, z: -2550 },              // NW
    { x:  2550, z: -2550 },              // NE
    { x: -2550, z:  2550 },              // SW
    { x:  2550, z:  2550 }               // SE
  ];

  C.SHOP_RADIUS = 560;       // measured from base hull edge
  C.HEAL_RADIUS = 560;
  C.RADAR_RANGE = 2300;

  /* ---- teams ---- */
  C.TEAM_A = 0;
  C.TEAM_B = 1;
  C.TEAM_PIRATE = 2;
  C.TEAM_FFA0 = 10;          // FFA players get 10, 11, 12, ...

  /* ---- creep waves ---- */
  C.WAVE_FIGHTERS = 5;       // 5 small spacecraft ...
  C.WAVE_FIGHTER_SEC = 10;   // ... every 10 seconds
  C.WAVE_CRUISER_SEC = 30;   // 1 cruiser every 30 seconds
  C.FIRST_WAVE_AT = 5;

  /* ---- modes ---- */
  C.MODES = ['ffa', 'team', 'coop'];
  C.FFA_KILLS_TO_WIN = 15;
  C.FFA_MIN_PLAYERS = 4;     // filled with AI captains
  C.MAX_HUMANS_PER_ROOM = 16;

  /* ---- entity kind stats ----
   * H hero ship | F creep fighter | C creep cruiser
   * P pirate fighter | Q pirate cruiser | B starbase | R pirate starbase */
  C.STATS = {
    H: { hp: 320, shield: 0, speed: 230, dmg: 20, rate: 3.2, range: 470, proj: 950, radius: 24, vision: 1000, bounty: 150 },
    F: { hp: 90, speed: 165, dmg: 9, rate: 1.2, range: 330, proj: 700, radius: 18, vision: 700, bounty: 15, aggro: 430 },
    C: { hp: 480, speed: 115, dmg: 26, rate: 0.9, range: 410, proj: 700, radius: 46, vision: 750, bounty: 70, aggro: 460 },
    P: { hp: 130, speed: 175, dmg: 11, rate: 1.2, range: 345, proj: 700, radius: 18, vision: 0, bounty: 30, aggro: 680 },
    Q: { hp: 700, speed: 100, dmg: 30, rate: 0.9, range: 430, proj: 700, radius: 48, vision: 0, bounty: 130, aggro: 720 },
    B: { hp: 6500, speed: 0, dmg: 55, rate: 1.6, range: 1050, proj: 1400, radius: 150, vision: 1300, regen: 1.5 },
    R: { hp: 3500, speed: 0, dmg: 35, rate: 1.5, range: 900, proj: 1200, radius: 130, vision: 0, bounty: 400, teamBounty: 300, aggro: 950 },
    T: { hp: 900, speed: 0, dmg: 70, rate: 0.45, range: 850, proj: 0, radius: 34, vision: 900, bounty: 150 }, // missile battery (deployed after a pirate starbase falls)
    M: { hp: 1, speed: 620, dmg: 0, rate: 0, range: 0, proj: 0, radius: 10, vision: 0 } // missile (server-simulated homing projectile)
  };

  /* ---- economy / upgrades (bought near own starbase) ---- */
  C.START_GOLD = 150;
  C.GOLD_PER_SEC = 1.2;
  C.HERO_KILL_BONUS = 25;    // extra gold per victim upgrade level
  C.MAX_LVL = 5;
  C.UPG = {
    w: { name: 'Plasma Cannons', desc: '+8 damage per level', costs: [125, 150, 175, 205, 230], per: 8 },
    s: { name: 'Deflector Shield', desc: '+70 shield per level, regenerates out of combat', costs: [105, 125, 145, 170, 195], per: 70 },
    e: { name: 'Ion Engines', desc: '+12% speed per level', costs: [100, 115, 135, 160, 180], per: 0.12 },
    a: { name: 'Hull Armour', desc: '+90 max hull per level', costs: [110, 135, 160, 180, 210], per: 90 }
  };
  C.UPG_ORDER = ['w', 's', 'e', 'a'];

  /* ---- Mk II refit + tier-2 upgrades ----
   * Once every Mk I upgrade is maxed the shop offers the Mk II Refit:
   * twin plasma cannons, a homing missile launcher and an engine booster.
   * The refit unlocks four new upgrade tracks. */
  C.REFIT = {
    name: 'Mk II Refit',
    desc: 'Twin plasma cannons + missile launcher + engine booster. Requires all Mk I systems at max level.',
    cost: 300
  };
  C.UPG2 = {
    m: { name: 'Missile Warheads', desc: '+56 missile damage per level', costs: [230, 260, 290, 325, 360], per: 56 },
    d: { name: 'Cannon Overcharge', desc: '+7 damage per cannon per level', costs: [230, 265, 300, 335, 375], per: 7 },
    f: { name: 'Shield Recharger', desc: '+35% shield recharge speed per level', costs: [230, 255, 285, 315, 350], per: 0.35 },
    b: { name: 'Booster Coils', desc: '+12% booster speed per level', costs: [230, 255, 280, 310, 340], per: 0.12 }
  };
  C.UPG2_ORDER = ['m', 'd', 'f', 'b'];
  C.MISSILE = { dmg: 90, speed: 620, turn: 3.4, splash: 90, cd: 5, ttl: 3.2, lockRange: 620 };  // same lock radius as the gun ship's swarm
  C.BOOST = { mult: 1.5, dur: 2.5, cd: 9 };

  /* ---- selectable ship classes ----
   * Same hull/engine stats — the difference is the weapon flavor,
   * the Mk II launcher behavior, the shop theme and the look.
   *  plasma: current twin plasma ship, homing missile (Mk II)
   *  gun:    kinetic autocannons, swarm missiles that split across targets
   *  laser:  pulse lasers, instant auto-targeted lance at the nearest enemy */
  C.SHIP_ORDER = ['plasma', 'gun', 'laser'];
  C.SHIPS = {
    plasma: {
      name: 'Nova Lance', shop: 'PLASMA FORGE', proj: 950, icon: '🚀',
      blurb: 'Twin plasma cannons · Mk II homing missile',
      w: { name: 'Plasma Cannons', desc: '+8 damage per level' },
      m: { name: 'Missile Warheads', desc: '+56 missile damage per level' }
    },
    gun: {
      name: 'Hailstorm', shop: 'MUNITIONS FOUNDRY', proj: 1150, icon: '🎯',
      blurb: 'Mass-driver autocannons · Mk II swarm missiles',
      w: { name: 'Autocannon Array', desc: '+8 damage per level' },
      m: { name: 'Swarm Warheads', desc: '+56 total swarm damage per level' }
    },
    laser: {
      name: 'Solar Reaper', shop: 'PHOTON LAB', proj: 1700, icon: '☀',
      blurb: 'Pulse lasers · Mk II sustained solar lance beam',
      w: { name: 'Pulse Lasers', desc: '+8 damage per level' },
      m: { name: 'Lance Capacitors', desc: '+56 lance damage per level' }
    }
  };
  C.SWARM = { count: 4, dmgFrac: 0.4, splash: 55, lockRange: 620 };  // gun ship Mk II
  C.LANCE = { range: 700, dmgMult: 1.5, dur: 3 };                    // laser ship Mk II: sustained 3s beam

  /* ---- Mk III refit + tier-3 upgrades ----
   * Unlocked once every Mk II system is maxed. The launcher fires double
   * missiles and the ship gains a straight-flying heavy torpedo tube.
   * A fully upgraded torpedo hits for 1250 damage. */
  C.REFIT3 = {
    name: 'Mk III Refit',
    desc: 'Double missile launcher + heavy torpedo tube. Requires all Mk II systems at max level.',
    cost: 500
  };
  C.UPG3 = {
    t: { name: 'Torpedo Warheads', desc: '+200 torpedo damage per level', costs: [360, 405, 450, 500, 550], per: 200 },
    x: { name: 'Twin Warheads', desc: '+56 missile damage per level', costs: [360, 400, 445, 490, 540], per: 56 },
    g: { name: 'Nano-Repair Plating', desc: '+1%/s hull regen & +46 max hull per level', costs: [360, 395, 435, 475, 520], per: 0.01, hull: 46 },
    c: { name: 'Shield Capacitors', desc: '−0.7s recharge delay & +70 max shield per level', costs: [360, 395, 430, 470, 510], per: 0.7, shield: 70 }
  };
  C.UPG3_ORDER = ['t', 'x', 'g', 'c'];
  // torpedo: fired straight along the ship's heading, huge blast radius,
  // full damage to everything caught in the explosion
  C.TORPEDO = { dmg: 250, speed: 540, splash: 170, cd: 10, ttl: 2.4 };

  /* ---- reconnection ----
   * A disconnected captain's ship stays in battle under an AI pilot
   * for this many sim-seconds; rejoining with the same session token
   * takes the ship back (gold, upgrades and score intact). */
  C.RECONNECT_GRACE = 90;

  /* ---- starbase escalation (per pirate starbase destroyed) ----
   * Surviving starbases (ally + enemy) and pirate/fleet forces each grow
   * 10% stronger per pirate base that falls. */
  C.BASE_BUFF_PER_PIRATE_BASE = 1.1;  // ally & enemy starbase damage + fire rate
  C.NPC_BUFF_PER_PIRATE_BASE = 1.1;   // pirate & fleet creep hp + damage

  /* ---- fighter squadrons ----
   * Once a pirate starbase falls, its half of the map is cleared of
   * pirates and both fleet starbases release squadrons (n fighters plus
   * one cruiser) through that sector; after sweeping it they push on to
   * the enemy starbase like a lane wave. */
  C.SQUAD = { n: 5, sec: 30, cap: 12, spread: 500 };

  /* ---- respawn / regen ---- */
  C.RESPAWN_BASE = 6;        // seconds
  C.RESPAWN_PER_UPG = 0.5;   // + per upgrade level owned
  C.RESPAWN_MAX = 16;        // cap so Mk II captains aren't benched forever
  C.FFA_RESPAWN = 5;
  C.SHIELD_REGEN_DELAY = 3.5;    // s without damage before shield regens
  C.SHIELD_REGEN_RATE = 0.25;    // fraction of max per second
  C.HERO_REGEN = 0.004;          // passive hull regen fraction/s
  C.FFA_HERO_REGEN = 0.010;
  C.BASE_HEAL = 0.03;            // hull frac/s inside own base aura
  C.BASE_SHIELD_HEAL = 0.20;

  /* ---- pirate camps: f fighters, q cruisers, respawn seconds ---- */
  C.PIRATE_CAMPS = [
    { x: -1500, z: -1050, f: 3, q: 0, respawn: 25 },
    { x: 1500, z: -1050, f: 3, q: 0, respawn: 25 },
    { x: -1500, z: 1050, f: 3, q: 0, respawn: 25 },
    { x: 1500, z: 1050, f: 3, q: 0, respawn: 25 },
    { x: -700, z: -1750, f: 2, q: 1, respawn: 40 },
    { x: 700, z: -1750, f: 2, q: 1, respawn: 40 },
    { x: -700, z: 1750, f: 2, q: 1, respawn: 40 },
    { x: 700, z: 1750, f: 2, q: 1, respawn: 40 },
    { x: 0, z: 2350, f: 2, q: 2, respawn: 45, guard: 'S' },     // south pirate base guards
    { x: 0, z: -2350, f: 3, q: 2, respawn: 45, guard: 'N' },    // north pirate base guards
    { x: -2550, z: -2550, f: 2, q: 2, respawn: 45, guard: 'NW' }, // corner pirate base guards
    { x:  2550, z: -2550, f: 2, q: 2, respawn: 45, guard: 'NE' },
    { x: -2550, z:  2550, f: 2, q: 2, respawn: 45, guard: 'SW' },
    { x:  2550, z:  2550, f: 2, q: 2, respawn: 45, guard: 'SE' }
  ];
  C.PIRATE_ROAMERS = 3;      // wandering packs of 2 fighters

  /* ---- FFA spawn beacons (ring) ---- */
  C.FFA_BEACONS = (function () {
    var b = [];
    for (var i = 0; i < 6; i++) {
      var a = i * Math.PI / 3;
      b.push({ x: Math.round(2200 * Math.cos(a)), z: Math.round(2200 * Math.sin(a)) });
    }
    return b;
  })();

  /* ---- solar system scenery (visual + map; below the battle plane) ---- */
  C.SUN = { x: 0, z: 0, y: -950, r: 400 };
  C.PLANETS = [
    { x: -1800, z: -1500, y: -260, r: 180, color: 0x3fa79b, name: 'Thalassa' },
    { x: 2000, z: -1750, y: -330, r: 250, color: 0x9b6bd4, ring: 1, name: 'Vesperia' },
    { x: -2150, z: 1700, y: -300, r: 150, color: 0xc75b4e, name: 'Rubicon' },
    { x: 1600, z: 1500, y: -240, r: 120, color: 0x7fb8e6, name: 'Boreas' },
    { x: 450, z: -2650, y: -360, r: 200, color: 0xd6a05a, ring: 1, name: 'Aurum' },
    { x: -450, z: 2650, y: -340, r: 170, color: 0x6bd48a, name: 'Viridia' }
  ];

  C.BOT_NAMES = ['HAL-9000', 'Corsair', 'Vega', 'Draco', 'Nova', 'Kraken', 'Specter', 'Talon', 'Orion-X', 'Mantis', 'Zenith', 'Wraith'];

  return C;
});
