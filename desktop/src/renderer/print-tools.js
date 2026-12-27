/* Two read-only print tools. Only the built-in renderer touches pixels.
 * A package can name a capability, never supply a renderer or a file path. */
(function (global) {
  'use strict';
  const Core = global.DitherCore;
  const Dialog = global.DitherToolDialog;
  const app = global.DS;
  const trap = { mode: 'spread', radius: 1, view: 'Changes' };
  const sheet = { axis: 'brightness', step: 0.1 };

  function element(tag, className) {
    const node = document.createElement(tag);
    node.className = className;
    return node;
  }

  function choice(parent, label, options, value, change) {
    const select = document.createElement('select');
    options.forEach(([id, name]) => select.add(new Option(name, id)));
    select.value = String(value);
    select.addEventListener('change', () => change(select.value));
    parent.appendChild(Dialog.field(label, select));
    return select;
  }

  function showPreview(host, canvas, label) {
    canvas.setAttribute('role', 'img');
    canvas.setAttribute('aria-label', label);
    host.replaceChildren(canvas);
  }

  // Zoom is display-only. The export always reads the original canvas.
  function inspectAction() {
    return {
      label: 'Actual pixels',
      onClick(handle, button) {
        const preview = handle.body.querySelector('.print-preview');
        if (!preview) return;
        const full = preview.classList.toggle('is-full');
        button.textContent = full ? 'Fit preview' : 'Actual pixels';
        preview.tabIndex = full ? 0 : -1;
        if (full) {
          preview.scrollLeft = (preview.scrollWidth - preview.clientWidth) / 2;
          preview.scrollTop = (preview.scrollHeight - preview.clientHeight) / 2;
          preview.focus();
        }
      },
    };
  }

  function openTrap() {
    const palette = app.currentPalette();
    const proof = app.proofImage();
    const index = proof && palette && Core.indexProof(proof, palette.colors);
    const inks = index ? palette.colors.map((rgb, i) => [i, Core.rgbToHex(rgb)])
      .filter(([i]) => index.counts[i]) : [];
    let positive, filename;
    Dialog.open({
      id: 'ink-trap', title: 'Ink Trap', kicker: 'Print & paper', size: 'wide',
      note: 'Spread adds overlap under the adjacent ink. Choke removes the edge of the printing ink. Only exact, opaque palette matches print.',
      actions: inks.length < 2 ? [] : [inspectAction(), { label: 'Save positive PNG', primary: true, disabled: true,
        onClick: handle => handle.saveCanvas(positive, filename) }],
      build(body, handle) {
        if (inks.length < 2) {
          body.appendChild(Dialog.empty('Use a flat proof with at least two opaque palette inks. Turn off glow or tone mapping and try again.'));
          return;
        }
        const controls = element('div', 'print-controls');
        const preview = element('div', 'print-preview');
        preview.setAttribute('role', 'region');
        preview.setAttribute('aria-label', 'Print preview');
        const readout = Dialog.note('');
        body.append(controls, preview, readout);
        const samePalette = trap.palette === palette.id;
        const first = samePalette && index.counts[trap.first] ? trap.first : inks[0][0];
        const second = samePalette && index.counts[trap.second] && trap.second !== first
          ? trap.second : inks.find(([i]) => i !== first)[0];
        Object.assign(trap, { palette: palette.id, first, second });
        const plate = choice(controls, 'Printing ink', inks, first, value => {
          if (+value === trap.second) {
            trap.second = trap.first;
            neighbor.value = String(trap.second);
          }
          trap.first = +value;
          update();
        });
        const neighbor = choice(controls, 'Adjacent ink', inks, second, value => {
          if (+value === trap.first) {
            trap.first = trap.second;
            plate.value = String(trap.first);
          }
          trap.second = +value;
          update();
        });
        choice(controls, 'Edge', [['spread', 'Spread'], ['choke', 'Choke']], trap.mode,
          value => { trap.mode = value; update(); });
        choice(controls, 'Width', Array.from({ length: 9 }, (_, i) => [i, i + ' px']), trap.radius,
          value => { trap.radius = +value; update(); });
        const views = ['Changes', 'Positive', 'Original'];
        choice(controls, 'Preview', views.map(v => [v, v]), trap.view, value => { trap.view = value; paint(); });
        let result;
        function paint() {
          let canvas = positive;
          if (trap.view === 'Original') canvas = Dialog.canvasFor(proof);
          if (trap.view === 'Changes') {
            const data = proof.data.slice();
            const color = trap.mode === 'spread' ? [0, 172, 247, 255] : [246, 78, 42, 255];
            for (let i = 0; i < result.distance.length; i++) {
              if (result.distance[i]) data.set(color, i * 4);
            }
            canvas = Dialog.canvasFor({ data, width: proof.width, height: proof.height });
          }
          showPreview(preview, canvas, trap.view + ' · ' + result.changed + ' px changed');
          readout.textContent = (trap.view === 'Changes'
            ? (trap.mode === 'spread' ? 'Blue marks added pixels. ' : 'Orange marks removed pixels. ')
            : '') + 'The saved positive prints black on white at ' + proof.width + ' × ' + proof.height + ' px.';
        }
        function update() {
          result = Core.trapPlate(index, trap.first, trap.second, trap.mode, trap.radius);
          positive = Dialog.canvasFor(result);
          filename = 'plate-' + Core.rgbToHex(palette.colors[trap.first]).slice(1) + '-' + trap.mode + '-' + trap.radius + 'px.png';
          paint();
          handle.setActionDisabled(1, !result.count);
          handle.setStatus(!result.count ? 'Empty plate · reduce the choke' :
            result.changed.toLocaleString() + ' px changed · ' + (100 * result.count / index.pixels.length).toFixed(2) + '% coverage');
        }
        update();
      },
    });
    return true;
  }

  // Sample once before rendering. Every cell starts from identical pixels.
  function sample(image, limit) {
    const scale = Math.min(1, limit / Math.max(image.width, image.height));
    if (scale === 1) return image;
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = element('canvas', '');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d');
    context.drawImage(Dialog.canvasFor(image), 0, 0, width, height);
    return context.getImageData(0, 0, width, height);
  }

  function openSheet() {
    const source = app.sourceImage();
    const settings = app.currentSettings();
    const palette = app.currentPalette();
    const algorithms = app.catalogues.ALGORITHMS;
    const choices = algorithms.map(a => [a.id, a.name]);
    if (!sheet.rows || sheet.base !== settings.algorithm ||
        sheet.rows.some(id => !algorithms.some(a => a.id === id))) {
      sheet.base = settings.algorithm;
      sheet.rows = [...new Set([sheet.base, 'bayer8', 'atkinson', 'blue-noise-mask'])].slice(0, 3);
    }
    let generation = 0;
    let output;
    Dialog.open({
      id: 'contact-sheet', title: 'Contact Sheet', kicker: 'Print & paper', size: 'wide',
      note: 'Compare the active recipe on a source sample up to 600 px across its longest side. Each row uses one screen. Layers and type are excluded.',
      actions: !source ? [] : [inspectAction(), { label: 'Save sheet PNG', primary: true, disabled: true,
        onClick: handle => handle.saveCanvas(output, 'contact-' + sheet.axis + '-' + settings.seed + '.png') }],
      onClose() { generation++; },
      build(body, handle) {
        if (!source) {
          body.appendChild(Dialog.empty('Open a still image to compare screens.'));
          return;
        }
        const image = sample(source, 600);
        const controls = element('div', 'print-controls print-controls--sheet');
        const preview = element('div', 'print-preview');
        preview.setAttribute('role', 'region');
        preview.setAttribute('aria-label', 'Print preview');
        body.append(controls, preview);
        sheet.rows.forEach((id, i) => choice(controls, 'Row ' + (i + 1), choices, id,
          value => { sheet.rows[i] = value; update(); }));
        choice(controls, 'Columns', [['brightness', 'Brightness'], ['contrast', 'Contrast'], ['gamma', 'Gamma']],
          sheet.axis, value => { sheet.axis = value; update(); });
        choice(controls, 'Step', [0.05, 0.1, 0.2].map(n => [n, n.toFixed(2)]), sheet.step,
          value => { sheet.step = +value; update(); });

        async function update() {
          const ticket = ++generation;
          handle.setActionDisabled(1, true);
          handle.setStatus('Preparing sheet…');
          preview.replaceChildren();
          const values = Core.toneBracket(settings, sheet.axis, sheet.step);
          const w = Math.max(320, image.width);
          const h = image.height + 52;
          const page = element('canvas', '');
          page.width = 3 * (w + 20) + 20;
          page.height = 3 * h + 86;
          const ctx = page.getContext('2d');
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, 0, page.width, page.height);
          ctx.fillStyle = '#161616';
          ctx.font = 'bold 24px sans-serif';
          ctx.fillText('Dither Studio  /  ' + palette.name + '  /  seed ' + settings.seed +
            '  /  ' + image.width + ' × ' + image.height + ' px', 20, 40, page.width - 40);
          ctx.font = '18px monospace';
          try {
            for (let i = 0; i < 9; i++) {
              // Yield between cells. A changed control or closed tool cancels
              // the current sheet before it can replace the next preview.
              await new Promise(resolve => requestAnimationFrame(resolve));
              if (ticket !== generation) return;
              const row = Math.floor(i / 3), col = i % 3;
              const algorithm = sheet.rows[row];
              const adjustments = { ...settings.adjustments, [sheet.axis]: values[col] };
              const result = app.renderFrame({ ...settings, algorithm, adjustments }, image);
              const x = 20 + col * (w + 20), y = 66 + row * h;
              ctx.drawImage(Dialog.canvasFor(result), x + Math.floor((w - image.width) / 2), y);
              const name = algorithms.find(a => a.id === algorithm).name;
              ctx.fillText(name + ' · ' + sheet.axis + ' ' + values[col].toFixed(2), x, y + image.height + 26, w);
              handle.setStatus('Rendering ' + (i + 1) + ' of 9');
            }
            output = page;
            showPreview(preview, page, 'Nine labelled proofs by ' + sheet.axis + ' and screen');
            handle.setStatus(page.width + ' × ' + page.height + ' px · ' + values.map(n => n.toFixed(2)).join(' / '));
            handle.setActionDisabled(1, false);
          } catch (error) {
            handle.setStatus('Could not render this sheet. Try another screen.');
          }
        }
        update();
      },
    });
    return true;
  }

  function tool(id, open) {
    const isOpen = () => Dialog.isOpenFor(id);
    return {
      open: () => global.DitherPlugins.has(id) && open(),
      isOpen,
      close: () => { if (isOpen()) Dialog.close(); },
    };
  }

  global.DitherInkTrap = tool('ink-trap', openTrap);
  global.DitherContactSheet = tool('contact-sheet', openSheet);
}(window));
