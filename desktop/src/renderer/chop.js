/* chop.js - the artist's seal (Chop plugin).
 *
 * Stamps a small carved seal onto the proof for export. The seal is drawn by
 * one pure function, so the preview and the full-resolution save are the same
 * mark at two scales. Nothing is added to the recipe or the pipeline: this is
 * an export surface, and closing it leaves the proof untouched.
 *
 * Exposes: window.DitherChop - { open, close, isOpen }.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  const Dialog = global.DitherToolDialog;
  if (!Core || !Dialog) return;

  const ID = 'chop';
  const CUTS = [['square', 'Square chop'], ['circle', 'Round chop'], ['oval', 'Oval chop']];
  const PLACES = [
    ['bottom-right', 'Bottom right'], ['bottom-left', 'Bottom left'],
    ['top-right', 'Top right'], ['top-left', 'Top left'], ['centre', 'Centre'],
  ];

  function luma(rgb) {
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }

  function roundedRect(ctx, x, y, w, h, radius) {
    const r = Math.max(0, Math.min(w / 2, h / 2, radius));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.lineTo(x + w - r, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + r);
    ctx.lineTo(x + w, y + h - r);
    ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
    ctx.lineTo(x + r, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - r);
    ctx.lineTo(x, y + r);
    ctx.quadraticCurveTo(x, y, x + r, y);
    ctx.closePath();
  }

  // The mark itself. x/y is the top-left of the seal's box; size its width on
  // the square and circle cuts, and the full width of the oval's box.
  function drawSeal(ctx, x, y, size, opts) {
    const cut = opts && opts.cut === 'circle' ? 'circle' : opts && opts.cut === 'oval' ? 'oval' : 'square';
    const ink = (opts && opts.ink) || [0, 0, 0];
    const paper = (opts && opts.paper) || [255, 255, 255];
    const initials = String((opts && opts.initials) || 'DS').slice(0, 3);
    const centreX = x + size / 2;
    const centreY = y + size / 2;
    const inset = size * 0.12;

    ctx.save();
    ctx.fillStyle = 'rgb(' + ink[0] + ',' + ink[1] + ',' + ink[2] + ')';
    if (cut === 'circle') {
      ctx.beginPath();
      ctx.arc(centreX, centreY, size / 2, 0, Math.PI * 2);
    } else if (cut === 'oval') {
      ctx.beginPath();
      ctx.ellipse(centreX, centreY, size / 2, size * 0.38, 0, 0, Math.PI * 2);
    } else {
      roundedRect(ctx, x, y, size, size, size * 0.08);
    }
    ctx.fill();

    ctx.strokeStyle = 'rgb(' + paper[0] + ',' + paper[1] + ',' + paper[2] + ')';
    ctx.lineWidth = Math.max(1, size * 0.028);
    if (cut === 'circle') {
      ctx.beginPath();
      ctx.arc(centreX, centreY, Math.max(1, size / 2 - inset), 0, Math.PI * 2);
      ctx.stroke();
    } else if (cut === 'oval') {
      ctx.beginPath();
      ctx.ellipse(centreX, centreY, Math.max(1, size / 2 - inset), Math.max(1, size * 0.38 - inset), 0, 0, Math.PI * 2);
      ctx.stroke();
    } else {
      roundedRect(ctx, x + inset, y + inset, size - inset * 2, size - inset * 2, size * 0.04);
      ctx.stroke();
    }

    ctx.fillStyle = 'rgb(' + paper[0] + ',' + paper[1] + ',' + paper[2] + ')';
    ctx.font = Math.round(size * 0.4) + 'px Georgia, "Times New Roman", serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(initials, centreX, centreY + size * 0.01);
    ctx.restore();
  }

  function sealBox(width, height, place, size) {
    const gap = Math.max(4, Math.round(size * 0.3));
    const x = place === 'top-right' || place === 'bottom-right' ? width - size - gap
      : place === 'centre' ? Math.round((width - size) / 2)
      : gap;
    const y = place === 'bottom-left' || place === 'bottom-right' ? height - size - gap
      : place === 'centre' ? Math.round((height - size) / 2)
      : gap;
    return { x: x, y: y };
  }

  function open() {
    const app = global.DS;
    if (!app || typeof app.proofImage !== 'function') return false;
    const proof = app.proofImage();
    if (!proof) {
      Dialog.open({
        id: ID,
        kicker: 'Plugins · Chop',
        title: 'Chop',
        note: 'Stamp a seal onto the proof for export.',
        actions: [],
      });
      Dialog.current().setStatus('Open an image first: there is no proof to stamp.');
      return true;
    }

    const palette = app.currentPalette ? app.currentPalette() : null;
    const inks = palette && palette.colors && palette.colors.length ? palette.colors : [[0, 0, 0], [255, 255, 255]];
    const darkest = inks.slice().sort(function (a, b) { return luma(a) - luma(b); })[0];
    const lightest = inks.slice().sort(function (a, b) { return luma(b) - luma(a); })[0];

    const state = {
      cut: 'square',
      initials: 'DS',
      place: 'bottom-right',
      size: 9,
      ink: darkest.slice(),
      paper: lightest.slice(),
    };

    Dialog.open({
      id: ID,
      kicker: 'Plugins · Chop',
      title: 'Chop',
      note: 'A carved seal in the palette\'s own inks, stamped onto the proof for export. The proof and the recipe are not changed.',
      build: function (body) {
        const figure = document.createElement('figure');
        figure.className = 'tool-figure';
        const preview = document.createElement('canvas');
        preview.className = 'tool-canvas';
        preview.id = 'chop-preview';
        const caption = document.createElement('figcaption');
        figure.appendChild(preview);
        figure.appendChild(caption);
        body.appendChild(figure);

        const form = document.createElement('div');
        form.className = 'tool-grid tool-grid--two';
        body.appendChild(form);

        const cut = document.createElement('select');
        CUTS.forEach(function (pair) {
          const option = document.createElement('option');
          option.value = pair[0];
          option.textContent = pair[1];
          cut.appendChild(option);
        });
        cut.value = state.cut;
        form.appendChild(Dialog.field('Cut', cut));

        const initials = document.createElement('input');
        initials.type = 'text';
        initials.maxLength = 3;
        initials.value = state.initials;
        initials.autocomplete = 'off';
        form.appendChild(Dialog.field('Initials', initials));

        const place = document.createElement('select');
        PLACES.forEach(function (pair) {
          const option = document.createElement('option');
          option.value = pair[0];
          option.textContent = pair[1];
          place.appendChild(option);
        });
        place.value = state.place;
        form.appendChild(Dialog.field('Position', place));

        const size = document.createElement('input');
        size.type = 'range';
        size.min = '4';
        size.max = '20';
        size.step = '1';
        size.value = String(state.size);
        const sizeOut = document.createElement('output');
        sizeOut.textContent = state.size + '%';
        const sizeField = Dialog.field('Size', size);
        sizeField.appendChild(sizeOut);
        form.appendChild(sizeField);

        const ink = document.createElement('select');
        inks.forEach(function (color) {
          const option = document.createElement('option');
          option.value = Core.rgbToHex(color);
          option.textContent = Core.rgbToHex(color);
          ink.appendChild(option);
        });
        ink.value = Core.rgbToHex(state.ink);
        form.appendChild(Dialog.field('Ink', ink));

        const custom = document.createElement('input');
        custom.type = 'color';
        custom.value = Core.rgbToHex(state.ink);
        form.appendChild(Dialog.field('Custom ink', custom));

        function previewSize() {
          const scale = Math.min(1, 360 / Math.max(1, proof.width));
          return {
            width: Math.max(1, Math.round(proof.width * scale)),
            height: Math.max(1, Math.round(proof.height * scale)),
            scale: scale,
          };
        }

        let previewCanvas = null;

        function paint() {
          const box = previewSize();
          const canvas = previewCanvas || Dialog.canvasFor(proof);
          previewCanvas = canvas;
          preview.width = box.width;
          preview.height = box.height;
          const context = preview.getContext('2d');
          context.imageSmoothingEnabled = false;
          context.clearRect(0, 0, box.width, box.height);
          context.drawImage(canvas, 0, 0, box.width, box.height);
          const seal = Math.max(6, Math.round(Math.min(box.width, box.height) * (state.size / 100)));
          const at = sealBox(box.width, box.height, state.place, seal);
          drawSeal(context, at.x, at.y, seal, state);
          caption.textContent = state.cut + ' chop · ' + state.place.replace('-', ' ') +
            ' · ' + state.size + '% of the shorter side';
        }

        function refresh() {
          state.cut = cut.value;
          state.initials = (initials.value || 'DS').slice(0, 3);
          state.place = place.value;
          state.size = Number(size.value) || 9;
          sizeOut.textContent = state.size + '%';
          paint();
        }

        cut.addEventListener('change', refresh);
        initials.addEventListener('input', refresh);
        place.addEventListener('change', refresh);
        size.addEventListener('input', refresh);
        ink.addEventListener('change', function () {
          state.ink = Core.hexToRgb(ink.value);
          custom.value = ink.value;
          paint();
        });
        custom.addEventListener('input', function () {
          state.ink = Core.hexToRgb(custom.value);
          const hex = Core.rgbToHex(state.ink);
          if (Array.prototype.some.call(ink.options, function (option) { return option.value === hex; })) {
            ink.value = hex;
          }
          paint();
        });

        paint();
      },
      actions: [{
        label: 'Save stamped PNG',
        primary: true,
        onClick: function (handle) {
          const canvas = handle.canvasFor(proof);
          const context = canvas.getContext('2d');
          const seal = Math.max(6, Math.round(Math.min(proof.width, proof.height) * (state.size / 100)));
          const at = sealBox(proof.width, proof.height, state.place, seal);
          drawSeal(context, at.x, at.y, seal, state);
          handle.saveCanvas(canvas, 'dither-chop.png');
          handle.setStatus('Stamped PNG saved · ' + state.initials + ' · ' + state.place.replace('-', ' '));
        },
      }],
    });
    return true;
  }

  function close() { if (Dialog.isOpenFor(ID)) Dialog.close(); }
  function isOpen() { return Dialog.isOpenFor(ID); }

  global.DitherChop = { open: open, close: close, isOpen: isOpen, drawSeal: drawSeal };
}(typeof window !== 'undefined' ? window : globalThis));
