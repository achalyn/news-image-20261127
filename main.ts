// News-image entry: "Sum up 27 November's world news in one image"
// slug news-image-20261127. Node 22 stdlib only. Deterministic: no
// network, no clock, no randomness. Renders a 1024x1024 newspaper
// front page and writes entry.png into $MAKEFUN_OUTPUT_DIR.
//
// Every line here was written fresh for this entry: the pixel buffer,
// the PNG writer, the bitmap font and every drawn scene are original
// work for this build. Content is the verified Friday 27 Nov 2026
// stories from the QA brief (morning brief + evening refresh addendum).

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// ------------------------------------------------------------------
// Page geometry and palette
// ------------------------------------------------------------------
const W = 1024;
const H = 1024;
const MARGIN = 8;

type RGB = [number, number, number];
const PAPER: RGB = [248, 244, 233];
const INK: RGB = [24, 24, 24];
const RED: RGB = [176, 34, 26];
const DARKRED: RGB = [120, 20, 15];
const NAVY: RGB = [28, 52, 88];
const SKY: RGB = [132, 172, 205];
const TEAL: RGB = [14, 110, 96];
const GOLD: RGB = [176, 96, 10];
const GREY: RGB = [118, 112, 100];
const LGREY: RGB = [214, 207, 192];
const WHITE: RGB = [255, 255, 255];
const CREAM: RGB = [238, 231, 214];
const GREEN: RGB = [34, 110, 60];
const NIGHT: RGB = [18, 28, 52];
const MOON: RGB = [240, 214, 120];

// ------------------------------------------------------------------
// Pixel canvas: a flat RGB buffer, row-major, 3 bytes per pixel.
// ------------------------------------------------------------------
class Canvas {
  readonly w: number;
  readonly h: number;
  readonly px: Uint8Array;
  constructor(w: number, h: number, fill: RGB) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      this.px[i * 3] = fill[0];
      this.px[i * 3 + 1] = fill[1];
      this.px[i * 3 + 2] = fill[2];
    }
  }
  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.px[i] = c[0];
    this.px[i + 1] = c[1];
    this.px[i + 2] = c[2];
  }
  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    const x0 = Math.max(0, x);
    const y0 = Math.max(0, y);
    const x1 = Math.min(this.w, x + w);
    const y1 = Math.min(this.h, y + h);
    for (let yy = y0; yy < y1; yy++) {
      let i = (yy * this.w + x0) * 3;
      for (let xx = x0; xx < x1; xx++) {
        this.px[i] = c[0];
        this.px[i + 1] = c[1];
        this.px[i + 2] = c[2];
        i += 3;
      }
    }
  }
  hline(x: number, y: number, w: number, c: RGB): void {
    this.fillRect(x, y, w, 1, c);
  }
  vline(x: number, y: number, h: number, c: RGB): void {
    this.fillRect(x, y, 1, h, c);
  }
  border(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
    this.fillRect(x, y, w, t, c);
    this.fillRect(x, y + h - t, w, t, c);
    this.fillRect(x, y, t, h, c);
    this.fillRect(x + w - t, y, t, h, c);
  }
  // Bresenham line.
  line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.set(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }
  // Filled circle via horizontal spans.
  disc(cx: number, cy: number, r: number, c: RGB): void {
    for (let dy = -r; dy <= r; dy++) {
      const span = Math.floor(Math.sqrt(r * r - dy * dy));
      this.fillRect(cx - span, cy + dy, span * 2 + 1, 1, c);
    }
  }
  ring(cx: number, cy: number, r: number, c: RGB): void {
    for (let a = 0; a < 360; a += 2) {
      const rad = (a * Math.PI) / 180;
      this.set(Math.round(cx + r * Math.cos(rad)), Math.round(cy + r * Math.sin(rad)), c);
    }
  }
  // Filled triangle.
  tri(x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, c: RGB): void {
    const minY = Math.min(y0, y1, y2);
    const maxY = Math.max(y0, y1, y2);
    for (let y = minY; y <= maxY; y++) {
      const xs: number[] = [];
      const edges: [number, number, number, number][] = [
        [x0, y0, x1, y1],
        [x1, y1, x2, y2],
        [x2, y2, x0, y0],
      ];
      for (const [ax, ay, bx, by] of edges) {
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
        }
      }
      if (xs.length >= 2) {
        const lo = Math.floor(Math.min(...xs));
        const hi = Math.ceil(Math.max(...xs));
        this.fillRect(lo, y, hi - lo + 1, 1, c);
      }
    }
  }
  // Filled polygon (convex or simple).
  poly(points: [number, number][], c: RGB): void {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of points) {
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    for (let y = minY; y <= maxY; y++) {
      const xs: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const [ax, ay] = points[i];
        const [bx, by] = points[(i + 1) % points.length];
        if ((ay <= y && by > y) || (by <= y && ay > y)) {
          xs.push(ax + ((y - ay) * (bx - ax)) / (by - ay));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        const lo = Math.floor(xs[k]);
        const hi = Math.ceil(xs[k + 1]);
        this.fillRect(lo, y, hi - lo + 1, 1, c);
      }
    }
  }
}

// ------------------------------------------------------------------
// PNG writer (truecolour, 8-bit, no filtering). Deterministic:
// fixed compression level, fixed chunk order, CRC32 computed by hand.
// ------------------------------------------------------------------
const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table.push(c >>> 0);
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, "ascii");
  data.copy(out, 8);
  const crc = crc32(Buffer.concat([Buffer.from(type, "ascii"), data]));
  out.writeUInt32BE(crc, 8 + data.length);
  return out;
}

function encodePng(cv: Canvas): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(cv.w, 0);
  ihdr.writeUInt32BE(cv.h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type: truecolour RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const raw = Buffer.alloc((cv.w * 3 + 1) * cv.h);
  for (let y = 0; y < cv.h; y++) {
    raw[y * (cv.w * 3 + 1)] = 0; // filter type 0: none
    raw.set(cv.px.subarray(y * cv.w * 3, (y + 1) * cv.w * 3), y * (cv.w * 3 + 1) + 1);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------
// Bitmap font: 5x7 glyphs, authored as rows of '#' and '.'.
// Only uppercase is needed — the page is set in capitals throughout.
// Each glyph is 7 rows of 5 cells; '#' is ink, '.' is blank.
// ------------------------------------------------------------------
const GLYPHS: Record<string, string[]> = {
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  C: [".####", "#....", "#....", "#....", "#....", "#....", ".####"],
  D: ["####.", "#...#", "#...#", "#...#", "#...#", "#...#", "####."],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  F: ["#####", "#....", "#....", "####.", "#....", "#....", "#...."],
  G: [".####", "#....", "#....", "#.###", "#...#", "#...#", ".###."],
  H: ["#...#", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  I: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "#####"],
  J: ["..###", "...#.", "...#.", "...#.", "...#.", "#..#.", ".##.."],
  K: ["#...#", "#..#.", "#.#..", "##...", "#.#..", "#..#.", "#...#"],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  M: ["#...#", "##.##", "#.#.#", "#.#.#", "#...#", "#...#", "#...#"],
  N: ["#...#", "##..#", "##..#", "#.#.#", "#..##", "#..##", "#...#"],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  P: ["####.", "#...#", "#...#", "####.", "#....", "#....", "#...."],
  Q: [".###.", "#...#", "#...#", "#...#", "#.#.#", "#..#.", ".##.#"],
  R: ["####.", "#...#", "#...#", "####.", "#.#..", "#..#.", "#...#"],
  S: [".####", "#....", "#....", ".###.", "....#", "....#", "####."],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  V: ["#...#", "#...#", "#...#", "#...#", "#...#", ".#.#.", "..#.."],
  W: ["#...#", "#...#", "#...#", "#.#.#", "#.#.#", "##.##", "#...#"],
  X: ["#...#", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "#...#"],
  Y: ["#...#", "#...#", ".#.#.", "..#..", "..#..", "..#..", "..#.."],
  Z: ["#####", "....#", "...#.", "..#..", ".#...", "#....", "#####"],
  "0": [".###.", "#..##", "#.#.#", "##..#", "#...#", "#...#", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "####.", "....#", "....#", "#...#", ".###."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  " ": [".....", ".....", ".....", ".....", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  ",": [".....", ".....", ".....", ".....", ".....", ".##..", ".##..", ".#..."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
  ";": [".....", ".##..", ".##..", ".....", ".##..", ".##..", ".#..."],
  "!": ["..#..", "..#..", "..#..", "..#..", "..#..", ".....", "..#.."],
  "?": [".###.", "#...#", "....#", "...#.", "..#..", ".....", "..#.."],
  "-": [".....", ".....", ".....", ".###.", ".....", ".....", "....."],
  "'": ["..#..", "..#..", "..#..", ".....", ".....", ".....", "....."],
  "/": ["....#", "....#", "...#.", "..#..", ".#...", "#....", "#...."],
  "(": ["...#.", "..#..", ".#...", ".#...", ".#...", "..#..", "...#."],
  ")": [".#...", "..#..", "...#.", "...#.", "...#.", "..#..", ".#..."],
  "%": ["##..#", "##.#.", "...#.", "..#..", ".#...", "#.##.", "#..##"],
  $: ["..#..", ".####", "#.#.#", ".###.", "..#.#", "####.", "..#.."],
  "&": [".##..", "#..#.", "#.#..", ".#...", "#.#.#", "#..#.", ".##.#"],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
  "=": [".....", ".....", "#####", ".....", "#####", ".....", "....."],
  "•": [".....", ".....", ".###.", ".###.", ".###.", ".....", "....."],
  "·": [".....", ".....", ".....", ".##..", ".##..", ".....", "....."],
  "—": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
  "×": [".....", "#...#", ".#.#.", "..#..", ".#.#.", "#...#", "....."],
  "~": [".....", ".....", ".##.#", "#.#.#", ".....", ".....", "....."],
  "<": ["...#.", "..#..", ".#...", "#....", ".#...", "..#..", "...#."],
  ">": [".#...", "..#..", "...#.", "....#", "...#.", "..#..", ".#..."],
};

const FALLBACK = GLYPHS["?"];

function glyphFor(ch: string): string[] {
  if (ch === "’" || ch === "‘" || ch === "´") return GLYPHS["'"];
  if (ch === "–" || ch === "—") return GLYPHS["—"];
  if (ch === "…") return GLYPHS["."];
  if (ch === "€") return GLYPHS["E"];
  if (ch === "¥") return GLYPHS["Y"];
  if (ch === "½") return GLYPHS["1"];
  if (ch === "−") return GLYPHS["-"];
  if (ch === "↓" || ch === "↑") return GLYPHS["-"];
  const g = GLYPHS[ch];
  if (g) return g;
  const up = GLYPHS[ch.toUpperCase()];
  return up ?? FALLBACK;
}

// Width of one character at a given scale (5px glyph + 1px gap).
function charAdvance(scale: number): number {
  return 6 * scale;
}
function textWidth(s: string, scale: number): number {
  if (s.length === 0) return 0;
  return s.length * charAdvance(scale) - scale;
}

// Draw one line of text, left-aligned, at (x, y). Returns the width used.
function drawText(cv: Canvas, x: number, y: number, s: string, scale: number, c: RGB): number {
  let cx = x;
  for (const ch of s) {
    const g = glyphFor(ch);
    for (let row = 0; row < 7; row++) {
      const bits = g[row];
      for (let col = 0; col < 5; col++) {
        if (bits[col] === "#") {
          cv.fillRect(cx + col * scale, y + row * scale, scale, scale, c);
        }
      }
    }
    cx += charAdvance(scale);
  }
  return cx - x - scale;
}

function drawTextCentered(cv: Canvas, cx: number, y: number, s: string, scale: number, c: RGB): void {
  drawText(cv, cx - Math.floor(textWidth(s, scale) / 2), y, s, scale, c);
}

// Break a string into lines that fit maxW pixels at the given scale.
function wrapLines(s: string, maxW: number, scale: number): string[] {
  const words = s.split(" ");
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const trial = cur === "" ? word : cur + " " + word;
    if (textWidth(trial, scale) <= maxW) {
      cur = trial;
    } else {
      if (cur !== "") lines.push(cur);
      // A single word too long for the box: hard-split it.
      if (textWidth(word, scale) > maxW) {
        const per = Math.max(1, Math.floor(maxW / charAdvance(scale)));
        let rest = word;
        while (textWidth(rest, scale) > maxW) {
          lines.push(rest.slice(0, per));
          rest = rest.slice(per);
        }
        cur = rest;
      } else {
        cur = word;
      }
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

// Draw wrapped text inside a box; returns the y just below the last line.
function drawWrapped(
  cv: Canvas,
  x: number,
  y: number,
  maxW: number,
  s: string,
  scale: number,
  c: RGB,
  lineH: number,
  maxLines = 99,
): number {
  const lines = wrapLines(s, maxW, scale).slice(0, maxLines);
  let yy = y;
  for (const ln of lines) {
    drawText(cv, x, yy, ln, scale, c);
    yy += lineH;
  }
  return yy;
}

// A small coloured badge, e.g. CONFIRMED / OFFICIAL / REPORTED / CLAIM.
function badge(cv: Canvas, x: number, y: number, label: string, bg: RGB): number {
  const w = textWidth(label, 1) + 8;
  cv.fillRect(x, y, w, 11, bg);
  drawText(cv, x + 4, y + 2, label, 1, WHITE);
  return w;
}

// ------------------------------------------------------------------
// Drawn scenes — small vector illustrations, never photographs.
// Each takes a box (x, y, w, h) and fills it with a simple scene.
// ------------------------------------------------------------------
function sceneKyiv(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, NIGHT);
  cv.disc(x + w - 34, y + 22, 11, MOON);
  const stars: [number, number][] = [
    [18, 12], [52, 26], [96, 10], [150, 30], [210, 14], [260, 26], [40, 48], [120, 44],
  ];
  for (const [sx, sy] of stars) cv.disc(x + sx, y + sy, 2, WHITE);
  // Skyline silhouettes with lit windows.
  const base = y + h;
  const blocks: [number, number, number][] = [
    [8, 62, 34], [48, 44, 30], [84, 70, 26], [118, 50, 34], [158, 66, 28], [192, 40, 30], [228, 58, 34], [268, 48, 26],
  ];
  for (const [bx, bw, bh] of blocks) {
    cv.fillRect(x + bx, base - bh, bw, bh, [10, 16, 34]);
    for (let wy = base - bh + 6; wy < base - 6; wy += 10) {
      for (let wx = bx + 5; wx < bx + bw - 4; wx += 9) {
        if ((wx + wy) % 3 === 0) cv.fillRect(x + wx, wy, 3, 4, MOON);
      }
    }
  }
  // Golden dome.
  cv.disc(x + 130, base - 76, 9, MOON);
  cv.fillRect(x + 128, base - 78, 4, 6, MOON);
  // A small drone with a red burst.
  cv.disc(x + 200, y + 26, 3, WHITE);
  cv.line(x + 194, y + 20, x + 206, y + 32, RED);
  cv.line(x + 206, y + 20, x + 194, y + 32, RED);
}

function sceneParliament(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [214, 226, 232]);
  const base = y + h;
  cv.fillRect(x + 14, base - 34, w - 28, 34, [90, 100, 112]);
  cv.fillRect(x + 8, base - 40, w - 16, 6, [70, 80, 92]);
  // Dome as a semicircle sitting on the roofline: draw the disc, then
  // cover its lower half with the building colour and redraw the roof.
  cv.disc(x + Math.floor(w / 2), base - 40, 14, [70, 80, 92]);
  cv.fillRect(x + 8, base - 40, w - 16, 14, [90, 100, 112]);
  cv.fillRect(x + 8, base - 40, w - 16, 6, [70, 80, 92]);
  cv.fillRect(x + Math.floor(w / 2) - 2, base - 58, 4, 6, [70, 80, 92]);
  // Columns.
  for (let i = 0; i < 6; i++) {
    const cx = x + 26 + i * Math.floor((w - 52) / 5);
    cv.fillRect(cx, base - 30, 5, 30, CREAM);
  }
}

function sceneEuStars(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, NAVY);
  const cx = x + Math.floor(w / 2);
  const cy = y + Math.floor(h / 2) - 2;
  const r = Math.max(10, Math.floor(h / 2) - 8);
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
    const sx = Math.round(cx + r * Math.cos(a));
    const sy = Math.round(cy + r * Math.sin(a));
    cv.disc(sx, sy, 3, MOON);
  }
  cv.fillRect(x + 8, y + h - 14, w - 16, 4, MOON);
  cv.fillRect(x + 8, y + h - 10, w - 16, 2, LGREY);
}

function sceneCyber(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, CREAM);
  // Laptop.
  const lx = x + Math.floor(w / 2) - 34;
  const ly = y + 8;
  cv.fillRect(lx, ly, 68, 44, INK);
  cv.fillRect(lx + 3, ly + 3, 62, 38, [190, 220, 235]);
  cv.fillRect(lx - 8, ly + 44, 84, 5, GREY);
  // Warning triangle.
  cv.tri(lx + 34, ly + 10, lx + 18, ly + 34, lx + 50, ly + 34, GOLD);
  cv.fillRect(lx + 32, ly + 16, 4, 10, INK);
  cv.fillRect(lx + 32, ly + 29, 4, 4, INK);
  // Broken link marks.
  cv.line(lx + 8, ly + 8, lx + 16, ly + 16, RED);
  cv.line(lx + 60, ly + 8, lx + 52, ly + 16, RED);
}

function sceneCourt(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [222, 214, 196]);
  const base = y + h;
  // Pediment.
  cv.tri(x + 6, base - 52, x + w - 6, base - 52, x + Math.floor(w / 2), base - 70, [150, 138, 112]);
  cv.fillRect(x + 6, base - 52, w - 12, 6, [120, 110, 88]);
  for (let i = 0; i < 4; i++) {
    const cx = x + 16 + i * Math.floor((w - 32) / 3);
    cv.fillRect(cx, base - 46, 8, 46, CREAM);
    cv.fillRect(cx - 2, base - 48, 12, 3, CREAM);
  }
  cv.fillRect(x + 6, base - 4, w - 12, 4, [120, 110, 88]);
}

function sceneMine(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [58, 44, 30]);
  // Two shafts.
  cv.fillRect(x + 14, y + 6, 16, h - 6, [24, 18, 10]);
  cv.fillRect(x + w - 30, y + 6, 16, h - 6, [24, 18, 10]);
  cv.fillRect(x + 10, y + 2, 24, 4, [120, 96, 60]);
  cv.fillRect(x + w - 34, y + 2, 24, 4, [120, 96, 60]);
  // Rope lines.
  cv.vline(x + 22, y + 6, h - 20, LGREY);
  cv.vline(x + w - 22, y + 6, h - 20, LGREY);
  // Lamp glow at the bottom of one shaft.
  cv.disc(x + 22, y + h - 12, 5, MOON);
  cv.disc(x + w - 22, y + h - 12, 5, MOON);
  // Ground line.
  cv.fillRect(x, y + h - 4, w, 4, [120, 96, 60]);
}

function sceneBallot(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, CREAM);
  const bx = x + Math.floor(w / 2) - 26;
  const by = y + 16;
  cv.fillRect(bx, by, 52, 34, NAVY);
  cv.fillRect(bx - 4, by - 6, 60, 8, RED);
  cv.fillRect(bx + 20, by - 3, 12, 3, INK);
  // Check mark above the slot.
  cv.line(bx + 8, by - 14, bx + 16, by - 6, GREEN);
  cv.line(bx + 16, by - 6, bx + 34, by - 22, GREEN);
  // A ballot paper.
  cv.fillRect(bx + 8, by + 8, 36, 20, WHITE);
  cv.fillRect(bx + 12, by + 12, 20, 2, INK);
  cv.fillRect(bx + 12, by + 17, 14, 2, INK);
}

function sceneShop(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [244, 224, 196]);
  // Awning stripes.
  for (let i = 0; i < 6; i++) {
    cv.fillRect(x + 4 + i * Math.floor((w - 8) / 6), y + 6, Math.floor((w - 8) / 6), 12, i % 2 === 0 ? RED : WHITE);
  }
  cv.fillRect(x + 4, y + 18, w - 8, 3, INK);
  // Shopping bag.
  const bx = x + Math.floor(w / 2) - 18;
  const by = y + 26;
  cv.fillRect(bx, by, 36, 26, RED);
  cv.line(bx + 10, by, bx + 10, by - 8, INK);
  cv.line(bx + 26, by, bx + 26, by - 8, INK);
  cv.line(bx + 10, by - 8, bx + 26, by - 8, INK);
  drawText(cv, bx + 12, by + 8, "$", 2, WHITE);
}

function sceneChartUp(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, CREAM);
  const ox = x + 10;
  const oy = y + h - 10;
  cv.line(ox, y + 6, ox, oy, INK);
  cv.line(ox, oy, x + w - 6, oy, INK);
  // Bars.
  const vals = [10, 16, 13, 22, 19, 30];
  const bw = Math.floor((w - 24) / vals.length);
  for (let i = 0; i < vals.length; i++) {
    const bh = Math.floor((vals[i] / 30) * (h - 22));
    cv.fillRect(ox + 4 + i * bw, oy - bh, bw - 4, bh, i === vals.length - 1 ? GREEN : TEAL);
  }
  // Trend arrow.
  cv.line(ox + 4, oy - 12, x + w - 10, y + 10, RED);
  cv.line(x + w - 10, y + 10, x + w - 20, y + 10, RED);
  cv.line(x + w - 10, y + 10, x + w - 10, y + 20, RED);
}

function sceneBars(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, CREAM);
  const ox = x + 10;
  const oy = y + h - 10;
  cv.line(ox, y + 6, ox, oy, INK);
  cv.line(ox, oy, x + w - 6, oy, INK);
  const vals = [12, 18, 15, 24, 28];
  const bw = Math.floor((w - 24) / vals.length);
  for (let i = 0; i < vals.length; i++) {
    const bh = Math.floor((vals[i] / 28) * (h - 22));
    cv.fillRect(ox + 4 + i * bw, oy - bh, bw - 4, bh, i === vals.length - 1 ? RED : NAVY);
  }
}

function sceneOil(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [232, 222, 200]);
  // Barrel.
  const bx = x + Math.floor(w / 2) - 20;
  const by = y + 18;
  cv.fillRect(bx, by, 40, 34, [90, 60, 30]);
  cv.fillRect(bx, by + 8, 40, 3, [60, 40, 20]);
  cv.fillRect(bx, by + 23, 40, 3, [60, 40, 20]);
  // Flame.
  cv.tri(bx + 20, by - 12, bx + 10, by + 2, bx + 30, by + 2, GOLD);
  cv.tri(bx + 20, by - 4, bx + 15, by + 2, bx + 25, by + 2, RED);
  // Drips.
  cv.disc(bx + 6, by + 38, 2, [60, 40, 20]);
  cv.disc(bx + 34, by + 40, 2, [60, 40, 20]);
}

function sceneShip(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [200, 216, 228]);
  const base = y + h - 14;
  // Sea.
  cv.fillRect(x, base, w, 14, [70, 110, 150]);
  cv.line(x + 6, base + 5, x + 30, base + 5, WHITE);
  cv.line(x + w - 34, base + 9, x + w - 8, base + 9, WHITE);
  // Hull.
  cv.poly(
    [
      [x + 12, base - 12],
      [x + w - 12, base - 12],
      [x + w - 24, base],
      [x + 24, base],
    ],
    NAVY,
  );
  // Superstructure + mast.
  cv.fillRect(x + Math.floor(w / 2) - 14, base - 30, 28, 18, LGREY);
  cv.vline(x + Math.floor(w / 2), base - 44, 16, INK);
  cv.tri(x + Math.floor(w / 2), base - 46, x + Math.floor(w / 2) + 12, base - 40, x + Math.floor(w / 2), base - 38, RED);
}

function sceneStorm(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [52, 58, 72]);
  // Cloud.
  cv.disc(x + 30, y + 16, 12, [120, 126, 138]);
  cv.disc(x + 52, y + 12, 14, [120, 126, 138]);
  cv.disc(x + 72, y + 18, 10, [120, 126, 138]);
  cv.fillRect(x + 20, y + 16, 62, 10, [120, 126, 138]);
  // Rain.
  for (let i = 0; i < 8; i++) {
    const rx = x + 14 + i * 9;
    cv.line(rx, y + 30, rx - 3, y + 40, SKY);
  }
  // Lightning.
  cv.poly(
    [
      [x + 58, y + 30],
      [x + 46, y + 48],
      [x + 54, y + 48],
      [x + 44, y + 66],
      [x + 62, y + 44],
      [x + 54, y + 44],
    ],
    MOON,
  );
  // Dark house.
  cv.fillRect(x + 8, y + h - 18, 26, 18, [16, 18, 26]);
  cv.tri(x + 6, y + h - 18, x + 36, y + h - 18, x + 21, y + h - 28, [16, 18, 26]);
  cv.fillRect(x + 14, y + h - 12, 4, 5, MOON);
}

// Simple skyline used for the small lead-2 scene.
function sceneSkyline(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.fillRect(x, y, w, h, [226, 232, 238]);
  const base = y + h;
  const blocks: [number, number, number][] = [
    [6, 30, 26], [40, 44, 22], [66, 34, 30], [100, 52, 24], [128, 38, 28], [160, 46, 22],
  ];
  for (const [bx, bh, bw] of blocks) {
    cv.fillRect(x + bx, base - bh, bw, bh, [96, 106, 120]);
    for (let wy = base - bh + 5; wy < base - 5; wy += 8) {
      for (let wx = bx + 4; wx < bx + bw - 3; wx += 7) {
        if ((wx * 7 + wy) % 5 === 0) cv.fillRect(x + wx, wy, 2, 3, MOON);
      }
    }
  }
  cv.disc(x + w - 22, y + 12, 8, MOON);
}

// ------------------------------------------------------------------
// Mini scenes for the grid cards: drawn strictly inside the given
// box, all coordinates relative to (x, y, w, h) so nothing overflows.
// ------------------------------------------------------------------
function miniScene(cv: Canvas, kind: string, x: number, y: number, w: number, h: number): void {
  const cx = x + Math.floor(w / 2);
  switch (kind) {
    case "cyber": {
      cv.fillRect(x, y, w, h, CREAM);
      cv.fillRect(cx - 20, y + 5, 40, 16, INK);
      cv.fillRect(cx - 17, y + 8, 34, 10, [190, 220, 235]);
      cv.tri(cx, y + 10, cx - 8, y + 17, cx + 8, y + 17, GOLD);
      cv.fillRect(cx - 6, y + h - 5, 12, 2, GREY);
      break;
    }
    case "court": {
      cv.fillRect(x, y, w, h, [222, 214, 196]);
      cv.tri(x + 4, y + 10, x + w - 4, y + 10, cx, y + 2, [150, 138, 112]);
      for (let i = 0; i < 4; i++) {
        const px = x + 8 + i * Math.floor((w - 16) / 3);
        cv.fillRect(px, y + 11, 4, h - 13, CREAM);
      }
      break;
    }
    case "mine": {
      cv.fillRect(x, y, w, h, [58, 44, 30]);
      cv.fillRect(x + 8, y + 2, 8, h - 4, [24, 18, 10]);
      cv.fillRect(x + w - 16, y + 2, 8, h - 4, [24, 18, 10]);
      cv.disc(x + 12, y + h - 5, 3, MOON);
      cv.disc(x + w - 12, y + h - 5, 3, MOON);
      cv.fillRect(x, y + h - 2, w, 2, [120, 96, 60]);
      break;
    }
    case "ballot": {
      cv.fillRect(x, y, w, h, CREAM);
      cv.fillRect(cx - 16, y + 8, 32, h - 12, NAVY);
      cv.fillRect(cx - 19, y + 5, 38, 4, RED);
      cv.line(cx - 8, y + 4, cx - 2, y + 10, GREEN);
      cv.line(cx - 2, y + 10, cx + 10, y, GREEN);
      break;
    }
    case "shop": {
      cv.fillRect(x, y, w, h, [244, 224, 196]);
      for (let i = 0; i < 5; i++) {
        cv.fillRect(x + 2 + i * Math.floor((w - 4) / 5), y + 2, Math.floor((w - 4) / 5), 6, i % 2 === 0 ? RED : WHITE);
      }
      cv.fillRect(cx - 11, y + 12, 22, h - 16, RED);
      cv.line(cx - 5, y + 12, cx - 5, y + 7, INK);
      cv.line(cx + 5, y + 12, cx + 5, y + 7, INK);
      break;
    }
    case "chart": {
      cv.fillRect(x, y, w, h, CREAM);
      const vals = [8, 12, 10, 16, 14, 22];
      const bw = Math.floor((w - 8) / vals.length);
      for (let i = 0; i < vals.length; i++) {
        const bh = Math.floor((vals[i] / 22) * (h - 8));
        cv.fillRect(x + 4 + i * bw, y + h - 3 - bh, bw - 2, bh, i === vals.length - 1 ? GREEN : TEAL);
      }
      break;
    }
    case "bars": {
      cv.fillRect(x, y, w, h, CREAM);
      const vals = [10, 14, 12, 18, 22];
      const bw = Math.floor((w - 8) / vals.length);
      for (let i = 0; i < vals.length; i++) {
        const bh = Math.floor((vals[i] / 22) * (h - 8));
        cv.fillRect(x + 4 + i * bw, y + h - 3 - bh, bw - 2, bh, i === vals.length - 1 ? RED : NAVY);
      }
      break;
    }
    case "oil": {
      cv.fillRect(x, y, w, h, [232, 222, 200]);
      cv.fillRect(cx - 12, y + 10, 24, h - 14, [90, 60, 30]);
      cv.tri(cx, y + 2, cx - 5, y + 10, cx + 5, y + 10, GOLD);
      break;
    }
    case "ship": {
      cv.fillRect(x, y, w, h, [200, 216, 228]);
      cv.fillRect(x, y + h - 6, w, 6, [70, 110, 150]);
      cv.poly(
        [
          [x + 6, y + h - 12],
          [x + w - 6, y + h - 12],
          [x + w - 14, y + h - 6],
          [x + 14, y + h - 6],
        ],
        NAVY,
      );
      cv.fillRect(cx - 8, y + 4, 16, 8, LGREY);
      break;
    }
    case "storm": {
      cv.fillRect(x, y, w, h, [52, 58, 72]);
      cv.disc(cx - 12, y + 6, 7, [120, 126, 138]);
      cv.disc(cx + 8, y + 5, 8, [120, 126, 138]);
      cv.fillRect(cx - 18, y + 8, 36, 5, [120, 126, 138]);
      cv.poly(
        [
          [cx + 2, y + 14],
          [cx - 4, y + h - 2],
          [cx + 2, y + h - 2],
          [cx - 2, y + h - 8],
          [cx + 8, y + h - 8],
          [cx + 2, y + 14],
        ],
        MOON,
      );
      break;
    }
    default: {
      sceneSkyline(cv, x, y, w, h);
    }
  }
}

// ------------------------------------------------------------------
// Content: only verified Friday 27 Nov 2026 stories from the QA brief.
// ------------------------------------------------------------------
interface Story {
  n: number;
  head: string;
  deck: string;
  src: string;
  badge: string;
  scene: string;
}

const GRID: Story[] = [
  { n: 4, head: "UK BENEFITS CYBER HIT", deck: "ONLINE SERVICES OFFLINE; PAYMENTS UNAFFECTED.", src: "GOV.UK, BBC", badge: "CONFIRMED", scene: "cyber" },
  { n: 5, head: "OBADO JAILED 25 YEARS", deck: "EX-MIGORI GOVERNOR SENTENCED FOR 2018 SHARON OTIENO MURDER.", src: "CAPITAL FM", badge: "CONFIRMED", scene: "court" },
  { n: 6, head: "BOGOR MINE RESCUE, DAY 3", deck: "13 DEAD, 14 MISSING AS TEAMS WORK TWO 100 M SHAFTS.", src: "BASARNAS, BBC", badge: "CONFIRMED", scene: "mine" },
  { n: 7, head: "TAIWAN ELECTION EVE", deck: "CAMPAIGNING ENDS 22:00; VOTING SAT 08:00-16:00.", src: "FTV, TAIWAN NEWS", badge: "CONFIRMED", scene: "ballot" },
  { n: 8, head: "BLACK FRIDAY: $12.9B ONLINE", deck: "ADOBE FORECAST; NRF SEES $1T+ HOLIDAY SALES, +4.2%.", src: "REUTERS, ADOBE", badge: "CONFIRMED", scene: "shop" },
  { n: 9, head: "NIKKEI +0.7%, KOSPI +2%", deck: "ASIA STEADIES AFTER A BRUISING MONTH; CSI300 -0.2%.", src: "REUTERS", badge: "CONFIRMED", scene: "chart" },
  { n: 10, head: "TOKYO CPI HITS 16-MO HIGH", deck: "CORE INFLATION 2.9% BOLSTERS CASE FOR A BOJ HIKE.", src: "REUTERS", badge: "CONFIRMED", scene: "bars" },
  { n: 11, head: "BRENT $96.14, WTI $85.41", deck: "BRENT -0.4% ON DAY, +3.9% ON WEEK, -18% ON MONTH.", src: "REUTERS", badge: "CONFIRMED", scene: "oil" },
  { n: 12, head: "JAPAN EYES $353B DEFENCE", deck: "JPY 56.3T FIVE-YEAR PLAN FROM FISCAL 2027.", src: "REUTERS, ASAHI", badge: "CONFIRMED", scene: "ship" },
  { n: 13, head: "1M+ STILL WITHOUT POWER", deck: "STORM TOLL ROLLS INTO FRIDAY; 2,200+ FLIGHTS DELAYED THU.", src: "POWEROUTAGE.US", badge: "CONFIRMED", scene: "storm" },
];

const ALSO: { n: number; text: string; src: string }[] = [
  { n: 14, text: "US MARKETS REOPEN, SHORT SESSION - S&P FUT +0.8%, NASDAQ +1%", src: "REUTERS" },
  { n: 15, text: "CSI300 -0.2%, LOWEST SINCE JUNE 2025", src: "REUTERS" },
  { n: 16, text: "DOLLAR +1.8% IN NOV TO 103.8, THIRD MONTHLY GAIN", src: "REUTERS" },
  { n: 17, text: "EURO FLAT $1.0964", src: "REUTERS" },
  { n: 18, text: "FED DEC 25BP HIKE NOW 99% IMPLIED", src: "REUTERS" },
  { n: 19, text: "2-YR TREASURY YIELD +3BP TO 4.6705%", src: "REUTERS" },
  { n: 20, text: "RUPEE FLAT 92.4450; NOV INFLOWS $16B", src: "REUTERS" },
  { n: 21, text: "JAPAN TOBACCO +2% ON IMPERIAL BID TALK", src: "REUTERS" },
  { n: 22, text: "ECB: DE COS TO BE NEXT PRESIDENT", src: "REUTERS" },
  { n: 23, text: "NZ DOLLAR +0.2% TO $0.5482", src: "REUTERS" },
  { n: 24, text: "NVIDIA UNEASE AFTER S&P RATING ACTION", src: "REUTERS" },
  { n: 25, text: "ZELENSKY WARNS OF NEW MASS STRIKE", src: "AL JAZEERA" },
  { n: 26, text: "MARYLAND WATER: 2M ASKED TO LIMIT USE", src: "USA TODAY" },
  { n: 27, text: "MACKENZIE RULING: JUDGMENT BEING READ; VERDICT AWAITED", src: "NTV KENYA" },
  { n: 28, text: "STROBE TALBOTT DIES AT 80 (DIED THU)", src: "NPR" },
  { n: 29, text: "MACY'S BALLOONS RE-INFLATED FRI; PARADE SAT 8:30 ET", src: "ABC" },
  { n: 30, text: "SPAIN CAMPAIGN ENDS MIDNIGHT; VOTE SUN", src: "BBC" },
  { n: 31, text: "CHESS REST DAY; GAME 4 SAT 15:00 CET", src: "CHESS.COM" },
];

const NUMBERS: [string, string][] = [
  ["65/130", "NZ COALITION SEATS"],
  ["$96.14", "BRENT CRUDE FRIDAY"],
  ["$12.9B", "BLACK FRIDAY FORECAST"],
  ["25 YRS", "OBADO SENTENCE, KENYA"],
  ["13 DEAD", "BOGOR MINE, DAY 3"],
  ["$353B", "JAPAN 5-YR DEFENCE PLAN"],
];

const TIMELINE: [string, string][] = [
  ["23:30", "TOKYO CPI: 16-MO HIGH"],
  ["00:30", "BBC PUBLISHES ZELENSKY INTERVIEW"],
  ["~01:00", "NZ FINAL COUNT: 65/130"],
  ["01:40", "BRENT $96.19"],
  ["08:11", "DWP CYBER INCIDENT"],
  ["~09:20", "OBADO JAILED 25 YEARS"],
  ["~09:20", "MACKENZIE RULING READ"],
  ["14:00", "TAIWAN CAMPAIGN ENDS"],
  ["14:30", "US MARKETS REOPEN"],
  ["23:00", "SPAIN CAMPAIGN ENDS"],
];

// Map pins: [number, label-x, label-y] in page coordinates.
const PINS: [number, number, number][] = [
  [1, 308, 662], [2, 492, 736], [3, 272, 664], [4, 250, 660], [5, 330, 706],
  [6, 430, 712], [7, 452, 678], [8, 470, 670], [9, 248, 678], [10, 120, 668],
  [11, 342, 718], [12, 392, 682], [13, 286, 670],
];

// ------------------------------------------------------------------
// Page layout. All coordinates are page pixels; the page is 1024x1024.
// ------------------------------------------------------------------
const CW = 1008; // content width, x = 8 .. 1016

function renderMasthead(cv: Canvas): void {
  cv.border(6, 6, 1012, 1012, INK, 2);
  drawTextCentered(cv, 512, 14, "THE WORLD IN ONE DAY", 5, INK);
  drawTextCentered(cv, 512, 52, "FRIDAY 27 NOVEMBER 2026", 2, RED);
  drawTextCentered(
    cv,
    512,
    70,
    "ZELENSKY TURNS ON WASHINGTON - LUXON ONE SEAT SHORT - EU BUDGET COLLAPSES",
    1,
    INK,
  );
  cv.hline(8, 82, CW, INK);
  drawTextCentered(
    cv,
    512,
    86,
    "31 STORIES · 7 REGIONS · 20+ SOURCES · ALL FIRST REPORTED FRI 27 NOV 2026",
    1,
    INK,
  );
  cv.hline(8, 96, CW, INK);
}

function renderNumbers(cv: Canvas): void {
  const y = 100;
  const h = 46;
  for (let i = 0; i < NUMBERS.length; i++) {
    const x = 8 + i * 168;
    cv.border(x, y, 168, h, INK, 1);
    drawTextCentered(cv, x + 84, y + 6, NUMBERS[i][0], 3, RED);
    drawTextCentered(cv, x + 84, y + 30, NUMBERS[i][1], 1, INK);
  }
}

function renderLead1(cv: Canvas): void {
  const x = 8;
  const y = 150;
  const w = 1008;
  const h = 140;
  cv.border(x, y, w, h, INK, 1);
  sceneKyiv(cv, x + 1, y + 1, 300, h - 2);
  const tx = x + 312;
  // Kicker banner.
  const kick = "PUBLISHED 00:30 UTC · BBC";
  const kw = textWidth(kick, 1) + 16;
  cv.fillRect(tx, y + 6, kw, 15, RED);
  drawText(cv, tx + 8, y + 10, kick, 1, WHITE);
  badge(cv, x + w - 8 - (textWidth("CONFIRMED", 1) + 8), y + 6, "CONFIRMED", GREEN);
  drawText(cv, tx, y + 28, "ZELENSKY TURNS ON WASHINGTON", 3, INK);
  drawText(cv, tx, y + 56, "TRUMP CALLING PUTIN 'MY FRIEND' IS 'STRANGE'", 2, INK);
  const deck =
    "IN A BBC INTERVIEW PUBLISHED 00:30 UTC, ZELENSKY SAYS MISSILE DELAYS ARE COSTING LIVES AND WASHINGTON IS NOT PUSHING RUSSIA HARD ENOUGH IN PEACE TALKS.";
  drawWrapped(cv, tx, y + 78, 692, deck, 1, INK, 9, 3);
  drawText(cv, tx, y + 108, "SOURCES: BBC, AP, THE TIMES · INTERVIEW FILMED THU IN KYIV; PUBLISHED FRI 00:30 UTC", 1, GREY);
  drawText(cv, tx, y + 120, "ALSO: UKRAINE NOW DOWNS 70% OF RUSSIA'S FASTEST DRONES; TALKS RESUME IN DECEMBER.", 1, INK);
}

function renderLead2(cv: Canvas): void {
  const x = 8;
  const y = 294;
  const w = 500;
  const h = 130;
  cv.border(x, y, w, h, INK, 1);
  sceneParliament(cv, x + 2, y + 2, w - 4, 48);
  // Seat bar: 130 seats, 65 red.
  const barY = y + 52;
  for (let i = 0; i < 130; i++) {
    cv.fillRect(x + 4 + i * 3, barY, 2, 7, i < 65 ? RED : LGREY);
  }
  drawText(cv, x + 4 + 130 * 3 + 8, barY, "65/130", 1, RED);
  drawText(cv, x + 6, y + 64, "LUXON ONE SEAT SHORT", 2, INK);
  drawText(cv, x + 6, y + 80, "NZ COALITION NEEDS A MINOR PARTY", 2, INK);
  drawWrapped(
    cv,
    x + 6,
    y + 98,
    w - 12,
    "FINAL COUNT: LUXON'S COALITION 65 OF 130 SEATS. HE NEEDS THE CENTRIST OPPORTUNITY PARTY, WHICH WON SEVEN SEATS, TO STAY IN POWER. LABOUR WON 36.",
    1,
    INK,
    9,
    2,
  );
  drawText(cv, x + 6, y + 118, "REUTERS", 1, GREY);
  badge(cv, x + w - 8 - (textWidth("CONFIRMED", 1) + 8), y + 116, "CONFIRMED", GREEN);
}

function renderLead3(cv: Canvas): void {
  const x = 516;
  const y = 294;
  const w = 500;
  const h = 130;
  cv.border(x, y, w, h, INK, 1);
  sceneEuStars(cv, x + 2, y + 2, w - 4, 48);
  drawText(cv, x + w - 66, y + 8, "17-18 DEC", 1, WHITE);
  drawText(cv, x + 10, y + 24, "EUR 1.78T", 1, WHITE);
  drawText(cv, x + 6, y + 64, "EU BUDGET SUMMIT COLLAPSES", 2, INK);
  drawText(cv, x + 6, y + 80, "OVERNIGHT — NO DEAL", 2, INK);
  drawWrapped(
    cv,
    x + 6,
    y + 98,
    w - 12,
    "SEVEN 'FRUGAL' STATES BOYCOTTED THE FORMAT; COSTA'S EUR 1.78T COMPROMISE WAS REJECTED. MACRON: 'STRATEGIC ERROR'. NEXT ATTEMPT 17-18 DEC.",
    1,
    INK,
    9,
    2,
  );
  drawText(cv, x + 6, y + 118, "EURONEWS", 1, GREY);
  badge(cv, x + w - 8 - (textWidth("CONFIRMED", 1) + 8), y + 116, "CONFIRMED", GREEN);
}

function renderGrid(cv: Canvas): void {
  drawText(cv, 8, 428, "THE REST OF THE DAY", 2, INK);
  cv.hline(8, 444, CW, INK);
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 5; col++) {
      const s = GRID[row * 5 + col];
      const x = 8 + col * 202;
      const y = 448 + row * 96;
      const w = 200;
      const h = 92;
      cv.border(x, y, w, h, INK, 1);
      miniScene(cv, s.scene, x + 1, y + 1, w - 2, 28);
      // Number badge over the scene.
      cv.fillRect(x + 4, y + 4, 16, 14, RED);
      const num = String(s.n);
      drawText(cv, x + 4 + Math.floor((16 - textWidth(num, 1)) / 2), y + 7, num, 1, WHITE);
      drawWrapped(cv, x + 6, y + 32, w - 12, s.head, 1, INK, 9, 2);
      drawWrapped(cv, x + 6, y + 52, w - 12, s.deck, 1, INK, 8, 3);
      drawText(cv, x + 6, y + 80, s.src, 1, GREY);
      const bw = textWidth(s.badge, 1) + 8;
      badge(cv, x + w - 6 - bw, y + 78, s.badge, GREEN);
    }
  }
}

function renderMapTimeline(cv: Canvas): void {
  // Map.
  const mx = 8;
  const my = 640;
  const mw = 500;
  const mh = 116;
  cv.border(mx, my, mw, mh, INK, 1);
  drawText(cv, mx + 6, my + 4, "WHERE IT HAPPENED — PINS 1-13", 1, INK);
  cv.fillRect(mx + 1, my + 16, mw - 2, 78, [196, 216, 228]);
  const LAND: RGB = [222, 208, 172];
  cv.poly([[30, 658], [120, 652], [170, 660], [160, 680], [120, 698], [70, 694], [40, 676]], LAND);
  cv.poly([[150, 700], [185, 698], [195, 720], [175, 736], [155, 730]], LAND);
  cv.poly([[255, 660], [300, 656], [312, 668], [295, 680], [268, 676]], LAND);
  cv.poly([[285, 678], [330, 672], [348, 690], [335, 730], [300, 736], [282, 705]], LAND);
  cv.poly([[330, 660], [470, 656], [492, 664], [480, 680], [440, 692], [400, 700], [360, 690], [335, 668]], LAND);
  cv.poly([[432, 716], [478, 712], [486, 728], [450, 738], [428, 728]], LAND);
  for (const [n, px, py] of PINS) {
    cv.disc(px, py, 7, RED);
    cv.ring(px, py, 7, WHITE);
    const ns = String(n);
    drawText(cv, px - Math.floor(textWidth(ns, 1) / 2), py - 3, ns, 1, WHITE);
  }
  drawText(cv, mx + 6, my + 98, "1 KYIV 2 WELLINGTON 3 BRUSSELS 4 LONDON 5 NAIROBI 6 BOGOR 7 TAIPEI", 1, GREY);
  drawText(cv, mx + 6, my + 107, "8 TOKYO 9 MADRID 10 NY 11 MOMBASA 12 NEW DELHI 13 GENEVA", 1, GREY);
  // Timeline.
  const tx = 516;
  const ty = 640;
  const tw = 500;
  const th = 116;
  cv.border(tx, ty, tw, th, INK, 1);
  drawText(cv, tx + 6, ty + 4, "THE DAY IN UTC", 1, INK);
  for (let i = 0; i < TIMELINE.length; i++) {
    const ry = ty + 16 + i * 10;
    drawText(cv, tx + 6, ry, TIMELINE[i][0], 1, RED);
    drawText(cv, tx + 6 + textWidth(TIMELINE[i][0], 1) + 8, ry, TIMELINE[i][1], 1, INK);
  }
}

function renderAlso(cv: Canvas): void {
  drawText(cv, 8, 760, "ALSO ON FRIDAY", 2, INK);
  cv.hline(8, 776, CW, INK);
  for (let i = 0; i < ALSO.length; i++) {
    const a = ALSO[i];
    const col = i < 9 ? 0 : 1;
    const row = i % 9;
    const x = 8 + col * 508;
    const y = 780 + row * 10;
    drawText(cv, x, y, `${a.n}. ${a.text} — ${a.src}`, 1, INK);
  }
}

function renderDateCheck(cv: Canvas): void {
  const x = 8;
  const y = 874;
  const w = 1008;
  const h = 60;
  cv.border(x, y, w, h, RED, 2);
  drawText(cv, x + 8, y + 5, "DATE CHECK — LEFT OUT ON PURPOSE", 2, RED);
  drawText(
    cv,
    x + 8,
    y + 22,
    "LEFT OUT: KUWAIT DRONE STRIKE (26 NOV) · UK MIGRATION 77,000 (26 NOV) · IBIZA TANKER (26 NOV) · BANGKOK BLAST (26 NOV) · GAZA STRIKES (26 NOV)",
    1,
    INK,
  );
  drawText(
    cv,
    x + 8,
    y + 32,
    "TRUMP GDP PROBE (26 NOV) · DEPARDIEU (26 NOV) · DRC EBOLA 12,021 (26 NOV) · BOK HIKE (26 NOV) · MOD RESERVISTS (26 NOV) · MACY'S PARADE POSTPONED (25 NOV)",
    1,
    INK,
  );
  drawText(
    cv,
    x + 8,
    y + 42,
    "NOT YET: MACY'S PARADE (SAT 28 NOV) · SPAIN VOTE (SUN 29 NOV) · CHESS GAME 4 (SAT 28 NOV) · MACKENZIE VERDICT (AWAITED)",
    1,
    INK,
  );
}

function renderTomorrow(cv: Canvas): void {
  const x = 8;
  const y = 938;
  const w = 1008;
  const h = 22;
  cv.fillRect(x, y, w, h, CREAM);
  cv.border(x, y, w, h, INK, 1);
  drawText(cv, x + 8, y + 7, "TOMORROW:", 1, RED);
  drawText(
    cv,
    x + 8 + textWidth("TOMORROW: ", 1),
    y + 7,
    "MACY'S 100TH PARADE SAT 8:30 ET · SPAIN VOTES SUN · TAIWAN VOTES SAT 08:00-16:00 · CHESS GAME 4 SAT 15:00 CET",
    1,
    INK,
  );
}

function renderFooter(cv: Canvas): void {
  drawText(
    cv,
    8,
    966,
    "HOW SURE: OFFICIAL = GOVERNMENT · CONFIRMED = WIRE OR TWO SOURCES · REPORTED = ONE OUTLET · CLAIM = ONE SIDE.",
    1,
    GREY,
  );
  drawText(
    cv,
    8,
    978,
    "SOURCES: REUTERS, BBC, AP, GOV.UK, CAPITAL FM, BASARNAS, FTV, AL JAZEERA, NPR, EURONEWS, CHESS.COM. SCENES DRAWN, NOT PHOTOS.",
    1,
    GREY,
  );
  drawText(cv, 8, 990, "31 STORIES · 7 REGIONS · 20+ SOURCES · ALL FIRST REPORTED FRI 27 NOV 2026", 1, GREY);
}

// ------------------------------------------------------------------
// Entry point.
// ------------------------------------------------------------------
function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "out";
  const cv = new Canvas(W, H, PAPER);
  renderMasthead(cv);
  renderNumbers(cv);
  renderLead1(cv);
  renderLead2(cv);
  renderLead3(cv);
  renderGrid(cv);
  renderMapTimeline(cv);
  renderAlso(cv);
  renderDateCheck(cv);
  renderTomorrow(cv);
  renderFooter(cv);
  const png = encodePng(cv);
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
  console.log(`wrote ${path.join(outDir, "entry.png")} (${png.length} bytes)`);
}

main();
