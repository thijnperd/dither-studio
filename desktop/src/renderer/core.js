/* core.js - the desktop core: the helpers the desktop shell shares with
 * itself.
 *
 *   colour      clampByte, rgbToHex, hexToRgb      (#rrggbb <-> three bytes)
 *   catalogues  byId, indexOfId, stepThrough        (every list is [{ id }])
 *   settings    getPath, setPath                    ("adjustments.contrast")
 *   the rail    buildSelect, summarise, setNote, shortPalette
 *
 * Nothing here holds app state or touches the DOM at load, so the same file
 * runs in the window (as `DitherCore`) and in Node (`node tools/core.test.js`).
 */
(function (global) {
  'use strict';

  // ---- colour ----

  // One channel, clamped: a stray value can never print `#-1` or a
  // four-digit channel.
  function clampByte(value) {
    return Math.max(0, Math.min(255, Math.round(value || 0)));
  }

  // The round trip, both ways, in one place: three bytes in, `#rrggbb` out.
  function rgbToHex(rgb) {
    return '#' + [rgb[0], rgb[1], rgb[2]].map(function (v) {
      return clampByte(v).toString(16).padStart(2, '0');
    }).join('');
  }

  // Unreadable input is black rather than a throw: the ink pickers feed this
  // while they are being typed into, so a half-finished colour must not
  // break a render.
  function hexToRgb(hex) {
    const digits = /^#?([0-9a-f]{6})$/i.exec(String(hex));
    if (!digits) return [0, 0, 0];
    return [0, 2, 4].map(function (at) { return parseInt(digits[1].substr(at, 2), 16); });
  }

  // ---- palette import ----

  // A palette file is either JSON or a list of hex colours. Both are read into
  // the same `{ name, colors }` shape here, so the import window and the tests
  // agree about what a valid palette is. The parser is strict about channels
  // and counts but forgiving about separators: a Lospec export, a hand-written
  // array and a column of `#rrggbb` lines all arrive at the same place.
  const HEX_COLOUR = /^#?([0-9a-f]{3}|[0-9a-f]{6})$/i;

  function parseHexColour(value) {
    const match = HEX_COLOUR.exec(String(value).trim());
    if (!match) return null;
    let digits = match[1];
    if (digits.length === 3) {
      digits = digits[0] + digits[0] + digits[1] + digits[1] + digits[2] + digits[2];
    }
    return [0, 2, 4].map(function (at) { return parseInt(digits.substr(at, 2), 16); });
  }

  function parseSingleColour(value) {
    if (Array.isArray(value)) {
      if (value.length < 3) throw new Error('Every colour needs three channels');
      return value.slice(0, 3).map(function (channel) {
        const number = Number(channel);
        if (!Number.isInteger(number) || number < 0 || number > 255) {
          throw new Error('Colour channels must be whole numbers from 0 to 255');
        }
        return number;
      });
    }
    if (value && typeof value === 'object') {
      if (typeof value.hex === 'string') return parseSingleColour(value.hex);
      if (typeof value.color === 'string') return parseSingleColour(value.color);
      if (typeof value.colour === 'string') return parseSingleColour(value.colour);
      if (Array.isArray(value.rgb)) return parseSingleColour(value.rgb);
      throw new Error('A colour object needs a hex value or an rgb triple');
    }
    if (typeof value === 'string') {
      const rgb = parseHexColour(value);
      if (!rgb) throw new Error('“' + value.trim() + '” is not a hex colour');
      return rgb;
    }
    throw new Error('A colour must be a hex string, an rgb triple or a colour object');
  }

  function parseColourValue(value) {
    if (typeof value !== 'string') return [parseSingleColour(value)];
    const tokens = value.trim().split(/[\s,;]+/).filter(Boolean);
    if (!tokens.length) throw new Error('A colour string cannot be empty');
    return tokens.map(function (token) {
      const rgb = parseHexColour(token);
      if (!rgb) throw new Error('“' + token + '” is not a hex colour');
      return rgb;
    });
  }

  function flattenPaletteColours(list) {
    const out = [];
    list.forEach(function (item) {
      parseColourValue(item).forEach(function (rgb) { out.push(rgb); });
    });
    return out;
  }

  function cleanPaletteName(value, fallback) {
    const cleaned = String(value == null ? '' : value)
      .replace(/[\u0000-\u001f\u007f]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 60);
    return cleaned || String(fallback || '').trim().slice(0, 60) || 'Imported palette';
  }

  function uniquePaletteColours(colors) {
    const out = [];
    colors.forEach(function (rgb) {
      if (!out.some(function (seen) {
        return seen[0] === rgb[0] && seen[1] === rgb[1] && seen[2] === rgb[2];
      })) out.push(rgb);
    });
    return out;
  }

  function parsePaletteText(text, fallbackName) {
    const source = String(text == null ? '' : text).trim();
    if (!source) throw new Error('Paste a palette or choose a file first');

    let name = '';
    let list = null;
    if (source[0] === '[' || source[0] === '{') {
      let data;
      try {
        data = JSON.parse(source);
      } catch (err) {
        throw new Error('That JSON could not be read: ' + (err && err.message ? err.message : 'invalid JSON'));
      }
      if (Array.isArray(data)) {
        list = data;
      } else if (data && typeof data === 'object') {
        name = typeof data.name === 'string' ? data.name
          : typeof data.title === 'string' ? data.title
            : '';
        if (Array.isArray(data.colors)) list = data.colors;
        else if (Array.isArray(data.palette)) list = data.palette;
        else if (Array.isArray(data.swatches)) list = data.swatches;
        else if (typeof data.colors === 'string') list = [data.colors];
        else throw new Error('A JSON palette needs a colors array');
      } else {
        throw new Error('A JSON palette must be an array or an object with a colors array');
      }
    } else {
      const tokens = source.split(/[\s,;]+/).filter(Boolean);
      list = tokens;
    }

    if (!list || !list.length) throw new Error('A palette needs at least two colours');
    const colors = uniquePaletteColours(flattenPaletteColours(list));
    if (colors.length < 2) throw new Error('A palette needs at least two different colours');
    if (colors.length > 64) throw new Error('A palette can hold at most 64 colours');
    return { name: cleanPaletteName(name, fallbackName), colors: colors };
  }

  // A readable name becomes a stable, URL-ish id; the caller supplies the ids
  // already in use so an import can never shadow one of them.
  function paletteId(name, taken) {
    const base = 'custom-' + String(name || '')
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40).replace(/-+$/, '');
    const stem = base === 'custom-' ? 'custom-palette' : base;
    const used = {};
    (taken || []).forEach(function (id) { used[id] = true; });
    let id = stem;
    let number = 2;
    while (used[id]) id = stem + '-' + (number++);
    return id;
  }

  // ---- catalogues ----

  // ---- colour schemes (Color Scheme Maker) ----

  // A scheme is a small set of inks generated from one base colour. These are
  // pure functions, like the palette parser: the dialog owns the locks and the
  // editing, while the harmony rules and the naming live here where the Node
  // tests can hold them still.
  const SCHEME_HARMONIES = ['free', 'analogous', 'complement', 'split', 'triad', 'tetrad', 'mono'];
  const SCHEME_OFFSETS = {
    analogous: [0, -28, 28, -56, 56, -14, 14],
    complement: [0, 180],
    split: [0, 150, 210],
    triad: [0, 120, 240],
    tetrad: [0, 90, 180, 270],
    mono: [0],
  };

  function clampUnit(value) {
    return Math.max(0, Math.min(1, Number(value) || 0));
  }

  function normaliseHue(value) {
    const hue = Number(value) || 0;
    return ((hue % 360) + 360) % 360;
  }

  function rgbToHsl(rgb) {
    const r = clampByte(rgb[0]) / 255;
    const g = clampByte(rgb[1]) / 255;
    const b = clampByte(rgb[2]) / 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const delta = max - min;
    const l = (max + min) / 2;
    let h = 0;
    let s = 0;
    if (delta) {
      s = delta / (1 - Math.abs(2 * l - 1));
      if (max === r) h = ((g - b) / delta) % 6;
      else if (max === g) h = (b - r) / delta + 2;
      else h = (r - g) / delta + 4;
      h *= 60;
    }
    return { h: normaliseHue(h), s: clampUnit(s), l: clampUnit(l) };
  }

  function hslToRgb(hue, saturation, lightness) {
    const h = normaliseHue(hue) / 360;
    const s = clampUnit(saturation);
    const l = clampUnit(lightness);
    if (!s) {
      const grey = clampByte(l * 255);
      return [grey, grey, grey];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    function channel(t) {
      let value = t;
      if (value < 0) value += 1;
      if (value > 1) value -= 1;
      if (value < 1 / 6) return p + (q - p) * 6 * value;
      if (value < 1 / 2) return q;
      if (value < 2 / 3) return p + (q - p) * (2 / 3 - value) * 6;
      return p;
    }
    return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)].map(function (value) {
      return clampByte(value * 255);
    });
  }

  function schemeRandom(seed) {
    let state = (Number(seed) || 0) >>> 0;
    if (!state) state = 0x9e3779b9;
    return function () {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function sameColour(a, b) {
    return a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  }

  // The base hue is repeated with the harmony's offsets; lightness climbs so a
  // palette is useful as a ramp without sorting it first. Randomness is seeded
  // so Generate and the tests can reproduce exactly the same inks.
  function schemeColours(base, count, harmony, seed) {
    const total = Math.max(2, Math.min(32, Math.round(Number(count) || 6)));
    const mode = SCHEME_HARMONIES.indexOf(harmony) >= 0 ? harmony : 'analogous';
    const baseRgb = Array.isArray(base) && base.length >= 3
      ? [clampByte(base[0]), clampByte(base[1]), clampByte(base[2])]
      : [255, 107, 53];
    const baseHsl = rgbToHsl(baseRgb);
    const offsets = SCHEME_OFFSETS[mode] || SCHEME_OFFSETS.analogous;
    const random = schemeRandom(seed);
    const out = [];
    for (let i = 0; i < total; i++) {
      const at = total === 1 ? 0.5 : i / (total - 1);
      let hue;
      if (mode === 'free') hue = random() * 360;
      else hue = baseHsl.h + offsets[i % offsets.length] + (random() - 0.5) * 10;
      let saturation = Math.max(0.3, Math.min(0.96, baseHsl.s + (random() - 0.5) * 0.2));
      let lightness = 0.12 + at * 0.76 + (random() - 0.5) * 0.06;
      if (mode === 'mono') saturation = Math.max(0.16, Math.min(0.92, baseHsl.s * (0.5 + at * 0.7)));
      if (mode === 'free') lightness = 0.14 + random() * 0.72;
      let rgb = hslToRgb(hue, saturation, lightness);
      let tries = 0;
      while (out.some(function (seen) { return sameColour(seen, rgb); }) && tries < 24) {
        lightness = clampUnit(lightness + (tries % 2 ? -0.045 : 0.045));
        rgb = hslToRgb(hue + tries * 3, saturation, lightness);
        tries++;
      }
      out.push(rgb);
    }
    return out;
  }

  function sortSchemeColours(colors, mode) {
    const list = (Array.isArray(colors) ? colors : []).slice();
    if (mode === 'hue') {
      list.sort(function (a, b) {
        const ha = rgbToHsl(a).h;
        const hb = rgbToHsl(b).h;
        return ha === hb ? lumaOf(a) - lumaOf(b) : ha - hb;
      });
    } else {
      list.sort(function (a, b) { return lumaOf(a) - lumaOf(b); });
    }
    return list;
  }

  // A Coolors-shaped name, read off the palette instead of a random word list.
  // The darkest ink gives the tone, the most saturated ink gives the family.
  function relativeLuminance(rgb) {
    const channels = [rgb[0], rgb[1], rgb[2]].map(function (value) {
      const channel = clampByte(value) / 255;
      return channel <= 0.04045 ? channel / 12.92 : Math.pow((channel + 0.055) / 1.055, 2.4);
    });
    return 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
  }

  function contrastRatio(a, b) {
    const first = relativeLuminance(a);
    const second = relativeLuminance(b);
    const lighter = Math.max(first, second);
    const darker = Math.min(first, second);
    return (lighter + 0.05) / (darker + 0.05);
  }

  // The Color Scheme Maker's safety meter. It measures the inks after a tone
  // sort: the smallest step between neighbours and the contrast at the two
  // ends. Dithering can survive a tight pair, but two inks that are nearly the
  // same tone waste a slot, and an unsorted palette makes the picker harder to
  // read. The thresholds are deliberately conservative, not WCAG claims.
  function schemeSafety(colors) {
    const list = (Array.isArray(colors) ? colors : []).filter(function (rgb) {
      return Array.isArray(rgb) && rgb.length >= 3;
    });
    if (list.length < 2) {
      return { count: list.length, minStep: 0, minContrast: 0, maxContrast: 0, ordered: true, duplicates: 0, level: 'muddy' };
    }
    const byTone = list.slice().sort(function (a, b) { return lumaOf(a) - lumaOf(b); });
    let minStep = Infinity;
    let minContrast = Infinity;
    const seen = [];
    let duplicates = 0;
    list.forEach(function (rgb) {
      if (seen.some(function (other) { return sameColour(other, rgb); })) duplicates++;
      else seen.push(rgb);
    });
    for (let i = 1; i < byTone.length; i++) {
      minStep = Math.min(minStep, lumaOf(byTone[i]) - lumaOf(byTone[i - 1]));
      minContrast = Math.min(minContrast, contrastRatio(byTone[i], byTone[i - 1]));
    }
    let ordered = true;
    for (let i = 1; i < list.length; i++) {
      if (lumaOf(list[i]) < lumaOf(list[i - 1])) { ordered = false; break; }
    }
    const maxContrast = contrastRatio(byTone[0], byTone[byTone.length - 1]);
    const level = duplicates || minStep < 6 ? 'muddy' : minStep < 12 ? 'tight' : 'safe';
    return {
      count: list.length,
      minStep: Math.round(minStep * 10) / 10,
      minContrast: Math.round(minContrast * 100) / 100,
      maxContrast: Math.round(maxContrast * 100) / 100,
      ordered: ordered,
      duplicates: duplicates,
      level: level,
    };
  }

  function lospecPaletteUrl(value) {
    const raw = String(value == null ? '' : value).trim();
    const slug = /^([a-z0-9][a-z0-9-]{0,63})$/i.exec(raw);
    if (slug) return 'https://lospec.com/palette-list/' + slug[1].toLowerCase() + '.json';
    const match = /^https?:\/\/(?:www\.)?lospec\.com\/palette-list\/([a-z0-9][a-z0-9-]{0,63})(?:\.json)?\/?(?:[?#].*)?$/i.exec(raw);
    if (!match) return '';
    return 'https://lospec.com/palette-list/' + match[1].toLowerCase() + '.json';
  }

  function schemeName(colors) {
    const list = (Array.isArray(colors) ? colors : []).filter(function (rgb) {
      return Array.isArray(rgb) && rgb.length >= 3;
    });
    if (!list.length) return 'Untitled scheme';
    let family = list[0];
    let best = -1;
    list.forEach(function (rgb) {
      const saturation = rgbToHsl(rgb).s;
      if (saturation > best) { best = saturation; family = rgb; }
    });
    const hue = rgbToHsl(family).h;
    const families = [
      [18, 'Ember'], [45, 'Amber'], [70, 'Moss'], [105, 'Fern'],
      [150, 'Jade'], [185, 'Tide'], [220, 'Cobalt'], [255, 'Indigo'],
      [290, 'Violet'], [325, 'Magenta'], [350, 'Rose'], [361, 'Ember'],
    ];
    const familyName = families.find(function (entry) { return hue < entry[0]; })[1];
    let tone = 'Midnight';
    const middle = list.slice().sort(function (a, b) { return lumaOf(a) - lumaOf(b); })[Math.floor((list.length - 1) / 2)];
    const luma = lumaOf(middle);
    if (luma >= 80) tone = 'Dusk';
    if (luma >= 120) tone = 'Static';
    if (luma >= 160) tone = 'Dawn';
    if (luma >= 200) tone = 'Bloom';
    return familyName + ' ' + tone;
  }

  // ---- palette extraction (Ink Extractor) ----

  // A palette extracted from a photograph should look like it came off old
  // hardware, not like a colour picker. These routines sample the image,
  // cluster it and then nudge the result towards saturation and contrast.
  // They are pure and DOM-free so `node tools/core.test.js` can cover them.
  const EXTRACT_METHODS = ['cins', 'median', 'octree', 'polarity'];

  function extractSample(data, width, height, limit) {
    const total = Math.max(1, width * height);
    const step = Math.max(1, Math.floor(Math.sqrt(total / Math.max(1, limit))));
    const out = [];
    for (let y = 0; y < height; y += step) {
      for (let x = 0; x < width; x += step) {
        const p = (y * width + x) * 4;
        if (data[p + 3] === 0) continue;
        out.push([data[p], data[p + 1], data[p + 2]]);
        if (out.length >= limit) return out;
      }
    }
    return out;
  }

  function lumaOf(rgb) {
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }

  function colourDistance(a, b) {
    const dr = a[0] - b[0], dg = a[1] - b[1], db = a[2] - b[2];
    return dr * dr + dg * dg + db * db;
  }

  function averageColour(pixels) {
    let r = 0, g = 0, b = 0;
    for (let i = 0; i < pixels.length; i++) {
      r += pixels[i][0]; g += pixels[i][1]; b += pixels[i][2];
    }
    const n = Math.max(1, pixels.length);
    return [Math.round(r / n), Math.round(g / n), Math.round(b / n)];
  }

  function medianCut(pixels, count) {
    let boxes = [pixels.slice()];
    while (boxes.length < count) {
      let best = -1, bestScore = -1, bestChannel = 0;
      boxes.forEach(function (box, index) {
        if (box.length < 2) return;
        let min = [255, 255, 255], max = [0, 0, 0];
        box.forEach(function (c) {
          for (let k = 0; k < 3; k++) {
            if (c[k] < min[k]) min[k] = c[k];
            if (c[k] > max[k]) max[k] = c[k];
          }
        });
        const ranges = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
        const channel = ranges.indexOf(Math.max(ranges[0], ranges[1], ranges[2]));
        const score = ranges[channel] * Math.sqrt(box.length);
        if (score > bestScore) { bestScore = score; best = index; bestChannel = channel; }
      });
      if (best < 0 || bestScore <= 0) break;
      const box = boxes[best].slice().sort(function (a, b) { return a[bestChannel] - b[bestChannel]; });
      const mid = Math.floor(box.length / 2);
      boxes.splice(best, 1, box.slice(0, mid), box.slice(mid));
    }
    return boxes.filter(function (box) { return box.length; }).map(averageColour);
  }

  // Octree in spirit: a 4-bit RGB histogram, ranked by population, with a
  // minimum separation so eight near-identical browns do not fill the palette.
  function octreeCut(pixels, count) {
    const bins = new Map();
    pixels.forEach(function (c) {
      const key = ((c[0] >> 4) << 8) | ((c[1] >> 4) << 4) | (c[2] >> 4);
      let bin = bins.get(key);
      if (!bin) { bin = { count: 0, r: 0, g: 0, b: 0 }; bins.set(key, bin); }
      bin.count++; bin.r += c[0]; bin.g += c[1]; bin.b += c[2];
    });
    const ranked = Array.from(bins.values()).sort(function (a, b) { return b.count - a.count; });
    const out = [];
    ranked.forEach(function (bin) {
      if (out.length >= count) return;
      const c = [Math.round(bin.r / bin.count), Math.round(bin.g / bin.count), Math.round(bin.b / bin.count)];
      if (out.every(function (seen) { return colourDistance(seen, c) >= 18 * 18; })) out.push(c);
    });
    return out;
  }

  function polarityCut(pixels, count) {
    const sorted = pixels.slice().sort(function (a, b) { return lumaOf(a) - lumaOf(b); });
    const out = [];
    for (let i = 0; i < count; i++) {
      const at = count === 1 ? 0 : Math.round((i / (count - 1)) * (sorted.length - 1));
      out.push(sorted[Math.max(0, Math.min(sorted.length - 1, at))]);
    }
    // A polarity palette also keeps the loudest colour in the frame: the one
    // accent that makes a limited palette read as a designed set.
    let accent = pixels[0] || [0, 0, 0];
    let accentScore = -1;
    pixels.forEach(function (c) {
      const max = Math.max(c[0], c[1], c[2]), min = Math.min(c[0], c[1], c[2]);
      const score = (max - min) * (0.4 + lumaOf(c) / 255);
      if (score > accentScore) { accentScore = score; accent = c; }
    });
    out.push(accent);
    return out;
  }

  function retroBoost(rgb, saturation, contrast) {
    const l = lumaOf(rgb);
    return [0, 1, 2].map(function (i) {
      const sat = l + (rgb[i] - l) * saturation;
      return clampByte((sat - 128) * contrast + 128);
    });
  }

  function uniqueColours(colors, minDistance) {
    const out = [];
    colors.forEach(function (c) {
      const rgb = [clampByte(c[0]), clampByte(c[1]), clampByte(c[2])];
      if (out.every(function (seen) { return colourDistance(seen, rgb) >= minDistance * minDistance; })) out.push(rgb);
    });
    return out;
  }

  function extractPalette(data, width, height, count, method) {
    const wanted = Math.max(2, Math.min(32, Math.round(Number(count) || 8)));
    const how = EXTRACT_METHODS.indexOf(method) >= 0 ? method : 'cins';
    if (!data || width < 1 || height < 1) throw new Error('An image is needed to extract a palette');
    const pixels = extractSample(data, width, height, 24000);
    if (pixels.length < 2) throw new Error('That image does not have enough visible pixels');
    let colors;
    if (how === 'octree') colors = octreeCut(pixels, wanted);
    else if (how === 'median') colors = medianCut(pixels, wanted);
    else if (how === 'polarity') colors = polarityCut(pixels, wanted);
    else colors = medianCut(pixels.map(function (c) { return retroBoost(c, 1.3, 1.08); }), wanted);
    colors = uniqueColours(colors, 10);
    if (colors.length < 2) {
      colors = uniqueColours(colors.concat([[0, 0, 0], [255, 255, 255]]), 1);
    }
    colors.sort(function (a, b) { return lumaOf(a) - lumaOf(b); });
    return colors.slice(0, wanted);
  }

  // ---- plugin packages ----

  // A plugin is a signed-by-nobody data package: metadata plus a declarative
  // payload. There is no `main`, no `eval` and no code path that could run one.
  // Validation is strict for the fields the app consumes, and drops everything
  // else, so a package cannot smuggle settings into a prototype or a DOM call.
  const PLUGIN_KINDS = ['tool', 'preset-pack', 'palette-pack'];

  // What a package does, in the order every surface lists it. `category` is
  // optional metadata: a package without one is filed by the capability it
  // switches on (a file exported before categories existed still names its
  // tool), and a pack by its kind, so every package still lands on a shelf.
  const PLUGIN_CATEGORIES = [
    {
      id: 'color', label: 'Color & ink',
      capabilities: ['ink-extractor', 'color-scheme-maker', 'ink-ration', 'ink-check'],
    },
    {
      id: 'light', label: 'Light & screen',
      capabilities: ['crepuscular-rays', 'epsilon-glow', 'modulation-lines', 'neo-glow', 'phosphor-mask'],
    },
    {
      id: 'print', label: 'Print & paper',
      capabilities: ['paper-distress', 'riso-misprint', 'guilloche-plate', 'chapbook-press',
        'plate-separator', 'proof-kit', 'ink-trap', 'contact-sheet', 'chop'],
    },
    {
      id: 'type', label: 'Type & glyphs',
      capabilities: ['shape-press', 'glyph-foundry', 'foundry-setting'],
    },
    { id: 'recipes', label: 'Recipes' },
    {
      id: 'workflow', label: 'Workflow & output',
      capabilities: ['recipe-shelf', 'reel'],
    },
  ];
  const PLUGIN_CATEGORY_IDS = PLUGIN_CATEGORIES.map(function (category) { return category.id; });

  // The one place a package without a category is filed, so the manager and the
  // studio menu cannot disagree about where it went.
  function pluginCategory(pkg) {
    if (!pkg) return 'more';
    if (PLUGIN_CATEGORY_IDS.indexOf(pkg.category) >= 0) return pkg.category;
    const shelf = PLUGIN_CATEGORIES.find(function (category) {
      return (category.capabilities || []).indexOf(pkg.capability) >= 0;
    });
    if (shelf) return shelf.id;
    if (pkg.kind === 'preset-pack') return 'recipes';
    if (pkg.kind === 'palette-pack') return 'color';
    return 'more';
  }

  // Where the package sits in that list; `PLUGIN_CATEGORIES.length` is the
  // "More tools" slot after it, so a caller can sort or bucket without knowing
  // which ids exist.
  function pluginCategoryRank(pkg) {
    const at = PLUGIN_CATEGORY_IDS.indexOf(pluginCategory(pkg));
    return at < 0 ? PLUGIN_CATEGORIES.length : at;
  }

  function pluginCategoryLabel(id) {
    const found = PLUGIN_CATEGORIES.find(function (category) { return category.id === id; });
    return found ? found.label : 'More tools';
  }

  const PLUGIN_CAPABILITIES = [
    'ink-extractor', 'shape-press', 'color-scheme-maker', 'chapbook-press', 'glyph-foundry',
    'crepuscular-rays', 'epsilon-glow', 'modulation-lines', 'neo-glow', 'paper-distress',
    'riso-misprint', 'phosphor-mask', 'guilloche-plate',
    'plate-separator', 'proof-kit', 'ink-trap', 'contact-sheet', 'recipe-shelf', 'ink-ration', 'ink-check', 'chop',
    'reel', 'foundry-setting',
  ];

  // A tool package may name the modes it lights up. The list is deliberately
  // small and per capability: a pack can describe a tool, never extend one.
  const TOOL_MODES = {
    'plate-separator': ['single', 'sheet'],
    'proof-kit': ['proof', 'imposition'],
    'ink-trap': ['spread', 'choke'],
    'contact-sheet': ['brightness', 'contrast', 'gamma'],
    'ink-ration': ['luma', 'perceptual'],
    'ink-check': ['contrast', 'cvd'],
    'chop': ['square', 'circle', 'oval'],
    'reel': ['seed', 'timeline'],
    'foundry-setting': ['left', 'center', 'right'],
  };
  const EXTRACT_LABELS = { cins: 'CINS', median: 'Median cut', octree: 'Octree', polarity: 'Polarity' };

  function pluginSlug(value) {
    return /^[a-z][a-z0-9-]{1,47}$/.test(String(value || ''));
  }

  // The optional Type block a preset may carry (schema 2). Kept to plain JSON
  // scalars of a known shape: a pack can describe the type setting, never a
  // function or an object that the panel would later have to trust.
  const PRESET_TEXT_KEYS = ['on', 'category', 'ramp', 'size', 'distribution', 'offset', 'inject', 'font', 'usePalette', 'transparent', 'ink', 'bg', 'align', 'margin', 'leading', 'tracking'];

  function cleanPresetText(block, index) {
    if (!block || typeof block !== 'object' || Array.isArray(block)) {
      throw new Error('Preset ' + index + ' has a type block that is not an object');
    }
    const out = {};
    PRESET_TEXT_KEYS.forEach(function (key) {
      const value = block[key];
      if (value === undefined) return;
      if (typeof value === 'boolean' || (typeof value === 'number' && isFinite(value))) out[key] = value;
      else if (typeof value === 'string' && value.length <= 120) out[key] = value;
    });
    return out;
  }

  function validatePluginPackage(pkg) {
    if (!pkg || typeof pkg !== 'object' || Array.isArray(pkg)) throw new Error('A plugin must be a JSON object');
    if (pkg.schema !== 1) throw new Error('Unsupported plugin schema');
    if (!pluginSlug(pkg.id)) throw new Error('A plugin id must be lower-case letters, numbers and hyphens');
    if (typeof pkg.name !== 'string' || !pkg.name.trim() || pkg.name.length > 60) throw new Error('A plugin needs a name');
    if (!/^\d+\.\d+\.\d+$/.test(String(pkg.version || ''))) throw new Error('A plugin version must look like 1.0.0');
    if (PLUGIN_KINDS.indexOf(pkg.kind) < 0) throw new Error('Unknown plugin kind');
    if (typeof pkg.summary !== 'string' || pkg.summary.length > 240) throw new Error('A plugin needs a summary of 240 characters or fewer');
    const out = {
      schema: 1,
      id: pkg.id,
      name: pkg.name.trim(),
      version: pkg.version,
      kind: pkg.kind,
      category: PLUGIN_CATEGORY_IDS.indexOf(pkg.category) >= 0 ? pkg.category : '',
      summary: pkg.summary,
      author: typeof pkg.author === 'string' ? pkg.author.slice(0, 60) : 'Unknown',
      homepage: typeof pkg.homepage === 'string' && /^https?:\/\//.test(pkg.homepage) ? pkg.homepage.slice(0, 300) : '',
      data: {},
    };
    if (pkg.kind === 'tool') {
      if (PLUGIN_CAPABILITIES.indexOf(pkg.capability) < 0) throw new Error('Unknown plugin capability');
      out.capability = pkg.capability;
      if (pkg.data && typeof pkg.data === 'object') {
        if (pkg.capability === 'color-scheme-maker') {
          out.data.defaultCount = Math.max(2, Math.min(32, Math.round(pkg.data.defaultCount || 6)));
          out.data.defaultHarmony = SCHEME_HARMONIES.indexOf(pkg.data.defaultHarmony) >= 0
            ? pkg.data.defaultHarmony : 'analogous';
        } else {
          if (Array.isArray(pkg.data.methods)) {
            out.data.methods = pkg.data.methods.filter(function (m) { return EXTRACT_METHODS.indexOf(m) >= 0; });
          }
          const allowedModes = TOOL_MODES[pkg.capability] || null;
          if (Array.isArray(pkg.data.modes)) {
            out.data.modes = pkg.data.modes
              .filter(function (m) { return typeof m === 'string' && /^[a-z0-9-]{1,32}$/.test(m); })
              .filter(function (m) { return !allowedModes || allowedModes.indexOf(m) >= 0; })
              .slice(0, 16);
          }
          if (pkg.data.defaultCount) out.data.defaultCount = Math.max(2, Math.min(32, Math.round(pkg.data.defaultCount)));
        }
      }
      return out;
    }
    if (pkg.kind === 'palette-pack') {
      if (!pkg.data || !Array.isArray(pkg.data.palettes) || !pkg.data.palettes.length || pkg.data.palettes.length > 24) {
        throw new Error('A palette pack needs 1–24 palettes');
      }
      out.data.palettes = pkg.data.palettes.map(function (palette, index) {
        if (!palette || typeof palette !== 'object') throw new Error('Palette ' + (index + 1) + ' is not an object');
        if (!pluginSlug(palette.id)) throw new Error('Palette ' + (index + 1) + ' needs a lower-case id');
        if (typeof palette.name !== 'string' || !palette.name.trim() || palette.name.length > 60) {
          throw new Error('Palette ' + (index + 1) + ' needs a name of 60 characters or fewer');
        }
        if (!Array.isArray(palette.colors) || palette.colors.length < 2 || palette.colors.length > 64) {
          throw new Error('Palette ' + (index + 1) + ' needs 2–64 colours');
        }
        const colors = [];
        palette.colors.forEach(function (color) {
          let rgb;
          try { rgb = parseSingleColour(color); }
          catch (err) { throw new Error('Palette ' + (index + 1) + ' has a colour that is not hex or RGB'); }
          if (!colors.some(function (seen) { return sameColour(seen, rgb); })) colors.push(rgb);
        });
        if (colors.length < 2) throw new Error('Palette ' + (index + 1) + ' needs at least two different colours');
        const fullId = 'plugin-' + pkg.id + '-' + palette.id;
        if (fullId.length > 64) throw new Error('Palette ' + (index + 1) + ' has an id that is too long');
        return { id: palette.id, name: palette.name.trim(), colors: colors };
      });
      return out;
    }
    if (!pkg.data || !Array.isArray(pkg.data.presets) || !pkg.data.presets.length || pkg.data.presets.length > 24) {
      throw new Error('A preset pack needs 1–24 presets');
    }
    out.data.presets = pkg.data.presets.map(function (preset, index) {
      if (!preset || typeof preset !== 'object') throw new Error('Preset ' + (index + 1) + ' is not an object');
      if (!pluginSlug(preset.id)) throw new Error('Preset ' + (index + 1) + ' needs a lower-case id');
      if (typeof preset.name !== 'string' || !preset.name.trim() || preset.name.length > 60) throw new Error('Preset ' + (index + 1) + ' needs a name');
      if (!preset.settings || typeof preset.settings !== 'object' || Array.isArray(preset.settings)) {
        throw new Error('Preset ' + (index + 1) + ' needs a settings object');
      }
      let settings;
      try { settings = JSON.parse(JSON.stringify(preset.settings)); }
      catch (err) { throw new Error('Preset ' + (index + 1) + ' has settings that cannot be stored'); }
      const entry = { id: preset.id, name: preset.name.trim(), settings: settings };
      if (preset.text !== undefined) entry.text = cleanPresetText(preset.text, index + 1);
      return entry;
    });
    return out;
  }

  // ---- the print and ink tools -------------------------------------------

  // The nearest ink to a pixel, by the same squared distance the extractor
  // uses. Ties go to the earlier ink, so a plate map is deterministic.
  function nearestInk(r, g, b, colors) {
    let best = 0;
    let bestDistance = Infinity;
    for (let i = 0; i < colors.length; i++) {
      const color = colors[i];
      const d = colourDistance(color, [r, g, b]);
      if (d < bestDistance) { bestDistance = d; best = i; }
    }
    return best;
  }

  // One positive per ink: black where the proof uses that ink, white elsewhere.
  // Coverage is the share of the proof's pixels the plate would carry, which is
  // the number a screen printer wants before burning a screen.
  function separatePlates(data, w, h, colors) {
    if (!data || w < 1 || h < 1 || !colors || !colors.length) return { plates: [], total: 0 };
    const plates = colors.map(function (color) {
      const mask = new Uint8ClampedArray(w * h * 4);
      for (let p = 0; p < w * h; p++) {
        mask[p * 4] = 255; mask[p * 4 + 1] = 255; mask[p * 4 + 2] = 255; mask[p * 4 + 3] = 255;
      }
      return { color: color.slice(), count: 0, mask: mask };
    });
    for (let p = 0; p < w * h; p++) {
      const at = p * 4;
      if (data[at + 3] === 0) continue;
      const ink = nearestInk(data[at], data[at + 1], data[at + 2], colors);
      const plate = plates[ink];
      const to = p * 4;
      plate.mask[to] = 0; plate.mask[to + 1] = 0; plate.mask[to + 2] = 0;
      plate.count += 1;
    }
    const total = w * h;
    plates.forEach(function (plate) { plate.coverage = total ? plate.count / total : 0; });
    return { plates: plates, total: total };
  }

  // Only fully opaque palette pixels participate. Keep one index per pixel,
  // independent of palette size. A transparent gap or a third ink is a barrier.
  function indexProof(image, colors) {
    const { width, height, data } = image;
    const size = width * height;
    if (!Number.isInteger(size) || size <= 0 || data.length !== size * 4 ||
        colors.length > 65534) throw new Error('Invalid plate dimensions or palette');
    const lookup = new Map();
    const counts = new Uint32Array(colors.length);
    colors.forEach(([r, g, b], i) => lookup.set((r << 16) | (g << 8) | b, i));
    const pixels = new Uint16Array(size);
    for (let i = 0; i < size; i++) {
      const p = i * 4;
      if (data[p + 3] !== 255) continue;
      const ink = lookup.get((data[p] << 16) | (data[p + 1] << 8) | data[p + 2]);
      if (ink === undefined) continue;
      pixels[i] = ink + 1;
      counts[ink]++;
    }
    return { width, height, pixels, counts };
  }

  // Flood the target from its shared four-connected edge. The distance at
  // enqueue time prevents the scan direction from affecting the positive.
  function trapPlate(index, plate, neighbor, mode, radius) {
    const { width, height, pixels, counts } = index;
    if (!Number.isInteger(radius) || radius < 0 || radius > 8 ||
        !['spread', 'choke'].includes(mode) || plate === neighbor ||
        ![plate, neighbor].every(i => Number.isInteger(i) && i >= 0 && i < counts.length)) {
      throw new Error('Choose two different inks and a width of 0–8 px');
    }
    const spread = mode === 'spread';
    const seed = (spread ? plate : neighbor) + 1;
    const target = (spread ? neighbor : plate) + 1;
    const distance = new Uint8Array(pixels.length);
    const queue = new Uint32Array(counts[target - 1]);
    let tail = 0;
    function visit(i, depth) {
      if (pixels[i] !== target || distance[i]) return;
      distance[i] = depth;
      queue[tail++] = i;
    }
    function expand(i, depth) {
      const x = i % width;
      if (x) visit(i - 1, depth);
      if (x + 1 < width) visit(i + 1, depth);
      if (i >= width) visit(i - width, depth);
      if (i + width < pixels.length) visit(i + width, depth);
    }
    if (radius) {
      for (let i = 0; i < pixels.length; i++) if (pixels[i] === seed) expand(i, 1);
      for (let head = 0; head < tail; head++) {
        const i = queue[head];
        if (distance[i] < radius) expand(i, distance[i] + 1);
      }
    }
    const data = new Uint8ClampedArray(pixels.length * 4);
    for (let i = 0; i < pixels.length; i++) {
      const print = distance[i] ? spread : pixels[i] === plate + 1;
      const p = i * 4;
      data[p] = data[p + 1] = data[p + 2] = print ? 0 : 255;
      data[p + 3] = 255;
    }
    return { width, height, data, distance, changed: tail, count: counts[plate] + (spread ? tail : -tail) };
  }

  // Shift the whole bracket at a range limit so all three samples stay
  // distinct. The exact current value still appears at one end.
  function toneBracket(settings, axis, step) {
    if (!['brightness', 'contrast', 'gamma'].includes(axis) || ![0.05, 0.1, 0.2].includes(step)) {
      throw new Error('Unknown contact sheet settings');
    }
    const [min, max] = axis === 'gamma' ? [0.3, 3] : [0.5, 1.5];
    const value = settings.adjustments[axis];
    const mid = Math.max(min + step, Math.min(max - step, value));
    return [-1, 0, 1].map(offset => Number((mid + offset * step).toFixed(2)));
  }

  // Farthest-point sampling in RGB keeps the two extremes and then the inks
  // furthest from everything chosen so far: predictable, and it never invents
  // a colour that is not already in the palette.
  function reducePalette(colors, count) {
    const source = (colors || []).filter(function (c) {
      return c && c.length >= 3 && c.every(function (v) { return typeof v === 'number' && isFinite(v); });
    }).map(function (c) { return [clampByte(c[0]), clampByte(c[1]), clampByte(c[2])]; });
    const want = Math.max(2, Math.min(32, Math.round(Number(count) || 2)));
    const unique = [];
    source.forEach(function (color) {
      if (!unique.some(function (seen) { return seen[0] === color[0] && seen[1] === color[1] && seen[2] === color[2]; })) unique.push(color);
    });
    if (unique.length <= want) return unique.sort(function (a, b) { return lumaOf(a) - lumaOf(b); });
    const sorted = unique.slice().sort(function (a, b) { return lumaOf(a) - lumaOf(b); });
    const chosen = [sorted[0], sorted[sorted.length - 1]];
    while (chosen.length < want) {
      let pick = null;
      let pickDistance = -1;
      sorted.forEach(function (color) {
        if (chosen.indexOf(color) >= 0) return;
        let distance = Infinity;
        chosen.forEach(function (seen) { distance = Math.min(distance, colourDistance(seen, color)); });
        if (distance > pickDistance) { pickDistance = distance; pick = color; }
      });
      if (!pick) break;
      chosen.push(pick);
    }
    return chosen.sort(function (a, b) { return lumaOf(a) - lumaOf(b); });
  }

  const CVD_MATRICES = {
    protan: [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    deutan: [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
    tritan: [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
  };

  // A dichromacy approximation (the Machado/Brettel matrices) for previewing a
  // palette the way a protan, deutan or tritan reader may see it.
  function simulateCvd(rgb, kind) {
    const m = CVD_MATRICES[kind] || CVD_MATRICES.deutan;
    return [0, 1, 2].map(function (row) {
      return clampByte(m[row][0] * rgb[0] + m[row][1] * rgb[1] + m[row][2] * rgb[2]);
    });
  }

  // Every pair in a palette, its WCAG ratio, and the pairs that sit too close to
  // read as separate inks. The threshold is deliberately conservative: 1.5:1 is
  // about where two flat areas stop looking like different colours on paper.
  function auditPalette(colors) {
    const list = (colors || []).slice(0, 64);
    const pairs = [];
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const ratio = contrastRatio(list[i], list[j]);
        pairs.push({ a: i, b: j, ratio: Math.round(ratio * 100) / 100 });
      }
    }
    const ratios = pairs.map(function (pair) { return pair.ratio; });
    return {
      colors: list,
      pairs: pairs,
      low: pairs.filter(function (pair) { return pair.ratio < 1.5; }),
      min: ratios.length ? Math.min.apply(null, ratios) : 1,
      max: ratios.length ? Math.max.apply(null, ratios) : 1,
    };
  }

  // Where a proof kit puts its pages: one, two side by side, or a four-up grid.
  function impositionSlots(count, pageW, pageH, gutter, margin) {
    const pages = Math.max(1, Math.min(4, Math.round(Number(count) || 1)));
    const cols = pages === 1 ? 1 : 2;
    const rows = pages <= 2 ? 1 : 2;
    const gap = Math.max(0, Number(gutter) || 0);
    const edge = Math.max(0, Number(margin) || 0);
    const cellW = Math.max(1, Math.floor((pageW - edge * 2 - gap * (cols - 1)) / cols));
    const cellH = Math.max(1, Math.floor((pageH - edge * 2 - gap * (rows - 1)) / rows));
    const slots = [];
    for (let i = 0; i < pages; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      slots.push({
        x: edge + col * (cellW + gap),
        y: edge + row * (cellH + gap),
        w: cellW,
        h: cellH,
      });
    }
    return slots;
  }

  // ---- GIF ----

  // GIF's LZW: codes of a growing width, a dictionary reset when it fills, and
  // the stream packed into 255-byte sub-blocks by the caller.
  function gifLzw(indices, minCodeSize) {
    const clearCode = 1 << minCodeSize;
    const endCode = clearCode + 1;
    let codeSize = minCodeSize + 1;
    let nextCode = endCode + 1;
    let dict = new Map();
    const out = [];
    let chunk = 0;
    let bits = 0;
    function emit(code) {
      chunk |= code << bits;
      bits += codeSize;
      while (bits >= 8) {
        out.push(chunk & 0xff);
        chunk >>= 8;
        bits -= 8;
      }
    }
    emit(clearCode);
    let prefix = indices.length ? indices[0] : 0;
    for (let i = 1; i < indices.length; i++) {
      const next = indices[i];
      const key = prefix * 4096 + next;
      const found = dict.get(key);
      if (found !== undefined) { prefix = found; continue; }
      emit(prefix);
      if (nextCode < 4096) {
        dict.set(key, nextCode);
        nextCode += 1;
        if (nextCode === (1 << codeSize) && codeSize < 12) codeSize += 1;
      } else {
        emit(clearCode);
        dict = new Map();
        codeSize = minCodeSize + 1;
        nextCode = endCode + 1;
      }
      prefix = next;
    }
    emit(prefix);
    emit(endCode);
    if (bits > 0) out.push(chunk & 0xff);
    return out;
  }

  // A looping GIF89a with one global palette taken from the first frame. The
  // frames are RGBA buffers of the same size; delay is in hundredths of a
  // second. Nothing here reaches the network or a library.
  function encodeGif(frames, width, height, delayCs) {
    const w = Math.max(1, Math.round(Number(width) || 0));
    const h = Math.max(1, Math.round(Number(height) || 0));
    const list = (frames || []).filter(function (frame) {
      return frame && frame.data && frame.data.length === w * h * 4;
    });
    if (!list.length) return null;
    let palette = [];
    try { palette = extractPalette(list[0].data, w, h, 250, 'median') || []; } catch (err) { palette = []; }
    if (palette.length < 2) palette = [[0, 0, 0], [255, 255, 255]];
    palette = palette.slice(0, 256);
    let gctBits = 1;
    while ((1 << gctBits) < palette.length) gctBits += 1;
    const gctSize = 1 << gctBits;
    const minCodeSize = Math.max(2, gctBits);
    const bytes = [];
    const u8 = function (v) { bytes.push(v & 0xff); };
    const u16 = function (v) { bytes.push(v & 0xff, (v >> 8) & 0xff); };
    'GIF89a'.split('').forEach(function (c) { u8(c.charCodeAt(0)); });
    u16(w); u16(h);
    u8(0x80 | ((gctBits - 1) << 4) | (gctBits - 1));
    u8(0); u8(0);
    for (let i = 0; i < gctSize; i++) {
      const color = palette[i] || palette[0];
      u8(color[0]); u8(color[1]); u8(color[2]);
    }
    // Netscape looping extension: loop forever.
    [0x21, 0xff, 0x0b].forEach(u8);
    'NETSCAPE2.0'.split('').forEach(function (c) { u8(c.charCodeAt(0)); });
    [0x03, 0x01, 0x00, 0x00, 0x00].forEach(u8);
    const delay = Math.max(2, Math.round(Number(delayCs) || 10));
    list.forEach(function (frame) {
      u8(0x21); u8(0xf9); u8(0x04); u8(0x04); u16(delay); u8(0); u8(0);
      u8(0x2c); u16(0); u16(0); u16(w); u16(h); u8(0);
      const data = frame.data;
      const indices = new Uint8Array(w * h);
      for (let p = 0; p < w * h; p++) {
        const at = p * 4;
        const r = data[at], g = data[at + 1], b = data[at + 2];
        let best = 0;
        let bestDistance = Infinity;
        for (let i = 0; i < palette.length; i++) {
          const c = palette[i];
          const dr = r - c[0], dg = g - c[1], db = b - c[2];
          const distance = dr * dr * 0.3 + dg * dg * 0.59 + db * db * 0.11;
          if (distance < bestDistance) { bestDistance = distance; best = i; }
        }
        indices[p] = best;
      }
      u8(minCodeSize);
      const coded = gifLzw(indices, minCodeSize);
      for (let i = 0; i < coded.length; i += 255) {
        const block = coded.slice(i, i + 255);
        u8(block.length);
        block.forEach(u8);
      }
      u8(0);
    });
    u8(0x3b);
    return new Uint8Array(bytes);
  }

  // Every catalogue in the app is `[{ id, ... }]` and every lookup is the
  // same scan. The shell carried seven copies of it; these are the scan, once.
  function byId(list, id) {
    return list.find(function (entry) { return entry.id === id; });
  }

  function indexOfId(list, id) {
    return list.findIndex(function (entry) { return entry.id === id; });
  }

  // The arrow steppers walk one catalogue; the algorithm and the palette
  // step are the same walk over a different list. Nothing selected (-1) starts
  // at the first entry rather than wrapping backwards out of the list.
  function stepThrough(list, current, delta) {
    const at = Math.max(0, indexOfId(list, current));
    return list[(at + delta + list.length) % list.length];
  }

  // ---- settings paths ----

  // The rail describes every control as a path ("adjustments.contrast"), which
  // is what lets one binding list drive both reading and writing.
  function getPath(obj, path) {
    return path.split('.').reduce(function (value, key) { return value[key]; }, obj);
  }

  function setPath(obj, path, value) {
    const parts = path.split('.');
    const leaf = parts.pop();
    parts.reduce(function (target, key) { return target[key]; }, obj)[leaf] = value;
  }

  // ---- the rail ----

  // Every `<select>` in the console is built here. `spec.label` names an
  // entry, `spec.group` (the algorithm picker is the only one) splits them
  // into optgroups, and `spec.placeholder` prepends the empty first row a
  // picker needs. Options and groups keep catalogue order, and a group that
  // recurs later joins the group already on screen.
  function buildSelect(node, entries, spec) {
    const want = spec || {};
    const label = want.label || function (entry) { return entry.name || entry.id; };
    if (want.placeholder) {
      const blank = document.createElement('option');
      blank.value = '';
      blank.textContent = want.placeholder;
      node.appendChild(blank);
    }
    const groups = {};
    entries.forEach(function (entry) {
      let host = node;
      const name = want.group ? want.group(entry) : '';
      if (name) {
        if (!groups[name]) {
          groups[name] = document.createElement('optgroup');
          groups[name].label = name;
          node.appendChild(groups[name]);
        }
        host = groups[name];
      }
      const option = document.createElement('option');
      option.value = entry.id;
      option.textContent = label(entry);
      host.appendChild(option);
    });
    return node;
  }

  // A station's one-line summary is always "the parts that are not the default,
  // joined", or a word for nothing set.
  function summarise(parts, fallback) {
    return parts.length ? parts.join(' · ') : fallback;
  }

  function setNote(node, value) {
    if (node) node.textContent = value;
  }

  // "C64 · 16c": the palette without its parenthetical, plus its ink count.
  function shortPalette(palette) {
    return palette.name.replace(/\s*\(.*?\)/, '') + ' · ' + palette.colors.length + 'c';
  }

  const Core = {
    clampByte: clampByte,
    rgbToHex: rgbToHex,
    hexToRgb: hexToRgb,
    parseHexColour: parseHexColour,
    parsePaletteText: parsePaletteText,
    paletteId: paletteId,
    cleanPaletteName: cleanPaletteName,
    rgbToHsl: rgbToHsl,
    hslToRgb: hslToRgb,
    schemeColours: schemeColours,
    sortSchemeColours: sortSchemeColours,
    schemeName: schemeName,
    schemeSafety: schemeSafety,
    relativeLuminance: relativeLuminance,
    contrastRatio: contrastRatio,
    lospecPaletteUrl: lospecPaletteUrl,
    SCHEME_HARMONIES: SCHEME_HARMONIES,
    extractPalette: extractPalette,
    EXTRACT_METHODS: EXTRACT_METHODS,
    EXTRACT_LABELS: EXTRACT_LABELS,
    validatePluginPackage: validatePluginPackage,
    PLUGIN_KINDS: PLUGIN_KINDS,
    PLUGIN_CATEGORIES: PLUGIN_CATEGORIES,
    pluginCategory: pluginCategory,
    pluginCategoryRank: pluginCategoryRank,
    pluginCategoryLabel: pluginCategoryLabel,
    separatePlates: separatePlates,
    indexProof, trapPlate, toneBracket,
    nearestInk: nearestInk,
    reducePalette: reducePalette,
    simulateCvd: simulateCvd,
    CVD_KINDS: ['protan', 'deutan', 'tritan'],
    auditPalette: auditPalette,
    impositionSlots: impositionSlots,
    encodeGif: encodeGif,
    byId: byId,
    indexOfId: indexOfId,
    stepThrough: stepThrough,
    getPath: getPath,
    setPath: setPath,
    buildSelect: buildSelect,
    summarise: summarise,
    setNote: setNote,
    shortPalette: shortPalette,
  };

  global.DitherCore = Core;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = Core;
  }
})(typeof window !== 'undefined' ? window : globalThis);
