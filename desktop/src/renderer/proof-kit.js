/* proof-kit.js - a print page around the proof (Proof Kit plugin).
 *
 * The press draws a proof; a print page needs crop marks, a registration mark,
 * fold ticks, a slug and room for more than one copy. Core.impositionSlots owns
 * the geometry (1-up, 2-up, 4-up); this window owns the controls, the paper and
 * the single PNG it saves.
 *
 * Exposes: window.DitherProofKit - { open, close, isOpen }.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  const Dialog = global.DitherToolDialog;
  if (!Core || !Dialog) return;

  const MARK = 8;          // length of a crop mark, in px
  const MARK_GAP = 3;      // distance from the trim edge
  const PREVIEW_MAX = 420; // on-screen width of the page preview

  function grid(count) {
    const pages = count === 1 ? 1 : count === 2 ? 2 : 4;
    return { pages: pages, cols: pages === 1 ? 1 : 2, rows: pages <= 2 ? 1 : 2 };
  }

  function line(context, x1, y1, x2, y2) {
    context.beginPath();
    context.moveTo(x1, y1);
    context.lineTo(x2, y2);
    context.stroke();
  }

  // Crop marks sit just outside the trim, two short strokes per corner. Every
  // slot gets its own four corners, so a 2-up or 4-up page can be guillotined.
  function drawCropMarks(context, slot) {
    context.save();
    context.strokeStyle = '#000000';
    context.lineWidth = 1;
    const x0 = slot.x - MARK_GAP;
    const y0 = slot.y - MARK_GAP;
    const x1 = slot.x + slot.w + MARK_GAP;
    const y1 = slot.y + slot.h + MARK_GAP;
    line(context, x0 - MARK, y0, x0, y0);
    line(context, x0, y0 - MARK, x0, y0);
    line(context, x1, y0, x1 + MARK, y0);
    line(context, x1, y0 - MARK, x1, y0);
    line(context, x0 - MARK, y1, x0, y1);
    line(context, x0, y1, x0, y1 + MARK);
    line(context, x1, y1, x1 + MARK, y1);
    line(context, x1, y1, x1, y1 + MARK);
    context.restore();
  }

  // The registration cross is the printer's bullseye: one per page corner.
  function drawRegistration(context, pageW, pageH, margin) {
    context.save();
    context.strokeStyle = '#000000';
    context.lineWidth = 1;
    const cross = Math.max(5, Math.min(10, Math.floor(margin / 3)));
    [[cross, cross], [pageW - cross, cross], [cross, pageH - cross], [pageW - cross, pageH - cross]]
      .forEach(function (point) {
        line(context, point[0] - cross, point[1], point[0] + cross, point[1]);
        line(context, point[0], point[1] - cross, point[0], point[1] + cross);
      });
    context.restore();
  }

  function drawFolds(context, pages, pageW, pageH, margin) {
    context.save();
    context.strokeStyle = '#000000';
    context.lineWidth = 1;
    context.setLineDash([4, 4]);
    if (pages === 4) {
      line(context, pageW / 2, margin / 2, pageW / 2, pageH - margin / 2);
      line(context, margin / 2, pageH / 2, pageW - margin / 2, pageH / 2);
    } else if (pages === 2) {
      line(context, pageW / 2, margin / 2, pageW / 2, pageH - margin / 2);
    }
    context.restore();
  }

  function open() {
    const app = global.DS;
    if (!app || typeof app.proofImage !== 'function') return false;
    const proof = app.proofImage();
    const ready = !!proof;
    const options = { pages: 1, margin: 10, gutter: 16, marks: true, fold: false, slug: 'Dither Studio' };
    let pageCanvas = null;
    let previewCanvas = null;

    function render() {
      if (!ready) return;
      const shape = grid(options.pages);
      const marginPx = Math.max(
        options.marks || options.slug ? 20 : 0,
        Math.round((options.margin / 100) * proof.width)
      );
      const pageW = proof.width * shape.cols + options.gutter * (shape.cols - 1) + marginPx * 2;
      const pageH = proof.height * shape.rows + options.gutter * (shape.rows - 1) + marginPx * 2;
      const slots = Core.impositionSlots(options.pages, pageW, pageH, options.gutter, marginPx);

      pageCanvas = document.createElement('canvas');
      pageCanvas.width = Math.max(1, pageW);
      pageCanvas.height = Math.max(1, pageH);
      const context = pageCanvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      context.imageSmoothingEnabled = false;
      const proofCanvas = Dialog.canvasFor(proof);
      slots.forEach(function (slot) {
        context.drawImage(proofCanvas, slot.x, slot.y, slot.w, slot.h);
      });
      if (options.marks) {
        slots.forEach(function (slot) { drawCropMarks(context, slot); });
        drawRegistration(context, pageW, pageH, marginPx);
      }
      if (options.fold) drawFolds(context, options.pages, pageW, pageH, marginPx);

      const state = typeof app.state === 'function' ? app.state() : {};
      const slug = (options.slug || '').trim();
      context.fillStyle = '#000000';
      context.font = '11px sans-serif';
      context.textBaseline = 'alphabetic';
      const slugText = slug
        ? slug + ' · ' + (state.algorithm || 'dither') + ' · ' + options.pages + '-up'
        : options.pages + '-up · ' + (state.algorithm || 'dither');
      context.fillText(slugText, marginPx, pageH - Math.max(6, Math.round(marginPx / 2)));

      if (previewCanvas) {
        const width = Math.min(PREVIEW_MAX, pageW);
        const scale = width / pageW;
        previewCanvas.width = Math.max(1, Math.round(pageW * scale));
        previewCanvas.height = Math.max(1, Math.round(pageH * scale));
        const preview = previewCanvas.getContext('2d');
        preview.imageSmoothingEnabled = false;
        preview.drawImage(pageCanvas, 0, 0, previewCanvas.width, previewCanvas.height);
        const caption = previewCanvas.parentNode && previewCanvas.parentNode.querySelector('figcaption');
        if (caption) {
          caption.textContent = pageW + ' × ' + pageH + ' px · ' + options.pages + '-up'
            + (marginPx !== Math.round((options.margin / 100) * proof.width) ? ' · margin raised for the marks' : '');
        }
      }
    }

    function bindRange(label, min, max, value, step, onChange) {
      const input = document.createElement('input');
      input.type = 'range';
      input.min = String(min);
      input.max = String(max);
      input.step = String(step);
      input.value = String(value);
      const output = document.createElement('output');
      output.textContent = String(value);
      input.addEventListener('input', function () {
        output.textContent = input.value;
        onChange(Number(input.value));
      });
      const row = Dialog.field(label, input);
      row.appendChild(output);
      return row;
    }

    function bindCheck(label, checked, onChange) {
      const input = document.createElement('input');
      input.type = 'checkbox';
      input.checked = !!checked;
      input.addEventListener('change', function () { onChange(input.checked); });
      const row = Dialog.field(label, input);
      row.classList.add('tool-row');
      // A label's own `control` is a read-only accessor, so the checkbox is kept
      // under a name of our own.
      row.checkbox = input;
      return row;
    }

    Dialog.open({
      id: 'proof-kit',
      kicker: 'Plugins · Proof Kit',
      title: 'Proof Kit',
      note: 'A print page around the proof: crop and registration marks, fold ticks, a slug line, and a 2-up or 4-up imposition. The page is saved as one PNG on white paper.',
      build: function (body) {
        if (!ready) {
          body.appendChild(Dialog.note('Open an image first; the page needs a proof to place.'));
          return;
        }

        const figure = document.createElement('figure');
        figure.className = 'tool-figure';
        previewCanvas = document.createElement('canvas');
        previewCanvas.className = 'tool-canvas';
        previewCanvas.setAttribute('role', 'img');
        previewCanvas.setAttribute('aria-label', 'Print page preview');
        figure.appendChild(previewCanvas);
        const caption = document.createElement('figcaption');
        caption.className = 'tool-status';
        figure.appendChild(caption);
        body.appendChild(figure);

        const gridEl = document.createElement('div');
        gridEl.className = 'tool-grid tool-grid--two';

        const pages = document.createElement('select');
        [1, 2, 4].forEach(function (count) {
          const option = document.createElement('option');
          option.value = String(count);
          option.textContent = count + '-up' + (count === 1 ? ' (one proof)' : '');
          pages.appendChild(option);
        });
        pages.value = String(options.pages);
        pages.addEventListener('change', function () {
          options.pages = Number(pages.value);
          if (options.pages < 4) options.fold = false;
          if (foldInput && foldInput.checkbox) foldInput.checkbox.checked = options.fold;
          render();
        });
        gridEl.appendChild(Dialog.field('Pages', pages));

        gridEl.appendChild(bindRange('Margin %', 0, 20, options.margin, 1, function (value) {
          options.margin = value;
          render();
        }));
        gridEl.appendChild(bindRange('Gutter px', 0, 80, options.gutter, 1, function (value) {
          options.gutter = value;
          render();
        }));
        gridEl.appendChild(bindCheck('Crop + registration marks', options.marks, function (value) {
          options.marks = value;
          render();
        }));
        const foldInput = bindCheck('Fold marks', options.fold, function (value) {
          options.fold = value;
          render();
        });
        gridEl.appendChild(foldInput);

        const slug = document.createElement('input');
        slug.type = 'text';
        slug.maxLength = 60;
        slug.value = options.slug;
        slug.addEventListener('input', function () {
          options.slug = slug.value;
          render();
        });
        gridEl.appendChild(Dialog.field('Slug line', slug));

        body.appendChild(gridEl);
        render();
      },
      actions: [{
        label: 'Save page PNG',
        primary: true,
        disabled: !ready,
        onClick: function (handle) {
          if (!pageCanvas) return;
          handle.setStatus('Print page · ' + pageCanvas.width + ' × ' + pageCanvas.height + ' px');
          handle.saveCanvas(pageCanvas, 'dither-proof.png');
        },
      }],
    });
    return true;
  }

  function close() {
    if (Dialog.isOpenFor('proof-kit')) Dialog.close();
  }

  function isOpen() { return Dialog.isOpenFor('proof-kit'); }

  global.DitherProofKit = { open: open, close: close, isOpen: isOpen };
}(typeof window !== 'undefined' ? window : globalThis));
