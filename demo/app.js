/* app.js - the browser shell for Dither Studio.
 * Depends on dither.js (the core) loading first.
 *
 * The canvas backing store is one pixel per working pixel; zoom is CSS only
 * (`image-rendering: pixelated`), so a render is a single putImageData.
 *
 * Cost control (DESIGN.md performance clause):
 *   - the working image is capped at MAX_SOURCE on its longest side;
 *   - dragging a slider renders a half-resolution preview on the next frame;
 *   - the full-quality pass only runs when the control is released.
 *
 * Responsive the house way - contraction, not a redesign: the stylesheet
 * thins the rail for a coarse pointer, and under 720px the rail collapses
 * into one bar whose state is held here (initConsole), while the canvas
 * takes over pan and pinch itself.
 */

(function () {
  'use strict';

  const D = window.DitherLib;
  const renders = window.DitherRenderQueue.create(D);
  const EFFECTS = D.GLITCHES;
  let projects, overprint;
  let inputVersion = 0;
  let quiet = false;
  const MAX_SOURCE = 1600;
  const PREVIEW_SCALE = 0.5;
  const ZOOM_STEPS = [1, 2, 3, 4, 6, 8];
  // Pinch zoom walks its own, finer ladder: a pinch is a continuous gesture,
  // but the readout still has to say a value a button could have produced.
  const PINCH_ZOOM = [0.25, 0.5, 0.75, 1, 1.5, 2, 2.5, 3, 4, 5, 6, 8];
  const MONO_STACK = '"SF Mono", "Cascadia Code", Consolas, "JetBrains Mono", Menlo, monospace';
  // The publicity site frames this page with ?embed=1: no splash, no masthead,
  // and a recipe that shows the press off on the first paint.
  const EMBED = /[?&]embed=1(?:&|$)/.test(window.location.search);
  const TOUCH = window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints > 0;
  const EMBED_PRESETS = ['gameboy', 'newsprint', 'riso', 'vhs', 'storm', 'wire'];

  const $ = function (id) { return document.getElementById(id); };

  const el = {
    open: $('open'), demo: $('demo'), file: $('file'),
    algorithm: $('algorithm'), palette: $('palette'),
    algorithmPrev: $('algorithm-prev'), algorithmNext: $('algorithm-next'),
    palettePrev: $('palette-prev'), paletteNext: $('palette-next'),
    swatches: $('swatches'),
    pixelSize: $('pixel-size'), pixelSizeValue: $('pixel-size-value'),
    threshold: $('threshold'), thresholdValue: $('threshold-value'), thresholdRow: $('threshold-row'),
    strength: $('strength'), strengthValue: $('strength-value'),
    serpentine: $('serpentine'),
    seed: $('seed'), reseed: $('reseed'),
    smooth: $('smooth'), smoothValue: $('smooth-value'), smoothRow: $('smooth-row'),
    flow: $('flow'), flowValue: $('flow-value'), flowRow: $('flow-row'),
    streak: $('streak'), streakValue: $('streak-value'), streakRow: $('streak-row'),
    woodcutScale: $('woodcut-scale'), woodcutScaleValue: $('woodcut-scale-value'), woodcutScaleRow: $('woodcut-scale-row'),
    woodcutThreshold: $('woodcut-threshold'), woodcutThresholdValue: $('woodcut-threshold-value'), woodcutThresholdRow: $('woodcut-threshold-row'),
    woodcutSpacing: $('woodcut-spacing'), woodcutSpacingValue: $('woodcut-spacing-value'), woodcutSpacingRow: $('woodcut-spacing-row'),
    woodcutWeight: $('woodcut-weight'), woodcutWeightValue: $('woodcut-weight-value'), woodcutWeightRow: $('woodcut-weight-row'),
    woodcutRoughness: $('woodcut-roughness'), woodcutRoughnessValue: $('woodcut-roughness-value'), woodcutRoughnessRow: $('woodcut-roughness-row'),
    woodcutCurve: $('woodcut-curve'), woodcutCurveValue: $('woodcut-curve-value'), woodcutCurveRow: $('woodcut-curve-row'),
    woodcutAngle: $('woodcut-angle'), woodcutAngleValue: $('woodcut-angle-value'), woodcutAngleRow: $('woodcut-angle-row'),
    black: $('black'), blackValue: $('black-value'),
    white: $('white'), whiteValue: $('white-value'),
    gamma: $('gamma'), gammaValue: $('gamma-value'),
    toneMap: $('tone-map'), toneInk: $('tone-ink'), tonePaper: $('tone-paper'), inkCustom: $('ink-custom'),
    alphaMode: $('alpha-mode'),
    textMode: $('text-mode'), textCategory: $('text-category'), textCategoryRow: $('text-category-row'),
    textCharset: $('text-charset'), textCharsetRow: $('text-charset-row'),
    textSize: $('text-size'), textSizeValue: $('text-size-value'), textSizeRow: $('text-size-row'),
    textDistribution: $('text-distribution'), textDistributionRow: $('text-distribution-row'),
    textOffset: $('text-offset'), textOffsetValue: $('text-offset-value'), textOffsetRow: $('text-offset-row'),
    textInject: $('text-inject'), textInjectRow: $('text-inject-row'),
    textFont: $('text-font'), textFontRow: $('text-font-row'),
    textUsePalette: $('text-use-palette'), textPaletteRow: $('text-palette-row'),
    textTransparent: $('text-transparent'), textTransparentRow: $('text-transparent-row'),
    textInk: $('text-ink'), textBg: $('text-bg'), textColoursRow: $('text-colours-row'),
    textExportRow: $('text-export-row'), exportTxt: $('export-txt'), exportTextPng: $('export-text-png'),
    random: $('random'), copy: $('copy'),
    brightness: $('brightness'), brightnessValue: $('brightness-value'),
    contrast: $('contrast'), contrastValue: $('contrast-value'),
    saturation: $('saturation'), saturationValue: $('saturation-value'),
    hue: $('hue'), hueValue: $('hue-value'),
    blur: $('blur'), blurValue: $('blur-value'),
    sharpen: $('sharpen'), sharpenValue: $('sharpen-value'),
    denoise: $('denoise'),
    effectList: $('effect-list'), effectAdd: $('effect-add'),
    glowRadius: $('glow-radius'), glowRadiusValue: $('glow-radius-value'),
    glowIntensity: $('glow-intensity'), glowIntensityValue: $('glow-intensity-value'),
    preset: $('preset'), presetExport: $('preset-export'), presetImport: $('preset-import'), presetFile: $('preset-file'),
    statFile: $('stat-file'), statSize: $('stat-size'), statAlgorithm: $('stat-algorithm'),
    statPalette: $('stat-palette'), statColors: $('stat-colors'), statRender: $('stat-render'),
    statStatus: $('stat-status'), statZoom: $('stat-zoom'),
    zoomOut: $('zoom-out'), zoomFit: $('zoom-fit'), zoomIn: $('zoom-in'), compare: $('compare'),
    exportScale: $('export-scale'), export: $('export'),
    videoWebcam: $('video-webcam'), videoOpen: $('video-open'), videoFile: $('video-file'),
    videoToggle: $('video-toggle'),
    videoFpsRow: $('video-fps-row'), videoTemporal: $('video-temporal'),
    videoTemporalRow: $('video-temporal-row'), videoRecord: $('video-record'),
    videoRecordRow: $('video-record-row'), videoNote: $('video-note'),
    wrap: $('canvas-wrap'), canvas: $('canvas'),
    // rail navigation and the viewport bar
    rail: $('rail'), jump: $('jump'),
    // the console bar: only the web build has one (the desktop shell draws
    // its own chrome), so every use of these is guarded.
    panel: $('panel'), consoleToggle: $('console-toggle'), consoleToggleNote: $('console-toggle-note'),
    quality: $('quality'), qualityNote: $('quality-note'),
    transport: $('transport'), videoReadout: $('video-readout'),
    noteSource: $('note-source'), notePress: $('note-press'), noteTone: $('note-tone'),
    noteInk: $('note-ink'), noteDetail: $('note-detail'), noteEffects: $('note-effects'),
    noteGlow: $('note-glow'), noteMotion: $('note-motion'), noteType: $('note-type'),
    notePreset: $('note-preset'),
  };

  const ctx = el.canvas.getContext('2d');
  const buffer = document.createElement('canvas');

  // The rail's stations: every panel group is collapsible, and the chips above
  // the rail scroll to one. Keep the measurement order in sync with the rail.
  const GROUPS = [
    { id: 'source', name: 'Source' },
    { id: 'press', name: 'Press' },
    { id: 'tone', name: 'Tone' },
    { id: 'ink', name: 'Ink' },
    { id: 'detail', name: 'Detail' },
    { id: 'effects', name: 'Effects' },
    { id: 'glow', name: 'Glow' },
    { id: 'motion', name: 'Motion' },
    { id: 'type', name: 'Type' },
    { id: 'preset', name: 'Presets' },
  ];
  const GROUP_STORE = 'dither-studio.groups';

  const state = {
    source: null,       // { data, width, height } at working resolution
    original: null,     // ImageData of the working source, for compare
    preview: null,      // half-resolution { data, width, height }
    name: 'untitled',
    result: null,       // last full-resolution result
    settings: D.mergeSettings(D.DEFAULTS),
    zoom: null,         // null = fit, otherwise a scale
    panning: null,
    rafPending: false,
    videoOn: false,     // frames come from video.js rather than a still image
    quality: 'live',    // 'full' | 'live' | 'still': the viewport update mode
  };

  // The glitch stack lives in the panel as a reorderable list, so the UI state
  // is the order plus a per-effect switch and amount.
  const glitches = {
    order: EFFECTS.map(function (g) { return g.id; }),
    on: {},
    amount: {},
    mode: {},
    details: {},
  };
  EFFECTS.forEach(function (g) {
    glitches.on[g.id] = false;
    glitches.amount[g.id] = 50;
    glitches.mode[g.id] = g.modes ? g.modes[0].id : undefined;
  });

  // Character sets for text mode, darkest first. The non-Latin sets are the
  // Glyph Foundry family: the ramp is the ink, and choosing one changes the
  // voice of the proof without touching the dither.
  const TEXT_RAMPS = [
    { id: 'ascii', name: 'Classic ASCII · .:-=+*#%@', category: 'Classic', chars: ' .:-=+*#%@' },
    { id: 'shades', name: 'Dense shades · .·:;+=xX$@', category: 'Classic', chars: ' .·:;+=xX$@' },
    { id: 'blocks', name: 'Blocks · ░▒▓█', category: 'Block', chars: ' ░▒▓█' },
    { id: 'script', name: 'Glyph Foundry · runes', category: 'Foundry', plugin: 'glyph-foundry', chars: ' ᛫᛬ᚦᚱᚲᚷᚹᚺᚾᛁᛃᛈᛉᛊᛏᛒᛖᛗᛚᛜᛞᛟ' },
    { id: 'script-dense', name: 'Glyph Foundry · illuminated', category: 'Foundry', plugin: 'glyph-foundry', chars: ' .,;:†‡✠☩⸸ᛟᛞᛗᚨᚱᚦ' },
    { id: 'symbols', name: 'Symbols · ·+×✦✧◈◆◉●', category: 'Symbol', chars: ' ·+×✦✧◈◆◉●' },
    { id: 'hex', name: 'Hex · 0123456789ABCDEF', category: 'Data', chars: '0123456789ABCDEF' },
    { id: 'binary', name: 'Binary · .01', category: 'Data', chars: ' .01' },
  ];
  const TEXT_CELL_CAP = 30000;   // fillText calls per frame; above this, text mode is off
  const TEXT_FONTS = {
    mono: '"SF Mono", "Cascadia Code", Consolas, "JetBrains Mono", Menlo, monospace',
    serif: 'Georgia, "Times New Roman", "Songti SC", serif',
    sans: '"Segoe UI", -apple-system, "Helvetica Neue", Arial, sans-serif',
    typewriter: '"Courier New", Courier, monospace',
  };
  const TEXT_DEFAULTS = {
    on: false, category: 'all', ramp: 'ascii', size: 10, distribution: 'classic', offset: 0,
    inject: '', font: 'mono', usePalette: false, transparent: false,
    ink: '#e8eaf0', bg: '#0b0c10',
  };
  const text = Object.assign({}, TEXT_DEFAULTS);

  // slider <-> settings bindings, also used to write settings back into the UI
  const plain = function (v) { return String(v); };
  const fixed2 = function (v) { return v.toFixed(2); };
  const BINDINGS = [
    { input: el.pixelSize, label: el.pixelSizeValue, path: 'pixelSize', fmt: plain },
    { input: el.threshold, label: el.thresholdValue, path: 'threshold', fmt: plain },
    { input: el.strength, label: el.strengthValue, path: 'ditherStrength', fmt: plain },
    { input: el.smooth, label: el.smoothValue, path: 'screen.smooth', fmt: plain },
    { input: el.flow, label: el.flowValue, path: 'screen.flow', fmt: plain },
    { input: el.streak, label: el.streakValue, path: 'screen.streak', fmt: plain },
    { input: el.woodcutScale, label: el.woodcutScaleValue, path: 'woodcut.scale', fmt: plain },
    { input: el.woodcutThreshold, label: el.woodcutThresholdValue, path: 'woodcut.threshold', fmt: plain },
    { input: el.woodcutSpacing, label: el.woodcutSpacingValue, path: 'woodcut.spacing', fmt: plain },
    { input: el.woodcutWeight, label: el.woodcutWeightValue, path: 'woodcut.weight', fmt: plain },
    { input: el.woodcutRoughness, label: el.woodcutRoughnessValue, path: 'woodcut.roughness', fmt: plain },
    { input: el.woodcutCurve, label: el.woodcutCurveValue, path: 'woodcut.curve', fmt: plain },
    { input: el.woodcutAngle, label: el.woodcutAngleValue, path: 'woodcut.angle', fmt: function (v) { return v + '°'; } },
    { input: el.black, label: el.blackValue, path: 'adjustments.black', fmt: plain },
    { input: el.white, label: el.whiteValue, path: 'adjustments.white', fmt: plain },
    { input: el.gamma, label: el.gammaValue, path: 'adjustments.gamma', fmt: fixed2 },
    { input: el.brightness, label: el.brightnessValue, path: 'adjustments.brightness', fmt: fixed2 },
    { input: el.contrast, label: el.contrastValue, path: 'adjustments.contrast', fmt: fixed2 },
    { input: el.saturation, label: el.saturationValue, path: 'adjustments.saturation', fmt: fixed2 },
    { input: el.hue, label: el.hueValue, path: 'adjustments.hue', fmt: function (v) { return v + '°'; } },
    { input: el.blur, label: el.blurValue, path: 'adjustments.blur', fmt: plain },
    { input: el.sharpen, label: el.sharpenValue, path: 'adjustments.sharpen', fmt: fixed2 },
    { input: el.glowRadius, label: el.glowRadiusValue, path: 'glow.radius', fmt: plain },
    { input: el.glowIntensity, label: el.glowIntensityValue, path: 'glow.intensity', fmt: plain },
  ];

  // ---- settings plumbing ----

  function setPath(obj, path, value) {
    const parts = path.split('.');
    let target = obj;
    for (let i = 0; i < parts.length - 1; i++) target = target[parts[i]];
    target[parts[parts.length - 1]] = value;
  }

  function getPath(obj, path) {
    return path.split('.').reduce(function (o, k) { return o[k]; }, obj);
  }

  function deriveGlitches() {
    return glitches.order
      .filter(function (id) { return glitches.on[id]; })
      .map(function (id) { return { ...glitches.details[id], id, amount: glitches.amount[id], mode: glitches.mode[id] }; });
  }

  function readGlitchState(list) {
    glitches.details = {};
    EFFECTS.forEach(function (g) {
      glitches.on[g.id] = false;
      glitches.amount[g.id] = 50;
      glitches.mode[g.id] = g.modes ? g.modes[0].id : undefined;
    });
    (list || []).forEach(function (item) {
      const meta = D.GLITCHES.find(function (g) { return g.id === item.id; });
      if (!meta) return;
      glitches.details[meta.id] = item;
      glitches.on[meta.id] = true;
      glitches.amount[meta.id] = item.amount;
      if (meta.modes) {
        const known = meta.modes.some(function (m) { return m.id === item.mode; });
        glitches.mode[meta.id] = known ? item.mode : meta.modes[0].id;
      }
    });
    const active = (list || []).map(function (item) { return item.id; });
    const rest = glitches.order.filter(function (id) { return active.indexOf(id) < 0; });
    glitches.order = active.concat(rest);
  }

  function rgbToHex(rgb) {
    function part(v) {
      const h = Math.max(0, Math.min(255, Math.round(v || 0))).toString(16);
      return h.length === 1 ? '0' + h : h;
    }
    return '#' + part(rgb[0]) + part(rgb[1]) + part(rgb[2]);
  }

  function hexToRgb(hex) {
    const m = /^#?([0-9a-f]{6})$/i.exec(String(hex));
    if (!m) return [0, 0, 0];
    const n = parseInt(m[1], 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  }

  function syncTextUI() {
    el.textMode.checked = text.on;
    el.textCategory.value = text.category;
    el.textCharset.value = text.ramp;
    const chars = textChars();
    el.textSize.value = String(text.size);
    el.textSizeValue.textContent = String(text.size);
    el.textDistribution.value = text.distribution;
    el.textOffset.max = String(Math.max(0, chars.length - 1));
    el.textOffset.value = String(Math.min(text.offset, Math.max(0, chars.length - 1)));
    el.textOffsetValue.textContent = String(text.offset);
    el.textInject.value = text.inject;
    el.textFont.value = text.font;
    el.textUsePalette.checked = !!text.usePalette;
    el.textTransparent.checked = !!text.transparent;
    el.textInk.value = text.ink;
    el.textBg.value = text.bg;
    [el.textCategoryRow, el.textCharsetRow, el.textDistributionRow, el.textSizeRow, el.textOffsetRow,
      el.textInjectRow, el.textFontRow, el.textPaletteRow, el.textTransparentRow,
      el.textColoursRow, el.textExportRow].forEach(function (row) {
      if (row) row.hidden = !text.on;
    });
  }

  // The screen sliders only mean something to the screens that read them.
  function syncScreenRows() {
    if (motionPanel) motionPanel.sync();
    const kind = algorithmById(state.settings.algorithm).kind;
    const structure = kind === 'structure';
    const woodcut = kind === 'woodcut';
    el.smoothRow.hidden = !structure;
    el.flowRow.hidden = !structure;
    el.streakRow.hidden = !structure;
    el.woodcutScaleRow.hidden = !woodcut;
    el.woodcutThresholdRow.hidden = !woodcut;
    el.woodcutSpacingRow.hidden = !woodcut;
    el.woodcutWeightRow.hidden = !woodcut;
    el.woodcutRoughnessRow.hidden = !woodcut;
    el.woodcutCurveRow.hidden = !woodcut;
    el.woodcutAngleRow.hidden = !woodcut;
  }

  function syncUI() {
    const s = state.settings;
    el.algorithm.value = s.algorithm;
    el.palette.value = s.palette;
    BINDINGS.forEach(function (binding) {
      const value = getPath(s, binding.path);
      binding.input.value = value;
      binding.label.textContent = binding.fmt(parseFloat(value));
    });
    el.seed.value = s.seed;
    el.denoise.checked = !!s.adjustments.denoise;
    el.serpentine.checked = !!s.serpentine;
    el.toneMap.value = s.toneMap;
    el.toneInk.value = rgbToHex(s.toneInk);
    el.tonePaper.value = rgbToHex(s.tonePaper);
    el.inkCustom.hidden = s.toneMap !== 'custom';
    el.alphaMode.value = s.alphaMode;
    el.thresholdRow.hidden = s.palette !== 'bw';
    el.canvas.classList.toggle('alpha-on', s.alphaMode !== 'matte');
    syncTextUI();
    syncScreenRows();
    buildEffectList();
    syncEffectChoices();
    buildSwatches();
    syncGroupNotes();
  }

  // ---- rail navigation ----

  function groupEl(id) {
    return document.getElementById('g-' + id);
  }

  // Collapsed stations keep the rail bearable; the summary on the right says
  // what is inside without opening them.
  function setGroup(id, open) {
    const group = groupEl(id);
    if (!group) return false;
    group.setAttribute('data-open', open ? 'true' : 'false');
    const head = group.querySelector('.group-head');
    if (head) head.setAttribute('aria-expanded', open ? 'true' : 'false');
    saveGroups();
    if (guide && open && id === 'effects') guide.refresh();
    markJump();
    return true;
  }

  function groupOpen(id) {
    const group = groupEl(id);
    return !!group && group.getAttribute('data-open') === 'true';
  }

  function saveGroups() {
    try {
      const open = GROUPS.filter(function (g) { return groupOpen(g.id); })
        .map(function (g) { return g.id; });
      window.localStorage.setItem(GROUP_STORE, open.join(','));
    } catch (err) { /* private mode, file://, or storage disabled: not important */ }
  }

  function loadGroups() {
    let saved = null;
    try { saved = window.localStorage.getItem(GROUP_STORE); } catch (err) { saved = null; }
    if (saved === null) return;
    const open = saved.split(',').filter(Boolean);
    GROUPS.forEach(function (g) { setGroup(g.id, open.indexOf(g.id) >= 0); });
  }

  let navigatorDock;
  let guide;

  function markJump() {
    if (navigatorDock) navigatorDock.mark();
  }

  function initGroups() {
    navigatorDock = window.ProofGuide.navigation({
      groups: GROUPS, setGroup, groupOpen,
      select: function (id) {
        currentStationId = id;
        syncConsoleNote();
      },
    });
    guide = window.ProofGuide.install({
      presets: visiblePresets(), applyPreset, addEffect, jump: navigatorDock.jump,
      effects: () => EFFECTS,
      recipe: () => ({ ...state.settings, glitches: deriveGlitches() }),
      effect: (id, amount) => ({ id, amount, mode: glitches.mode[id] }),
    });
  }

  // ---- the console bar (phones: the rail collapses into it) ----

  // Under 720px the rail collapses to one bar (see the responsive section of
  // style.css). The state lives on #panel as data-console; the bar reports on
  // the station the rail is currently showing.
  const CONSOLE_STORE = 'dither-studio.console';

  // Which station the bar is reporting on. markJump() keeps it current while it
  // measures the rail, so reading it costs nothing: no layout at render time.
  let currentStationId = GROUPS.length ? GROUPS[0].id : null;

  const STATION_NOTES = {
    source: el.noteSource, press: el.notePress, tone: el.noteTone, ink: el.noteInk,
    detail: el.noteDetail, effects: el.noteEffects, glow: el.noteGlow,
    motion: el.noteMotion, type: el.noteType, preset: el.notePreset,
  };

  function consoleIsOpen() {
    return !el.panel || el.panel.getAttribute('data-console') !== 'closed';
  }

  // Does the console bar exist at this size? The stylesheet answers it: the
  // toggle is shown by the same media query that collapses the rail, so the
  // script and the CSS cannot drift apart about where the phone layout begins.
  function consoleLayered() {
    return !!el.consoleToggle && window.getComputedStyle(el.consoleToggle).display !== 'none';
  }

  function setConsole(open, remember) {
    if (!el.panel) return;
    el.panel.setAttribute('data-console', open ? 'open' : 'closed');
    el.consoleToggle.querySelector('.console-toggle-label').textContent = open ? 'Close' : 'Edit';
    if (open && guide) guide.refresh();
    if (el.consoleToggle) el.consoleToggle.setAttribute('aria-expanded', open ? 'true' : 'false');
    if (remember) {
      try { window.localStorage.setItem(CONSOLE_STORE, open ? 'open' : 'closed'); }
      catch (err) { /* private mode, file://, or storage disabled: not important */ }
    }
    // Opening puts the rail back on screen, so the station the bar reports on
    // can finally be measured.
    if (open) markJump();
    // Opening or closing changes how much of the stage is left; refitting in
    // the next frame is what keeps the proof from being clipped by the panel.
    window.requestAnimationFrame(applyZoom);
  }

  function syncConsoleNote() {
    if (!el.consoleToggleNote) return;
    const group = GROUPS.find(function (g) { return g.id === currentStationId; });
    const note = STATION_NOTES[currentStationId];
    const value = note && note.textContent ? note.textContent : '';
    const name = group ? group.name : 'Console';
    el.consoleToggleNote.textContent = value ? name + ' · ' + value : name;
  }

  function initConsole() {
    if (!el.consoleToggle) return;
    // A phone opens on the proof, not on the rail: unless the user opened the
    // console here before, in which case the bar remembers that.
    let saved = null;
    try { saved = window.localStorage.getItem(CONSOLE_STORE); } catch (err) { saved = null; }
    let layered = consoleLayered();
    setConsole(!layered || saved === 'open', false);
    $('phone-open').addEventListener('click', () => el.open.click());
    $('phone-looks').addEventListener('click', () => {
      setConsole(true, true);
      if (state.videoOn) return navigatorDock.jump('preset');
      navigatorDock.jump('source');
      const first = $('proof-strips').querySelector('button');
      if (!first.closest('[hidden]')) {
        first.focus({ preventScroll: true });
        first.closest('.first-print').scrollIntoView({ block: 'start', behavior: 'instant' });
      }
    });
    el.consoleToggle.addEventListener('click', function () {
      setConsole(!consoleIsOpen(), true);
    });
    // Growing past the breakpoint must never leave a collapsed bar behind it.
    window.addEventListener('resize', function () {
      if (layered === consoleLayered()) return;
      if (layered) saved = consoleIsOpen() ? 'open' : 'closed';
      layered = !layered;
      setConsole(!layered || saved === 'open', false);
    });
    // Escape closes the phone console. The bar is not a modal, but the rail
    // covers the proof, so there should be a way out that is not the bar.
    window.addEventListener('keydown', function (e) {
      if (document.querySelector('dialog[open]')) return;
      if (e.key !== 'Escape' || !consoleIsOpen() || !consoleLayered()) return;
      setConsole(false, true);
      el.consoleToggle.focus();
    });
  }

  // What is inside each station, in one line, on the closed header.
  function syncGroupNotes() {
    const s = state.settings;
    const algo = algorithmById(s.algorithm);
    const palette = paletteById(s.palette);
    const effects = activeEffects();
    setNote(el.noteSource, state.name || 'nothing loaded');
    setNote(el.notePress, algo.name + ' · ' + shortPalette(palette));
    setNote(el.noteTone, toneSummary());
    setNote(el.noteInk, inkSummary());
    setNote(el.noteDetail, detailSummary());
    setNote(el.noteEffects, effects.length ? effects.length + ' in stack' : 'none');
    setNote(el.noteGlow, s.glow.radius > 0 && s.glow.intensity > 0
      ? 'r' + s.glow.radius + ' · ' + s.glow.intensity + '%'
      : 'off');
    setNote(el.noteMotion, motionSummary());
    setNote(el.noteType, text.on ? text.ramp + ' · ' + text.size + 'px' : 'off');
    setNote(el.notePreset, visiblePresets().length + ' recipes');
    syncConsoleNote();
  }

  function setNote(node, value) {
    if (node) node.textContent = value;
  }

  function shortPalette(palette) {
    const name = palette.name.replace(/\s*\(.*?\)/, '');
    return name + ' · ' + palette.colors.length + 'c';
  }

  function toneSummary() {
    const a = state.settings.adjustments;
    const parts = [];
    if (a.black) parts.push('B' + a.black);
    if (a.white !== 255) parts.push('W' + a.white);
    if (Math.abs(a.gamma - 1) > 0.001) parts.push('g' + a.gamma.toFixed(2));
    if (Math.abs(a.brightness - 1) > 0.001) parts.push('br ' + a.brightness.toFixed(2));
    if (Math.abs(a.contrast - 1) > 0.001) parts.push('ct ' + a.contrast.toFixed(2));
    if (Math.abs(a.saturation - 1) > 0.001) parts.push('sat ' + a.saturation.toFixed(2));
    if (a.hue) parts.push('hue ' + a.hue + '°');
    return parts.length ? parts.join(' · ') : 'neutral';
  }

  function detailSummary() {
    const a = state.settings.adjustments;
    const parts = [];
    if (a.blur) parts.push('blur ' + a.blur);
    if (a.sharpen) parts.push('sharp ' + a.sharpen.toFixed(2));
    if (a.denoise) parts.push('denoise');
    return parts.length ? parts.join(' · ') : 'none';
  }

  function inkSummary() {
    const map = D.TONE_MAPS.find(function (m) { return m.id === state.settings.toneMap; });
    const alpha = state.settings.alphaMode === 'matte' ? 'flatten'
      : state.settings.alphaMode === 'sharpen' ? 'dither matte' : 'keep alpha';
    const ink = map && map.id !== 'none' ? map.name : 'no map';
    return ink + ' · ' + alpha;
  }

  function motionSummary() {
    if (!state.videoOn || !video) return 'no source';
    const stats = video.stats();
    return stats.playing ? 'playing · ' + stats.fps + ' fps' : 'paused · ' + stats.fps + ' fps';
  }

  // The ink strip under the palette picker: the actual colours the press will use.
  function buildSwatches() {
    const palette = paletteById(state.settings.palette);
    const colors = palette.colors.slice();
    // Sixteen chips is the widest hardware palette here; more would tile.
    const step = colors.length > 16 ? colors.length / 16 : 1;
    el.swatches.textContent = '';
    for (let i = 0; i < colors.length; i += step) {
      const chip = document.createElement('span');
      const c = colors[Math.floor(i)];
      chip.className = 'swatch';
      chip.style.background = 'rgb(' + c[0] + ',' + c[1] + ',' + c[2] + ')';
      chip.title = 'rgb(' + c.join(', ') + ')';
      el.swatches.appendChild(chip);
    }
    el.swatches.setAttribute('aria-label', palette.name + ': ' + colors.length + ' inks');
  }

  // ---- panel construction ----

  function buildAlgorithmSelect() {
    const groups = [];
    D.ALGORITHMS.forEach(function (algo) {
      let group = groups.find(function (g) { return g.name === algo.group; });
      if (!group) { group = { name: algo.group, items: [] }; groups.push(group); }
      group.items.push(algo);
    });
    groups.forEach(function (group) {
      const optgroup = document.createElement('optgroup');
      optgroup.label = group.name;
      group.items.forEach(function (algo) {
        const option = document.createElement('option');
        option.value = algo.id;
        option.textContent = algo.name;
        optgroup.appendChild(option);
      });
      el.algorithm.appendChild(optgroup);
    });
  }

  function buildPaletteSelect() {
    el.palette.replaceChildren();
    D.PALETTES.forEach(function (palette) {
      const option = document.createElement('option');
      option.value = palette.id;
      option.textContent = palette.name + ' · ' + palette.colors.length + ' colors';
      el.palette.appendChild(option);
    });
  }

  function buildToneMapSelect() {
    D.TONE_MAPS.forEach(function (map) {
      const option = document.createElement('option');
      option.value = map.id;
      option.textContent = map.name;
      el.toneMap.appendChild(option);
    });
  }

  function buildTextSelect() {
    const all = text.category === 'all';
    const list = all ? TEXT_RAMPS : TEXT_RAMPS.filter(function (ramp) { return ramp.category === text.category; });
    if (!list.some(function (ramp) { return ramp.id === text.ramp; })) text.ramp = list[0].id;
    el.textCharset.textContent = '';
    let group = null;
    let category = '';
    list.forEach(function (ramp) {
      if (all && ramp.category !== category) {
        category = ramp.category;
        group = document.createElement('optgroup');
        group.label = category;
        el.textCharset.appendChild(group);
      }
      const option = document.createElement('option');
      option.value = ramp.id;
      option.textContent = ramp.name;
      (group || el.textCharset).appendChild(option);
    });
    el.textCharset.value = text.ramp;
  }

  // The effects stack: only what is switched on is on screen, added through
  // the "add" list rather than a wall of thirteen toggles. `glitches.order`
  // still holds every id, so presets, JSON export and `deriveGlitches()`
  // keep the shape they always had.
  function activeEffects() {
    return glitches.order.filter(function (id) { return glitches.on[id]; });
  }

  function effectMeta(id) {
    return D.GLITCHES.find(function (g) { return g.id === id; }) || { name: id, hint: '' };
  }

  function buildEffectList() {
    el.effectList.textContent = '';
    const active = activeEffects();
    if (!active.length) {
      const empty = document.createElement('p');
      empty.className = 'stack-empty';
      empty.textContent = 'Choose an effect above to apply it after dithering. Add more to build a stack.';
      el.effectList.appendChild(empty);
      return;
    }
    active.forEach(function (id, index) {
      const meta = effectMeta(id);
      const row = document.createElement('div');
      row.className = 'stack-row';
      row.setAttribute('data-effect', id);
      row.title = meta.hint;

      const top = document.createElement('div');
      top.className = 'stack-top';
      const indexChip = document.createElement('span');
      indexChip.className = 'stack-index';
      indexChip.textContent = String(index + 1);
      const name = document.createElement('span');
      name.className = 'stack-name';
      name.textContent = meta.name;
      const tools = document.createElement('div');
      tools.className = 'stack-tools';
      top.appendChild(indexChip);
      top.appendChild(name);
      top.appendChild(tools);

      let mode = null;
      if (meta.modes) {
        mode = document.createElement('select');
        mode.setAttribute('aria-label', meta.name + ' mode');
        meta.modes.forEach(function (m) {
          const option = document.createElement('option');
          option.value = m.id;
          option.textContent = m.name;
          mode.appendChild(option);
        });
        mode.value = glitches.mode[id];
        mode.className = 'stack-mode';
      }

      const amount = document.createElement('input');
      amount.type = 'range';
      amount.min = '0';
      amount.max = '100';
      amount.step = '1';
      amount.value = String(glitches.amount[id]);
      amount.setAttribute('aria-label', meta.name + ' amount');

      const up = document.createElement('button');
      up.className = 'icon-btn';
      up.type = 'button';
      up.textContent = '▲';
      up.title = 'Move earlier in the stack';
      up.disabled = index === 0;
      const down = document.createElement('button');
      down.className = 'icon-btn';
      down.type = 'button';
      down.textContent = '▼';
      down.title = 'Move later in the stack';
      down.disabled = index === active.length - 1;
      const remove = document.createElement('button');
      remove.className = 'icon-btn';
      remove.type = 'button';
      remove.textContent = '✕';
      remove.title = 'Remove from the stack';
      remove.setAttribute('aria-label', 'Remove ' + meta.name);

      tools.appendChild(up);
      tools.appendChild(down);
      tools.appendChild(remove);

      // Two lines per effect: index + name + tools, then the amount with the
      // effect's mode beside it. The name gets the whole first line, which
      // "Chromatic aberration" needs.
      const line = document.createElement('div');
      line.className = 'stack-line';
      line.appendChild(amount);
      if (mode) line.appendChild(mode);

      row.appendChild(top);
      row.appendChild(line);
      el.effectList.appendChild(row);

      if (mode) {
        mode.addEventListener('change', function () {
          glitches.mode[id] = mode.value;
          render(true);
        });
      }
      amount.addEventListener('input', function () {
        glitches.amount[id] = parseInt(amount.value, 10);
        schedulePreview();
      });
      amount.addEventListener('change', function () { render(true); });
      up.addEventListener('click', function () { moveEffect(index, -1); });
      down.addEventListener('click', function () { moveEffect(index, 1); });
      remove.addEventListener('click', function () { removeEffect(id); });
    });
  }

  // The "add" list offers what is not already running, so it doubles as the
  // catalogue of everything the stack can do to a finished dither.
  function syncEffectChoices() {
    if (guide) guide.choices();
    el.effectAdd.textContent = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Choose an effect…';
    el.effectAdd.appendChild(placeholder);
    EFFECTS.forEach(function (g) {
      if (glitches.on[g.id]) return;
      const option = document.createElement('option');
      option.value = g.id;
      option.textContent = g.name;
      el.effectAdd.appendChild(option);
    });
  }

  function addEffect(id, amount) {
    const meta = D.GLITCHES.find(function (g) { return g.id === id; });
    if (!meta || glitches.on[id]) return;
    glitches.on[id] = true;
    glitches.amount[id] = amount || glitches.amount[id] || 50;
    if (meta.modes && !glitches.mode[id]) glitches.mode[id] = meta.modes[0].id;
    // Appended, so a new effect lands at the end of the pipeline.
    glitches.order = glitches.order.filter(function (x) { return x !== id; }).concat([id]);
    buildEffectList();
    syncEffectChoices();
    syncGroupNotes();
    render(true);
  }

  function removeEffect(id) {
    if (!glitches.on[id]) return;
    glitches.on[id] = false;
    buildEffectList();
    syncEffectChoices();
    syncGroupNotes();
    render(true);
  }

  function moveEffect(index, delta) {
    const active = activeEffects();
    const target = index + delta;
    if (target < 0 || target >= active.length) return;
    const id = active[index];
    active[index] = active[target];
    active[target] = id;
    // The inactive rest keeps no order worth preserving.
    glitches.order = active.concat(glitches.order.filter(function (x) { return !glitches.on[x]; }));
    buildEffectList();
    render(true);
  }

  const PRESETS = [
    { id: 'gameboy', name: 'Retro Game Boy', settings: {
      algorithm: 'bayer4', palette: 'gameboy', pixelSize: 4,
      adjustments: { contrast: 1.1, sharpen: 0.5 },
    } },
    { id: 'newsprint', name: 'Newsprint', settings: {
      algorithm: 'halftone', palette: 'bw', pixelSize: 2,
      adjustments: { contrast: 1.25, sharpen: 0.3 },
    } },
    { id: 'zine', name: 'Zine 1-bit', settings: {
      algorithm: 'floyd-steinberg', palette: 'bw', pixelSize: 1,
      adjustments: { contrast: 1.15 },
    } },
    { id: 'c64', name: 'C64 Poster', settings: {
      algorithm: 'bayer8', palette: 'c64', pixelSize: 3,
      adjustments: { saturation: 1.3, contrast: 1.05 },
    } },
    { id: 'terminal', name: 'Terminal Green', settings: {
      algorithm: 'clustered-dot', palette: 'gameboy', pixelSize: 2,
      adjustments: { contrast: 1.2, saturation: 1.2, brightness: 1.05 },
    } },
    { id: 'spectrum', name: 'Spectrum Loading', settings: {
      algorithm: 'sierra', palette: 'zx-spectrum', pixelSize: 2,
      adjustments: { saturation: 1.25, contrast: 1.1 },
    } },
    { id: 'riso', name: 'Riso Poster', settings: {
      algorithm: 'stevenson-arce', palette: 'gruvbox', pixelSize: 3,
      adjustments: { contrast: 1.2, saturation: 0.9 },
    } },
    { id: 'vhs', name: 'VHS Decay', settings: {
      algorithm: 'bayer4', palette: 'pico8', pixelSize: 2,
      adjustments: { contrast: 1.05, saturation: 1.15 },
      glitches: [{ id: 'scanlines', amount: 35 }, { id: 'aberration', amount: 25 }, { id: 'grain', amount: 30 }],
      glow: { radius: 2, intensity: 30 },
    } },
    { id: 'sort', name: 'Glitch Sort', settings: {
      algorithm: 'floyd-steinberg', palette: 'cga', pixelSize: 1,
      adjustments: { contrast: 1.1 },
      glitches: [{ id: 'pixelsort', amount: 70 }, { id: 'aberration', amount: 20 }],
    } },
    { id: 'noir', name: 'Halftone Noir', settings: {
      algorithm: 'halftone-16', palette: 'bw', pixelSize: 1,
      adjustments: { contrast: 1.28, gamma: 1.05, sharpen: 0.35 },
      toneMap: 'sepia',
    } },
    { id: 'amber', name: 'Amber CRT', settings: {
      algorithm: 'bayer8', palette: 'amber', pixelSize: 2,
      adjustments: { contrast: 1.15, brightness: 1.04 },
      glitches: [{ id: 'scanlines', amount: 30 }, { id: 'crt', amount: 45 }, { id: 'grain', amount: 18 }],
      glow: { radius: 2, intensity: 35 },
    } },
    { id: 'duo', name: 'Riso Duotone', settings: {
      algorithm: 'clustered-dot-8', palette: 'bw', pixelSize: 3,
      adjustments: { contrast: 1.2 },
      toneMap: 'custom', toneInk: [26, 34, 120], tonePaper: [255, 214, 120],
    } },
    { id: 'thermal', name: 'Thermal Cam', settings: {
      algorithm: 'bayer16', palette: 'gray-16', pixelSize: 2,
      adjustments: { contrast: 1.35, saturation: 1.4 },
      toneMap: 'thermal',
    } },
    { id: 'mix', name: 'Mixing Poster', settings: {
      algorithm: 'yliluoma-polished', palette: 'gray-16', pixelSize: 2,
      adjustments: { contrast: 1.15, gamma: 1.05 },
    } },
    { id: 'mixduo', name: 'Mixing Duotone', settings: {
      algorithm: 'yliluoma-2', palette: 'gameboy-pocket', pixelSize: 2,
      adjustments: { contrast: 1.2 },
      toneMap: 'gold',
    } },
    { id: 'inkline', name: 'Ink Linework', settings: {
      algorithm: 'line-h4', palette: 'blueprint', pixelSize: 1,
      adjustments: { contrast: 1.3, sharpen: 0.6, gamma: 1.1 },
    } },
    { id: 'storm', name: 'Artifact Storm', settings: {
      algorithm: 'random-noise', palette: 'virtualboy', pixelSize: 2,
      adjustments: { contrast: 1.2 },
      glitches: [
        { id: 'wave', amount: 45 }, { id: 'drip', amount: 40 }, { id: 'deadpixels', amount: 30 },
        { id: 'blocks', amount: 55 }, { id: 'pixelsort', amount: 60, mode: 'cols' },
      ],
    } },
    { id: 'void', name: 'Void Bloom', settings: {
      algorithm: 'void-cluster', palette: 'gray-8', pixelSize: 1,
      adjustments: { contrast: 1.1 },
      toneMap: 'cyanotype',
      glow: { radius: 3, intensity: 45 },
    } },
    // The three structure-aware looks, ready to compare against a photo.
    { id: 'wire', name: 'Wired Portrait', settings: {
      algorithm: 'smooth-diffusion', palette: 'bw', pixelSize: 1,
      screen: { smooth: 7, flow: 100, streak: 30 },
      adjustments: { contrast: 1.2, gamma: 1.05, sharpen: 0.4 },
    } },
    { id: 'matrixrain', name: 'Matrix Rain', settings: {
      algorithm: 'rain', palette: 'matrix', pixelSize: 1,
      screen: { smooth: 5, flow: 10, streak: 100 },
      adjustments: { contrast: 1.15, brightness: 1.03 },
      glow: { radius: 3, intensity: 45 },
    } },
    { id: 'icedots', name: 'Ice Dot Field', settings: {
      algorithm: 'dot-field', palette: 'ice', pixelSize: 1,
      screen: { smooth: 6, flow: 0, streak: 0 },
      adjustments: { contrast: 1.2, gamma: 1.08 },
      glow: { radius: 3, intensity: 55 },
    } },
    // 0.3.0: the artist palettes and the two new effects, in four recipes.
    { id: 'sweetie-postcard', name: 'Sweetie Postcard', settings: {
      algorithm: 'bayer8', palette: 'sweetie-16', pixelSize: 2,
      adjustments: { contrast: 1.12, saturation: 1.12, sharpen: 0.2 },
    } },
    { id: 'nordic-fog', name: 'Nordic Fog', settings: {
      algorithm: 'smooth-diffusion', palette: 'nord', pixelSize: 1,
      screen: { smooth: 7, flow: 85, streak: 10 },
      adjustments: { contrast: 0.94, brightness: 1.08, gamma: 1.04 },
      glow: { radius: 2, intensity: 20 },
    } },
    { id: 'tape-deck', name: 'Tape Deck', settings: {
      algorithm: 'floyd-steinberg', palette: 'endesga-16', pixelSize: 2,
      adjustments: { contrast: 1.08, saturation: 1.08 },
      glitches: [{ id: 'tracking', amount: 55 }, { id: 'scanlines', amount: 25 }, { id: 'grain', amount: 18 }],
      glow: { radius: 1, intensity: 15 },
    } },
    { id: 'channel-drift', name: 'Channel Drift', settings: {
      algorithm: 'atkinson', palette: 'sweetie-16', pixelSize: 1,
      adjustments: { contrast: 1.1 },
      glitches: [{ id: 'channelroll', amount: 45 }, { id: 'aberration', amount: 25 }, { id: 'wave', amount: 15 }],
    } },
  ];

  for (const pack of window.DitherPacks) {
    if (!EMBED || (TOUCH && pack.id === 'dreamy-cyberpunk')) {
      const { data } = pack;
      for (const p of data.palettes || []) D.registerPalette({ ...p, colors: p.colors.map(hexToRgb) });
      for (const recipe of data.presets || []) {
        // The Marathon pack spells the engine's Void-and-Cluster id out.
        if (recipe.settings.algorithm === 'void-and-cluster') recipe.settings.algorithm = 'void-cluster';
        PRESETS.push(recipe);
      }
    }
  }

  function visiblePresets() {
    if (!EMBED || TOUCH) return PRESETS;
    return PRESETS.filter(p => EMBED_PRESETS.includes(p.id));
  }

  function buildPresetSelect() {
    el.preset.textContent = '';
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Choose a recipe…';
    el.preset.appendChild(placeholder);
    visiblePresets().forEach(function (preset) {
      const option = document.createElement('option');
      option.value = preset.id;
      option.textContent = preset.name;
      el.preset.appendChild(option);
    });
  }

  // Same DST1 records and schema-2 recipes as Electron. Decline documents
  // outside this editor's subset before changing the current source.
  function projectBytes() {
    const settings = { ...state.settings, glitches: deriveGlitches() };
    const layer = overprint.current();
    const base = { id: 'base', name: 'Background', isBase: true, settings,
      visible: true, inverted: false, opacity: 1 };
    const items = layer ? [base, layer] : [base];
    const post = { id: 'post', name: 'Full image', isPost: true, visible: false, settings: D.mergeSettings() };
    const palettes = D.PALETTES.filter(p => p.custom && items.some(item => item.settings.palette === p.id));
    return window.DitherWorkflow.encode({
      name: state.name, settings, scale: el.exportScale.value, text, palettes,
      tools: { showMask: false, contiguous: true, tolerance: 34, brushSize: 20 },
      timeline: { duration: 3, fps: 12, loop: true, tracks: [] },
      layers: { enabled: !!layer, activeId: 'base', nextId: 2, feather: 0, items, post },
    }, state.source);
  }

  function checkedRecipe(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) ||
        (raw.glitches && (!Array.isArray(raw.glitches) || raw.glitches.length > EFFECTS.length))) {
      throw new Error('Invalid recipe');
    }
    const s = D.mergeSettings(raw);
    if (!D.ALGORITHMS.some(a => a.id === s.algorithm) || !D.PALETTES.some(p => p.id === s.palette) ||
        !Number.isFinite(s.pixelSize) || !Number.isFinite(s.threshold) ||
        Math.abs(s.adjustments.blur) > 64 || Math.abs(s.glow.radius) > 64 ||
        raw.glitches?.some(g => !g || !EFFECTS.some(effect => effect.id === g.id)) ||
        new Set(s.glitches.map(g => g.id)).size !== s.glitches.length) {
      throw new Error('Unsupported settings, palette or effect');
    }
    return s;
  }

  function checkedType(input) {
    const clean = { ...TEXT_DEFAULTS };
    for (const key of Object.keys(clean)) {
      if (typeof input?.[key] === typeof clean[key]) clean[key] = input[key];
    }
    if (clean.on && ((input.align && input.align !== 'left') || input.margin ||
        (input.leading && input.leading !== 1) || (input.tracking && input.tracking !== 1))) {
      throw new Error('Open advanced type layout in Dither Studio desktop.');
    }
    if (!TEXT_RAMPS.some(ramp => ramp.id === clean.ramp &&
          (clean.category === 'all' || clean.category === ramp.category)) ||
        !Object.hasOwn(TEXT_FONTS, clean.font) || clean.size < 4 || clean.size > 40 ||
        clean.inject.length > 32 || clean.offset < 0 || clean.offset > 128 ||
        ![clean.ink, clean.bg].every(color => /^#[0-9a-f]{6}$/i.test(color))) {
      throw new Error('Unsupported type settings');
    }
    return clean;
  }

  function restoreProject(bytes) {
    const { doc, source } = window.DitherWorkflow.decode(bytes);
    const { enabled, items, post, feather } = doc.layers;
    const [base, layer] = items;
    if (items.length > 2 || (layer && (!enabled || !layer.visible || feather)) ||
        !base.visible || (enabled && post.visible && (post.settings.glitches.length || post.settings.glow.intensity)) ||
        doc.timeline?.tracks?.length || !['1', '2', '4', '8'].includes(doc.scale)) {
      throw new Error('Open complex layers or animation in Dither Studio desktop.');
    }
    const style = checkedType(doc.text);
    const added = [];
    let settings;
    try {
      for (const p of doc.palettes) {
        const existing = D.PALETTES.find(entry => entry.id === p.id);
        if (existing && JSON.stringify(existing.colors) === JSON.stringify(p.colors)) continue;
        if (existing || D.PALETTES.length >= 96 || typeof p.id !== 'string' || p.id.trim() !== p.id ||
            !items.some(item => item.settings.palette === p.id)) throw new Error('Conflicting or invalid project palette');
        added.push(D.registerPalette(p).id);
      }
      settings = checkedRecipe(enabled ? base.settings : doc.settings);
      if (layer) layer.settings = checkedRecipe(layer.settings);
    } catch (error) {
      added.forEach(id => D.unregisterPalette(id));
      throw error;
    }
    if (added.length) buildPaletteSelect();
    if (layer) layer.id = 'obj-1';
    state.settings = settings;
    readGlitchState(settings.glitches);
    el.exportScale.value = doc.scale;
    Object.assign(text, style);
    buildTextSelect();
    syncUI();
    setSource(new ImageData(source.data, source.width, source.height), doc.name, false, layer);
  }

  function applySettings(next, label) {
    state.settings = D.mergeSettings(next);
    readGlitchState(next && next.glitches);
    syncUI();
    render(true);
    if (label) el.statStatus.textContent = label;
  }

  function applyPreset(id) {
    const preset = visiblePresets().find(function (p) { return p.id === id; });
    if (!preset) return false;
    applySettings({ ...preset.settings, motion: state.settings.motion }, preset.name);
    return true;
  }

  // ---- rendering ----

  function toImageData(res) {
    return new ImageData(res.data, res.width, res.height);
  }

  function cancelPreview() {
    if (state.rafPending) cancelAnimationFrame(state.rafPending);
    state.rafPending = 0;
  }

  function cancelStill() {
    cancelPreview();
    renders.cancel();
  }

  function render(full, immediate) {
    if (full && guide) guide.refresh();
    if (full) cancelPreview();
    // Paused edits and PNG saves use the last decoded frame. During
    // playback the frame loop owns the canvas.
    if (state.videoOn && video) {
      video.redraw();
      return;
    }
    const source = full ? state.source : state.preview;
    if (!source) return;
    state.settings.glitches = deriveGlitches();
    const started = performance.now();
    el.statRender.textContent = 'Rendering…';
    el.statStatus.textContent = 'Rendering…';
    const layer = overprint?.current();
    if (full && !quiet && !immediate) projects?.changed();
    renders.request(source, layer ? [state.settings, layer.settings] : [state.settings], full, results => {
      paintResult(layer ? overprint.combine(results) : results[0], full, started);
    }, immediate);
  }

  function paintResult(res, full, started) {
    const status = el.statStatus.textContent;
    if (full) state.result = res;
    el.canvas.classList.toggle('alpha-on', state.settings.alphaMode !== 'matte');

    if (!(text.on && drawTextResult(res))) {
      if (full) {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.putImageData(toImageData(res), 0, 0);
      } else {
        buffer.width = res.width;
        buffer.height = res.height;
        const bctx = buffer.getContext('2d');
        bctx.putImageData(toImageData(res), 0, 0);
        ctx.imageSmoothingEnabled = false;
        ctx.clearRect(0, 0, el.canvas.width, el.canvas.height);
        ctx.drawImage(buffer, 0, 0, el.canvas.width, el.canvas.height);
      }
    }
    if (state.compareOn && state.original) ctx.putImageData(state.original, 0, 0);
    updateStats(res, full);
    el.statRender.textContent = Math.round(performance.now() - started) + ' ms';
    if (status && status !== 'Rendering…') el.statStatus.textContent = status;
  }

  // ---- text mode ----

  function rampFor(id) {
    const found = TEXT_RAMPS.find(function (r) { return r.id === id; });
    return (found || TEXT_RAMPS[0]).chars;
  }

  // The ramp plus whatever the inject field added. Array.from splits surrogate
  // pairs, so a rune or a symbol stays one cell instead of two.
  function textChars() {
    const extra = String(text.inject || '').replace(/\s+/g, '');
    return Array.from(rampFor(text.ramp) + extra);
  }

  function textCellSize(res) {
    const scale = res.width / Math.max(1, state.source.width);
    return Math.max(3, Math.round(text.size * scale));
  }

  function textFontStack() {
    return TEXT_FONTS[text.font] || TEXT_FONTS.mono;
  }

  // The character grid: one glyph per cell, chosen from the dithered proof. All
  // three distributions share the grid and the palette read: classic maps the
  // cell's tone, dither mixes two neighbouring glyphs through a Bayer rank, and
  // contour pushes the picture's edges toward the dense end of the ramp.
  function textGrid(res) {
    const cell = textCellSize(res);
    const cols = Math.max(1, Math.ceil(res.width / cell));
    const rows = Math.max(1, Math.ceil(res.height / cell));
    const base = textChars();
    const n = base.length;
    const offset = ((text.offset % n) + n) % n;
    const chars = base.slice(offset).concat(base.slice(0, offset));
    const lumas = new Float32Array(cols * rows);
    const colors = new Uint8ClampedArray(cols * rows * 3);
    let min = Infinity, max = -Infinity;
    for (let cy = 0; cy < rows; cy++) {
      const y0 = cy * cell, y1 = Math.min(res.height, y0 + cell);
      for (let cx = 0; cx < cols; cx++) {
        const x0 = cx * cell, x1 = Math.min(res.width, x0 + cell);
        let sum = 0, sr = 0, sg = 0, sb = 0, count = 0;
        for (let y = y0; y < y1; y++) {
          for (let x = x0; x < x1; x++) {
            const i = (y * res.width + x) * 4;
            sum += 0.2126 * res.data[i] + 0.7152 * res.data[i + 1] + 0.0722 * res.data[i + 2];
            sr += res.data[i]; sg += res.data[i + 1]; sb += res.data[i + 2];
            count++;
          }
        }
        const i = cy * cols + cx;
        const luma = count ? sum / count : 0;
        lumas[i] = luma;
        colors[i * 3] = count ? Math.round(sr / count) : 0;
        colors[i * 3 + 1] = count ? Math.round(sg / count) : 0;
        colors[i * 3 + 2] = count ? Math.round(sb / count) : 0;
        if (luma < min) min = luma;
        if (luma > max) max = luma;
      }
    }
    const edges = new Float32Array(cols * rows);
    let edgeMax = 1;
    if (text.distribution === 'contour') {
      for (let cy = 0; cy < rows; cy++) {
        const up = (cy > 0 ? cy - 1 : 0) * cols;
        const down = (cy < rows - 1 ? cy + 1 : rows - 1) * cols;
        for (let cx = 0; cx < cols; cx++) {
          const gx = lumas[cy * cols + (cx < cols - 1 ? cx + 1 : cols - 1)] - lumas[cy * cols + (cx > 0 ? cx - 1 : 0)];
          const gy = lumas[down + cx] - lumas[up + cx];
          const mag = Math.sqrt(gx * gx + gy * gy);
          edges[cy * cols + cx] = mag;
          if (mag > edgeMax) edgeMax = mag;
        }
      }
    }
    const span = max - min;
    const bayer = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    const lines = [];
    for (let cy = 0; cy < rows; cy++) {
      let line = '';
      for (let cx = 0; cx < cols; cx++) {
        const i = cy * cols + cx;
        let t = span > 1 ? (lumas[i] - min) / span : 0.5;
        if (text.distribution === 'dither' && n > 1) {
          t += (bayer[cy & 3][cx & 3] / 16 - 0.5) * 1.15 / (n - 1);
        } else if (text.distribution === 'contour') {
          t = t * 0.55 + (edges[i] / edgeMax) * 0.75;
        }
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        line += chars[Math.min(n - 1, Math.max(0, Math.round(t * (n - 1))))];
      }
      lines.push(line);
    }
    return { cell: cell, cols: cols, rows: rows, lines: lines, colors: colors };
  }

  function drawTextResult(res, target = ctx) {
    const grid = textGrid(res);
    if (grid.cols * grid.rows > TEXT_CELL_CAP) return false;
    target.setTransform(1, 0, 0, 1, 0, 0);
    if (text.transparent) {
      target.clearRect(0, 0, res.width, res.height);
    } else {
      target.fillStyle = text.bg || '#0b0c10';
      target.fillRect(0, 0, res.width, res.height);
    }
    target.font = grid.cell + 'px ' + textFontStack();
    target.textBaseline = 'top';
    target.textAlign = 'left';
    const glyph = target.measureText('M').width || grid.cell * 0.6;
    const dx = Math.max(0, (grid.cell - glyph) / 2);
    const flat = text.ink || '#e8eaf0';
    for (let cy = 0; cy < grid.rows; cy++) {
      const line = grid.lines[cy];
      for (let cx = 0; cx < grid.cols; cx++) {
        if (text.usePalette) {
          const i = (cy * grid.cols + cx) * 3;
          target.fillStyle = 'rgb(' + grid.colors[i] + ',' + grid.colors[i + 1] + ',' + grid.colors[i + 2] + ')';
        } else {
          target.fillStyle = flat;
        }
        target.fillText(line[cx], cx * grid.cell + dx, cy * grid.cell);
      }
    }
    return true;
  }

  // The viewport update mode: Full always renders at working resolution,
  // Live renders a half-resolution frame while a control is moving, and Still
  // waits until the control settles (for slow machines and heavy recipes).
  const QUALITY_NOTES = {
    full: 'Full: every move renders at working resolution',
    live: 'Live: half-res while dragging',
    still: 'Still: renders when a control settles',
  };

  function schedulePreview() {
    if (state.quality === 'full') {
      render(true);
      return;
    }
    if (state.quality === 'still') {
      el.statStatus.textContent = 'Adjusting: release to render';
      return;
    }
    if (state.rafPending) return;
    // Let a live preview finish before sampling the next drag position.
    // The change event cancels this callback and submits full quality directly.
    state.rafPending = window.requestAnimationFrame(function preview() {
      if (renders.busy()) {
        state.rafPending = requestAnimationFrame(preview);
        return;
      }
      state.rafPending = 0;
      render(false);
    });
  }

  function setQuality(mode) {
    if (['full', 'live', 'still'].indexOf(mode) < 0) mode = 'live';
    state.quality = mode;
    Array.prototype.forEach.call(el.quality.children, function (btn) {
      const on = btn.getAttribute('data-value') === mode;
      btn.title = QUALITY_NOTES[btn.getAttribute('data-value')];
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    });
    el.qualityNote.textContent = QUALITY_NOTES[mode];
    return state.quality;
  }

  function algorithmById(id) {
    return D.ALGORITHMS.find(function (a) { return a.id === id; }) || D.ALGORITHMS[0];
  }

  // One place where the algorithm and palette change, so the select, the
  // stepper arrows, a preset and a test hook all take the same path.
  function setAlgorithm(id) {
    state.settings.algorithm = id;
    el.algorithm.value = id;
    syncScreenRows();
    render(true);
    syncGroupNotes();
  }

  function stepAlgorithm(delta) {
    const list = D.ALGORITHMS;
    const at = list.findIndex(function (a) { return a.id === state.settings.algorithm; });
    const next = list[(Math.max(0, at) + delta + list.length) % list.length];
    setAlgorithm(next.id);
    return next.id;
  }

  function setPalette(id) {
    state.settings.palette = id;
    el.palette.value = id;
    el.thresholdRow.hidden = id !== 'bw';
    buildSwatches();
    render(true);
    syncGroupNotes();
  }

  function stepPalette(delta) {
    const at = D.PALETTES.findIndex(function (p) { return p.id === state.settings.palette; });
    const next = D.PALETTES[(Math.max(0, at) + delta + D.PALETTES.length) % D.PALETTES.length];
    setPalette(next.id);
    return next.id;
  }

  function paletteById(id) {
    return D.PALETTES.find(function (p) { return p.id === id; }) || D.PALETTES[0];
  }

  function updateStats(res, full) {
    const algo = algorithmById(state.settings.algorithm);
    const palette = paletteById(state.settings.palette);
    el.statFile.textContent = state.name;
    el.statSize.textContent = res.width + '×' + res.height;
    el.statAlgorithm.textContent = algo.name;
    el.statPalette.textContent = palette.name;
    el.statColors.textContent = res.colors.toLocaleString('en-US');
    el.statRender.textContent = Math.round(res.ms) + ' ms';
    el.statStatus.textContent = full ? 'Ready' : 'Preview';
    // Every render refreshes the station summaries, so a change made in any
    // panel is reflected on the closed headers above it.
    syncGroupNotes();
  }

  // ---- zoom, pan, compare ----

  function effectiveScale() {
    if (state.zoom !== null) return state.zoom;
    const rect = el.wrap.getBoundingClientRect();
    const compact = window.matchMedia('(max-width: 720px), (max-height: 520px)').matches;
    const fit = Math.min(
      (rect.width - (compact ? 24 : 48)) / el.canvas.width,
      (rect.height - (compact && rect.height < 270 ? 24 : 48)) / el.canvas.height
    );
    return Math.max(0.01, Math.min(8, fit));
  }

  function applyZoom() {
    const scale = effectiveScale();
    el.canvas.style.width = Math.max(1, Math.round(el.canvas.width * scale)) + 'px';
    el.canvas.style.height = Math.max(1, Math.round(el.canvas.height * scale)) + 'px';
    el.statZoom.textContent = state.zoom === null ? 'Fit' : state.zoom + '×';
  }

  function zoomStep(direction) {
    const current = effectiveScale();
    if (direction > 0) {
      const next = ZOOM_STEPS.find(function (step) { return step > current + 1e-3; });
      state.zoom = next === undefined ? ZOOM_STEPS[ZOOM_STEPS.length - 1] : next;
    } else {
      const lower = ZOOM_STEPS.filter(function (step) { return step < current - 1e-3; });
      state.zoom = lower.length ? lower[lower.length - 1] : ZOOM_STEPS[0];
    }
    applyZoom();
  }

  function showResult(target = ctx) {
    if (state.result && text.on && drawTextResult(state.result, target)) return;
    if (state.result) target.putImageData(toImageData(state.result), 0, 0);
  }

  function setCompare(on) {
    state.compareOn = !!on;
    const original = state.videoOn ? video.currentImage : state.original;
    if (!original) return;
    if (on) ctx.putImageData(original, 0, 0);
    else showResult();
    el.compare.setAttribute('aria-pressed', String(!!on));
  }

  // ---- loading images ----

  function setSource(imageData, name, capped, layer) {
    inputVersion++;
    overprint?.reset(layer);
    videoStop();
    cancelPreview();
    renders.clear();
    state.result = null;
    state.original = imageData;
    guide.setSource(imageData);
    state.source = { data: imageData.data, width: imageData.width, height: imageData.height };
    state.name = name;

    const pw = Math.max(1, Math.round(imageData.width * PREVIEW_SCALE));
    const ph = Math.max(1, Math.round(imageData.height * PREVIEW_SCALE));
    const full = document.createElement('canvas');
    full.width = imageData.width;
    full.height = imageData.height;
    full.getContext('2d').putImageData(imageData, 0, 0);
    const half = document.createElement('canvas');
    half.width = pw;
    half.height = ph;
    const hctx = half.getContext('2d');
    hctx.imageSmoothingQuality = 'high';
    hctx.drawImage(full, 0, 0, pw, ph);
    const halfData = hctx.getImageData(0, 0, pw, ph);
    state.preview = { data: halfData.data, width: pw, height: ph };
    full.width = half.width = 0;

    el.canvas.width = imageData.width;
    el.canvas.height = imageData.height;
    state.zoom = null;
    applyZoom();
    render(true);
    syncGroupNotes();
    if (capped) el.statStatus.textContent = 'Scaled to ' + MAX_SOURCE + 'px';
  }

  function loadBitmap(bitmap, name) {
    const longest = Math.max(bitmap.width, bitmap.height);
    const scale = Math.min(1, MAX_SOURCE / longest);
    const w = Math.max(1, Math.round(bitmap.width * scale));
    const h = Math.max(1, Math.round(bitmap.height * scale));
    const scratch = document.createElement('canvas');
    scratch.width = w;
    scratch.height = h;
    const sctx = scratch.getContext('2d');
    sctx.imageSmoothingQuality = 'high';
    sctx.drawImage(bitmap, 0, 0, w, h);
    const pixels = sctx.getImageData(0, 0, w, h);
    scratch.width = 0;
    setSource(pixels, name, scale < 1);
  }

  async function loadFile(file) {
    if (!file) return;
    if (file.size > 32 * 1024 * 1024) {
      el.statStatus.textContent = 'Choose an image under 32 MiB';
      return;
    }
    const ticket = ++inputVersion;
    el.statStatus.textContent = 'Opening image…';
    let url, bitmap;
    try {
      if (window.createImageBitmap) bitmap = await createImageBitmap(file);
      else {
        bitmap = new Image();
        url = URL.createObjectURL(file);
        bitmap.src = url;
        await bitmap.decode();
      }
      if (ticket === inputVersion) loadBitmap(bitmap, file.name || 'image');
    } catch {
      if (ticket === inputVersion) el.statStatus.textContent = 'Could not read that image';
    } finally {
      bitmap?.close?.();
      if (url) URL.revokeObjectURL(url);
    }
  }

  // ---- the built-in sources (so the page opens with art) ----

  // Every built-in source is a painting in samples.js: a window opens on one,
  // and the control in the Source panel steps through the table and comes round
  // again. Nothing here draws art of its own — the generated night scene the
  // app used to open on, and its ridges and clouds, are gone. The samples
  // travel as data URIs because a console opened from file:// may not read
  // pixels back out of a local file: drawing one into a canvas taints it and
  // getImageData throws.
  const SAMPLES = window.DitherSamples || [];
  let sampleStep = 0;

  function loadSample(initial = false) {
    const ticket = ++inputVersion;
    if (!SAMPLES.length) {
      // Only reachable if samples.js was left out of a build: say so instead
      // of drawing something the app no longer has.
      el.statStatus.textContent = 'No built-in sources are installed';
      return;
    }
    const sample = SAMPLES[sampleStep];
    sampleStep = (sampleStep + 1) % SAMPLES.length;
    const img = new Image();
    img.onload = function () {
      if (ticket !== inputVersion) return;
      quiet = initial === true;
      try { loadBitmap(img, sample.name); } finally { quiet = false; }
    };
    img.onerror = function () {
      el.statStatus.textContent = 'Could not read the built-in sample';
    };
    img.src = sample.data;
  }

  // ---- export ----

  function download(blob, filename) {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 2000);
  }

  function exportName(extension) {
    const base = (state.name || 'dither').slice(0, 160).replace(/\.[a-z0-9]+$/i, '').replace(/[^a-z0-9._-]+/gi, '-');
    return base + '-dither' + extension;
  }

  function proofForExport() {
    if (!state.compareOn || !state.original) return el.canvas;
    const proof = document.createElement('canvas');
    proof.width = el.canvas.width;
    proof.height = el.canvas.height;
    showResult(proof.getContext('2d'));
    return proof;
  }

  async function preparePNG() {
    if (!state.source && !state.videoOn) throw new Error('Open an image first');
    const scale = Number(el.exportScale.value);
    const w = el.canvas.width * scale, h = el.canvas.height * scale;
    if (w * h > (TOUCH ? 12 : 64) * 1024 * 1024) throw new Error('Choose a smaller PNG scale.');
    const name = exportName('-' + scale + 'x.png');
    render(true, true);
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    try {
      const octx = out.getContext('2d');
      if (!octx) throw new Error('Try a smaller PNG scale.');
      octx.imageSmoothingEnabled = false;
      octx.drawImage(proofForExport(), 0, 0, w, h);
      const blob = await new Promise(resolve => out.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG failed. Try a smaller scale.');
      return { blob, name };
    } finally { out.width = 0; }
  }

  async function exportPNG() {
    if (el.export.disabled) return;
    el.export.disabled = true;
    try {
      const job = preparePNG();
      el.statStatus.textContent = 'Encoding PNG…';
      const { blob, name } = await job;
      download(blob, name);
      el.statStatus.textContent = 'Exported PNG';
    } catch (error) { el.statStatus.textContent = error.message; }
    finally { el.export.disabled = false; }
  }

  function exportTXT() {
    if (!state.source && !state.videoOn) return;
    render(true, true);
    const grid = textGrid(state.result);
    const body = grid.lines.join('\n') + '\n';
    download(new Blob([body], { type: 'text/plain' }), exportName('.txt'));
    el.statStatus.textContent = 'Exported ' + grid.cols + '×' + grid.rows + ' characters';
  }

  function copyPNG() {
    if (!state.source && !state.videoOn) return;
    render(true, true);
    proofForExport().toBlob(function (blob) {
      if (!blob) return;
      if (!navigator.clipboard || !window.ClipboardItem) {
        el.statStatus.textContent = 'This browser cannot copy images';
        return;
      }
      navigator.clipboard.write([new window.ClipboardItem({ 'image/png': blob })]).then(function () {
        el.statStatus.textContent = 'PNG copied to the clipboard';
      }).catch(function () {
        el.statStatus.textContent = 'The browser blocked the clipboard write';
      });
    }, 'image/png');
  }

  // A one-button surprise: a complete recipe, tones and glitches included.
  const RANDOM_TONES = ['none', 'none', 'sepia', 'blueprint', 'amber', 'cyanotype', 'forest', 'rose', 'thermal', 'gold'];

  function randomize() {
    const algo = D.ALGORITHMS[(Math.random() * D.ALGORITHMS.length) | 0];
    const palette = D.PALETTES[(Math.random() * D.PALETTES.length) | 0];
    const next = {
      algorithm: algo.id,
      palette: palette.id,
      pixelSize: 1 + ((Math.random() * 4) | 0),
      ditherStrength: 80 + ((Math.random() * 60) | 0),
      serpentine: Math.random() < 0.4,
      toneMap: RANDOM_TONES[(Math.random() * RANDOM_TONES.length) | 0],
      seed: (Math.random() * 0xffffffff) >>> 0,
      adjustments: {
        contrast: 1 + Math.random() * 0.3,
        saturation: 0.85 + Math.random() * 0.6,
        gamma: 0.9 + Math.random() * 0.25,
      },
      glitches: [],
      glow: { radius: 0, intensity: 0 },
    };
    const pool = EFFECTS.slice();
    const count = (Math.random() * 3) | 0;
    for (let i = 0; i < count && pool.length; i++) {
      const pick = pool.splice((Math.random() * pool.length) | 0, 1)[0];
      next.glitches.push({
        id: pick.id,
        amount: 20 + ((Math.random() * 55) | 0),
        mode: pick.modes ? pick.modes[(Math.random() * pick.modes.length) | 0].id : undefined,
      });
    }
    if (Math.random() < 0.3) {
      next.glow = { radius: 1 + ((Math.random() * 3) | 0), intensity: 20 + ((Math.random() * 40) | 0) };
    }
    applySettings({ ...next, motion: state.settings.motion }, 'Random: ' + algo.name + ' · ' + palette.name);
  }

  // ---- wiring ----

  function init() {
    buildAlgorithmSelect();
    buildPaletteSelect();
    buildToneMapSelect();
    buildTextSelect();
    buildEffectList();
    syncEffectChoices();
    buildPresetSelect();


    BINDINGS.forEach(function (binding) {
      binding.input.addEventListener('input', function () {
        const value = parseFloat(binding.input.value);
        setPath(state.settings, binding.path, value);
        binding.label.textContent = binding.fmt(value);
        schedulePreview();
      });
      binding.input.addEventListener('change', function () {
        setPath(state.settings, binding.path, parseFloat(binding.input.value));
        render(true);
      });
    });

    el.algorithm.addEventListener('change', function () { setAlgorithm(el.algorithm.value); });
    el.algorithmPrev.addEventListener('click', function () { stepAlgorithm(-1); });
    el.algorithmNext.addEventListener('click', function () { stepAlgorithm(1); });

    el.palette.addEventListener('change', function () { setPalette(el.palette.value); });
    el.palettePrev.addEventListener('click', function () { stepPalette(-1); });
    el.paletteNext.addEventListener('click', function () { stepPalette(1); });

    el.effectAdd.addEventListener('change', function () {
      const id = el.effectAdd.value;
      el.effectAdd.value = '';
      if (id) addEffect(id);
    });

    const qualityButtons = Array.prototype.slice.call(el.quality.children);
    qualityButtons.forEach(function (btn, index) {
      btn.addEventListener('click', function () { setQuality(btn.getAttribute('data-value')); });
      btn.addEventListener('keydown', function (event) {
        let next = -1;
        if (event.key === 'ArrowRight' || event.key === 'ArrowDown') next = (index + 1) % qualityButtons.length;
        else if (event.key === 'ArrowLeft' || event.key === 'ArrowUp') next = (index - 1 + qualityButtons.length) % qualityButtons.length;
        else if (event.key === 'Home') next = 0;
        else if (event.key === 'End') next = qualityButtons.length - 1;
        else return;
        event.preventDefault();
        const target = qualityButtons[next];
        setQuality(target.getAttribute('data-value'));
        target.focus();
      });
    });

    el.seed.addEventListener('change', function () {
      state.settings.seed = (parseInt(el.seed.value, 10) || 0) >>> 0;
      el.seed.value = state.settings.seed;
      render(true);
    });

    el.reseed.addEventListener('click', function () {
      state.settings.seed = (Math.random() * 0xffffffff) >>> 0;
      el.seed.value = state.settings.seed;
      render(true);
    });

    el.denoise.addEventListener('change', function () {
      state.settings.adjustments.denoise = el.denoise.checked;
      render(true);
    });

    el.serpentine.addEventListener('change', function () {
      state.settings.serpentine = el.serpentine.checked;
      render(true);
    });

    el.toneMap.addEventListener('change', function () {
      state.settings.toneMap = el.toneMap.value;
      el.inkCustom.hidden = state.settings.toneMap !== 'custom';
      render(true);
    });

    [el.toneInk, el.tonePaper].forEach(function (input) {
      input.addEventListener('input', function () {
        state.settings.toneInk = hexToRgb(el.toneInk.value);
        state.settings.tonePaper = hexToRgb(el.tonePaper.value);
        schedulePreview();
      });
      input.addEventListener('change', function () {
        state.settings.toneInk = hexToRgb(el.toneInk.value);
        state.settings.tonePaper = hexToRgb(el.tonePaper.value);
        render(true);
      });
    });

    el.alphaMode.addEventListener('change', function () {
      state.settings.alphaMode = el.alphaMode.value;
      el.canvas.classList.toggle('alpha-on', state.settings.alphaMode !== 'matte');
      render(true);
    });

    el.textMode.addEventListener('change', function () {
      text.on = el.textMode.checked;
      syncTextUI();
      render(true);
    });
    el.textCategory.addEventListener('change', function () {
      text.category = el.textCategory.value;
      buildTextSelect();
      text.offset = Math.min(text.offset, Math.max(0, textChars().length - 1));
      syncTextUI();
      render(true);
    });
    el.textCharset.addEventListener('change', function () {
      text.ramp = el.textCharset.value;
      text.offset = Math.min(text.offset, Math.max(0, textChars().length - 1));
      syncTextUI();
      render(true);
    });
    el.textDistribution.addEventListener('change', function () {
      text.distribution = el.textDistribution.value;
      render(true);
    });
    el.textSize.addEventListener('input', function () {
      text.size = parseInt(el.textSize.value, 10) || 10;
      el.textSizeValue.textContent = String(text.size);
      schedulePreview();
    });
    el.textSize.addEventListener('change', function () {
      text.size = parseInt(el.textSize.value, 10) || 10;
      render(true);
    });
    el.textOffset.addEventListener('input', function () {
      text.offset = parseInt(el.textOffset.value, 10) || 0;
      el.textOffsetValue.textContent = String(text.offset);
      schedulePreview();
    });
    el.textOffset.addEventListener('change', function () {
      text.offset = parseInt(el.textOffset.value, 10) || 0;
      render(true);
    });
    el.textOffset.addEventListener('dblclick', function () {
      text.offset = 0;
      syncTextUI();
      render(true);
    });
    el.textInject.addEventListener('input', function () {
      text.inject = el.textInject.value;
      const limit = Math.max(0, textChars().length - 1);
      el.textOffset.max = String(limit);
      if (text.offset > limit) {
        text.offset = limit;
        el.textOffset.value = String(limit);
        el.textOffsetValue.textContent = String(limit);
      }
      schedulePreview();
    });
    el.textInject.addEventListener('change', function () {
      text.inject = el.textInject.value;
      render(true);
    });
    el.textFont.addEventListener('change', function () {
      text.font = el.textFont.value;
      render(true);
    });
    el.textUsePalette.addEventListener('change', function () {
      text.usePalette = el.textUsePalette.checked;
      render(true);
    });
    el.textTransparent.addEventListener('change', function () {
      text.transparent = el.textTransparent.checked;
      render(true);
    });
    [el.textInk, el.textBg].forEach(function (input) {
      input.addEventListener('input', function () {
        text.ink = el.textInk.value;
        text.bg = el.textBg.value;
        schedulePreview();
      });
      input.addEventListener('change', function () {
        text.ink = el.textInk.value;
        text.bg = el.textBg.value;
        render(true);
      });
    });
    el.exportTxt.addEventListener('click', exportTXT);
    el.exportTextPng.addEventListener('click', exportPNG);
    el.copy.addEventListener('click', copyPNG);
    el.random.addEventListener('click', randomize);

    el.demo.addEventListener('click', loadSample);
    el.open.addEventListener('click', function () { el.file.click(); });
    el.file.addEventListener('change', function () {
      loadFile(el.file.files && el.file.files[0]);
      el.file.value = '';
    });

    el.preset.addEventListener('change', function () {
      const id = el.preset.value;
      el.preset.value = '';
      if (id) applyPreset(id);
    });

    el.presetExport.addEventListener('click', function () {
      state.settings.glitches = deriveGlitches();
      const payload = { app: 'dither-studio', version: 2, settings: state.settings, text };
      download(new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' }), 'dither-studio-preset.json');
      el.statStatus.textContent = 'Preset exported';
    });

    el.presetImport.addEventListener('click', function () { el.presetFile.click(); });
    el.presetFile.addEventListener('change', function () {
      const file = el.presetFile.files && el.presetFile.files[0];
      el.presetFile.value = '';
      if (!file) return;
      if (file.size > 256 * 1024) { el.statStatus.textContent = 'Recipe too large'; return; }
      const reader = new FileReader();
      reader.onload = function () {
        try {
          const parsed = JSON.parse(String(reader.result));
          const settings = parsed && parsed.settings ? parsed.settings : parsed;
          const recipe = checkedRecipe(settings);
          if (parsed.text) {
            Object.assign(text, checkedType(parsed.text));
            buildTextSelect();
          }
          applySettings(recipe, 'Preset imported');
        } catch (err) {
          el.statStatus.textContent = 'That preset file could not be read';
        }
      };
      reader.readAsText(file);
    });

    el.zoomIn.addEventListener('click', function () { zoomStep(1); });
    el.zoomOut.addEventListener('click', function () { zoomStep(-1); });
    el.zoomFit.addEventListener('click', function () { state.zoom = null; applyZoom(); });

    el.compare.addEventListener('pointerdown', function (e) {
      e.preventDefault();
      setCompare(true);
    });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(function (type) {
      el.compare.addEventListener(type, function () { setCompare(false); });
    });

    function compareKey(event) {
      if (event.key !== ' ' && event.key !== 'Enter') return;
      event.preventDefault();
      if (!event.repeat) setCompare(event.type === 'keydown');
    }
    el.compare.addEventListener('keydown', compareKey);
    el.compare.addEventListener('keyup', compareKey);
    el.compare.addEventListener('blur', function () { if (state.compareOn) setCompare(false); });
    window.addEventListener('blur', function () { if (state.compareOn) setCompare(false); });

    el.export.addEventListener('click', exportPNG);

    // Drag the canvas to pan it; two fingers pinch it (touch-action: none on
    // a coarse pointer), so a pan never turns into a page scroll and a pinch
    // never zooms the page behind it.
    const pointers = new Map();
    let pinchFrom = 0;
    let pinchScale = 1;
    let anchor;

    function midpoint() {
      const [a, b] = pointers.values();
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }

    function pointerSpread() {
      const list = Array.from(pointers.values());
      return Math.hypot(list[0].x - list[1].x, list[0].y - list[1].y);
    }

    function snapPinch(scale) {
      return PINCH_ZOOM.reduce(function (best, step) {
        return Math.abs(step - scale) < Math.abs(best - scale) ? step : best;
      }, PINCH_ZOOM[0]);
    }

    function endPan() {
      state.panning = null;
      el.canvas.classList.remove('panning');
    }

    el.canvas.addEventListener('pointerdown', function (e) {
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      try { el.canvas.setPointerCapture(e.pointerId); } catch (err) { /* synthetic events */ }
      if (pointers.size === 2) {
        endPan();
        overprint?.end(true);
        pinchFrom = pointerSpread();
        pinchScale = effectiveScale();
        const point = midpoint();
        const rect = el.canvas.getBoundingClientRect();
        anchor = { x: (point.x - rect.left) / rect.width, y: (point.y - rect.top) / rect.height };
        return;
      }
      if (pointers.size > 2 || overprint?.begin(e)) return;
      if (el.canvas.width * effectiveScale() <= el.wrap.clientWidth + 1 &&
          el.canvas.height * effectiveScale() <= el.wrap.clientHeight + 1) return;
      state.panning = { x: e.clientX, y: e.clientY, left: el.wrap.scrollLeft, top: el.wrap.scrollTop };
      el.canvas.classList.add('panning');
    });
    el.canvas.addEventListener('pointermove', function (e) {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size > 1) {
        if (!pinchFrom) return;
        const wanted = snapPinch(pinchScale * (pointerSpread() / pinchFrom));
        if (state.zoom !== wanted) { state.zoom = wanted; applyZoom(); }
        // Keep the same dot under the midpoint as the fingers move.
        const rect = el.canvas.getBoundingClientRect();
        const point = midpoint();
        el.wrap.scrollLeft += rect.left + rect.width * anchor.x - point.x;
        el.wrap.scrollTop += rect.top + rect.height * anchor.y - point.y;
        return;
      }
      if (pointers.has(e.pointerId)) overprint?.move(e);
      if (!state.panning) return;
      el.wrap.scrollLeft = state.panning.left - (e.clientX - state.panning.x);
      el.wrap.scrollTop = state.panning.top - (e.clientY - state.panning.y);
    });
    ['pointerup', 'pointercancel'].forEach(function (type) {
      el.canvas.addEventListener(type, function (e) {
        overprint?.end(type === 'pointercancel');
        pointers.delete(e.pointerId);
        if (pointers.size < 2) pinchFrom = 0;
        if (!pointers.size) endPan();
      });
    });

    // drop and paste
    ['dragenter', 'dragover'].forEach(function (type) {
      el.wrap.addEventListener(type, function (e) {
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        el.statStatus.textContent = 'Drop to load';
      });
    });
    el.wrap.addEventListener('drop', function (e) {
      e.preventDefault();
      const file = e.dataTransfer.files && e.dataTransfer.files[0];
      loadFile(file);
    });
    window.addEventListener('paste', function (e) {
      const items = (e.clipboardData && e.clipboardData.items) || [];
      for (let i = 0; i < items.length; i++) {
        if (items[i].type.indexOf('image') === 0) {
          loadFile(items[i].getAsFile());
          return;
        }
      }
    });

    window.addEventListener('keydown', function (e) {
      if (document.querySelector('dialog[open]')) return;
      const tag = (document.activeElement && document.activeElement.tagName) || '';
      if (e.ctrlKey || e.metaKey || e.altKey || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;
      if (e.key === 'c' || e.key === 'C') setCompare(true);
      else if (e.key === 'r' || e.key === 'R') randomize();
      else if (e.key === '+' || e.key === '=') zoomStep(1);
      else if (e.key === '-' || e.key === '_') zoomStep(-1);
      else if (e.key === '0') { state.zoom = null; applyZoom(); }
    });
    window.addEventListener('keyup', function (e) {
      if (e.key === 'c' || e.key === 'C') setCompare(false);
    });

    // Long status messages can wrap independently of window resizes.
    if (window.ResizeObserver) new ResizeObserver(applyZoom).observe(el.wrap);
    else window.addEventListener('resize', applyZoom);

    initGroups();
    loadGroups();
    initConsole();
    // With no saved stations, nothing above has marked the strip yet, and the
    // chip strip is also the position readout (and the console bar's subject).
    markJump();
    setQuality(state.quality);
    syncUI();
    bindVideo();
    if (EMBED) {
      // The first thing the framed demo shows should be a finished proof, not
      // the default recipe: a coarse blue screen reads clearly at poster size.
      applySettings({
        algorithm: 'bayer8',
        palette: 'blueprint',
        pixelSize: 2,
        adjustments: { contrast: 1.15, brightness: 1.15, gamma: 1.12 },
      });
    }
    if (EMBED) return loadSample(true);
    window.DitherStudio.start(preparePNG, download);
    overprint = window.DitherOverprint.install({
      canvas: el.canvas, state, presets: PRESETS, render,
      collapse: () => { if (consoleLayered()) setConsole(false, false); },
    });
    projects = window.DitherProjects.install({
      state, canvas: el.canvas, encode: projectBytes, download, exportName,
      flush: () => { render(true, true); return renders.ready(); },
      restore(bytes) {
        quiet = true;
        try { restoreProject(bytes); } finally { quiet = false; }
      },
      initial: () => { if (!inputVersion && !state.videoOn) loadSample(true); },
      hasNewSource: () => inputVersion > 0 || state.videoOn,
    });
    el.exportScale.addEventListener('change', projects.changed);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) return;
      if (state.videoOn && !video.recording) {
        video.pause();
        el.videoToggle.textContent = 'Play';
      }
      if (!renders.busy()) renders.dispose();
    });
  }

  // ---- video mode ----

  // The clock supplies an absolute index. The engine resolves pattern
  // coordinates and seed evolution separately for each frame.
  const video = (window.DitherVideo && window.DitherVideo.create)
    ? window.DitherVideo.create({
      onFrame: renderVideoFrame,
      onStatus: videoStatus,
      getCanvas: function () { return el.canvas; },
    })
    : null;
  let motionPanel;

  function videoStatus(text) {
    el.videoNote.textContent = text;
  }

  // Read the live recipe, including panel effects, before resolving a frame.
  function videoSettingsFor(frameIndex) {
    const s = state.settings;
    const next = {};
    for (const key in s) next[key] = s[key];
    next.adjustments = {};
    for (const key in s.adjustments) next.adjustments[key] = s.adjustments[key];
    next.screen = { smooth: s.screen.smooth, flow: s.screen.flow, streak: s.screen.streak };
    next.glow = { radius: s.glow.radius, intensity: s.glow.intensity };
    next.glitches = deriveGlitches();
    return D.temporalSettings(next, frameIndex);
  }

  // The status bar during video mode: frame, rate, drops, and a REC flag. The
  // render loop calls it every frame, and the transport controls call it too,
  // so stopping a recording does not leave a stale "REC" behind.
  function videoStatusLine() {
    if (!video) return;
    const s = video.stats();
    const frame = s.index;
    motionPanel.transport(s);
    const tail = (s.dropped ? ' · ' + s.dropped + ' dropped' : '') + (s.recording ? ' · REC' : '');
    el.statFile.textContent = 'video frame ' + frame;
    el.statStatus.textContent = 'Video ' + s.fps + ' fps' + tail;
    if (el.videoReadout) {
      el.videoReadout.textContent = 'frame ' + frame + ' · ' + s.fps + ' fps' + tail;
    }
  }

  function renderVideoFrame(imageData, frameIndex) {
    cancelStill();
    const settings = videoSettingsFor(frameIndex);
    const t0 = performance.now();
    const res = D.process(imageData, settings);
    state.result = res;
    if (el.canvas.width !== res.width || el.canvas.height !== res.height) {
      el.canvas.width = res.width;
      el.canvas.height = res.height;
      applyZoom();
    }
    el.canvas.classList.toggle('alpha-on', settings.alphaMode !== 'matte');
    if (!(text.on && drawTextResult(res))) {
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.putImageData(toImageData(res), 0, 0);
    }
    updateStats(res, true);
    videoStatusLine();
    return performance.now() - t0;
  }

  function videoShowRows(show) {
    motionPanel.sync();
    el.videoFpsRow.hidden = !show;
    el.videoTemporalRow.hidden = !show;
    el.videoRecordRow.hidden = !show;
    el.transport.hidden = !show;
    el.videoToggle.disabled = !show;
    syncGroupNotes();
  }

  async function startVideo(kind, file) {
    if (!video) {
      videoStatus('Video mode needs video.js, which did not load.');
      return false;
    }
    try {
      if (kind === 'webcam') await video.webcam();
      else await video.load(file);
    } catch (err) {
      videoStatus('Video could not start: ' + ((err && err.message) || 'unknown error'));
      return false;
    }
    cancelStill();
    projects?.commit();
    overprint?.close();
    state.videoOn = true;
    guide.setSource(null);
    state.stillName = state.name;   // so the rail reads the still again afterwards
    state.name = kind === 'webcam' ? 'webcam' : 'video';
    state.zoom = null;
    videoShowRows(true);
    el.videoToggle.textContent = 'Play';
    video.tickOnce();          // paint frame zero right away, even while paused
    applyZoom();
    return true;
  }

  function startSynthetic(width, height) {
    if (!video) return null;
    video.synthetic(width, height);
    cancelStill();
    projects?.commit();
    overprint?.close();
    state.videoOn = true;
    guide.setSource(null);
    state.stillName = state.name;
    state.name = 'video';
    state.zoom = null;
    videoShowRows(true);
    el.videoToggle.textContent = 'Play';
    return video.tickOnce();
  }

  function videoStop() {
    if (!state.videoOn) return;
    state.videoOn = false;
    guide.setSource(state.original);
    state.name = state.stillName || state.name;
    if (video) {
      if (video.recording) video.stopRecording();
      video.release();
    }
    el.videoToggle.textContent = 'Play';
    videoShowRows(false);
    el.statFile.textContent = state.name;
    el.statStatus.textContent = 'Ready';
    videoStatus('Play a clip or the webcam through the press. Transport and frame readout sit under the viewport.');
  }

  function bindVideo() {
    if (!video) {
      videoStatus('Video mode needs video.js, which did not load.');
      return;
    }
    motionPanel = window.DitherMotion.bind(video, () => state.settings);
    el.videoOpen.addEventListener('click', function () { el.videoFile.click(); });
    el.videoFile.addEventListener('change', function () {
      const file = el.videoFile.files && el.videoFile.files[0];
      if (file) startVideo('file', file);
      el.videoFile.value = '';
    });
    el.videoWebcam.addEventListener('click', function () {
      videoStatus('Asking for the webcam…');
      startVideo('webcam');
    });
    el.videoToggle.addEventListener('click', function () {
      const playing = video.toggle();
      el.videoToggle.textContent = playing ? 'Pause' : 'Play';
      videoStatusLine();
    });
    el.videoRecord.addEventListener('click', function () {
      if (video.recording) {
        el.videoRecord.disabled = true;
        video.stopRecording().then(function (out) {
          el.videoRecord.disabled = false;
          el.videoRecord.textContent = '● Record WebM';
          if (out && out.blob && out.blob.size) {
            download(out.blob, 'dither-video.webm');
            videoStatus('Saved dither-video.webm · ' + out.seconds + ' s · ' +
              Math.round(out.blob.size / 1024) + ' KB');
          } else {
            videoStatus('The recording came out empty.');
          }
          videoStatusLine();
        });
        return;
      }
      if (video.startRecording()) {
        el.videoRecord.textContent = '■ Stop & save';
      } else {
        videoStatus('Recording is not supported in this browser.');
      }
    });
  }

  // ---- debug hook (also what tools/check.sh asserts against) ----

  window.__dither = {
    renderStats: renders.stats,
    whenRendered: async function () {
      while (state.rafPending) await new Promise(resolve => requestAnimationFrame(resolve));
      await renders.ready();
    },
    stats: function () {
      return {
        file: state.name,
        width: el.canvas.width,
        height: el.canvas.height,
        algorithm: state.settings.algorithm,
        palette: state.settings.palette,
        pixelSize: state.settings.pixelSize,
        ditherStrength: state.settings.ditherStrength,
        serpentine: state.settings.serpentine,
        toneMap: state.settings.toneMap,
        alphaMode: state.settings.alphaMode,
        textMode: text.on,
        colors: state.result ? state.result.colors : null,
        ms: state.result ? Math.round(state.result.ms) : null,
        zoom: el.statZoom.textContent,
        quality: state.quality,
        effects: activeEffects(),
        openGroups: GROUPS.filter(function (g) { return groupOpen(g.id); })
          .map(function (g) { return g.id; }),
        glitches: deriveGlitches().map(function (g) {
          return g.id + ':' + g.amount + (g.mode ? ':' + g.mode : '');
        }),
        status: el.statStatus.textContent,
      };
    },
    applyPreset: function (id) { return applyPreset(id); },
    randomize: randomize,
    exportTxt: exportTXT,
    // Test hook: load a synthetic source (a data URL) without a file dialog.
    loadDataURL: function (url, name) {
      const img = new Image();
      img.onload = function () { loadBitmap(img, name || 'test image'); };
      img.onerror = function () { el.statStatus.textContent = 'That test image did not load'; };
      img.src = url;
    },
    deriveGlitches: deriveGlitches,
    // --- the effects stack and the rail ----------------------------------
    activeEffects: activeEffects,
    addEffect: function (id) { addEffect(id); return activeEffects(); },
    removeEffect: function (id) { removeEffect(id); return activeEffects(); },
    moveEffect: function (index, delta) { moveEffect(index, delta); return activeEffects(); },
    groups: function () {
      return GROUPS.map(function (g) {
        const group = groupEl(g.id);
        const note = group ? group.querySelector('.group-note') : null;
        return { id: g.id, open: groupOpen(g.id), note: note ? note.textContent : '' };
      });
    },
    setGroup: function (id, open) { setGroup(id, open); return groupOpen(id); },
    quality: function () { return state.quality; },
    setQuality: function (mode) { return setQuality(mode); },
    swatches: function () { return el.swatches.children.length; },
    stepAlgorithm: function (delta) { return stepAlgorithm(delta === undefined ? 1 : delta); },
    stepPalette: function (delta) { return stepPalette(delta === undefined ? 1 : delta); },
    setText: function (on, ramp, size, extra) {
      text.on = !!on;
      if (ramp) text.ramp = ramp;
      if (size) text.size = size;
      if (extra && typeof extra === 'object') Object.assign(text, extra);
      syncTextUI();
      render(true);
    },
    textGrid: function () {
      renders.flush();
      if (!state.result) return null;
      const grid = textGrid(state.result);
      return { cols: grid.cols, rows: grid.rows, cell: grid.cell, lines: grid.lines };
    },
    // Drawn alpha values, for checking a dithered or kept matte.
    alphaStats: function () {
      renders.flush();
      const data = ctx.getImageData(0, 0, el.canvas.width, el.canvas.height).data;
      let min = 255, max = 0;
      const levels = new Set();
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] < min) min = data[i];
        if (data[i] > max) max = data[i];
        if (levels.size < 64) levels.add(data[i]);
      }
      return { min: min, max: max, count: levels.size, levels: Array.from(levels).sort(function (a, b) { return a - b; }) };
    },
    setSetting: function (path, value) {
      setPath(state.settings, path, value);
      syncUI();
      render(true);
    },
    // unique colours actually drawn on the canvas: verifies palette membership
    canvasColors: function () {
      renders.flush();
      const data = ctx.getImageData(0, 0, el.canvas.width, el.canvas.height).data;
      const set = new Set();
      for (let i = 0; i < data.length; i += 4) set.add((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]);
      return set.size;
    },
    // Sampled canvas greys, so a check can measure how much two frames differ.
    canvasSample: function (count) {
      renders.flush();
      const data = ctx.getImageData(0, 0, el.canvas.width, el.canvas.height).data;
      const total = el.canvas.width * el.canvas.height;
      const n = Math.max(1, count || 64);
      const out = [];
      for (let i = 0; i < n; i++) {
        const p = Math.floor((i + 0.5) * total / n);
        out.push(data[p * 4]);
      }
      return out;
    },
    // The settings a given video frame is dithered with (the temporal rule).
    videoSettings: function (frame) {
      const s = videoSettingsFor(frame);
      return { seed: s.seed, screenShift: s.screenShift, baseSeed: state.settings.seed };
    },
    // A cheap fingerprint of what is on the canvas, for comparing frames.
    canvasHash: function () {
      renders.flush();
      const data = ctx.getImageData(0, 0, el.canvas.width, el.canvas.height).data;
      let h = 2166136261;
      for (let i = 0; i < data.length; i += 97) h = Math.imul(h ^ data[i], 16777619);
      return h >>> 0;
    },

    // --- video mode (needs video.js; the generated clip needs no file) -----
    videoSynthetic: function (w, h) { return startSynthetic(w, h); },
    videoTick: function (count, atFrame) {
      if (!video) return null;
      let stats = null;
      const n = Math.max(1, count || 1);
      for (let i = 0; i < n; i++) stats = video.tickOnce(atFrame);
      return stats;
    },
    videoPlay: function () {
      if (!video) return false;
      video.play();
      el.videoToggle.textContent = 'Pause';
      return video.playing;
    },
    videoPause: function () {
      if (!video) return false;
      video.pause();
      el.videoToggle.textContent = 'Play';
      return video.playing;
    },
    videoTemporal: function (mode) {
      el.videoTemporal.value = mode;
      el.videoTemporal.dispatchEvent(new Event('change'));
      return state.settings.motion.temporal;
    },
    videoStop: videoStop,
    videoStats: function () { return video ? video.stats() : null; },
    // Record for `ms` of wall clock and report what came out, without a download.
    videoRecord: function (ms) {
      if (!video || !video.startRecording()) return Promise.resolve(null);
      return new Promise(function (resolve) {
        setTimeout(function () {
          video.stopRecording().then(function (out) {
            el.videoRecord.textContent = '● Record WebM';
            videoStatusLine();
            resolve(out ? { seconds: out.seconds, bytes: out.blob.size, type: out.blob.type } : null);
          });
        }, Math.max(200, ms || 1200));
      });
    },
  };

  init();
})();
