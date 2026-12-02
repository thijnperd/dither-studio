/* ink-check.js - audit a palette and preview the proof's colour vision (Ink Check plugin).
 *
 * The scheme maker has its own safety meter while a palette is being drafted;
 * this is the check on the palette in the press and on the proof it produced.
 * Contrast is WCAG 2.1, the CVD previews are the usual Machado/Brettel
 * approximations, and the report is plain text that can travel with the work.
 *
 * Exposes: window.DitherInkCheck - { open, close, isOpen }.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  const Dialog = global.DitherToolDialog;
  if (!Core || !Dialog) return;

  const CVD_KINDS = ['protan', 'deutan', 'tritan'];
  const CVD_LABELS = { protan: 'Protan (red-weak)', deutan: 'Deutan (green-weak)', tritan: 'Tritan (blue-weak)' };
  const PREVIEW_WIDTH = 220;
  const PAIR_ROWS = 24;

  function hex(color) { return Core.rgbToHex(color); }

  function inkLabel(colors, index) {
    return '#' + (index + 1) + ' ' + hex(colors[index]);
  }

  function swatchStrip(colors) {
    const strip = document.createElement('div');
    strip.className = 'tool-swatches';
    colors.forEach(function (color) {
      const chip = document.createElement('span');
      chip.className = 'tool-swatch';
      chip.style.background = 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
      chip.title = hex(color);
      strip.appendChild(chip);
    });
    return strip;
  }

  // Downscale the proof once, then map the small buffer for each simulation:
  // four canvases of at most 220px are cheap and the full-size proof never has
  // to be walked four times.
  function proofPreview(proof, kind) {
    const source = Dialog.canvasFor(proof);
    const scale = Math.min(1, PREVIEW_WIDTH / Math.max(1, proof.width));
    const width = Math.max(1, Math.round(proof.width * scale));
    const height = Math.max(1, Math.round(proof.height * scale));
    const small = document.createElement('canvas');
    small.width = width;
    small.height = height;
    const context = small.getContext('2d', { willReadFrequently: true });
    context.imageSmoothingEnabled = false;
    context.drawImage(source, 0, 0, width, height);
    const image = context.getImageData(0, 0, width, height);
    if (kind) {
      const data = image.data;
      for (let i = 0; i < data.length; i += 4) {
        if (!data[i + 3]) continue;
        const mapped = Core.simulateCvd([data[i], data[i + 1], data[i + 2]], kind);
        data[i] = mapped[0];
        data[i + 1] = mapped[1];
        data[i + 2] = mapped[2];
      }
    }
    return Dialog.canvasFor({ data: image.data, width: width, height: height });
  }

  function figure(canvas, caption) {
    const wrap = document.createElement('figure');
    wrap.className = 'tool-figure';
    canvas.classList.add('tool-canvas');
    wrap.appendChild(canvas);
    const text = document.createElement('figcaption');
    text.textContent = caption;
    wrap.appendChild(text);
    return wrap;
  }

  function reportText(palette, audit, info) {
    const pairs = audit.pairs.slice().sort(function (a, b) { return a.ratio - b.ratio; });
    const lines = [];
    lines.push('Dither Studio · Ink Check');
    lines.push('Palette: ' + palette.name);
    lines.push('Press: ' + [info.algorithm || 'algorithm', info.palette || 'palette'].join(' · '));
    lines.push('');
    lines.push('Inks (' + audit.colors.length + '):');
    audit.colors.forEach(function (color, index) {
      lines.push('  ' + (index + 1) + '. ' + hex(color));
    });
    lines.push('');
    lines.push('Contrast (WCAG 2.1), lowest first:');
    pairs.forEach(function (pair) {
      lines.push('  ' + inkLabel(audit.colors, pair.a) + ' ↔ ' + inkLabel(audit.colors, pair.b) +
        '  ' + pair.ratio.toFixed(2) + (pair.ratio < 1.5 ? '  close' : ''));
    });
    lines.push('');
    lines.push('Lowest ' + audit.min.toFixed(2) + ' · highest ' + audit.max.toFixed(2) +
      ' · ' + audit.low.length + ' pair' + (audit.low.length === 1 ? '' : 's') + ' under 1.5:1');
    lines.push('');
    lines.push('Colour-vision previews in the window are simulations, not a guarantee.');
    return lines.join('\n');
  }

  function open() {
    const app = global.DS;
    if (!app || typeof app.currentPalette !== 'function') return false;
    const palette = app.currentPalette();
    if (!palette || !Array.isArray(palette.colors) || palette.colors.length < 2) {
      Dialog.open({
        id: 'ink-check',
        kicker: 'Plugins · Ink Check',
        title: 'Ink Check',
        note: 'A check needs a palette with at least two inks in the press.',
        actions: [],
      });
      return true;
    }

    const audit = Core.auditPalette(palette.colors);
    const info = app.state ? app.state() : {};
    const pairs = audit.pairs.slice().sort(function (a, b) { return a.ratio - b.ratio; });

    Dialog.open({
      id: 'ink-check',
      kicker: 'Plugins · Ink Check',
      title: 'Ink Check',
      note: 'Contrast ratios for every pair of inks, the closest pairs flagged, and the proof under three colour-vision simulations. A simulation is a guide, not a guarantee.',
      build: function (body) {
        body.appendChild(swatchStrip(audit.colors));
        const summary = Dialog.note('Lowest ' + audit.min.toFixed(2) + ':1 · highest ' + audit.max.toFixed(2) +
          ':1 · ' + audit.low.length + ' close pair' + (audit.low.length === 1 ? '' : 's'));
        summary.className = 'tool-status';
        body.appendChild(summary);

        const list = document.createElement('div');
        list.className = 'tool-list';
        pairs.slice(0, PAIR_ROWS).forEach(function (pair) {
          const row = document.createElement('div');
          row.className = 'tool-list-row';
          const copy = document.createElement('div');
          copy.className = 'tool-grow';
          const title = document.createElement('strong');
          title.textContent = inkLabel(audit.colors, pair.a) + ' ↔ ' + inkLabel(audit.colors, pair.b);
          const meta = document.createElement('small');
          meta.textContent = pair.ratio.toFixed(2) + ':1' + (pair.ratio < 1.5 ? ' · close: hard to tell apart on paper' : '');
          copy.appendChild(title);
          copy.appendChild(document.createElement('br'));
          copy.appendChild(meta);
          row.appendChild(copy);
          list.appendChild(row);
        });
        body.appendChild(list);
        if (pairs.length > PAIR_ROWS) {
          body.appendChild(Dialog.note('Showing the ' + PAIR_ROWS + ' closest of ' + pairs.length + ' pairs.'));
        }

        if (typeof app.proofImage === 'function') {
          const proof = app.proofImage();
          if (proof) {
            const heading = Dialog.note('The proof under colour-vision simulations');
            heading.className = 'tool-status';
            body.appendChild(heading);
            const grid = document.createElement('div');
            grid.className = 'tool-grid tool-grid--two';
            grid.appendChild(figure(proofPreview(proof, null), 'As printed'));
            CVD_KINDS.forEach(function (kind) {
              grid.appendChild(figure(proofPreview(proof, kind), CVD_LABELS[kind] + ' · simulation'));
            });
            body.appendChild(grid);
          } else {
            body.appendChild(Dialog.note('Open a proof to see the colour-vision previews.'));
          }
        }
      },
      actions: [{
        label: 'Save report',
        onClick: function (handle) {
          handle.saveBlob(new Blob([reportText(palette, audit, info)], { type: 'text/plain' }),
            'dither-studio-ink-check.txt');
          handle.setStatus('Report saved');
        },
      }],
    });
    return true;
  }

  function close() {
    if (Dialog.isOpenFor('ink-check')) Dialog.close();
  }

  function isOpen() { return Dialog.isOpenFor('ink-check'); }

  global.DitherInkCheck = { open: open, close: close, isOpen: isOpen };
}(typeof window !== 'undefined' ? window : globalThis));
