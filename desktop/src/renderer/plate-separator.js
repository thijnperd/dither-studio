/* plate-separator.js - one positive per ink (Plate Separator plugin).
 *
 * A screen printer needs a separate black-on-white positive for every ink in
 * the proof, and the coverage of each before burning a screen. Core owns the
 * separation (nearest ink per pixel); this window owns the preview, the sheet
 * with its labels, and the saves.
 *
 * Exposes: window.DitherPlateSeparator - { open, close, isOpen }.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  const Dialog = global.DitherToolDialog;
  if (!Core || !Dialog) return;

  const SHEET_MAX = 1600;
  const SHEET_GAP = 18;
  const LABEL_HEIGHT = 30;

  function hex(color) {
    return Core.rgbToHex(color);
  }

  function coverage(plate) {
    return (plate.coverage * 100).toFixed(1) + '%';
  }

  // The same RGBA mask as a small canvas: a proof can be 1600px wide and eight
  // full-size thumbnails would cost more memory than the preview is worth.
  function thumb(image, maxWidth) {
    const full = Dialog.canvasFor(image);
    const scale = Math.min(1, maxWidth / image.width);
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(image.width * scale));
    out.height = Math.max(1, Math.round(image.height * scale));
    const context = out.getContext('2d');
    context.imageSmoothingEnabled = false;
    context.drawImage(full, 0, 0, out.width, out.height);
    return out;
  }

  function buildPreview(body, proof, palette, result) {
    if (!result || !result.plates.length) {
      body.appendChild(Dialog.note('Open an image first, then separate its plates.'));
      return;
    }

    const intro = Dialog.note(
      palette.name + ' · ' + result.plates.length + ' inks · ' + proof.width + ' × ' + proof.height + ' px'
    );
    intro.className = 'tool-status';
    body.appendChild(intro);

    const plates = document.createElement('div');
    plates.className = 'tool-plates';
    result.plates.forEach(function (plate) {
      const figure = document.createElement('figure');
      figure.className = 'tool-plate';
      const canvas = thumb(
        { data: plate.mask, width: proof.width, height: proof.height },
        220
      );
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Positive for ' + hex(plate.color));
      figure.appendChild(canvas);

      const caption = document.createElement('figcaption');
      const chip = document.createElement('span');
      chip.className = 'tool-swatch';
      chip.style.display = 'inline-block';
      chip.style.verticalAlign = 'middle';
      chip.style.background = 'rgb(' + plate.color.join(',') + ')';
      chip.title = hex(plate.color);
      caption.appendChild(chip);
      caption.appendChild(document.createTextNode(' ' + hex(plate.color) + ' · ' + coverage(plate)));
      figure.appendChild(caption);
      plates.appendChild(figure);
    });
    body.appendChild(plates);

    const hint = Dialog.note(
      'Each positive is black where its ink prints and white everywhere else. '
      + '"Save positives" opens one save dialog per plate.'
    );
    hint.className = 'tool-status';
    body.appendChild(hint);
  }

  // One labelled sheet for a client or a notebook: every positive on a white
  // page, its hex and its coverage under it, capped so the file stays usable.
  function composeSheet(proof, plates) {
    const count = plates.length;
    const columns = Math.max(1, Math.min(4, Math.ceil(Math.sqrt(count))));
    const rows = Math.ceil(count / columns);
    const cellWidth = Math.min(
      proof.width,
      Math.max(80, Math.floor((SHEET_MAX - SHEET_GAP * (columns - 1)) / columns))
    );
    const scale = cellWidth / proof.width;
    const cellHeight = Math.max(1, Math.round(proof.height * scale));
    const sheet = document.createElement('canvas');
    sheet.width = columns * cellWidth + (columns - 1) * SHEET_GAP;
    sheet.height = rows * (cellHeight + LABEL_HEIGHT) + (rows - 1) * SHEET_GAP;
    const context = sheet.getContext('2d');
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, sheet.width, sheet.height);
    context.imageSmoothingEnabled = false;
    context.font = '12px sans-serif';
    context.textBaseline = 'top';
    context.fillStyle = '#000000';

    plates.forEach(function (plate, index) {
      const column = index % columns;
      const row = Math.floor(index / columns);
      const x = column * (cellWidth + SHEET_GAP);
      const y = row * (cellHeight + LABEL_HEIGHT + SHEET_GAP);
      const mask = Dialog.canvasFor({ data: plate.mask, width: proof.width, height: proof.height });
      context.drawImage(mask, x, y, cellWidth, cellHeight);
      context.fillText(hex(plate.color) + '  ' + coverage(plate), x, y + cellHeight + 7);
    });
    return sheet;
  }

  function open() {
    const app = global.DS;
    if (!app || typeof app.proofImage !== 'function') return false;
    const proof = app.proofImage();
    const palette = typeof app.currentPalette === 'function' ? app.currentPalette() : null;
    const ready = !!(proof && palette && palette.colors && palette.colors.length);
    const result = ready
      ? Core.separatePlates(proof.data, proof.width, proof.height, palette.colors)
      : null;

    Dialog.open({
      id: 'plate-separator',
      kicker: 'Plugins · Plate Separator',
      title: 'Plate Separator',
      note: 'One black-on-white positive per ink in the current palette, with the share of the proof each ink carries. The plate sheet puts them all on one page; the positives are what a screen or a riso drum takes.',
      build: function (body) {
        buildPreview(body, proof, palette, result);
      },
      actions: [
        {
          label: 'Save plate sheet',
          primary: true,
          disabled: !ready,
          onClick: function (handle) {
            if (!ready) return;
            const sheet = composeSheet(proof, result.plates);
            handle.setStatus('Plate sheet · ' + result.plates.length + ' inks');
            handle.saveCanvas(sheet, 'dither-plates.png');
          },
        },
        {
          label: 'Save positives',
          disabled: !ready,
          onClick: function (handle) {
            if (!ready) return;
            result.plates.forEach(function (plate, index) {
              const order = String(index + 1).padStart(2, '0');
              const canvas = Dialog.canvasFor({
                data: plate.mask,
                width: proof.width,
                height: proof.height,
              });
              handle.saveCanvas(canvas, 'dither-plate-' + order + '-' + hex(plate.color).slice(1) + '.png');
            });
            handle.setStatus('Saving ' + result.plates.length + ' positives');
          },
        },
      ],
    });
    return true;
  }

  function close() {
    if (Dialog.isOpenFor('plate-separator')) Dialog.close();
  }

  function isOpen() { return Dialog.isOpenFor('plate-separator'); }

  global.DitherPlateSeparator = { open: open, close: close, isOpen: isOpen };
}(typeof window !== 'undefined' ? window : globalThis));
