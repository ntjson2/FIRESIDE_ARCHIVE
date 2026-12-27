/**
 * postinstall guard for Turbopack + Tailwind v4 (lightningcss) on Linux.
 *
 * Why this exists:
 * `lightningcss/node/index.js` loads its native binary with a *dynamic* require:
 *   require(`lightningcss-${platform}-${arch}-${libc}`)
 * Turbopack bundles that file and cannot resolve the dynamic package at compile
 * time, so it falls back to:
 *   require(`../lightningcss.${platform}-${arch}-${libc}.node`)
 * which resolves to `node_modules/lightningcss/lightningcss.<suffix>.node`.
 * The platform package ships the binary in
 * `node_modules/lightningcss-<suffix>/lightningcss.<suffix>.node`, not inside
 * the `lightningcss` package itself — so the fallback fails.
 *
 * This copies the already-installed platform binary into the fallback location
 * so `npm ci` / `npm install` never re-break the dev server. It is a no-op on
 * non-Linux platforms and never fails the install.
 */
const fs = require('fs');
const path = require('path');

function main() {
  if (process.platform !== 'linux') return;

  const nodeModules = path.join(__dirname, '..', 'node_modules');
  const lightningcssDir = path.join(nodeModules, 'lightningcss');
  if (!fs.existsSync(lightningcssDir)) return;

  const candidates = [
    `linux-${process.arch}-gnu`,
    `linux-${process.arch}-musl`,
    'linux-arm-gnueabihf',
  ];

  for (const suffix of candidates) {
    const target = path.join(lightningcssDir, `lightningcss.${suffix}.node`);
    if (fs.existsSync(target)) return; // already in place

    const pkgDir = path.join(nodeModules, `lightningcss-${suffix}`);
    const source = path.join(pkgDir, `lightningcss.${suffix}.node`);
    if (!fs.existsSync(source)) continue;

    fs.copyFileSync(source, target);
    console.log(`[postinstall] placed lightningcss.${suffix}.node for Turbopack`);
    return;
  }
}

try {
  main();
} catch {
  // Never block install on this convenience shim.
}
