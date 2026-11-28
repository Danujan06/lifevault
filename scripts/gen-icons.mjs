// Renders the app icons (teal keyhole) from SVG with sharp. Run: npm run icons
import { mkdirSync, writeFileSync } from "node:fs";
import sharp from "sharp";

const TEAL = "#0F6B6F"; // matches --primary (light) and the manifest theme_color

/**
 * @param {object} o
 * @param {boolean} o.rounded  rounded corners (browser/desktop icons); iOS and maskable icons are full-bleed squares
 * @param {number} o.scale     keyhole size; maskable icons keep it inside the 80% safe zone
 */
function icon({ rounded, scale }) {
  const s = 100;
  const t = (v) => 50 + (v - 50) * scale; // scale coordinates around the centre
  const keyhole = `
    <circle cx="${t(50)}" cy="${t(42)}" r="${13 * scale}" fill="#fff"/>
    <path d="M${t(44)} ${t(50)} L${t(40)} ${t(72)} Q${t(40)} ${t(75)} ${t(43)} ${t(75)} L${t(57)} ${t(75)} Q${t(60)} ${t(75)} ${t(60)} ${t(72)} L${t(56)} ${t(50)} Z" fill="#fff"/>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${s} ${s}">
  <rect width="${s}" height="${s}" ${rounded ? 'rx="23"' : ""} fill="${TEAL}"/>${keyhole}
</svg>`;
}

mkdirSync("public/icons", { recursive: true });
const rounded = icon({ rounded: true, scale: 1 });
const ios = icon({ rounded: false, scale: 1 });
const maskable = icon({ rounded: false, scale: 0.8 });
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
await sharp(Buffer.from(rounded)).resize(48, 48).png().toFile("src/app/icon.png");
console.log("wrote src/app/icon.png");
