/* ============================================================
 * build-ios-www.js — the game files bundled inside the iPhone app.
 *
 * Copies client/ + shared/constants.js to ios/www, points the client at the
 * live server, and drops what only makes sense on the web. The app then runs
 * its own copy, so a change to the client/server protocol or to
 * shared/constants.js needs a new App Store build, unlike Android.
 *
 * Usage:  node tools/build-ios-www.js [wss://host]
 * ============================================================ */
'use strict';
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const CLIENT = path.join(ROOT, 'client');
const OUT = path.join(ROOT, 'ios', 'www');
const SERVER = process.argv[2] || 'wss://space-battle-ships.duckdns.org';
const SKIP = new Set(['sw.js', 'manifest.webmanifest', '.well-known', 'privacy.html', 'support.html', 'icons']);

fs.rmSync(OUT, { recursive: true, force: true });
fs.cpSync(CLIENT, OUT, {
  recursive: true,
  filter: (src) => !SKIP.has(path.relative(CLIENT, src).split(path.sep)[0])
});
fs.mkdirSync(path.join(OUT, 'shared'));
fs.copyFileSync(path.join(ROOT, 'shared', 'constants.js'), path.join(OUT, 'shared', 'constants.js'));

const index = path.join(OUT, 'index.html');
let html = fs.readFileSync(index, 'utf8');
function swap(from, to) {
  const next = html.replace(from, () => to);
  if (next === html) { console.error('index.html changed, nothing matches ' + from); process.exit(1); }
  html = next;
}
swap(/<link rel="manifest"[^>]*>\r?\n/, '');
swap(/<link rel="apple-touch-icon"[^>]*>\r?\n/, '');
swap(/<script>\s*\/\/ installability[\s\S]*?<\/script>\r?\n/, '');
swap('<script src="/shared/constants.js"></script>',
  '<script>window.SB_SERVER = ' + JSON.stringify(SERVER) + ';</script>\n<script src="/shared/constants.js"></script>');
// Apple wants the privacy policy reachable inside the app: pinned to the menu's
// corner, outside the card, which is taller than the screen on the smallest iPhones
swap('<div id="menu">', '<div id="menu">\n  <div id="privacyLink" ' +
  'style="position:absolute;right:14px;bottom:8px;z-index:1;font:400 12px sans-serif"><a href="' +
  SERVER.replace(/^ws/, 'http') + '/privacy.html" style="color:#9fd0ff">Privacy policy</a></div>');
fs.writeFileSync(index, html);
console.log('ios/www ready, server ' + SERVER);
