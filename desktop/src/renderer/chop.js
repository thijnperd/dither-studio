/* chop.js - the artist's seal (Chop plugin).
 *
 * Stamps a small carved seal onto the proof for export. The seal is drawn by
 * one pure function, so the preview and the full-resolution save are the same
 * mark at two scales. Nothing is added to the recipe or the pipeline: this is
 * an export surface, and closing it leaves the proof untouched.
 *
 * Exposes: window.DitherChop - { open, close, isOpen, drawSeal }.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  const Dialog = global.DitherToolDialog;
  if (!Core || !Dialog) return;

  const ID = 'chop';
  const CUTS = [
    { value: 'square', label: 'Square' },
    { value: 'circle', label: 'Round' },
    { value: 'oval', label: 'Oval' },
  ];
  const PAD_CELLS = [
    { place: 'top-left', short: 'TL', label: 'Top left' },
    null,
    { place: 'top-right', short: 'TR', label: 'Top right' },
    null,
    { place: 'centre', short: 'Ctr', label: 'Centre' },
    null,
    { place: 'bottom-left', short: 'BL', label: 'Bottom left' },
    null,
    { place: 'bottom-right', short: 'BR', label: 'Bottom right' },
  ];

  function luma(rgb) {
    return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  }

  function sameRgb(a, b) {
    return !!a && !!b && a[0] === b[0] && a[1] === b[1] && a[2] === b[2];
  }

  function bestLetterInk(sealInk, inks, invert) {
    const candidates = inks.concat([[255, 255, 255], [0, 0, 0]]).filter(function (c) {
      return !sameRgb(c, sealInk);
    });
    const sorted = candidates.slice().sort(function (a, b) {
      return Core.contrastRatio(sealInk, b) - Core.contrastRatio(sealInk, a);
    });
    const primary = sorted[0] || (luma(sealInk) > 128 ? [0, 0, 0] : [255, 255, 255]);
    if (!invert) return primary.slice();
    const darkSeal = luma(sealInk) < 128;
    const alt = sorted.find(function (c) {
      return darkSeal ? luma(c) < luma(primary) && Core.contrastRatio(sealInk, c) >= 2.2
        : luma(c) > luma(primary) && Core.contrastRatio(sealInk, c) >= 2.2;
    });
    return (alt || (luma(primary) > 128 ? [0, 0, 0] : [255, 255, 255])).slice();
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
        build: function (body) {
          body.appendChild(Dialog.empty('Open an image first: there is no proof to stamp.'));
        },
        actions: [],
      });
      return true;
    }

    const palette = app.currentPalette ? app.currentPalette() : null;
    const inks = palette && palette.colors && palette.colors.length ? palette.colors : [[0, 0, 0], [255, 255, 255]];
    const darkest = inks.slice().sort(function (a, b) { return luma(a) - luma(b); })[0];
    let inverted = false;

    const state = {
      cut: 'square',
      initials: 'DS',
      place: 'bottom-right',
      size: 9,
      ink: darkest.slice(),
      paper: bestLetterInk(darkest, inks, false),
    };

    Dialog.open({
      id: ID,
      size: 'wide',
      kicker: 'Plugins · Chop',
      title: 'Chop',
      note: 'Carve an artist’s seal in the palette’s inks and stamp it onto the full-resolution proof for export.',
      build: function (body) {
        const split = document.createElement('div');
        split.className = 'tool-split';

        const stage = document.createElement('div');
        stage.className = 'tool-stage';
        const figure = document.createElement('figure');
        figure.className = 'tool-figure';
        const preview = document.createElement('canvas');
        preview.className = 'tool-canvas';
        preview.id = 'chop-preview';
        const caption = document.createElement('figcaption');
        figure.appendChild(preview);
        figure.appendChild(caption);
        stage.appendChild(figure);

        const inspector = document.createElement('div');
        inspector.className = 'tool-inspector';

        inspector.appendChild(Dialog.segmented('Cut', CUTS, state.cut, function (next) {
          state.cut = next;
          paint();
        }));

        const initials = document.createElement('input');
        initials.type = 'text';
        initials.maxLength = 3;
        initials.value = state.initials;
        initials.autocomplete = 'off';
        initials.placeholder = 'DS';
        inspector.appendChild(Dialog.field('Initials', initials));

        inspector.appendChild(Dialog.slider('Size', {
          min: 4, max: 20, step: 1, value: state.size,
          format: function (v) { return v + '%'; },
          onInput: function (val) {
            state.size = val;
            paint();
          },
        }));

        const placeField = document.createElement('div');
        placeField.className = 'field';
        const placeHead = document.createElement('span');
        placeHead.textContent = 'Position';
        placeField.appendChild(placeHead);
        const pad = document.createElement('div');
        pad.className = 'tool-place-pad';
        pad.setAttribute('role', 'group');
        pad.setAttribute('aria-label', 'Stamp position');
        const placeButtons = [];
        PAD_CELLS.forEach(function (cell) {
          if (!cell) {
            const spacer = document.createElement('span');
            spacer.className = 'tool-place-spacer';
            spacer.setAttribute('aria-hidden', 'true');
            pad.appendChild(spacer);
            return;
          }
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'btn tool-place-btn';
          btn.textContent = cell.short;
          btn.title = cell.label;
          btn.setAttribute('aria-label', cell.label);
          btn.dataset.place = cell.place;
          btn.addEventListener('click', function () {
            state.place = cell.place;
            syncPlaceButtons();
            paint();
          });
          pad.appendChild(btn);
          placeButtons.push(btn);
        });
        placeField.appendChild(pad);
        inspector.appendChild(placeField);

        function syncPlaceButtons() {
          placeButtons.forEach(function (btn) {
            const on = btn.dataset.place === state.place;
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }

        const inkPanel = document.createElement('div');
        inkPanel.className = 'tool-panel';
        const inkHexReadout = document.createElement('span');
        inkHexReadout.className = 'tool-readout';
        inkPanel.appendChild(Dialog.sectionHead('Seal ink', Core.rgbToHex(state.ink)));

        const picker = document.createElement('div');
        picker.className = 'tool-ink-picker';
        const inkButtons = [];
        inks.slice(0, 24).forEach(function (color) {
          const hexCode = Core.rgbToHex(color);
          const btn = document.createElement('button');
          btn.type = 'button';
          btn.className = 'tool-ink-btn';
          btn.style.background = 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
          btn.title = hexCode;
          btn.setAttribute('aria-label', 'Use ink ' + hexCode);
          btn.dataset.hex = hexCode;
          btn.addEventListener('click', function () {
            setSealInk(color);
          });
          picker.appendChild(btn);
          inkButtons.push(btn);
        });

        const custom = document.createElement('input');
        custom.type = 'color';
        custom.value = Core.rgbToHex(state.ink);
        custom.title = 'Custom seal colour';
        custom.setAttribute('aria-label', 'Custom seal colour');
        picker.appendChild(custom);
        inkPanel.appendChild(picker);

        const flipBtn = document.createElement('button');
        flipBtn.type = 'button';
        flipBtn.className = 'btn';
        flipBtn.textContent = 'Flip lettering ink';
        flipBtn.addEventListener('click', function () {
          inverted = !inverted;
          state.paper = bestLetterInk(state.ink, inks, inverted);
          paint();
        });
        inkPanel.appendChild(flipBtn);
        inspector.appendChild(inkPanel);

        function syncInkButtons() {
          const hexCode = Core.rgbToHex(state.ink);
          custom.value = hexCode;
          const meta = inkPanel.querySelector('.tool-sec-meta');
          if (meta) meta.textContent = hexCode;
          inkButtons.forEach(function (btn) {
            const on = btn.dataset.hex === hexCode;
            btn.classList.toggle('is-on', on);
            btn.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }

        function setSealInk(color) {
          state.ink = color.slice();
          state.paper = bestLetterInk(state.ink, inks, inverted);
          syncInkButtons();
          paint();
        }

        split.appendChild(stage);
        split.appendChild(inspector);
        body.appendChild(split);

        function previewSize() {
          const scale = Math.min(1, 380 / Math.max(1, proof.width));
          return {
            width: Math.max(1, Math.round(proof.width * scale)),
            height: Math.max(1, Math.round(proof.height * scale)),
            scale: scale,
          };
        }

        const previewCanvas = Dialog.canvasFor(proof);

        function paint() {
          const box = previewSize();
          preview.width = box.width;
          preview.height = box.height;
          const context = preview.getContext('2d');
          context.imageSmoothingEnabled = false;
          context.clearRect(0, 0, box.width, box.height);
          context.drawImage(previewCanvas, 0, 0, box.width, box.height);
          const seal = Math.max(6, Math.round(Math.min(box.width, box.height) * (state.size / 100)));
          const at = sealBox(box.width, box.height, state.place, seal);
          drawSeal(context, at.x, at.y, seal, state);
          caption.textContent = state.cut + ' chop · ' + state.place.replace('-', ' ') +
            ' · ' + state.size + '% of shorter side';
        }

        initials.addEventListener('input', function () {
          state.initials = (initials.value || 'DS').slice(0, 3);
          paint();
        });
        custom.addEventListener('input', function () {
          setSealInk(Core.hexToRgb(custom.value));
        });

        syncPlaceButtons();
        syncInkButtons();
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
