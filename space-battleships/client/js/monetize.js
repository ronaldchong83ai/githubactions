/* ============================================================
 * monetize.js — the "keep battling" paywall (see MONETIZATION.md).
 *
 * Free players get a set number of battles (normally 1). After that,
 * every new battle needs either the one-time "Unlimited battles"
 * purchase (Google Play Billing, Android app only) or a watched
 * rewarded ad (Google H5 Games Ads), which buys exactly one battle.
 *
 * The server decides whether any of this is on (GET /api/monetize).
 * Off — the default — means this file does nothing at all. Builds hosted
 * elsewhere (itch.io: window.SB_SERVER set) never show a paywall, and
 * neither do PCs: they play free from the URL (device.js).
 *
 * The iPhone app is the exception: it sells the same unlock through Apple
 * In-App Purchase (ios/Sources/Store.swift), with the paywall always on.
 *
 * If a player can neither pay nor get an ad (ads not set up, no ad to
 * show, purchases not available where they play), they play free:
 * the game never leaves someone stuck with no way forward.
 *
 * Storage (localStorage): sb_started — battles begun, sb_passes —
 * ad-earned battles not yet used, sb_unlimited — '1' once bought.
 * ============================================================ */
'use strict';
(function () {
  const K_STARTED = 'sb_started', K_PASSES = 'sb_passes', K_UNL = 'sb_unlimited';
  const PLAY_METHOD = 'https://play.google.com/billing';

  const cfg = { paywall: false, free: 1, sku: '', play: false, ads: '', adTest: false };
  // the iPhone app's bridge to Apple In-App Purchase; absent everywhere else
  const apple = window.webkit && window.webkit.messageHandlers && window.webkit.messageHandlers.store;
  let svc = null, item = null;          // store service (Google Play or Apple) + product
  let busy = false;                     // an ad or the Play purchase sheet is up
  let cur = null;                       // options of the open paywall
  let adShow = null;                    // H5 ads: call to start the ready rewarded ad
  let adEarned = false;
  let resumeSound = false;

  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { /* ignore */ } };
  const del = (k) => { try { localStorage.removeItem(k); } catch (e) { /* ignore */ } };
  const num = (k) => Math.max(0, parseInt(get(k), 10) || 0);
  const $ = (id) => document.getElementById(id);
  const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

  /* ---------------- setup ---------------- */

  const ready = (apple
    ? Promise.resolve().then(() => { cfg.paywall = true; })
    : window.SB_SERVER || !DEVICE.mobile || !window.fetch
    ? Promise.resolve()
    : fetch('/api/monetize', { cache: 'no-store' })
      .then((r) => r.ok ? r.json() : {})
      .then((c) => { if (c && c.paywall === true) Object.assign(cfg, c); })
      .catch(() => { /* server unreachable: no paywall */ })
  ).then(() => {
    if (!cfg.paywall) return;
    wireUi();
    if (apple) return initApple().catch(() => { /* App Store unreachable: play free */ });
    if (cfg.ads) loadAds();
    if (cfg.play) return initPlay().catch(() => { /* no Play billing here */ });
  });

  async function initApple() {
    $('payRestore').classList.remove('hidden');            // Apple requires a restore button
    const p = await withTimeout(apple.postMessage('product'), 5000);
    ownedChanged(p.owned);
    if (p.price) { svc = apple; item = { priceText: p.price }; }
  }

  /* also called by the iPhone app when a purchase is approved or refunded later */
  function ownedChanged(owned) {
    if (owned) set(K_UNL, '1'); else del(K_UNL);
    if (owned && cur && !busy) unlocked();
  }

  async function initPlay() {
    if (!('getDigitalGoodsService' in window)) return;     // only inside the Android app
    const s = await withTimeout(window.getDigitalGoodsService(PLAY_METHOD), 5000);
    const details = await withTimeout(s.getDetails([cfg.sku]), 5000);
    item = (details || []).find((d) => d.itemId === cfg.sku) || null;
    if (!item) return;                                     // product not set up in Play Console
    svc = s;
    // restore a past purchase (reinstall, cleared storage) and acknowledge
    // it if an earlier attempt never reached the server
    const owned = await withTimeout(s.listPurchases(), 5000);
    const p = (owned || []).find((x) => x.itemId === cfg.sku);
    if (!p) { del(K_UNL); return; }                        // never bought, or refunded
    const r = await verify(p.purchaseToken);
    if (r === 'ok') set(K_UNL, '1');
    else if (r === 'cancelled') del(K_UNL);
  }

  /* -> 'ok' | 'pending' | 'cancelled' | 'error' */
  async function verify(token) {
    try {
      const res = await fetch('/api/play/verify', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sku: cfg.sku, token })
      });
      const j = await res.json().catch(() => ({}));
      if (j.ok) return 'ok';
      if (j.reason === 'pending') return 'pending';
      if (j.reason === 'cancelled' || j.reason === 'unknown purchase') return 'cancelled';
    } catch (e) { /* network */ }
    return 'error';
  }

  function loadAds() {
    window.adsbygoogle = window.adsbygoogle || [];
    window.adBreak = window.adConfig = function (o) { window.adsbygoogle.push(o); };
    const s = document.createElement('script');
    s.async = true;
    s.crossOrigin = 'anonymous';
    s.src = 'https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=' + encodeURIComponent(cfg.ads);
    s.setAttribute('data-ad-client', cfg.ads);
    if (cfg.adTest) s.setAttribute('data-adbreak-test', 'on');
    document.head.appendChild(s);
    window.adConfig({ preloadAdBreaks: 'on', sound: 'on' });
  }

  /* ---------------- entitlement ---------------- */

  function unlimited() { return get(K_UNL) === '1'; }

  function canStart() {
    if (!cfg.paywall || unlimited()) return true;
    return num(K_STARTED) < cfg.free || num(K_PASSES) > 0;
  }

  /* a new battle has begun: count it, and spend an ad pass if it needed one */
  function started() {
    if (!cfg.paywall) return;
    const n = num(K_STARTED) + 1;
    set(K_STARTED, String(n));
    if (!unlimited() && n > cfg.free) set(K_PASSES, String(Math.max(0, num(K_PASSES) - 1)));
  }

  /* ---------------- UI ---------------- */

  let wired = false;
  function wireUi() {
    if (wired || !$('payOverlay')) return;
    wired = true;
    $('payBuy').addEventListener('click', buy);
    $('payAd').addEventListener('click', watchAd);
    $('payRestore').addEventListener('click', restore);
    $('payLeave').addEventListener('click', () => {
      if (busy || !cur) return;
      const o = cur;
      close();
      if (o.onLeave) o.onLeave();
    });
  }

  function msg(t) { $('payMsg').textContent = t || ''; }

  function priceText() {
    if (item && item.priceText) return item.priceText;
    if (!item || !item.price) return '';
    try {
      return new Intl.NumberFormat(navigator.language, { style: 'currency', currency: item.price.currency })
        .format(Number(item.price.value));
    } catch (e) { return item.price.value + ' ' + item.price.currency; }
  }

  /* opts: { context: 'end' | 'menu', onPass(), onLeave(), onIdle() } */
  function show(opts) {
    if (!wired) { opts.onPass(); return; }
    cur = opts;
    msg('');
    const canBuy = !!(svc && item), canAd = !!(cfg.ads && window.adBreak);
    $('payText').textContent = (num(K_STARTED) <= cfg.free
      ? 'Your free battle is over. '
      : 'Ready for another round? ') +
      (canBuy && canAd ? 'Unlock unlimited battles once, or watch a short ad to play the next battle.'
        : canBuy ? 'Unlock unlimited battles once to keep playing.'
          : 'Watch a short ad to play the next battle.');
    $('payLeave').textContent = opts.context === 'menu' ? 'NOT NOW' : 'BACK TO MENU';

    const buyBtn = $('payBuy');
    buyBtn.classList.toggle('hidden', !canBuy);
    if (canBuy) buyBtn.textContent = 'UNLOCK UNLIMITED BATTLES' + (priceText() ? ' — ' + priceText() : '');

    const adBtn = $('payAd');
    adShow = null;
    if (canAd) {
      adBtn.classList.remove('hidden');
      adBtn.disabled = true;
      adBtn.textContent = 'LOADING AD…';
      probeAd();
    } else {
      adBtn.classList.add('hidden');
      if (!canBuy) { pass(); return; }          // nothing to offer here: play free
    }
    $('payOverlay').classList.remove('hidden');
  }

  function close() {
    $('payOverlay').classList.add('hidden');
    cur = null;
    adShow = null;
  }

  function pass() {
    set(K_PASSES, String(num(K_PASSES) + 1));
    const o = cur || {};
    close();
    if (o.onPass) o.onPass();
  }

  function unlocked() {
    set(K_UNL, '1');
    busy = false;
    const o = cur || {};
    close();
    if (o.onPass) o.onPass();
  }

  async function restore() {
    if (busy) return;
    busy = true;
    msg('Checking…');
    const owned = await apple.postMessage('restore').catch(() => false);
    if (owned) { unlocked(); return; }
    msg('No earlier purchase was found for this Apple account.');
    idle();
  }

  function idle() {
    busy = false;
    if (cur && cur.onIdle) cur.onIdle();
  }

  /* ask H5 Games Ads for a rewarded ad; with none to show, the button
   * becomes a free pass instead (Google's guidance: never block on no-fill) */
  function probeAd() {
    const mine = cur;
    let decided = false;
    const noAd = () => {
      if (decided) return;
      decided = true;
      if (cur !== mine) return;
      const adBtn = $('payAd');
      adBtn.disabled = false;
      adBtn.textContent = 'NO AD RIGHT NOW — PLAY NEXT BATTLE';
      adShow = 'free';
    };
    const timer = setTimeout(noAd, 6000);
    adEarned = false;
    window.adBreak({
      type: 'reward',
      name: 'next_battle',
      beforeAd() {
        resumeSound = !SFX.muted;
        if (resumeSound) SFX.toggleMute();
      },
      afterAd() {
        if (resumeSound && SFX.muted) SFX.toggleMute();
        resumeSound = false;
      },
      beforeReward(showAdFn) {
        if (decided) return;
        decided = true;
        clearTimeout(timer);
        if (cur !== mine) return;
        const adBtn = $('payAd');
        adBtn.disabled = false;
        adBtn.textContent = 'WATCH AN AD — PLAY NEXT BATTLE';
        adShow = showAdFn;
      },
      adDismissed() { adEarned = false; },
      adViewed() { adEarned = true; },
      adBreakDone() {
        clearTimeout(timer);
        if (!decided) { noAd(); return; }
        if (!busy) return;
        if (adEarned) { busy = false; pass(); return; }
        msg('The ad was closed early — watch it to the end to play the next battle.');
        $('payAd').disabled = true;
        $('payAd').textContent = 'LOADING AD…';
        idle();
        if (cur === mine) probeAd();
      }
    });
  }

  function watchAd() {
    if (busy || !adShow) return;
    if (adShow === 'free') { pass(); return; }
    busy = true;
    msg('');
    const fn = adShow;
    adShow = null;
    try { fn(); } catch (e) { idle(); }
  }

  async function buy() {
    if (busy || !svc || !item) return;
    busy = true;
    msg('');
    try {
      if (apple) {
        const r = await apple.postMessage('buy');
        if (r === 'ok') { unlocked(); return; }
        if (r === 'pending') msg('Waiting for approval — battles unlock as soon as it comes through.');
        else if (r !== 'cancelled') msg('The purchase did not go through. Please try again.');
        idle();
        return;
      }
      const req = new PaymentRequest(
        [{ supportedMethods: PLAY_METHOD, data: { sku: cfg.sku } }],
        { total: { label: 'Total', amount: { currency: 'USD', value: '0' } } });  // ignored by Play
      const resp = await req.show();
      const r = await verify(resp.details.purchaseToken);
      await resp.complete(r === 'ok' ? 'success' : 'fail').catch(() => {});
      if (r === 'ok') {
        unlocked();
        return;
      }
      msg(r === 'pending'
        ? 'Your payment is still processing — battles unlock as soon as it completes.'
        : 'The purchase could not be confirmed. If you were charged, reopen the game and it will be restored.');
    } catch (e) {
      if (e && e.name !== 'AbortError') msg('The purchase did not go through. Please try again.');
    }
    idle();
  }

  window.PAYWALL = {
    ready,
    canStart,
    started,
    show,
    ownedChanged,
    get busy() { return busy; },
    get on() { return cfg.paywall; }
  };
})();
