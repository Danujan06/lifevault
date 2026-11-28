/**
 * The LifeVault mark: a wallet (back panel, front body, slot, clasp) drawn in neon blue on a
 * deep navy tile. One source for the in-app logo (components/brand.tsx) and the app icons
 * (scripts/gen-icons.mjs keeps an identical copy, since it runs outside the app build).
 * Coordinates are on a 100 x 100 grid.
 */
export const NEON = "#04D9FF";
export const TILE_TOP = "#0E2433";
export const TILE_BOTTOM = "#050D14";
/** Fill under the front body and the clasp, so the lines behind them are hidden. */
export const TILE_MID = "#0A1A26";

export const WALLET = {
  back: "M22 40 V34 A11 11 0 0 1 33 23 H58 A12 12 0 0 1 69.5 32",
  front: { x: 20, y: 32, width: 57, height: 46, rx: 12 },
  slot: { x1: 32, y1: 45, x2: 44, y2: 45 },
  clasp: "M76 46 H69 A9 9 0 0 0 69 64 H76 A4 4 0 0 0 80 60 V50 A4 4 0 0 0 76 46 Z",
} as const;
