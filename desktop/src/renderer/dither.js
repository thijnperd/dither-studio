/* dither.js - the DOM-free dithering core.
 *
 * Runs in the browser as `DitherLib` and in Node via `module.exports`, so the
 * rules can be tested with `node test.js`.
 *
 * Pipeline: RGBA source -> adjustments -> pixel-size downscale -> dither
 *        -> glitch stack -> glow -> NEAREST upscale -> RGBA result
 *
 * Determinism is a contract: every random decision flows through
 * makeRng(seed), and the generated masks use fixed internal seeds, so the
 * same settings always produce the same pixels.
 *
 * Dithering rules (mono path), with `v` the luma after the threshold bias:
 *   ordered / noise / blue-noise:  white when  v > mask        (mask 0..255)
 *   threshold:                     white when  v > 128
 *   error diffusion:               quantize to 0 / 255 at 128, diffuse the error
 *
 * Palette path: snap each pixel to the nearest palette colour by squared RGB
 * distance (through a 32³ quantised lookup table so a slider drag stays
 * responsive), then either jitter the pixel by the mask before snapping
 * (ordered/stochastic) or diffuse the RGB error (error-diffusion kernels).
 * The distance metric matches the space the error travels in: that is what
 * makes a flat patch dither to its own average instead of collapsing to the
 * single nearest colour.
 */

(function (global) {
  'use strict';

  // ---- seeded randomness ----

  // mulberry32: small, fast, and reproducible from a 32-bit seed.
  function makeRng(seed) {
    let s = (seed >>> 0) || 1;
    return function () {
      s = (s + 0x6d2b79f5) >>> 0;
      return randomValue(s);
    };
  }

  function randomValue(s) {
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  // Deterministic integer hash, used for per-tile blue-noise offsets.
  function hash32(x) {
    x = (x ^ 61) ^ (x >>> 16);
    x = x + (x << 3);
    x = x ^ (x >>> 4);
    x = Math.imul(x, 0x27d4eb2d);
    x = x ^ (x >>> 15);
    return x >>> 0;
  }

  // ---- colour ----

  function luma(r, g, b) {
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  function clamp255(v) {
    return v < 0 ? 0 : v > 255 ? 255 : v;
  }

  function clamp01(v) {
    return v < 0 ? 0 : v > 1 ? 1 : v;
  }

  // sRGB -> linear-light lookup for blends that should add light (the glow).
  // 256 entries, built once.
  const SRGB_TO_LINEAR = (function () {
    const t = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const c = i / 255;
      t[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
    return t;
  })();

  function linearToSrgb255(v) {
    const c = v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    return clamp255(Math.round(c * 255));
  }

  // A quantised lookup for soft-light fields, where a per-channel pow()
  // on every output pixel costs more than the field itself. 12 bits is far
  // finer than an 8-bit proof can show.
  const LINEAR_TO_SRGB = (function () {
    const t = new Uint8Array(4097);
    for (let i = 0; i <= 4096; i++) t[i] = linearToSrgb255(i / 4096);
    return t;
  })();

  // ---- procedural masks ----

  // Stable hash of a pixel coordinate and the user seed, in 0..1.
  function hash01(x, y, seed) {
    return hash32(Math.imul(x + 0x9e37, 0x85ebca6b) ^ Math.imul(y + 0x27d4, 0xc2b2ae35) ^ (seed >>> 0)) / 4294967296;
  }

  // Tileable value noise: smooth blobs instead of isolated speckles.
  function valueNoise(x, y, seed, cell) {
    const gx = x / cell, gy = y / cell;
    const x0 = Math.floor(gx), y0 = Math.floor(gy);
    const fx = gx - x0, fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = hash01(x0, y0, seed), b = hash01(x0 + 1, y0, seed);
    const c = hash01(x0, y0 + 1, seed), d = hash01(x0 + 1, y0 + 1, seed);
    const top = a + (b - a) * sx, bot = c + (d - c) * sx;
    return (top + (bot - top) * sy) * 255;
  }

  // Interleaved gradient noise (Jimenez 2013): cheap film-grain masks.
  function ignValue(x, y) {
    const v = 0.06711056 * x + 0.00583715 * y;
    const f = v - Math.floor(v);
    const g = 52.9829189 * f;
    return (g - Math.floor(g)) * 255;
  }

  // R2 low-discrepancy sequence (Roberts 2018): even coverage, no tiling.
  function r2Value(x, y) {
    const v = 0.7548776662466927 * x + 0.5698402909980532 * y;
    return (v - Math.floor(v)) * 255;
  }

  // Two diagonal ramps read together as crosshatch shading.
  function crosshatchValue(x, y) {
    const a = ((x + y) & 7) * 32;
    const b = ((x - y) & 7) * 32;
    return (a + b) * 0.5;
  }

  // ---- ordered-dither matrices ----

  // Bayer ranks via the recursive construction; values are 0..n²-1.
  function bayerRanks(n) {
    let m = [[0]];
    let size = 1;
    while (size < n) {
      const next = [];
      for (let y = 0; y < size * 2; y++) next.push(new Array(size * 2));
      for (let y = 0; y < size; y++) {
        for (let x = 0; x < size; x++) {
          const v = m[y][x] * 4;
          next[y][x] = v;
          next[y][x + size] = v + 2;
          next[y + size][x] = v + 3;
          next[y + size][x + size] = v + 1;
        }
      }
      m = next;
      size *= 2;
    }
    const out = new Uint16Array(n * n);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) out[y * n + x] = m[y][x];
    }
    return out;
  }

  // Classic clustered-dot and halftone 4×4 rank matrices.
  const CLUSTER_DOT_RANKS = [12, 5, 6, 13, 4, 0, 1, 7, 11, 3, 2, 8, 15, 10, 9, 14];
  const HALFTONE_RANKS = [7, 13, 11, 4, 12, 16, 14, 8, 10, 15, 6, 2, 5, 9, 3, 1];

  // Ranks map onto (0, 255) with half-step midpoints, so the extremes never
  // quite reach 0 or 255: pure black and pure white dither without stray
  // speckles at either end.
  function normalizeRanks(ranks) {
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < ranks.length; i++) {
      if (ranks[i] < min) min = ranks[i];
      if (ranks[i] > max) max = ranks[i];
    }
    const span = max - min + 1;
    const out = new Float32Array(ranks.length);
    for (let i = 0; i < ranks.length; i++) out[i] = (ranks[i] - min + 0.5) * (255 / span);
    return out;
  }

  // ---- void-and-cluster (Ulichney) ----

  // Returns a size×size permutation of 0..size²-1: the classic ordered mask.
  function voidAndCluster(size, seed) {
    const n = size * size;
    const rng = makeRng(seed);
    const sigma = Math.max(1.1, size / 6);
    const radius = Math.max(1, Math.ceil(sigma * 2));
    const taps = [];
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        taps.push([dy, dx, Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma))]);
      }
    }
    const energy = new Float32Array(n);

    function addAt(index, sign) {
      const y0 = (index / size) | 0, x0 = index % size;
      for (let t = 0; t < taps.length; t++) {
        const tap = taps[t];
        const y = (((y0 + tap[0]) % size) + size) % size;
        const x = (((x0 + tap[1]) % size) + size) % size;
        energy[y * size + x] += sign * tap[2];
      }
    }

    const binary = new Uint8Array(n);
    let ones = 0;
    for (let i = 0; i < n; i++) {
      if (rng() < 0.5) { binary[i] = 1; ones++; addAt(i, 1); }
    }

    function tightestCluster() {
      let best = -1;
      for (let i = 0; i < n; i++) {
        if (binary[i] && (best < 0 || energy[i] > energy[best])) best = i;
      }
      return best;
    }
    function largestVoid() {
      let best = -1;
      for (let i = 0; i < n; i++) {
        if (!binary[i] && (best < 0 || energy[i] < energy[best])) best = i;
      }
      return best;
    }

    // Relax: repeatedly move the tightest cluster into the largest void.
    for (let iter = 0; iter < n * 8; iter++) {
      const hi = tightestCluster();
      const lo = largestVoid();
      if (hi < 0 || lo < 0 || energy[hi] <= energy[lo]) break;
      binary[hi] = 0; addAt(hi, -1);
      binary[lo] = 1; addAt(lo, 1);
    }

    const ranks = new Uint16Array(n);
    // Phase 1: remove tightest clusters, ranking downward.
    const relaxed = binary.slice();
    for (let r = ones - 1; r >= 0; r--) {
      const hi = tightestCluster();
      ranks[hi] = r;
      binary[hi] = 0; addAt(hi, -1);
    }
    // Phase 2: from the relaxed pattern, fill largest voids, ranking upward.
    binary.set(relaxed);
    energy.fill(0);
    for (let i = 0; i < n; i++) if (binary[i]) addAt(i, 1);
    for (let r = ones; r < n; r++) {
      const lo = largestVoid();
      ranks[lo] = r;
      binary[lo] = 1; addAt(lo, 1);
    }
    return ranks;
  }

  const VOID_CLUSTER_SEED = 0xd17e5;  // fixed: masks are stable, the seed is for user noise
  let voidClusterCache = null;
  function voidCluster8() {
    if (!voidClusterCache) voidClusterCache = voidAndCluster(8, VOID_CLUSTER_SEED);
    return voidClusterCache;
  }

  // Two masks: a 16×16 that builds in a few milliseconds (the default), and
  // the 64×64 (no visible tiling), generated lazily on first use.
  const BLUE_NOISE_SEED = 0x51e2d7;
  const BLUE_NOISE_CACHE = new Map();
  function blueNoiseRanks(size) {
    const s = size || 16;
    if (!BLUE_NOISE_CACHE.has(s)) {
      BLUE_NOISE_CACHE.set(s, voidAndCluster(s, BLUE_NOISE_SEED ^ (s * 0x9e3779b1)));
    }
    return BLUE_NOISE_CACHE.get(s);
  }

  // A tiled blue-noise threshold value: the mask, rotated and offset per tile
  // from the user seed so the tiling is not obvious.
  function blueNoiseValue(x, y, seed, size) {
    const s = Math.max(8, Math.min(64, Math.round(size || 16)));
    const mask = blueNoiseRanks(s);
    const tx = Math.floor(x / s), ty = Math.floor(y / s);
    const h = hash32(Math.imul(tx + 1, 0x9e3779b1) ^ Math.imul(ty + 1, 0x85ebca6b) ^ (seed >>> 0));
    const ox = h & (s - 1);
    const oy = (h >>> 4) & (s - 1);
    const rot = (h >>> 8) & 3;
    let lx = x & (s - 1), ly = y & (s - 1);
    if (rot === 1) { const t = lx; lx = s - 1 - ly; ly = t; }
    else if (rot === 2) { lx = s - 1 - lx; ly = s - 1 - ly; }
    else if (rot === 3) { const t = lx; lx = ly; ly = s - 1 - t; }
    return mask[((ly + oy) & (s - 1)) * s + ((lx + ox) & (s - 1))] * (255 / (s * s - 1));
  }

  // ---- generated screens ----

  // Order the cells of a size×size tile by a key and hand back the ranks.
  function rankedTile(size, keyFn) {
    const cells = [];
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) cells.push([keyFn(x, y), y, x]);
    }
    cells.sort(function (a, b) { return a[0] - b[0] || a[1] - b[1] || a[2] - b[2]; });
    const ranks = new Uint16Array(size * size);
    for (let r = 0; r < cells.length; r++) ranks[cells[r][1] * size + cells[r][2]] = r;
    return ranks;
  }

  // Clustered dot: cells fill outward from the tile centre, so dots grow as
  // round blobs; a tiny angular term breaks radius ties.
  function clusteredDotRanks(size) {
    const c = (size - 1) / 2;
    return rankedTile(size, function (x, y) {
      const dx = x - c, dy = y - c;
      return Math.sqrt(dx * dx + dy * dy) + (0.35 * Math.atan2(dy, dx)) / (Math.PI * 2);
    });
  }

  // Rotated spirals: a halftone screen with its own angle at any tile size.
  function spiralRanks(size, turns) {
    const c = (size - 1) / 2;
    const t = turns === undefined ? 1 : turns;
    return rankedTile(size, function (x, y) {
      const dx = x - c, dy = y - c;
      const r = Math.sqrt(dx * dx + dy * dy);
      const a = Math.atan2(dy, dx) / (Math.PI * 2) + 0.5;
      return r + a * t;
    });
  }

  // Line screens: whole lines thicken in step, so the screen reads as ruled paper.
  function lineRanks(size, vertical) {
    return rankedTile(size, function (x, y) {
      const along = vertical ? y : x;
      const across = vertical ? x : y;
      return (across % size) * size + along;
    });
  }

  function diagonalRanks(size) {
    return rankedTile(size, function (x, y) { return ((x + y) % size) * size + x; });
  }

  // Checkerboard: two ranks only, the coarsest screen there is.
  function checksRanks(size) {
    return rankedTile(size, function (x, y) { return ((x + y) & 1) * size * size + (y * size + x); });
  }

  const MATRIX_CACHE = new Map();
  function matrixFor(id) {
    if (MATRIX_CACHE.has(id)) return MATRIX_CACHE.get(id);
    let mat;
    if (id === 'bayer2') mat = normalizeRanks(bayerRanks(2));
    else if (id === 'bayer4') mat = normalizeRanks(bayerRanks(4));
    else if (id === 'bayer8') mat = normalizeRanks(bayerRanks(8));
    else if (id === 'bayer16') mat = normalizeRanks(bayerRanks(16));
    else if (id === 'clustered-dot') mat = normalizeRanks(CLUSTER_DOT_RANKS);
    else if (id === 'clustered-dot-8') mat = normalizeRanks(clusteredDotRanks(8));
    else if (id === 'halftone') mat = normalizeRanks(HALFTONE_RANKS);
    else if (id === 'halftone-8') mat = normalizeRanks(spiralRanks(8, 1));
    else if (id === 'halftone-16') mat = normalizeRanks(spiralRanks(16, 2.5));
    else if (id === 'spiral8') mat = normalizeRanks(spiralRanks(8, 4));
    else if (id === 'line-h2') mat = normalizeRanks(lineRanks(2, false));
    else if (id === 'line-v2') mat = normalizeRanks(lineRanks(2, true));
    else if (id === 'line-h4') mat = normalizeRanks(lineRanks(4, false));
    else if (id === 'line-v4') mat = normalizeRanks(lineRanks(4, true));
    else if (id === 'diagonal4') mat = normalizeRanks(diagonalRanks(4));
    else if (id === 'diagonal8') mat = normalizeRanks(diagonalRanks(8));
    else if (id === 'checks') mat = normalizeRanks(checksRanks(4));
    else if (id === 'void-cluster') mat = normalizeRanks(voidCluster8());
    else mat = normalizeRanks(bayerRanks(4));
    MATRIX_CACHE.set(id, mat);
    return mat;
  }

  // ---- palettes ----

  // Values are the hardware / product palettes they name; B&W is the mono path.
  const PALETTES = [
    { id: 'bw', name: 'B&W (1-bit)', colors: [[0, 0, 0], [255, 255, 255]] },
    { id: 'gameboy', name: 'Game Boy', colors: [[15, 56, 15], [48, 98, 48], [139, 172, 15], [155, 188, 15]] },
    { id: 'gameboy-pocket', name: 'Game Boy Pocket', colors: [[0, 0, 0], [85, 85, 85], [170, 170, 170], [255, 255, 255]] },
    { id: 'c64', name: 'Commodore 64', colors: [
      [0, 0, 0], [255, 255, 255], [136, 0, 0], [170, 255, 238], [204, 68, 204], [0, 204, 85], [0, 0, 170], [238, 238, 119],
      [221, 136, 85], [102, 68, 0], [255, 119, 119], [51, 51, 51], [119, 119, 119], [170, 255, 102], [0, 136, 255], [187, 187, 187],
    ] },
    { id: 'nes', name: 'NES', colors: [
      [0, 0, 0], [252, 252, 252], [248, 0, 0], [188, 188, 188], [0, 120, 248], [0, 88, 248], [248, 120, 88], [0, 248, 152],
      [248, 56, 0], [168, 0, 32], [252, 160, 68], [152, 150, 152], [248, 184, 0], [104, 136, 252], [184, 248, 24], [236, 238, 236],
    ] },
    { id: 'zx-spectrum', name: 'ZX Spectrum', colors: [
      [0, 0, 0], [0, 0, 215], [215, 0, 0], [215, 0, 215], [0, 215, 0], [0, 215, 215], [215, 215, 0], [215, 215, 215],
      [0, 0, 255], [255, 0, 0], [255, 0, 255], [0, 255, 0], [0, 255, 255], [255, 255, 0], [255, 255, 255],
    ] },
    { id: 'cga', name: 'CGA Mode 4', colors: [[0, 0, 0], [85, 255, 255], [255, 85, 255], [255, 255, 255]] },
    { id: 'macintosh', name: 'Macintosh II', colors: [
      [255, 255, 255], [255, 255, 0], [255, 102, 0], [221, 0, 0], [255, 0, 153], [51, 0, 153], [0, 0, 204], [0, 153, 255],
      [0, 170, 0], [0, 102, 0], [102, 51, 0], [153, 102, 51], [187, 187, 187], [136, 136, 136], [68, 68, 68], [0, 0, 0],
    ] },
    { id: 'teletext', name: 'Teletext', colors: [
      [0, 0, 0], [255, 0, 0], [0, 255, 0], [255, 255, 0], [0, 0, 255], [255, 0, 255], [0, 255, 255], [255, 255, 255],
    ] },
    { id: 'pico8', name: 'PICO-8', colors: [
      [0, 0, 0], [29, 43, 83], [126, 37, 83], [0, 135, 81], [171, 82, 54], [95, 87, 79], [194, 195, 199], [255, 241, 232],
      [255, 0, 77], [255, 163, 0], [255, 236, 39], [0, 228, 54], [41, 173, 255], [131, 118, 156], [255, 119, 168], [255, 204, 170],
    ] },
    // Three artist palettes, with the Lospec sources recorded in SOURCES.md.
    { id: 'sweetie-16', name: 'Sweetie 16', colors: [
      [26, 28, 44], [93, 39, 93], [177, 62, 83], [239, 125, 87], [255, 205, 117], [167, 240, 112], [56, 183, 100], [37, 113, 121],
      [41, 54, 111], [59, 93, 201], [65, 166, 246], [115, 239, 247], [244, 244, 244], [148, 176, 194], [86, 108, 134], [51, 60, 87],
    ] },
    { id: 'endesga-16', name: 'Endesga 16', colors: [
      [228, 166, 114], [184, 111, 80], [116, 63, 57], [63, 40, 50], [158, 40, 53], [229, 59, 68], [251, 146, 43], [255, 231, 98],
      [99, 198, 77], [50, 115, 69], [25, 61, 63], [79, 103, 129], [175, 191, 210], [255, 255, 255], [44, 232, 244], [4, 132, 209],
    ] },
    { id: 'nord', name: 'Nord', colors: [
      [46, 52, 64], [59, 66, 82], [67, 76, 94], [76, 86, 106], [216, 222, 233], [229, 233, 240], [236, 239, 244], [143, 188, 187],
      [136, 192, 208], [129, 161, 193], [94, 129, 172], [191, 97, 106], [208, 135, 112], [235, 203, 139], [163, 190, 140], [180, 142, 173],
    ] },
    { id: 'gruvbox', name: 'Gruvbox', colors: [
      [40, 40, 40], [60, 56, 54], [80, 73, 69], [102, 92, 84], [189, 174, 147], [213, 196, 161], [235, 219, 178], [251, 241, 199],
      [204, 36, 29], [177, 98, 134], [152, 151, 26], [215, 153, 33], [69, 133, 136], [104, 157, 106], [214, 93, 14], [184, 187, 38],
    ] },
    { id: 'apple2', name: 'Apple II (6)', colors: [
      [0, 0, 0], [255, 255, 255], [20, 245, 60], [255, 68, 253], [255, 106, 60], [20, 207, 253],
    ] },
    { id: 'msx', name: 'MSX (TMS9918)', colors: [
      [0, 0, 0], [33, 200, 66], [94, 220, 120], [84, 85, 237], [125, 118, 252], [212, 82, 77], [66, 235, 245], [252, 85, 84],
      [255, 121, 120], [212, 193, 84], [230, 206, 128], [33, 176, 59], [201, 91, 186], [204, 204, 204], [255, 255, 255],
    ] },
    { id: 'ega', name: 'EGA / VGA 16', colors: [
      [0, 0, 0], [0, 0, 170], [0, 170, 0], [0, 170, 170], [170, 0, 0], [170, 0, 170], [170, 85, 0], [170, 170, 170],
      [85, 85, 85], [85, 85, 255], [85, 255, 85], [85, 255, 255], [255, 85, 85], [255, 85, 255], [255, 255, 85], [255, 255, 255],
    ] },
    { id: 'virtualboy', name: 'Virtual Boy (4 red)', colors: [[0, 0, 0], [85, 0, 0], [170, 0, 0], [255, 0, 0]] },
    { id: 'gray-4', name: 'Grayscale 4 (2-bit)', colors: [[0, 0, 0], [85, 85, 85], [170, 170, 170], [255, 255, 255]] },
    { id: 'gray-8', name: 'Grayscale 8 (3-bit)', colors: [
      [0, 0, 0], [36, 36, 36], [73, 73, 73], [109, 109, 109], [146, 146, 146], [182, 182, 182], [219, 219, 219], [255, 255, 255],
    ] },
    { id: 'gray-16', name: 'Grayscale 16 (4-bit)', colors: (function () {
      const out = [];
      for (let i = 0; i < 16; i++) {
        const v = Math.round((i * 255) / 15);
        out.push([v, v, v]);
      }
      return out;
    })() },
    { id: 'amber', name: 'Amber CRT ink', colors: [[26, 12, 0], [255, 176, 0]] },
    { id: 'sepia', name: 'Sepia ink', colors: [[43, 32, 24], [245, 222, 179]] },
    { id: 'cyan-ink', name: 'Cyan ink', colors: [[2, 26, 45], [120, 230, 255]] },
    { id: 'blueprint', name: 'Blueprint ink', colors: [[8, 24, 64], [214, 236, 255]] },
    { id: 'matrix', name: 'Matrix green ink', colors: [[3, 16, 6], [132, 255, 150]] },
    { id: 'ice', name: 'Ice ink', colors: [[6, 12, 34], [216, 240, 255]] },
    // Three six- and twelve-ink sets from Studio AAA's Dither Boy Cyberpunk
    // palette pack; the RGB values are the downloaded data, recorded in
    // SOURCES.md. Breach is the set its Dreamy Cyberpunk recipes use.
    { id: 'cyberpunk-breach', name: 'Cyberpunk Breach', colors: [
      [10, 12, 18], [42, 48, 56], [78, 84, 92], [255, 26, 40], [255, 104, 24], [242, 238, 222],
    ] },
    { id: 'cyberpunk-acid', name: 'Cyberpunk Acid', colors: [
      [10, 4, 8], [24, 6, 10], [42, 8, 16], [62, 10, 20], [26, 14, 24], [90, 16, 24],
      [122, 20, 34], [160, 32, 56], [200, 40, 80], [184, 138, 24], [24, 184, 154], [244, 220, 216],
    ] },
    { id: 'cyberpunk-holo', name: 'Cyberpunk Holo', colors: [
      [1, 2, 3], [2, 2, 43], [11, 27, 28], [10, 52, 49], [26, 66, 92], [52, 99, 108],
      [83, 140, 139], [108, 163, 155], [131, 181, 170], [155, 186, 147], [248, 0, 0], [153, 198, 187],
    ] },
  ];

  const PALETTE_BY_ID = new Map(PALETTES.map(function (p) { return [p.id, p]; }));

  // 32³ nearest-colour lookup per palette: the table is indexed by a 5-bit
  // RGB bucket and holds the nearest palette entry for that bucket's centre.
  const LUT_CACHE = new Map();
  function paletteLut(id) {
    if (LUT_CACHE.has(id)) return LUT_CACHE.get(id);
    const palette = PALETTE_BY_ID.get(id) || PALETTE_BY_ID.get('bw');
    const colors = palette.colors;
    const lut = new Uint8Array(32768);
    for (let r = 0; r < 32; r++) {
      for (let g = 0; g < 32; g++) {
        for (let b = 0; b < 32; b++) {
          const cr = r * 8 + 4, cg = g * 8 + 4, cb = b * 8 + 4;
          let best = 0, bestD = Infinity;
          for (let i = 0; i < colors.length; i++) {
            const dr = cr - colors[i][0], dg = cg - colors[i][1], db = cb - colors[i][2];
            const d = dr * dr + dg * dg + db * db;
            if (d < bestD) { bestD = d; best = i; }
          }
          lut[(r << 10) | (g << 5) | b] = best;
        }
      }
    }
    LUT_CACHE.set(id, lut);
    return lut;
  }

  function snapIndex(lut, r, g, b) {
    const q = (clamp255(r) >> 3) << 10 | (clamp255(g) >> 3) << 5 | (clamp255(b) >> 3);
    return lut[q];
  }

  // ---- adjustments ----

  // f is an interleaved Float32 RGB buffer, w*h*3 values in 0..255.
  function applyAdjustments(f, w, h, rawAdj) {
    const n = w * h * 3;
    const adj = rawAdj || {};
    const brightness = adj.brightness === undefined ? 1 : adj.brightness;
    const contrast = adj.contrast === undefined ? 1 : adj.contrast;
    const saturation = adj.saturation === undefined ? 1 : adj.saturation;
    const hue = adj.hue || 0;
    const black = adj.black === undefined ? 0 : adj.black;
    const white = adj.white === undefined ? 255 : adj.white;
    const gamma = adj.gamma === undefined ? 1 : adj.gamma;
    // Input levels first, then gamma: both are input-side, so a render with
    // the defaults is untouched by them.
    if (black > 0 || white < 255) {
      const span = Math.max(1, white - black);
      for (let i = 0; i < n; i++) f[i] = ((f[i] - black) / span) * 255;
    }
    if (gamma !== 1) {
      const inv = 1 / gamma;
      for (let i = 0; i < n; i++) f[i] = 255 * Math.pow(clamp255(f[i]) / 255, inv);
    }
    if (brightness !== 1) {
      for (let i = 0; i < n; i++) f[i] *= brightness;
    }
    if (contrast !== 1) {
      const k = contrast;
      for (let i = 0; i < n; i++) f[i] = (f[i] - 128) * k + 128;
    }
    if (saturation !== 1) {
      const s = saturation;
      for (let i = 0; i < n; i += 3) {
        const y = luma(f[i], f[i + 1], f[i + 2]);
        f[i] = y + (f[i] - y) * s;
        f[i + 1] = y + (f[i + 1] - y) * s;
        f[i + 2] = y + (f[i + 2] - y) * s;
      }
    }
    if (hue) {
      const a = (hue * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a);
      const m00 = 0.213 + c * 0.787 - s * 0.213, m01 = 0.715 - c * 0.715 - s * 0.715, m02 = 0.072 - c * 0.072 + s * 0.928;
      const m10 = 0.213 - c * 0.213 + s * 0.143, m11 = 0.715 + c * 0.285 + s * 0.140, m12 = 0.072 - c * 0.072 - s * 0.283;
      const m20 = 0.213 - c * 0.213 - s * 0.787, m21 = 0.715 - c * 0.715 + s * 0.715, m22 = 0.072 + c * 0.928 + s * 0.072;
      for (let i = 0; i < n; i += 3) {
        const r = f[i], g = f[i + 1], b = f[i + 2];
        f[i] = m00 * r + m01 * g + m02 * b;
        f[i + 1] = m10 * r + m11 * g + m12 * b;
        f[i + 2] = m20 * r + m21 * g + m22 * b;
      }
    }
    if (adj.blur > 0) {
      const radius = Math.max(1, Math.round(adj.blur));
      boxBlurRGB(f, w, h, radius);
      boxBlurRGB(f, w, h, radius);
    }
    if (adj.sharpen > 0) {
      const blurred = f.slice();
      boxBlurRGB(blurred, w, h, 1);
      const k = adj.sharpen;
      for (let i = 0; i < n; i++) f[i] += k * (f[i] - blurred[i]);
    }
    if (adj.denoise) median3RGB(f, w, h);      for (let i = 0; i < n; i++) f[i] = clamp255(f[i]);
    return f;
  }

  // ---- tone maps (duotone grades) ----

  // A tone map sends black to one ink and white to the other, so a 1-bit
  // dither stays exactly two inks.
  const TONE_MAPS = [
    { id: 'none', name: 'None' },
    { id: 'gray', name: 'Grayscale', ink: [0, 0, 0], paper: [255, 255, 255] },
    { id: 'sepia', name: 'Sepia', ink: [43, 32, 24], paper: [245, 222, 179] },
    { id: 'blueprint', name: 'Blueprint', ink: [8, 24, 64], paper: [214, 236, 255] },
    { id: 'cyanotype', name: 'Cyanotype', ink: [3, 32, 52], paper: [163, 224, 236] },
    { id: 'amber', name: 'Amber CRT', ink: [26, 12, 0], paper: [255, 176, 0] },
    { id: 'rose', name: 'Rose', ink: [40, 4, 20], paper: [255, 214, 224] },
    { id: 'forest', name: 'Forest', ink: [10, 28, 14], paper: [214, 240, 200] },
    { id: 'thermal', name: 'Thermal', ink: [12, 0, 40], paper: [255, 240, 120] },
    { id: 'gold', name: 'Gold leaf', ink: [36, 22, 0], paper: [255, 226, 140] },
    { id: 'selenium', name: 'Selenium', ink: [16, 20, 24], paper: [234, 238, 240] },
    { id: 'oxide', name: 'Oxide', ink: [40, 18, 10], paper: [238, 210, 180] },
    { id: 'custom', name: 'Custom (ink → paper)' },
  ];
  const TONE_MAP_BY_ID = new Map(TONE_MAPS.map(function (m) { return [m.id, m]; }));

  // Interleaved Float32 RGB in 0..255, mapped in place by luma.
  function applyToneMap(f, w, h, settings) {
    const map = TONE_MAP_BY_ID.get(settings.toneMap);
    if (!map || map.id === 'none') return f;
    const ink = map.id === 'custom' ? settings.toneInk : map.ink;
    const paper = map.id === 'custom' ? settings.tonePaper : map.paper;
    const dr = paper[0] - ink[0], dg = paper[1] - ink[1], db = paper[2] - ink[2];
    const n = w * h;
    for (let i = 0; i < n; i++) {
      const p = i * 3;
      const t = clamp255(luma(f[p], f[p + 1], f[p + 2])) / 255;
      f[p] = ink[0] + dr * t;
      f[p + 1] = ink[1] + dg * t;
      f[p + 2] = ink[2] + db * t;
    }
    return f;
  }

  // Separable box blur, in place, on an interleaved Float32 RGB buffer.
  function boxBlurRGB(f, w, h, radius) {
    const n = w * h * 3;
    const tmp = new Float32Array(n);
    const win = radius * 2 + 1;
    for (let y = 0; y < h; y++) {
      const row = y * w * 3;
      let r = 0, g = 0, b = 0;
      for (let k = -radius; k <= radius; k++) {
        const x = clampInt(k, 0, w - 1) * 3 + row;
        r += f[x]; g += f[x + 1]; b += f[x + 2];
      }
      for (let x = 0; x < w; x++) {
        const o = row + x * 3;
        tmp[o] = r / win; tmp[o + 1] = g / win; tmp[o + 2] = b / win;
        const out = clampInt(x - radius, 0, w - 1) * 3 + row;
        const add = clampInt(x + radius + 1, 0, w - 1) * 3 + row;
        r += f[add] - f[out];
        g += f[add + 1] - f[out + 1];
        b += f[add + 2] - f[out + 2];
      }
    }
    for (let x = 0; x < w; x++) {
      let r = 0, g = 0, b = 0;
      for (let k = -radius; k <= radius; k++) {
        const o = clampInt(k, 0, h - 1) * w * 3 + x * 3;
        r += tmp[o]; g += tmp[o + 1]; b += tmp[o + 2];
      }
      for (let y = 0; y < h; y++) {
        const o = y * w * 3 + x * 3;
        f[o] = r / win; f[o + 1] = g / win; f[o + 2] = b / win;
        const out = clampInt(y - radius, 0, h - 1) * w * 3 + x * 3;
        const add = clampInt(y + radius + 1, 0, h - 1) * w * 3 + x * 3;
        r += tmp[add] - tmp[out];
        g += tmp[add + 1] - tmp[out + 1];
        b += tmp[add + 2] - tmp[out + 2];
      }
    }
  }

  // The same separable box blur over one channel. The crepuscular mask is a
  // single luminance field, so a float copy would waste three quarters of the
  // work and the memory.
  function boxBlurGray(f, w, h, radius) {
    const n = w * h;
    const tmp = new Float32Array(n);
    const win = radius * 2 + 1;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      let sum = 0;
      for (let k = -radius; k <= radius; k++) {
        sum += f[row + clampInt(k, 0, w - 1)];
      }
      for (let x = 0; x < w; x++) {
        tmp[row + x] = sum / win;
        sum += f[row + clampInt(x + radius + 1, 0, w - 1)] - f[row + clampInt(x - radius, 0, w - 1)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += tmp[clampInt(k, 0, h - 1) * w + x];
      for (let y = 0; y < h; y++) {
        f[y * w + x] = sum / win;
        sum += tmp[clampInt(y + radius + 1, 0, h - 1) * w + x] - tmp[clampInt(y - radius, 0, h - 1) * w + x];
      }
    }
  }

  function clampInt(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  // 3×3 median per channel: the denoise option (off by default; the most
  // expensive adjustment).
  function median3RGB(f, w, h) {
    const src = f.slice();
    const scratch = new Float32Array(9);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        for (let c = 0; c < 3; c++) {
          let k = 0;
          for (let dy = -1; dy <= 1; dy++) {
            const yy = clampInt(y + dy, 0, h - 1);
            for (let dx = -1; dx <= 1; dx++) {
              const xx = clampInt(x + dx, 0, w - 1);
              scratch[k++] = src[(yy * w + xx) * 3 + c];
            }
          }
          for (let i = 1; i < 9; i++) {
            const v = scratch[i];
            let j = i - 1;
            while (j >= 0 && scratch[j] > v) { scratch[j + 1] = scratch[j]; j--; }
            scratch[j + 1] = v;
          }
          f[(y * w + x) * 3 + c] = scratch[4];
        }
      }
    }
  }

  // ---- scaling ----

  // Box-average downscale to (round(w/ps), round(h/ps)): the pixel chunk.
  function downscale(f, w, h, ps) {
    const sw = Math.max(1, Math.round(w / ps));
    const sh = Math.max(1, Math.round(h / ps));
    const out = new Float32Array(sw * sh * 3);
    for (let oy = 0; oy < sh; oy++) {
      const y0 = Math.floor((oy * h) / sh);
      const y1 = Math.max(y0 + 1, Math.floor(((oy + 1) * h) / sh));
      for (let ox = 0; ox < sw; ox++) {
        const x0 = Math.floor((ox * w) / sw);
        const x1 = Math.max(x0 + 1, Math.floor(((ox + 1) * w) / sw));
        let r = 0, g = 0, b = 0, count = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = (y * w + x) * 3;
            r += f[i]; g += f[i + 1]; b += f[i + 2];
            count++;
          }
        }
        const o = (oy * sw + ox) * 3;
        out[o] = r / count; out[o + 1] = g / count; out[o + 2] = b / count;
      }
    }
    return { f: out, w: sw, h: sh };
  }

  function toRGBA(rgb, w, h) {
    const n = w * h;
    const out = new Uint8ClampedArray(n * 4);
    for (let i = 0; i < n; i++) {
      out[i * 4] = rgb[i * 3];
      out[i * 4 + 1] = rgb[i * 3 + 1];
      out[i * 4 + 2] = rgb[i * 3 + 2];
      out[i * 4 + 3] = 255;
    }
    return out;
  }

  function upscaleNearest(src, sw, sh, w, h) {
    const out = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      const sy = Math.min(sh - 1, Math.floor((y * sh) / h));
      for (let x = 0; x < w; x++) {
        const sx = Math.min(sw - 1, Math.floor((x * sw) / w));
        const si = (sy * sw + sx) * 4, di = (y * w + x) * 4;
        out[di] = src[si];
        out[di + 1] = src[si + 1];
        out[di + 2] = src[si + 2];
        out[di + 3] = src[si + 3];
      }
    }
    return out;
  }

  // ---- algorithms ----

  const ALGORITHMS = [
    { id: 'none', name: 'No dither (original image)', group: 'Basic', kind: 'none' },
    { id: 'threshold', name: 'Threshold (no dither)', group: 'Basic', kind: 'threshold' },
    { id: 'bayer2', name: 'Bayer 2×2', group: 'Ordered', kind: 'ordered' },
    { id: 'bayer4', name: 'Bayer 4×4', group: 'Ordered', kind: 'ordered' },
    { id: 'bayer8', name: 'Bayer 8×8', group: 'Ordered', kind: 'ordered' },
    { id: 'bayer16', name: 'Bayer 16×16', group: 'Ordered', kind: 'ordered' },
    { id: 'clustered-dot', name: 'Clustered-Dot 4×4', group: 'Ordered', kind: 'ordered' },
    { id: 'clustered-dot-8', name: 'Clustered-Dot 8×8', group: 'Ordered', kind: 'ordered' },
    { id: 'halftone', name: 'Halftone 4×4', group: 'Ordered', kind: 'ordered' },
    { id: 'halftone-8', name: 'Halftone 8×8 (round)', group: 'Ordered', kind: 'ordered' },
    { id: 'halftone-16', name: 'Halftone 16×16 (fine)', group: 'Ordered', kind: 'ordered' },
    { id: 'spiral8', name: 'Spiral 8×8', group: 'Ordered', kind: 'ordered' },
    { id: 'line-h2', name: 'Line 2×2 (horizontal)', group: 'Ordered', kind: 'ordered' },
    { id: 'line-v2', name: 'Line 2×2 (vertical)', group: 'Ordered', kind: 'ordered' },
    { id: 'line-h4', name: 'Line 4×4 (horizontal)', group: 'Ordered', kind: 'ordered' },
    { id: 'line-v4', name: 'Line 4×4 (vertical)', group: 'Ordered', kind: 'ordered' },
    { id: 'diagonal4', name: 'Diagonal 4×4', group: 'Ordered', kind: 'ordered' },
    { id: 'diagonal8', name: 'Diagonal 8×8', group: 'Ordered', kind: 'ordered' },
    { id: 'checks', name: 'Checkerboard', group: 'Ordered', kind: 'ordered' },
    { id: 'void-cluster', name: 'Void-and-Cluster 8×8', group: 'Ordered', kind: 'ordered' },
    { id: 'random-noise', name: 'Random Noise', group: 'Stochastic', kind: 'noise' },
    { id: 'blue-noise-mask', name: 'Blue-Noise Mask 16', group: 'Stochastic', kind: 'bluenoise', size: 16 },
    { id: 'blue-noise-32', name: 'Blue-Noise Mask 32 (large)', group: 'Stochastic', kind: 'bluenoise', size: 32 },
    { id: 'clustered-noise', name: 'Clustered Noise', group: 'Stochastic', kind: 'clustered-noise', cell: 4 },
    { id: 'ign', name: 'Interleaved Gradient Noise', group: 'Stochastic', kind: 'formula', formula: 'ign' },
    { id: 'r2', name: 'R2 Low-Discrepancy', group: 'Stochastic', kind: 'formula', formula: 'r2' },
    { id: 'crosshatch', name: 'Crosshatch', group: 'Stochastic', kind: 'formula', formula: 'crosshatch' },
    { id: 'smooth-diffusion', name: 'Smooth Diffusion', group: 'Structure-aware', kind: 'structure', mode: 'flow' },
    { id: 'rain', name: 'Rain Streaks', group: 'Structure-aware', kind: 'structure', mode: 'rain' },
    { id: 'dot-field', name: 'Dot Field (edge dots)', group: 'Structure-aware', kind: 'structure', mode: 'dots' },
    { id: 'woodcut-cross', name: 'Chapbook: Crosscut', group: 'Chapbook', kind: 'woodcut', mode: 'cross', plugin: 'chapbook-press' },
    { id: 'woodcut-hatch', name: 'Chapbook: Burin lines', group: 'Chapbook', kind: 'woodcut', mode: 'hatch', plugin: 'chapbook-press' },
    { id: 'woodcut-contour', name: 'Chapbook: Contour rules', group: 'Chapbook', kind: 'woodcut', mode: 'contour', plugin: 'chapbook-press' },
    { id: 'woodcut-stipple', name: 'Chapbook: Stipple grain', group: 'Chapbook', kind: 'woodcut', mode: 'stipple', plugin: 'chapbook-press' },
    { id: 'woodcut-block', name: 'Chapbook: Relief block', group: 'Chapbook', kind: 'woodcut', mode: 'block', plugin: 'chapbook-press' },
    { id: 'yliluoma-2', name: 'Yliluoma mix: 2 colours', group: 'Mixing', kind: 'yliluoma', option: 2 },
    { id: 'yliluoma-greedy', name: 'Yliluoma mix: quick', group: 'Mixing', kind: 'yliluoma', option: 3 },
    { id: 'yliluoma-polished', name: 'Yliluoma mix: deep', group: 'Mixing', kind: 'yliluoma', option: 4 },
    { id: 'floyd-steinberg', name: 'Floyd–Steinberg', group: 'Error diffusion', kind: 'diffusion', kernel: 'floyd-steinberg' },
    { id: 'atkinson', name: 'Atkinson', group: 'Error diffusion', kind: 'diffusion', kernel: 'atkinson' },
    { id: 'sierra', name: 'Sierra', group: 'Error diffusion', kind: 'diffusion', kernel: 'sierra' },
    { id: 'sierra-two-row', name: 'Sierra (two-row)', group: 'Error diffusion', kind: 'diffusion', kernel: 'sierra-two-row' },
    { id: 'sierra-lite', name: 'Sierra-Lite', group: 'Error diffusion', kind: 'diffusion', kernel: 'sierra-lite' },
    { id: 'jjn', name: 'Jarvis–Judice–Ninke', group: 'Error diffusion', kind: 'diffusion', kernel: 'jjn' },
    { id: 'stucki', name: 'Stucki', group: 'Error diffusion', kind: 'diffusion', kernel: 'stucki' },
    { id: 'burkes', name: 'Burkes', group: 'Error diffusion', kind: 'diffusion', kernel: 'burkes' },
    { id: 'nakano', name: 'Nakano', group: 'Error diffusion', kind: 'diffusion', kernel: 'nakano' },
    { id: 'fan', name: 'Fan', group: 'Error diffusion', kind: 'diffusion', kernel: 'fan' },
    { id: 'shiau-fan', name: 'Shiau–Fan', group: 'Error diffusion', kind: 'diffusion', kernel: 'shiau-fan' },
    { id: 'stevenson-arce', name: 'Stevenson–Arce', group: 'Error diffusion', kind: 'diffusion', kernel: 'stevenson-arce' },
    { id: 'riemersma', name: 'Riemersma', group: 'Error diffusion', kind: 'diffusion', kernel: 'riemersma' },
    { id: 'ostromoukhov', name: 'Ostromoukhov', group: 'Error diffusion', kind: 'diffusion', kernel: 'ostromoukhov' },
  ];

  const ALGORITHM_BY_ID = new Map(ALGORITHMS.map(function (a) { return [a.id, a]; }));

  // Classic published error-diffusion weights: [dy, dx, numerator] over `div`.
  const KERNELS = {
    'floyd-steinberg': { div: 16, weights: [[0, 1, 7], [1, -1, 3], [1, 0, 5], [1, 1, 1]] },
    'atkinson': { div: 8, weights: [[0, 1, 1], [0, 2, 1], [1, -1, 1], [1, 0, 1], [1, 1, 1], [2, 0, 1]] },
    'sierra': { div: 32, weights: [[0, 1, 5], [0, 2, 3], [1, -2, 2], [1, -1, 4], [1, 0, 5], [1, 1, 4], [1, 2, 2], [2, -1, 2], [2, 0, 3], [2, 1, 2]] },
    'sierra-lite': { div: 4, weights: [[0, 1, 2], [1, -1, 1], [1, 0, 1]] },
    'jjn': { div: 48, weights: [[0, 1, 7], [0, 2, 5], [1, -2, 3], [1, -1, 5], [1, 0, 7], [1, 1, 5], [1, 2, 3], [2, -2, 1], [2, -1, 3], [2, 0, 5], [2, 1, 3], [2, 2, 1]] },
    'stucki': { div: 42, weights: [[0, 1, 8], [0, 2, 4], [1, -2, 2], [1, -1, 4], [1, 0, 8], [1, 1, 4], [1, 2, 2], [2, -2, 1], [2, -1, 2], [2, 0, 4], [2, 1, 2], [2, 2, 1]] },
    'burkes': { div: 32, weights: [[0, 1, 8], [0, 2, 4], [1, -2, 2], [1, -1, 4], [1, 0, 8], [1, 1, 4], [1, 2, 2]] },
    'nakano': { div: 24, weights: [[0, 1, 8], [1, -1, 4], [1, 0, 4], [1, 1, 4], [2, -2, 1], [2, -1, 2], [2, 0, 1]] },
    'fan': { div: 16, weights: [[0, 1, 7], [1, -2, 1], [1, -1, 3], [1, 0, 5]] },
    'shiau-fan': { div: 18, weights: [[0, 1, 7], [1, -2, 1], [1, -1, 3], [1, 0, 5], [2, -1, 1], [2, 0, 1]] },
    'sierra-two-row': { div: 16, weights: [[0, 1, 4], [0, 2, 3], [1, -2, 1], [1, -1, 2], [1, 0, 3], [1, 1, 2], [1, 2, 1]] },
    'stevenson-arce': { div: 200, weights: [[0, 2, 32], [1, -3, 12], [1, -1, 26], [1, 1, 30], [1, 3, 16], [2, -2, 12], [2, 0, 26], [2, 2, 12], [3, -3, 5], [3, -1, 12], [3, 1, 12], [3, 3, 5]] },
  };

  // Ostromoukhov's variable-coefficient table (as published, 2001):
  // [right, down-left, down, divisor], indexed by floor(value / 8).
  const OSTROMOUKHOV = new Uint16Array([
    13, 0, 5, 18, 13, 0, 5, 18, 21, 0, 10, 31, 7, 0, 4, 11,
    8, 0, 5, 13, 47, 3, 28, 78, 23, 3, 13, 39, 15, 3, 8, 26,
    22, 5, 10, 37, 56, 14, 21, 91, 28, 8, 9, 45, 19, 6, 5, 30,
    14, 5, 3, 22, 7, 3, 1, 11, 65, 32, 7, 104, 23, 12, 2, 37,
    23, 12, 2, 37, 65, 32, 7, 104, 7, 3, 1, 11, 14, 5, 3, 22,
    19, 6, 5, 30, 28, 8, 9, 45, 56, 14, 21, 91, 22, 5, 10, 37,
    15, 3, 8, 26, 23, 3, 13, 39, 47, 3, 28, 78, 8, 0, 5, 13,
    7, 0, 4, 11, 21, 0, 10, 31, 13, 0, 5, 18, 13, 0, 5, 18,
  ]);

  // ---- masks ----

  function supportsMotion(id) {
    const algo = ALGORITHM_BY_ID.get(id);
    return !!algo && (algo.group === 'Ordered' || algo.group === 'Stochastic');
  }

  // Inverse of a rigid 2D motion, evaluated at pixel centres. Express the
  // supplied speeds in working-frame pixels, even on a coarse dither grid.
  // Compile once per frame. No previous frames, coordinate maps or tracks.
  function motionMatrix(motion, seconds, width, height, cols, rows) {
    const angle = motion.turn * seconds * Math.PI / 180;
    const c = Math.cos(angle), s = Math.sin(angle);
    const sx = width / cols, sy = height / rows;
    const x = width * motion.pivotX / 100, y = height * motion.pivotY / 100;
    const dx = sx / 2 - x - motion.x * seconds;
    const dy = sy / 2 - y - motion.y * seconds;
    return {
      a: c, b: s * sy / sx, u: (x + c * dx + s * dy) / sx,
      d: -s * sx / sy, e: c, v: (y - s * dx + c * dy) / sy,
      cols, rows,
    };
  }

  // The threshold mask for one pixel, 0..255. Ordered screens read their
  // tile; stochastic screens roll their own (seeded white noise, the tiled
  // void-and-cluster mask, a value-noise field, or a closed-form formula).
  // `i` indexes the screen, and `screenShift` slides tile-based screens by
  // whole pixels, which is what makes an ordered screen crawl in video.
  function maskValue(algo, x, y, i, settings, rng, mat, m, screen) {
    const map = settings.motionMap;
    if (map) {
      const u = Math.floor(map.a * x + map.b * y + map.u);
      const v = Math.floor(map.d * x + map.e * y + map.v);
      if (algo.kind === 'noise') {
        // Jump directly to the original row-major RNG sample. Hash outside
        // the frame so newly exposed columns never wrap into adjacent rows.
        const index = v * map.cols + u;
        const seed = settings.seed || 1;
        return u >= 0 && u < map.cols && v >= 0 && v < map.rows
          ? randomValue(seed + Math.imul(index + 1, 0x6d2b79f5)) * 255
          : hash01(u, v, seed) * 255;
      }
      x = u;
      y = v;
    }
    const sy = settings.screenShift | 0;
    const px = x + sy, py = y + sy;
    switch (algo.kind) {
      case 'ordered': return mat[(py & (m - 1)) * m + (px & (m - 1))];
      case 'noise': return rng() * 255;
      case 'bluenoise': return blueNoiseValue(px, py, settings.seed, algo.size || 16);
      case 'clustered-noise': return valueNoise(px, py, settings.seed, algo.cell || 4);
      case 'structure': return screen[i];
      case 'woodcut': return screen[i];
      case 'formula':
        if (algo.formula === 'ign') return ignValue(px, py);
        if (algo.formula === 'r2') return r2Value(px, py);
        return crosshatchValue(px, py);
      default: return 128;
    }
  }

  // ---- structure-aware screens ----

  // These screens read the image instead of tiling over it: the base noise is
  // stretched along the image's iso-luma contours (a short line-integral
  // convolution along the gradient's tangent) and biased towards edges, so the
  // screen follows the shading instead of fighting it. Cost is bounded: one
  // noise field per render, a fixed sample budget per pixel, no allocation.
  const SCREEN_EDGE_REF = 26;   // gradient magnitude that counts as an edge
  const SCREEN_CELL_MIN = 1;
  const SCREEN_CELL_MAX = 12;

  function buildScreen(data, w, h, algo, settings) {
    const n = w * h;
    const cfg = settings.screen || {};
    const mode = algo.mode || 'flow';
    const cell = clampInt(Math.round(num(cfg.smooth, 3)), SCREEN_CELL_MIN, SCREEN_CELL_MAX);
    const flow = clampInt(Math.round(num(cfg.flow, 60)), 0, 100);
    const streak = clampInt(Math.round(num(cfg.streak, 0)), 0, 100);
    // The mode sets the character; the sliders push it.
    const flowAmt = (mode === 'rain' ? Math.min(flow, 25) : flow) / 100;
    const streakAmt = (mode === 'rain' ? Math.max(streak, 55) : streak) / 100;
    const seed = settings.seed >>> 0;

    // Two octaves of value noise: clumps at the cell size plus a third-size
    // detail octave.
    const field = new Float32Array(n);
    const detail = Math.max(1, Math.round(cell / 3));
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const a = valueNoise(x, y, seed, cell);
        const b = valueNoise(x, y, seed ^ 0x9e3779b1, detail);
        field[y * w + x] = (a * 0.65 + b * 0.35) / 255;
      }
    }

    const lumaIn = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      lumaIn[i] = luma(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) / 255;
    }

      // Index arithmetic is inlined: this loop runs 10+ times per pixel, and
      // a closure call per sample was most of the screen's cost.
    const maxX = w - 1, maxY = h - 1;
    function sampleAt(fx, fy) {
      let x = (fx + 0.5) | 0;
      let y = (fy + 0.5) | 0;
      if (x < 0) x = 0; else if (x > maxX) x = maxX;
      if (y < 0) y = 0; else if (y > maxY) y = maxY;
      return field[y * w + x];
    }

    const out = new Float32Array(n);
        // Samples per pixel are bounded by a budget, not just the sliders: a
        // 1600 px working image would otherwise cost 41 samples per pixel.
        // Six million samples is about 100 ms of work here. The two reaches
        // shrink together, so the look keeps its proportions.
    const budget = 6e6 / Math.max(1, n);
    const wantFlow = 1 + Math.round(flowAmt * 9);
    const wantStreak = 1 + Math.round(streakAmt * 9);
    const want = 1 + (flowAmt > 0 ? wantFlow : 0) * 2 + (streakAmt > 0 ? wantStreak : 0) * 2;
    const shrink = want > budget ? budget / want : 1;
    const flowReach = flowAmt > 0 ? Math.max(1, Math.round(wantFlow * shrink)) : 0;
    const streakReach = streakAmt > 0 ? Math.max(1, Math.round(wantStreak * shrink)) : 0;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      const up = (y > 0 ? y - 1 : 0) * w;
      const down = (y < h - 1 ? y + 1 : h - 1) * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        const gx = (lumaIn[row + (x < w - 1 ? x + 1 : w - 1)] - lumaIn[row + (x > 0 ? x - 1 : 0)]) * 255;
        const gy = (lumaIn[down + x] - lumaIn[up + x]) * 255;
        const mag = Math.sqrt(gx * gx + gy * gy);
        let v = field[i];
        if (flowAmt > 0) {
          // Tangent to the contour: perpendicular to the gradient.
          const len = mag || 1;
          const tx = -gy / len, ty = gx / len;
          let sum = v, count = 1;
          for (let k = 1; k <= flowReach; k++) {
            const o = k * 1.5;
            sum += sampleAt(x + tx * o, y + ty * o) + sampleAt(x - tx * o, y - ty * o);
            count += 2;
          }
          v = v * (1 - flowAmt) + (sum / count) * flowAmt;
        }
        if (streakAmt > 0) {
          let sum = v, count = 1;
          for (let k = 1; k <= streakReach; k++) {
            const o = k * 1.5;
            sum += sampleAt(x, y + o) + sampleAt(x, y - o);
            count += 2;
          }
          v = v * (1 - streakAmt) + (sum / count) * streakAmt;
        }
        const edge = Math.min(1, mag / SCREEN_EDGE_REF);
        // Flats keep a calm screen; edges open it up. The dots mode goes
        // further: flats collapse towards a plain threshold.
        const gain = mode === 'dots' ? 0.12 + 1.15 * edge : mode === 'rain' ? 0.7 + 0.6 * edge : 0.85 + 0.5 * edge;
        // Held just inside the ends: a screen that reached 0 or 255 would
        // make pure patches flip once the strength knob pushed it.
        const m = 128 + (v - 0.5) * 255 * gain;
        out[i] = m < 1 ? 1 : m > 254 ? 254 : m;
      }
    }
    return out;
  }

  // ---- woodcut screens ----

  // Five engraving presses share one mask builder. Each returns a threshold
  // screen (0..255): the dither stage prints ink where the picture is darker
  // than the screen, so a stroke of 255 is always inked and a gap of 0 always
  // stays paper. Angle sets the comb, Curve bends it along the picture's own
  // iso-luma contours, Roughness breaks the strokes with value noise, Weight
  // widens them and Spacing sets the pitch. Everything is seeded, so a recipe
  // reproduces exactly.
  function buildChapbook(data, w, h, algo, settings) {
    const cfg = settings.woodcut || {};
    const style = algo.mode || 'cross';
    const scale = clampInt(Math.round(num(cfg.scale, 1)), 1, 8);
    const spacing = clampInt(Math.round(num(cfg.spacing, 5)), 2, 14);
    const weight = clampInt(Math.round(num(cfg.weight, 55)), 0, 100) / 100;
    const rough = clampInt(Math.round(num(cfg.roughness, 32)), 0, 100) / 100;
    const curve = clampInt(Math.round(num(cfg.curve, 62)), 0, 100) / 100;
    const angle = (clampInt(Math.round(num(cfg.angle, 35)), 0, 180) * Math.PI) / 180;
    const threshold = clampInt(Math.round(num(cfg.threshold, 128)), 0, 255);
    const seed = settings.seed >>> 0;
    const bias = (threshold - 128) / 255;
    const n = w * h;
    const lum = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      lum[i] = clamp01(luma(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]) / 255 + bias * 0.9);
    }
    const ink = new Float32Array(n);
    const maxX = w - 1, maxY = h - 1;
    const spacingPx = spacing * scale;
    const baseHalf = weight * 0.5;
    for (let y = 0; y < h; y++) {
      const row = y * w;
      const up = (y > 0 ? y - 1 : 0) * w;
      const down = (y < h - 1 ? y + 1 : h - 1) * w;
      for (let x = 0; x < w; x++) {
        const i = row + x;
        const l = lum[i];
        const dark = 1 - l;
        // Contour tangent: perpendicular to the luminance gradient. The
        // contour press leans on it fully; the others take it as a blend.
        let a = angle;
        const gx = (lum[row + (x < maxX ? x + 1 : maxX)] - lum[row + (x > 0 ? x - 1 : 0)]) * 255;
        const gy = (lum[down + x] - lum[up + x]) * 255;
        const mag = Math.sqrt(gx * gx + gy * gy);
        if ((curve > 0.001 || style === 'contour') && mag > 0.5) {
          const ta = Math.atan2(gx, -gy);
          const bend = style === 'contour' ? Math.max(curve, 0.7) : curve;
          a = Math.atan2(Math.sin(a) * (1 - bend) + Math.sin(ta) * bend,
                         Math.cos(a) * (1 - bend) + Math.cos(ta) * bend);
        }
        let m = 0;
        if (style === 'block') {
          // A relief print: a few ink plates, cut along the edges, with a fine
          // hatch in the mid-tones so the block reads as carved, not blurred.
          const wobble = (valueNoise(x, y, seed, 3) / 255 - 0.5) * rough * 0.34;
          const tone = clamp01(l + wobble);
          const step = tone < 0.2 ? 1 : tone < 0.36 ? 0.82 : tone < 0.52 ? 0.55
            : tone < 0.68 ? 0.28 : tone < 0.82 ? 0.1 : 0;
          m = step * 255;
          const edge = Math.min(1, mag / 36);
          if (edge > 0.32) m = Math.max(m, 255 * Math.min(1, (edge - 0.32) * 2.2));
          if (dark > 0.3 && dark < 0.8) {
            const phase = (x * Math.cos(angle) + y * Math.sin(angle)) / Math.max(2, spacingPx);
            const frac = Math.abs(phase - Math.round(phase));
            if (frac < weight * 0.28) m = Math.max(m, 255 * 0.72);
          }
        } else if (style === 'stipple') {
          // Clustered grain: a smooth field for the clumps, a hard hash for the
          // grain, so the dots gather the way a burin stipple does.
          const grain = valueNoise(x, y, seed ^ 0x51ed270b, Math.max(1, scale)) / 255;
          const fine = hash32((x * 73856093) ^ (y * 19349663) ^ seed) / 4294967296;
          const dot = grain * 0.72 + fine * 0.28;
          const density = clamp01(dark * (0.55 + weight) * 1.35);
          m = 255 * clamp01((density - dot) * 6.5);
        } else {
          const ca = Math.cos(a), sa = Math.sin(a);
          let phase = (x * ca + y * sa) / spacingPx;
          if (rough > 0) phase += (valueNoise(x * 1.7, y * 1.7, seed, 3) / 255 - 0.5) * rough * 1.9;
          const frac = Math.abs(phase - Math.round(phase));
          const half = clamp01(baseHalf * (0.35 + dark * 1.3));
          if (half > 0 && frac < half) {
            m = Math.max(m, 255 * (1 - (frac / half) * 0.35) * clamp01(0.16 + dark * 1.15));
          }
          // Cross hatch adds a second and a third family as the plate darkens.
          if (style === 'cross' && dark > 0.3 && half > 0) {
            const a2 = a + Math.PI / 2;
            let p2 = (x * Math.cos(a2) + y * Math.sin(a2)) / spacingPx;
            if (rough > 0) p2 += (valueNoise(x * 1.7 + 31, y * 1.7 + 17, seed ^ 0x9e3779b1, 3) / 255 - 0.5) * rough * 1.9;
            const f2 = Math.abs(p2 - Math.round(p2));
            if (f2 < half) {
              m = Math.max(m, 255 * clamp01((dark - 0.3) * 2.4) * (1 - (f2 / half) * 0.35));
            }
          }
          if (style === 'cross' && dark > 0.62 && half > 0) {
            const a3 = a - Math.PI / 4;
            const p3 = (x * Math.cos(a3) + y * Math.sin(a3)) / spacingPx;
            const f3 = Math.abs(p3 - Math.round(p3));
            if (f3 < half * 0.9) {
              m = Math.max(m, 255 * clamp01((dark - 0.62) * 2.2) * 0.9);
            }
          }
          if (style === 'contour') {
            // Iso-luma bands: one line per level, drawn where the picture's own
            // tone crosses it, so the plate reads as a contour map.
            const levels = Math.max(3, Math.round(spacing * 1.6));
            const f = l * levels;
            const band = Math.abs(f - Math.round(f));
            const width = 0.07 + weight * 0.16;
            if (band < width) {
              m = Math.max(m, 255 * clamp01((dark - 0.06) * 1.7) * (1 - (band / width) * 0.25));
            }
          }
        }
        ink[i] = m;
      }
    }
    return ink;
  }

  // `strength` scales every mask away from mid-grey: at 0 the screen is a plain
  // threshold, at 100 it is the published screen, above that it is pushed.
  function scaleMask(mask, k) {
    return k === 1 ? mask : 128 + (mask - 128) * k;
  }

  function scaledCoeffs(algo, strength) {
    const kernel = KERNELS[algo.kernel] || KERNELS['floyd-steinberg'];
    const k = strength / 100;
    const out = [];
    for (let i = 0; i < kernel.weights.length; i++) {
      const t = kernel.weights[i];
      out.push([t[0], t[1], (t[2] / kernel.div) * k]);
    }
    return out;
  }

  function mirrorCoeffs(coeffs) {
    const out = [];
    for (let i = 0; i < coeffs.length; i++) out.push([coeffs[i][0], -coeffs[i][1], coeffs[i][2]]);
    return out;
  }

  // ---- Yliluoma mixing ----

  // Yliluoma's ordered dithering (bisqwit, 2017). Instead of snapping to one
  // colour per pixel, a mixing plan - a short sequence of palette entries -
  // is built for each target, and the ordered-screen rank picks the entry.
  // Option 2 finds the best convex mix of two palette colours, option 3 grows
  // the plan greedily, option 4 additionally prunes redundant entries.
  const YLL_STEPS = 16;          // plan length; the screen resolves 16 levels
  const YLL_MONO_LEVELS = 32;    // luma bins for the mono path
  const YLL_RGB_LEVELS = 16;     // per-channel bins for the colour path
  const YLL_CANDIDATES = 8;      // palette colours searched per plan step
  const YLL_CACHE = new Map();
  let yllScreen = null;

  function yliluomaScreen() {
    if (!yllScreen) {
      const mat = matrixFor('bayer8');
      yllScreen = new Float32Array(mat.length);
      for (let i = 0; i < mat.length; i++) yllScreen[i] = mat[i] / 255;
    }
    return yllScreen;
  }

  function yllEntry(paletteId, option, mono) {
    const key = paletteId + '|' + option + '|' + (mono ? 'm' : 'c');
    let entry = YLL_CACHE.get(key);
    if (!entry) {
      const colors = (PALETTE_BY_ID.get(paletteId) || PALETTE_BY_ID.get('bw')).colors;
      entry = {
        colors: colors,
        lumas: colors.map(function (c) { return luma(c[0], c[1], c[2]); }),
        plans: new Map(),
      };
      YLL_CACHE.set(key, entry);
    }
    return entry;
  }

  // Imported ink sets are the one exception to the catalogue being fixed at
  // load. Registering an entry updates the catalogue and the id map, then drops
  // the two caches keyed by that id: a replaced palette must not keep its old
  // lookup table or its old mixing plans. Built-in ids are reserved.
  function registerPalette(palette) {
    if (!palette || typeof palette !== 'object') {
      throw new Error('A palette needs a name and 2–64 colours');
    }
    const id = String(palette.id || '').trim();
    if (!/^[a-z][a-z0-9_-]{0,63}$/i.test(id)) {
      throw new Error('A palette id must start with a letter and use only letters, numbers, - or _');
    }
    const name = String(palette.name || '').trim();
    if (!name) throw new Error('A palette needs a name');
    if (name.length > 60) throw new Error('A palette name must be 60 characters or fewer');
    if (!Array.isArray(palette.colors) || palette.colors.length < 2 || palette.colors.length > 64) {
      throw new Error('A palette needs 2–64 colours');
    }
    const colors = [];
    palette.colors.forEach(function (color) {
      if (!Array.isArray(color) || color.length < 3) {
        throw new Error('Every palette colour must be an [r, g, b] triple');
      }
      const rgb = color.slice(0, 3).map(function (value) {
        const channel = Number(value);
        if (!Number.isInteger(channel) || channel < 0 || channel > 255) {
          throw new Error('Palette channels must be whole numbers from 0 to 255');
        }
        return channel;
      });
      if (!colors.some(function (seen) {
        return seen[0] === rgb[0] && seen[1] === rgb[1] && seen[2] === rgb[2];
      })) colors.push(rgb);
    });
    if (colors.length < 2) throw new Error('A palette needs at least two different colours');

    const existing = PALETTE_BY_ID.get(id);
    if (existing && !existing.custom) {
      throw new Error('That palette id belongs to a built-in palette');
    }
    const entry = { id: id, name: name, colors: colors, custom: true };
    const at = PALETTES.findIndex(function (candidate) { return candidate.id === id; });
    if (at >= 0) PALETTES[at] = entry;
    else PALETTES.push(entry);
    PALETTE_BY_ID.set(id, entry);
    LUT_CACHE.delete(id);
    Array.from(YLL_CACHE.keys()).forEach(function (key) {
      if (key.indexOf(id + '|') === 0) YLL_CACHE.delete(key);
    });
    return entry;
  }

  // Plugin palette packs are registered as custom entries for the session, then
  // removed when their pack goes. Built-ins are never removable, and the same
  // two caches that a replacement clears are cleared here.
  function unregisterPalette(id) {
    const entry = PALETTE_BY_ID.get(String(id || ''));
    if (!entry || !entry.custom) return false;
    const at = PALETTES.findIndex(function (candidate) { return candidate.id === entry.id; });
    if (at >= 0) PALETTES.splice(at, 1);
    PALETTE_BY_ID.delete(entry.id);
    LUT_CACHE.delete(entry.id);
    Array.from(YLL_CACHE.keys()).forEach(function (key) {
      if (key.indexOf(entry.id + '|') === 0) YLL_CACHE.delete(key);
    });
    return true;
  }

  // The plan metric is the squared distance between the target and the plan's
  // mean: every entry of a plan lands the same number of times across a screen
  // tile, so the plan's mean is exactly the tone the tile renders.
  //
  // Yliluoma's published metric sums the error of every prefix of the sorted
  // plan instead. Implemented literally that sum is dominated by the darkest
  // entry, the search drifts towards one colour per target and the tile loses
  // its tone (measured: a flat 128 rendered at 207). Weighting the prefixes by
  // 1/k softens but does not fix it. A cohesion term on top of the mean was
  // measured and dropped (mean error 5.8 -> 10.5 over a target sweep).
  //
  // The trade: on a sparse, saturated palette a plan can mix colours that are
  // individually far from the target, so mixing on a photo has a granular
  // texture. Use a dense palette (a greyscale ramp) or the two-colour variant
  // for a calmer screen.
  function planError(plan, colors, target) {
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < plan.length; i++) {
      const c = colors[plan[i]];
      r += c[0]; g += c[1]; b += c[2];
    }
    const k = plan.length || 1;
    const dr = r / k - target[0], dg = g / k - target[1], db = b / k - target[2];
    return dr * dr + dg * dg + db * db;
  }

  // The plan is kept as a luma-sorted multiset; inserting in place is cheaper
  // than re-sorting and keeps the search working on one canonical form.
  function insertSorted(plan, lumas, c) {
    let lo = 0, hi = plan.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (lumas[plan[mid]] <= lumas[c]) lo = mid + 1;
      else hi = mid;
    }
    plan.splice(lo, 0, c);
    return lo;
  }

  // The candidate set for a target: its nearest palette colours, plus the two
  // extremes, which is what lets a plan reach a tone no single entry has.
  function nearestCandidates(entry, target, count) {
    const colors = entry.colors;
    const order = [];
    for (let i = 0; i < colors.length; i++) {
      const dr = colors[i][0] - target[0], dg = colors[i][1] - target[1], db = colors[i][2] - target[2];
      order.push([dr * dr + dg * dg + db * db, i]);
    }
    order.sort(function (a, b) { return a[0] - b[0]; });
    const out = [];
    for (let i = 0; i < Math.min(count, order.length); i++) out.push(order[i][1]);
    let lo = 0, hi = 0;
    for (let i = 1; i < colors.length; i++) {
      if (entry.lumas[i] < entry.lumas[lo]) lo = i;
      if (entry.lumas[i] > entry.lumas[hi]) hi = i;
    }
    if (out.indexOf(lo) < 0) out.push(lo);
    if (out.indexOf(hi) < 0) out.push(hi);
    return out;
  }

  // Option 2: the two palette colours whose convex mixture best fits the target.
  function pairMixPlan(colors, target) {
    let bi = 0, bj = 0, bt = 0, bestErr = Infinity;
    for (let i = 0; i < colors.length; i++) {
      const a = colors[i];
      for (let j = 0; j < colors.length; j++) {
        const c = colors[j];
        const dx = c[0] - a[0], dy = c[1] - a[1], dz = c[2] - a[2];
        const len = dx * dx + dy * dy + dz * dz;
        let t = 0;
        if (len > 0) {
          t = ((target[0] - a[0]) * dx + (target[1] - a[1]) * dy + (target[2] - a[2]) * dz) / len;
          t = t < 0 ? 0 : t > 1 ? 1 : t;
        }
        const mr = a[0] + t * dx - target[0], mg = a[1] + t * dy - target[1], mb = a[2] + t * dz - target[2];
        const err = mr * mr + mg * mg + mb * mb;
        if (err < bestErr) { bestErr = err; bi = i; bj = j; bt = t; }
      }
    }
    const n = Math.round(bt * YLL_STEPS);
    const plan = [];
    for (let i = 0; i < YLL_STEPS; i++) plan.push(i < YLL_STEPS - n ? bi : bj);
    const lumas = colors.map(function (c) { return luma(c[0], c[1], c[2]); });
    plan.sort(function (a, b) { return lumas[a] - lumas[b]; });
    return plan;
  }

  // Options 3/4: start from the best two-colour mix - an exhaustive search, so
  // the plan can never come out worse than option 2 - then improve it slot by
  // slot, trying every candidate colour in every slot. Option 3 does one sweep
  // over the target's nearest colours; option 4 sweeps the whole palette three
  // times. Sweeps only accept improvements, so each variant is bounded from
  // above by the one before it.
  function searchPlan(entry, target, polish) {
    const colors = entry.colors, lumas = entry.lumas;
    const sweeps = polish ? 3 : 1;
    const cand = nearestCandidates(entry, target, polish ? colors.length : YLL_CANDIDATES);
    const plan = pairMixPlan(colors, target).slice();
    for (let pass = 0; pass < sweeps; pass++) {
      let improved = false;
      for (let i = 0; i < plan.length; i++) {
        const removed = plan.splice(i, 1)[0];
        let best = removed, bestErr = Infinity;
        for (let ci = 0; ci < cand.length; ci++) {
          const c = cand[ci];
          const at = insertSorted(plan, lumas, c);
          const err = planError(plan, colors, target);
          if (err < bestErr) { bestErr = err; best = c; }
          plan.splice(at, 1);
        }
        insertSorted(plan, lumas, best);
        if (best !== removed) improved = true;
      }
      if (!improved) break;
    }
    while (plan.length < YLL_STEPS) plan.push(plan[plan.length - 1]);
    if (plan.length > YLL_STEPS) plan.length = YLL_STEPS;
    return plan;
  }

  function buildPlan(entry, option, target, key) {
    let plan = entry.plans.get(key);
    if (plan) return plan;
    const colors = entry.colors;
    const found = option === 2 ? pairMixPlan(colors, target) : searchPlan(entry, target, option === 4);
    const out = new Uint8Array(YLL_STEPS);
    for (let i = 0; i < YLL_STEPS; i++) out[i] = found[i];
    entry.plans.set(key, out);
    return out;
  }

  // The ordered-screen rank, reshaped by the strength knob, as a plan index.
  function planIndex(rank, strength) {
    const k = strength / 100;
    let r = k === 1 ? rank : 0.5 + (rank - 0.5) * k;
    if (r < 0) r = 0;
    if (r > 0.999999) r = 0.999999;
    return (r * YLL_STEPS) | 0;
  }

  // ---- mono path ----

  // lumaIn: Float32Array (one per pixel). Returns Uint8ClampedArray of 0/255.
  function ditherMono(lumaIn, w, h, algo, settings, rng, screen) {
    const bias = 128 - settings.threshold;  // threshold = exposure bias
    const k = settings.ditherStrength / 100;
    const n = w * h;
    const out = new Uint8ClampedArray(n);
    const kind = algo.kind;

    if (kind === 'none') {
      for (let i = 0; i < n; i++) out[i] = clamp255(lumaIn[i]);
      return out;
    }

    if (kind === 'threshold' || kind === 'ordered' || kind === 'noise' || kind === 'bluenoise' ||
        kind === 'clustered-noise' || kind === 'formula' || kind === 'structure' || kind === 'woodcut') {
      const mat = kind === 'ordered' ? matrixFor(algo.id) : null;
      const m = mat ? Math.round(Math.sqrt(mat.length)) : 0;
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const i = row + x;
          const limit = scaleMask(maskValue(algo, x, y, i, settings, rng, mat, m, screen), k);
          out[i] = lumaIn[i] + bias > limit ? 255 : 0;
        }
      }
      return out;
    }

    if (kind === 'yliluoma') {
      // The mono path only ever runs with the B&W palette, so a plan entry is
      // either black or white: out is a hard read of the chosen entry.
      const entry = yllEntry('bw', algo.option, true);
      const screen = yliluomaScreen();
      const sm = Math.round(Math.sqrt(screen.length));
      const planLuma = entry.luma || (entry.luma = entry.colors.map(function (c) { return luma(c[0], c[1], c[2]); }));
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const v = clamp255(lumaIn[i] + bias);
          const bin = clampInt(Math.round((v / 255) * (YLL_MONO_LEVELS - 1)), 0, YLL_MONO_LEVELS - 1);
          const plan = buildPlan(entry, algo.option, [v, v, v], bin);
          const idx = planIndex(screen[(y % sm) * sm + (x % sm)], settings.ditherStrength);
          out[i] = planLuma[plan[idx]] > 127 ? 255 : 0;
        }
      }
      return out;
    }

    // error diffusion
    const f = new Float32Array(n);
    for (let i = 0; i < n; i++) f[i] = lumaIn[i] + bias;
    if (algo.kernel === 'riemersma') {
      riemersmaMono(f, w, h, out, k);
    } else {
      const coeffs = scaledCoeffs(algo, settings.ditherStrength);
      const variable = algo.kernel === 'ostromoukhov';
      diffuse(f, w, h, out, coeffs, variable, settings.serpentine, k);
    }
    return out;
  }

  // Scatter helper for 1-channel buffers. The accumulated values are left
  // unclamped: clamping would swallow error and pull flat areas off-tone.
  function scatter1(f, w, h, y, x, err, coeffs) {
    for (let k = 0; k < coeffs.length; k++) {
      const ny = y + coeffs[k][0];
      if (ny < 0 || ny >= h) continue;
      const nx = x + coeffs[k][1];
      if (nx < 0 || nx >= w) continue;
      const i = ny * w + nx;
      f[i] += err * coeffs[k][2];
    }
  }

  // Generic mono error diffusion, writing the quantised values into `out`.
  // With serpentine on, every other row runs right to left and the kernel is
  // mirrored to match, which is what stops Floyd–Steinberg's diagonal worms.
  function diffuse(f, w, h, out, coeffs, variable, serpentine, k) {
    const rev = serpentine ? mirrorCoeffs(coeffs) : null;
    for (let y = 0; y < h; y++) {
      const back = rev !== null && (y & 1) === 1;
      const use = back ? rev : coeffs;
      for (let s = 0; s < w; s++) {
        const x = back ? w - 1 - s : s;
        const i = y * w + x;
        const v = f[i];
        const snapped = v > 128 ? 255 : 0;
        out[i] = snapped;
        const err = v - snapped;
        if (variable) {
          const band = clampInt(Math.floor(v / 8), 0, 31) * 4;
          const div = OSTROMOUKHOV[band + 3];
          if (div === 0) continue;
          const dir = back ? -1 : 1;
          scatter1(f, w, h, y, x, err, [
            [0, dir, (OSTROMOUKHOV[band] / div) * k],
            [1, -dir, (OSTROMOUKHOV[band + 1] / div) * k],
            [1, 0, (OSTROMOUKHOV[band + 2] / div) * k],
          ]);
        } else {
          scatter1(f, w, h, y, x, err, use);
        }
      }
    }
  }

  const RIEMERSMA_LEN = 16;
  const RIEMERSMA_DECAY = 1 / RIEMERSMA_LEN;

  // Riemersma carries a queue of sixteen errors and holds the *sum* of it into
  // the current pixel (each entry is stored pre-scaled by the decay), so the
  // full error travels along the serpentine path.
  function riemersmaMono(f, w, h, out, k) {
    const queue = new Float32Array(RIEMERSMA_LEN);
    let head = 0;
    for (let y = 0; y < h; y++) {
      const leftToRight = (y & 1) === 0;
      for (let s = 0; s < w; s++) {
        const x = leftToRight ? s : w - 1 - s;
        const i = y * w + x;
        let carried = 0;
        for (let q = 0; q < RIEMERSMA_LEN; q++) carried += queue[q];
        const v = f[i] + carried;
        const snapped = v > 128 ? 255 : 0;
        out[i] = snapped;
        queue[head] = (v - snapped) * RIEMERSMA_DECAY * k;
        head = (head + 1) % RIEMERSMA_LEN;
      }
    }
  }

  // ---- palette path ----

  const ORDERED_JITTER = 0.3;  // mask amplitude for palette mode, in 0..255
  const LUT_BITS = 4;          // per-channel target bins for the mixing plans

  function ditherPalette(f, w, h, algo, settings, rng, screen) {
    const palette = PALETTE_BY_ID.get(settings.palette) || PALETTE_BY_ID.get('bw');
    const colors = palette.colors;
    const lut = paletteLut(palette.id);
    const n = w * h;
    const out = new Uint8ClampedArray(n * 3);
    const kind = algo.kind;
    const k = settings.ditherStrength / 100;

    function write(i, idx) {
      const c = colors[idx];
      out[i * 3] = c[0]; out[i * 3 + 1] = c[1]; out[i * 3 + 2] = c[2];
    }

    if (kind === 'none') {
      for (let i = 0; i < n * 3; i++) out[i] = clamp255(f[i]);
      return out;
    }

    if (kind === 'threshold') {
      for (let i = 0; i < n; i++) write(i, snapIndex(lut, f[i * 3], f[i * 3 + 1], f[i * 3 + 2]));
      return out;
    }

    if (kind === 'ordered' || kind === 'noise' || kind === 'bluenoise' ||
        kind === 'clustered-noise' || kind === 'formula' || kind === 'structure') {
      const mat = kind === 'ordered' ? matrixFor(algo.id) : null;
      const m = mat ? Math.round(Math.sqrt(mat.length)) : 0;
      const amp = ORDERED_JITTER * k;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = y * w + x;
          const d = (maskValue(algo, x, y, i, settings, rng, mat, m, screen) - 128) * amp;
          write(i, snapIndex(lut, f[i * 3] + d, f[i * 3 + 1] + d, f[i * 3 + 2] + d));
        }
      }
      return out;
    }

    if (kind === 'yliluoma') {
      // Each pixel's colour is binned, a mixing plan is built for that bin, and
      // the ordered screen's rank selects an entry from the plan.
      const entry = yllEntry(palette.id, algo.option, false);
      const screen = yliluomaScreen();
      const sm = Math.round(Math.sqrt(screen.length));
      const step = 256 >> LUT_BITS;
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const i = (y * w + x) * 3;
          const br = clampInt(Math.floor(clamp255(f[i]) / step), 0, (1 << LUT_BITS) - 1);
          const bg = clampInt(Math.floor(clamp255(f[i + 1]) / step), 0, (1 << LUT_BITS) - 1);
          const bb = clampInt(Math.floor(clamp255(f[i + 2]) / step), 0, (1 << LUT_BITS) - 1);
          const key = (br << (LUT_BITS * 2)) | (bg << LUT_BITS) | bb;
          const plan = buildPlan(entry, algo.option, [br * step + step / 2, bg * step + step / 2, bb * step + step / 2], key);
          const idx = planIndex(screen[(y % sm) * sm + (x % sm)], settings.ditherStrength);
          write(y * w + x, plan[idx]);
        }
      }
      return out;
    }

    // error diffusion in RGB against the palette
    const buf = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) buf[i] = f[i];

    if (algo.kernel === 'riemersma') {
      const queue = new Float32Array(RIEMERSMA_LEN * 3);
      let head = 0;
      for (let y = 0; y < h; y++) {
        const leftToRight = (y & 1) === 0;
        for (let s = 0; s < w; s++) {
          const x = leftToRight ? s : w - 1 - s;
          const i = (y * w + x) * 3;
          let cr = 0, cg = 0, cb = 0;
          for (let q = 0; q < RIEMERSMA_LEN; q++) {
            cr += queue[q * 3]; cg += queue[q * 3 + 1]; cb += queue[q * 3 + 2];
          }
          const r = buf[i] + cr;
          const g = buf[i + 1] + cg;
          const b = buf[i + 2] + cb;
          const idx = snapIndex(lut, r, g, b);
          const c = colors[idx];
          out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2];
          queue[head * 3] = (r - c[0]) * RIEMERSMA_DECAY * k;
          queue[head * 3 + 1] = (g - c[1]) * RIEMERSMA_DECAY * k;
          queue[head * 3 + 2] = (b - c[2]) * RIEMERSMA_DECAY * k;
          head = (head + 1) % RIEMERSMA_LEN;
        }
      }
      return out;
    }

    const coeffs = scaledCoeffs(algo, settings.ditherStrength);
    const variable = algo.kernel === 'ostromoukhov';
    const rev = settings.serpentine ? mirrorCoeffs(coeffs) : null;

    for (let y = 0; y < h; y++) {
      const back = rev !== null && (y & 1) === 1;
      const use = back ? rev : coeffs;
      for (let s = 0; s < w; s++) {
        const x = back ? w - 1 - s : s;
        const i = (y * w + x) * 3;
        const r = buf[i], g = buf[i + 1], b = buf[i + 2];
        const idx = snapIndex(lut, r, g, b);
        const c = colors[idx];
        out[i] = c[0]; out[i + 1] = c[1]; out[i + 2] = c[2];
        const er = r - c[0], eg = g - c[1], eb = b - c[2];
        if (variable) {
          const band = clampInt(Math.floor(luma(r, g, b) / 8), 0, 31) * 4;
          const div = OSTROMOUKHOV[band + 3];
          if (div === 0) continue;
          const dir = back ? -1 : 1;
          scatter3(buf, w, h, y, x, er, eg, eb, [
            [0, dir, (OSTROMOUKHOV[band] / div) * k],
            [1, -dir, (OSTROMOUKHOV[band + 1] / div) * k],
            [1, 0, (OSTROMOUKHOV[band + 2] / div) * k],
          ]);
        } else {
          scatter3(buf, w, h, y, x, er, eg, eb, use);
        }
      }
    }
    return out;
  }

  function scatter3(buf, w, h, y, x, er, eg, eb, coeffs) {
    for (let k = 0; k < coeffs.length; k++) {
      const ny = y + coeffs[k][0];
      if (ny < 0 || ny >= h) continue;
      const nx = x + coeffs[k][1];
      if (nx < 0 || nx >= w) continue;
      const i = (ny * w + nx) * 3;
      const wgt = coeffs[k][2];
      buf[i] += er * wgt;
      buf[i + 1] += eg * wgt;
      buf[i + 2] += eb * wgt;
    }
  }

  // ---- glitch stack (post-dither, at chunk resolution) ----

  // Glyphwright's glyph shelf. `auto` keeps the six historical Glyphwright
  // sets; every other entry draws one crisp geometric glyph in its cell. The
  // catalogue is data, so the picker, an exported pack and a direct API call
  // all read the same list.
  const SHAPES = [
    { id: 'auto', name: 'Shape set (mode)', glyph: '▦' },
    { id: 'square', name: 'Square', glyph: '■' },
    { id: 'rounded', name: 'Rounded square', glyph: '▢' },
    { id: 'circle', name: 'Circle', glyph: '●' },
    { id: 'diamond', name: 'Diamond', glyph: '◆' },
    { id: 'triangle', name: 'Triangle', glyph: '▲' },
    { id: 'triangle-down', name: 'Triangle down', glyph: '▼' },
    { id: 'cross', name: 'Cross', glyph: '✚' },
    { id: 'x', name: 'Saltire', glyph: '✕' },
    { id: 'star4', name: 'Star 4', glyph: '✦' },
    { id: 'star5', name: 'Star 5', glyph: '★' },
    { id: 'ring', name: 'Ring', glyph: '◎' },
    { id: 'hex', name: 'Hexagon', glyph: '⬢' },
    { id: 'pentagon', name: 'Pentagon', glyph: '⬟' },
    { id: 'heart', name: 'Heart', glyph: '♥' },
    { id: 'arrow', name: 'Arrow', glyph: '↑' },
    { id: 'sparkle', name: 'Sparkle', glyph: '✧' },
    { id: 'brick', name: 'Brick', glyph: '▬' },
    { id: 'bar-h', name: 'Bar (horizontal)', glyph: '━' },
    { id: 'bar-v', name: 'Bar (vertical)', glyph: '┃' },
    { id: 'dots', name: 'Dot', glyph: '•' },
    { id: 'flower', name: 'Flower', glyph: '✿' },
    { id: 'cloud', name: 'Cloud', glyph: '☁' },
    { id: 'eye', name: 'Eye', glyph: '◉' },
  ];
  const SHAPE_IDS = SHAPES.map(function (s) { return s.id; });
  const SHAPE_SCATTERS = [
    { id: 'none', name: 'Grid' },
    { id: 'rows', name: 'Offset rows' },
    { id: 'diagonal', name: 'Diagonal' },
    { id: 'radial', name: 'Radial' },
    { id: 'noise', name: 'Noise' },
  ];

  const GLITCHES = [
    { id: 'aberration', name: 'Chromatic aberration', hint: 'splits the red and blue channels' },
    { id: 'blocks', name: 'JPEG blocks', hint: 'shifts and crushes 8×8 blocks' },
    { id: 'scanlines', name: 'Scanlines', hint: 'darkens every second row' },
    {
      id: 'grain', name: 'Grain', hint: 'seeded noise over the frame',
      modes: [{ id: 'mono', name: 'Monochrome' }, { id: 'colour', name: 'Colour' }],
    },
    {
      id: 'pixelsort', name: 'Pixel sort', hint: 'sorts bright runs by luminance',
      modes: [{ id: 'rows', name: 'Rows' }, { id: 'cols', name: 'Columns' }],
    },
    { id: 'wave', name: 'Wave ripple', hint: 'sine-displaces every row sideways' },
    { id: 'drip', name: 'Drip', hint: 'columns slide down and smear' },
    {
      id: 'kaleidoscope', name: 'Kaleidoscope', hint: 'mirrors the frame into wedges',
      modes: [{ id: '2', name: '2-way' }, { id: '4', name: '4-way' }, { id: '8', name: '8-way' }],
    },
    { id: 'deadpixels', name: 'Dead pixels', hint: 'stuck black and white pixels' },
    { id: 'vignette', name: 'Vignette', hint: 'darkens the corners' },
    { id: 'crt', name: 'CRT bloom & warp', hint: 'barrel warp plus a bright bloom pass' },
    {
      id: 'ripple', name: 'Ripple & swirl', hint: 'displaces pixels along rings, a vortex or noise',
      modes: [{ id: 'ripple', name: 'Rings' }, { id: 'swirl', name: 'Swirl' }, { id: 'turbulence', name: 'Turbulence' }],
    },
    {
      id: 'starfield', name: 'Starfield', hint: 'sparse glowing dust and stars',
      modes: [{ id: 'stars', name: 'Stars (dark areas)' }, { id: 'dust', name: 'Dust (everywhere)' }],
    },
    { id: 'tracking', name: 'Tape tracking', hint: 'horizontal bands slip and tear' },
    { id: 'channelroll', name: 'Channel roll', hint: 'rotates red, green and blue through each other' },
    {
      id: 'temporal', name: 'Temporal variation', hint: 'animates a wave, drift or pulse through the frame',
      modes: [{ id: 'wave', name: 'Wave' }, { id: 'drift', name: 'Drift' }, { id: 'pulse', name: 'Pulse' }],
    },
    {
      id: 'shapepress', name: 'Glyphwright', hint: 'draws the frame as a shape set or one Glyphwright glyph (Glyphwright plugin)',
      plugin: 'shape-press',
      modes: [
        { id: 'barcode', name: 'Barcode' },
        { id: 'cross', name: 'Cross stitch' },
        { id: 'halftone', name: 'Halftone' },
        { id: 'bitmap', name: 'Bitmap' },
        { id: 'diamond', name: 'Diamond' },
        { id: 'rings', name: 'Rings' },
      ],
      // Glyphwright parameters. `shape: auto` keeps the six sets above;
      // choosing a glyph replaces them with one shape per cell.
      options: {
        shape: 'auto', cell: 6, sizeStart: 34, sizeEnd: 90,
        widthStart: 100, widthEnd: 42, scatter: 0,
        scatterPattern: 'none', tone: 50, jitter: 12, scaling: 100,
      },
      ranges: {
        cell: [3, 24], sizeStart: [5, 100], sizeEnd: [5, 100],
        widthStart: [5, 100], widthEnd: [5, 100], scatter: [0, 100],
        tone: [0, 100], jitter: [0, 100], scaling: [20, 150],
      },
      choices: {
        shape: SHAPE_IDS,
        scatterPattern: SHAPE_SCATTERS.map(function (s) { return s.id; }),
      },
    },
    {
      id: 'crepuscular', name: 'Crepuscular rays', hint: 'volumetric radial light shafts from bright pixels (Crepuscular Rays plugin)',
      plugin: 'crepuscular-rays', origin: { x: 50, y: 46 },
      modes: [
        { id: 'euphoria', name: 'Euphoria' },
        { id: 'prism', name: 'Prismatic' },
        { id: 'source', name: 'Source light' },
        { id: 'solar', name: 'Solar' },
      ],
    },
    {
      id: 'riso', name: 'Riso misprint', hint: 'two spot-ink plates slip out of register (Riso Misprint plugin)',
      plugin: 'riso-misprint',
      modes: [
        { id: 'duotone', name: 'Duotone' },
        { id: 'ink', name: 'Black ink' },
        { id: 'sunburst', name: 'Teal & amber' },
        { id: 'crimson', name: 'Crimson & ink' },
      ],
    },
    {
      id: 'phosphor', name: 'Phosphor mask', hint: 'scanlines, RGB phosphor triad and CRT halation (Phosphor Mask plugin)',
      plugin: 'phosphor-mask',
      modes: [
        { id: 'aperture', name: 'Aperture grille' },
        { id: 'shadow', name: 'Shadow mask' },
        { id: 'slot', name: 'Slot mask' },
      ],
    },
    {
      id: 'guilloche', name: 'Guilloche plate', hint: 'banknote rosettes and wave engraving (Guilloche Plate plugin)',
      plugin: 'guilloche-plate', origin: { x: 50, y: 50 },
      modes: [
        { id: 'rosette', name: 'Rosette' },
        { id: 'banknote', name: 'Banknote waves' },
        { id: 'orbital', name: 'Orbital' },
      ],
    },
    {
      id: 'epsilonglow', name: 'Epsilon glow', hint: 'thresholded multi-scale retro bloom and chromatic halation (Epsilon Glow plugin)',
      plugin: 'epsilon-glow',
      modes: [
        { id: 'aura', name: 'Euphoric aura' },
        { id: 'soft', name: 'Classic bloom' },
        { id: 'halation', name: 'Film halation' },
        { id: 'neon', name: 'CRT phosphor' },
      ],
    },
    {
      id: 'modulation', name: 'Modulation lines', hint: 'oscilloscope and FM signal scanlines driven by tone (Modulation Lines plugin)',
      plugin: 'modulation-lines',
      modes: [
        { id: 'waves', name: 'Signal waves' },
        { id: 'vertical', name: 'Vertical synth' },
        { id: 'contour', name: 'Contour bands' },
        { id: 'orb', name: 'Orbital pulse' },
      ],
    },
    {
      id: 'neoglow', name: 'Neo glow', hint: 'light-only highlight bloom and phosphor halo, no character glyphs (Neo Glow plugin)',
      plugin: 'neo-glow',
      modes: [
        { id: 'ascii', name: 'Cool phosphor' },
        { id: 'matrix', name: 'Terminal green' },
        { id: 'cyber', name: 'Cyan & magenta' },
        { id: 'medieval', name: 'Vellum amber' },
      ],
    },
    {
      id: 'paperdistress', name: 'Paper distress', hint: 'xerox toner dust, paper fibers and aged print wear (Paper Distress plugin)',
      plugin: 'paper-distress',
      modes: [
        { id: 'photocopy', name: 'Printer trash' },
        { id: 'parchment', name: 'Aged parchment' },
        { id: 'halftone-tear', name: 'Zine distress' },
      ],
    },
  ];
  const GLITCH_BY_ID = new Map(GLITCHES.map(function (g) { return [g.id, g]; }));
  // The stack position and the effect's own index both fold into each effect's
  // RNG, so reordering the stack changes the frame without touching the seed.
  const GLITCH_SEED_INDEX = new Map(GLITCHES.map(function (g, i) { return [g.id, i + 1]; }));

  function applyGlitchStack(rgba, w, h, stack, seed, frameIndex) {
    const frame = Math.max(0, Math.round(num(frameIndex, 0)));
    for (let s = 0; s < stack.length; s++) {
      const item = stack[s];
      const amount = clampInt(item.amount, 0, 100);
      if (amount <= 0) continue;
      const idx = GLITCH_SEED_INDEX.get(item.id) || 1;
      const rng = makeRng((((seed >>> 0) ^ hash32(s + 1)) ^ hash32(idx)) >>> 0);
      GLITCH_FNS[item.id](rgba, w, h, amount, rng, item.mode, frame, item.origin, item.options);
    }
    return rgba;
  }

  // Red is sampled from the left and blue from the right, so the two channels
  // slide apart by `shift` pixels while green stays put.
  function glitchAberration(d, w, h, amount) {
    const shift = Math.max(1, Math.round((amount / 100) * 8));
    const src = d.slice();
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        const xr = Math.max(0, x - shift);
        const xb = Math.min(w - 1, x + shift);
        d[i] = src[(y * w + xr) * 4];
        d[i + 2] = src[(y * w + xb) * 4 + 2];
      }
    }
  }

  function glitchBlocks(d, w, h, amount, rng) {
    const bs = 8;
    const density = (amount / 100) * 0.6;
    const src = d.slice();
    for (let by = 0; by < h; by += bs) {
      for (let bx = 0; bx < w; bx += bs) {
        if (rng() > density) continue;
        const shift = rng() < 0.5;
        const off = 1 + Math.floor(rng() * 6);
        const levels = 2 + Math.floor(rng() * 3);
        const y1 = Math.min(h, by + bs), x1 = Math.min(w, bx + bs);
        for (let y = by; y < y1; y++) {
          for (let x = bx; x < x1; x++) {
            const i = (y * w + x) * 4;
            if (shift) {
              const sx = clampInt(x + off, 0, w - 1);
              const si = (y * w + sx) * 4;
              d[i] = src[si]; d[i + 1] = src[si + 1]; d[i + 2] = src[si + 2];
            } else {
              const step = 255 / (levels - 1);
              d[i] = Math.round(src[i] / step) * step;
              d[i + 1] = Math.round(src[i + 1] / step) * step;
              d[i + 2] = Math.round(src[i + 2] / step) * step;
            }
          }
        }
      }
    }
  }

  function glitchScanlines(d, w, h, amount) {
    const k = 1 - (amount / 100) * 0.65;
    for (let y = 1; y < h; y += 2) {
      for (let x = 0; x < w; x++) {
        const i = (y * w + x) * 4;
        d[i] *= k; d[i + 1] *= k; d[i + 2] *= k;
      }
    }
  }

  function glitchGrain(d, w, h, amount, rng, mode) {
    const amp = (amount / 100) * 90;
    const n = w * h;
    const chroma = mode === 'colour';
    for (let i = 0; i < n; i++) {
      const noise = (rng() - 0.5) * amp;
      const p = i * 4;
      d[p] = clamp255(d[p] + (chroma ? (rng() - 0.5) * amp : noise));
      d[p + 1] = clamp255(d[p + 1] + noise);
      d[p + 2] = clamp255(d[p + 2] + (chroma ? (rng() - 0.5) * amp : noise));
    }
  }

  function glitchPixelSort(d, w, h, amount, rng, mode) {
    // Rows by default; in column mode the same sweep runs top to bottom.
    const cols = mode === 'cols';
    const span = cols ? h : w;
    const lines = cols ? w : h;
    const cutoff = 220 - (amount / 100) * 160;
    const lineLuma = new Float32Array(span);
    const order = [];
    for (let line = 0; line < lines; line++) {
      let i0, step;
      if (cols) { i0 = line * 4; step = w * 4; }
      else { i0 = line * w * 4; step = 4; }
      for (let s = 0; s < span; s++) {
        const i = i0 + s * step;
        lineLuma[s] = luma(d[i], d[i + 1], d[i + 2]);
      }
      let s = 0;
      while (s < span) {
        if (lineLuma[s] < cutoff) { s++; continue; }
        let s1 = s;
        while (s1 < span && lineLuma[s1] >= cutoff) s1++;
        if (s1 - s > 2) {
          // Reorder the run's pixels by luminance, darkest first, writing them
          // back in order so the run reads as a gradient.
          order.length = 0;
          for (let k = s; k < s1; k++) order.push([lineLuma[k], k]);
          order.sort(function (a, b) { return a[0] - b[0]; });
          const colors = order.map(function (pair) {
            const i = i0 + pair[1] * step;
            return [d[i], d[i + 1], d[i + 2]];
          });
          for (let k = 0; k < colors.length; k++) {
            const dest = i0 + (s + k) * step;
            d[dest] = colors[k][0]; d[dest + 1] = colors[k][1]; d[dest + 2] = colors[k][2];
          }
        }
        s = s1;
      }
    }
  }

  // Sine displacement per row: the classic analogue-tape wobble.
  function glitchWave(d, w, h, amount, rng, mode) {
    const src = d.slice();
    const amp = Math.max(1, Math.round((amount / 100) * Math.min(w, h) * 0.06));
    const period = 12 + rng() * 40;
    const phase = rng() * Math.PI * 2;
    for (let y = 0; y < h; y++) {
      const shift = Math.round(Math.sin((y / period) * Math.PI * 2 + phase) * amp);
      if (shift === 0) continue;
      for (let x = 0; x < w; x++) {
        const sx = (((x + shift) % w) + w) % w;
        const si = (y * w + sx) * 4, di = (y * w + x) * 4;
        d[di] = src[si]; d[di + 1] = src[si + 1]; d[di + 2] = src[si + 2];
      }
    }
  }

  // Columns slide down and smear the pixels above them into the gap.
  function glitchDrip(d, w, h, amount, rng, mode) {
    const src = d.slice();
    const maxDrop = Math.round((amount / 100) * h * 0.35);
    if (maxDrop <= 0) return;
    let x = 0;
    while (x < w) {
      const strip = 1 + Math.floor(rng() * 5);
      const x1 = Math.min(w, x + strip);
      const drop = Math.round(rng() * maxDrop);
      for (let cx = x; cx < x1; cx++) {
        for (let y = 0; y < h; y++) {
          const sy = y - drop;
          const si = ((sy < 0 ? 0 : sy) * w + cx) * 4;
          const di = (y * w + cx) * 4;
          d[di] = src[si]; d[di + 1] = src[si + 1]; d[di + 2] = src[si + 2];
        }
      }
      x = x1;
    }
  }

  // Mirrors the frame: 2-way across the vertical axis, 4-way into quadrants,
  // 8-way in polar wedges around the centre.
  function glitchKaleidoscope(d, w, h, amount, rng, mode) {
    const segs = mode === '2' ? 2 : mode === '8' ? 8 : 4;
    const src = d.slice();
    const cx = w / 2, cy = h / 2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sx, sy;
        if (segs === 2) {
          sx = x < cx ? w - 1 - x : x;
          sy = y;
        } else if (segs === 4) {
          sx = x < cx ? w - 1 - x : x;
          sy = y < cy ? h - 1 - y : y;
        } else {
          const dx = x - cx, dy = y - cy;
          const r = Math.sqrt(dx * dx + dy * dy);
          const wedge = (Math.PI * 2) / segs;
          let a = Math.atan2(dy, dx);
          a = ((a % wedge) + wedge) % wedge;
          if (a > wedge / 2) a = wedge - a;
          sx = Math.round(cx + Math.cos(a) * r);
          sy = Math.round(cy + Math.sin(a) * r);
          sx = clampInt(sx, 0, w - 1);
          sy = clampInt(sy, 0, h - 1);
        }
        const si = (sy * w + sx) * 4, di = (y * w + x) * 4;
        d[di] = src[si]; d[di + 1] = src[si + 1]; d[di + 2] = src[si + 2];
      }
    }
  }

  function glitchDeadPixels(d, w, h, amount, rng, mode) {
    const density = (amount / 100) * 0.02;
    const n = w * h;
    for (let i = 0; i < n; i++) {
      if (rng() > density) continue;
      const p = i * 4;
      const v = rng() < 0.5 ? 0 : 255;
      d[p] = v; d[p + 1] = v; d[p + 2] = v;
    }
  }

  function glitchVignette(d, w, h, amount) {
    const k = (amount / 100) * 0.85;
    const cx = w / 2, cy = h / 2;
    const maxR2 = cx * cx + cy * cy;
    for (let y = 0; y < h; y++) {
      const dy = y - cy;
      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        const t = (dx * dx + dy * dy) / maxR2;
        const kk = 1 - k * t * t;
        const p = (y * w + x) * 4;
        d[p] *= kk; d[p + 1] *= kk; d[p + 2] *= kk;
      }
    }
  }

  // Barrel warp plus a linear-light bloom of the bright parts.
  function glitchCRT(d, w, h, amount, rng, mode) {
    const k = (amount / 100) * 0.22;
    const src = d.slice();
    for (let y = 0; y < h; y++) {
      const ny = (y / Math.max(1, h - 1)) * 2 - 1;
      for (let x = 0; x < w; x++) {
        const nx = (x / Math.max(1, w - 1)) * 2 - 1;
        const s = 1 + k * (nx * nx + ny * ny);
        const sx = clampInt(Math.round(((nx * s + 1) / 2) * (w - 1)), 0, w - 1);
        const sy = clampInt(Math.round(((ny * s + 1) / 2) * (h - 1)), 0, h - 1);
        const si = (sy * w + sx) * 4, di = (y * w + x) * 4;
        d[di] = src[si]; d[di + 1] = src[si + 1]; d[di + 2] = src[si + 2];
      }
    }
    const bright = new Float32Array(w * h * 3);
    const cells = w * h;
    for (let i = 0; i < cells; i++) {
      const l = luma(d[i * 4], d[i * 4 + 1], d[i * 4 + 2]);
      const t = l > 170 ? (l - 170) / 85 : 0;
      bright[i * 3] = d[i * 4] * t;
      bright[i * 3 + 1] = d[i * 4 + 1] * t;
      bright[i * 3 + 2] = d[i * 4 + 2] * t;
    }
    boxBlurRGB(bright, w, h, 2);
    boxBlurRGB(bright, w, h, 2);
    const gain = 0.5 + (amount / 100) * 0.9;
    for (let i = 0; i < cells; i++) {
      for (let c = 0; c < 3; c++) {
        const a = SRGB_TO_LINEAR[d[i * 4 + c]];
        const bi = clampInt(Math.round(bright[i * 3 + c]), 0, 255);
        const b = SRGB_TO_LINEAR[bi] * gain;
        d[i * 4 + c] = linearToSrgb255(a + b);
      }
    }
  }

  // Displacement: rings out from the centre, a vortex, or a noise field.
  // Reading each destination from a displaced source lets a still melt.
  function glitchRipple(d, w, h, amount, rng, mode) {
    const src = d.slice();
    const k = amount / 100;
    const cx = w / 2, cy = h / 2;
    const lambda = Math.max(6, Math.round(Math.min(w, h) * (0.2 - 0.12 * k)));
    const amp = Math.max(1, Math.round(Math.min(w, h) * 0.07 * k));
    const phase = rng() * Math.PI * 2;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let sx, sy;
        if (mode === 'swirl') {
          const dx = x - cx, dy = y - cy;
          const r = Math.sqrt(dx * dx + dy * dy) || 1;
          const a = (amp * 2.5) / Math.max(4, r);
          const c = Math.cos(a), s = Math.sin(a);
          sx = cx + dx * c - dy * s;
          sy = cy + dx * s + dy * c;
        } else if (mode === 'turbulence') {
          sx = x + (valueNoise(x, y, 0x51ed, 12) / 255 - 0.5) * amp * 3.2;
          sy = y + (valueNoise(x, y, 0x2b17, 12) / 255 - 0.5) * amp * 3.2;
        } else {
          const dx = x - cx, dy = y - cy;
          const r = Math.sqrt(dx * dx + dy * dy) || 1;
          const o = Math.sin((r / lambda) * Math.PI * 2 + phase) * amp;
          sx = x + (dx / r) * o;
          sy = y + (dy / r) * o;
        }
        const si = (clampInt(Math.round(sy), 0, h - 1) * w + clampInt(Math.round(sx), 0, w - 1)) * 4;
        const di = (y * w + x) * 4;
        d[di] = src[si]; d[di + 1] = src[si + 1]; d[di + 2] = src[si + 2];
      }
    }
  }

  // Dust that glows: single bright pixels for the glow pass to bloom. In stars
  // mode they only take over the dark, so a figure reads in a night sky.
  function glitchStarfield(d, w, h, amount, rng, mode) {
    const density = (amount / 100) * (mode === 'dust' ? 0.006 : 0.002);
    const cells = w * h;
    for (let i = 0; i < cells; i++) {
      if (rng() > density) continue;
      const di = i * 4;
      if (mode !== 'dust' && luma(d[di], d[di + 1], d[di + 2]) > 96) continue;
      const gain = 0.5 + rng() * 0.5;
      d[di] = clamp255(d[di] + 230 * gain);
      d[di + 1] = clamp255(d[di + 1] + 240 * gain);
      d[di + 2] = clamp255(d[di + 2] + 255 * gain);
    }
  }

  // A video head switching between bands: each horizontal strip slips by a
  // different amount, and the occasional torn band gets a bright seam.
  function glitchTracking(d, w, h, amount, rng) {
    const src = d.slice();
    const maxShift = Math.max(1, Math.round((amount / 100) * w * 0.18));
    const bands = 5 + Math.floor(rng() * 9);
    const bandH = Math.max(1, Math.round(h / bands));
    for (let y0 = 0; y0 < h; y0 += bandH) {
      const torn = rng() < 0.25 + amount / 300;
      const reach = torn ? 1 : 0.16;
      const shift = Math.round((rng() * 2 - 1) * maxShift * reach);
      const y1 = Math.min(h, y0 + bandH);
      for (let y = y0; y < y1; y++) {
        for (let x = 0; x < w; x++) {
          const sx = (((x + shift) % w) + w) % w;
          const si = (y * w + sx) * 4, di = (y * w + x) * 4;
          d[di] = src[si]; d[di + 1] = src[si + 1]; d[di + 2] = src[si + 2];
        }
      }
      if (torn && rng() < 0.55) {
        const seam = y0 + Math.floor(rng() * (y1 - y0));
        for (let x = 0; x < w; x++) {
          const p = (seam * w + x) * 4;
          d[p] = clamp255(d[p] + 45); d[p + 1] = clamp255(d[p + 1] + 45); d[p + 2] = clamp255(d[p + 2] + 45);
        }
      }
    }
  }

  // Rotate the channels by `amount`: a colour cast that moves with the slider
  // and leaves the frame's structure intact.
  function glitchChannelRoll(d, w, h, amount) {
    const t = amount / 100;
    const cells = w * h;
    for (let i = 0; i < cells; i++) {
      const p = i * 4;
      const r = d[p], g = d[p + 1], b = d[p + 2];
      d[p] = clamp255(r * (1 - t) + g * t);
      d[p + 1] = clamp255(g * (1 - t) + b * t);
      d[p + 2] = clamp255(b * (1 - t) + r * t);
    }
  }

  // Temporal variation is the one effect that reads the frame counter: a
  // still frame is calm, and an animation or clip makes the pattern travel.
  // Everything is a coordinate remap or a gain, so it stays deterministic.
  function glitchTemporal(d, w, h, amount, rng, mode, frame) {
    const k = amount / 100;
    const phase = (frame || 0) * 0.42;
    if (mode === 'pulse') {
      for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
          const p = (y * w + x) * 4;
          const gain = 1 + Math.sin(x * 0.11 + y * 0.07 + phase) * k * 0.28;
          d[p] = clamp255(d[p] * gain);
          d[p + 1] = clamp255(d[p + 1] * gain);
          d[p + 2] = clamp255(d[p + 2] * gain);
        }
      }
      return;
    }
    const src = d.slice();
    if (mode === 'drift') {
      for (let x = 0; x < w; x++) {
        const dy = Math.round(Math.sin(x * 0.16 + phase) * k * 5);
        for (let y = 0; y < h; y++) {
          const sy = clampInt(y + dy, 0, h - 1);
          const to = (y * w + x) * 4, from = (sy * w + x) * 4;
          d[to] = src[from]; d[to + 1] = src[from + 1]; d[to + 2] = src[from + 2];
        }
      }
      return;
    }
    for (let y = 0; y < h; y++) {
      const dx = Math.round(Math.sin(y * 0.20 + phase) * k * 7);
      for (let x = 0; x < w; x++) {
        const sx = clampInt(x + dx, 0, w - 1);
        const to = (y * w + x) * 4, from = (y * w + sx) * 4;
        d[to] = src[from]; d[to + 1] = src[from + 1]; d[to + 2] = src[from + 2];
      }
    }
  }

  // Glyphwright, the original six sets: one 4x4 cell (6x6 for rings) becomes a
  // small shape chosen by the cell's luminance. Kept whole for existing recipes
  // and for `shape: auto`; the Glyphwright below covers single glyphs.
  function glitchShapePressLegacy(d, w, h, amount, rng, mode) {
    const src = d.slice();
    const cell = mode === 'rings' ? 6 : 4;
    const k = amount / 100;
    const half = (cell - 1) / 2;
    const bayer4 = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    for (let by = 0; by < h; by += cell) {
      const y1 = Math.min(h, by + cell);
      for (let bx = 0; bx < w; bx += cell) {
        const x1 = Math.min(w, bx + cell);
        let r = 0, g = 0, b = 0, count = 0;
        for (let y = by; y < y1; y++) {
          for (let x = bx; x < x1; x++) {
            const p = (y * w + x) * 4;
            r += src[p]; g += src[p + 1]; b += src[p + 2]; count++;
          }
        }
        const mr = r / count, mg = g / count, mb = b / count;
        const lumaValue = luma(mr, mg, mb) / 255;
        const darkR = mr * 0.08, darkG = mg * 0.08, darkB = mb * 0.08;
        for (let y = by; y < y1; y++) {
          const dy = y - by;
          for (let x = bx; x < x1; x++) {
            const dx = x - bx;
            let on = false;
            if (mode === 'barcode') {
              const width = Math.round(lumaValue * cell);
              on = dx < width;
            } else if (mode === 'cross') {
              const diag = Math.min(Math.abs(dx - dy), Math.abs(dx + dy - (cell - 1)));
              const cx = Math.abs(dx - half);
              const cy = Math.abs(dy - half);
              const reach = Math.max(cx, cy);
              if (lumaValue > 0.84) on = true;
              else if (lumaValue > 0.54) on = diag <= 0.6 || (cx <= 0.6 && cy <= 0.6);
              else if (lumaValue > 0.28) on = diag <= 0.5 && reach <= 1.25;
              else if (lumaValue > 0.1) on = cx <= 0.55 && cy <= 0.55;
            } else if (mode === 'halftone') {
              const radius = Math.sqrt(lumaValue) * (cell * 0.56);
              const dist = Math.sqrt((dx - half) * (dx - half) + (dy - half) * (dy - half));
              on = dist <= radius;
            } else if (mode === 'diamond') {
              const manhattan = Math.abs(dx - half) + Math.abs(dy - half);
              on = manhattan <= lumaValue * (cell * 0.92);
            } else if (mode === 'rings') {
              const dist = Math.sqrt((dx - half) * (dx - half) + (dy - half) * (dy - half));
              const maxD = half * 1.35;
              if (lumaValue > 0.78) on = dist <= maxD * 0.92;
              else if (lumaValue > 0.45) on = Math.abs(dist - maxD * 0.62) <= 0.72 || dist <= 0.75;
              else if (lumaValue > 0.16) on = Math.abs(dist - maxD * 0.58) <= 0.62;
            } else {
              const rank = bayer4[dy & 3][dx & 3];
              on = lumaValue * 16 > rank;
            }
            const p = (y * w + x) * 4;
            const tr = on ? mr : darkR;
            const tg = on ? mg : darkG;
            const tb = on ? mb : darkB;
            d[p] = clamp255(src[p] * (1 - k) + tr * k);
            d[p + 1] = clamp255(src[p + 1] * (1 - k) + tg * k);
            d[p + 2] = clamp255(src[p + 2] * (1 - k) + tb * k);
          }
        }
      }
    }
  }

  // One glyph test in a cell's own normalised space: u and v run -1..1, and
  // `width` is the stroke half-width the width sliders ask for. Everything is
  // analytic, so a shape stays crisp at any cell size.
  function starRadiusAt(u, v, points, inner) {
    const a = Math.atan2(v, u);
    const seg = ((a / (Math.PI * 2)) * points * 2 + 0.5) % 1;
    const tri = 1 - Math.abs(seg * 2 - 1);
    return Math.hypot(u, v) <= inner + (1 - inner) * tri;
  }

  function insidePentagon(u, v) {
    let inside = false;
    for (let i = 0, j = 4; i < 5; j = i++) {
      const ai = -Math.PI / 2 + (i * Math.PI * 2) / 5;
      const aj = -Math.PI / 2 + (j * Math.PI * 2) / 5;
      const xi = Math.cos(ai), yi = Math.sin(ai);
      const xj = Math.cos(aj), yj = Math.sin(aj);
      if ((yi > v) !== (yj > v) && u < ((xj - xi) * (v - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }

  function shapeAt(shape, u, v, width) {
    const ax = Math.abs(u), ay = Math.abs(v);
    switch (shape) {
      case 'square': return ax <= 1 && ay <= 1;
      case 'rounded': return ax * ax * ax * ax + ay * ay * ay * ay <= 1;
      case 'circle': return u * u + v * v <= 1;
      case 'diamond': return ax + ay <= 1;
      case 'triangle': return v >= -1 && v <= 1 && ax <= (v + 1) * 0.5;
      case 'triangle-down': return v >= -1 && v <= 1 && ax <= (1 - v) * 0.5;
      case 'cross': return ax <= width || ay <= width;
      case 'x': return Math.abs(ax - ay) <= width * 1.4;
      case 'star4': return starRadiusAt(u, v, 4, 0.3);
      case 'star5': return starRadiusAt(u, v, 5, 0.42);
      case 'ring': { const r = Math.hypot(u, v); return Math.abs(r - 0.72) <= 0.28; }
      case 'hex': return ax * 0.866 + ay * 0.5 <= 0.95;
      case 'pentagon': return insidePentagon(u, v);
      case 'heart': {
        const hx = u * 1.15, hy = -v * 1.15 + 0.05;
        const q = hx * hx + hy * hy - 1;
        return q * q * q - hx * hx * hy * hy * hy <= 0;
      }
      case 'arrow': return (v <= -0.1 && ax <= (1 + v) * 0.9) || (v > -0.25 && ax <= width * 0.7);
      case 'sparkle': return ax <= width * 0.45 || ay <= width * 0.45 || ax + ay <= 0.42;
      case 'brick': return ax <= 0.98 && ay <= 0.55;
      case 'bar-h': return ay <= 0.3;
      case 'bar-v': return ax <= 0.3;
      case 'dots': return u * u + v * v <= 0.36;
      case 'flower': {
        const a = Math.atan2(v, u);
        return Math.hypot(u, v) <= 0.5 + 0.5 * Math.abs(Math.cos(2.5 * a));
      }
      case 'cloud': return Math.hypot(u + 0.35, v - 0.05) <= 0.5
        || Math.hypot(u - 0.3, v) <= 0.6 || Math.hypot(u, v - 0.2) <= 0.55;
      case 'eye': return u * u + (v / 0.62) * (v / 0.62) <= 1 && u * u + v * v > 0.16;
      default: return ax <= 1 && ay <= 1;
    }
  }

  // Glyphwright: one glyph per cell, drawn from the catalogue above. The
  // sliders map directly onto the reference controls — cell size, start and end
  // size and width, size scaling, scatter and its pattern, start tone and
  // jitter — so a shared pack of settings reproduces exactly.
  function glitchShapePress(d, w, h, amount, rng, mode, frame, origin, options) {
    const o = options || {};
    const shape = SHAPE_IDS.indexOf(o.shape) >= 0 ? o.shape : 'auto';
    if (shape === 'auto') {
      glitchShapePressLegacy(d, w, h, amount, rng, mode);
      return;
    }
    const src = d.slice();
    const cell = clampInt(Math.round(num(o.cell, 6)), 3, 24);
    const k = amount / 100;
    const sizeStart = clampInt(Math.round(num(o.sizeStart, 34)), 5, 100) / 100;
    const sizeEnd = clampInt(Math.round(num(o.sizeEnd, 90)), 5, 100) / 100;
    const widthStart = clampInt(Math.round(num(o.widthStart, 100)), 5, 100) / 100;
    const widthEnd = clampInt(Math.round(num(o.widthEnd, 42)), 5, 100) / 100;
    const scatter = clampInt(Math.round(num(o.scatter, 0)), 0, 100) / 100;
    const pattern = o.scatterPattern || 'none';
    const tone = clampInt(Math.round(num(o.tone, 50)), 0, 100) / 100;
    const jitter = clampInt(Math.round(num(o.jitter, 12)), 0, 100) / 100;
    const scaling = clampInt(Math.round(num(o.scaling, 100)), 20, 150) / 100;
    for (let by = 0; by < h; by += cell) {
      const y1 = Math.min(h, by + cell);
      for (let bx = 0; bx < w; bx += cell) {
        const x1 = Math.min(w, bx + cell);
        let r = 0, g = 0, b = 0, count = 0;
        for (let y = by; y < y1; y++) {
          for (let x = bx; x < x1; x++) {
            const p = (y * w + x) * 4;
            r += src[p]; g += src[p + 1]; b += src[p + 2]; count++;
          }
        }
        const mr = r / count, mg = g / count, mb = b / count;
        const lumaValue = luma(mr, mg, mb) / 255;
        const dark = clamp01(1 - lumaValue + (tone - 0.5) * 0.7);
        const bright = clamp01(1 - dark);
        const size = (sizeStart + (sizeEnd - sizeStart) * bright) * scaling;
        const width = clamp01(widthStart + (widthEnd - widthStart) * bright);
        const half = Math.max(0.4, size * cell * 0.5);
        const rot = (rng() - 0.5) * Math.PI * 0.6 * jitter;
        const cos = Math.cos(rot), sin = Math.sin(rot);
        const shake = 1 + (rng() - 0.5) * 0.35 * jitter;
        // Scatter slides a cell's shape within a one-cell field. The patterns
        // give it a grain (offset rows, a staircase, rays from the middle)
        // rather than pure noise.
        let ox = 0, oy = 0;
        if (scatter > 0) {
          const cx = bx / cell, cy = by / cell;
          if (pattern === 'rows') ox = (cy % 2 ? 0.5 : -0.5);
          else if (pattern === 'diagonal') ox = ((cx + cy) % 2 ? 0.5 : -0.5);
          else if (pattern === 'radial') {
            const dx = bx + cell * 0.5 - w * 0.5, dy = by + cell * 0.5 - h * 0.5;
            const len = Math.hypot(dx, dy) || 1;
            ox = (dx / len) * 0.8; oy = (dy / len) * 0.8;
          } else {
            ox = rng() * 2 - 1; oy = rng() * 2 - 1;
          }
          ox *= cell * 0.5 * scatter;
          oy *= cell * 0.5 * scatter;
        }
        const cxp = bx + cell * 0.5 + ox;
        const cyp = by + cell * 0.5 + oy;
        const stroke = 0.1 + width * 0.32;
        const darkR = mr * 0.055, darkG = mg * 0.055, darkB = mb * 0.055;
        for (let y = by; y < y1; y++) {
          for (let x = bx; x < x1; x++) {
            const px = (x + 0.5 - cxp) / (half * shake);
            const py = (y + 0.5 - cyp) / (half * shake);
            const u = px * cos + py * sin;
            const v = -px * sin + py * cos;
            const on = half * shake >= 0.5 && shapeAt(shape, u, v, stroke);
            const p = (y * w + x) * 4;
            const tr = on ? mr : darkR;
            const tg = on ? mg : darkG;
            const tb = on ? mb : darkB;
            d[p] = clamp255(src[p] * (1 - k) + tr * k);
            d[p + 1] = clamp255(src[p + 1] * (1 - k) + tg * k);
            d[p + 2] = clamp255(src[p + 2] * (1 - k) + tb * k);
          }
        }
      }
    }
  }

  // Crepuscular rays: true outward volumetric radial light scattering
  // (GPU Gems 3 ch. 13). Each pixel marches back toward the light origin so
  // bright features — including sparse 1-bit dither dots, thin lines, and
  // highlights in full-frame photos — cast long, crisp outward shafts while
  // dark pockets stay deep. Adaptive highlight thresholding keeps full-frame
  // pictures sharp instead of hazy, while dark-ground graphics emit boldly.
  function glitchCrepuscular(d, w, h, amount, rng, mode, frame, origin) {
    const k = amount / 100;
    if (k <= 0 || w < 2 || h < 2) return;
    const style = mode || 'euphoria';
    // Half-res up to ~900px, scaling cleanly on megapixels so thin 1-bit lines
    // stay crisp while keeping the radial march interactive.
    const scale = Math.max(2, Math.round(Math.max(w, h) / 450));
    const lw = Math.max(2, Math.ceil(w / scale));
    const lh = Math.max(2, Math.ceil(h / scale));
    const ox = ((origin ? origin.x : 50) / 100) * (lw - 1);
    const oy = ((origin ? origin.y : 46) / 100) * (lh - 1);
    const cells = lw * lh;
    const rawL = new Float32Array(cells);
    const emitL = new Float32Array(cells);
    const emitRGB = style === 'source' ? new Float32Array(cells * 3) : null;

    // Pass 1: measure dither-aware block brightness (mean + peak) and collect
    // overall frame brightness so dark silhouettes and full-frame photos both
    // get an honest emission threshold.
    let sumFrameL = 0;
    let brightBlocks = 0;
    for (let my = 0; my < lh; my++) {
      const y0 = my * scale;
      const y1 = Math.min(h, y0 + scale);
      for (let mx = 0; mx < lw; mx++) {
        const x0 = mx * scale;
        const x1 = Math.min(w, x0 + scale);
        let sumL = 0, peakL = 0, sumR = 0, sumG = 0, sumB = 0;
        let peakR = 0, peakG = 0, peakB = 0, count = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const p = (y * w + x) * 4;
            const r = d[p], g = d[p + 1], b = d[p + 2];
            const lv = luma(r, g, b);
            sumL += lv;
            if (lv > peakL) { peakL = lv; peakR = r; peakG = g; peakB = b; }
            if (emitRGB) { sumR += r; sumG += g; sumB += b; }
            count++;
          }
        }
        const meanL = sumL / count / 255;
        const maxL = peakL / 255;
        // Mean captures solid mass while peak preserves sparse 1-bit dither
        // dots, spears and thin lightning cracks.
        const raw = 0.54 * meanL + 0.46 * maxL;
        const idx = my * lw + mx;
        rawL[idx] = raw;
        sumFrameL += meanL;
        if (meanL > 0.22) brightBlocks++;
        if (emitRGB) {
          const mr = 0.54 * (sumR / count) + 0.46 * peakR;
          const mg = 0.54 * (sumG / count) + 0.46 * peakG;
          const mb = 0.54 * (sumB / count) + 0.46 * peakB;
          emitRGB[idx * 3] = SRGB_TO_LINEAR[clampInt(Math.round(mr), 0, 255)];
          emitRGB[idx * 3 + 1] = SRGB_TO_LINEAR[clampInt(Math.round(mg), 0, 255)];
          emitRGB[idx * 3 + 2] = SRGB_TO_LINEAR[clampInt(Math.round(mb), 0, 255)];
        }
      }
    }

    // Adaptive threshold: on dark-ground graphics (avgL < 0.14) nearly all
    // bright pixels emit; on bright full-frame photos lift the floor above the
    // scene's midtones so only real highlights cast distinct rays instead of
    // turning the whole picture into flat fog.
    const avgFrameL = sumFrameL / cells;
    const brightRatio = brightBlocks / cells;
    const fullFrameFactor = clamp01((brightRatio - 0.22) / 0.48);
    const emitThresh = 0.04 + fullFrameFactor * clamp01(avgFrameL * 1.05 + 0.18) * 0.58;
    const invSpan = 1 / Math.max(0.18, 1 - emitThresh);
    // Sparse dark-ground subjects (e.g. thin 1-bit statues on black) get a
    // gentle lift so rays read clearly without crushing sparse dither midtones.
    const sparseBoost = 1 + (1 - fullFrameFactor) * 0.28;

    for (let i = 0; i < cells; i++) {
      const t = clamp01((rawL[i] - emitThresh) * invSpan);
      const e = fullFrameFactor > 0.25 ? t * t : t * Math.sqrt(Math.sqrt(t));
      emitL[i] = Math.min(1, e * sparseBoost);
      if (emitRGB) {
        emitRGB[i * 3] *= emitL[i];
        emitRGB[i * 3 + 1] *= emitL[i];
        emitRGB[i * 3 + 2] *= emitL[i];
      }
    }

    const minDim = Math.min(lw, lh);
    const tightBloom = emitL.slice();
    const tightR = Math.max(1, Math.round(minDim * 0.015));
    boxBlurGray(tightBloom, lw, lh, tightR);
    boxBlurGray(tightBloom, lw, lh, tightR);

    const wideBloom = emitL.slice();
    const wideR = Math.max(2, Math.round(minDim * 0.046));
    boxBlurGray(wideBloom, lw, lh, wideR);
    boxBlurGray(wideBloom, lw, lh, wideR);

    // One gentle blur pass keeps thin lines smooth across radial steps without
    // smearing away crisp silhouette gaps or sparse dithered figures.
    const raySmooth = Math.max(1, Math.round(minDim * 0.0045));
    boxBlurGray(emitL, lw, lh, raySmooth);

    const oxi = clampInt(Math.round(ox), 0, lw - 1);
    const oyi = clampInt(Math.round(oy), 0, lh - 1);
    const originEnergy = Math.max(
      wideBloom[oyi * lw + oxi] > 0 ? wideBloom[oyi * lw + oxi] : 0,
      tightBloom[oyi * lw + oxi] > 0 ? tightBloom[oyi * lw + oxi] : 0
    );

    // Seeded smooth angular dust-shaft texture: never cuts holes like the old
    // pie-slice mask, just adds gentle volumetric shaft separation (~30%) so
    // even smooth shields or bright skies break into unmistakable rays.
    const rayCount = 26;
    const raySeed = (rng() * 4294967296) >>> 0;
    const rayPhase = rng() * Math.PI * 2;
    const rayTable = new Float32Array(rayCount);
    for (let i = 0; i < rayCount; i++) {
      rayTable[i] = hash01(i, 0, raySeed);
    }

    const steps = 46;
    // Full-reach march back toward the origin so tall narrow portraits and
    // off-center silhouettes cast long, sweeping shafts all the way to the edge.
    const reach = 0.56 + 0.36 * k;
    const decayNear = 0.885;
    const decayFar = 0.960;
    const maxX = Math.max(ox, lw - 1 - ox);
    const maxY = Math.max(oy, lh - 1 - oy);
    const maxR = Math.max(1, Math.sqrt(maxX * maxX + maxY * maxY));
    const maxR2 = maxR * maxR;
    const field = new Float32Array(cells * 3);
    const invSteps = 1 / steps;
    // Make default 50% amount already crisp and unmistakable, while 0 stays 0.
    const kVis = 0.35 * k + 0.65 * Math.sqrt(k);
    const vBeamW = Math.max(1.0, minDim * 0.0068);
    const vBeamH = Math.max(10, lh * 0.46);
    const hBeamW = Math.max(6, lw * 0.11);
    const hBeamH = Math.max(1.0, minDim * 0.0052);

    let normNear = 0, normFar = 0, wn0 = 1, wf0 = 1;
    for (let s = 0; s < steps; s++) {
      normNear += wn0; normFar += wf0;
      wn0 *= decayNear; wf0 *= decayFar;
    }
    const invNormNear = 1 / normNear;
    const invNormFar = 1 / normFar;

    for (let y = 0; y < lh; y++) {
      const dy = y - oy;
      for (let x = 0; x < lw; x++) {
        const dx = x - ox;
        const dist2 = dx * dx + dy * dy;
        const dist = Math.sqrt(dist2);
        const rNorm = Math.min(1, dist / maxR);
        const stepDx = dx * reach;
        const stepDy = dy * reach;

        // Smooth coherent volumetric dust-shaft modulation around the origin.
        const angle = Math.atan2(dy, dx);
        const u = ((angle + Math.PI) / (Math.PI * 2)) * rayCount;
        const ui = Math.floor(u);
        const uf = u - ui;
        const smoothU = uf * uf * (3 - 2 * uf);
        const n0 = rayTable[((ui % rayCount) + rayCount) % rayCount];
        const n1 = rayTable[(((ui + 1) % rayCount) + rayCount) % rayCount];
        const dust = 0.66 + 0.34 * (n0 + (n1 - n0) * smoothU)
          + 0.08 * Math.sin(angle * 7 + rayPhase);

        // Deterministic Interleaved Gradient Noise jitter eliminates banding.
        const jFrac = (0.06711056 * x + 0.00583715 * y) % 1;
        const jitter = (52.9829189 * jFrac) % 1;
        const idx = y * lw + x;
        const at = idx * 3;
        const tight = tightBloom[idx] > 0 ? tightBloom[idx] : 0;
        const wide = wideBloom[idx] > 0 ? wideBloom[idx] : 0;
        // Generous radial carry so shafts reach cleanly across tall/wide frames.
        const radialCarry = 0.46 + 0.54 * Math.exp(-rNorm * rNorm * 1.15);

        let rOut = 0, gOut = 0, bOut = 0;
        if (style === 'source') {
          let accR = 0, accG = 0, accB = 0;
          let wf = 1;
          for (let s = 0; s < steps; s++) {
            const frac = (s + jitter) * invSteps;
            const sx = clampInt(Math.round(x - stepDx * frac), 0, lw - 1);
            const sy = clampInt(Math.round(y - stepDy * frac), 0, lh - 1);
            const sp = (sy * lw + sx) * 3;
            accR += emitRGB[sp] * wf;
            accG += emitRGB[sp + 1] * wf;
            accB += emitRGB[sp + 2] * wf;
            wf *= decayFar;
          }
          const core = Math.exp(-dist2 / (maxR2 * 0.008)) * (0.08 + 0.38 * originEnergy) * (1 - 0.55 * fullFrameFactor);
          const scaleGain = (2.65 * kVis) * radialCarry * dust * invNormFar;
          rOut = accR * scaleGain + emitRGB[at] * 0.25 * k + tight * 0.14 * k * (1 - 0.6 * fullFrameFactor) + core * k;
          gOut = accG * scaleGain + emitRGB[at + 1] * 0.25 * k + tight * 0.14 * k * (1 - 0.6 * fullFrameFactor) + core * k;
          bOut = accB * scaleGain + emitRGB[at + 2] * 0.25 * k + tight * 0.14 * k * (1 - 0.6 * fullFrameFactor) + core * k;
        } else if (style === 'prism') {
          let accR = 0, accG = 0, accB = 0;
          let wf = 1;
          for (let s = 0; s < steps; s++) {
            const baseFrac = (s + jitter) * invSteps;
            const fR = baseFrac;
            const fG = baseFrac * 0.80;
            const fB = baseFrac * 0.60;
            const sxR = clampInt(Math.round(x - stepDx * fR), 0, lw - 1);
            const syR = clampInt(Math.round(y - stepDy * fR), 0, lh - 1);
            const sxG = clampInt(Math.round(x - stepDx * fG), 0, lw - 1);
            const syG = clampInt(Math.round(y - stepDy * fG), 0, lh - 1);
            const sxB = clampInt(Math.round(x - stepDx * fB), 0, lw - 1);
            const syB = clampInt(Math.round(y - stepDy * fB), 0, lh - 1);
            const vR = emitL[syR * lw + sxR];
            const vG = emitL[syG * lw + sxG];
            const vB = emitL[syB * lw + sxB];
            if (vR > 0) accR += vR * wf;
            if (vG > 0) accG += vG * wf;
            if (vB > 0) accB += vB * wf;
            wf *= decayFar;
          }
          const core = Math.exp(-dist2 / (maxR2 * 0.008)) * (0.08 + 0.42 * originEnergy) * (1 - 0.55 * fullFrameFactor);
          const atten = radialCarry * dust * kVis;
          const rN = accR * invNormFar;
          const gN = accG * invNormFar;
          const bN = accB * invNormFar;
          const rS = rN * Math.sqrt(Math.sqrt(rN)) * 2.9 * atten;
          const gS = gN * Math.sqrt(Math.sqrt(gN)) * 2.65 * atten;
          const bS = bN * Math.sqrt(Math.sqrt(bN)) * 3.1 * atten;
          const bloomCut = 1 - 0.55 * fullFrameFactor;
          rOut = rS + tight * 0.22 * k * bloomCut + core * k;
          gOut = gS + tight * 0.19 * k * bloomCut + core * k;
          bOut = bS + tight * 0.30 * k * bloomCut + core * k;
        } else {
          let nearAcc = 0, farAcc = 0;
          let wn = 1, wf = 1;
          for (let s = 0; s < steps; s++) {
            const frac = (s + jitter) * invSteps;
            const sx = clampInt(Math.round(x - stepDx * frac), 0, lw - 1);
            const sy = clampInt(Math.round(y - stepDy * frac), 0, lh - 1);
            const v = emitL[sy * lw + sx];
            if (v > 0) {
              nearAcc += v * wn;
              farAcc += v * wf;
            }
            wn *= decayNear;
            wf *= decayFar;
          }
          const nearN = nearAcc * invNormNear;
          const farN = farAcc * invNormFar;
          // Gentle contrast curve keeps dark pockets deep while letting sparse
          // dithered figures and bright highlights both project crisp shafts.
          const nearShaft = nearN * Math.sqrt(Math.sqrt(nearN));
          const farShaft = farN * Math.sqrt(Math.sqrt(farN));
          const widePow = wide * Math.sqrt(wide) * (1 - 0.65 * fullFrameFactor);
          const tightScaled = tight * (1 - 0.55 * fullFrameFactor);

          if (style === 'solar') {
            const core = Math.exp(-dist2 / (maxR2 * 0.009)) * (0.10 + 0.55 * originEnergy) * (1 - 0.5 * fullFrameFactor);
            const inner = (nearShaft * 1.55 + tightScaled * 0.52 + core) * kVis;
            const outer = (farShaft * 2.45 * dust + widePow * 0.42) * radialCarry * kVis;
            rOut = inner * 1.0 + outer * 0.98;
            gOut = inner * 0.84 + outer * 0.46;
            bOut = inner * 0.40 + outer * 0.09;
          } else {
            // Euphoria: icy-white figure core -> orchid-violet inner halo ->
            // rich rose-magenta long radial shafts -> cool indigo edge rim ->
            // crisp vertical anamorphic flare & 4-point star glint.
            const flareBoost = (0.12 + 0.88 * originEnergy) * (1 - 0.35 * fullFrameFactor);
            const vBeamCore = Math.exp(-Math.abs(dx) / vBeamW) * Math.exp(-Math.abs(dy) / vBeamH) * flareBoost;
            const vBeamHalo = Math.exp(-Math.abs(dx) / (vBeamW * 3.6)) * Math.exp(-Math.abs(dy) / (vBeamH * 1.05)) * flareBoost;
            const hBeam = Math.exp(-Math.abs(dy) / hBeamH) * Math.exp(-Math.abs(dx) / hBeamW) * flareBoost * 0.18;

            const starDy = dy + lh * 0.19;
            const starAxis = Math.exp(-Math.abs(dx) / (vBeamW * 0.62)) * Math.exp(-Math.abs(starDy) / (lh * 0.032))
              + Math.exp(-Math.abs(starDy) / (vBeamW * 0.62)) * Math.exp(-Math.abs(dx) / (minDim * 0.022));
            const starGlint = starAxis * originEnergy * (1 - 0.45 * fullFrameFactor) * 0.88;

            const core = Math.exp(-dist2 / (maxR2 * 0.0065)) * flareBoost * (1 - 0.5 * fullFrameFactor);
            const shaftBoost = 1 + 0.42 * fullFrameFactor;
            const hot = (nearShaft * 0.56 + tightScaled * 0.32 + core * 0.38 + vBeamCore * 0.80 + hBeam + starGlint) * kVis;
            const roseShaft = (farShaft * 2.55 * shaftBoost * dust + widePow * 0.36 + vBeamHalo * 0.32) * radialCarry * kVis;
            const indigoRim = (tightScaled * 0.42 + nearShaft * 0.54 * dust) * (0.45 + 0.55 * rNorm) * kVis;

            rOut = hot * 0.94 + roseShaft * 0.86 + indigoRim * 0.28;
            gOut = hot * 0.86 + roseShaft * 0.22 + indigoRim * 0.28;
            bOut = hot * 1.00 + roseShaft * 0.46 + indigoRim * 0.98;
          }
        }

        // Soft filmic shoulder keeps bright cores incandescent without washing
        // out midtone detail or clipping violet/rose/gold chromatic shafts.
        const shoulder = 0.18 + 0.28 * fullFrameFactor;
        field[at] = rOut / (1 + shoulder * rOut);
        field[at + 1] = gOut / (1 + shoulder * gOut);
        field[at + 2] = bOut / (1 + shoulder * bOut);
      }
    }

    // Bilinear upsample into linear light, with a subtle horizontal chromatic
    // dispersion on bright edges in Euphoria and Prismatic modes.
    const chromaShift = (style === 'euphoria' || style === 'prism') ? Math.max(1, Math.round(k * 1.5)) : 0;
    const srcCopy = chromaShift ? d.slice() : null;
    for (let y = 0; y < h; y++) {
      const sy = (y / Math.max(1, h - 1)) * (lh - 1);
      const y0 = Math.floor(sy), y1 = Math.min(lh - 1, y0 + 1), fy = sy - y0;
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const sx = (x / Math.max(1, w - 1)) * (lw - 1);
        const x0 = Math.floor(sx), x1 = Math.min(lw - 1, x0 + 1), fx = sx - x0;
        const p00 = (y0 * lw + x0) * 3, p10 = (y0 * lw + x1) * 3;
        const p01 = (y1 * lw + x0) * 3, p11 = (y1 * lw + x1) * 3;
        const p = (rowOff + x) * 4;
        for (let c = 0; c < 3; c++) {
          const a = field[p00 + c] + (field[p10 + c] - field[p00 + c]) * fx;
          const b = field[p01 + c] + (field[p11 + c] - field[p01 + c]) * fx;
          const add = a + (b - a) * fy;
          let baseByte = d[p + c];
          if (srcCopy && c !== 1) {
            const oxs = c === 0 ? Math.max(0, x - chromaShift) : Math.min(w - 1, x + chromaShift);
            const shifted = srcCopy[(rowOff + oxs) * 4 + c];
            baseByte = clampInt(Math.round(baseByte * (1 - 0.34 * k) + shifted * (0.34 * k)), 0, 255);
          }
          const lit = SRGB_TO_LINEAR[baseByte] + add;
          d[p + c] = lit <= 0 ? 0 : lit >= 1 ? 255 : LINEAR_TO_SRGB[(lit * 4096) | 0];
        }
      }
    }
  }

  // Riso misprint: two rotated halftone plates, each sampled through a small
  // rigid offset, then overprinted via subtractive ink blending on warm paper
  // stock so dark artwork stays punchy and registration slip reads cleanly.
  function glitchRiso(d, w, h, amount, rng, mode) {
    const k = amount / 100;
    if (k <= 0 || w < 2 || h < 2) return;
    const src = d.slice();
    const shift = Math.max(1, Math.round(1 + k * 3.5));
    const paper = [245, 237, 220];
    let ink1 = [24, 74, 152];
    let ink2 = [242, 72, 118];
    let twoPlate = true;
    if (mode === 'ink') {
      ink1 = [18, 20, 26];
      twoPlate = false;
    } else if (mode === 'sunburst') {
      ink1 = [0, 126, 138];
      ink2 = [245, 166, 35];
    } else if (mode === 'crimson') {
      ink1 = [20, 22, 30];
      ink2 = [226, 52, 64];
    }
    const cosA = Math.cos(0.26), sinA = Math.sin(0.26);
    const cosB = Math.cos(1.31), sinB = Math.sin(1.31);
    const cellA = 4.2, cellB = 5.1;
    const spot = function (x, y, cos, sin, cell) {
      const u = (x * cos + y * sin) / cell;
      const v = (-x * sin + y * cos) / cell;
      const fx = u - Math.floor(u) - 0.5;
      const fy = v - Math.floor(v) - 0.5;
      return Math.min(1, Math.sqrt(fx * fx + fy * fy) * 1.414);
    };
    const mix = k * 0.88;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const ax = clampInt(x + shift, 0, w - 1);
        const bx = clampInt(x - shift, 0, w - 1);
        const by = clampInt(y + shift, 0, h - 1);
        const a = (y * w + ax) * 4;
        const b = (by * w + bx) * 4;
        const covA = 1 - luma(src[a], src[a + 1], src[a + 2]) / 255;
        const covB = 1 - luma(src[b], src[b + 1], src[b + 2]) / 255;
        const plateA = clamp01((covA - spot(x, y, cosA, sinA, cellA)) * 5.2) * (twoPlate ? 0.86 : 0.94);
        const plateB = twoPlate ? clamp01((covB - spot(x, y, cosB, sinB, cellB)) * 5.2) * 0.72 : 0;
        // Subtractive overprint: start on warm stock tinted lightly by source,
        // then multiply each ink plate so overlapping plates darken richly.
        let r = (src[p] * 0.28 + paper[0] * 0.72) / 255;
        let g = (src[p + 1] * 0.28 + paper[1] * 0.72) / 255;
        let bl = (src[p + 2] * 0.28 + paper[2] * 0.72) / 255;
        r *= (1 - plateA) + (ink1[0] / 255) * plateA;
        g *= (1 - plateA) + (ink1[1] / 255) * plateA;
        bl *= (1 - plateA) + (ink1[2] / 255) * plateA;
        if (twoPlate) {
          r *= (1 - plateB) + (ink2[0] / 255) * plateB;
          g *= (1 - plateB) + (ink2[1] / 255) * plateB;
          bl *= (1 - plateB) + (ink2[2] / 255) * plateB;
        }
        const fr = (src[a] - src[p]) * 0.14;
        const fb = (src[b + 2] - src[p + 2]) * 0.14;
        d[p] = clamp255(src[p] * (1 - mix) + (r * 255 + fr) * mix);
        d[p + 1] = clamp255(src[p + 1] * (1 - mix) + (g * 255) * mix);
        d[p + 2] = clamp255(src[p + 2] * (1 - mix) + (bl * 255 + fb) * mix);
      }
    }
  }

  // A CRT phosphor layer: scanline beam, RGB phosphor triad (aperture grille,
  // shadow mask or arcade slot mask), luminance compensation so the mask stays
  // vibrant instead of dim, and horizontal phosphor halation on highlights.
  function glitchPhosphor(d, w, h, amount, rng, mode) {
    const k = amount / 100;
    if (k <= 0) return;
    const src = d.slice();
    const bleed = Math.max(1, Math.round(1 + k * 2));
    const isShadow = mode === 'shadow';
    const isSlot = mode === 'slot';
    const boost = 1 + k * 0.34;
    for (let y = 0; y < h; y++) {
      const scan = 1 - k * 0.36 * (0.5 + 0.5 * Math.cos(y * Math.PI));
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const p = (rowOff + x) * 4;
        const xr = clampInt(x + bleed, 0, w - 1);
        const xb = clampInt(x - bleed, 0, w - 1);
        const xl = clampInt(x - 1, 0, w - 1);
        const xrn = clampInt(x + 1, 0, w - 1);
        const triad = isShadow ? (x + (y & 1)) % 3 : x % 3;
        let mr = 1.12, mg = 1.12, mb = 1.12;
        if (triad === 0) { mg = 0.44; mb = 0.44; }
        else if (triad === 1) { mr = 0.44; mb = 0.44; }
        else { mr = 0.44; mg = 0.44; }
        // Slot mask adds horizontal dark slot dividers every 4th row,
        // staggered by 2 rows on alternate triad columns.
        let slotGain = 1;
        if (isSlot) {
          const colGroup = Math.floor(x / 3);
          if (((y + (colGroup & 1) * 2) & 3) === 3) slotGain = 1 - k * 0.58;
        }
        const dim = 1 - k;
        const pr = (rowOff + xr) * 4;
        const pb = (rowOff + xb) * 4;
        const pl = (rowOff + xl) * 4;
        const pn = (rowOff + xrn) * 4;
        // Bright subpixels bloom slightly across adjacent phosphor dots.
        const haloR = Math.max(0, (src[pl] + src[pn]) * 0.5 - 150) * 0.35 * k;
        const haloG = Math.max(0, (src[pl + 1] + src[pn + 1]) * 0.5 - 150) * 0.35 * k;
        const haloB = Math.max(0, (src[pl + 2] + src[pn + 2]) * 0.5 - 150) * 0.35 * k;
        d[p] = clamp255((src[pr] * (dim + mr * k) * boost + haloR) * scan * slotGain);
        d[p + 1] = clamp255((src[p + 1] * (dim + mg * k) * boost + haloG) * scan * slotGain);
        d[p + 2] = clamp255((src[pb + 2] * (dim + mb * k) * boost + haloB) * scan * slotGain);
      }
    }
  }

  // Guilloche: polar and wave distance fields drawn as anti-aliased security
  // engraving lines, lightened on dark paper and darkened on light.
  function glitchGuilloche(d, w, h, amount, rng, mode, frame, origin) {
    const k = amount / 100;
    if (k <= 0 || w < 2 || h < 2) return;
    const src = d.slice();
    const style = mode || 'rosette';
    const cx = ((origin ? origin.x : 50) / 100) * (w - 1);
    const cy = ((origin ? origin.y : 50) / 100) * (h - 1);
    const min = Math.min(w, h);
    const base = min * 0.31;
    const width = Math.max(0.8, min * 0.0022);
    const phase = rng() * Math.PI * 2;
    const lightInk = [236, 242, 255];
    const darkInk = [8, 10, 16];
    const outer = base * 1.06;
    const outer2 = outer * outer;
    const fade = function (dist) {
      const t = clamp01((dist - width * 0.35) / (width * 1.4));
      return 1 - t * t * (3 - 2 * t);
    };
    const freqX = (Math.PI * 2) / Math.max(24, w * 0.32);
    const ribbonAmp = Math.max(6, min * 0.06);
    const bandStep = Math.max(10, min * 0.075);

    for (let y = 0; y < h; y++) {
      const dy = y - cy;
      for (let x = 0; x < w; x++) {
        const dx = x - cx;
        let line = 0;
        if (style === 'banknote') {
          // Interlocking sinusoidal security ribbons anchored vertically to cy.
          const wave1 = Math.sin(dx * freqX + phase) * ribbonAmp;
          const wave2 = Math.sin(dx * freqX * 1.5 - phase * 0.7) * (ribbonAmp * 0.72);
          for (let s = -3; s <= 3; s++) {
            const centerY = s * bandStep + (s & 1 ? wave2 : wave1);
            line = Math.max(line, fade(Math.abs(dy - centerY)) * (1 - Math.abs(s) * 0.08));
            const counterY = s * bandStep - wave1 * 0.65;
            line = Math.max(line, fade(Math.abs(dy - counterY)) * 0.65);
          }
        } else if (style === 'orbital') {
          if (dx * dx + dy * dy > outer2 * 1.35) continue;
          const rho = Math.sqrt(dx * dx + dy * dy);
          const theta = Math.atan2(dy, dx);
          for (let ring = 0; ring < 7; ring++) {
            const r0 = base * (0.14 + ring * 0.14);
            const wobble = base * (0.04 + ring * 0.008) * Math.cos((5 + ring * 2) * theta + phase * (ring & 1 ? -1 : 1));
            line = Math.max(line, fade(Math.abs(rho - (r0 + wobble))) * (0.95 - ring * 0.05));
          }
        } else {
          if (dx * dx + dy * dy > outer2) continue;
          const rho = Math.sqrt(dx * dx + dy * dy);
          const theta = Math.atan2(dy, dx);
          for (let ring = 0; ring < 5; ring++) {
            const radius = base * (0.36 + ring * 0.14) +
              base * 0.075 * Math.sin(7 * theta + phase + ring * 0.8);
            line = Math.max(line, fade(Math.abs(rho - radius)));
          }
          for (let ring = 0; ring < 4; ring++) {
            const inner = base * (0.1 + ring * 0.08) +
              base * 0.045 * Math.sin(11 * theta - phase + ring * 0.5);
            line = Math.max(line, fade(Math.abs(rho - inner)) * 0.8);
          }
        }
        if (line <= 0) continue;
        const p = (y * w + x) * 4;
        const ink = luma(src[p], src[p + 1], src[p + 2]) > 128 ? darkInk : lightInk;
        const mix = line * k * 0.92;
        d[p] = clamp255(src[p] * (1 - mix) + ink[0] * mix);
        d[p + 1] = clamp255(src[p + 1] * (1 - mix) + ink[1] * mix);
        d[p + 2] = clamp255(src[p + 2] * (1 - mix) + ink[2] * mix);
      }
    }
  }

  // Epsilon glow: inspired by Studio AAA's Dither Boy signature post-process.
  // Builds a dither-preserving thresholded two-octave bloom pyramid (tight
  // inner halo + wide atmospheric glow) in linear light so bright dither dots
  // radiate dreamy energy while dark grounds stay deep and pixel dots stay
  // crisp underneath.
  function glitchEpsilonGlow(d, w, h, amount, rng, mode) {
    const k = amount / 100;
    if (k <= 0 || w < 2 || h < 2) return;
    const style = mode || 'aura';
    const scale = 2;
    const lw = Math.max(2, Math.ceil(w / scale));
    const lh = Math.max(2, Math.ceil(h / scale));
    const tight = new Float32Array(lw * lh * 3);

    // Thresholded dither-aware emitter map (blends block mean + peak so fine
    // 1-bit dithers and outlines bloom cleanly without disappearing).
    for (let my = 0; my < lh; my++) {
      const y0 = my * scale, y1 = Math.min(h, y0 + scale);
      for (let mx = 0; mx < lw; mx++) {
        const x0 = mx * scale, x1 = Math.min(w, x0 + scale);
        let sr = 0, sg = 0, sb = 0, pr = 0, pg = 0, pb = 0, peakL = 0, count = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const p = (y * w + x) * 4;
            const r = d[p], g = d[p + 1], b = d[p + 2];
            sr += r; sg += g; sb += b; count++;
            const lv = luma(r, g, b);
            if (lv > peakL) { peakL = lv; pr = r; pg = g; pb = b; }
          }
        }
        const mr = 0.6 * (sr / count) + 0.4 * pr;
        const mg = 0.6 * (sg / count) + 0.4 * pg;
        const mb = 0.6 * (sb / count) + 0.4 * pb;
        const lv = luma(mr, mg, mb) / 255;
        const thresh = style === 'halation' ? 0.34 : 0.14;
        const knee = clamp01((lv - thresh) / (1 - thresh));
        const gate = knee * knee * (3 - 2 * knee);
        const at = (my * lw + mx) * 3;
        tight[at] = mr * gate;
        tight[at + 1] = mg * gate;
        tight[at + 2] = mb * gate;
      }
    }

    // Quarter-res octave for wide atmospheric diffusion.
    const qw = Math.max(2, Math.ceil(lw / 2));
    const qh = Math.max(2, Math.ceil(lh / 2));
    const wide = new Float32Array(qw * qh * 3);
    for (let qy = 0; qy < qh; qy++) {
      const y0 = qy * 2, y1 = Math.min(lh, y0 + 2);
      for (let qx = 0; qx < qw; qx++) {
        const x0 = qx * 2, x1 = Math.min(lw, x0 + 2);
        let r = 0, g = 0, b = 0, c = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const at = (y * lw + x) * 3;
            r += tight[at]; g += tight[at + 1]; b += tight[at + 2]; c++;
          }
        }
        const qat = (qy * qw + qx) * 3;
        wide[qat] = r / c; wide[qat + 1] = g / c; wide[qat + 2] = b / c;
      }
    }

    const rTight = Math.max(1, Math.round(Math.min(lw, lh) * (0.01 + 0.014 * k)));
    const rWide = Math.max(2, Math.round(Math.min(qw, qh) * (0.032 + 0.048 * k)));
    boxBlurRGB(tight, lw, lh, rTight);
    boxBlurRGB(tight, lw, lh, rTight);
    boxBlurRGB(wide, qw, qh, rWide);
    boxBlurRGB(wide, qw, qh, rWide);

    const chroma = (style === 'neon' || style === 'aura') ? Math.max(1, Math.round(k * 2.2)) : 0;
    const gain = 0.35 + k * 1.15;

    for (let y = 0; y < h; y++) {
      const ty = (y / Math.max(1, h - 1)) * (lh - 1);
      const ty0 = Math.floor(ty), ty1 = Math.min(lh - 1, ty0 + 1), tfy = ty - ty0;
      const qy = (y / Math.max(1, h - 1)) * (qh - 1);
      const qy0 = Math.floor(qy), qy1 = Math.min(qh - 1, qy0 + 1), qfy = qy - qy0;
      for (let x = 0; x < w; x++) {
        const tx = (x / Math.max(1, w - 1)) * (lw - 1);
        const tx0 = Math.floor(tx), tx1 = Math.min(lw - 1, tx0 + 1), tfx = tx - tx0;
        const qx = (x / Math.max(1, w - 1)) * (qw - 1);
        const qx0 = Math.floor(qx), qx1 = Math.min(qw - 1, qx0 + 1), qfx = qx - qx0;

        const tp00 = (ty0 * lw + tx0) * 3, tp10 = (ty0 * lw + tx1) * 3;
        const tp01 = (ty1 * lw + tx0) * 3, tp11 = (ty1 * lw + tx1) * 3;
        const qp00 = (qy0 * qw + qx0) * 3, qp10 = (qy0 * qw + qx1) * 3;
        const qp01 = (qy1 * qw + qx0) * 3, qp11 = (qy1 * qw + qx1) * 3;

        let tR = 0, tG = 0, tB = 0, wR = 0, wG = 0, wB = 0;
        for (let c = 0; c < 3; c++) {
          const ta = tight[tp00 + c] + (tight[tp10 + c] - tight[tp00 + c]) * tfx;
          const tb = tight[tp01 + c] + (tight[tp11 + c] - tight[tp01 + c]) * tfx;
          const tv = SRGB_TO_LINEAR[clampInt(Math.round(ta + (tb - ta) * tfy), 0, 255)];
          const qa = wide[qp00 + c] + (wide[qp10 + c] - wide[qp00 + c]) * qfx;
          const qb = wide[qp01 + c] + (wide[qp11 + c] - wide[qp01 + c]) * qfx;
          const wv = SRGB_TO_LINEAR[clampInt(Math.round(qa + (qb - qa) * qfy), 0, 255)];
          if (c === 0) { tR = tv; wR = wv; }
          else if (c === 1) { tG = tv; wG = wv; }
          else { tB = tv; wB = wv; }
        }

        let addR, addG, addB;
        if (style === 'aura') {
          const tL = 0.2126 * tR + 0.7152 * tG + 0.0722 * tB;
          const wL = 0.2126 * wR + 0.7152 * wG + 0.0722 * wB;
          addR = (tR * 0.55 + tL * 0.42 + wL * 0.78) * gain;
          addG = (tG * 0.50 + tL * 0.18 + wL * 0.24) * gain;
          addB = (tB * 0.58 + tL * 0.52 + wL * 0.92) * gain;
        } else if (style === 'halation') {
          const wL = 0.2126 * wR + 0.7152 * wG + 0.0722 * wB;
          addR = (tR * 0.52 + wL * 1.15) * gain;
          addG = (tG * 0.36 + wL * 0.26) * gain;
          addB = (tB * 0.24 + wL * 0.07) * gain;
        } else if (style === 'neon') {
          const txR = clampInt(tx0 - chroma, 0, lw - 1);
          const txB = clampInt(tx0 + chroma, 0, lw - 1);
          const sR = SRGB_TO_LINEAR[clampInt(Math.round(tight[(ty0 * lw + txR) * 3]), 0, 255)];
          const sB = SRGB_TO_LINEAR[clampInt(Math.round(tight[(ty0 * lw + txB) * 3 + 2]), 0, 255)];
          addR = (sR * 0.85 + wR * 0.72) * gain;
          addG = (tG * 0.72 + wG * 0.58) * gain;
          addB = (sB * 0.90 + wB * 0.78) * gain;
        } else {
          addR = (tR * 0.72 + wR * 0.62) * gain;
          addG = (tG * 0.72 + wG * 0.62) * gain;
          addB = (tB * 0.72 + wB * 0.62) * gain;
        }

        const p = (y * w + x) * 4;
        const rL = SRGB_TO_LINEAR[d[p]] + addR;
        const gL = SRGB_TO_LINEAR[d[p + 1]] + addG;
        const bL = SRGB_TO_LINEAR[d[p + 2]] + addB;
        d[p] = rL <= 0 ? 0 : rL >= 1 ? 255 : LINEAR_TO_SRGB[(rL * 4096) | 0];
        d[p + 1] = gL <= 0 ? 0 : gL >= 1 ? 255 : LINEAR_TO_SRGB[(gL * 4096) | 0];
        d[p + 2] = bL <= 0 ? 0 : bL >= 1 ? 255 : LINEAR_TO_SRGB[(bL * 4096) | 0];
      }
    }
  }

  // Modulation lines: inspired by Studio AAA's Dither Boy Modulation Lines
  // workflow. Converts luminance into frequency/phase-modulated scanwave lines
  // (horizontal waves, vertical synth tracks, contour bands or orbital pulse).
  function glitchModulation(d, w, h, amount, rng, mode, frame) {
    const k = amount / 100;
    if (k <= 0 || w < 2 || h < 2) return;
    const src = d.slice();
    const style = mode || 'waves';
    const phase = (frame || 0) * 0.28 + rng() * Math.PI * 2;
    const minDim = Math.min(w, h);
    const pitch = Math.max(4, Math.round(minDim * (0.016 - 0.005 * k)));
    const cx = w * 0.5, cy = h * 0.5;
    const freqScale = (Math.PI * 2) / pitch;
    for (let y = 0; y < h; y++) {
      const dy = y - cy;
      const rowOff = y * w;
      for (let x = 0; x < w; x++) {
        const p = (rowOff + x) * 4;
        const sr = src[p], sg = src[p + 1], sb = src[p + 2];
        const lv = luma(sr, sg, sb) / 255;
        let carrier;
        if (style === 'vertical') {
          const disp = (lv - 0.5) * pitch * (0.85 + 0.9 * k);
          carrier = Math.sin((x + disp) * freqScale + Math.sin(y * 0.045 + phase) * 1.4);
        } else if (style === 'contour') {
          const bands = 6 + k * 14;
          carrier = Math.sin(lv * Math.PI * 2 * bands + (x + y) * 0.03 + phase);
        } else if (style === 'orb') {
          const dx = x - cx;
          const r = Math.sqrt(dx * dx + dy * dy);
          carrier = Math.sin((r + lv * pitch * 2.2) * freqScale - phase);
        } else {
          // Signal waves: horizontal oscilloscope lines whose phase and duty
          // cycle bend with pixel luminance.
          const disp = (lv - 0.5) * pitch * (0.95 + 1.1 * k);
          carrier = Math.sin((y + disp) * freqScale + Math.sin(x * 0.04 + phase) * 1.1);
        }
        // Threshold width widens in bright regions and thins into crisp dark
        // signal gaps in shadows.
        const duty = 0.72 - lv * 1.25;
        const trace = clamp01((carrier - duty) * 2.8);
        const boost = 0.08 + trace * (0.92 + 0.35 * lv);
        const mix = k * 0.92;
        d[p] = clamp255(sr * (1 - mix) + sr * boost * mix);
        d[p + 1] = clamp255(sg * (1 - mix) + sg * boost * mix);
        d[p + 2] = clamp255(sb * (1 - mix) + sb * boost * mix);
      }
    }
  }

  // Neo glow: a light-only highlight treatment. It never draws characters:
  // Glyphwright owns shape cells and Glyph Foundry owns type. The four mode ids
  // stay from earlier recipes, so saved recipes keep loading; the modes now
  // choose a colour grade and a cheap light texture instead of a glyph set.
  function glitchNeoGlow(d, w, h, amount, rng, mode) {
    const k = amount / 100;
    if (k <= 0 || w < 2 || h < 2) return;
    const src = d.slice();
    const style = mode || 'ascii';
    const cell = 6;
    const cw = Math.ceil(w / cell);
    const ch = Math.ceil(h / cell);
    const cellGlow = new Float32Array(cw * ch * 3);

    for (let cy = 0; cy < ch; cy++) {
      const y0 = cy * cell, y1 = Math.min(h, y0 + cell);
      for (let cx = 0; cx < cw; cx++) {
        const x0 = cx * cell, x1 = Math.min(w, x0 + cell);
        let sr = 0, sg = 0, sb = 0, count = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const p = (y * w + x) * 4;
            sr += src[p]; sg += src[p + 1]; sb += src[p + 2]; count++;
          }
        }
        const mr = sr / count, mg = sg / count, mb = sb / count;
        const lv = luma(mr, mg, mb) / 255;
        const active = clamp01((lv - 0.14) / 0.86);
        let gr, gg, gb;
        if (style === 'matrix') { gr = 38; gg = 190 + lv * 55; gb = 82; }
        else if (style === 'cyber') { gr = lv > 0.55 ? 255 : 48; gg = lv > 0.55 ? 96 : 224; gb = 255; }
        else if (style === 'medieval') { gr = 246; gg = 190 + lv * 40; gb = 112 + lv * 52; }
        else { gr = 180 + lv * 65; gg = 210 + lv * 40; gb = 255; }
        const at = (cy * cw + cx) * 3;
        cellGlow[at] = gr * active;
        cellGlow[at + 1] = gg * active;
        cellGlow[at + 2] = gb * active;

        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const p = (y * w + x) * 4;
            const px = clamp01((luma(src[p], src[p + 1], src[p + 2]) / 255 - 0.10) / 0.90);
            // Cheap non-glyph textures: scanlines, a vertical split, or a
            // deterministic vellum grain. None of them form a character.
            let weigh = 1;
            if (style === 'matrix' && (y & 2) === 0) weigh = 0.72;
            else if (style === 'cyber') weigh = (x & 1) ? 0.88 : 1;
            else if (style === 'medieval') weigh = 0.90 + ((x * 3 + y * 5) & 7) * 0.0125;
            const glow = active * (0.35 + 0.65 * px) * k;
            const tint = Math.min(0.94, 1.35 * glow * weigh);
            d[p] = clamp255(src[p] * (1 - tint) + gr * tint);
            d[p + 1] = clamp255(src[p + 1] * (1 - tint) + gg * tint);
            d[p + 2] = clamp255(src[p + 2] * (1 - tint) + gb * tint);
          }
        }
      }
    }

    // Coarse cell-grid bloom adds the signature Neo Glow radiance cheaply.
    const blurR = Math.max(1, Math.round(Math.min(cw, ch) * 0.04));
    boxBlurRGB(cellGlow, cw, ch, blurR);
    boxBlurRGB(cellGlow, cw, ch, blurR);
    const haloGain = 0.22 * k;
    for (let y = 0; y < h; y++) {
      const fy = (y / Math.max(1, h - 1)) * (ch - 1);
      const y0 = Math.floor(fy), y1 = Math.min(ch - 1, y0 + 1), wy = fy - y0;
      for (let x = 0; x < w; x++) {
        const fx = (x / Math.max(1, w - 1)) * (cw - 1);
        const x0 = Math.floor(fx), x1 = Math.min(cw - 1, x0 + 1), wx = fx - x0;
        const p00 = (y0 * cw + x0) * 3, p10 = (y0 * cw + x1) * 3;
        const p01 = (y1 * cw + x0) * 3, p11 = (y1 * cw + x1) * 3;
        const p = (y * w + x) * 4;
        for (let c = 0; c < 3; c++) {
          const a = cellGlow[p00 + c] + (cellGlow[p10 + c] - cellGlow[p00 + c]) * wx;
          const b = cellGlow[p01 + c] + (cellGlow[p11 + c] - cellGlow[p01 + c]) * wx;
          const bi = clampInt(Math.round(a + (b - a) * wy), 0, 255);
          const lit = SRGB_TO_LINEAR[d[p + c]] + SRGB_TO_LINEAR[bi] * haloGain;
          d[p + c] = lit <= 0 ? 0 : lit >= 1 ? 255 : LINEAR_TO_SRGB[(lit * 4096) | 0];
        }
      }
    }
  }

  // Paper distress: inspired by Studio AAA's Printer Trash / Paper Texture and
  // Dread.jpg's distressed punk print workflows. Procedural fibers, xerox toner
  // dust, vertical roller streaks and aged stock tint — 100% deterministic.
  function glitchPaperDistress(d, w, h, amount, rng, mode) {
    const k = amount / 100;
    if (k <= 0 || w < 2 || h < 2) return;
    const style = mode || 'photocopy';
    const seedA = (rng() * 4294967296) >>> 0;
    const seedB = (rng() * 4294967296) >>> 0;
    const creaseX = Math.floor((0.28 + rng() * 0.44) * w);
    const creaseY = Math.floor((0.32 + rng() * 0.36) * h);
    const streak = new Float32Array(w);
    for (let x = 0; x < w; x++) {
      const h1 = hash01(x, 0, seedA);
      streak[x] = h1 > 0.94 ? (h1 - 0.94) * 14 : 0;
    }
    const dustProb = (style === 'photocopy' ? 0.018 : 0.008) * k;
    for (let y = 0; y < h; y++) {
      const rowOff = y * w;
      const creaseV = Math.exp(-Math.abs(y - creaseY) / 2.2) * (style === 'parchment' ? 0.24 : 0.14) * k;
      for (let x = 0; x < w; x++) {
        const p = (rowOff + x) * 4;
        let r = d[p], g = d[p + 1], b = d[p + 2];
        const grain = (valueNoise(x, y, seedA, 6) / 255 - 0.5) * 44 * k;
        const fiber = (valueNoise(x * 3, y >> 1, seedB, 10) / 255 - 0.5) * 26 * k;
        const creaseH = Math.exp(-Math.abs(x - creaseX) / 2.2) * (style === 'parchment' ? 0.20 : 0.12) * k;
        const crease = Math.max(creaseV, creaseH);

        if (style === 'parchment') {
          // Warm aged vellum tint + fibrous grain + fold shadow.
          const tint = 0.26 * k;
          r = r * (1 - tint) + 232 * tint + grain * 0.7 + fiber;
          g = g * (1 - tint) + 214 * tint + grain * 0.65 + fiber * 0.9;
          b = b * (1 - tint) + 178 * tint + grain * 0.55 + fiber * 0.75;
          r *= (1 - crease); g *= (1 - crease * 1.05); b *= (1 - crease * 1.15);
        } else if (style === 'halftone-tear') {
          // High-contrast zine distress: paper speckles eat into solid ink and
          // roller streaks scuff the shadows.
          const sc = (streak[x] * 38 + grain + fiber * 1.2) * k;
          const lv = luma(r, g, b);
          const tear = hash01(x, y, seedB) < dustProb * 1.4 ? (lv > 128 ? -110 : 120) * k : 0;
          r += sc + tear; g += sc + tear; b += sc + tear;
          r *= (1 - crease); g *= (1 - crease); b *= (1 - crease);
        } else {
          // Printer trash (photocopy): crisp xerox grit, vertical drum lines,
          // stray white & black toner specks.
          const drum = streak[x] * 48 * k;
          const speckHash = hash01(x, y, seedB);
          let speck = 0;
          if (speckHash < dustProb) speck = 175 * k;
          else if (speckHash > 1 - dustProb * 0.85) speck = -165 * k;
          const delta = grain * 0.9 + fiber * 0.5 + drum + speck;
          r = (r + delta) * (1 - crease);
          g = (g + delta) * (1 - crease);
          b = (b + delta) * (1 - crease);
        }
        d[p] = clamp255(r);
        d[p + 1] = clamp255(g);
        d[p + 2] = clamp255(b);
      }
    }
  }

  const GLITCH_FNS = {
    aberration: glitchAberration,
    blocks: glitchBlocks,
    scanlines: glitchScanlines,
    grain: glitchGrain,
    pixelsort: glitchPixelSort,
    wave: glitchWave,
    drip: glitchDrip,
    kaleidoscope: glitchKaleidoscope,
    deadpixels: glitchDeadPixels,
    vignette: glitchVignette,
    crt: glitchCRT,
    ripple: glitchRipple,
    starfield: glitchStarfield,
    tracking: glitchTracking,
    channelroll: glitchChannelRoll,
    temporal: glitchTemporal,
    shapepress: glitchShapePress,
    crepuscular: glitchCrepuscular,
    riso: glitchRiso,
    phosphor: glitchPhosphor,
    guilloche: glitchGuilloche,
    epsilonglow: glitchEpsilonGlow,
    modulation: glitchModulation,
    neoglow: glitchNeoGlow,
    paperdistress: glitchPaperDistress,
  };

  // ---- glow ----

  function applyGlow(rgba, w, h, radius, intensity) {
    if (radius <= 0 || intensity <= 0) return rgba;
    const r = Math.max(1, Math.round(radius));
    const glow = new Float32Array(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      glow[i * 3] = rgba[i * 4];
      glow[i * 3 + 1] = rgba[i * 4 + 1];
      glow[i * 3 + 2] = rgba[i * 4 + 2];
    }
    boxBlurRGB(glow, w, h, r);
    boxBlurRGB(glow, w, h, r);
    const k = intensity / 100;
    for (let i = 0; i < w * h; i++) {
      for (let c = 0; c < 3; c++) {
        // Light adds in linear space, so a glow keeps its hue instead of
        // drifting towards white.
        const a = SRGB_TO_LINEAR[rgba[i * 4 + c]];
        const bi = clampInt(Math.round(glow[i * 3 + c]), 0, 255);
        rgba[i * 4 + c] = linearToSrgb255(a + SRGB_TO_LINEAR[bi] * k);
      }
    }
    return rgba;
  }

  // ---- colour counting ----

  // 24-bit bitset (2 MiB, reused): bounded memory even for a 1600×1600 render.
  let colorBits = null;
  function countColorsRGB(rgb) {
    if (!colorBits) colorBits = new Uint8Array(1 << 21);
    else colorBits.fill(0);
    let count = 0;
    const n = rgb.length / 3;
    for (let i = 0; i < n; i++) {
      const p = rgb[i * 3] << 16 | rgb[i * 3 + 1] << 8 | rgb[i * 3 + 2];
      const byte = p >> 3, bit = 1 << (p & 7);
      if (!(colorBits[byte] & bit)) { colorBits[byte] |= bit; count++; }
    }
    return count;
  }

  // ---- settings + pipeline ----

  const ALPHA_MODES = ['matte', 'sharpen', 'keep'];

  const DEFAULT_SETTINGS = {
    algorithm: 'floyd-steinberg',
    palette: 'bw',
    pixelSize: 2,
    threshold: 128,
    seed: 20261008,
    ditherStrength: 100,
    serpentine: false,
    screen: { smooth: 3, flow: 60, streak: 0 },
    woodcut: { scale: 1, threshold: 128, spacing: 5, weight: 55, roughness: 32, curve: 62, angle: 35 },
    motion: { anchor: 'screen', x: 0, y: 0, turn: 0, pivotX: 50, pivotY: 50, fps: 12, temporal: 'shimmer' },
    screenShift: 0,
    frameIndex: 0,
    alphaMode: 'matte',
    toneMap: 'none',
    toneInk: [0, 0, 0],
    tonePaper: [255, 255, 255],
    adjustments: { black: 0, white: 255, gamma: 1, brightness: 1, contrast: 1, saturation: 1, hue: 0, blur: 0, sharpen: 0, denoise: false },
    glitches: [],
    glow: { radius: 0, intensity: 0 },
  };

  function colorTriple(v, fallback) {
    if (!v || v.length < 3) return fallback.slice();
    return [clampInt(Math.round(num(v[0], fallback[0])), 0, 255), clampInt(Math.round(num(v[1], fallback[1])), 0, 255), clampInt(Math.round(num(v[2], fallback[2])), 0, 255)];
  }

  function mergeMotion(raw) {
    const m = raw || {};
    const bounded = (key, min, max) => Math.min(max, Math.max(min, num(m[key], DEFAULT_SETTINGS.motion[key])));
    return {
      anchor: m.anchor === 'transform' ? 'transform' : 'screen',
      x: bounded('x', -4096, 4096), y: bounded('y', -4096, 4096),
      turn: bounded('turn', -3600, 3600),
      pivotX: bounded('pivotX', 0, 100), pivotY: bounded('pivotY', 0, 100),
      fps: Math.round(bounded('fps', 1, 30)),
      temporal: TEMPORAL_MODES.includes(m.temporal) ? m.temporal : 'shimmer',
    };
  }

  function mergeSettings(partial) {
    const s = partial || {};
    const adj = s.adjustments || {};
    const glow = s.glow || {};
    return {
      algorithm: s.algorithm || DEFAULT_SETTINGS.algorithm,
      palette: s.palette || DEFAULT_SETTINGS.palette,
      pixelSize: clampInt(Math.round(s.pixelSize || DEFAULT_SETTINGS.pixelSize), 1, 16),
      threshold: clampInt(Math.round(s.threshold === undefined ? DEFAULT_SETTINGS.threshold : s.threshold), 0, 255),
      seed: (s.seed === undefined ? DEFAULT_SETTINGS.seed : s.seed) >>> 0,
      ditherStrength: clampInt(Math.round(num(s.ditherStrength, DEFAULT_SETTINGS.ditherStrength)), 0, 200),
      serpentine: !!s.serpentine,
      screen: {
        smooth: clampInt(Math.round(num((s.screen || {}).smooth, DEFAULT_SETTINGS.screen.smooth)), SCREEN_CELL_MIN, SCREEN_CELL_MAX),
        flow: clampInt(Math.round(num((s.screen || {}).flow, DEFAULT_SETTINGS.screen.flow)), 0, 100),
        streak: clampInt(Math.round(num((s.screen || {}).streak, DEFAULT_SETTINGS.screen.streak)), 0, 100),
      },
      woodcut: {
        scale: clampInt(Math.round(num((s.woodcut || {}).scale, DEFAULT_SETTINGS.woodcut.scale)), 1, 8),
        threshold: clampInt(Math.round(num((s.woodcut || {}).threshold, DEFAULT_SETTINGS.woodcut.threshold)), 0, 255),
        spacing: clampInt(Math.round(num((s.woodcut || {}).spacing, DEFAULT_SETTINGS.woodcut.spacing)), 2, 14),
        weight: clampInt(Math.round(num((s.woodcut || {}).weight, DEFAULT_SETTINGS.woodcut.weight)), 0, 100),
        roughness: clampInt(Math.round(num((s.woodcut || {}).roughness, DEFAULT_SETTINGS.woodcut.roughness)), 0, 100),
        curve: clampInt(Math.round(num((s.woodcut || {}).curve, DEFAULT_SETTINGS.woodcut.curve)), 0, 100),
        angle: clampInt(Math.round(num((s.woodcut || {}).angle, DEFAULT_SETTINGS.woodcut.angle)), 0, 180),
      },
      motion: mergeMotion(s.motion),
      // Only a resolved video frame carries a time. Stills and animation
      // tracks can share this recipe without moving the dither.
      ...(Number.isFinite(s.motionTime) ? { motionTime: Math.max(0, Math.min(1e6, s.motionTime)) } : {}),
      // Runtime only: video playback slides tile screens frame by frame.
      screenShift: clampInt(Math.round(num(s.screenShift, 0)), 0, 1000000),
      // Runtime only: animation and video drive frame-aware effects.
      frameIndex: clampInt(Math.round(num(s.frameIndex, 0)), 0, 1000000),
      alphaMode: ALPHA_MODES.indexOf(s.alphaMode) >= 0 ? s.alphaMode : DEFAULT_SETTINGS.alphaMode,
      toneMap: TONE_MAP_BY_ID.has(s.toneMap) ? s.toneMap : DEFAULT_SETTINGS.toneMap,
      toneInk: colorTriple(s.toneInk, DEFAULT_SETTINGS.toneInk),
      tonePaper: colorTriple(s.tonePaper, DEFAULT_SETTINGS.tonePaper),
      adjustments: {
        black: clampInt(Math.round(num(adj.black, 0)), 0, 255),
        white: clampInt(Math.round(num(adj.white, 255)), 0, 255),
        gamma: num(adj.gamma, 1),
        brightness: num(adj.brightness, 1),
        contrast: num(adj.contrast, 1),
        saturation: num(adj.saturation, 1),
        hue: num(adj.hue, 0),
        blur: num(adj.blur, 0),
        sharpen: num(adj.sharpen, 0),
        denoise: !!adj.denoise,
      },
      glitches: (s.glitches || []).filter(function (g) {
        return g && GLITCH_BY_ID.has(g.id) && g.amount > 0;
      }).map(function (g) {
        const meta = GLITCH_BY_ID.get(g.id);
        const modes = meta.modes;
        const mode = modes && modes.some(function (m) { return m.id === g.mode; }) ? g.mode : (modes ? modes[0].id : undefined);
        const out = { id: g.id, amount: clampInt(Math.round(g.amount), 0, 100), mode: mode };
        const options = sanitiseEffectOptions(meta, g.options);
        if (options) out.options = options;
        if (meta.origin) {
          const point = g.origin && typeof g.origin === 'object' ? g.origin : {};
          out.origin = {
            x: clampInt(Math.round(num(point.x, meta.origin.x)), 0, 100),
            y: clampInt(Math.round(num(point.y, meta.origin.y)), 0, 100),
          };
        }
        return out;
      }),
      glow: { radius: num(glow.radius, 0), intensity: num(glow.intensity, 0) },
    };
  }

  function num(v, fallback) {
    return typeof v === 'number' && isFinite(v) ? v : fallback;
  }

  // An effect that declares `options` gets its whole parameter set rebuilt from
  // the catalogue defaults here: unknown keys are dropped, numbers are clamped
  // to the declared range, choices must be one of the declared ids. A preset
  // written by an older build therefore keeps loading.
  function sanitiseEffectOptions(meta, raw) {
    if (!meta.options) return undefined;
    const src = raw && typeof raw === 'object' ? raw : {};
    const ranges = meta.ranges || {};
    const choices = meta.choices || {};
    const out = {};
    Object.keys(meta.options).forEach(function (key) {
      const fallback = meta.options[key];
      const allowed = choices[key];
      if (allowed) {
        out[key] = allowed.indexOf(src[key]) >= 0 ? src[key] : fallback;
      } else if (typeof fallback === 'number') {
        const range = ranges[key] || [fallback, fallback];
        const value = Number(src[key]);
        out[key] = clampInt(Math.round(isFinite(value) ? value : fallback), range[0], range[1]);
      } else {
        out[key] = typeof src[key] === 'string' ? src[key] : fallback;
      }
    });
    return out;
  }

  // --- video: the temporal rules ---
  // Playing a clip turns the seed into a time axis, with the three classic
  // temporal-dither choices:
  //   freeze  - keep the seed and phase, independent of the anchor.
  //   shimmer - a fresh seed per frame, so stochastic screens boil while the
  //             overall tone holds.
  //   crawl   - tile screens slide a pixel per frame; structure screens are
  //             rebuilt instead and ignore the shift.
  // The stride is the golden-ratio hash constant, so consecutive frames never
  // fall into a short cycle.
  // far apart in the generator's stream and never fall into a short cycle.
  const TEMPORAL_MODES = ['freeze', 'shimmer', 'crawl'];

  function temporalSettings(settings, frameIndex, mode) {
    const merged = mergeSettings(settings);
    const index = Math.max(0, Math.round(num(frameIndex, 0)));
    merged.frameIndex = index;
    if (merged.motion.anchor === 'transform') merged.motionTime = index / merged.motion.fps;
    if (mode === undefined) mode = merged.motion.temporal;
    if (mode === 'shimmer') {
      merged.seed = (merged.seed + Math.imul(index + 1, 0x9e3779b1)) >>> 0;
    } else if (mode === 'crawl') {
      // The same bound mergeSettings applies, since this assignment happens
      // after that clamp rather than through it.
      merged.screenShift = clampInt(index, 0, 1000000);
    }
    return merged;
  }

  // --- animation: the temporal rule for stills ---
  // A track is one property moving from `from` to `to` over the timeline:
  //   { property, from, to, ease, start, end }
  // `start` and `end` are 0..1 and default to the whole timeline, so tracks
  // can overlap or sequence. `seed` is additive (a 0..16 track rolls sixteen
  // fresh screens), every other property is absolute.
  const ANIMATION_PROPERTIES = [
    { id: 'ditherStrength', name: 'Strength', min: 0, max: 200, step: 1, from: 100, to: 40 },
    { id: 'seed', name: 'Seed drift', min: 0, max: 1000000, step: 1, from: 0, to: 16 },
    { id: 'screenShift', name: 'Screen shift', min: 0, max: 64, step: 1, from: 0, to: 16 },
    { id: 'threshold', name: 'Threshold', min: 0, max: 255, step: 1, from: 128, to: 96 },
    { id: 'pixelSize', name: 'Pixel size', min: 1, max: 16, step: 1, from: 2, to: 6 },
    { id: 'adjustments.brightness', name: 'Brightness', min: 0.5, max: 1.5, step: 0.01, from: 1, to: 0.86 },
    { id: 'adjustments.contrast', name: 'Contrast', min: 0.5, max: 1.5, step: 0.01, from: 1, to: 1.2 },
    { id: 'adjustments.saturation', name: 'Saturation', min: 0, max: 2, step: 0.01, from: 1, to: 1.35 },
    { id: 'adjustments.hue', name: 'Hue', min: -180, max: 180, step: 1, from: 0, to: 60 },
    { id: 'glow.radius', name: 'Glow radius', min: 0, max: 8, step: 1, from: 0, to: 4 },
    { id: 'glow.intensity', name: 'Glow intensity', min: 0, max: 100, step: 1, from: 0, to: 50 },
  ];
  const ANIMATION_EASES = [
    { id: 'linear', name: 'Linear' },
    { id: 'in', name: 'Ease in' },
    { id: 'out', name: 'Ease out' },
    { id: 'in-out', name: 'Ease in-out' },
  ];
  const ANIMATION_PROPERTY_BY_ID = new Map(ANIMATION_PROPERTIES.map(function (p) { return [p.id, p]; }));
  const ANIMATION_EASE_IDS = ANIMATION_EASES.map(function (e) { return e.id; });
  const SEEDED_KINDS = { noise: true, bluenoise: true, 'clustered-noise': true, structure: true, woodcut: true };

  // How a seed reaches this press: directly through the noise, through the
  // screen's own shift on a fixed tiled screen, or not at all. The timeline
  // uses this to be honest about a seed track on a diffusion kernel.
  function algorithmSeedMode(id) {
    const algo = ALGORITHMS.find(function (entry) { return entry.id === id; });
    if (!algo || SEEDED_KINDS[algo.kind]) return 'seed';
    if (algo.kind === 'ordered' || algo.kind === 'formula') return 'screen';
    return 'none';
  }

  function easeAnimation(t, ease) {
    if (ease === 'in') return t * t;
    if (ease === 'out') return 1 - (1 - t) * (1 - t);
    if (ease === 'in-out') return t < 0.5 ? 2 * t * t : 1 - 2 * (1 - t) * (1 - t);
    return t;
  }

  function setAnimationValue(settings, property, value) {
    if (property === 'seed') {
      settings.seed = (settings.seed + Math.round(value)) >>> 0;
    } else if (property === 'ditherStrength') {
      settings.ditherStrength = clampInt(Math.round(value), 0, 200);
    } else if (property === 'screenShift') {
      settings.screenShift = clampInt(Math.round(value), 0, 1000000);
    } else if (property === 'threshold') {
      settings.threshold = clampInt(Math.round(value), 0, 255);
    } else if (property === 'pixelSize') {
      settings.pixelSize = clampInt(Math.round(value), 1, 16);
    } else if (property === 'adjustments.brightness') {
      settings.adjustments.brightness = clampInt(value * 100, 50, 150) / 100;
    } else if (property === 'adjustments.contrast') {
      settings.adjustments.contrast = clampInt(value * 100, 50, 150) / 100;
    } else if (property === 'adjustments.saturation') {
      settings.adjustments.saturation = clampInt(value * 100, 0, 200) / 100;
    } else if (property === 'adjustments.hue') {
      settings.adjustments.hue = clampInt(Math.round(value), -180, 180);
    } else if (property === 'glow.radius') {
      settings.glow.radius = Math.max(0, Math.round(value));
    } else if (property === 'glow.intensity') {
      settings.glow.intensity = clampInt(Math.round(value), 0, 100);
    }
    return settings;
  }

  function animationSettings(settings, tracks, frameIndex, frameCount) {
    const merged = mergeSettings(settings);
    const total = Math.max(1, Math.round(num(frameCount, 1)));
    const index = clampInt(Math.round(num(frameIndex, 0)), 0, total - 1);
    const t = total <= 1 ? 0 : index / (total - 1);
    let seedDrift = 0;
    (tracks || []).forEach(function (track) {
      if (!track || !ANIMATION_PROPERTY_BY_ID.has(track.property)) return;
      const meta = ANIMATION_PROPERTY_BY_ID.get(track.property);
      const start = Math.max(0, Math.min(1, num(track.start, 0)));
      const end = Math.max(0, Math.min(1, num(track.end, 1)));
      if (end <= start || t < start || t > end) return;
      const local = (t - start) / (end - start);
      const ease = ANIMATION_EASE_IDS.indexOf(track.ease) >= 0 ? track.ease : 'linear';
      const from = num(track.from, meta.from);
      const to = num(track.to, meta.to);
      const value = from + (to - from) * easeAnimation(local, ease);
      setAnimationValue(merged, track.property, value);
      if (track.property === 'seed') seedDrift += Math.round(value);
    });
    // A seed does nothing to an ordered or formula screen; those screens are
    // fixed. Rather than leave a seed track dead, drift the screen itself by
    // the same amount. It is the animation the user asked for, on the one
    // control that screen actually reads. Other deterministic presses have no
    // screen to move, and algorithmSeedMode() says so in the timeline.
    if (seedDrift) {
      const algo = ALGORITHMS.find(function (entry) { return entry.id === merged.algorithm; });
      if (algo && (algo.kind === 'ordered' || algo.kind === 'formula')) {
        merged.screenShift = clampInt((merged.screenShift | 0) + seedDrift, 0, 1000000);
      }
    }
    merged.frameIndex = index;
    return merged;
  }

  function now() {
    return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
  }

  // source: { data: RGBA array, width, height }
  // Returns { data: RGBA array, width, height, ms, colors }.
  // `colors` counts the dither stage (before glitches/glow) on purpose: it is
  // the number a palette promises.
  function process(source, partialSettings) {
    const t0 = now();
    const settings = mergeSettings(partialSettings);
    const w = source.width, h = source.height;

    // RGBA -> interleaved Float32 RGB
    const n = w * h;
    const f = new Float32Array(n * 3);
    const src = source.data;
    const adj = settings.adjustments;
    // The first two operations only depend on one input byte. Round levels
    // through Float32 exactly as the separate passes do before taking gamma.
    if (adj.gamma !== 1 && (src instanceof Uint8ClampedArray || src instanceof Uint8Array)) {
      const curve = new Float32Array(256);
      const span = Math.max(1, adj.white - adj.black);
      for (let v = 0; v < curve.length; v++) {
        const level = Math.fround(((v - adj.black) / span) * 255);
        curve[v] = 255 * Math.pow(clamp255(level) / 255, 1 / adj.gamma);
      }
      for (let i = 0; i < n; i++) {
        f[i * 3] = curve[src[i * 4]];
        f[i * 3 + 1] = curve[src[i * 4 + 1]];
        f[i * 3 + 2] = curve[src[i * 4 + 2]];
      }
      applyAdjustments(f, w, h, { ...adj, black: 0, white: 255, gamma: 1 });
    } else {
      for (let i = 0; i < n; i++) {
        f[i * 3] = src[i * 4];
        f[i * 3 + 1] = src[i * 4 + 1];
        f[i * 3 + 2] = src[i * 4 + 2];
      }
      applyAdjustments(f, w, h, adj);
    }

    let data = f, dw = w, dh = h;
    if (settings.pixelSize > 1) {
      const small = downscale(f, w, h, settings.pixelSize);
      data = small.f; dw = small.w; dh = small.h;
    }

    // Alpha is averaged per chunk and carried beside the colour, never mixed
    // into it: the hidden RGB under a transparent pixel must not tint its
    // neighbours.
    const alphaSmall = settings.alphaMode === 'matte' ? null : downscaleAlpha(src, w, h, dw, dh);

    const algo = ALGORITHM_BY_ID.get(settings.algorithm) || ALGORITHM_BY_ID.get('floyd-steinberg');
    const motion = settings.motion;
    if (settings.motionTime && motion.anchor === 'transform' &&
        (motion.x || motion.y || motion.turn) && supportsMotion(algo.id)) {
      settings.motionMap = motionMatrix(motion, settings.motionTime, w, h, dw, dh);
    }
    const rng = makeRng(settings.seed);
    // Structure-aware screens read the image, so they are built once, here, at
    // the chunk resolution the dither itself runs at.
    const screen = algo.kind === 'structure' ? buildScreen(data, dw, dh, algo, settings)
      : algo.kind === 'woodcut' ? buildChapbook(data, dw, dh, algo, settings) : null;
    let rgb, monoColors;
    if (algo.kind === 'none') {
      rgb = new Uint8ClampedArray(dw * dh * 3);
      for (let i = 0; i < dw * dh * 3; i++) rgb[i] = clamp255(data[i]);
    } else if (settings.palette === 'bw') {
      const ln = dw * dh;
      const gray = new Float32Array(ln);
      for (let i = 0; i < ln; i++) gray[i] = luma(data[i * 3], data[i * 3 + 1], data[i * 3 + 2]);
      const dithered = ditherMono(gray, dw, dh, algo, settings, rng, screen);
      // Mono is binary. A flat field can legitimately use a single ink.
      monoColors = dithered.includes(255 - dithered[0]) ? 2 : 1;
      rgb = new Uint8ClampedArray(ln * 3);
      for (let i = 0; i < ln; i++) {
        rgb[i * 3] = dithered[i];
        rgb[i * 3 + 1] = dithered[i];
        rgb[i * 3 + 2] = dithered[i];
      }
    } else {
      rgb = ditherPalette(data, dw, dh, algo, settings, rng, screen);
    }

    const colors = monoColors || countColorsRGB(rgb);

    // The tone map re-inks the dither rather than grading the photo, so 1-bit
    // stays exactly two inks.
    if (settings.toneMap !== 'none') {
      const mapped = new Float32Array(dw * dh * 3);
      for (let i = 0; i < dw * dh * 3; i++) mapped[i] = rgb[i];
      applyToneMap(mapped, dw, dh, settings);
      for (let i = 0; i < dw * dh * 3; i++) rgb[i] = mapped[i];
    }

    const rgba = toRGBA(rgb, dw, dh);
    if (alphaSmall) applyAlpha(rgba, dw, dh, alphaSmall, settings);
    if (settings.glitches.length) applyGlitchStack(rgba, dw, dh, settings.glitches, settings.seed, settings.frameIndex);
    if (settings.glow.radius > 0 && settings.glow.intensity > 0) {
      applyGlow(rgba, dw, dh, settings.glow.radius, settings.glow.intensity);
    }

    const out = dw === w && dh === h ? rgba : upscaleNearest(rgba, dw, dh, w, h);
    return { data: out, width: w, height: h, ms: now() - t0, colors: colors };
  }

  // Chunk-mean alpha, 0..1, from the source RGBA buffer.
  function downscaleAlpha(src, w, h, sw, sh) {
    const out = new Float32Array(sw * sh);
    for (let oy = 0; oy < sh; oy++) {
      const y0 = Math.floor((oy * h) / sh);
      const y1 = Math.max(y0 + 1, Math.floor(((oy + 1) * h) / sh));
      for (let ox = 0; ox < sw; ox++) {
        const x0 = Math.floor((ox * w) / sw);
        const x1 = Math.max(x0 + 1, Math.floor(((ox + 1) * w) / sw));
        let sum = 0, count = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            sum += src[(y * w + x) * 4 + 3];
            count++;
          }
        }
        out[oy * sw + ox] = sum / count / 255;
      }
    }
    return out;
  }

  // Two ways to carry transparency through the press: `sharpen` dithers the
  // matte itself against a Bayer screen (hard edges, no grey), `keep` writes the
  // chunk average back out as a real alpha channel for PNG export.
  function applyAlpha(rgba, w, h, alphaSmall, settings) {
    const sharpen = settings.alphaMode === 'sharpen';
    const mat = sharpen ? matrixFor('bayer4') : null;
    const m = mat ? Math.round(Math.sqrt(mat.length)) : 0;
    const k = settings.ditherStrength / 100;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (sharpen) {
          const limit = scaleMask(mat[(y % m) * m + (x % m)], k) / 255;
          rgba[i * 4 + 3] = alphaSmall[i] > limit ? 255 : 0;
        } else {
          rgba[i * 4 + 3] = clamp255(Math.round(alphaSmall[i] * 255));
        }
      }
    }
  }


  const DitherLib = {
    // constants
    DEFAULTS: DEFAULT_SETTINGS,
    ALGORITHMS: ALGORITHMS,
    PALETTES: PALETTES,
    GLITCHES: GLITCHES,
    SHAPES: SHAPES,
    SHAPE_SCATTERS: SHAPE_SCATTERS,
    KERNELS: KERNELS,
    TONE_MAPS: TONE_MAPS,
    ALPHA_MODES: ALPHA_MODES,
    // building blocks
    makeRng: makeRng,
    bayerRanks: bayerRanks,
    matrixFor: matrixFor,
    buildScreen: buildScreen,
    buildChapbook: buildChapbook,
    clusteredDotRanks: clusteredDotRanks,
    spiralRanks: spiralRanks,
    lineRanks: lineRanks,
    diagonalRanks: diagonalRanks,
    checksRanks: checksRanks,
    voidAndCluster: voidAndCluster,
    valueNoise: valueNoise,
    ignValue: ignValue,
    r2Value: r2Value,
    blueNoiseValue: blueNoiseValue,
    blueNoiseRanks: blueNoiseRanks,
    paletteLut: paletteLut,
    registerPalette: registerPalette,
    unregisterPalette: unregisterPalette,
    snapIndex: snapIndex,
    // mixing plans (Yliluoma)
    mixingPlan: function (paletteId, option, target) {
      const entry = yllEntry(paletteId, option, false);
      const key = 't' + ((target[0] & 255) << 16 | (target[1] & 255) << 8 | (target[2] & 255));
      return Array.prototype.slice.call(buildPlan(entry, option, target, key));
    },
    planError: planError,
    // stages
    applyAdjustments: applyAdjustments,
    applyToneMap: applyToneMap,
    applyGlitchStack: applyGlitchStack,
    applyGlow: applyGlow,
    applyAlpha: applyAlpha,
    downscaleAlpha: downscaleAlpha,
    countColors: countColorsRGB,
    // the pipeline
    mergeSettings: mergeSettings,
    mergeMotion: mergeMotion,
    supportsMotion: supportsMotion,
    temporalSettings: temporalSettings,
    TEMPORAL_MODES: TEMPORAL_MODES,
    animationSettings: animationSettings,
    algorithmSeedMode: algorithmSeedMode,
    ANIMATION_PROPERTIES: ANIMATION_PROPERTIES,
    ANIMATION_EASES: ANIMATION_EASES,
    process: process,
  };

  global.DitherLib = DitherLib;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = DitherLib;
  }
})(typeof window !== 'undefined' ? window : globalThis);
