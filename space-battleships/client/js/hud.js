/* ============================================================
 * hud.js — radar, fog-of-war map, health bars, shop, killfeed,
 * scoreboard, announcements, death/end overlays.
 * ============================================================ */
'use strict';
(function () {
  const HUD = {};
  const $ = (id) => document.getElementById(id);

  let el = {};
  let onBuy = null;
  let myTeam = -1, myId = -1, mode = 'coop', myShip = 'plasma';
  let roster = new Map();          // id -> {nm, tm, k, d, b, u}
  let rosterList = [];
  let fog = new Uint8Array(60 * 60);
  let fogCanvas = null, fogCtx = null, fogDirty = true;
  let structures = new Map();      // id -> {kind, team, x, z}
  let pings = [];
  let popups = [];
  let feedTimer = [];
  let hurtT = 0;
  let lastMe = null;
  let mapOpen = false, shopOpen = false, scoresOpen = false;
  let fogSkip = 0;
  const GRID = 60, CELL = C.FOG_CELL;

  const DEATH_TIPS = [
    'Upgrade Hull Armour to survive starbase fire.',
    'Let your fleet tank the starbase — follow the cruisers in.',
    'Pirate cruisers drop big bounties. The pirate starbase drops huge ones.',
    'Shields regenerate after 3.5s out of combat.',
    'Press B near your starbase to buy upgrades.',
    'The MAP (M) reveals only sectors you have explored.',
    'Max all Mk I systems to unlock the Mk II Refit: twin cannons, missiles and a booster.',
    'Mk II: E or right-click fires a homing missile, SHIFT triggers the engine booster.',
    'Max all Mk II systems to unlock the Mk III Refit: double missiles + a heavy torpedo (R).',
    'The Mk III torpedo flies dead straight — line up the shot before firing.'
  ];

  /* ---------------- colors ---------------- */
  function relColor(team) {
    if (team === myTeam) return '#42e07a';
    if (team === 2) return '#ff2e6e';
    return '#ff5346';
  }
  function relColorStruct(team) {
    if (team === myTeam) return '#35c8ff';
    if (team === 2) return '#ff2e6e';
    return '#ff5346';
  }

  /* ---------------- init ---------------- */
  HUD.init = function (opts) {
    onBuy = opts.onBuy;
    ['overlay', 'radar', 'mapBtn', 'gold', 'pips', 'modeLabel', 'clock', 'announce',
      'killfeed', 'hullFill', 'hullText', 'shieldFill', 'shieldText', 'barsWrap',
      'shopHint', 'shop', 'shopRows', 'shopGoldVal', 'scoreboard', 'deathOverlay',
      'deathTimer', 'deathTip', 'endOverlay', 'endTitle', 'endMsg', 'endSub',
      'mapOverlay', 'mapCanvas', 'helpBox', 'dcOverlay',
      'abilities', 'abMissile', 'abBoost', 'abTorp', 'ffaBoard'].forEach(id => el[id] = $(id));

    fogCanvas = document.createElement('canvas');
    fogCanvas.width = GRID; fogCanvas.height = GRID;
    fogCtx = fogCanvas.getContext('2d');

    buildShopRows(null);
    el.shopRows.addEventListener('click', (e) => {
      const b = e.target.closest('.shopBuy');
      if (b && !b.disabled && onBuy) onBuy(b.dataset.it);
    });
    el.mapBtn.addEventListener('click', () => HUD.toggleMap());
    el.mapOverlay.addEventListener('click', (e) => { if (e.target === el.mapOverlay) HUD.toggleMap(); });
    // click anywhere outside the shop closes it (but not the button that opens it);
    // on pointerup so the dismissing click can't register as weapon fire
    document.addEventListener('pointerup', (e) => {
      if (!shopOpen) return;
      if (el.shop.contains(e.target) || e.target.closest('#tShop')) return;
      HUD.closeShop();
    });

    resizeOverlay();
    addEventListener('resize', resizeOverlay);
  };

  function resizeOverlay() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    el.overlay.width = Math.round(innerWidth * dpr);
    el.overlay.height = Math.round(innerHeight * dpr);
    const rctx = el.radar.getContext('2d');
    el.radar.width = 190 * dpr; el.radar.height = 190 * dpr;
    rctx.scale(dpr, dpr);
    el.mapCanvas.width = 640; el.mapCanvas.height = 640;
  }

  /* ---------------- game lifecycle ---------------- */
  HUD.newGame = function (welcome) {
    myTeam = welcome.team; myId = welcome.id; mode = welcome.mode;
    myShip = C.SHIPS[welcome.ship] ? welcome.ship : 'plasma';
    el.dcOverlay.classList.add('hidden');       // reconnected (or fresh join)
    // ship-themed shop + launcher icon
    const shipDef = C.SHIPS[myShip];
    const st = $('shopTitle');
    if (st) st.textContent = '⬡ ' + shipDef.shop;
    const mIcon = el.abMissile.querySelector('.abIcon');
    if (mIcon) mIcon.textContent = shipDef.icon;
    const tM = $('tMissile');
    if (tM) tM.textContent = shipDef.icon;
    fog = new Uint8Array(GRID * GRID);
    fogDirty = true;
    structures = new Map();
    pings = []; popups = []; hurtT = 0;
    roster = new Map(); rosterList = [];
    el.endOverlay.classList.add('hidden');
    el.deathOverlay.classList.add('hidden');
    el.killfeed.innerHTML = '';
    el.announce.innerHTML = '';
    const label = mode === 'ffa' ? 'FREE FOR ALL — first to ' + C.FFA_KILLS_TO_WIN + ' kills'
      : mode === 'team' ? 'TEAM BATTLE — destroy the enemy starbase'
        : 'CO-OP — destroy the AI starbase';
    el.modeLabel.textContent = label;
    buildShopRows(null);
    el.abilities.classList.add('hidden');
    el.ffaBoard.classList.remove('hidden');
    el.ffaBoard.innerHTML = '';
    HUD.closeShop(); HUD.closeMap();
  };

  HUD.myTeam = function () { return myTeam; };

  /* ---------------- snapshot-driven state ---------------- */
  HUD.setSnap = function (me, now) {
    lastMe = me;
    el.gold.textContent = me.g;
    // clock
    const m = Math.floor(now / 60), s = Math.floor(now % 60);
    el.clock.textContent = m + ':' + (s < 10 ? '0' : '') + s;
    // bars
    const hpF = me.mhp ? me.hp / me.mhp : 0;
    el.hullFill.style.width = (hpF * 100).toFixed(1) + '%';
    el.hullFill.style.background = hpF < 0.3 ? '#ff4545' : hpF < 0.6 ? '#ffb347' : '#42e07a';
    el.hullText.textContent = me.hp + ' / ' + me.mhp;
    const shieldRow = document.getElementById('shieldRow');
    if (me.msh > 0) {
      shieldRow.style.display = '';
      el.shieldFill.style.width = (me.sh / me.msh * 100).toFixed(1) + '%';
      el.shieldText.textContent = me.sh + ' / ' + me.msh;
    } else {
      shieldRow.style.display = 'none';
    }
    // upgrade pips (switch to the current tier's tracks after each refit)
    let pipsHtml = '';
    const order = me.up.k ? C.UPG3_ORDER : me.up.r ? C.UPG2_ORDER : C.UPG_ORDER;
    for (const it of order) {
      const lv = me.up[it] || 0;
      pipsHtml += '<div class="upgTag' + (lv >= C.MAX_LVL ? ' maxed' : '') + (me.up.r ? ' mk2' : '') + '">' +
        it.toUpperCase() + '<b>' + lv + '</b></div>';
    }
    el.pips.innerHTML = pipsHtml;
    // Mk II ability cooldowns (and matching touch buttons)
    const tBtns = $('tBtns');
    if (me.up.r && !me.dead) {
      el.abilities.classList.remove('hidden');
      if (tBtns) tBtns.classList.remove('hidden');
      updateAbility(el.abMissile, me.mc, C.MISSILE.cd, false);
      updateAbility(el.abBoost, me.bc, C.BOOST.cd, !!me.ba);
      el.abTorp.classList.toggle('hidden', !me.up.k);
      const tTorp = $('tTorp');
      if (tTorp) tTorp.classList.toggle('hidden', !me.up.k);
      if (me.up.k) updateAbility(el.abTorp, me.tc, C.TORPEDO.cd, false);
    } else {
      el.abilities.classList.add('hidden');
      if (tBtns) tBtns.classList.add('hidden');
    }
    // death overlay
    if (me.dead) {
      el.deathOverlay.classList.remove('hidden');
      el.deathTimer.textContent = me.rs.toFixed(1) + 's';
    } else {
      el.deathOverlay.classList.add('hidden');
    }
    // shop availability
    el.shopHint.classList.toggle('hidden', !me.nb || me.dead || shopOpen);
    if (shopOpen) refreshShop();
  };

  function updateAbility(box, cdLeft, cdTotal, active) {
    const ready = cdLeft <= 0;
    box.classList.toggle('ready', ready && !active);
    box.classList.toggle('active', active);
    const fill = box.querySelector('.abFill');
    fill.style.height = ready ? '0%' : Math.min(100, cdLeft / cdTotal * 100).toFixed(0) + '%';
    const cd = box.querySelector('.abCd');
    cd.textContent = ready ? '' : cdLeft.toFixed(1);
  }

  /* ---------------- shop ---------------- */
  let shopTier = -1;          // 0 = Mk I + refit, 1 = Mk II + Mk III refit, 2 = Mk III rows
  let shopItems = [];         // items behind the current rows (keys 1..n)

  function tier1Maxed(up) {
    return C.UPG_ORDER.every(k => up[k] >= C.MAX_LVL);
  }
  function tier2Maxed(up) {
    return C.UPG2_ORDER.every(k => up[k] >= C.MAX_LVL);
  }

  function buildShopRows(up) {
    shopTier = up && up.k ? 2 : up && up.r ? 1 : 0;
    shopItems = [];
    // weapon tracks take the flavor of the chosen ship class
    const shipDef = C.SHIPS[myShip] || C.SHIPS.plasma;
    const themed = (base, key) => (key === 'w' || key === 'm') && shipDef[key]
      ? Object.assign({}, base, shipDef[key]) : base;
    if (shopTier === 2) {
      for (const it of C.UPG3_ORDER) shopItems.push({ it, def: C.UPG3[it], max: C.MAX_LVL });
    } else if (shopTier === 1) {
      for (const it of C.UPG2_ORDER) shopItems.push({ it, def: themed(C.UPG2[it], it), max: C.MAX_LVL });
      shopItems.push({ it: 'k', def: C.REFIT3, max: 1, refit: true });
    } else {
      for (const it of C.UPG_ORDER) shopItems.push({ it, def: themed(C.UPG[it], it), max: C.MAX_LVL });
      shopItems.push({ it: 'r', def: C.REFIT, max: 1, refit: true });
    }
    el.shopRows.innerHTML = '';
    let idx = 1;
    for (const item of shopItems) {
      const row = document.createElement('div');
      row.className = 'shopRow' + (item.refit ? ' refit' : '');
      row.id = 'shopRow_' + item.it;
      row.innerHTML =
        '<div class="shopKey">' + idx + '</div>' +
        '<div class="shopInfo"><div class="shopName">' + item.def.name + '</div>' +
        '<div class="shopDesc">' + item.def.desc + '</div>' +
        '<div class="shopPips">' + '<span class="pip"></span>'.repeat(item.max) + '</div></div>' +
        '<button class="shopBuy" data-it="' + item.it + '"><span class="cost"></span></button>';
      el.shopRows.appendChild(row);
      idx++;
    }
  }

  function refreshShop() {
    if (!lastMe) return;
    el.shopGoldVal.textContent = lastMe.g;
    if ((lastMe.up.k ? 2 : lastMe.up.r ? 1 : 0) !== shopTier) buildShopRows(lastMe.up);
    for (const item of shopItems) {
      const row = $('shopRow_' + item.it);
      const lvl = lastMe.up[item.it] || 0;
      const pips = row.querySelectorAll('.pip');
      pips.forEach((p, i) => p.classList.toggle('on', i < lvl));
      const btn = row.querySelector('.shopBuy');
      const cost = row.querySelector('.cost');
      const locked = item.refit && (item.it === 'r' ? !tier1Maxed(lastMe.up) : !tier2Maxed(lastMe.up));
      if (lvl >= item.max) {
        cost.textContent = 'MAX';
        btn.disabled = true;
      } else if (locked) {
        cost.textContent = 'LOCKED';
        btn.disabled = true;
      } else {
        const price = item.refit ? (item.it === 'k' ? C.REFIT3.cost : C.REFIT.cost) : item.def.costs[lvl];
        cost.textContent = price + 'g';
        btn.disabled = !lastMe.nb || lastMe.dead || lastMe.g < price;
      }
    }
  }
  HUD.openShop = function () {
    if (!lastMe || (!lastMe.nb && mode !== 'ffa')) { HUD.announceMsg('Return to your starbase to buy upgrades', '#ffb347'); return; }
    shopOpen = true;
    el.shop.classList.remove('hidden');
    refreshShop();
  };
  HUD.closeShop = function () { shopOpen = false; el.shop.classList.add('hidden'); };
  HUD.toggleShop = function () { shopOpen ? HUD.closeShop() : HUD.openShop(); };
  HUD.isShopOpen = function () { return shopOpen; };
  HUD.buyKey = function (n) {
    if (!shopOpen) return;
    const item = shopItems[n - 1];
    if (item && onBuy) onBuy(item.it);
  };
  HUD.buyResult = function (msg) {
    if (msg.ok) {
      SFX.buy();
      HUD.closeShop();
      if (msg.it === 'r') HUD.announceMsg('⬢ Mk II Refit installed! E/right-click: missile · SHIFT: booster', '#ffd76b');
      if (msg.it === 'k') HUD.announceMsg('⬢ Mk III Refit installed! Double missiles · R: heavy torpedo', '#ffd76b');
    } else {
      SFX.error();
      const reasons = {
        gold: 'Not enough gold', range: 'Too far from your starbase', max: 'Already at max level',
        dead: 'Ship destroyed', locked: 'Locked — max all systems of the previous tier first'
      };
      if (reasons[msg.reason]) HUD.announceMsg(reasons[msg.reason], '#ffb347');
    }
    if (shopOpen) refreshShop();
  };

  /* ---------------- map / fog ---------------- */
  HUD.toggleMap = function () { mapOpen ? HUD.closeMap() : (mapOpen = true, el.mapOverlay.classList.remove('hidden')); };
  HUD.closeMap = function () { mapOpen = false; el.mapOverlay.classList.add('hidden'); };
  HUD.isMapOpen = function () { return mapOpen; };

  HUD.fogUpdate = function (ships) {
    // remember structures whenever seen
    for (const s of ships) {
      if (s.kind === 'B' || s.kind === 'R')
        if (!structures.has(s.id)) structures.set(s.id, { kind: s.kind, team: s.team, x: s.x, z: s.z });
    }
    if (fogSkip++ % 3 !== 0) return;
    for (const s of ships) {
      if (s.team !== myTeam) continue;
      const vision = (C.STATS[s.kind] && C.STATS[s.kind].vision) || 0;
      if (!vision) continue;
      const vr = vision * 0.95;
      const c0x = Math.max(0, Math.floor((s.x - vr + 3000) / CELL));
      const c1x = Math.min(GRID - 1, Math.floor((s.x + vr + 3000) / CELL));
      const c0z = Math.max(0, Math.floor((s.z - vr + 3000) / CELL));
      const c1z = Math.min(GRID - 1, Math.floor((s.z + vr + 3000) / CELL));
      const vr2 = vr * vr;
      for (let cz = c0z; cz <= c1z; cz++) {
        for (let cx = c0x; cx <= c1x; cx++) {
          const i = cz * GRID + cx;
          if (fog[i]) continue;
          const wx = cx * CELL - 3000 + CELL / 2;
          const wz = cz * CELL - 3000 + CELL / 2;
          const dx = wx - s.x, dz = wz - s.z;
          if (dx * dx + dz * dz <= vr2) { fog[i] = 1; fogDirty = true; }
        }
      }
    }
  };

  function cellExplored(x, z) {
    const cx = Math.floor((x + 3000) / CELL), cz = Math.floor((z + 3000) / CELL);
    if (cx < 0 || cz < 0 || cx >= GRID || cz >= GRID) return false;
    return fog[cz * GRID + cx] === 1;
  }

  HUD.structDead = function (id) { structures.delete(id); };

  function drawMap(ships, myPos) {
    const ctx = el.mapCanvas.getContext('2d');
    const S = 640 / 6000;
    const px = (x) => (x + 3000) * S;
    ctx.clearRect(0, 0, 640, 640);

    if (fogDirty) {
      const img = fogCtx.createImageData(GRID, GRID);
      for (let i = 0; i < fog.length; i++) {
        const o = i * 4, e = fog[i];
        img.data[o] = e ? 26 : 7;
        img.data[o + 1] = e ? 40 : 11;
        img.data[o + 2] = e ? 66 : 21;
        img.data[o + 3] = 255;
      }
      fogCtx.putImageData(img, 0, 0);
      fogDirty = false;
    }
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(fogCanvas, 0, 0, 640, 640);

    // grid lines
    ctx.strokeStyle = 'rgba(90,130,200,0.12)';
    ctx.lineWidth = 1;
    for (let v = -3000; v <= 3000; v += 1000) {
      ctx.beginPath(); ctx.moveTo(px(v), 0); ctx.lineTo(px(v), 640); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, px(v)); ctx.lineTo(640, px(v)); ctx.stroke();
    }
    // asteroid belt hint
    ctx.strokeStyle = 'rgba(140,130,120,0.25)';
    ctx.setLineDash([3, 5]);
    ctx.beginPath(); ctx.arc(320, 320, 3250 * S, 0, Math.PI * 2); ctx.stroke();
    ctx.setLineDash([]);

    // sun + planets (only if explored)
    if (cellExplored(0, 0)) {
      const g = ctx.createRadialGradient(320, 320, 2, 320, 320, 26);
      g.addColorStop(0, 'rgba(255,190,80,0.95)');
      g.addColorStop(1, 'rgba(255,120,20,0)');
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(320, 320, 26, 0, Math.PI * 2); ctx.fill();
    }
    ctx.font = '9px sans-serif';
    for (const p of C.PLANETS) {
      if (!cellExplored(p.x, p.z)) continue;
      const c = '#' + p.color.toString(16).padStart(6, '0');
      ctx.fillStyle = c;
      ctx.globalAlpha = 0.8;
      ctx.beginPath(); ctx.arc(px(p.x), px(p.z), Math.max(4, p.r * S), 0, Math.PI * 2); ctx.fill();
      ctx.globalAlpha = 0.6;
      ctx.fillText(p.name, px(p.x) + 8, px(p.z) - 6);
      ctx.globalAlpha = 1;
    }

    // remembered structures
    for (const st of structures.values()) {
      ctx.fillStyle = relColorStruct(st.team);
      const x = px(st.x), z = px(st.z);
      ctx.save();
      ctx.translate(x, z);
      if (st.kind === 'R') {
        ctx.rotate(Math.PI / 4);
        ctx.fillRect(-6, -6, 12, 12);
        ctx.restore();
        ctx.fillStyle = '#000';
        ctx.font = 'bold 9px sans-serif';
        ctx.fillText('☠', x - 5, z + 3);
      } else {
        ctx.fillRect(-7, -7, 14, 14);
        ctx.restore();
        ctx.fillStyle = '#0a1020';
        ctx.font = 'bold 8px sans-serif';
        ctx.fillText(st.team === myTeam ? 'HQ' : '✦', x - 6, z + 3);
      }
    }

    // FFA beacons
    if (mode === 'ffa') {
      ctx.fillStyle = 'rgba(80,200,255,0.7)';
      for (const b of C.FFA_BEACONS) {
        if (!cellExplored(b.x, b.z)) continue;
        ctx.save(); ctx.translate(px(b.x), px(b.z)); ctx.rotate(Math.PI / 4);
        ctx.fillRect(-3, -3, 6, 6); ctx.restore();
      }
    }

    // live entities
    for (const s of ships) {
      if (s.kind === 'B' || s.kind === 'R' || s.kind === 'M') continue;
      const isHero = s.kind === 'H';
      ctx.fillStyle = relColor(s.team);
      ctx.beginPath();
      ctx.arc(px(s.x), px(s.z), isHero ? 4.5 : 2.5, 0, Math.PI * 2);
      ctx.fill();
      if (s.id === myId) {
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(px(s.x), px(s.z), 7, 0, Math.PI * 2); ctx.stroke();
      }
    }
    if (myPos && lastMe && lastMe.dead) {
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(px(myPos.x), px(myPos.z), 7, 0, Math.PI * 2); ctx.stroke();
    }

    // pings
    for (const p of pings) {
      const k = p.age / 3;
      ctx.strokeStyle = 'rgba(255,70,90,' + (1 - k) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(px(p.x), px(p.z), 6 + (p.age % 1) * 22, 0, Math.PI * 2);
      ctx.stroke();
    }

    // frame + compass
    ctx.strokeStyle = 'rgba(90,160,255,0.5)';
    ctx.lineWidth = 2;
    ctx.strokeRect(1, 1, 638, 638);
    ctx.fillStyle = 'rgba(160,200,255,0.8)';
    ctx.font = 'bold 12px sans-serif';
    ctx.fillText('N', 316, 16);
  }

  /* ---------------- radar ---------------- */
  function drawRadar(ships, myPos, myRot, now) {
    const ctx = el.radar.getContext('2d');
    const Rr = 87, cx = 95, cy = 95;
    ctx.clearRect(0, 0, 190, 190);
    // background
    const g = ctx.createRadialGradient(cx, cy, 6, cx, cy, Rr);
    g.addColorStop(0, 'rgba(14,26,48,0.9)');
    g.addColorStop(1, 'rgba(6,12,26,0.92)');
    ctx.fillStyle = g;
    ctx.beginPath(); ctx.arc(cx, cy, Rr, 0, Math.PI * 2); ctx.fill();
    // rings
    ctx.strokeStyle = 'rgba(70,140,220,0.28)';
    ctx.lineWidth = 1;
    for (const rr of [Rr * 0.33, Rr * 0.66, Rr]) {
      ctx.beginPath(); ctx.arc(cx, cy, rr, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.beginPath(); ctx.moveTo(cx - Rr, cy); ctx.lineTo(cx + Rr, cy); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(cx, cy - Rr); ctx.lineTo(cx, cy + Rr); ctx.stroke();
    // sweep
    const sw = now * 1.4;
    ctx.save();
    ctx.beginPath(); ctx.arc(cx, cy, Rr, 0, Math.PI * 2); ctx.clip();
    for (let i = 0; i < 14; i++) {
      const a = sw - i * 0.035;
      ctx.strokeStyle = 'rgba(80,220,180,' + (0.30 * (1 - i / 14)) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + Math.cos(a) * Rr, cy + Math.sin(a) * Rr);
      ctx.stroke();
    }
    ctx.restore();

    if (!myPos) return;
    const scale = Rr / C.RADAR_RANGE;
    // dots
    for (const s of ships) {
      if (s.id === myId || s.kind === 'M') continue;
      const dx = s.x - myPos.x, dz = s.z - myPos.z;
      const d = Math.hypot(dx, dz);
      if (d > C.RADAR_RANGE) continue;
      const x = cx + dx * scale, y = cy + dz * scale;
      ctx.fillStyle = relColor(s.team);
      if (s.kind === 'B' || s.kind === 'R') {
        ctx.fillStyle = relColorStruct(s.team);
        ctx.fillRect(x - 3.5, y - 3.5, 7, 7);
      } else {
        ctx.beginPath();
        ctx.arc(x, y, s.kind === 'H' ? 3.2 : 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // remembered structures within range (even if not live-visible)
    for (const st of structures.values()) {
      const dx = st.x - myPos.x, dz = st.z - myPos.z;
      if (Math.hypot(dx, dz) > C.RADAR_RANGE) continue;
      ctx.strokeStyle = relColorStruct(st.team);
      ctx.lineWidth = 1;
      ctx.strokeRect(cx + dx * scale - 3.5, cy + dz * scale - 3.5, 7, 7);
    }
    // pings
    for (const p of pings) {
      const dx = p.x - myPos.x, dz = p.z - myPos.z;
      if (Math.hypot(dx, dz) > C.RADAR_RANGE) continue;
      ctx.strokeStyle = 'rgba(255,70,90,' + (1 - p.age / 3) + ')';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx + dx * scale, cy + dz * scale, 4 + (p.age % 1) * 12, 0, Math.PI * 2);
      ctx.stroke();
    }
    // self
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(myRot);
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(6, 0); ctx.lineTo(-4, 4); ctx.lineTo(-2, 0); ctx.lineTo(-4, -4);
    ctx.closePath(); ctx.fill();
    ctx.restore();
  }

  /* ---------------- overlay: bars, names, popups, vignette ---------------- */
  function drawOverlay(state) {
    const ctx = el.overlay.getContext('2d');
    const dpr = Math.min(devicePixelRatio || 1, 2);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, innerWidth, innerHeight);

    for (const s of state.ships) {
      if (s.kind === 'M') continue;
      const p = WORLD.project(s.x, WORLD.barHeight(s.kind), s.z);
      if (!p[2]) continue;
      const isHero = s.kind === 'H';
      const isStruct = s.kind === 'B' || s.kind === 'R';
      const w = isStruct ? 92 : isHero ? 46 : s.kind === 'C' || s.kind === 'Q' ? 54 : 28;
      const h = isStruct ? 6 : 4;
      const x = p[0] - w / 2, y = p[1];
      // own hull/shield already live in the bottom HUD bars, so skip them here
      if (s.id !== myId) {
        // hull
        ctx.fillStyle = 'rgba(8,12,20,0.75)';
        ctx.fillRect(x - 1, y - 1, w + 2, h + 2);
        const hpF = s.mhp ? Math.max(0, s.hp / s.mhp) : 0;
        ctx.fillStyle = relColor(s.team);
        ctx.fillRect(x, y, w * hpF, h);
        // shield
        if (s.msh > 0) {
          ctx.fillStyle = 'rgba(8,12,20,0.75)';
          ctx.fillRect(x - 1, y - 5, w + 2, 4);
          ctx.fillStyle = '#56c8ff';
          ctx.fillRect(x, y - 4, w * Math.max(0, s.sh / s.msh), 2.5);
        }
      }
      // names on heroes
      if (isHero) {
        const r = roster.get(s.id);
        const nm = r ? (r.b ? '⌬ ' : '') + r.nm : '';
        if (nm) {
          ctx.font = s.id === myId ? 'bold 12px "Segoe UI", sans-serif' : '11px "Segoe UI", sans-serif';
          ctx.textAlign = 'center';
          ctx.fillStyle = 'rgba(0,0,0,0.6)';
          ctx.fillText(nm, p[0] + 1, y - (s.msh > 0 ? 10 : 6) + 1);
          ctx.fillStyle = s.id === myId ? '#ffffff' : relColor(s.team);
          ctx.fillText(nm, p[0], y - (s.msh > 0 ? 10 : 6));
          ctx.textAlign = 'left';
        }
      }
      if (isStruct) {
        ctx.font = 'bold 11px "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        const label = s.kind === 'R' ? '☠ PIRATE STARBASE' : (s.team === myTeam ? '✦ ALLIED STARBASE' : '✦ ENEMY STARBASE');
        ctx.fillStyle = relColorStruct(s.team);
        ctx.fillText(label, p[0], y - 8);
        ctx.textAlign = 'left';
      }
    }

    // gold popups
    for (let i = popups.length - 1; i >= 0; i--) {
      const pp = popups[i];
      pp.age += state.dt;
      if (pp.age > 1.3) { popups.splice(i, 1); continue; }
      const p = WORLD.project(pp.x, 40 + pp.age * 55, pp.z);
      if (!p[2]) continue;
      ctx.globalAlpha = Math.max(0, 1 - pp.age / 1.3);
      ctx.font = 'bold 15px "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd76b';
      ctx.fillText('+' + pp.amt + 'g', p[0], p[1]);
      ctx.textAlign = 'left';
      ctx.globalAlpha = 1;
    }

    // hurt vignette + low hp pulse
    let vig = 0;
    if (hurtT > 0) { vig = Math.min(0.5, hurtT); hurtT -= state.dt * 2; }
    if (lastMe && !lastMe.dead && lastMe.mhp && lastMe.hp / lastMe.mhp < 0.3)
      vig = Math.max(vig, 0.22 + 0.1 * Math.sin(state.now * 6));
    if (vig > 0.01) {
      const g = ctx.createRadialGradient(innerWidth / 2, innerHeight / 2, Math.min(innerWidth, innerHeight) * 0.35,
        innerWidth / 2, innerHeight / 2, Math.max(innerWidth, innerHeight) * 0.72);
      g.addColorStop(0, 'rgba(255,30,30,0)');
      g.addColorStop(1, 'rgba(255,30,30,' + vig + ')');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, innerWidth, innerHeight);
    }
  }

  HUD.hurt = function () { hurtT = Math.min(0.9, hurtT + 0.35); };
  HUD.goldPopup = function (x, z, amt) { popups.push({ x, z, amt, age: 0 }); };
  HUD.ping = function (x, z) { pings.push({ x, z, age: 0 }); };

  /* ---------------- per-frame ---------------- */
  HUD.frame = function (state) {
    for (let i = pings.length - 1; i >= 0; i--) {
      pings[i].age += state.dt;
      if (pings[i].age > 3) pings.splice(i, 1);
    }
    drawOverlay(state);
    drawRadar(state.ships, state.myPos, state.myRot, state.now);
    if (mapOpen) drawMap(state.ships, state.myPos);
  };

  /* ---------------- feed / announce / scores ---------------- */
  HUD.killfeed = function (an, vn, g, mine, victimIsMe) {
    const div = document.createElement('div');
    div.className = 'feedItem';
    div.innerHTML = '<span class="' + (mine ? 'me' : '') + '">' + esc(an) + '</span>' +
      ' <span class="x">✕</span> <span class="' + (victimIsMe ? 'me' : '') + '">' + esc(vn) + '</span>' +
      (mine && g ? ' <span class="g">+' + g + 'g</span>' : '');
    el.killfeed.prepend(div);
    while (el.killfeed.children.length > 6) el.killfeed.lastChild.remove();
    setTimeout(() => { div.classList.add('fade'); setTimeout(() => div.remove(), 900); }, 6000);
  };

  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;'); }

  HUD.announceMsg = function (m, c) {
    const div = document.createElement('div');
    div.className = 'annItem';
    div.style.color = c || '#cfe0ff';
    div.textContent = m;
    el.announce.appendChild(div);
    while (el.announce.children.length > 3) el.announce.firstChild.remove();
    setTimeout(() => { div.classList.add('fade'); setTimeout(() => div.remove(), 900); }, 3600);
  };

  HUD.roster = function (list) {
    rosterList = list;
    roster = new Map();
    for (const r of list) roster.set(r.i, r);
    if (scoresOpen) buildScores();
    buildFfaBoard();
  };

  /* persistent kills/deaths leaderboard (all modes) */
  function buildFfaBoard() {
    const rows = rosterList.slice().sort((a, b) => b.k - a.k || a.d - b.d);
    const sub = mode === 'ffa' ? '<span class="dim">first to ' + C.FFA_KILLS_TO_WIN + '</span>' : '';
    let html = '<div class="fbTitle">LEADERBOARD ' + sub + '</div>' +
      '<div class="fbRow fbHead"><span class="fbRank"></span><span class="fbName"></span>' +
      '<span class="fbLvl">L</span><span class="fbKills">K</span><span class="fbDeaths">D</span></div>';
    rows.forEach((r, i) => {
      const enemy = mode !== 'ffa' && r.tm !== myTeam;
      html += '<div class="fbRow' + (r.i === myId ? ' self' : '') + (enemy ? ' enemy' : '') + '">' +
        '<span class="fbRank">' + (i + 1) + '</span>' +
        '<span class="fbName">' + (r.b ? '⌬ ' : '') + esc(r.nm) + '</span>' +
        '<span class="fbLvl">' + r.u + '</span>' +
        '<span class="fbKills">' + r.k + '</span>' +
        '<span class="fbDeaths">' + r.d + '</span></div>';
    });
    el.ffaBoard.innerHTML = html;
  }

  function buildScores() {
    const sb = el.scoreboard;
    let html = '<div class="sbTitle">SCOREBOARD</div>';
    const groups = new Map();
    for (const r of rosterList) {
      let key;
      if (mode === 'ffa') key = 'CAPTAINS';
      else key = r.tm === myTeam ? 'YOUR FLEET' : 'ENEMY FLEET';
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    const order = mode === 'ffa' ? ['CAPTAINS'] : ['YOUR FLEET', 'ENEMY FLEET'];
    for (const key of order) {
      const rows = (groups.get(key) || []).sort((a, b) => b.k - a.k);
      if (!rows.length) continue;
      html += '<div class="sbGroup ' + (key === 'ENEMY FLEET' ? 'enemy' : '') + '">' + key + '</div>';
      html += '<table><tr><th></th><th>K</th><th>D</th><th>LVL</th></tr>';
      for (const r of rows) {
        html += '<tr class="' + (r.i === myId ? 'self' : '') + '"><td>' +
          (r.b ? '⌬ ' : '') + esc(r.nm) + '</td><td>' + r.k + '</td><td>' + r.d + '</td><td>' + r.u + '</td></tr>';
      }
      html += '</table>';
    }
    sb.innerHTML = html;
  }

  HUD.showScores = function (show) {
    scoresOpen = show;
    el.scoreboard.classList.toggle('hidden', !show);
    if (show) buildScores();
  };

  HUD.toggleHelp = function () { el.helpBox.classList.toggle('hidden'); };
  HUD.hideHelpSoon = function () {
    setTimeout(() => el.helpBox.classList.add('hidden'), 16000);
  };

  HUD.deathTipRandom = function () {
    el.deathTip.textContent = DEATH_TIPS[Math.floor(Math.random() * DEATH_TIPS.length)];
  };

  HUD.end = function (win, msg) {
    el.endOverlay.classList.remove('hidden');
    el.endTitle.textContent = win ? 'VICTORY' : 'DEFEAT';
    el.endTitle.className = win ? 'win' : 'lose';
    el.endMsg.textContent = msg;
    el.endSub.textContent = 'Next battle starting shortly…';
  };

  HUD.disconnected = function () {
    el.dcOverlay.classList.remove('hidden');
  };

  window.HUD = HUD;
})();
