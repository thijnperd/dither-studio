/* plate-separator.js - one positive per ink (Plate Separator plugin).
 *
 * A screen printer needs a separate black-on-white positive for every ink in
 * the proof, and the coverage of each before burning a screen. Core owns the
 * separation (nearest ink per pixel); this window owns the inspector, the sheet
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

  function swatch(color) {
    const chip = document.createElement('span');
    chip.className = 'tool-swatch';
    chip.style.background = 'rgb(' + color.join(',') + ')';
    chip.title = hex(color);
    return chip;
  }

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

  function saveSinglePlate(handle, plate, index, proof) {
    const order = String(index + 1).padStart(2, '0');
    const name = 'dither-plate-' + order + '-' + hex(plate.color).slice(1) + '.png';
    const canvas = Dialog.canvasFor({ data: plate.mask, width: proof.width, height: proof.height });
    handle.saveCanvas(canvas, name);
    handle.setStatus('Saved plate ' + order + ' · ' + hex(plate.color) + ' (' + coverage(plate) + ')');
  }

  function buildPreview(body, handle, proof, palette, result) {
    if (!result || !result.plates.length) {
      body.appendChild(Dialog.empty('Open an image first, then separate its plates.'));
      return;
    }

    let heaviestIndex = 0;
    result.plates.forEach(function (plate, idx) {
      if (plate.coverage > result.plates[heaviestIndex].coverage) heaviestIndex = idx;
    });
    const heaviest = result.plates[heaviestIndex];

    body.appendChild(Dialog.statStrip([
      { label: 'Palette', value: palette.name },
      { label: 'Inks', value: String(result.plates.length) },
      { label: 'Proof size', value: proof.width + ' × ' + proof.height + ' px' },
      { label: 'Heaviest', value: hex(heaviest.color) + ' · ' + coverage(heaviest) },
    ]));

    const hero = document.createElement('div');
    hero.className = 'tool-plate-hero';
    const heroCanvasBox = document.createElement('div');
    heroCanvasBox.className = 'tool-plate-hero-canvas';
    const heroMeta = document.createElement('div');
    heroMeta.className = 'tool-plate-hero-meta';
    hero.appendChild(heroCanvasBox);
    hero.appendChild(heroMeta);
    body.appendChild(hero);

    let selected = heaviestIndex;
    const cards = [];

    function renderHero() {
      const plate = result.plates[selected];
      const order = String(selected + 1).padStart(2, '0');
      heroCanvasBox.textContent = '';
      const big = thumb({ data: plate.mask, width: proof.width, height: proof.height }, 360);
      big.setAttribute('role', 'img');
      big.setAttribute('aria-label', 'Selected positive for ' + hex(plate.color));
      heroCanvasBox.appendChild(big);

      heroMeta.textContent = '';
      const title = document.createElement('div');
      title.className = 'tool-plate-hero-title';
      title.appendChild(swatch(plate.color));
      title.appendChild(document.createTextNode('Plate ' + order + ' · ' + hex(plate.color)));
      heroMeta.appendChild(title);

      const readout = document.createElement('p');
      readout.className = 'tool-readout';
      readout.style.margin = '0';
      readout.textContent = coverage(plate) + ' coverage · ' + plate.count.toLocaleString() + ' px';
      heroMeta.appendChild(readout);

      const meter = document.createElement('div');
      meter.className = 'tool-meter';
      const fill = document.createElement('div');
      fill.className = 'tool-meter-fill';
      fill.style.width = Math.max(2, Math.min(100, plate.coverage * 100)).toFixed(1) + '%';
      meter.appendChild(fill);
      heroMeta.appendChild(meter);

      const note = document.createElement('p');
      note.className = 'tool-status';
      note.textContent = 'Black shows where this ink prints; white is clear film.';
      heroMeta.appendChild(note);

      const saveOne = document.createElement('button');
      saveOne.type = 'button';
      saveOne.className = 'btn';
      saveOne.textContent = 'Save this positive';
      saveOne.addEventListener('click', function () {
        saveSinglePlate(handle, plate, selected, proof);
      });
      heroMeta.appendChild(saveOne);

      cards.forEach(function (entry, idx) {
        const isCurrent = idx === selected;
        entry.card.classList.toggle('is-selected', isCurrent);
        entry.pick.setAttribute('aria-pressed', isCurrent ? 'true' : 'false');
      });
    }

    body.appendChild(Dialog.sectionHead('Plates', result.plates.length + ' positives · click to inspect'));

    const plates = document.createElement('div');
    plates.className = 'tool-plates';
    result.plates.forEach(function (plate, index) {
      const card = document.createElement('article');
      card.className = 'tool-plate';

      const pick = document.createElement('button');
      pick.type = 'button';
      pick.className = 'tool-plate-pick';
      const canvas = thumb({ data: plate.mask, width: proof.width, height: proof.height }, 220);
      canvas.setAttribute('role', 'img');
      canvas.setAttribute('aria-label', 'Positive for ' + hex(plate.color));
      pick.appendChild(canvas);

      const info = document.createElement('span');
      info.className = 'tool-plate-ink';
      info.appendChild(swatch(plate.color));
      info.appendChild(document.createTextNode(hex(plate.color)));
      pick.appendChild(info);

      const meter = document.createElement('span');
      meter.className = 'tool-meter';
      const fill = document.createElement('span');
      fill.className = 'tool-meter-fill';
      fill.style.display = 'block';
      fill.style.width = Math.max(2, Math.min(100, plate.coverage * 100)).toFixed(1) + '%';
      meter.appendChild(fill);
      pick.appendChild(meter);

      pick.addEventListener('click', function () {
        selected = index;
        renderHero();
      });

      const foot = document.createElement('div');
      foot.className = 'tool-plate-foot';
      const pct = document.createElement('span');
      pct.className = 'tool-readout';
      pct.textContent = coverage(plate);
      const saveBtn = document.createElement('button');
      saveBtn.type = 'button';
      saveBtn.className = 'btn';
      saveBtn.textContent = 'Save';
      saveBtn.setAttribute('aria-label', 'Save plate for ' + hex(plate.color));
      saveBtn.addEventListener('click', function () {
        saveSinglePlate(handle, plate, index, proof);
      });
      foot.appendChild(pct);
      foot.appendChild(saveBtn);

      card.appendChild(pick);
      card.appendChild(foot);
      plates.appendChild(card);
      cards.push({ card: card, pick: pick });
    });
    body.appendChild(plates);
    renderHero();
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
      size: 'wide',
      kicker: 'Plugins · Plate Separator',
      title: 'Plate Separator',
      note: 'One black-on-white positive per ink in the current palette, with the share of the proof each ink carries. Save the contact sheet or individual plates.',
      build: function (body, handle) {
        buildPreview(body, handle, proof, palette, result);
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
          label: 'Save all positives',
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
