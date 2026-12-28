/* ============================================================
 * main.js — boot, menu, snapshot interpolation, own-ship
 * prediction, event routing, and the render loop.
 * ============================================================ */
'use strict';
(function () {
  const params = new URLSearchParams(location.search);

  /* ---------------- state ---------------- */
  let joined = false;
  let myId = -1, myTeam = -1, mode = 'coop', myName = '', myShip = 'plasma';
  let reconTimer = null;
  // paywall (monetize.js): the next 'welcome' is a fresh battle, not a reconnect
  let expectStart = false;
  // the battle just ended and this player has no free battle, pass or unlock left
  let lockedNext = false;
  let kickPending = false;            // the next battle began while an ad / purchase was up
  let countDeferred = false;          // ...so count that battle only once it is paid for
  // session token: lets the server hand our ship back after a reconnect.
  // A fresh token is minted every time Start Battle is clicked; the active
  // session is kept in localStorage so a reload/reopen resumes the battle,
  // and cleared when Quit Battle is clicked.
  let token = '';
  function newToken() {
    return 'tk' + Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
  }
  function saveSession() {
    try { localStorage.setItem('sb_session', JSON.stringify({ tk: token, mode, name: myName, ship: myShip })); } catch (e) { /* ignore */ }
  }
  function clearSession() {
    try { localStorage.removeItem('sb_session'); } catch (e) { /* ignore */ }
  }
  function loadSession() {
    try {
      const s = JSON.parse(localStorage.getItem('sb_session') || 'null');
      if (s && typeof s.tk === 'string' && s.tk) return s;
    } catch (e) { /* ignore */ }
    return null;
  }
  let ents = new Map();       // id -> {id,kind,team,p0,p1,hp,mhp,sh,msh}
  let me = null;
  let wasDead = false;
  let timeOffset = 0, offsetInit = false;
  const pred = { x: 0, z: 0, vx: 0, vz: 0, rot: 0, has: false };
  let lastMyPos = { x: 0, z: 0 }, myRot = 0;
  const cam = { x: 0, z: 0, init: false };
  let lastInputAt = 0, lastInputStr = '';
  let lastBeamSfx = 0;
  let lastFrame = 0;
  let snapClock = 0;

  function lerpAngle(a, b, t) {
    let d = b - a;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return a + d * t;
  }

  /* ---------------- boot ---------------- */
  function boot() {
    const glCanvas = document.getElementById('gl');
    try {
      WORLD.init(glCanvas);
    } catch (e) {
      document.getElementById('menuMsg').textContent = 'WebGL unavailable: ' + e.message;
      return;
    }
    HUD.init({ onBuy: (it) => NET.send({ t: 'buy', it }) });
    wireMenu();
    wireNet();
    wireInput();
    addEventListener('resize', () => WORLD.resize());
    if (params.get('nosound') === '1' && !SFX.muted) SFX.toggleMute();
    requestAnimationFrame(loop);

    if (params.get('auto') === '1') {
      const nm = params.get('name') || 'Tester';
      const md = params.get('mode') || 'coop';
      document.getElementById('nameInput').value = nm;
      selectMode(md);
      if (C.SHIPS[params.get('ship')]) selectShip(params.get('ship'));
      setTimeout(() => play(), 300);
      return;
    }
    tryResume();
    // sent back here from a battle by the paywall: put the offer up again
    let reopen = false;
    try { reopen = sessionStorage.getItem('sb_paywall') === '1'; sessionStorage.removeItem('sb_paywall'); } catch (e) { /* ignore */ }
    if (reopen) PAYWALL.ready.then(() => {
      if (!joined && !PAYWALL.canStart()) PAYWALL.show({ context: 'menu', onPass: joinBattle });
    });
  }

  /* leave the battle for the menu (as Quit Battle does); reopen the paywall there */
  function leaveToMenu(reopenPaywall) {
    clearSession();
    if (reopenPaywall) { try { sessionStorage.setItem('sb_paywall', '1'); } catch (e) { /* ignore */ } }
    location.reload();
  }

  /* auto-rejoin a battle this browser was disconnected from (the server
   * keeps the ship flying under an AI pilot for a grace period) */
  function tryResume() {
    const s = loadSession();
    if (!s) return;
    token = s.tk;
    myName = s.name || '';
    mode = C.MODES.includes(s.mode) ? s.mode : 'coop';
    myShip = C.SHIPS[s.ship] ? s.ship : 'plasma';
    document.getElementById('menuMsg').textContent = 'Reconnecting to your battle…';
    NET.onOpen = () => NET.send({ t: 'join', name: myName, mode, ship: myShip, tk: token });
    NET.connect();
  }

  /* ---------------- menu ---------------- */
  function randomName() {
    const A = ['Star', 'Void', 'Iron', 'Nova', 'Solar', 'Storm', 'Lunar', 'Crimson', 'Ghost', 'Hyper', 'Astro', 'Comet', 'Ion', 'Nebula', 'Zero'];
    const B = ['Fang', 'Reaver', 'Falcon', 'Hawk', 'Rider', 'Wolf', 'Blade', 'Nomad', 'Baron', 'Maverick', 'Corsair', 'Ranger', 'Viper', 'Drake', 'Pilot'];
    return A[Math.floor(Math.random() * A.length)] + B[Math.floor(Math.random() * B.length)] +
      '-' + Math.floor(10 + Math.random() * 90);
  }

  let selMode = 'coop';
  let selShip = localStorage.getItem('sb_ship');
  if (!C.SHIPS[selShip]) selShip = 'plasma';
  function selectMode(m) {
    selMode = m;
    document.querySelectorAll('.modeCard').forEach(c =>
      c.classList.toggle('sel', c.dataset.mode === m));
  }
  function selectShip(sh) {
    selShip = sh;
    localStorage.setItem('sb_ship', sh);
    document.querySelectorAll('.shipCard').forEach(c =>
      c.classList.toggle('sel', c.dataset.ship === sh));
  }
  function buildShipCards() {
    const wrap = document.getElementById('shipCards');
    wrap.innerHTML = '';
    for (const key of C.SHIP_ORDER) {
      const s = C.SHIPS[key];
      const card = document.createElement('div');
      card.className = 'shipCard' + (key === selShip ? ' sel' : '');
      card.dataset.ship = key;
      card.innerHTML = '<h4>' + s.icon + ' ' + s.name.toUpperCase() + '</h4><p>' + s.blurb + '</p>';
      card.addEventListener('click', () => { selectShip(key); SFX.unlock(); SFX.ui(); });
      wrap.appendChild(card);
    }
  }
  function wireMenu() {
    const nameInput = document.getElementById('nameInput');
    nameInput.value = localStorage.getItem('sb_name') || randomName();
    buildShipCards();
    document.querySelectorAll('.modeCard').forEach(c =>
      c.addEventListener('click', () => { selectMode(c.dataset.mode); SFX.unlock(); SFX.ui(); }));
    document.getElementById('playBtn').addEventListener('click', play);
    nameInput.addEventListener('keydown', (e) => { if (e.key === 'Enter') play(); });
    document.getElementById('dcReload').addEventListener('click', () => location.reload());
    document.getElementById('quitBtn').addEventListener('click', () => {
      if (confirm('Quit this battle and return to the menu?')) {
        clearSession();               // an intentional quit must not auto-resume
        location.reload();
      }
    });
    const instrOverlay = document.getElementById('instrOverlay');
    document.getElementById('instrBtn').addEventListener('click', () => {
      SFX.unlock(); SFX.ui();
      instrOverlay.classList.remove('hidden');
    });
    document.getElementById('instrClose').addEventListener('click', () => instrOverlay.classList.add('hidden'));
    instrOverlay.addEventListener('click', (e) => { if (e.target === instrOverlay) instrOverlay.classList.add('hidden'); });
  }

  function play() {
    SFX.unlock();
    // auto fullscreen (must happen inside the click gesture; ignore refusals)
    // older Safari / iPadOS only expose the webkit-prefixed API;
    // iPhone Safari has neither — it silently skips (no fullscreen possible there)
    const de = document.documentElement;
    const fsElement = document.fullscreenElement || document.webkitFullscreenElement;
    const requestFs = de.requestFullscreen || de.webkitRequestFullscreen;
    if (!fsElement && requestFs && params.get('auto') !== '1') {
      let fs;
      try { fs = requestFs.call(de); } catch (e) { /* ignore refusals */ }
      // on mobile, lock to landscape once fullscreen is granted
      if (fs && fs.then) {
        fs.then(() => {
          if (window.TOUCH && TOUCH.isTouch && screen.orientation && screen.orientation.lock)
            screen.orientation.lock('landscape').catch(() => {});
        }).catch(() => {});
      }
    }
    PAYWALL.ready.then(() => {
      if (PAYWALL.canStart()) joinBattle();
      else PAYWALL.show({ context: 'menu', onPass: joinBattle });
    });
  }

  function joinBattle() {
    const name = document.getElementById('nameInput').value.trim() || randomName();
    localStorage.setItem('sb_name', name);
    document.getElementById('menuMsg').textContent = 'Connecting…';
    token = newToken();               // Start Battle always begins fresh, never resumes
    expectStart = true;
    const joinMsg = { t: 'join', name, mode: selMode, ship: selShip, tk: token };
    if (NET.connected) {
      NET.send(joinMsg);
      return;
    }
    NET.onOpen = () => NET.send(joinMsg);
    NET.connect();
  }

  /* ---------------- network ---------------- */
  function wireNet() {
    NET.on('welcome', (w) => {
      if (lockedNext) {
        // the next battle began without an unlock: back to the menu — unless
        // an ad or purchase is still on screen, in which case wait for it
        if (!PAYWALL.busy) { leaveToMenu(true); return; }
        kickPending = true;
      }
      if (expectStart) {
        expectStart = false;
        if (lockedNext) countDeferred = true; else PAYWALL.started();
      }
      myId = w.id; myTeam = w.team; mode = w.mode; myName = w.name;
      myShip = C.SHIPS[w.ship] ? w.ship : 'plasma';
      // remember the live session so a reload resumes it (not while the paywall holds it)
      if (!lockedNext) saveSession();
      if (reconTimer) { clearTimeout(reconTimer); reconTimer = null; }
      ents = new Map();
      me = null; wasDead = false;
      pred.has = false;
      offsetInit = false;
      cam.init = false;
      WORLD.setMode(mode, myTeam);
      WORLD.reset();
      HUD.newGame(w);
      if (!joined) {
        joined = true;
        document.getElementById('menu').classList.add('hidden');
        document.getElementById('hudUi').classList.remove('hidden');
        INPUT.enabled = true;
        HUD.hideHelpSoon();
        if (window.TOUCH) TOUCH.show();
      }
    });
    NET.on('snap', onSnap);
    NET.on('pong', (m) => {
      const rtt = Math.max(0, Math.round(performance.now() - m.ts));
      document.getElementById('latency').textContent = rtt + 'ms';
    });
    setInterval(() => {
      if (joined && NET.connected) NET.send({ t: 'ping', ts: Math.round(performance.now()) });
    }, 2000);
    NET.on('roster', (m) => HUD.roster(m.list));
    NET.on('buyres', (m) => HUD.buyResult(m));
    NET.on('end', (m) => {
      HUD.end(m.win, m.msg);
      if (m.win) SFX.victory(); else SFX.defeat();
      expectStart = true;             // the server rolls straight into the next battle
      if (!PAYWALL.canStart() && !lockedNext) {
        lockedNext = true;
        clearSession();               // closing the app now must not resume into a free battle
        setTimeout(() => PAYWALL.show({
          context: 'end',
          onPass: () => {
            lockedNext = false; kickPending = false;
            saveSession();
            if (countDeferred) { countDeferred = false; PAYWALL.started(); }
          },
          onLeave: () => leaveToMenu(false),
          onIdle: () => { if (kickPending) leaveToMenu(true); }
        }), 2500);                    // let the victory / defeat screen land first
      }
    });
    NET.on('full', () => {
      clearSession();                 // nothing to resume in a full room
      document.getElementById('menuMsg').textContent = 'That battle is full — try another mode.';
    });
    NET.onClose = (was) => {
      if (joined) {
        HUD.disconnected();
        scheduleReconnect();          // keep trying — the server holds our ship for a while
      } else {
        document.getElementById('menuMsg').textContent = 'Could not connect to server.';
      }
    };
  }

  function scheduleReconnect() {
    if (reconTimer) return;
    reconTimer = setTimeout(() => {
      reconTimer = null;
      if (NET.connected) return;
      NET.onOpen = () => NET.send({ t: 'join', name: myName, mode, ship: myShip, tk: token });
      NET.connect();                  // on failure onClose fires and re-schedules
    }, 2000);
  }

  function onSnap(msg) {
    snapClock = msg.now;
    const nowSec = performance.now() / 1000;
    const target = msg.now - nowSec;
    if (!offsetInit) { timeOffset = target; offsetInit = true; }
    else timeOffset += (target - timeOffset) * 0.1;

    const seen = new Set();
    for (const row of msg.ents) {
      const id = row[0];
      seen.add(id);
      let e = ents.get(id);
      if (!e) {
        e = {
          id, kind: row[1], team: row[2],
          p0: { t: msg.now - 0.067, x: row[3], z: row[4], rot: row[5] },
          p1: { t: msg.now, x: row[3], z: row[4], rot: row[5] },
          hp: row[6], mhp: row[7], sh: row[8], msh: row[9],
          ship: row[10] || 0, boost: row[11] || 0
        };
        ents.set(id, e);
      } else {
        e.p0 = e.p1;
        e.p1 = { t: msg.now, x: row[3], z: row[4], rot: row[5] };
        e.hp = row[6]; e.mhp = row[7]; e.sh = row[8]; e.msh = row[9];
        e.ship = row[10] || 0; e.boost = row[11] || 0;
      }
    }
    for (const id of ents.keys()) if (!seen.has(id)) ents.delete(id);

    const m = msg.me;
    if (m) {
      if (m.dead && !wasDead) { SFX.death(); HUD.deathTipRandom(); pred.has = false; }
      if (!m.dead && wasDead) pred.has = false;
      wasDead = !!m.dead;
      me = m;
      HUD.setSnap(m, msg.now);
      const own = ents.get(myId);
      if (own && !m.dead) {
        if (!pred.has) {
          pred.x = own.p1.x; pred.z = own.p1.z;
          pred.vx = 0; pred.vz = 0; pred.rot = own.p1.rot;
          pred.has = true;
        } else {
          const exr = own.p1.x - pred.x, ezr = own.p1.z - pred.z;
          if (Math.hypot(exr, ezr) > 260) { pred.x = own.p1.x; pred.z = own.p1.z; }
          else { pred.x += exr * 0.22; pred.z += ezr * 0.22; }
        }
      } else if (m.dead) {
        lastMyPos = { x: m.x, z: m.z };
      }
    }

    // fog of war exploration from current ally positions
    const list = [];
    for (const e of ents.values())
      list.push({ id: e.id, kind: e.kind, team: e.team, x: e.p1.x, z: e.p1.z });
    HUD.fogUpdate(list);

    for (const ev of msg.ev) handleEvent(ev);
  }

  function handleEvent(ev) {
    switch (ev.e) {
      case 'shot': {
        const d = Math.hypot(ev.x - lastMyPos.x, ev.z - lastMyPos.z);
        if (ev.k === 'M') { if (d < 1100) SFX.bigShot(); break; } // missile is a live entity, not a bolt
        WORLD.bolt(ev.x, ev.z, ev.vx, ev.vz, ev.tm, ev.k, ev.sh);
        if (ev.k === 'B' || ev.k === 'R') { if (d < 1300) SFX.bigShot(); }
        else if (d < 75 && ev.tm === myTeam) SFX.shoot(true);
        else if (d < 850) SFX.shoot(false);
        break;
      }
      case 'beam': {
        WORLD.beam(ev.x0, ev.z0, ev.x1, ev.z1, ev.tm);
        // the lance streams beam events ~10/s for its whole burn — throttle the sfx
        const nowS = performance.now() / 1000;
        const d = Math.hypot(ev.x0 - lastMyPos.x, ev.z0 - lastMyPos.z);
        if (d < 1200 && nowS - lastBeamSfx > 0.55) { lastBeamSfx = nowS; SFX.bigShot(); }
        break;
      }
      case 'boom': {
        WORLD.boom(ev.x, ev.z, ev.r, lastMyPos.x, lastMyPos.z);
        const d = Math.hypot(ev.x - lastMyPos.x, ev.z - lastMyPos.z);
        if (d < 1500) SFX.explosion(ev.r >= 60);
        break;
      }
      case 'hit':
        if (ev.i === myId) { HUD.hurt(); SFX.hurt(); WORLD.hitFlash(ev.i); }
        else { WORLD.hitFlash(ev.i); if (Math.random() < 0.4) SFX.hit(); }
        break;
      case 'kill': {
        const mine = ev.ki === myId;
        HUD.killfeed(ev.an, ev.vn, ev.g, mine, ev.vn === myName);
        if (mine) { HUD.goldPopup(ev.x, ev.z, ev.g); SFX.coin(); }
        break;
      }
      case 'gpop':
        if (ev.ki === myId) { HUD.goldPopup(ev.x, ev.z, ev.g); SFX.coin(); }
        break;
      case 'ann':
        HUD.announceMsg(ev.m, ev.c);
        if (ev.m.indexOf('under attack') >= 0) SFX.warn();
        break;
      case 'ping':
        HUD.ping(ev.x, ev.z);
        break;
      case 'sdead':
        HUD.structDead(ev.i);
        break;
    }
  }

  /* ---------------- hotkeys ---------------- */
  function wireInput() {
    INPUT.onKey = (a) => {
      switch (a) {
        case 'shop': SFX.ui(); HUD.toggleShop(); break;
        case 'map': SFX.ui(); HUD.toggleMap(); break;
        case 'mute': {
          const m = SFX.toggleMute();
          HUD.announceMsg(m ? 'Sound off' : 'Sound on', '#9fb4d8');
          break;
        }
        case 'help': HUD.toggleHelp(); break;
        case 'esc':
          if (HUD.isMapOpen()) HUD.closeMap();
          else if (HUD.isShopOpen()) HUD.closeShop();
          break;
        case 'scores': HUD.showScores(true); break;
        case 'scoresUp': HUD.showScores(false); break;
        case 'buy1': HUD.buyKey(1); break;
        case 'buy2': HUD.buyKey(2); break;
        case 'buy3': HUD.buyKey(3); break;
        case 'buy4': HUD.buyKey(4); break;
        case 'buy5': HUD.buyKey(5); break;
        case 'missile': {
          if (!me || me.dead || !me.up || !me.up.r) break;
          if (me.mc > 0) break;
          const aim = INPUT.touchAimDir
            ? [lastMyPos.x + INPUT.touchAimDir[0] * 600, lastMyPos.z + INPUT.touchAimDir[1] * 600]
            : (window.TOUCH && TOUCH.isTouch)
              ? [lastMyPos.x + Math.cos(myRot) * 600, lastMyPos.z + Math.sin(myRot) * 600]
              : WORLD.screenToPlane(INPUT.mouseX, INPUT.mouseY);
          if (aim) NET.send({ t: 'ab', a: 'm', ax: Math.round(aim[0]), az: Math.round(aim[1]) });
          break;
        }
        case 'boost':
          if (!me || me.dead || !me.up || !me.up.r) break;
          if (me.bc > 0) break;
          NET.send({ t: 'ab', a: 'b' });
          break;
        case 'torpedo':
          if (!me || me.dead || !me.up || !me.up.k) break;
          if (me.tc > 0) break;
          NET.send({ t: 'ab', a: 't' });
          break;
      }
    };
    document.addEventListener('visibilitychange', () => {
      if (document.hidden && joined) NET.send({ t: 'in', tx: 0, tz: 0, ax: 0, az: 0, f: 0 });
    });
  }

  /* ---------------- frame loop ---------------- */
  function heroSpeed() {
    if (!me || !me.up) return C.STATS.H.speed;
    let sp = C.STATS.H.speed * (1 + me.up.e * C.UPG.e.per);
    if (me.ba) sp *= C.BOOST.mult + me.up.b * C.UPG2.b.per;
    return sp;
  }

  function loop(tms) {
    requestAnimationFrame(loop);
    const t = tms / 1000;
    let dt = t - lastFrame;
    lastFrame = t;
    if (dt <= 0 || dt > 0.25) dt = 0.033;

    if (!joined) {
      // menu background: slow drift around the sun
      const a = t * 0.045;
      const tx = Math.cos(a) * 900, tz = Math.sin(a) * 900;
      WORLD.render(dt, [], { tx, tz, zoom: 1.45, aim: null });
      return;
    }

    // touch right-stick aims relative to own ship; otherwise mouse aims
    const aim = INPUT.touchAimDir
      ? [lastMyPos.x + INPUT.touchAimDir[0] * 600, lastMyPos.z + INPUT.touchAimDir[1] * 600]
      : WORLD.screenToPlane(INPUT.mouseX, INPUT.mouseY);

    // own-ship prediction (mirrors server physics)
    if (me && !me.dead && pred.has) {
      let [tx, tz] = INPUT.thrust();
      const l = Math.hypot(tx, tz);
      if (l > 1) { tx /= l; tz /= l; }
      const sp = heroSpeed();
      const k = 1 - Math.exp(-4 * dt);
      pred.vx += (tx * sp - pred.vx) * k;
      pred.vz += (tz * sp - pred.vz) * k;
      pred.x += pred.vx * dt;
      pred.z += pred.vz * dt;
      pred.x = Math.max(-C.BOUND, Math.min(C.BOUND, pred.x));
      pred.z = Math.max(-C.BOUND, Math.min(C.BOUND, pred.z));
      const spd = Math.hypot(pred.vx, pred.vz);
      const firing = INPUT.firing() && !HUD.isShopOpen();
      if (firing && aim) {
        const adx = aim[0] - pred.x, adz = aim[1] - pred.z;
        if (adx * adx + adz * adz > 100)
          pred.rot = lerpAngle(pred.rot, Math.atan2(adz, adx), 1 - Math.exp(-12 * dt));
      } else if (spd > 30) {
        pred.rot = lerpAngle(pred.rot, Math.atan2(pred.vz, pred.vx), 1 - Math.exp(-10 * dt));
      }
    }

    // send input ~30 Hz (or immediately on change)
    const nowMs = performance.now();
    if (me && !me.dead) {
      let [tx, tz] = INPUT.thrust();
      const inp = {
        t: 'in', tx, tz,
        ax: aim ? Math.round(aim[0]) : Math.round(lastMyPos.x),
        az: aim ? Math.round(aim[1]) : Math.round(lastMyPos.z),
        f: INPUT.firing() && !HUD.isShopOpen() ? 1 : 0
      };
      const str = inp.tx + ',' + inp.tz + ',' + inp.f + ',' + (inp.ax >> 4) + ',' + (inp.az >> 4);
      if ((str !== lastInputStr && nowMs - lastInputAt > 33) || nowMs - lastInputAt > 133) {
        NET.send(inp);
        lastInputAt = nowMs;
        lastInputStr = str;
      }
    }

    // interpolate entities
    const rt = performance.now() / 1000 + timeOffset - 0.1;
    const ships = [];
    for (const e of ents.values()) {
      let x, z, rot, vx = 0, vz = 0;
      const span = e.p1.t - e.p0.t;
      if (e.id === myId && pred.has && me && !me.dead) {
        x = pred.x; z = pred.z; rot = pred.rot;
        vx = pred.vx; vz = pred.vz;
      } else {
        let al = span > 0.0001 ? (rt - e.p0.t) / span : 1;
        al = Math.max(0, Math.min(1.3, al));
        x = e.p0.x + (e.p1.x - e.p0.x) * al;
        z = e.p0.z + (e.p1.z - e.p0.z) * al;
        rot = lerpAngle(e.p0.rot, e.p1.rot, al);
        if (span > 0.0001) { vx = (e.p1.x - e.p0.x) / span; vz = (e.p1.z - e.p0.z) / span; }
      }
      ships.push({
        id: e.id, kind: e.kind, team: e.team, x, z, rot, hp: e.hp, mhp: e.mhp, sh: e.sh, msh: e.msh,
        ship: e.ship || 0, boost: e.boost || 0, vx, vz
      });
      if (e.id === myId) { lastMyPos = { x, z }; myRot = rot; }
    }

    // camera follow
    if (!cam.init) { cam.x = lastMyPos.x; cam.z = lastMyPos.z; cam.init = true; }
    const ck = 1 - Math.exp(-6 * dt);
    cam.x += (lastMyPos.x - cam.x) * ck;
    cam.z += (lastMyPos.z - cam.z) * ck;

    WORLD.render(dt, ships, { tx: cam.x, tz: cam.z, zoom: INPUT.zoom, aim: (me && !me.dead) ? aim : null });
    HUD.frame({ ships, myPos: lastMyPos, myRot, dt, now: t, me });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})();
