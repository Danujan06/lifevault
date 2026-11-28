// Renders the app icons (a neon-blue wallet on a deep navy tile) from SVG with sharp. Run: npm run icons
// Same drawing as src/lib/wallet-mark.ts + src/components/brand.tsx; keep them in step.
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const NEON = "#04D9FF"; // --brand; the manifest theme_color
const TILE_TOP = "#0E2433";
const TILE_BOTTOM = "#050D14";
const TILE_MID = "#0A1A26";

/**
 * @param {object} o
 * @param {boolean} o.rounded  rounded corners (browser/desktop icons); iOS and maskable icons are full-bleed squares
 * @param {number} o.scale     wallet size; maskable icons keep it inside the 80% safe zone
 * @param {number} o.stroke    line width on the 100-unit grid (thicker for tiny favicons)
 */
function icon({ rounded, scale, stroke }) {
  const wallet = `
    <path d="M22 40 V34 A11 11 0 0 1 33 23 H58 A12 12 0 0 1 69.5 32" fill="none"/>
    <rect x="20" y="32" width="57" height="46" rx="12" fill="${TILE_MID}"/>
    <line x1="32" y1="45" x2="44" y2="45"/>
    <path d="M76 46 H69 A9 9 0 0 0 69 64 H76 A4 4 0 0 0 80 60 V50 A4 4 0 0 0 76 46 Z" fill="${TILE_MID}"/>`;
  // Scale around the wallet's centre (50, 50.5).
  const transform = `translate(50 50.5) scale(${scale}) translate(-50 -50.5)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100">
  <defs>
    <linearGradient id="tile" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${TILE_TOP}"/><stop offset="1" stop-color="${TILE_BOTTOM}"/></linearGradient>
    <filter id="glow" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="1.8" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="100" height="100" ${rounded ? 'rx="23"' : ""} fill="url(#tile)"/>
  <g transform="${transform}" stroke="${NEON}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" filter="url(#glow)">${wallet}</g>
</svg>`;
}

mkdirSync("public/icons", { recursive: true });
const rounded = icon({ rounded: true, scale: 1, stroke: 3.2 });
const ios = icon({ rounded: false, scale: 1, stroke: 3.2 });
const maskable = icon({ rounded: false, scale: 0.8, stroke: 3.6 });
const tiny = icon({ rounded: true, scale: 1.05, stroke: 5 });
writeFileSync("public/icons/icon.svg", rounded);

const out = [
  ["icon-192.png", rounded, 192],
  ["icon-512.png", rounded, 512],
  ["icon-maskable-512.png", maskable, 512],
  ["apple-touch-icon.png", ios, 180],
];
for (const [name, svg, size] of out) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(`public/icons/${name}`);
  console.log("wrote public/icons/" + name);
}
await sharp(Buffer.from(tiny)).resize(48, 48).png().toFile("src/app/icon.png");
console.log("wrote src/app/icon.png");
