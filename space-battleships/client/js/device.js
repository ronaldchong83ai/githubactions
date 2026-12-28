/* ============================================================
 * device.js — phone / tablet or PC? PCs play free from the URL:
 * the paywall (monetize.js) is only for iPhone, iPad and Android.
 *
 * Tablets hide behind desktop user agents: iPadOS reports a Mac, and
 * Chrome on Android tablets (or with "Desktop site" on) reports Linux.
 * Both give themselves away by having a multi-touch screen.
 * ============================================================ */
'use strict';
(function () {
  const ua = navigator.userAgent || '';
  const touch = (navigator.maxTouchPoints || 0) > 1;
  window.DEVICE = {
    mobile: !/Windows|CrOS/i.test(ua) &&
      (/Android|iPhone|iPad|iPod/i.test(ua) || (touch && /Macintosh|Linux/i.test(ua)))
  };
})();
