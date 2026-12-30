/* smoke-in-page.js: the page-half of the desktop smoke run.
 *
 *     cd desktop
 *     DITHER_SMOKE_SAVE=/tmp/proof.png DITHER_SMOKE_OPEN=<any image> \
 *       npx electron . --smoke --smoke-script tools/smoke-in-page.js
 *
 * `electron/main.js --smoke` loads the app, waits for it to say it is ready,
 * evaluates this script in the page, captures the window to PNG, prints a JSON
 * report and exits non-zero if anything failed.
 *
 * What only this half can check: that the chrome really is drawn (menus, tool
 * rail, panels, tab strip), that every command name the menus speak is actually
 * wired (a typo in menu-spec.js shows up here as a failed command, not as a dead
 * menu item nobody notices), that the panels answer to their own verbs, and that
 * every slider has been painted with its travelled amount.
 *
 * It is an expression: the harness evaluates it and awaits the returned promise.
 */
(async function smoke() {
  const report = {
    chrome: [],
    commands: { ok: [], failed: [], threw: [] },
    checks: [],
    failures: [],
    notes: {},
  };

  const wait = function (ms) { return new Promise(function (resolve) { setTimeout(resolve, ms); }); };

  function check(name, ok, detail) {
    report.checks.push({ name: name, ok: !!ok, detail: detail === undefined ? null : detail });
    if (!ok) report.failures.push(name);
    return !!ok;
  }

  /* ---- the chrome that has to exist ------------------------------- */

  const DS = window.DS;
  check('the app exposed its command surface', !!DS && typeof DS.command === 'function');
  check('the preload bridge is present', !!window.ditherDesktop && DS.desktop === true);
  check('the caption bar has its three window buttons', document.querySelectorAll('.titlebar .wbtn').length === 3);
  check('the menu bar has eight menus', document.querySelectorAll('.menubar .menu').length === 8,
    document.querySelectorAll('.menubar .menu').length);
  check('the tool rail has its eleven tools', document.querySelectorAll('.toolrail .tool').length === 11,
    document.querySelectorAll('.toolrail .tool').length);
  check('the dock holds all twelve panels', document.querySelectorAll('#rail .group').length === 12,
    document.querySelectorAll('#rail .group').length);
  check('and a tab for each of them', document.querySelectorAll('#jump .jump-chip').length === 12,
    document.querySelectorAll('#jump .jump-chip').length);
  check('the document tab names the open proof',
    document.getElementById('doc-name').textContent === DS.state().name,
    document.getElementById('doc-name').textContent);
  report.notes.title = document.title;

  /* ---- the panels really are the app's panels --------------------- */

  check('the algorithm list hides the five Chapbook presses until their plugin is installed',
    document.getElementById('algorithm').options.length === window.DitherLib.ALGORITHMS.length - 5,
    document.getElementById('algorithm').options.length);
  check('the palette list matches the palette catalogue',
    document.getElementById('palette').options.length === window.DitherLib.PALETTES.length,
    document.getElementById('palette').options.length);
  check('the recipe list matches the recipe catalogue (plus its placeholder row)',
    document.getElementById('preset').options.length === DS.catalogues.PRESETS.length + 1,
    document.getElementById('preset').options.length);
  check('the palette swatches are drawn', document.getElementById('swatches').children.length > 1,
    document.getElementById('swatches').children.length);

  /* ---- the chrome's own accelerator table -------------------------- */

  const shell = window.__shell;
  check('the chrome published its accelerator table', !!shell && shell.accelerators.length > 15,
    shell ? shell.accelerators.length : 0);
  const wanted = ['ctrl+s', 'ctrl+o', 'ctrl+d', 'ctrl+r', 'ctrl+shift+r', 'ctrl+shift+c', 'ctrl+t', 'ctrl+z', 'ctrl+shift+z', 'f1', 'f5', 'f11'];
  const missing = shell ? wanted.filter(function (key) { return shell.accelerators.indexOf(key) === -1; }) : wanted;
  check('every accelerator on a menu item is in the table', missing.length === 0, missing.join(', '));
  report.notes.accelerators = shell ? shell.accelerators : null;
  report.notes.keyLog = shell ? shell.keyLog : null;
  report.notes.acceleratorFires = shell && shell.acceleratorFires ? shell.acceleratorFires() : null;
  report.notes.savedCount = shell && shell.savedCount ? shell.savedCount() : null;

  /* ---- every slider has been painted with its amount -------------- */

  const ranges = Array.prototype.slice.call(document.querySelectorAll('input[type="range"]'));
  const painted = ranges.filter(function (range) {
    return /%$/.test(range.style.getPropertyValue('--fill') || '');
  });
  check('every slider shows how far it is travelled', painted.length === ranges.length,
    painted.length + ' of ' + ranges.length);

  /* ---- the disclosure arrow turns around its own centre ------------ */

  DS.command('window-panel-open', 'press');
  await wait(220);
  const caretSvg = document.querySelector('#g-press .caret');
  const caretPath = caretSvg && caretSvg.querySelector('path');
  const caretBox = caretPath ? caretPath.getBBox() : null;
  const centre = function (rect) {
    return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
  };
  // Measure the ink against the svg's own box, not the viewport: folding a
  // station can move the rail's scroll position, which moves both together.
  const caretOffset = function () {
    const svg = centre(caretSvg.getBoundingClientRect());
    const ink = centre(caretPath.getBoundingClientRect());
    return { x: ink.x - svg.x, y: ink.y - svg.y };
  };
  const caretOpen = caretPath ? caretOffset() : null;
  DS.command('window-panel-close', 'press');
  await wait(260);
  const caretClosed = caretPath ? caretOffset() : null;
  check('the disclosure arrow is drawn and centred in its box',
    !!caretSvg && !!caretBox &&
      Math.abs(caretBox.x + caretBox.width / 2 - 5) < 0.01 &&
      Math.abs(caretBox.y + caretBox.height / 2 - 5) < 0.01,
    caretBox ? JSON.stringify({ x: caretBox.x, y: caretBox.y, width: caretBox.width, height: caretBox.height }) : null);
  check('the disclosure arrow rotates about its own centre',
    !!caretOpen && !!caretClosed &&
      Math.abs(caretOpen.x) < 0.75 && Math.abs(caretOpen.y) < 0.75 &&
      Math.abs(caretClosed.x) < 0.75 && Math.abs(caretClosed.y) < 0.75,
    caretOpen && caretClosed ? JSON.stringify({ open: caretOpen, closed: caretClosed }) : null);
  DS.command('window-panel-open', 'press');
  await wait(220);

  /* ---- the menu bar draws, and its catalogues expand --------------- */

  document.querySelector('.menu[data-menu="press"]').click();
  await wait(80);
  const pop = document.getElementById('menu-pop');
  check('a menu opens with items', !pop.hidden && pop.querySelectorAll('.menu-item').length > 4,
    pop.querySelectorAll('.menu-item').length);

  const parent = Array.prototype.find.call(pop.querySelectorAll('.menu-item'), function (item) {
    return /Algorithm/.test(item.textContent);
  });
  // Read the submenu in the SAME tick as the interaction: the app window is on a
  // real desktop while this runs, and a real mouse pointer resting over a menu row
  // fires a genuine mouseenter that closes it again. Hover is the primary path, so
  // dispatch it directly and measure before anything else can happen.
  let subError = null;
  let sub = null;
  try {
    if (parent) parent.dispatchEvent(new MouseEvent('mouseenter'));
    sub = document.querySelector('.menu-pop.is-sub');
  } catch (err) { subError = String(err && err.message); }
  const subByHover = sub ? sub.querySelectorAll('.menu-item').length : null;
  try {
    if (parent) parent.click();
    const byClick = document.querySelector('.menu-pop.is-sub');
    if (byClick && !sub) sub = byClick;
    if (sub) sub = byClick || sub;
  } catch (err) { subError = String(err && err.message); }
  await wait(120);
  report.notes.menuProbe = {
    parentFound: !!parent, parentLabel: parent ? parent.textContent : null,
    subBoxes: document.querySelectorAll('.menu-pop.is-sub').length,
    subItems: sub ? sub.querySelectorAll('.menu-item').length : null,
    subByHover: subByHover,
    error: subError,
    popItems: pop.querySelectorAll('.menu-item').length,
  };
  check('the algorithm submenu lists every available algorithm',
    !!sub && sub.querySelectorAll('.menu-item').length === window.DS.catalogues.ALGORITHMS.length,
    sub ? sub.querySelectorAll('.menu-item').length : 0);
  check('the ticked algorithm is marked', !!sub && !!sub.querySelector('.menu-item.is-on'));

  // The row under the pointer must not be the thing that deletes its own menu:
  // hovering a row inside a submenu used to close every submenu, including the
  // one that row was standing in, so a submenu could never be used with a mouse.
  let rowSurvives = null;
  try {
    const row = sub ? sub.querySelector('.menu-item') : null;
    if (row) row.dispatchEvent(new MouseEvent('mouseenter'));
    rowSurvives = !!(sub && sub.isConnected && row && row.isConnected &&
      document.querySelectorAll('.menu-pop.is-sub').length === 1);
  } catch (err) { rowSurvives = false; }
  check('a row inside a submenu can be hovered without losing it', rowSurvives === true, rowSurvives);

  document.body.click();
  await wait(60);
  check('menus close when you click away', document.getElementById('menu-pop').hidden);

  /* ---- a key press runs exactly the one command it is bound to ------ */

  function press(init) {
    document.dispatchEvent(new KeyboardEvent('keydown', Object.assign({ bubbles: true, cancelable: true }, init)));
  }

  const seedBefore = DS.state().seed;
  const firesBefore = shell && shell.acceleratorFires ? shell.acceleratorFires() : 0;
  press({ key: 'r', ctrlKey: true, shiftKey: true });
  await wait(140);
  check('Ctrl+Shift+R reseeds exactly once',
    DS.state().seed === ((seedBefore + 7919) >>> 0),
    seedBefore + ' -> ' + DS.state().seed);

  // The roll is random, so no single property is promised to move (it can pick
  // the algorithm it is already on). Compare the whole recipe instead.
  const recipe = function () {
    const s = DS.state();
    return [s.algorithm, s.palette, s.toneMap, s.seed, s.effects.length].join('|');
  };
  const recipeBefore = recipe();
  press({ key: 'r', ctrlKey: true });
  await wait(160);
  check('Ctrl+R rolls a fresh recipe', recipe() !== recipeBefore,
    recipeBefore + ' -> ' + recipe());

  press({ key: '=', ctrlKey: true });
  await wait(140);
  check('Ctrl+= zooms in', document.getElementById('stat-zoom').textContent !== 'Fit',
    document.getElementById('stat-zoom').textContent);
  DS.command('view-zoom-fit');

  const fires = shell && shell.acceleratorFires ? shell.acceleratorFires() : 0;
  check('three presses ran three commands, no more', fires - firesBefore === 3, fires - firesBefore);

  /* ---- undo, redo, and split compare ------------------------------ */

  const beforeUndo = DS.state().algorithm;
  const undoTarget = beforeUndo === 'bayer8' ? 'floyd-steinberg' : 'bayer8';
  DS.command('press-algorithm', undoTarget);
  await wait(120);
  check('a recipe change opens an undo step', DS.state().canUndo === true);
  press({ key: 'z', ctrlKey: true });
  await wait(140);
  check('Ctrl+Z restores the recipe before the change',
    DS.state().algorithm === beforeUndo, beforeUndo + ' -> ' + DS.state().algorithm);
  press({ key: 'z', ctrlKey: true, shiftKey: true });
  await wait(140);
  check('Ctrl+Shift+Z redoes it',
    DS.state().algorithm === undoTarget, undoTarget + ' -> ' + DS.state().algorithm);

  DS.command('view-split', true);
  await wait(80);
  const splitLayer = document.getElementById('split-layer');
  const splitGrip = document.getElementById('split-grip');
  const splitBadges = document.getElementById('split-badges');
  check('split compare opens the source layer, badges and grip',
    DS.state().split === true && !splitLayer.hidden && !splitGrip.hidden &&
      !!splitBadges && !splitBadges.hidden &&
      splitLayer.width === document.getElementById('canvas').width,
    JSON.stringify({ split: DS.state().split, layer: splitLayer.hidden, grip: splitGrip.hidden }));
  DS.command('view-split', false);
  await wait(60);
  check('split compare closes again',
    DS.state().split === false && splitLayer.hidden && splitGrip.hidden &&
      (!splitBadges || splitBadges.hidden));

  /* ---- accessibility, focus, and UI ergonomics -------------------- */

  check('the workspace has a main landmark and skip link',
    !!document.querySelector('main#main-workspace') && !!document.querySelector('a.skip-link[href="#main-workspace"]'));
  check('the menu bar is a WAI-ARIA menubar with a single roving tab stop',
    document.getElementById('menubar').getAttribute('role') === 'menubar' &&
      document.querySelectorAll('#menubar .menu[tabindex="0"]').length === 1);
  check('the tool rail is a vertical WAI-ARIA toolbar with a single roving tab stop',
    document.getElementById('toolrail').getAttribute('role') === 'toolbar' &&
      document.getElementById('toolrail').getAttribute('aria-orientation') === 'vertical' &&
      document.querySelectorAll('#toolrail .tool[tabindex="0"]').length === 1);
  check('every icon-only stepper carries an accessible name',
    ['algorithm-prev', 'algorithm-next', 'palette-prev', 'palette-next', 'reseed'].every(function (id) {
      const node = document.getElementById(id);
      return !!node && !!node.getAttribute('aria-label');
    }));
  check('undo and redo buttons reflect recipe history',
    document.getElementById('undo-btn').disabled === !DS.state().canUndo &&
      document.getElementById('redo-btn').disabled === !DS.state().canRedo);

  const strengthSlider = document.getElementById('strength');
  strengthSlider.value = '160';
  strengthSlider.dispatchEvent(new Event('input', { bubbles: true }));
  strengthSlider.dispatchEvent(new Event('change', { bubbles: true }));
  await wait(80);
  const strengthModified = strengthSlider.closest('.field').classList.contains('is-modified');
  strengthSlider.dispatchEvent(new MouseEvent('dblclick', { bubbles: true }));
  await wait(80);
  check('double-clicking a slider resets it to default',
    strengthModified && strengthSlider.value === '100' &&
      !strengthSlider.closest('.field').classList.contains('is-modified'),
    strengthSlider.value);

  /* ---- palette import --------------------------------------------- */

  const importer = window.DitherPaletteImport;
  check('the palette importer is installed', !!importer && typeof importer.parse === 'function');
  let parsedJson = null;
  if (importer) {
    try {
      parsedJson = importer.parse('{"name":"Smoke Palette","colors":["#101010","#ff3300","#f0f0f0"]}', 'Fallback');
    } catch (err) { report.notes.paletteParseError = String(err && err.message || err); }
  }
  check('the importer reads a JSON palette and its name',
    !!parsedJson && parsedJson.name === 'Smoke Palette' && parsedJson.colors.length === 3,
    parsedJson ? parsedJson.name + ' / ' + parsedJson.colors.length : report.notes.paletteParseError);
  let parsedHex = null;
  if (importer) {
    try { parsedHex = importer.parse('#001122, #334455\n#667788', 'Hex Smoke'); }
    catch (err) { report.notes.hexParseError = String(err && err.message || err); }
  }
  check('the importer reads a plain hex list',
    !!parsedHex && parsedHex.colors.length === 3 && parsedHex.name === 'Hex Smoke',
    parsedHex ? parsedHex.name + ' / ' + parsedHex.colors.length : report.notes.hexParseError);
  let badPalette = false;
  if (importer) {
    try { importer.parse('not a colour'); } catch (err) { badPalette = true; }
  }
  check('the importer refuses text that is not a palette', badPalette);

  const openedImport = DS.command('file-import-palette');
  await wait(100);
  check('the File menu opens the palette import window',
    openedImport === true && !!importer && importer.isOpen());
  if (importer) {
    const dialogText = document.getElementById('palette-import-text');
    dialogText.value = '#111111, #eeeeee\n#ff0000';
    dialogText.dispatchEvent(new Event('input', { bubbles: true }));
    document.getElementById('palette-import-name').value = 'Dialog Smoke';
    document.getElementById('palette-import-go').click();
    await wait(220);
    check('the dialog parses, imports and selects its palette',
      DS.state().palette === 'custom-dialog-smoke' && importer.isOpen() === false,
      DS.state().palette + ' / open=' + importer.isOpen());
  }

  const jsonId = window.__dither.importPaletteText(
    JSON.stringify({ name: 'Smoke Palette', colors: ['#101010', '#ff3300', '#f0f0f0'] }), 'Smoke');
  await wait(160);
  const paletteSelect = document.getElementById('palette');
  check('a JSON import registers and selects the palette',
    jsonId === 'custom-smoke-palette' && DS.state().palette === jsonId, String(jsonId));
  check('the imported palette joins the picker',
    paletteSelect.options.length === window.DitherLib.PALETTES.length &&
      Array.prototype.some.call(paletteSelect.options, function (option) { return option.value === jsonId; }),
    paletteSelect.options.length + ' options');
  check('its three inks are drawn as swatches', window.__dither.swatches() === 3, window.__dither.swatches());
  const storedPalettes = JSON.parse(window.localStorage.getItem('dither-studio.palettes') || '[]');
  check('the import is stored with the app settings',
    storedPalettes.some(function (entry) { return entry.id === jsonId && entry.colors.length === 3; }),
    storedPalettes.length + ' stored');

  const hexId = window.__dither.importPaletteText('#001122, #334455\n#667788', 'Hex Smoke');
  await wait(160);
  check('a hex import registers and selects the palette',
    hexId === 'custom-hex-smoke' && DS.state().palette === hexId, String(hexId));
  check('both imports are in the custom catalogue',
    window.__dither.customPalettes().length >= 2, window.__dither.customPalettes().length);

  /* ---- every command name the menus speak is wired ----------------- */

  const calls = [
    ['file-demo'], ['edit-random'], ['edit-reseed'],
    ['press-algorithm', 'bayer8'], ['press-palette', 'c64'],
    ['press-step-algorithm', 1], ['press-step-palette', -1],
    ['press-serpentine'], ['press-preset', 'newsprint'],
    ['image-tonemap', 'sepia'], ['image-ramp', 'blocks'],
    ['image-textmode'], ['image-textmode'],
    ['effects-add', 'grain'],
    ['window-panel', 'effects'], ['window-panels-open'], ['window-panels-collapse'], ['window-panel', 'press'],
    ['view-zoom-in'], ['view-zoom-out'], ['view-zoom-fit'],
    ['view-quality', 'full'], ['view-quality', 'still'], ['view-quality', 'live'],
    ['view-compare', true], ['view-compare', false], ['view-split', true], ['view-split', false],
    ['edit-undo'], ['edit-redo'], ['edit-reset'], ['file-export-txt'], ['file-export-preset'], ['file-save-png'],
    ['file-open'], ['file-copy-png'],
  ];

  for (let i = 0; i < calls.length; i++) {
    const name = calls[i][0];
    const arg = calls[i][1];
    try {
      if (DS.command(name, arg)) report.commands.ok.push(name);
      else report.commands.failed.push(name);
    } catch (err) {
      report.commands.threw.push(name + ': ' + (err && err.message));
    }
    await wait(45);
  }
  check('every command the menu bar can send is wired',
    report.commands.failed.length === 0 && report.commands.threw.length === 0,
    report.commands.failed.concat(report.commands.threw).join(', '));

  /* ---- the panels answer, and the stack uses the real markup ------- */

  DS.command('press-algorithm', 'floyd-steinberg');
  DS.command('press-palette', 'gameboy');
  DS.command('image-tonemap', 'none');
  await wait(120);
  const state = window.DS.state();
  check('choosing an algorithm changes the proof', state.algorithm === 'floyd-steinberg', state.algorithm);
  check('choosing a palette changes the proof', state.palette === 'gameboy', state.palette);
  check('the compare view went back off', state.compare === false);

  const effectChoices = Array.prototype.slice.call(document.getElementById('effect-add').options)
    .filter(function (option) { return !!option.value; })
    .map(function (option) { return option.textContent; });
  const sortedEffectChoices = effectChoices.slice().sort(function (a, b) {
    return a.localeCompare(b, 'en', { sensitivity: 'base' });
  });
  check('the effect picker reads alphabetically',
    effectChoices.join('|') === sortedEffectChoices.join('|'), effectChoices.slice(0, 4).join(', '));
  const catalogueEffects = DS.catalogues.GLITCHES.map(function (entry) { return entry.name; });
  const sortedCatalogueEffects = catalogueEffects.slice().sort(function (a, b) {
    return a.localeCompare(b, 'en', { sensitivity: 'base' });
  });
  check('the effect catalogue is alphabetical for the menus and palette too',
    catalogueEffects.join('|') === sortedCatalogueEffects.join('|'),
    catalogueEffects.slice(0, 4).join(', '));

  DS.command('window-panel-open', 'effects');
  DS.command('effects-add', 'grain');
  DS.command('effects-add', 'scanlines');
  await wait(160);
  const rows = document.querySelectorAll('#effect-list .stack-row');
  check('the effects stack shows a row per effect', rows.length === 2, rows.length);
  check('the stack rows are the real markup', !!document.querySelector('#effect-list .stack-row .stack-name'));
  check('each stack row displays its live amount readout',
    !!document.querySelector('#effect-list .stack-row .stack-val') &&
      /%$/.test(document.querySelector('#effect-list .stack-row .stack-val').textContent));
  const stackBtn = document.querySelector('#effect-list .stack-row .icon-btn');
  const stackBtnBox = stackBtn ? stackBtn.getBoundingClientRect() : null;
  check('effect stack buttons meet the 24px minimum target size',
    !!stackBtnBox && stackBtnBox.width >= 24 && stackBtnBox.height >= 24,
    stackBtnBox ? stackBtnBox.width + 'x' + stackBtnBox.height : null);
  report.notes.stackHtml = document.getElementById('effect-list').innerHTML.slice(0, 400);
  report.notes.effects = window.DS.state().effects;

  DS.command('window-panels-open');
  await wait(60);
  check('opening every panel opens every panel', window.DS.state().openGroups.length === 12,
    window.DS.state().openGroups.length);
  DS.command('effects-clear');
  await wait(60);
  check('clearing the stack empties it', window.DS.state().effects.length === 0);

  /* ---- the tutorial: the data, the coach mark, the runner ---------- */

  const tour = window.DitherTour;
  const spec = window.DitherTourSpec;
  check('the tutorial published its surface', !!tour && !!spec && Array.isArray(tour.lessons),
    !!tour + '/' + !!spec);
  check('the Learn panel lists every lesson', !!tour && tour.rows() === spec.lessons.length,
    tour ? tour.rows() + ' of ' + spec.lessons.length : 0);
  check('the Learn panel says where the learner is',
    /lessons|done/.test(document.getElementById('note-learn').textContent),
    document.getElementById('note-learn').textContent);

  // Every step points at a control that exists and every Show me names a wired
  // command: an id renamed in index.html or a verb renamed in app.js cannot
  // survive this.
  const allSteps = spec.lessons.reduce(function (all, lesson) { return all.concat(lesson.steps); }, []);
  const missingTargets = allSteps.filter(function (step) {
    return !document.querySelector(step.target);
  }).map(function (step) { return step.target; });
  const missingCommands = [];
  allSteps.forEach(function (step) {
    (step.show || []).forEach(function (pair) {
      if (DS.commands.indexOf(pair[0]) < 0) missingCommands.push(pair[0]);
    });
  });
  check('every step points at a control that exists', missingTargets.length === 0, missingTargets.join(', '));
  check('every Show me names a command the app is wired for', missingCommands.length === 0,
    missingCommands.join(', '));
  report.notes.tour = {
    lessons: spec.lessons.length, steps: allSteps.length,
    themes: spec.lessons.map(function (lesson) { return lesson.theme; })
      .filter(function (theme, at, all) { return all.indexOf(theme) === at; }),
  };

  check('the first proof is unobstructed until a lesson is requested',
    !tour.status().running && document.getElementById('tour').hidden);
  check('Source offers three local recipes', document.querySelectorAll('#proof-strips canvas').length === 3);
  document.getElementById('first-lesson').click();
  check('Guided tour starts the first unfinished lesson',
    tour.status().running && tour.status().lesson === tour.nextUnfinished());
  tour.exit();
  DS.command('window-panel-open', 'effects');
  const preview = document.getElementById('effect-trial');
  const previous = JSON.stringify(DS.currentSettings());
  preview.open = true;
  await wait(100);
  check('trying an effect leaves the document intact',
    previous === JSON.stringify(DS.currentSettings()) &&
    !!document.getElementById('trial-tip').textContent);
  preview.open = false;

  // A started lesson: the card, the coach mark, and the mark over the right
  // control - the only way to prove a selector really lands where it claims.
  DS.command('window-panel-open', 'source');
  await wait(60);
  const firstStep = spec.lessons[0].steps[0];
  const started = tour.start(spec.lessons[0].id, 0);
  await wait(140);
  const hole = tour.hole();
  const targetNode = document.querySelector(firstStep.target);
  const targetBox = targetNode ? targetNode.getBoundingClientRect() : null;
  check('a lesson opens the card and the coach mark',
    !!started && tour.status().running && !!hole && hole.visible === true,
    JSON.stringify(tour.status()));
  check('the hole is over the control the step names',
    !!hole && !!targetBox &&
      Math.abs((hole.left + hole.width / 2) - (targetBox.left + targetBox.width / 2)) < 14 &&
      Math.abs((hole.top + hole.height / 2) - (targetBox.top + targetBox.height / 2)) < 14,
    JSON.stringify({ hole: hole, target: targetBox ? {
      left: targetBox.left, top: targetBox.top, width: targetBox.width, height: targetBox.height } : null }));
  const cardBox = document.getElementById('tour-card').getBoundingClientRect();
  check('the first lesson leaves the proof visible',
    !!targetBox && cardBox.left >= targetBox.right && cardBox.right <= window.innerWidth);
  check('the card is on the first step of the lesson',
    tour.status().step === 0 && tour.status().lesson === spec.lessons[0].id,
    JSON.stringify(tour.status()));

  // Next and Back move one step at a time, both ways.
  tour.next();
  await wait(90);
  check('Next moves on one step', tour.status().step === 1, tour.status().step);
  tour.back();
  await wait(90);
  check('Back moves back one step', tour.status().step === 0, tour.status().step);

  // A step the app can check: Show me runs its own commands, and the card ticks
  // itself off when the app agrees - the whole point of the design.
  const pressStep = spec.lessons[0].steps[1];
  tour.next();
  await wait(80);
  tour.showMe();
  await wait(360);
  check('Show me performs the step it is standing on',
    DS.state().algorithm === 'bayer8', DS.state().algorithm);
  check('and the card ticks itself off once the app agrees',
    tour.status().satisfied === true &&
      document.getElementById('tour-card').classList.contains('is-done'),
    JSON.stringify(tour.status()));
  report.notes.tourShowMe = { step: pressStep.title, algorithm: DS.state().algorithm };

  // A panel that is already open stays open when a step asks for it, and a
  // panel a step is about is opened for it - the reason the tour has its own
  // verb for opening rather than reusing the menus' toggle.
  DS.command('window-panel-open', 'tone');
  await wait(60);
  DS.command('window-panel-open', 'tone');
  await wait(60);
  check('opening a station that is already open leaves it open',
    DS.state().openGroups.indexOf('tone') >= 0, DS.state().openGroups.join(','));
  DS.command('window-panel', 'press');        // the menus' verb: a toggle
  await wait(70);
  const pressWasClosed = DS.state().openGroups.indexOf('press') < 0;
  tour.start('the-press', 0);                // its first step is about that panel
  await wait(150);
  check('a step opens the panel it is about',
    pressWasClosed && DS.state().openGroups.indexOf('press') >= 0,
    DS.state().openGroups.join(','));

  // A row the app is hiding has no box of its own: the card has to point at the
  // panel around it rather than at nothing. Type mode is off here, so the ramp
  // row in that lesson is exactly that case.
  tour.start('set-in-type', 2);
  await wait(1200);                 // the rail's own smooth scroll, in full
  const hiddenRowBox = document.getElementById('text-charset-row').getBoundingClientRect();
  const typeBody = document.querySelector('#g-type .group-body').getBoundingClientRect();
  const fallbackHole = tour.hole();
  check('a row the app is hiding is pointed at through the panel around it',
    hiddenRowBox.height === 0 && !!fallbackHole && fallbackHole.solid === false &&
      fallbackHole.width > 40 && fallbackHole.height > 20,
    JSON.stringify({ row: hiddenRowBox.height, hole: fallbackHole }));
  check('the rail is scrolled until the panel holding it is on screen',
    typeBody.top > 0 && typeBody.bottom < window.innerHeight,
    JSON.stringify({ top: typeBody.top, bottom: typeBody.bottom, window: window.innerHeight }));
  check('and the hole is over that panel',
    !!fallbackHole && Math.abs(fallbackHole.top - (typeBody.top - 6)) < 24,
    JSON.stringify({ hole: fallbackHole, panel: typeBody.top }));
  tour.exit();
  await wait(40);

  // Escape leaves, in the capture phase, without stealing the key from the
  // menu bar's own Escape.
  press({ key: 'Escape' });
  await wait(80);
  check('Escape exits the tutorial', tour.status().running === false, JSON.stringify(tour.status()));
  check('and the card goes with it', document.getElementById('tour').hidden === true);

  // On first use, Skip folds Learn and saves that preference.
  tour.reset();
  await wait(50);
  check('Reset re-arms the intro, so it can be seen again',
    tour.progress().seen === false && tour.shouldIntro() === true,
    JSON.stringify(tour.progress()));
  tour.start(spec.lessons[0].id, 0);
  await wait(60);
  check('the first lesson after reset offers Skip',
    document.getElementById('tour-skip').hidden === false);
  tour.skip();
  await wait(80);
  check('Skip leaves the tutorial', tour.status().running === false, JSON.stringify(tour.status()));
  check('and folds the Learn station away with it',
    DS.state().openGroups.indexOf('learn') < 0, DS.state().openGroups.join(','));
  check('and the answer is remembered, so the intro never returns',
    tour.progress().seen === true && tour.shouldIntro() === false,
    JSON.stringify(tour.progress()));
  check('and Skip is gone once the tour has been met',
    document.getElementById('tour-skip').hidden === true);
  check('Take the Tour brings the station back',
    tour.open() === true && DS.state().openGroups.indexOf('learn') >= 0,
    DS.state().openGroups.join(','));
  await wait(60);
  check('and starts the first unfinished lesson',
    tour.status().running === true && tour.status().lesson === tour.nextUnfinished(),
    JSON.stringify(tour.status()));

  // Finishing a lesson records it, ticks the list and offers the next one.
  tour.start(spec.lessons[0].id, 0);
  await wait(60);
  for (let step = 0; step < spec.lessons[0].steps.length; step++) {
    tour.next();
    await wait(40);
  }
  check('finishing a lesson records it',
    tour.status().phase === 'complete' && tour.progress().done.indexOf(spec.lessons[0].id) >= 0,
    JSON.stringify(tour.progress()));
  check('the list ticks the finished lesson',
    !!document.querySelector('.tour-row[data-lesson="' + spec.lessons[0].id + '"].is-done'));
  check('and offers the lesson after it',
    /Next lesson/.test(document.getElementById('tour-next').textContent),
    document.getElementById('tour-next').textContent);
  check('the finished count reaches the panel note',
    /1 of \d+ done/.test(document.getElementById('note-learn').textContent),
    document.getElementById('note-learn').textContent);

  tour.exit();
  await wait(40);
  check('exiting leaves nothing running', tour.status().running === false);
  tour.reset();
  await wait(40);
  check('Reset clears the progress', tour.progress().done.length === 0,
    JSON.stringify(tour.progress()));
  check('and the note goes back to counting lessons',
    /lessons/.test(document.getElementById('note-learn').textContent),
    document.getElementById('note-learn').textContent);

  // Hiding is the permanent version of folding: no station, no jump chip, and
  // no intro. The Help menu can bring it back, which is the only way to undo it.
  tour.hide();
  await wait(50);
  check('hiding the tutorial removes the Learn station',
    document.getElementById('g-learn').hidden === true && tour.hidden() === true,
    JSON.stringify(tour.progress()));
  check('and removes its jump chip too',
    document.querySelector('#jump .jump-chip[data-target="learn"]').hidden === true);
  check('and a hidden tour never introduces itself again',
    tour.shouldIntro() === false, JSON.stringify(tour.progress()));
  tour.show();
  await wait(50);
  check('showing it brings the station and its chip back',
    document.getElementById('g-learn').hidden === false &&
    document.querySelector('#jump .jump-chip[data-target="learn"]').hidden === false,
    JSON.stringify(tour.progress()));
  tour.reset();
  await wait(50);

  // Finishing every lesson: the tour has done its job, so it folds the station
  // away, spends the intro for good and closes its own card - a finished
  // tutorial is not a panel left open for the rest of the app's life.
  spec.lessons.forEach(function (lesson) {
    tour.start(lesson.id, lesson.steps.length - 1);
    tour.next();
  });
  await wait(140);
  check('finishing every lesson records every lesson',
    tour.progress().done.length === spec.lessons.length,
    tour.progress().done.length + ' of ' + spec.lessons.length);
  check('the verdict card names the whole tour',
    /every lesson/.test(document.getElementById('tour-title').textContent),
    document.getElementById('tour-title').textContent);
  check('and the finished tour folds the Learn station away',
    DS.state().openGroups.indexOf('learn') < 0, DS.state().openGroups.join(','));
  check('and it is spent, so it never opens by itself again',
    tour.shouldIntro() === false, JSON.stringify(tour.progress()));
  await wait(3400);                 // the verdict card closes itself, no click
  check('and the card closes itself once it has been read',
    tour.status().running === false && document.getElementById('tour').hidden === true,
    JSON.stringify(tour.status()));
  tour.reset();
  await wait(50);

  /* ---- the command palette ---------------------------------------- */

  const palette = window.DitherPalette;
  check('the command palette is there', !!palette && typeof palette.open === 'function');
  if (palette) palette.open();
  await wait(60);
  check('the palette opens, with the field ready to type', palette.isOpen() === true &&
    document.activeElement === document.getElementById('cmdk-input'));
  check('an open modal marks the background workspace inert',
    document.querySelector('.workarea').hasAttribute('inert'));
  const names = palette.search('bayer');
  report.notes.palette = palette.diagnose('bayer');
  check('the palette finds an algorithm by name', names.length > 0 && /Bayer/.test(names[0]),
    names.slice(0, 3).join(', '));
  const rooms = palette.search('preset');
  check('the palette finds a station as well',
    rooms.some(function (name) { return /Open Presets/.test(name); }), rooms.slice(0, 3).join(', '));
  palette.close();
  await wait(40);
  check('and Escape-grade closing puts the window back', palette.isOpen() === false &&
    !document.querySelector('.workarea').hasAttribute('inert'));
  check('the palette did not scroll the window sideways',
    document.scrollingElement.scrollLeft === 0 && document.body.scrollLeft === 0,
    document.scrollingElement.scrollLeft + ' / ' + document.body.scrollLeft);

  /* ---- the spyglass, and the Help window --------------------------- */

  const sysmark = document.getElementById('sysmark');
  if (sysmark) sysmark.click();
  await wait(60);
  check('the title-bar spyglass opens the command palette',
    !!palette && palette.isOpen() === true);
  if (palette) palette.close();
  await wait(30);

  const help = window.DitherHelp;
  check('the Help window is there', !!help && typeof help.open === 'function');
  const shortcutsRouted = window.__shell && window.__shell.run('help-shortcuts');
  await wait(80);
  check('the Help menu opens the one Help window',
    shortcutsRouted === true && !!help && help.isOpen() && document.getElementById('help').hidden === false);
  check('the Help sidebar carries every page',
    document.querySelectorAll('#help-nav .help-navitem').length === 4 &&
      Array.prototype.some.call(document.querySelectorAll('#help-nav .help-navitem'),
        function (button) { return button.getAttribute('data-page') === 'guide'; }),
    document.querySelectorAll('#help-nav .help-navitem').length);
  const helpGithub = document.getElementById('help-github');
  check('the Help footer carries the author’s GitHub profile',
    !!helpGithub && helpGithub.getAttribute('href') === 'https://github.com/thijnperd' &&
      !!helpGithub.querySelector('.ui-glyph') && helpGithub.getBoundingClientRect().width > 20,
    helpGithub ? helpGithub.getAttribute('href') : null);
  check('Help opens on the keyboard reference',
    document.getElementById('help-title').textContent === 'Keyboard shortcuts',
    document.getElementById('help-title').textContent);
  check('the reference is built from rows and keycaps',
    document.querySelectorAll('#help-body .help-row').length > 10 &&
      document.querySelectorAll('#help-body .help-keys').length > 8,
    document.querySelectorAll('#help-body .help-row').length + ' rows');

  const helpSearch = document.getElementById('help-search');
  helpSearch.value = 'save';
  helpSearch.dispatchEvent(new Event('input', { bubbles: true }));
  await wait(40);
  check('search in Help finds a row on a page',
    /result/.test(document.getElementById('help-title').textContent) &&
      document.querySelectorAll('#help-body .help-row').length > 0,
    document.getElementById('help-title').textContent);
  helpSearch.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
  await wait(40);
  check('Escape closes Help and gives the window back',
    !!help && help.isOpen() === false && document.getElementById('help').hidden === true);

  if (window.__shell) window.__shell.run('help-about');
  await wait(100);
  check('About is a page in the same window',
    !!help && help.isOpen() && document.getElementById('help-title').textContent === 'About Dither Studio',
    document.getElementById('help-title').textContent);
  if (help) help.close();
  await wait(30);

  if (window.__shell) window.__shell.run('help-whats-new');
  await wait(180);
  check('What’s New is a page in the same window',
    !!help && help.isOpen() && document.getElementById('help-title').textContent === 'What’s new' &&
      document.querySelectorAll('#help-body .help-row-prose').length > 0,
    document.getElementById('help-title').textContent);
  if (help) help.close();
  await wait(30);

  /* ---- the built-in source picker --------------------------------- */

  const sampleSelect = document.getElementById('sample');
  const sampleTiles = document.querySelectorAll('#sample-strip .sample-tile');
  check('the Source panel offers a picker for the built-in sources',
    !!sampleSelect && sampleSelect.options.length === window.DitherSamples.length,
    sampleSelect ? sampleSelect.options.length : 0);
  check('and a thumbnail for each of them, with one current',
    sampleTiles.length === window.DitherSamples.length && !!document.querySelector('#sample-strip .sample-tile.is-on'),
    sampleTiles.length);
  sampleSelect.value = '0';
  sampleSelect.dispatchEvent(new Event('change'));

  /* ---- plugins: install from the pull path, gate a tool, add recipes ---- */

  const pluginApi = window.DitherPlugins;
  check('the plugin manager published its store', !!pluginApi && typeof pluginApi.install === 'function');
  const shapeBefore = DS.catalogues.GLITCHES.some(function (entry) { return entry.id === 'shapepress'; });
  check('a plugin effect is hidden until its package is installed', shapeBefore === false);

  const bundledCatalogue = pluginApi ? await pluginApi.refresh(true, true) : null;
  check('the app ships a fallback catalogue', !!bundledCatalogue &&
    bundledCatalogue.plugins.length >= 11, bundledCatalogue ? bundledCatalogue.plugins.length : 0);
  const inkPack = pluginApi ? await pluginApi.install('ink-extractor', true) : null;
  check('the GitHub pull path installs the Ink Extractor', !!inkPack && inkPack.id === 'ink-extractor', inkPack && inkPack.id);
  const shapePack = pluginApi ? await pluginApi.install('shape-press', true) : null;
  check('the GitHub pull path installs Glyphwright', !!shapePack && shapePack.id === 'shape-press', shapePack && shapePack.id);
  const chapbookPack = pluginApi ? await pluginApi.install('chapbook-press', true) : null;
  check('the GitHub pull path installs Chapbook Press', !!chapbookPack && chapbookPack.id === 'chapbook-press', chapbookPack && chapbookPack.id);
  check('installing Chapbook Press adds its five algorithms to the picker',
    document.getElementById('algorithm').options.length === window.DitherLib.ALGORITHMS.length &&
      !!document.querySelector('#algorithm optgroup[label="Chapbook"]'),
    document.getElementById('algorithm').options.length);
  const foundryPack = pluginApi ? await pluginApi.install('glyph-foundry', true) : null;
  check('the GitHub pull path installs Glyph Foundry', !!foundryPack && foundryPack.id === 'glyph-foundry', foundryPack && foundryPack.id);

  /* ---- the print, ink and motion tools ---------------------------- */

  const toolIds = ['plate-separator', 'proof-kit', 'recipe-shelf', 'ink-ration',
    'ink-check', 'chop', 'reel', 'foundry-setting'];
  const gatedTools = toolIds.filter(function (id) { return DS.openTool(id) !== false; });
  check('the eight new tools stay shut until their package is installed',
    gatedTools.length === 0, gatedTools.join(','));
  let toolPacks = 0;
  for (const toolId of toolIds) {
    const pack = pluginApi ? await pluginApi.install(toolId, true) : null;
    if (pack && pack.id === toolId) toolPacks += 1;
  }
  check('the GitHub pull path installs all eight tool packages',
    toolPacks === toolIds.length, toolPacks + '/' + toolIds.length);
  // Every window builds its own body from the live proof and palette, so each
  // one is opened and closed rather than assumed to work because a sibling did.
  const toolWindows = [
    ['plate-separator', 'DitherPlateSeparator'],
    ['proof-kit', 'DitherProofKit'],
    ['recipe-shelf', 'DitherRecipeShelf'],
    ['ink-ration', 'DitherInkRation'],
    ['ink-check', 'DitherInkCheck'],
    ['chop', 'DitherChop'],
    ['reel', 'DitherReel'],
    ['foundry-setting', 'DitherFoundrySetting'],
  ];
  // Foundry Setting turns Type mode on so the layout it edits is visible;
  // the smoke puts that back before the preset checks that follow.
  const textWasOn = DS.state().textMode;
  for (const pair of toolWindows) {
    const api = window[pair[1]];
    const called = DS.openTool(pair[0]);
    const openNow = !!(api && api.isOpen());
    const opened = called === true && openNow;
    if (pair[0] === 'plate-separator' && openNow) {
      check('shared tool dialogs label their heading and render the close glyph',
        !!document.getElementById('tool-dialog-title') &&
          !!document.querySelector('#tool-dialog .modal-close .ui-glyph'));
    }
    // The caption has to name the size the encoder writes, not the full-size
    // frame the preview draws from, or a half-width GIF claims to be full size.
    // Read it while the window is still open; closing takes the body away.
    if (pair[0] === 'reel' && openNow) {
      const previewCanvas = document.querySelector('#reel-preview');
      const figure = previewCanvas && previewCanvas.parentElement;
      const captionText = (figure && figure.querySelector('figcaption') ?
        figure.querySelector('figcaption').textContent : '') || '';
      const source = DS.sourceImage();
      const expectedWidth = Math.max(16, Math.round(source.width / 2));
      const expectedHeight = Math.max(1, Math.round(source.height * (expectedWidth / source.width)));
      const expected = expectedWidth + '×' + expectedHeight;
      check('the Reel caption names the size the GIF exports',
        captionText.indexOf(expected) === 0, JSON.stringify({ caption: captionText, expected: expected }));
    }
    if (api && openNow) api.close();
    const closed = !!(api && !api.isOpen());
    check('the ' + pair[0] + ' window opens and closes', opened && closed,
      JSON.stringify({ opened: opened, open: openNow, closed: closed }));
    await wait(60);
  }
  if (!textWasOn) DS.setTextMode(false);

  /* ---- the rune recipe and the preset type block ------------------ */

  // Half the look is worse than none: without Neo Glow the restore must refuse
  // and name the missing plugin instead of applying the dither and the type
  // block over a bloom that will never arrive.
  const beforeHalfRestore = DS.state().algorithm;
  const halfRestore = DS.restoreRuneLook();
  check('the rune restore refuses without Neo Glow, names it, and changes nothing',
    !!halfRestore && halfRestore.ok === false && /Neo Glow/.test(halfRestore.pluginName || '') &&
      DS.state().algorithm === beforeHalfRestore,
    JSON.stringify({ result: halfRestore, algorithm: DS.state().algorithm }));

  // The recipe's light half is Neo Glow's vellum-amber mode, and Neo Glow is a
  // plugin like the others: a fresh profile has to install it for the bloom to
  // reach the stack, exactly as a user would.
  const neoPack = pluginApi ? await pluginApi.install('neo-glow', true) : null;
  check('the GitHub pull path installs Neo Glow for the rune recipe',
    !!neoPack && neoPack.id === 'neo-glow', neoPack && neoPack.id);

  const runeRecipe = DS.catalogues.PRESETS.filter(function (entry) { return entry.id === 'noctua-eclipse-scripture-foundry'; })[0];
  check('the rune recipe ships in the box, with its Foundry set',
    !!runeRecipe && !!runeRecipe.text && runeRecipe.text.on === true && runeRecipe.text.ramp === 'script-dense',
    runeRecipe ? runeRecipe.text.ramp : null);
  const restored = DS.restoreRuneLook();
  await wait(200);
  check('the one-click restore turns Type mode on with the Foundry set',
    !!restored && restored.ok === true && DS.state().textMode === true && DS.state().textRamp === 'script-dense',
    JSON.stringify({ ok: restored && restored.ok, mode: DS.state().textMode, ramp: DS.state().textRamp }));
  check('the restore also applies the light half of the recipe',
    window.__dither.stats().glitches.indexOf('neoglow:58:medieval') >= 0,
    window.__dither.stats().glitches.join(','));

  // A version 1 file has no type block: it must load exactly as it always did,
  // leaving Type mode where the user left it.
  window.__dither.importPresetText(JSON.stringify({
    app: 'dither-studio', version: 1,
    settings: { algorithm: 'bayer8', palette: 'c64', pixelSize: 3 },
  }));
  await wait(200);
  check('a version 1 preset still loads and leaves Type mode as it was',
    DS.state().algorithm === 'bayer8' && DS.state().textMode === true && DS.state().textRamp === 'script-dense',
    DS.state().algorithm + '/' + DS.state().textMode + '/' + DS.state().textRamp);

  // Version 2 carries the type block beside the settings.
  window.__dither.importPresetText(JSON.stringify({
    app: 'dither-studio', version: 2,
    settings: { algorithm: 'atkinson', palette: 'bw', pixelSize: 1 },
    text: { on: true, ramp: 'script', size: 12, font: 'mono', ink: '#c0ffee', distribution: 'dither', junk: 'dropped' },
  }));
  await wait(200);
  check('a version 2 preset carries Type mode with its settings',
    DS.state().algorithm === 'atkinson' && DS.state().textMode === true && DS.state().textRamp === 'script',
    DS.state().algorithm + '/' + DS.state().textMode + '/' + DS.state().textRamp);
  const exportedPreset = window.__dither.presetPayload();
  check('the exported file is schema 2 and round-trips the type block',
    exportedPreset.version === 2 && exportedPreset.text && exportedPreset.text.on === true &&
      exportedPreset.text.ramp === 'script' && exportedPreset.text.ink === '#c0ffee',
    JSON.stringify(exportedPreset.text));
  window.__dither.setText(false);
  await wait(120);

  const presetBefore = DS.catalogues.PRESETS.length;
  const nikoPack = pluginApi ? await pluginApi.install('nikos-glitch', true) : null;
  const presetAfter = DS.catalogues.PRESETS.length;
  check('a preset pack adds recipes to the catalogue',
    !!nikoPack && presetAfter > presetBefore &&
      DS.catalogues.PRESETS.some(function (entry) { return entry.id === 'niko-neon-bloom'; }),
    presetBefore + ' -> ' + presetAfter);
  const shapeNames = Array.prototype.slice.call(document.getElementById('effect-add').options)
    .map(function (option) { return option.textContent; });
  check('installing Glyphwright adds its effect to the picker',
    shapeNames.indexOf('Glyphwright') >= 0);
  const shapeSorted = shapeNames.slice(1).slice().sort(function (a, b) { return a.localeCompare(b); });
  check('Glyphwright is in the alphabetical effect list',
    shapeNames.indexOf('Glyphwright') >= 0 &&
      JSON.stringify(shapeNames.slice(1)) === JSON.stringify(shapeSorted));

  const beforeShape = window.__dither.canvasHash();
  window.__dither.addEffect('shapepress');
  await wait(180);
  const afterShape = window.__dither.canvasHash();
  check('Glyphwright draws a different proof', afterShape !== beforeShape, beforeShape + ' -> ' + afterShape);
  check('the shape effect carries its four modes',
    !!document.querySelector('#effect-list .stack-row[data-effect="shapepress"] .stack-mode'));
  window.__dither.removeEffect('shapepress');
  await wait(120);

  const extracted = window.__dither.extractPalette(8, 'cins');
  check('Ink Extractor reads a palette from the open image',
    !!extracted && extracted.length >= 2 && extracted.every(function (c) {
      return c.length === 3 && c.every(function (v) { return v >= 0 && v <= 255; });
    }), extracted ? extracted.length + ' inks' : null);
  const openedInk = window.__dither.inkExtractorOpen();
  await wait(80);
  check('Ink Extractor opens its dialog', openedInk === true && window.DitherInkExtractor.isOpen());
  window.DitherInkExtractor.close();

  DS.command('file-plugin-manager');
  await wait(300);
  const managerRows = document.querySelectorAll('#plugin-list .plugin-row');
  check('the Plugin Manager lists the catalogue',
    window.DitherPlugins.isOpen() && managerRows.length >= 24,
    managerRows.length);
  check('the Plugin Manager is split into two sections',
    document.querySelectorAll('#plugin-list .plugin-section').length === 2,
    document.querySelectorAll('#plugin-list .plugin-section').length);
  check('every plugin row states its package size',
    Array.prototype.every.call(managerRows, function (row) {
      return Number(row.dataset.bytes) > 0;
    }));
  window.DitherPlugins.close();

  /* ---- no-dither passthrough & layers object detection ------------ */

  DS.command('press-algorithm', 'none');
  await window.__dither.whenRendered();
  check('the no-dither algorithm runs as original image passthrough',
    DS.state().algorithm === 'none' && window.__dither.stats().colors > 32,
    window.__dither.stats().colors + ' colors');
  DS.command('press-algorithm', 'floyd-steinberg');
  await wait(100);

  DS.command('window-panel-open', 'layers');
  await wait(100);
  const detectedObjects = window.__dither.detectObjects();
  await wait(160);
  const ls = window.__dither.layersState();
  check('Detect objects enables Layers mode and finds objects in the painting',
    ls.enabled === true && detectedObjects.length >= 1 && ls.count >= 2,
    detectedObjects.length + ' objects, ' + ls.count + ' layers');
  const hashObj1 = window.__dither.canvasHash();
  DS.command('press-algorithm', 'bayer8');
  DS.command('press-palette', 'gameboy');
  await wait(160);
  const hashObj2 = window.__dither.canvasHash();
  check('editing an object layer updates only that object with its own algorithm and palette',
    hashObj1 !== hashObj2 && window.__dither.layersState().items[0].algorithm === 'none',
    window.__dither.layersState().items.map(function (l) { return l.name + ':' + l.algorithm; }).join(' | '));
  window.__dither.fillMaskAll();
  await wait(120);
  const hashFilled = window.__dither.canvasHash();
  check('Fill mask fills the active object mask across the frame', hashFilled !== hashObj2);
  window.__dither.clearMask();
  const hashCleared = window.__dither.canvasHash();
  DS.command('edit-undo');
  check('undo restores the filled mask', hashCleared !== hashFilled && window.__dither.canvasHash() === hashFilled);
  DS.command('edit-redo');
  check('redo clears the mask again', window.__dither.canvasHash() === hashCleared);
  DS.command('edit-undo');
  window.__dither.selectLayer('post');
  window.__dither.addEffect('scanlines');
  await wait(140);
  const hashPostFx = window.__dither.canvasHash();
  check('Full-image post-mask effects run over the composited image after all masks',
    hashPostFx !== hashFilled && window.__dither.layersState().post.effects.indexOf('scanlines') >= 0,
    window.__dither.layersState().post.effects.join(','));
  window.__dither.removeEffect('scanlines');
  window.__dither.clearObjectLayers();
  window.__dither.enableLayers(false);
  DS.command('press-algorithm', 'floyd-steinberg');
  await wait(100);
  check('turning Layers mode off returns cleanly to single-layer press',
    window.__dither.layersState().enabled === false && DS.state().algorithm === 'floyd-steinberg');

  /* ---- the animation timeline ------------------------------------- */

  const animationStarted = window.__dither.animationStart();
  await wait(100);
  check('Animate the still opens the timeline', animationStarted === true &&
    window.__dither.animationStats().active === true &&
    document.getElementById('animation-panel').hidden === false);
  const anim = window.__dither.animationStats();
  check('the timeline starts with one track and a frame count',
    anim.tracks.length >= 1 && anim.total === anim.duration * anim.fps, anim.total);
  window.__dither.animationTick(0);
  const firstFrame = window.__dither.canvasHash();
  window.__dither.animationTick(anim.total - 1);
  const lastFrame = window.__dither.canvasHash();
  check('moving the playhead re-renders the proof', firstFrame !== lastFrame, firstFrame + ' -> ' + lastFrame);
  check('the timeline transport is under the proof', document.getElementById('animation-transport').hidden === false);
  check('the animation role is reported to the menu state',
    !!DS.state().animation && DS.state().animation.frame === anim.total - 1);
  window.__dither.animationStop();
  await wait(120);
  check('closing the animation returns the still',
    window.__dither.animationStats().active === false && document.getElementById('animation-panel').hidden === true);

  report.notes.plugins = window.__dither.pluginsInstalled().map(function (pkg) { return pkg.id; });
  report.notes.animation = window.__dither.animationStats();

  /* ---- the dock column holds its width ---------------------------- */

  // Measure the rendered rows, including the navigation above the scroll area.
  const dockEl = document.querySelector('.dock');
  const dockBox = dockEl ? dockEl.getBoundingClientRect() : null;
  const past = [];
  if (dockBox) {
    const rows = dockEl.querySelectorAll('.dock-head, .dock-tabs, .dock-body, .rail-scroll, .dock-hint, .group-body');
    rows.forEach(function (el) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.right > dockBox.right + 1) past.push((el.className || el.id).split(' ')[0]);
    });
  }
  check('nothing in the dock is laid out past its own column',
    !!dockBox && past.length === 0, past.slice(0, 4).join(', '));

  const strip = document.getElementById('jump');
  const findBtn = document.getElementById('dock-find');
  check('every panel tab and the find button fit inside the dock',
    !!strip && !!findBtn && !!dockBox &&
      strip.scrollWidth <= strip.clientWidth + 1 &&
      Array.from(strip.children).every(function (tab) {
        return tab.hidden || (tab.clientWidth > 0 && tab.scrollWidth <= tab.clientWidth + 1);
      }) &&
      findBtn.getBoundingClientRect().right <= window.innerWidth + 1 &&
      findBtn.getBoundingClientRect().left >= dockBox.left - 1,
    strip && findBtn ? strip.scrollWidth + 'px in ' + strip.clientWidth + 'px' : null);
  findBtn.click();
  await wait(120);
  check('the dock find button opens the command palette',
    !!window.DitherPalette && window.DitherPalette.isOpen());
  if (window.DitherPalette) window.DitherPalette.close();

  await wait(240);
  check('choosing one loads exactly that painting',
    DS.state().name === window.DitherSamples[0].name, DS.state().name);

  /* ---- the caption and the status line follow the app -------------- */

  const beforeStep = DS.state().name;
  DS.command('file-demo');
  for (let i = 0; i < 100 && DS.state().name === beforeStep; i++) await wait(25);
  await window.__dither.whenRendered();
  const after = window.DS.state();
  report.notes.state = after;
  check('the built-in samples travel with the app and one of them is loaded',
    !!window.DitherSamples && window.DitherSamples.length >= 3
      && window.DitherSamples.some(function (sample) { return sample.name === beforeStep; }),
    (window.DitherSamples ? window.DitherSamples.length : 0) + ' samples, loaded: ' + beforeStep);
  check('the Source panel steps to the next built-in source', after.name !== beforeStep,
    beforeStep + ' -> ' + after.name);
  check('the status line reports what was made', /Ready|Exported|Saved/.test(after.status), after.status);
  check('the proof has real pixels', after.width > 100 && after.height > 100, after.width + 'x' + after.height);

  // The drawn demo scene is gone, so the control's whole cycle is the table in
  // samples.js: nothing in it is a scene, and stepping its length comes back
  // round to the source the app opened on.
  check('every built-in source is one of the samples, not a drawn scene',
    window.DitherSamples.every(function (sample) { return !/scene/i.test(sample.name); }),
    window.DitherSamples.map(function (sample) { return sample.name; }).join(', '));
  for (let i = 0; i < window.DitherSamples.length; i++) {
    DS.command('file-demo');
    await wait(150);
  }
  const cycled = DS.state().name;
  check('and stepping the whole table comes round to where it started',
    cycled === after.name, after.name + ' -> ' + cycled);

  report.ok = report.failures.length === 0;
  return report;
}());
