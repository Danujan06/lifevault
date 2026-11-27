// Renders the app icons from SVG with sharp. Run: npm run icons
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const TEAL = "#0f6b6f";
const mark = (pad) => {
  // pad = fraction of the canvas left as margin (maskable icons need a safe zone)
  const s = 512;
  const inner = s * (1 - pad * 2);
  const c = s / 2;
  const r = inner * 0.27;
  const w = inner * 0.0625;
  const tick = inner * 0.125;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" ${pad ? "" : `rx="${s * 0.22}"`} fill="${TEAL}"/>
  <circle cx="${c}" cy="${c}" r="${r}" fill="none" stroke="#fff" stroke-width="${w}"/>
  <circle cx="${c}" cy="${c}" r="${inner * 0.078}" fill="#fff"/>
  <g stroke="#fff" stroke-width="${w}" stroke-linecap="round">
    <line x1="${c}" y1="${c - r - tick / 2}" x2="${c}" y2="${c - r + tick / 2}"/>
    <line x1="${c}" y1="${c + r - tick / 2}" x2="${c}" y2="${c + r + tick / 2}"/>
    <line x1="${c - r - tick / 2}" y1="${c}" x2="${c - r + tick / 2}" y2="${c}"/>
    <line x1="${c + r - tick / 2}" y1="${c}" x2="${c + r + tick / 2}" y2="${c}"/>
  </g>
</svg>`;
};

mkdirSync("public/icons", { recursive: true });
const rounded = mark(0);
const square = mark(0.1); // full-bleed square for maskable + iOS (iOS rounds corners itself)
writeFileSync("public/icons/icon.svg", rounded);

const out = [
  ["icon-192.png", rounded, 192],
  ["icon-512.png", rounded, 512],
  ["icon-maskable-512.png", square, 512],
  ["apple-touch-icon.png", square, 180],
];
for (const [name, svg, size] of out) {
  await sharp(Buffer.from(svg)).resize(size, size).png().toFile(`public/icons/${name}`);
  console.log("wrote public/icons/" + name);
}
await sharp(Buffer.from(rounded)).resize(48, 48).png().toFile("src/app/icon.png");
console.log("wrote src/app/icon.png");
