/* core.test.js: Node tests for the desktop core (src/renderer/core.js).
 *
 * The core is DOM-free at load, so its rules can be pinned here: the colour
 * round trip, the catalogue lookups the steppers and the menus share, the
 * settings paths the rail binds to, the station notes, and the one dropdown
 * builder the console's five selects are now made of.
 *
 * Run from this folder:  node tools/core.test.js
 */

'use strict';

const assert = require('assert');
const Core = require('../src/renderer/core.js');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    passed++;
    console.log('  ok   ' + name);
  } catch (err) {
    failed++;
    console.log('  FAIL ' + name);
    console.log('       ' + (err && err.message));
  }
}

function group(name) {
  console.log('\n' + name);
}

// `buildSelect` is the only part of the core that touches the DOM, and only when
// it is called: a two-field element is enough to pin what it builds. Placed here
// because a real `document` must not exist for the tests above.
function fakeElement(tag) {
  return {
    tagName: tag,
    children: [],
    appendChild: function (child) { this.children.push(child); return child; },
  };
}

// ---- colour ----

group('colour');

test('rgbToHex writes a lower-case #rrggbb', function () {
  assert.strictEqual(Core.rgbToHex([255, 136, 0]), '#ff8800');
  assert.strictEqual(Core.rgbToHex([0, 0, 0]), '#000000');
  assert.strictEqual(Core.rgbToHex([255, 255, 255]), '#ffffff');
});

test('rgbToHex pads a single-digit channel', function () {
  assert.strictEqual(Core.rgbToHex([1, 2, 3]), '#010203');
  assert.strictEqual(Core.rgbToHex([15, 16, 17]), '#0f1011');
});

test('rgbToHex clamps and rounds, so a stray value cannot print four digits', function () {
  assert.strictEqual(Core.rgbToHex([-20, 300, 127.6]), '#00ff80');
  assert.strictEqual(Core.rgbToHex([127.4, 0.5, 254.5]), '#7f01ff');
});

test('rgbToHex treats a missing channel as 0', function () {
  assert.strictEqual(Core.rgbToHex([10, undefined, NaN]), '#0a0000');
});

test('hexToRgb reads a colour with or without the hash', function () {
  assert.deepStrictEqual(Core.hexToRgb('#ff8800'), [255, 136, 0]);
  assert.deepStrictEqual(Core.hexToRgb('ff8800'), [255, 136, 0]);
  assert.deepStrictEqual(Core.hexToRgb('#FF8800'), [255, 136, 0]);
});

test('hexToRgb is black for anything it cannot read', function () {
  assert.deepStrictEqual(Core.hexToRgb(''), [0, 0, 0]);
  assert.deepStrictEqual(Core.hexToRgb('nope'), [0, 0, 0]);
  assert.deepStrictEqual(Core.hexToRgb('#12345'), [0, 0, 0]);
  assert.deepStrictEqual(Core.hexToRgb(null), [0, 0, 0]);
  assert.deepStrictEqual(Core.hexToRgb(undefined), [0, 0, 0]);
});

test('parseHexColour accepts six digits and three, and rejects the rest', function () {
  assert.deepStrictEqual(Core.parseHexColour('#ff8800'), [255, 136, 0]);
  assert.deepStrictEqual(Core.parseHexColour('f80'), [255, 136, 0]);
  assert.strictEqual(Core.parseHexColour('#12345'), null);
  assert.strictEqual(Core.parseHexColour('not a colour'), null);
});

test('the pair round-trips every byte value', function () {
  for (let v = 0; v < 256; v++) {
    assert.deepStrictEqual(Core.hexToRgb(Core.rgbToHex([v, 255 - v, v])), [v, 255 - v, v]);
  }
});

// ---- colour schemes ----

group('colour schemes');

test('rgbToHsl and hslToRgb round-trip the primaries', function () {
  [[255, 0, 0], [0, 255, 0], [0, 0, 255], [128, 128, 128], [255, 255, 255]].forEach(function (rgb) {
    const hsl = Core.rgbToHsl(rgb);
    const back = Core.hslToRgb(hsl.h, hsl.s, hsl.l);
    assert.ok(back.every(function (v, i) { return Math.abs(v - rgb[i]) <= 2; }), rgb + ' -> ' + back);
  });
});

test('schemeColours returns the requested number of valid, distinct inks', function () {
  Core.SCHEME_HARMONIES.forEach(function (mode) {
    const colors = Core.schemeColours([210, 80, 40], 6, mode, 1234);
    assert.strictEqual(colors.length, 6, mode);
    colors.forEach(function (rgb) {
      assert.ok(rgb.length === 3 && rgb.every(function (v) { return v >= 0 && v <= 255; }), mode + ' channel');
    });
    const keys = new Set(colors.map(function (rgb) { return rgb.join(','); }));
    assert.strictEqual(keys.size, 6, mode + ' duplicates');
  });
});

test('a scheme can hold up to 32 inks for Lospec-sized palettes', function () {
  assert.strictEqual(Core.schemeColours([255, 107, 53], 32, 'free', 4).length, 32);
});

test('a scheme is deterministic for a seed and changes with it', function () {
  const a = Core.schemeColours([40, 140, 210], 7, 'analogous', 99);
  const b = Core.schemeColours([40, 140, 210], 7, 'analogous', 99);
  const c = Core.schemeColours([40, 140, 210], 7, 'analogous', 100);
  assert.deepStrictEqual(a, b);
  assert.notDeepStrictEqual(a, c);
});

test('harmony rules keep their promise around the base hue', function () {
  const base = [255, 0, 0];
  const analogous = Core.schemeColours(base, 6, 'analogous', 7).map(function (rgb) { return Core.rgbToHsl(rgb).h; });
  analogous.forEach(function (hue) {
    const distance = Math.min(Math.abs(hue), 360 - Math.abs(hue));
    assert.ok(distance <= 64, 'analogous hue ' + hue);
  });
  const complements = Core.schemeColours(base, 4, 'complement', 7).map(function (rgb) { return Core.rgbToHsl(rgb).h; });
  assert.ok(complements.some(function (hue) { return Math.abs(hue) <= 8 || Math.abs(hue - 360) <= 8; }));
  assert.ok(complements.some(function (hue) { return Math.abs(hue - 180) <= 10; }));
});

test('sortSchemeColours sorts by luma or around the wheel', function () {
  const colors = [[255, 255, 255], [0, 0, 0], [120, 40, 20], [30, 90, 200]];
  const luma = Core.sortSchemeColours(colors, 'tone');
  const lumaOf = function (c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
  for (let i = 1; i < luma.length; i++) assert.ok(lumaOf(luma[i]) >= lumaOf(luma[i - 1]));
  const wheel = Core.sortSchemeColours(colors, 'hue').map(function (c) { return Core.rgbToHsl(c).h; });
  for (let i = 1; i < wheel.length; i++) assert.ok(wheel[i] >= wheel[i - 1]);
});

test('schemeSafety measures neighbour separation, contrast and order', function () {
  const safe = Core.schemeSafety([[0, 0, 0], [128, 128, 128], [255, 255, 255]]);
  assert.strictEqual(safe.level, 'safe');
  assert.strictEqual(safe.ordered, true);
  assert.ok(safe.minStep > 100 && safe.maxContrast > 20, JSON.stringify(safe));
  const muddy = Core.schemeSafety([[100, 100, 100], [104, 104, 104], [200, 200, 200]]);
  assert.strictEqual(muddy.level, 'muddy');
  assert.ok(muddy.minStep < 6);
  const unordered = Core.schemeSafety([[255, 255, 255], [0, 0, 0]]);
  assert.strictEqual(unordered.ordered, false);
  const duplicate = Core.schemeSafety([[0, 0, 0], [0, 0, 0], [255, 255, 255]]);
  assert.strictEqual(duplicate.duplicates, 1);
});

test('lospecPaletteUrl accepts a slug or palette URL and rejects other hosts', function () {
  assert.strictEqual(Core.lospecPaletteUrl('greyt-bit'), 'https://lospec.com/palette-list/greyt-bit.json');
  assert.strictEqual(Core.lospecPaletteUrl('https://lospec.com/palette-list/greyt-bit'),
    'https://lospec.com/palette-list/greyt-bit.json');
  assert.strictEqual(Core.lospecPaletteUrl('https://lospec.com/palette-list/greyt-bit.json?ref=x'),
    'https://lospec.com/palette-list/greyt-bit.json');
  assert.strictEqual(Core.lospecPaletteUrl('https://example.com/palette-list/greyt-bit'), '');
  assert.strictEqual(Core.lospecPaletteUrl('javascript:alert(1)'), '');
});

test('schemeName is a readable two-word name built from the inks', function () {
  assert.strictEqual(Core.schemeName([]), 'Untitled scheme');
  const name = Core.schemeName([[40, 70, 180], [255, 90, 40], [245, 220, 180]]);
  assert.ok(/^[A-Z][a-z]+ [A-Z][a-z]+$/.test(name), name);
});

// ---- palette import ----

group('palette import');

test('a JSON array of hex strings is a palette', function () {
  const parsed = Core.parsePaletteText('["#1a1c2c", "#5d275d", "#b13e53"]', 'Fallback');
  assert.deepStrictEqual(parsed.colors, [[26, 28, 44], [93, 39, 93], [177, 62, 83]]);
  assert.strictEqual(parsed.name, 'Fallback');
});

test('a JSON object carries its own name and colours', function () {
  const parsed = Core.parsePaletteText('{"name":"Lospec 4","colors":["#000","#f00","#fff","#0f0"]}');
  assert.strictEqual(parsed.name, 'Lospec 4');
  assert.deepStrictEqual(parsed.colors, [[0, 0, 0], [255, 0, 0], [255, 255, 255], [0, 255, 0]]);
});

test('a Lospec JSON palette without hashes is read', function () {
  const parsed = Core.parsePaletteText('{"name":"Greyt-bit","author":"Sam Keddy","colors":["574368","8488d3"]}', 'Lospec');
  assert.strictEqual(parsed.name, 'Greyt-bit');
  assert.deepStrictEqual(parsed.colors, [[0x57, 0x43, 0x68], [0x84, 0x88, 0xd3]]);
});

test('a plain hex list takes commas, spaces, semicolons and lines', function () {
  const parsed = Core.parsePaletteText('#000000, #ff0000\n#ffffff; 00ff00', 'Smoke');
  assert.strictEqual(parsed.colors.length, 4);
  assert.deepStrictEqual(parsed.colors[3], [0, 255, 0]);
});

test('rgb triples and colour objects are read too', function () {
  const parsed = Core.parsePaletteText('[[1,2,3], {"hex":"#ffffff"}]');
  assert.deepStrictEqual(parsed.colors, [[1, 2, 3], [255, 255, 255]]);
});

test('duplicate inks collapse, and a palette still needs two colours', function () {
  const parsed = Core.parsePaletteText('#000 #000 #fff');
  assert.deepStrictEqual(parsed.colors, [[0, 0, 0], [255, 255, 255]]);
  assert.throws(function () { Core.parsePaletteText('#000 #000'); }, /two different colours/);
  assert.throws(function () { Core.parsePaletteText('not a colour'); }, /not a hex colour/);
  assert.throws(function () { Core.parsePaletteText('[]'); }, /at least two colours/);
});

test('the import id is readable, stable and never collides', function () {
  assert.strictEqual(Core.paletteId('My Great Palette', []), 'custom-my-great-palette');
  assert.strictEqual(Core.paletteId('My Great Palette', ['custom-my-great-palette']), 'custom-my-great-palette-2');
  assert.strictEqual(Core.paletteId('  ...  ', []), 'custom-palette');
});

// ---- catalogues ----

group('palette extraction and plugin packages');

test('all four extractors return readable inks from a synthetic photo', function () {
  const width = 24, height = 24;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const p = i * 4;
    data[p] = i % 3 === 0 ? 230 : 20;
    data[p + 1] = i % 3 === 1 ? 210 : 20;
    data[p + 2] = i % 3 === 2 ? 190 : 20;
    data[p + 3] = 255;
  }
  Core.EXTRACT_METHODS.forEach(function (method) {
    const colors = Core.extractPalette(data, width, height, 6, method);
    assert.ok(colors.length >= 2 && colors.length <= 6, method + ' returned ' + colors.length);
    colors.forEach(function (c) {
      assert.strictEqual(c.length, 3);
      c.forEach(function (v) { assert.ok(v >= 0 && v <= 255, method + ' channel ' + v); });
    });
    const luma = function (c) { return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; };
    for (let i = 1; i < colors.length; i++) {
      assert.ok(luma(colors[i]) >= luma(colors[i - 1]), method + ' sorts dark to light');
    }
  });
});

test('the extractor clamps the request and rejects an empty image', function () {
  const data = new Uint8ClampedArray(4 * 4 * 4);
  for (let i = 0; i < 16; i++) { data[i * 4] = i * 16; data[i * 4 + 3] = 255; }
  assert.strictEqual(Core.extractPalette(data, 4, 4, 999, 'median').length <= 32, true);
  assert.throws(function () { Core.extractPalette(null, 0, 0, 8, 'cins'); }, /image/);
});

test('a plugin package is normalised and unknown fields are dropped', function () {
  const pkg = Core.validatePluginPackage({
    schema: 1,
    id: 'demo-tool',
    name: 'Demo Tool',
    version: '1.2.3',
    kind: 'tool',
    capability: 'ink-extractor',
    summary: 'A test package',
    author: 'Test',
    category: 'not-a-category',
    main: 'evil.js',
    data: { methods: ['cins', 'bogus'], defaultCount: 12 },
  });
  assert.strictEqual(pkg.id, 'demo-tool');
  assert.deepStrictEqual(pkg.data.methods, ['cins']);
  assert.strictEqual(pkg.main, undefined);
  assert.strictEqual(pkg.category, '');
});

test('a known category is kept, and a package without one is filed by its capability or kind', function () {
  const pkg = Core.validatePluginPackage({
    schema: 1, id: 'print-pack', name: 'Print Pack', version: '1.0.0', kind: 'palette-pack',
    category: 'print', summary: 'A test pack',
    data: { palettes: [{ id: 'main', name: 'Main', colors: ['#000000', '#ffffff'] }] },
  });
  assert.strictEqual(pkg.category, 'print');
  assert.strictEqual(Core.pluginCategory(pkg), 'print');
  assert.strictEqual(Core.pluginCategory({ kind: 'preset-pack' }), 'recipes');
  assert.strictEqual(Core.pluginCategory({ kind: 'palette-pack' }), 'color');
  assert.strictEqual(Core.pluginCategory({ kind: 'tool' }), 'more');
  assert.strictEqual(Core.pluginCategory({ kind: 'tool', capability: 'ink-extractor' }), 'color');
  assert.strictEqual(Core.pluginCategory({ kind: 'tool', capability: 'reel' }), 'workflow');
  assert.strictEqual(Core.pluginCategory({ kind: 'tool', capability: 'not-a-capability' }), 'more');
  assert.strictEqual(Core.pluginCategory(null), 'more');
  assert.strictEqual(Core.pluginCategoryLabel('type'), 'Type & glyphs');
  assert.strictEqual(Core.pluginCategoryLabel('more'), 'More tools');
  assert.strictEqual(Core.pluginCategoryRank({ category: 'color' }), 0);
  assert.strictEqual(Core.pluginCategoryRank({ category: 'somewhere-else' }), Core.PLUGIN_CATEGORIES.length);
});

test('a palette pack validates names, ids and hex colours', function () {
  const pkg = Core.validatePluginPackage({
    schema: 1,
    id: 'demo-palette-pack',
    name: 'Demo Palette Pack',
    version: '1.0.0',
    kind: 'palette-pack',
    summary: 'A test pack',
    data: { palettes: [{ id: 'main', name: 'Main', colors: ['#000000', '#ff0000'] }] },
  });
  assert.strictEqual(pkg.kind, 'palette-pack');
  assert.deepStrictEqual(pkg.data.palettes[0].colors, [[0, 0, 0], [255, 0, 0]]);
  assert.throws(function () {
    Core.validatePluginPackage({ schema: 1, id: 'bad-pack', name: 'Bad', version: '1.0.0', kind: 'palette-pack', summary: 'x', data: { palettes: [{ id: 'main', name: 'Main', colors: ['#000'] }] } });
  }, /2–64/);
});

test('a scheme-maker package keeps only its harmony defaults', function () {
  const pkg = Core.validatePluginPackage({
    schema: 1,
    id: 'scheme-tool',
    name: 'Scheme Tool',
    version: '1.0.0',
    kind: 'tool',
    capability: 'color-scheme-maker',
    summary: 'A test package',
    data: { defaultCount: 99, defaultHarmony: 'not-a-harmony', methods: ['cins'], main: 'evil.js' },
  });
  assert.strictEqual(pkg.capability, 'color-scheme-maker');
  assert.strictEqual(pkg.data.defaultCount, 32);
  assert.strictEqual(pkg.data.defaultHarmony, 'analogous');
  assert.strictEqual(pkg.data.methods, undefined);
});

test('the five effect plugins pass the capability allowlist and preserve mode lists', function () {
  ['crepuscular-rays', 'epsilon-glow', 'riso-misprint', 'phosphor-mask', 'guilloche-plate'].forEach(function (capability) {
    const pkg = Core.validatePluginPackage({
      schema: 1,
      id: capability,
      name: capability,
      version: '1.1.0',
      kind: 'tool',
      capability: capability,
      summary: 'A declarative effect package',
      data: { modes: ['a', 'b', 'BAD MODE!'] },
    });
    assert.strictEqual(pkg.capability, capability);
    assert.deepStrictEqual(pkg.data.modes, ['a', 'b']);
  });
});

test('a plugin package cannot smuggle a script or a bad preset', function () {
  assert.throws(function () {
    Core.validatePluginPackage({ schema: 1, id: 'bad', name: 'Bad', version: '1.0.0', kind: 'tool', capability: 'nope', summary: 'x' });
  }, /capability/);
  assert.throws(function () {
    Core.validatePluginPackage({ schema: 1, id: 'bad', name: 'Bad', version: '1.0.0', kind: 'preset-pack', summary: 'x', data: { presets: [] } });
  }, /1–24/);
  assert.throws(function () {
    Core.validatePluginPackage({ schema: 1, id: 'bad', name: 'Bad', version: '1.0.0', kind: 'preset-pack', summary: 'x', data: { presets: [{ id: 'ok', name: 'Ok', settings: [] }] } });
  }, /settings object/);
});

test('a preset keeps its optional type block and only plain values from it', function () {
  const pkg = Core.validatePluginPackage({
    schema: 1, id: 'rune-pack', name: 'Rune Pack', version: '1.0.0', kind: 'preset-pack', summary: 'x',
    data: { presets: [{
      id: 'rune-recipe',
      name: 'Rune Recipe',
      settings: { algorithm: 'sierra' },
      text: { on: true, ramp: 'script-dense', size: 8, ink: '#e7c98d', run: function () {}, nested: { a: 1 } },
    }] },
  });
  assert.deepStrictEqual(pkg.data.presets[0].text, { on: true, ramp: 'script-dense', size: 8, ink: '#e7c98d' });
  assert.throws(function () {
    Core.validatePluginPackage({
      schema: 1, id: 'bad-text', name: 'Bad Text', version: '1.0.0', kind: 'preset-pack', summary: 'x',
      data: { presets: [{ id: 'ok', name: 'Ok', settings: {}, text: [] }] },
    });
  }, /type block/);
});

// ---- catalogues ----

group('catalogues');

const LIST = [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }, { id: 'c', name: 'C' }];

test('byId finds an entry, and nothing means nothing', function () {
  assert.strictEqual(Core.byId(LIST, 'b').name, 'B');
  assert.strictEqual(Core.byId(LIST, 'zz'), undefined);
});

test('indexOfId reports where an entry is, or -1', function () {
  assert.strictEqual(Core.indexOfId(LIST, 'c'), 2);
  assert.strictEqual(Core.indexOfId(LIST, 'zz'), -1);
});

test('stepThrough walks the list and wraps at both ends', function () {
  assert.strictEqual(Core.stepThrough(LIST, 'a', 1).id, 'b');
  assert.strictEqual(Core.stepThrough(LIST, 'c', 1).id, 'a');
  assert.strictEqual(Core.stepThrough(LIST, 'a', -1).id, 'c');
  assert.strictEqual(Core.stepThrough(LIST, 'c', -1).id, 'b');
});

test('stepThrough starts at the first entry when nothing is selected', function () {
  assert.strictEqual(Core.stepThrough(LIST, 'zz', 1).id, 'b');
  assert.strictEqual(Core.stepThrough(LIST, 'zz', -1).id, 'c');
});

// ---- settings paths ----

group('settings paths');

test('getPath reads a nested setting', function () {
  const settings = { adjustments: { contrast: 1.4 }, palette: 'c64' };
  assert.strictEqual(Core.getPath(settings, 'adjustments.contrast'), 1.4);
  assert.strictEqual(Core.getPath(settings, 'palette'), 'c64');
});

test('setPath writes one nested setting and leaves its neighbours alone', function () {
  const settings = { adjustments: { contrast: 1, gamma: 1 }, palette: 'c64' };
  Core.setPath(settings, 'adjustments.contrast', 1.4);
  Core.setPath(settings, 'palette', 'gameboy');
  assert.deepStrictEqual(settings, { adjustments: { contrast: 1.4, gamma: 1 }, palette: 'gameboy' });
});

// ---- the rail ----

group('the rail');

test('summarise joins the parts it is given', function () {
  assert.strictEqual(Core.summarise(['B12', 'g1.20'], 'neutral'), 'B12 · g1.20');
});

test('summarise falls back when there is nothing to say', function () {
  assert.strictEqual(Core.summarise([], 'none'), 'none');
});

test('shortPalette drops the parenthetical and adds the ink count', function () {
  assert.strictEqual(Core.shortPalette({ name: 'Game Boy (DMG)', colors: [0, 1, 2, 3] }), 'Game Boy · 4c');
  assert.strictEqual(Core.shortPalette({ name: 'C64', colors: [0, 1] }), 'C64 · 2c');
});

test('setNote tolerates a missing node', function () {
  assert.doesNotThrow(function () { Core.setNote(null, 'anything'); });
  const node = {};
  Core.setNote(node, 'Press · Bayer 8×8');
  assert.strictEqual(node.textContent, 'Press · Bayer 8×8');
});

// ---- the dropdown builder ----

group('the dropdown builder');

global.document = { createElement: fakeElement };

test('buildSelect fills a plain list in catalogue order', function () {
  const node = fakeElement('select');
  Core.buildSelect(node, LIST, { label: function (entry) { return entry.name; } });
  assert.strictEqual(node.children.length, 3);
  assert.deepStrictEqual(node.children.map(function (o) { return o.value; }), ['a', 'b', 'c']);
  assert.deepStrictEqual(node.children.map(function (o) { return o.textContent; }), ['A', 'B', 'C']);
  assert.deepStrictEqual(node.children.map(function (o) { return o.tagName; }), ['option', 'option', 'option']);
});

test('buildSelect groups by key, in first-seen order', function () {
  const node = fakeElement('select');
  const entries = [
    { id: 'x', name: 'X', section: 'Ordered' },
    { id: 'y', name: 'Y', section: 'Noise' },
    { id: 'z', name: 'Z', section: 'Ordered' },
  ];
  Core.buildSelect(node, entries, {
    group: function (entry) { return entry.section; },
    label: function (entry) { return entry.name; },
  });
  assert.strictEqual(node.children.length, 2);
  assert.deepStrictEqual(node.children.map(function (g) { return g.label; }), ['Ordered', 'Noise']);
  assert.deepStrictEqual(node.children.map(function (g) { return g.tagName; }), ['optgroup', 'optgroup']);
  assert.deepStrictEqual(node.children[0].children.map(function (o) { return o.value; }), ['x', 'z']);
  assert.deepStrictEqual(node.children[1].children.map(function (o) { return o.value; }), ['y']);
});

test('buildSelect prepends a placeholder with an empty value', function () {
  const node = fakeElement('select');
  Core.buildSelect(node, LIST, {
    placeholder: 'Choose a recipe…',
    label: function (entry) { return entry.name; },
  });
  assert.strictEqual(node.children.length, 4);
  assert.strictEqual(node.children[0].value, '');
  assert.strictEqual(node.children[0].textContent, 'Choose a recipe…');
  assert.strictEqual(node.children[1].value, 'a');
});

test('buildSelect falls back to the entry name, then to its id', function () {
  const node = fakeElement('select');
  Core.buildSelect(node, [{ id: 'a', name: 'A' }, { id: 'b' }], {});
  assert.deepStrictEqual(node.children.map(function (o) { return o.textContent; }), ['A', 'b']);
});

group('print tools');

test('Ink Trap only crosses the selected edge, one four-connected pixel per step', function () {
  const colors = [[0, 0, 0], [255, 255, 255], [255, 0, 0]];
  const channels = {
    a: [...colors[0], 255], b: [...colors[1], 255], c: [...colors[2], 255],
    x: [...colors[1], 0], y: [...colors[1], 127], z: [254, 254, 254, 255],
  };
  function proof(rows) {
    const data = new Uint8ClampedArray([...rows.join('')].flatMap(key => channels[key]));
    return Core.indexProof({ width: rows[0].length, height: rows.length, data }, colors);
  }
  function mask(result) {
    return Array.from(result.data.filter((_, i) => i % 4 === 0)).map(v => v ? '.' : '#').join('');
  }
  const input = proof(['aabbbcb', 'xxxxxxy', 'bbazbbb']);
  const before = input.pixels.slice();
  assert.strictEqual(mask(Core.trapPlate(input, 0, 1, 'spread', 0)), '##.....' + '.......' + '..#....');
  const spread = Core.trapPlate(input, 0, 1, 'spread', 2);
  assert.strictEqual(mask(spread), '####...' + '.......' + '###....');
  assert.strictEqual(spread.changed, 4);
  assert.strictEqual(spread.count, 7);
  assert(spread.data.every((byte, i) => i % 4 === 3 ? byte === 255 : byte === spread.data[i - i % 4]));
  assert.strictEqual(mask(Core.trapPlate(input, 0, 1, 'choke', 1)), '#......' + '.......' + '.......');
  assert.strictEqual(Core.trapPlate(input, 0, 1, 'choke', 8).count, 0);
  assert.deepStrictEqual(input.pixels, before);
  assert.deepStrictEqual(Core.trapPlate(input, 0, 1, 'spread', 2), spread);
  assert.strictEqual(Core.trapPlate(proof(['cba', 'bcc']), 0, 1, 'spread', 1).changed, 1);
  assert.strictEqual(Core.trapPlate(proof(['a', 'b', 'b']), 0, 1, 'spread', 1).changed, 1);
  assert.throws(() => Core.trapPlate(input, 0, 0, 'spread', 2));
  assert.throws(() => Core.trapPlate(input, 0, 1, 'spread', 9));
});

test('Contact Sheet keeps three distinct samples at a tone limit and leaves the recipe alone', function () {
  const settings = { adjustments: Object.freeze({ brightness: 0.5, contrast: 1.5, gamma: 1.02 }) };
  assert.deepStrictEqual(Core.toneBracket(settings, 'brightness', 0.1), [0.5, 0.6, 0.7]);
  assert.deepStrictEqual(Core.toneBracket(settings, 'contrast', 0.2), [1.1, 1.3, 1.5]);
  assert.deepStrictEqual(Core.toneBracket(settings, 'gamma', 0.05), [0.97, 1.02, 1.07]);
  assert.throws(() => Core.toneBracket(settings, 'seed', 0.1));
});

test('print packages round-trip as data and discard unknown modes', function () {
  ['contact-sheet', 'ink-trap'].forEach(id => {
    const raw = require('../src/plugins/' + id + '.json');
    const clean = Core.validatePluginPackage(raw);
    const copy = JSON.parse(JSON.stringify(clean));
    copy.data.modes.push('script');
    copy.main = 'unused.js';
    assert.deepStrictEqual(Core.validatePluginPackage(copy), clean);
    assert.deepStrictEqual(clean.data.modes, raw.data.modes);
  });
});

// ---- v1.0.0 plugins & layers engine ----

group('v1.0.0 plugins & layers');

test('all bundled plugin packages validate cleanly', function () {
  const fs = require('fs');
  const path = require('path');
  const dir = path.join(__dirname, '..', 'src', 'plugins');
  const cat = JSON.parse(fs.readFileSync(path.join(dir, 'catalogue.json'), 'utf8'));
  assert(cat.plugins.length >= 36, 'expected >= 36 catalogue entries, got ' + cat.plugins.length);
  cat.plugins.forEach(function (entry) {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, entry.file), 'utf8'));
    const valid = Core.validatePluginPackage(pkg);
    assert.strictEqual(valid.id, entry.id);
    assert.strictEqual(valid.kind, entry.kind);
  });
});

test('layers engine detects distinct objects and composites per-layer buffers', function () {
  const Layers = require('../src/renderer/layers.js');
  const w = 120, h = 90;
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let r = 18, g = 24, b = 36;
      if ((x - 35) * (x - 35) + (y - 45) * (y - 45) <= 18 * 18) { r = 240; g = 90; b = 60; }
      else if (x >= 72 && x <= 104 && y >= 24 && y <= 66) { r = 60; g = 220; b = 150; }
      rgba[i] = r; rgba[i + 1] = g; rgba[i + 2] = b; rgba[i + 3] = 255;
    }
  }
  const img = { data: rgba, width: w, height: h };
  const found = Layers.detectObjects(img, { maxObjects: 4, feather: 0 });
  assert(found.length >= 2, 'expected >= 2 detected objects, got ' + found.length);

  const sel = Layers.magicSelect(img, 35 / w, 45 / h, { tolerance: 30, feather: 0, contiguous: true });
  assert(sel.coverage > 5, 'magicSelect should select the red circle, got ' + sel.coverage + '%');

  const baseBuf = new Uint8ClampedArray(w * h * 4);
  const objBuf = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < baseBuf.length; i += 4) {
    baseBuf[i] = 10; baseBuf[i + 1] = 20; baseBuf[i + 2] = 30; baseBuf[i + 3] = 255;
    objBuf[i] = 250; objBuf[i + 1] = 240; objBuf[i + 2] = 230; objBuf[i + 3] = 255;
  }
  const comp = Layers.compositeLayers(baseBuf, w, h, [
    { data: objBuf, mask: sel.mask, maskW: w, maskH: h, opacity: 100, invert: false },
  ]);
  const inside = (45 * w + 35) * 4;
  const outside = (5 * w + 5) * 4;
  assert.strictEqual(comp[inside], 250);
  assert.strictEqual(comp[outside], 10);
});

test('mask fill helpers fill enclosed holes, bucket-fill regions and fill/clear full masks', function () {
  const Layers = require('../src/renderer/layers.js');
  const w = 40, h = 40;
  const mask = new Uint8Array(w * h);
  // Draw a hollow 16x16 square ring from (12,12) to (27,27).
  for (let y = 12; y <= 27; y++) {
    for (let x = 12; x <= 27; x++) {
      if (x === 12 || x === 27 || y === 12 || y === 27) mask[y * w + x] = 255;
    }
  }
  assert.strictEqual(mask[20 * w + 20], 0);
  const holes = Layers.fillMaskHoles(mask, w, h);
  assert.strictEqual(holes.filled, 14 * 14);
  assert.strictEqual(mask[20 * w + 20], 255);
  assert.strictEqual(mask[2 * w + 2], 0);

  // Bucket-fill erase the filled square island, then bucket-fill it back.
  const erased = Layers.bucketFillMask(mask, w, h, 20 / w, 20 / h, 0);
  assert.strictEqual(erased.count, 16 * 16);
  assert.strictEqual(mask[20 * w + 20], 0);

  Layers.fillMask(mask, w, h, 255);
  assert.strictEqual(mask[0], 255);
  assert.strictEqual(mask[w * h - 1], 255);
  Layers.fillMask(mask, w, h, 0);
  assert.strictEqual(mask[0], 0);
});


// ---- the print and ink tools ----

group('the print and ink tools');

test('a plate map is black on white and its coverage adds up', function () {
  const data = new Uint8ClampedArray([
    0, 0, 0, 255, 255, 255, 255, 255,
    255, 255, 255, 255, 0, 0, 0, 255,
  ]);
  const result = Core.separatePlates(data, 2, 2, [[0, 0, 0], [255, 255, 255]]);
  assert.strictEqual(result.plates.length, 2);
  assert.strictEqual(result.total, 4);
  assert.strictEqual(result.plates[0].coverage, 0.5);
  assert.strictEqual(result.plates[1].coverage, 0.5);
  assert.deepStrictEqual(Array.from(result.plates[0].mask.slice(0, 4)), [0, 0, 0, 255]);
  assert.deepStrictEqual(Array.from(result.plates[0].mask.slice(4, 8)), [255, 255, 255, 255]);
});

test('a plate map leaves transparent pixels off every plate', function () {
  const data = new Uint8ClampedArray([0, 0, 0, 0, 0, 0, 0, 255]);
  const result = Core.separatePlates(data, 2, 1, [[0, 0, 0], [255, 255, 255]]);
  // Coverage is over the whole plate area, so one inked pixel of two is half.
  assert.strictEqual(result.plates[0].coverage, 0.5);
  assert.deepStrictEqual(Array.from(result.plates[0].mask.slice(0, 4)), [255, 255, 255, 255]);
});

test('ration keeps the extremes and asks for the count', function () {
  const colors = [[10, 10, 10], [40, 40, 40], [90, 90, 90], [140, 140, 140], [250, 250, 250]];
  const two = Core.reducePalette(colors, 2);
  assert.deepStrictEqual(two, [[10, 10, 10], [250, 250, 250]]);
  assert.strictEqual(Core.reducePalette(colors, 4).length, 4);
  assert.strictEqual(Core.reducePalette(colors, 9).length, 5, 'a palette smaller than the ask is returned whole');
});

test('contrast is the WCAG ratio and a palette audit finds the close pair', function () {
  assert.strictEqual(Math.round(Core.contrastRatio([0, 0, 0], [255, 255, 255])), 21);
  const audit = Core.auditPalette([[0, 0, 0], [12, 12, 12], [255, 255, 255]]);
  assert.strictEqual(audit.pairs.length, 3);
  assert.strictEqual(audit.low.length, 1);
  assert.strictEqual(audit.low[0].a, 0);
  assert.strictEqual(audit.low[0].b, 1);
  assert.strictEqual(audit.max, 21);
});

test('CVD simulation is deterministic and changes red', function () {
  const a = Core.simulateCvd([255, 0, 0], 'protan');
  const b = Core.simulateCvd([255, 0, 0], 'protan');
  assert.deepStrictEqual(a, b);
  assert.notDeepStrictEqual(a, [255, 0, 0]);
  assert.deepStrictEqual(Core.simulateCvd([255, 0, 0], 'nonsense'), Core.simulateCvd([255, 0, 0], 'deutan'));
});

test('imposition lays out one, two and four pages inside the margins', function () {
  const one = Core.impositionSlots(1, 1000, 800, 20, 40);
  assert.deepStrictEqual(one, [{ x: 40, y: 40, w: 920, h: 720 }]);
  const two = Core.impositionSlots(2, 1000, 800, 20, 40);
  assert.strictEqual(two.length, 2);
  assert.strictEqual(two[0].h, 720);
  assert.strictEqual(two[1].x, two[0].x + two[0].w + 20);
  const four = Core.impositionSlots(4, 1000, 800, 20, 40);
  assert.strictEqual(four.length, 4);
  assert.strictEqual(four[3].y, four[0].y + four[0].h + 20);
});

// A minimal GIF reader: header, global table, frames and their LZW data. It is
// the other half of encodeGif, and the reason the encoder can be trusted.
function decodeGif(bytes) {
  let at = 0;
  const u8 = function () { return bytes[at++]; };
  const u16 = function () { const value = bytes[at] | (bytes[at + 1] << 8); at += 2; return value; };
  const signature = String.fromCharCode.apply(null, Array.prototype.slice.call(bytes, 0, 6));
  at = 6;
  const width = u16();
  const height = u16();
  const packed = u8();
  u8(); u8();
  const gctSize = 1 << ((packed & 7) + 1);
  const gct = [];
  for (let i = 0; i < gctSize; i++) gct.push([u8(), u8(), u8()]);
  const frames = [];
  function decodeLzw(data, minCode, pixels) {
    const clear = 1 << minCode;
    const end = clear + 1;
    let dict = [];
    let size = minCode + 1;
    let next = end + 1;
    const reset = function () {
      dict = [];
      for (let i = 0; i < clear; i++) dict[i] = [i];
      next = end + 1;
      size = minCode + 1;
    };
    reset();
    const out = [];
    let chunk = 0;
    let chunkAt = 0;
    let bits = 0;
    let previous = null;
    const read = function () {
      while (bits < size) {
        if (chunkAt >= data.length) return null;
        chunk |= data[chunkAt++] << bits;
        bits += 8;
      }
      const code = chunk & ((1 << size) - 1);
      chunk >>= size;
      bits -= size;
      return code;
    };
    while (true) {
      const code = read();
      if (code === null || code === end) break;
      if (code === clear) { reset(); previous = null; continue; }
      let entry;
      if (dict[code]) entry = dict[code].slice();
      else if (previous && code === next) entry = previous.concat(previous[0]);
      else throw new Error('bad LZW code ' + code);
      out.push.apply(out, entry);
      if (previous) {
        dict[next] = previous.concat(entry[0]);
        next += 1;
        // The decoder is one dictionary entry behind the encoder, so it widens
        // its codes one step before the encoder's own next === 1 << size rule.
        if (next === (1 << size) - 1 && size < 12) size += 1;
      }
      previous = entry;
      if (out.length >= pixels) break;
    }
    return out.slice(0, pixels);
  }
  while (at < bytes.length) {
    const marker = u8();
    if (marker === 0x3b) break;
    if (marker === 0x21) {
      u8();
      let block = u8();
      while (block) { at += block; block = u8(); }
      continue;
    }
    if (marker !== 0x2c) throw new Error('unexpected GIF block ' + marker);
    u16(); u16();
    const frameW = u16();
    const frameH = u16();
    u8();
    const minCode = u8();
    const data = [];
    let block = u8();
    while (block) {
      for (let i = 0; i < block; i++) data.push(u8());
      block = u8();
    }
    frames.push({ width: frameW, height: frameH, indices: decodeLzw(data, minCode, frameW * frameH) });
  }
  return { signature: signature, width: width, height: height, gct: gct, frames: frames };
}

test('the GIF encoder writes a readable looping file', function () {
  const w = 8;
  const h = 8;
  const frame = function (offset) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const on = ((x + y + offset) % 2) === 0;
        const at = (y * w + x) * 4;
        const value = on ? 255 : 0;
        data[at] = value; data[at + 1] = value; data[at + 2] = value; data[at + 3] = 255;
      }
    }
    return { data: data };
  };
  const frames = [frame(0), frame(1)];
  const gif = Core.encodeGif(frames, w, h, 8);
  assert(gif instanceof Uint8Array && gif.length > 40);
  const decoded = decodeGif(gif);
  assert.strictEqual(decoded.signature, 'GIF89a');
  assert.strictEqual(decoded.width, w);
  assert.strictEqual(decoded.height, h);
  assert.strictEqual(decoded.frames.length, 2);
  frames.forEach(function (source, index) {
    const got = decoded.frames[index];
    assert.strictEqual(got.indices.length, w * h);
    for (let p = 0; p < w * h; p++) {
      const color = decoded.gct[got.indices[p]];
      const at = p * 4;
      assert.deepStrictEqual(color, [source.data[at], source.data[at + 1], source.data[at + 2]],
        'frame ' + index + ' pixel ' + p);
    }
  });
});

test('the GIF encoder refuses empty or mismatched frames', function () {
  assert.strictEqual(Core.encodeGif([], 4, 4, 10), null);
  assert.strictEqual(Core.encodeGif([{ data: new Uint8ClampedArray(4) }], 2, 2, 10), null);
});

group('plugin catalogue integrity and duplicate guard');

test('every plugin file is catalogued, synced, and free of duplicates', function () {
  const fs = require('fs');
  const path = require('path');
  const D = require('../../launcher/dither.js');
  const dir = path.join(__dirname, '..', 'src', 'plugins');
  const cat = JSON.parse(fs.readFileSync(path.join(dir, 'catalogue.json'), 'utf8'));
  const diskFiles = fs.readdirSync(dir).filter(function (f) {
    return f.endsWith('.json') && f !== 'catalogue.json';
  }).sort();
  const catFiles = cat.plugins.map(function (entry) { return entry.file; }).slice().sort();
  assert.deepStrictEqual(catFiles, diskFiles, 'catalogue.json and plugin folder files must match 1:1');

  const pluginIds = new Set();
  const pluginNames = new Set();
  const capabilities = new Set();
  const presetIds = new Set();
  const presetNames = new Set();
  const paletteIds = new Set();
  const paletteNames = new Set();
  const paletteColors = new Map();

  D.PALETTES.forEach(function (pal) {
    paletteIds.add(pal.id);
    paletteNames.add(pal.name.toLowerCase());
    paletteColors.set(JSON.stringify(pal.colors), 'builtin:' + pal.id);
  });

  cat.plugins.forEach(function (entry) {
    assert(!pluginIds.has(entry.id), 'duplicate plugin id: ' + entry.id);
    pluginIds.add(entry.id);
    assert(!pluginNames.has(entry.name.toLowerCase()), 'duplicate plugin name: ' + entry.name);
    pluginNames.add(entry.name.toLowerCase());

    const pkg = JSON.parse(fs.readFileSync(path.join(dir, entry.file), 'utf8'));
    ['id', 'name', 'version', 'kind', 'category', 'capability', 'summary'].forEach(function (field) {
      assert.strictEqual(entry[field] || '', pkg[field] || '',
        entry.id + ' catalogue.' + field + ' out of sync with ' + entry.file);
    });
    // Read the package as an older export would arrive: no category, only the
    // capability. It still has to land on the shelf the catalogue gives it.
    assert.strictEqual(Core.pluginCategory({ kind: pkg.kind, capability: pkg.capability }), pkg.category,
      entry.id + ' has no category of its own and its capability does not name one');

    if (entry.kind === 'tool') {
      assert(entry.capability, 'tool missing capability: ' + entry.id);
      assert(!capabilities.has(entry.capability), 'duplicate capability: ' + entry.capability);
      capabilities.add(entry.capability);
    }

    const data = pkg.data || {};
    if (Array.isArray(data.presets)) {
      data.presets.forEach(function (preset) {
        assert(!presetIds.has(preset.id), 'duplicate preset id: ' + preset.id);
        presetIds.add(preset.id);
        assert(!presetNames.has(preset.name.toLowerCase()), 'duplicate preset name: ' + preset.name);
        presetNames.add(preset.name.toLowerCase());
      });
    }
    if (Array.isArray(data.palettes)) {
      data.palettes.forEach(function (pal) {
        assert(!paletteIds.has(pal.id), 'duplicate palette id: ' + pal.id);
        paletteIds.add(pal.id);
        assert(!paletteNames.has(pal.name.toLowerCase()), 'duplicate palette name: ' + pal.name);
        paletteNames.add(pal.name.toLowerCase());
        const key = JSON.stringify(pal.colors);
        assert(!paletteColors.has(key), 'duplicate palette colors: ' + pal.name + ' matches ' + paletteColors.get(key));
        paletteColors.set(key, entry.id + ':' + pal.id);
      });
    }
  });
});

console.log('\n' + passed + ' passed, ' + failed + ' failed');
if (failed) process.exitCode = 1;
