/* ============================================================
 * sfx.js — procedural WebAudio sound effects (no assets).
 * ============================================================ */
'use strict';
(function () {
  let ctx = null, master = null, noiseBuf = null;
  let muted = localStorage.getItem('sb_muted') === '1';
  let recent = 0, recentAt = 0;

  function ensure() {
    if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      const len = ctx.sampleRate;
      noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
      const d = noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
      return true;
    } catch (e) { return false; }
  }

  function gate() {
    if (muted || !ensure()) return false;
    const now = performance.now();
    if (now - recentAt > 90) { recent = 0; recentAt = now; }
    if (recent >= 7) return false;
    recent++;
    return true;
  }

  function tone(freq, dur, type, vol, slideTo, delay) {
    const t0 = ctx.currentTime + (delay || 0);
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(freq, t0);
    if (slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur);
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }

  function noise(dur, vol, fStart, fEnd, delay) {
    const t0 = ctx.currentTime + (delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(fStart, t0);
    f.frequency.exponentialRampToValueAtTime(Math.max(40, fEnd), t0 + dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }

  const SFX = {
    get muted() { return muted; },
    toggleMute() {
      muted = !muted;
      localStorage.setItem('sb_muted', muted ? '1' : '0');
      return muted;
    },
    unlock() { ensure(); },
    shoot(own) {
      if (!gate()) return;
      const f = 700 + Math.random() * 160;
      tone(f, 0.08, 'square', own ? 0.045 : 0.025, f * 0.45);
    },
    bigShot() {
      if (!gate()) return;
      tone(240, 0.18, 'sawtooth', 0.06, 90);
    },
    hit() {
      if (!gate()) return;
      noise(0.08, 0.08, 3500, 700);
    },
    hurt() {
      if (!gate()) return;
      noise(0.12, 0.12, 2000, 300);
      tone(140, 0.12, 'square', 0.05, 90);
    },
    explosion(big) {
      if (!gate()) return;
      noise(big ? 1.1 : 0.5, big ? 0.4 : 0.22, big ? 1400 : 2400, 60);
      tone(big ? 70 : 110, big ? 0.9 : 0.4, 'sine', big ? 0.3 : 0.16, 40);
    },
    coin() {
      if (!gate()) return;
      tone(1320, 0.07, 'square', 0.05);
      tone(1760, 0.12, 'square', 0.05, null, 0.06);
    },
    buy() {
      if (!gate()) return;
      tone(523, 0.09, 'triangle', 0.09);
      tone(659, 0.09, 'triangle', 0.09, null, 0.07);
      tone(880, 0.16, 'triangle', 0.09, null, 0.14);
    },
    error() {
      if (!gate()) return;
      tone(180, 0.15, 'sawtooth', 0.07, 120);
    },
    warn() {
      if (!gate()) return;
      tone(220, 0.22, 'square', 0.09, 180);
      tone(220, 0.22, 'square', 0.09, 180, 0.28);
    },
    death() {
      if (!gate()) return;
      noise(1.4, 0.4, 1800, 50);
      tone(160, 1.1, 'sawtooth', 0.2, 35);
    },
    victory() {
      if (!ensure() || muted) return;
      [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.35, 'triangle', 0.12, null, i * 0.16));
    },
    defeat() {
      if (!ensure() || muted) return;
      [392, 330, 262, 196].forEach((f, i) => tone(f, 0.45, 'triangle', 0.12, null, i * 0.2));
    },
    ui() {
      if (!gate()) return;
      tone(880, 0.05, 'sine', 0.05);
    }
  };

  window.SFX = SFX;
})();
