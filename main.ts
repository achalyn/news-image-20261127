// News-image entry: "Sum up 27 November's world news in one image"
// slug news-image-20261127. Node 22 stdlib only. Deterministic: no
// network, no clock, no randomness. Writes entry.png into
// $MAKEFUN_OUTPUT_DIR (default "out").
import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// ---------- PNG encoding ----------
const CRC_TABLE: number[] = [];
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC_TABLE[n] = c >>> 0;
}
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const td = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td), 0);
  return Buffer.concat([len, td, crc]);
}
function encodePNG(w: number, h: number, rgb: Uint8Array): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const stride = w * 3;
  const raw = Buffer.alloc((stride + 1) * h);
  const prev = Buffer.alloc(stride);
  for (let y = 0; y < h; y++) {
    const row = rgb.subarray(y * stride, (y + 1) * stride);
    let s0 = 0, s2 = 0;
    for (let i = 0; i < stride; i++) {
      const b = row[i];
      s0 += Math.abs(b < 128 ? b : b - 256);
      const d = (b - prev[i]) & 0xff;
      s2 += Math.abs(d < 128 ? d : d - 256);
    }
    const off = y * (stride + 1);
    if (s2 < s0) {
      raw[off] = 2;
      for (let i = 0; i < stride; i++) raw[off + 1 + i] = (row[i] - prev[i]) & 0xff;
    } else {
      raw[off] = 0;
      row.forEach((v, i) => { raw[off + 1 + i] = v; });
    }
    prev.set(row);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

// ---------- 5x7 bitmap font (rows as 5-bit numbers) ----------
type Glyph = number[];
const FONT: Record<string, Glyph> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30],
  C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
  E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
  I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12],
  K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 25, 21, 19, 17, 17, 17],
  O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
  Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
  U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4],
  W: [17, 17, 17, 21, 21, 27, 17], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  a: [0, 0, 14, 1, 15, 17, 15], b: [16, 16, 30, 17, 17, 17, 30],
  c: [0, 0, 14, 16, 16, 17, 14], d: [1, 1, 15, 17, 17, 17, 15],
  e: [0, 0, 14, 17, 31, 16, 14], f: [6, 8, 8, 30, 8, 8, 8],
  g: [0, 15, 17, 17, 15, 1, 14], h: [16, 16, 30, 17, 17, 17, 17],
  i: [4, 0, 12, 4, 4, 4, 14], j: [2, 0, 6, 2, 2, 18, 12],
  k: [16, 16, 18, 20, 24, 20, 18], l: [12, 4, 4, 4, 4, 4, 14],
  m: [0, 0, 26, 21, 21, 21, 21], n: [0, 0, 30, 17, 17, 17, 17],
  o: [0, 0, 14, 17, 17, 17, 14], p: [0, 30, 17, 17, 30, 16, 16],
  q: [0, 15, 17, 17, 15, 1, 1], r: [0, 0, 22, 25, 16, 16, 16],
  s: [0, 0, 15, 16, 14, 1, 30], t: [8, 8, 30, 8, 8, 8, 6],
  u: [0, 0, 17, 17, 17, 19, 13], v: [0, 0, 17, 17, 17, 10, 4],
  w: [0, 0, 17, 21, 21, 21, 10], x: [0, 0, 17, 10, 4, 10, 17],
  y: [0, 17, 17, 17, 15, 1, 14], z: [0, 0, 31, 2, 4, 8, 31],
  "0": [14, 17, 19, 21, 25, 17, 14], "1": [4, 12, 4, 4, 4, 4, 14],
  "2": [14, 17, 1, 6, 8, 16, 31], "3": [31, 2, 4, 2, 1, 17, 14],
  "4": [2, 6, 10, 18, 31, 2, 2], "5": [31, 16, 30, 1, 1, 17, 14],
  "6": [6, 8, 16, 30, 17, 17, 14], "7": [31, 1, 2, 4, 8, 8, 8],
  "8": [14, 17, 17, 14, 17, 17, 14], "9": [14, 17, 17, 15, 1, 2, 12],
  " ": [0, 0, 0, 0, 0, 0, 0], ".": [0, 0, 0, 0, 0, 12, 12],
  ",": [0, 0, 0, 0, 12, 4, 8], ":": [0, 12, 12, 0, 12, 12, 0],
  ";": [0, 12, 12, 0, 12, 4, 8], "'": [4, 4, 8, 0, 0, 0, 0],
  '"': [10, 10, 0, 0, 0, 0, 0], "!": [4, 4, 4, 4, 4, 0, 4],
  "?": [14, 17, 1, 6, 4, 0, 4], "-": [0, 0, 0, 14, 0, 0, 0],
  "–": [0, 0, 0, 14, 0, 0, 0], "—": [0, 0, 0, 31, 0, 0, 0],
  "(": [2, 4, 8, 8, 8, 4, 2], ")": [8, 4, 2, 2, 2, 4, 8],
  "/": [1, 2, 2, 4, 8, 8, 16], "&": [12, 18, 20, 8, 21, 18, 13],
  "%": [25, 26, 2, 4, 8, 11, 19], "+": [0, 4, 4, 31, 4, 4, 0],
  "=": [0, 0, 31, 0, 31, 0, 0], "$": [4, 15, 20, 14, 5, 30, 4],
  "#": [10, 10, 31, 10, 31, 10, 10], "*": [0, 21, 14, 21, 0, 0, 0],
  "·": [0, 0, 0, 0, 12, 12, 0], "<": [2, 4, 8, 16, 8, 4, 2],
  ">": [8, 4, 2, 1, 2, 4, 8], "[": [14, 8, 8, 8, 8, 8, 14],
  "]": [14, 2, 2, 2, 2, 2, 14], "@": [14, 17, 23, 21, 22, 16, 14],
  "_": [0, 0, 0, 0, 0, 0, 31], "~": [0, 0, 9, 22, 0, 0, 0],
  "^": [4, 10, 0, 0, 0, 0, 0], "×": [0, 17, 10, 4, 10, 17, 0],
  "°": [12, 18, 12, 0, 0, 0, 0], "→": [0, 4, 2, 31, 2, 4, 0],
};
const FALLBACK: Glyph = [31, 17, 17, 17, 17, 17, 31];

// ---------- Canvas ----------
type RGB = [number, number, number];
const PAPER: RGB = [247, 243, 232];
const INK: RGB = [26, 26, 26];
const RED: RGB = [178, 35, 27];
const DARKRED: RGB = [122, 20, 16];
const BLUE: RGB = [31, 78, 121];
const TEAL: RGB = [18, 110, 105];
const GOLD: RGB = [168, 124, 22];
const GREY: RGB = [107, 107, 107];
const LGREY: RGB = [200, 195, 180];
const WHITE: RGB = [255, 255, 255];
const CREAM2: RGB = [238, 232, 214];
const SKY: RGB = [178, 205, 222];
const NAVY: RGB = [38, 52, 74];
const KYIVGOLD: RGB = [240, 196, 90];

class Canvas {
  w: number; h: number; buf: Uint8Array;
  constructor(w: number, h: number, bg: RGB) {
    this.w = w; this.h = h;
    this.buf = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      this.buf[i * 3] = bg[0]; this.buf[i * 3 + 1] = bg[1]; this.buf[i * 3 + 2] = bg[2];
    }
  }
  px(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.buf[i] = c[0]; this.buf[i + 1] = c[1]; this.buf[i + 2] = c[2];
  }
  rect(x: number, y: number, w: number, h: number, c: RGB): void {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    for (let yy = y; yy < y + h; yy++)
      for (let xx = x; xx < x + w; xx++) this.px(xx, yy, c);
  }
  outline(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
    this.rect(x, y, w, t, c); this.rect(x, y + h - t, w, t, c);
    this.rect(x, y, t, h, c); this.rect(x + w - t, y, t, h, c);
  }
  hline(x0: number, x1: number, y: number, c: RGB, t = 1): void {
    this.rect(Math.min(x0, x1), y, Math.abs(x1 - x0) + 1, t, c);
  }
  vline(x: number, y0: number, y1: number, c: RGB, t = 1): void {
    this.rect(x, Math.min(y0, y1), t, Math.abs(y1 - y0) + 1, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
    const dx = Math.abs(x1 - x0), dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1, sy = y0 < y1 ? 1 : -1;
    let err = dx + dy, x = x0, y = y0;
    for (;;) {
      this.px(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) { err += dy; x += sx; }
      if (e2 <= dx) { err += dx; y += sy; }
    }
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: RGB): void {
    for (let y = -ry; y <= ry; y++)
      for (let x = -rx; x <= rx; x++)
        if ((x * x) / (rx * rx) + (y * y) / (ry * ry) <= 1) this.px(cx + x, cy + y, c);
  }
  circle(cx: number, cy: number, r: number, c: RGB): void { this.ellipse(cx, cy, r, r, c); }
  poly(pts: [number, number][], c: RGB): void {
    if (pts.length < 3) return;
    let minY = 1e9, maxY = -1e9;
    for (const [, y] of pts) { minY = Math.min(minY, y); maxY = Math.max(maxY, y); }
    for (let y = Math.ceil(minY); y <= Math.floor(maxY); y++) {
      const xs: number[] = [];
      for (let i = 0; i < pts.length; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[(i + 1) % pts.length];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
          xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2)
        for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) this.px(x, y, c);
    }
  }
  textWidth(s: string, scale: number): number {
    let w = 0;
    for (const ch of s) w += 6 * scale;
    return w > 0 ? w - scale : 0;
  }
  text(x: number, y: number, s: string, scale: number, c: RGB): void {
    let cx = Math.round(x);
    const sy = Math.round(y);
    for (const ch of s) {
      const g = FONT[ch] ?? FALLBACK;
      for (let r = 0; r < 7; r++)
        for (let col = 0; col < 5; col++)
          if ((g[r] >> (4 - col)) & 1)
            this.rect(cx + col * scale, sy + r * scale, scale, scale, c);
      cx += 6 * scale;
    }
  }
  textCenter(cx: number, y: number, s: string, scale: number, c: RGB): void {
    this.text(cx - this.textWidth(s, scale) / 2, y, s, scale, c);
  }
  wrap(s: string, maxW: number, scale: number): string[] {
    const words = s.split(" ");
    const lines: string[] = [];
    let cur = "";
    for (const w of words) {
      const trial = cur ? cur + " " + w : w;
      if (this.textWidth(trial, scale) <= maxW) { cur = trial; continue; }
      if (cur) lines.push(cur);
      if (this.textWidth(w, scale) > maxW) {
        let part = "";
        for (const ch of w) {
          if (this.textWidth(part + ch, scale) > maxW) { lines.push(part); part = ch; }
          else part += ch;
        }
        cur = part;
      } else cur = w;
    }
    if (cur) lines.push(cur);
    return lines;
  }
  block(x: number, y: number, s: string, maxW: number, scale: number, c: RGB, lh?: number): number {
    const lines = this.wrap(s, maxW, scale);
    const lineH = lh ?? Math.round(7 * scale + 3);
    lines.forEach((ln, i) => this.text(x, y + i * lineH, ln, scale, c));
    return y + lines.length * lineH;
  }
}

function badge(cv: Canvas, x: number, y: number, label: string): number {
  const w = cv.textWidth(label, 1) + 8;
  cv.rect(x, y, w, 11, label === "OFFICIAL" ? BLUE : label === "CONFIRMED" ? TEAL : GREY);
  cv.text(x + 4, y + 2, label, 1, WHITE);
  return w;
}

// ---------- drawn scenes (illustrations, never photographs) ----------
// Lead 1: Kyiv at night — golden-domed skyline, interview desk with
// microphones, a drone intercepted in a burst above the rooftops.
function sceneKyiv(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, NAVY);
  cv.circle(x + w - 34, y + 22, 12, [232, 220, 180]);
  // skyline with golden domes
  const base = y + h - 34;
  const bld: [number, number, number][] = [[0, 40, 30], [34, 58, 26], [64, 34, 24], [92, 66, 30], [126, 44, 24], [154, 60, 28], [186, 38, 24], [214, 56, 26], [244, 42, 28], [276, 62, 26], [306, 46, 24]];
  for (const [bx, bh, bw] of bld) {
    cv.rect(x + bx, base - bh, bw, bh, [58, 66, 88]);
    for (let wy = base - bh + 5; wy < base - 6; wy += 10)
      for (let wx = x + bx + 4; wx < x + bx + bw - 3; wx += 8)
        cv.rect(wx, wy, 3, 4, KYIVGOLD);
  }
  // golden domes on two towers
  cv.ellipse(x + 79, base - 66, 10, 12, KYIVGOLD);
  cv.rect(x + 77, base - 80, 4, 6, KYIVGOLD);
  cv.ellipse(x + 289, base - 62, 9, 11, KYIVGOLD);
  cv.rect(x + 287, base - 75, 4, 6, KYIVGOLD);
  // drone intercepted: small quadcopter + red burst star
  const dx = x + 210, dy = y + 26;
  cv.rect(dx - 10, dy - 2, 20, 4, [200, 205, 215]);
  cv.rect(dx - 2, dy - 8, 4, 16, [200, 205, 215]);
  cv.circle(dx - 11, dy - 3, 3, [200, 205, 215]);
  cv.circle(dx + 11, dy - 3, 3, [200, 205, 215]);
  cv.poly([[dx + 26, dy - 10], [dx + 30, dy - 2], [dx + 38, dy - 4], [dx + 32, dy + 3], [dx + 36, dy + 10], [dx + 28, dy + 7], [dx + 24, dy + 14], [dx + 22, dy + 6], [dx + 14, dy + 8], [dx + 20, dy + 1], [dx + 14, dy - 4], [dx + 22, dy - 3]], [240, 90, 40]);
  cv.text(x + 8, y + 6, "KYIV", 2, WHITE);
  cv.text(x + 8, y + 24, "70% DOWNED", 1, KYIVGOLD);
  // interview desk at the bottom with two microphones
  cv.rect(x, base + 2, w, h - (base + 2 - y), [30, 40, 58]);
  cv.rect(x + 60, base + 8, 90, 22, [120, 40, 36]);
  cv.line(x + 78, base + 8, x + 72, base - 6, [220, 220, 220]);
  cv.circle(x + 72, base - 8, 5, [220, 220, 220]);
  cv.line(x + 132, base + 8, x + 138, base - 6, [220, 220, 220]);
  cv.circle(x + 138, base - 8, 5, [220, 220, 220]);
  cv.text(x + w - 118, base + 14, "BBC INTERVIEW", 1, WHITE);
}
// Lead 2: Wellington — the Beehive + a 130-seat bar (65 red, 65 outline)
function sceneBeehive(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [214, 226, 232]);
  // Beehive building: stacked rounded tiers
  const bx = x + 30;
  cv.rect(bx, y + 8, 64, 8, [90, 100, 110]);
  cv.ellipse(bx + 32, y + 12, 32, 8, [120, 130, 142]);
  cv.rect(bx + 4, y + 18, 56, 7, [100, 110, 120]);
  cv.ellipse(bx + 32, y + 22, 28, 6, [130, 140, 150]);
  cv.rect(bx + 10, y + 26, 44, 7, [110, 120, 130]);
  cv.ellipse(bx + 32, y + 30, 22, 5, [140, 150, 160]);
  cv.rect(bx + 16, y + 33, 32, 8, [120, 130, 142]);
  cv.rect(bx, y + 41, 64, 3, [90, 100, 110]);
  // parliament block beside it
  cv.rect(x + 110, y + 22, 60, 20, [150, 158, 166]);
  cv.poly([[x + 108, y + 22], [x + 172, y + 22], [x + 140, y + 12]], [120, 128, 138]);
  for (let i = 0; i < 5; i++) cv.rect(x + 116 + i * 11, y + 28, 5, 12, [90, 98, 108]);
  // 130-seat bar on the right
  const sx = x + 190;
  cv.text(sx, y + 4, "130 SEATS", 1, INK);
  for (let i = 0; i < 130; i++) {
    const px = sx + (i % 26) * 10, py = y + 14 + Math.floor(i / 26) * 6;
    cv.rect(px, py, 8, 4, i < 65 ? RED : LGREY);
  }
}
// Lead 3: Brussels — circle of EU stars + a budget pie with a slice cut out
function sceneEU(cv: Canvas, x: number, y: number, w: number, h: number): void {
  cv.rect(x, y, w, h, [30, 52, 96]);
  const cx = x + 52, cy = y + 23;
  for (let k = 0; k < 12; k++) {
    const a = (k * Math.PI) / 6 - Math.PI / 2;
    const sx = Math.round(cx + 34 * Math.cos(a)), sy = Math.round(cy + 16 * Math.sin(a));
    cv.poly([[sx, sy - 4], [sx + 1, sy - 1], [sx + 4, sy], [sx + 1, sy + 1], [sx + 2, sy + 4], [sx, sy + 2], [sx - 2, sy + 4], [sx - 1, sy + 1], [sx - 4, sy], [sx - 1, sy - 1]], KYIVGOLD);
  }
  cv.text(cx - 30, cy + 24, "NO DEAL", 2, WHITE);
  // budget pie with a missing slice, right side
  const px = x + 330, py = y + 23;
  cv.circle(px, py, 18, KYIVGOLD);
  cv.poly([[px, py], [px + 18, py - 6], [px + 14, py + 12]], [30, 52, 96]);
  cv.line(px, py, px + 18, py - 6, RED);
  cv.line(px, py, px + 14, py + 12, RED);
  cv.text(px - 82, py + 11, "EUR 1.78T", 1, WHITE);
  cv.text(x + 140, y + 4, "17-18 DEC", 1, WHITE);
}
// Small grid scenes (w x 24 strip)
function miniScene(cv: Canvas, x: number, y: number, w: number, kind: string): void {
  const h = 24;
  cv.rect(x, y, w, h, SKY);
  switch (kind) {
    case "cyber": { // laptop + warning triangle
      cv.rect(x, y, w, h, [228, 232, 236]);
      cv.rect(x + 14, y + 4, 44, 14, [30, 40, 56]);
      cv.rect(x + 17, y + 6, 38, 10, [120, 200, 170]);
      cv.rect(x + 10, y + 18, 52, 3, [90, 100, 110]);
      cv.poly([[x + w - 34, y + 20], [x + w - 24, y + 4], [x + w - 14, y + 20]], GOLD);
      cv.text(x + w - 27, y + 11, "!", 2, INK);
      break;
    }
    case "court": { // gavel + bench
      cv.rect(x, y, w, h, [236, 228, 210]);
      cv.rect(x + 10, y + 16, w - 20, 5, [120, 90, 60]);
      cv.rect(x + 16, y + 6, 22, 6, [90, 60, 40]);
      cv.line(x + 38, y + 9, x + 58, y + 16, [90, 60, 40]);
      cv.rect(x + 56, y + 14, 8, 4, [90, 60, 40]);
      cv.text(x + w - 42, y + 8, "25 YRS", 1, DARKRED);
      break;
    }
    case "mine": { // shaft + helmet lamp
      cv.rect(x, y, w, h, [222, 206, 178]);
      cv.rect(x + 12, y + 2, 30, 20, [60, 48, 38]);
      cv.rect(x + 18, y + 6, 18, 14, [30, 24, 20]);
      cv.ellipse(x + w - 30, y + 12, 14, 8, GOLD);
      cv.rect(x + w - 46, y + 12, 32, 3, GOLD);
      cv.circle(x + w - 30, y + 6, 3, [255, 240, 150]);
      cv.text(x + 48, y + 8, "100 m", 1, INK);
      break;
    }
    case "ballot": { // ballot box + slip
      cv.rect(x, y, w, h, [232, 226, 210]);
      cv.rect(x + 14, y + 10, 40, 12, [40, 90, 140]);
      cv.rect(x + 24, y + 12, 20, 2, [20, 60, 110]);
      cv.poly([[x + 30, y + 2], [x + 40, y + 2], [x + 36, y + 10], [x + 32, y + 10]], WHITE);
      cv.line(x + 32, y + 3, x + 34, y + 8, INK);
      cv.line(x + 38, y + 3, x + 34, y + 8, INK);
      cv.text(x + w - 36, y + 8, "22:00", 1, INK);
      break;
    }
    case "shop": { // shopping bag + tag
      cv.rect(x, y, w, h, [240, 228, 210]);
      cv.poly([[x + 16, y + 8], [x + 44, y + 8], [x + 40, y + 22], [x + 20, y + 22]], RED);
      cv.line(x + 24, y + 8, x + 24, y + 4, INK);
      cv.line(x + 36, y + 8, x + 36, y + 4, INK);
      cv.line(x + 24, y + 4, x + 36, y + 4, INK);
      cv.text(x + w - 78, y + 6, "$12.9B", 2, INK);
      break;
    }
    case "market": { // rising bars
      cv.rect(x, y, w, h, [226, 238, 226]);
      const bars = [6, 10, 8, 14, 18];
      bars.forEach((bh, i) => cv.rect(x + 12 + i * 14, y + 22 - bh, 9, bh, TEAL));
      cv.line(x + 8, y + 20, x + w - 8, y + 4, RED);
      break;
    }
    case "bank": { // columns
      cv.rect(x, y, w, h, [232, 226, 210]);
      cv.poly([[x + 8, y + 6], [x + w - 8, y + 6], [x + Math.round(w / 2), y + 2]], [120, 100, 60]);
      for (let i = 0; i < 4; i++) cv.rect(x + 14 + i * 16, y + 9, 6, 12, [120, 100, 60]);
      cv.rect(x + 8, y + 21, w - 16, 2, [120, 100, 60]);
      break;
    }
    case "oil": { // barrel + flame
      cv.rect(x, y, w, h, [238, 222, 200]);
      cv.rect(x + 14, y + 5, 22, 16, [60, 60, 70]);
      cv.rect(x + 14, y + 10, 22, 2, [110, 110, 115]);
      cv.rect(x + 14, y + 15, 22, 2, [110, 110, 115]);
      cv.poly([[x + 42, y + 2], [x + 38, y + 8], [x + 46, y + 8]], [240, 140, 30]);
      cv.text(x + w - 74, y + 6, "$96.14", 2, INK);
      break;
    }
    case "defence": { // shield + star
      cv.rect(x, y, w, h, [226, 232, 238]);
      cv.poly([[x + 22, y + 3], [x + 42, y + 3], [x + 42, y + 12], [x + 32, y + 21], [x + 22, y + 12]], [40, 70, 120]);
      cv.poly([[x + 32, y + 7], [x + 33, y + 10], [x + 36, y + 10], [x + 34, y + 12], [x + 35, y + 15], [x + 32, y + 13], [x + 29, y + 15], [x + 30, y + 12], [x + 28, y + 10], [x + 31, y + 10]], KYIVGOLD);
      cv.text(x + w - 62, y + 6, "$353B", 2, INK);
      break;
    }
    case "storm": { // cloud + lightning + house
      cv.rect(x, y, w, h, SKY);
      cv.ellipse(x + 26, y + 8, 16, 7, [70, 82, 100]);
      cv.ellipse(x + 16, y + 10, 10, 5, [70, 82, 100]);
      cv.ellipse(x + 37, y + 10, 11, 5, [70, 82, 100]);
      cv.poly([[x + 46, y + 12], [x + 40, y + 20], [x + 46, y + 20], [x + 42, y + 23]], [240, 200, 40]);
      cv.rect(x + w - 34, y + 10, 22, 12, [150, 100, 70]);
      cv.poly([[x + w - 36, y + 10], [x + w - 10, y + 10], [x + w - 23, y + 3]], DARKRED);
      break;
    }
    default:
      cv.rect(x, y, w, h, CREAM2);
  }
}

// ---------- content (verified Friday 27 Nov 2026 stories only) ----------
const NUMBERS: [string, string][] = [
  ["65/130", "NZ COALITION SEATS"],
  ["$96.14", "BRENT CRUDE FRIDAY"],
  ["$12.9B", "BLACK FRIDAY FORECAST"],
  ["25 YRS", "OBADO SENTENCE, KENYA"],
  ["13 DEAD", "BOGOR MINE, DAY 3"],
  ["$353B", "JAPAN 5-YR DEFENCE PLAN"],
];
const GRID: { n: number; head: string; deck: string; src: string; scene: string }[] = [
  { n: 4, head: "UK benefits cyber hit", deck: "Online services offline; payments unaffected.", src: "gov.uk, BBC", scene: "cyber" },
  { n: 5, head: "Obado jailed 25 years", deck: "Ex-Migori governor sentenced for 2018 Sharon Otieno murder.", src: "Capital FM", scene: "court" },
  { n: 6, head: "Bogor mine rescue, day 3", deck: "13 dead, 14 missing as teams work two 100 m shafts.", src: "Basarnas, BBC", scene: "mine" },
  { n: 7, head: "Taiwan election eve", deck: "Campaigning ends 22:00; voting Sat 08:00-16:00.", src: "FTV, Taiwan News", scene: "ballot" },
  { n: 8, head: "Black Friday: $12.9B online", deck: "Adobe forecast; NRF sees $1T+ holiday sales, +4.2%.", src: "Reuters, Adobe", scene: "shop" },
  { n: 9, head: "Nikkei +0.7%, Kospi +2%", deck: "Asia steadies after a bruising month; CSI300 -0.2%.", src: "Reuters", scene: "market" },
  { n: 10, head: "Tokyo CPI hits 16-mo high", deck: "Core inflation 2.9% bolsters case for a BoJ hike.", src: "Reuters", scene: "bank" },
  { n: 11, head: "Brent $96.14, WTI $85.41", deck: "Brent -0.4% on day, +3.9% on week, -18% on month.", src: "Reuters", scene: "oil" },
  { n: 12, head: "Japan eyes $353B defence", deck: "JPY 56.3T five-year plan from fiscal 2027.", src: "Reuters, Asahi", scene: "defence" },
  { n: 13, head: "1M+ still without power", deck: "Storm toll rolls into Friday; 2,200+ flights delayed Thu.", src: "PowerOutage.us", scene: "storm" },
];
const ALSO: string[] = [
  "14. US markets reopen, short session; S&P fut +0.8%, Nasdaq +1% — Reuters",
  "15. CSI300 -0.2%, lowest since June 2025 — Reuters",
  "16. Dollar +1.8% in Nov to 103.8; euro flat $1.0964 — Reuters",
  "17. Fed 25bp Dec hike 99% priced in — Reuters",
  "18. Rupee 92.4450; India Nov inflows $16B — Reuters",
  "19. Japan Tobacco +2% on Imperial bid talk — Reuters",
  "20. ECB: de Cos to be next president — Reuters",
  "21. NZ dollar +0.2% to $0.5482 — Reuters",
  "22. Nvidia unease after S&P rating action — Reuters",
  "23. Maryland water: 2M asked to limit use — USA Today",
  "24. Strobe Talbott dies Thu, 80; obit Fri — NPR",
  "25. Mackenzie ruling: judgment being read; verdict awaited — NTV Kenya",
  "26. Zelensky warns of new mass Russian strike — Al Jazeera",
  "27. Spain campaign ends midnight; votes Sun — BBC",
  "28. Chess rest day; Game 4 Sat 15:00 CET — Chess.com",
  "29. NRF: holiday sales $1T+, +4.2%; 82% manage costs — Reuters",
  "30. Zelensky: Ukraine downs 70% of fastest drones — BBC",
  "31. Macy's balloons re-inflated Fri; parade Sat 8:30 ET — ABC",
];
const TIMELINE: [string, string][] = [
  ["23:30*", "Tokyo CPI: 16-mo high"],
  ["00:30", "BBC: Zelensky interview"],
  ["~01:00", "NZ final count: 65/130"],
  ["01:40", "Brent $96.19"],
  ["08:11", "DWP cyber incident"],
  ["~09:00", "Obado jailed 25 years"],
  ["~09:20", "Mackenzie ruling read"],
  ["14:00", "Taiwan campaign ends"],
  ["14:30", "US markets reopen"],
  ["23:00", "Spain campaign ends"],
];
// world map polygons in a 600x80 box
const CONTINENTS: [number, number][][] = [
  [[30, 12], [110, 6], [150, 10], [170, 22], [150, 36], [120, 48], [90, 58], [55, 52], [28, 34], [22, 20]],
  [[150, 52], [180, 48], [198, 62], [188, 86], [165, 84], [152, 66]],
  [[270, 10], [300, 6], [318, 14], [310, 26], [288, 28], [272, 20]],
  [[272, 34], [315, 30], [340, 42], [330, 66], [305, 76], [282, 58], [270, 44]],
  [[320, 8], [420, 4], [520, 8], [560, 20], [540, 36], [500, 34], [470, 44], [430, 40], [380, 34], [340, 26], [322, 16]],
  [[480, 58], [525, 56], [540, 64], [520, 74], [490, 70]],
];
const PINS: [number, number, number][] = [
  [395, 20, 1], [552, 72, 2], [292, 14, 3], [278, 8, 4], [320, 48, 5],
  [490, 50, 6], [505, 32, 7], [535, 26, 8], [266, 26, 9], [95, 28, 10], [340, 62, 11],
];

function drawPage(): Canvas {
  const W = 1024, H = 1024, MX = 16;
  const cv = new Canvas(W, H, PAPER);
  cv.rect(0, 0, W, 4, INK);
  cv.rect(0, 6, W, 1, INK);
  // masthead
  cv.textCenter(W / 2, 14, "THE WORLD IN ONE DAY", 6, INK);
  cv.textCenter(W / 2, 60, "FRIDAY 27 NOVEMBER 2026", 3, DARKRED);
  cv.textCenter(W / 2, 84, "Zelensky turns on Washington — Luxon one seat short — EU budget collapse", 2, INK);
  cv.hline(MX, W - MX, 102, INK, 2);
  cv.textCenter(W / 2, 108, "31 STORIES · 7 REGIONS · 20+ SOURCES · ALL FIRST REPORTED FRI 27 NOV 2026", 2, INK);
  // numbers strip
  const ny = 130, bw = 160, gap = 6;
  NUMBERS.forEach(([num, label], i) => {
    const x = MX + i * (bw + gap);
    cv.outline(x, ny, bw, 40, INK);
    cv.rect(x, ny, bw, 40, CREAM2);
    cv.textCenter(x + bw / 2, ny + 4, num, 3, RED);
    cv.textCenter(x + bw / 2, ny + 28, label, 1, INK);
  });
  // ---- lead 1 ----
  let y = 178;
  const L1H = 148;
  cv.outline(MX, y, W - 2 * MX, L1H, INK, 2);
  sceneKyiv(cv, MX + 4, y + 4, 330, L1H - 8);
  const tx = MX + 344, tw = W - MX - tx - 10;
  cv.rect(tx, y + 8, cv.textWidth("PUBLISHED 00:30 UTC · BBC", 2) + 14, 20, RED);
  cv.text(tx + 7, y + 11, "PUBLISHED 00:30 UTC · BBC", 2, WHITE);
  badge(cv, 900, y + 8, "CONFIRMED");
  cv.text(tx, y + 34, "Zelensky turns on Washington", 3, INK);
  cv.text(tx, y + 60, "Trump calling Putin 'my friend' is 'strange'", 2, INK);
  cv.block(tx, y + 82, "In a BBC interview published 00:30 UTC, Zelensky says missile delays are costing lives and Washington is not pushing Russia hard enough in peace talks.", tw, 2, INK, 16);
  cv.text(tx, y + 134, "Sources: BBC, AP, The Times · Interview filmed Thu in Kyiv, published Fri 00:30 UTC", 1, GREY);
  // ---- leads 2 & 3 ----
  y = 332;
  const L23H = 132;
  const leadCards = [
    { x: MX, n: 2, scene: sceneBeehive, head: "2. Luxon one seat short — NZ coalition needs a minor party",
      deck: "Final count: Luxon's coalition 65 of 130 seats. He needs the centrist Opportunity Party, which won seven seats, to stay in power. Labour won 36.",
      src: "Reuters", badge: "CONFIRMED" },
    { x: MX + 496, n: 3, scene: sceneEU, head: "3. EU budget summit collapses overnight — no deal",
      deck: "Seven 'frugal' states boycotted the format; Costa's EUR 1.78T compromise was rejected by all sides. Macron: 'not a single euro' of France's farm money may go missing. Next try: 17-18 Dec.",
      src: "Euronews", badge: "CONFIRMED" },
  ];
  for (const lc of leadCards) {
    cv.outline(lc.x, y, 488, L23H, INK, 2);
    lc.scene(cv, lc.x + 4, y + 4, 480, 44);
    const hy = cv.block(lc.x + 10, y + 52, lc.head, 468, 2, INK, 15);
    cv.block(lc.x + 10, hy + 2, lc.deck, 468, 1, INK, 9);
    cv.text(lc.x + 10, y + L23H - 14, "Sources: " + lc.src, 1, GREY);
    badge(cv, lc.x + 400, y + L23H - 15, lc.badge);
  }
  // ---- grid ----
  y = 472;
  cv.text(MX, y, "THE REST OF THE DAY", 2, INK);
  cv.hline(MX + cv.textWidth("THE REST OF THE DAY", 2) + 8, W - MX, y + 6, INK, 1);
  y = 490;
  const GW = 192, GH = 88, GG = 8;
  GRID.forEach((g, i) => {
    const col = i % 5, row = Math.floor(i / 5);
    const gx = MX + col * (GW + GG), gy = y + row * (GH + 4);
    cv.outline(gx, gy, GW, GH, INK);
    miniScene(cv, gx + 1, gy + 1, GW - 2, g.scene);
    cv.rect(gx + 2, gy + 2, 17, 14, RED);
    cv.text(gx + 5, gy + 4, String(g.n), 1, WHITE);
    cv.block(gx + 5, gy + 28, g.head, GW - 10, 2, INK, 15);
    cv.block(gx + 5, gy + 58, g.deck, GW - 10, 1, GREY, 9);
    cv.text(gx + 5, gy + GH - 10, g.src + " · CONFIRMED", 1, INK);
  });
  // ---- map + timeline ----
  y = 686;
  const MH = 116;
  cv.outline(MX, y, 620, MH, INK);
  cv.text(MX + 8, y + 5, "WHERE IT HAPPENED — PINS 1-11", 2, INK);
  const mapX = MX + 8, mapY = y + 24;
  cv.rect(mapX, mapY, 604, 80, [216, 228, 236]);
  for (const poly of CONTINENTS) {
    const pts = poly.map(([px, py]) => [mapX + px, mapY + py] as [number, number]);
    cv.poly(pts, [196, 178, 138]);
  }
  for (const [px, py, n] of PINS) {
    const cx = mapX + px, cy = mapY + py;
    const r = n < 10 ? 7 : 8;
    cv.circle(cx, cy, r + 1, WHITE);
    cv.circle(cx, cy, r, RED);
    const s = String(n);
    cv.text(cx - cv.textWidth(s, 1) / 2, cy - 3, s, 1, WHITE);
  }
  cv.text(MX + 8, y + MH - 11, "1 Kyiv 2 Wellington 3 Brussels 4 London 5 Nairobi 6 Bogor 7 Taipei 8 Tokyo 9 Madrid 10 NY 11 Mombasa", 1, GREY);
  // timeline
  const tx0 = MX + 628;
  cv.outline(tx0, y, W - MX - tx0, MH, INK);
  cv.text(tx0 + 8, y + 5, "THE DAY IN UTC", 2, INK);
  const colW = 172;
  TIMELINE.forEach(([t, ev], i) => {
    const col = Math.floor(i / 5), row = i % 5;
    const ex = tx0 + 8 + col * (colW + 6), ey = y + 24 + row * 18;
    cv.text(ex, ey, t, 1, RED);
    cv.block(ex + 44, ey, ev, colW - 44, 1, INK, 9);
  });
  // ---- ALSO ----
  y = 810;
  cv.text(MX, y, "ALSO ON FRIDAY", 2, INK);
  cv.hline(MX + cv.textWidth("ALSO ON FRIDAY", 2) + 8, W - MX, y + 6, INK, 1);
  y = 828;
  ALSO.forEach((item, i) => {
    const col = Math.floor(i / 9), row = i % 9;
    cv.text(MX + col * 500, y + row * 10, item, 1, INK);
  });
  // ---- date check ----
  y = 920;
  cv.rect(MX, y, W - 2 * MX, 1, RED);
  cv.text(MX, y + 5, "DATE CHECK — LEFT OUT ON PURPOSE", 2, RED);
  cv.block(MX, y + 24, "LEFT OUT: Kuwait drone strike (26 Nov) · UK migration 77,000 (26 Nov) · Ibiza tanker (26 Nov) · Bangkok blast (26 Nov) · Gaza strikes (26 Nov) · Trump GDP probe (26 Nov) · N. Korea aid halt (26 Nov) · Blysk laser (25 Nov) · Hokkaido missiles (25 Nov) · birthright ruling (25 Nov) · Sinner out (26 Nov) · Ramaphosa (25 Nov) · Ofgem +26% (25 Nov) · Depardieu (26 Nov) · DRC Ebola 12,021 (26 Nov) · BoK hike (26 Nov) · MoD reservists (26 Nov)", W - 2 * MX, 1, INK, 10);
  // ---- tomorrow box ----
  y = 978;
  cv.outline(MX, y, W - 2 * MX, 20, INK);
  cv.rect(MX, y, W - 2 * MX, 20, CREAM2);
  cv.text(MX + 8, y + 6, "TOMORROW:", 2, RED);
  cv.text(MX + 8 + cv.textWidth("TOMORROW: ", 2), y + 6, "Macy's 100th parade Sat 8:30 ET · Spain votes Sun · Taiwan votes Sat 08:00-16:00 · chess Game 4 Sat 15:00 CET", 1, INK);
  // ---- footer ----
  cv.text(MX, 1002, "HOW SURE: OFFICIAL = government · CONFIRMED = wire or two sources · REPORTED = one outlet · CLAIM = one side.", 1, GREY);
  cv.text(MX, 1013, "Sources: Reuters, BBC, AP, gov.uk, Capital FM, Basarnas, FTV, Al Jazeera, NPR, Euronews, Chess.com. Scenes drawn, not photos.", 1, GREY);
  return cv;
}

function main(): void {
  const outDir = process.env.MAKEFUN_OUTPUT_DIR || "out";
  fs.mkdirSync(outDir, { recursive: true });
  const cv = drawPage();
  const png = encodePNG(cv.w, cv.h, cv.buf);
  fs.writeFileSync(path.join(outDir, "entry.png"), png);
}
main();
