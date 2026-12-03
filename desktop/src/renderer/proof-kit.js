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
    const proofCanvas = ready ? Dialog.canvasFor(proof) : null;
    let pageCanvas = null;
    let previewCanvas = null;
    let captionEl = null;

    function render() {
      if (!ready || !proofCanvas) return;
      const shape = grid(options.pages);
      const marginPx = Math.max(
        options.marks || options.slug ? 20 : 0,
        Math.round((options.margin / 100) * proof.width)
      );
      const gutterPx = options.pages > 1 ? options.gutter : 0;
      const pageW = proof.width * shape.cols + gutterPx * (shape.cols - 1) + marginPx * 2;
      const pageH = proof.height * shape.rows + gutterPx * (shape.rows - 1) + marginPx * 2;
      const slots = Core.impositionSlots(options.pages, pageW, pageH, gutterPx, marginPx);

      pageCanvas = document.createElement('canvas');
      pageCanvas.width = Math.max(1, pageW);
      pageCanvas.height = Math.max(1, pageH);
      const context = pageCanvas.getContext('2d');
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      context.imageSmoothingEnabled = false;
      slots.forEach(function (slot) {
        context.drawImage(proofCanvas, slot.x, slot.y, slot.w, slot.h);
      });
      if (options.marks) {
        slots.forEach(function (slot) { drawCropMarks(context, slot); });
        drawRegistration(context, pageW, pageH, marginPx);
      }
      if (options.fold && options.pages >= 2) {
        drawFolds(context, options.pages, pageW, pageH, marginPx);
      }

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
        if (captionEl) {
          captionEl.textContent = pageW + ' × ' + pageH + ' px · ' + options.pages + '-up'
            + (marginPx !== Math.round((options.margin / 100) * proof.width) ? ' · margin raised for marks' : '');
        }
      }
    }

    Dialog.open({
      id: 'proof-kit',
      size: 'wide',
      kicker: 'Plugins · Proof Kit',
      title: 'Proof Kit',
      note: 'A print sheet around the proof: 1-up, 2-up or 4-up imposition, crop and registration marks, fold guides and a slug line saved as one PNG.',
      build: function (body) {
        if (!ready) {
          body.appendChild(Dialog.empty('Open an image first; the page needs a proof to place.'));
          return;
        }

        const split = document.createElement('div');
        split.className = 'tool-split';

        const stage = document.createElement('div');
        stage.className = 'tool-stage';
        const figure = document.createElement('figure');
        figure.className = 'tool-figure';
        previewCanvas = document.createElement('canvas');
        previewCanvas.className = 'tool-canvas';
        previewCanvas.setAttribute('role', 'img');
        previewCanvas.setAttribute('aria-label', 'Print page preview');
        figure.appendChild(previewCanvas);
        captionEl = document.createElement('figcaption');
        figure.appendChild(captionEl);
        stage.appendChild(figure);

        const inspector = document.createElement('div');
        inspector.className = 'tool-inspector';

        let gutterSlider = null;
        let foldToggle = null;

        function syncDependentControls() {
          const single = options.pages < 2;
          if (gutterSlider) gutterSlider.setDisabled(single);
          if (foldToggle) {
            if (single) {
              options.fold = false;
              foldToggle.checkbox.checked = false;
            }
            foldToggle.setDisabled(single);
          }
        }

        inspector.appendChild(Dialog.segmented('Imposition', [
          { value: '1', label: '1-up' },
          { value: '2', label: '2-up' },
          { value: '4', label: '4-up' },
        ], String(options.pages), function (val) {
          options.pages = Number(val) || 1;
          syncDependentControls();
          render();
        }));

        const marginSlider = Dialog.slider('Margin', {
          min: 0, max: 20, step: 1, value: options.margin,
          format: function (v) { return v + '%'; },
          onInput: function (value) {
            options.margin = value;
            render();
          },
        });
        inspector.appendChild(marginSlider);

        gutterSlider = Dialog.slider('Gutter', {
          min: 0, max: 80, step: 1, value: options.gutter,
          format: function (v) { return v + ' px'; },
          onInput: function (value) {
            options.gutter = value;
            render();
          },
        });
        inspector.appendChild(gutterSlider);

        const marksPanel = document.createElement('div');
        marksPanel.className = 'tool-panel';
        marksPanel.appendChild(Dialog.sectionHead('Print marks'));
        marksPanel.appendChild(Dialog.toggle('Crop & registration', options.marks, function (value) {
          options.marks = value;
          render();
        }, 'Trim ticks & corner targets'));
        foldToggle = Dialog.toggle('Fold marks', options.fold, function (value) {
          options.fold = value;
          render();
        }, 'Available for 2-up and 4-up');
        marksPanel.appendChild(foldToggle);
        inspector.appendChild(marksPanel);

        const slug = document.createElement('input');
        slug.type = 'text';
        slug.maxLength = 60;
        slug.placeholder = 'Optional slug text…';
        slug.value = options.slug;
        slug.addEventListener('input', function () {
          options.slug = slug.value;
          render();
        });
        inspector.appendChild(Dialog.field('Slug line', slug));

        split.appendChild(stage);
        split.appendChild(inspector);
        body.appendChild(split);

        syncDependentControls();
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
