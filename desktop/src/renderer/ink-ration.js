/* ink-ration.js - reduce a palette to fewer inks (Ink Ration plugin).
 *
 * Ink Extractor makes a palette from a photo and Ink Atlas edits one; this is
 * the tool for the screen printer's question in between: "what does this 27-ink
 * Lospec list look like on four screens?" The reduction keeps the darkest and
 * lightest inks and then the colours furthest from everything chosen, so it
 * never invents an ink the palette did not have.
 *
 * Exposes: window.DitherInkRation - { open, close, isOpen }.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  const Dialog = global.DitherToolDialog;
  if (!Core || !Dialog) return;

  function swatchRow(colors, labelFor) {
    const strip = document.createElement('div');
    strip.className = 'tool-swatches';
    colors.forEach(function (color) {
      const chip = document.createElement('span');
      chip.className = 'tool-swatch';
      chip.style.background = 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
      chip.title = labelFor ? labelFor(color) : Core.rgbToHex(color);
      strip.appendChild(chip);
    });
    return strip;
  }

  // The proof at no more than 400px on its long side. Coverage is a share, not
  // a pixel count, so a sample answers it without walking a 1600px proof.
  function sampleProof(proof, maxSide) {
    const scale = Math.min(1, maxSide / Math.max(proof.width, proof.height));
    const width = Math.max(1, Math.round(proof.width * scale));
    const height = Math.max(1, Math.round(proof.height * scale));
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      const sy = Math.min(proof.height - 1, Math.floor(y / scale));
      for (let x = 0; x < width; x++) {
        const sx = Math.min(proof.width - 1, Math.floor(x / scale));
        const from = (sy * proof.width + sx) * 4;
        const to = (y * width + x) * 4;
        data[to] = proof.data[from];
        data[to + 1] = proof.data[from + 1];
        data[to + 2] = proof.data[from + 2];
        data[to + 3] = proof.data[from + 3];
      }
    }
    return { data: data, width: width, height: height };
  }

  // The share of the proof each original ink carries, measured once. Reduction
  // is then just a re-grouping of those counts, so dragging the target does not
  // re-read every pixel.
  function originalCoverage(palette) {
    const app = global.DS;
    if (!app || typeof app.proofImage !== 'function') return null;
    const proof = app.proofImage();
    if (!proof) return null;
    const sample = sampleProof(proof, 400);
    let result;
    try {
      result = Core.separatePlates(sample.data, sample.width, sample.height, palette.colors);
    } catch (err) {
      return null;
    }
    const total = result.total || 0;
    if (!total) return null;
    return result.plates.map(function (plate) { return { color: plate.color, share: plate.count / total }; });
  }

  function sharesFor(reduced, base) {
    if (!base) return null;
    const shares = reduced.map(function () { return 0; });
    base.forEach(function (plate) {
      const ink = Core.nearestInk(plate.color[0], plate.color[1], plate.color[2], reduced);
      shares[ink] += plate.share;
    });
    return shares;
  }

  function open() {
    const app = global.DS;
    if (!app || typeof app.currentPalette !== 'function') return false;
    let palette = app.currentPalette();
    if (!palette || !Array.isArray(palette.colors) || palette.colors.length < 2) {
      Dialog.open({
        id: 'ink-ration',
        kicker: 'Plugins · Ink Ration',
        title: 'Ink Ration',
        note: 'Open a proof on a palette with at least two inks, then ration it down to the number of screens you have.',
        actions: [],
      });
      return true;
    }

    const original = palette.colors.map(function (color) { return color.slice(); });
    const base = originalCoverage(palette);
    const top = Math.min(32, original.length);
    let reduced = [];

    Dialog.open({
      id: 'ink-ration',
      kicker: 'Plugins · Ink Ration',
      title: 'Ink Ration',
      note: 'Reduce the palette in the press to the number of inks you can actually print, without inventing a colour. Coverage is the share of the proof each reduced ink would carry.',
      build: function (body, handle) {
        const heading = Dialog.note(palette.name + ' · ' + original.length + ' inks' +
          (base ? '' : ' · coverage needs a proof'));
        heading.className = 'tool-status';
        body.appendChild(heading);

        const originalBlock = document.createElement('div');
        originalBlock.appendChild(Dialog.note('The palette in the press'));
        originalBlock.appendChild(swatchRow(original));
        const originalHex = document.createElement('div');
        originalHex.className = 'tool-status';
        originalHex.textContent = original.map(function (color) { return Core.rgbToHex(color); }).join(' ');
        originalBlock.appendChild(originalHex);
        body.appendChild(originalBlock);

        const targetRow = document.createElement('label');
        targetRow.className = 'field';
        const targetLabel = document.createElement('span');
        targetLabel.textContent = 'Inks to keep';
        const target = document.createElement('input');
        target.type = 'range';
        target.min = '2';
        target.max = String(top);
        target.step = '1';
        target.value = String(Math.min(top, 8));
        const targetOut = document.createElement('output');
        targetOut.textContent = target.value;
        targetRow.appendChild(targetLabel);
        targetRow.appendChild(target);
        targetRow.appendChild(targetOut);
        body.appendChild(targetRow);

        const resultBlock = document.createElement('div');
        resultBlock.appendChild(Dialog.note('The ration'));
        const resultGrid = document.createElement('div');
        resultGrid.className = 'tool-grid tool-grid--two';
        resultBlock.appendChild(resultGrid);
        body.appendChild(resultBlock);

        function draw() {
          reduced = Core.reducePalette(original, Number(target.value));
          targetOut.textContent = String(reduced.length);
          resultGrid.textContent = '';
          const shares = sharesFor(reduced, base);
          reduced.forEach(function (color, index) {
            const figure = document.createElement('figure');
            figure.className = 'tool-figure';
            const chip = document.createElement('span');
            chip.className = 'tool-swatch';
            chip.style.background = 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
            const caption = document.createElement('figcaption');
            caption.textContent = Core.rgbToHex(color) +
              (shares ? ' · ' + Math.round(shares[index] * 100) + '%' : '');
            figure.appendChild(chip);
            figure.appendChild(caption);
            resultGrid.appendChild(figure);
          });
          handle.setStatus(reduced.length + ' of ' + original.length + ' inks' +
            (shares ? ' · coverage from the current proof' : ''));
        }

        target.addEventListener('input', draw);
        draw();
      },
      actions: [{
        label: 'Use these inks',
        primary: true,
        onClick: function (handle) {
          if (!reduced.length) return;
          const name = palette.name.replace(/\s*·\s*ration\s*\d+$/i, '') + ' · ration ' + reduced.length;
          const result = app.addPalette(name, reduced.map(function (color) { return color.slice(); }));
          if (result && result.ok === false) {
            handle.setStatus(result.error || 'That palette could not be saved');
            return;
          }
          handle.setStatus('Palette saved and selected: ' + name);
        },
      }],
    });
    return true;
  }

  function close() {
    if (Dialog.isOpenFor('ink-ration')) Dialog.close();
  }

  function isOpen() { return Dialog.isOpenFor('ink-ration'); }

  global.DitherInkRation = { open: open, close: close, isOpen: isOpen };
}(typeof window !== 'undefined' ? window : globalThis));
