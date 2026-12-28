/* ============================================================
 * net.js — WebSocket client wrapper.
 * ============================================================ */
'use strict';
(function () {
  const NET = {
    ws: null,
    connected: false,
    handlers: {},
    onOpen: null,
    onClose: null,

    connect() {
      // Same-origin by default; SB_SERVER points builds hosted elsewhere
      // (itch.io, any static host) back at the real game server.
      const proto = location.protocol === 'https:' ? 'wss://' : 'ws://';
      const ws = new WebSocket(window.SB_SERVER || proto + location.host);
      this.ws = ws;
      ws.onopen = () => {
        this.connected = true;
        if (this.onOpen) this.onOpen();
      };
      ws.onmessage = (e) => {
        let msg;
        try { msg = JSON.parse(e.data); } catch (err) { return; }
        const h = this.handlers[msg.t];
        if (h) h(msg);
      };
      ws.onclose = () => {
        const was = this.connected;
        this.connected = false;
        this.ws = null;
        if (this.onClose) this.onClose(was);
      };
      ws.onerror = () => { /* onclose follows */ };
    },

    on(type, fn) { this.handlers[type] = fn; },

    send(obj) {
      if (this.ws && this.ws.readyState === 1) {
        try { this.ws.send(JSON.stringify(obj)); } catch (e) { /* ignore */ }
      }
    }
  };
  window.NET = NET;

  // Money cheat: type `cheat_on` in the browser console for a one-time +100000 gold.
  // Implemented as a getter so the bare word (no parentheses) activates it.
  Object.defineProperty(window, 'cheat_on', {
    configurable: true,
    get() {
      NET.send({ t: 'cheat' });
      return '💰 +100000 gold';
    }
  });
})();
