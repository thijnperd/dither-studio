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
  const PREVIEW_WIDTH = 240;
  const PAIR_ROWS = 48;

  function hex(color) { return Core.rgbToHex(color); }

  function inkLabel(colors, index) {
    return '#' + (index + 1) + ' ' + hex(colors[index]);
  }

  function rampStrip(colors) {
    const strip = document.createElement('div');
    strip.className = 'tool-ramp';
    colors.forEach(function (color, index) {
      const stop = document.createElement('span');
      stop.className = 'tool-ramp-stop';
      stop.style.background = 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
      stop.title = '#' + (index + 1) + ' ' + hex(color);
      strip.appendChild(stop);
    });
    return strip;
  }

  function contrastBadge(ratio) {
    const badge = document.createElement('span');
    if (ratio >= 7) {
      badge.className = 'tool-badge tool-badge--pass';
      badge.textContent = 'AAA';
    } else if (ratio >= 4.5) {
      badge.className = 'tool-badge tool-badge--pass';
      badge.textContent = 'AA';
    } else if (ratio >= 1.5) {
      badge.className = 'tool-badge';
      badge.textContent = 'OK';
    } else {
      badge.className = 'tool-badge tool-badge--warn';
      badge.textContent = 'Close';
    }
    return badge;
  }

  // Downscale the proof once, then map the small buffer for each simulation:
  // four canvases of at most 240px are cheap and the full-size proof never has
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

  function cvdFigure(canvas, caption) {
    const wrap = document.createElement('figure');
    wrap.className = 'tool-cvd-card';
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
        build: function (body) {
          body.appendChild(Dialog.empty('Switch to a palette with at least two inks first.'));
        },
        actions: [],
      });
      return true;
    }

    const audit = Core.auditPalette(palette.colors);
    const info = app.state ? app.state() : {};
    const pairs = audit.pairs.slice().sort(function (a, b) { return a.ratio - b.ratio; });

    Dialog.open({
      id: 'ink-check',
      size: 'wide',
      kicker: 'Plugins · Ink Check',
      title: 'Ink Check',
      note: 'WCAG contrast ratios across every pair of inks, flagging pairs under 1.5:1, plus colour-vision simulations of the live proof.',
      build: function (body) {
        body.appendChild(Dialog.statStrip([
          { label: 'Inks', value: String(audit.colors.length) },
          { label: 'Lowest', value: audit.min.toFixed(2) + ':1', warn: audit.min < 1.5 },
          { label: 'Highest', value: audit.max.toFixed(2) + ':1' },
          { label: 'Close (<1.5:1)', value: String(audit.low.length), warn: audit.low.length > 0 },
        ]));

        body.appendChild(rampStrip(audit.colors));

        let filterMode = 'all';
        body.appendChild(Dialog.sectionHead('Contrast pairs', pairs.length + ' total · lowest first'));
        body.appendChild(Dialog.segmented('Show pairs', [
          { value: 'all', label: 'All pairs (' + pairs.length + ')' },
          { value: 'close', label: 'Close only (' + audit.low.length + ')' },
        ], filterMode, function (next) {
          filterMode = next;
          drawPairs();
        }));

        const list = document.createElement('div');
        list.className = 'tool-pair-list';
        body.appendChild(list);

        const capNote = document.createElement('p');
        capNote.className = 'tool-status';
        capNote.hidden = true;
        body.appendChild(capNote);

        function drawPairs() {
          list.textContent = '';
          const visible = filterMode === 'close'
            ? pairs.filter(function (pair) { return pair.ratio < 1.5; })
            : pairs;
          if (!visible.length) {
            list.appendChild(Dialog.empty('No ink pairs fall below 1.5:1.'));
            capNote.hidden = true;
            return;
          }
          visible.slice(0, PAIR_ROWS).forEach(function (pair) {
            const cA = audit.colors[pair.a];
            const cB = audit.colors[pair.b];
            const row = document.createElement('div');
            row.className = 'tool-pair-row' + (pair.ratio < 1.5 ? ' is-close' : '');

            const sample = document.createElement('span');
            sample.className = 'tool-pair-sample';
            sample.style.color = 'rgb(' + cA.join(',') + ')';
            sample.style.background = 'rgb(' + cB.join(',') + ')';
            sample.textContent = 'Aa';
            sample.setAttribute('aria-hidden', 'true');

            const inks = document.createElement('div');
            inks.className = 'tool-pair-inks';
            const chipA = document.createElement('span');
            chipA.className = 'tool-swatch';
            chipA.style.background = 'rgb(' + cA.join(',') + ')';
            const chipB = document.createElement('span');
            chipB.className = 'tool-swatch';
            chipB.style.background = 'rgb(' + cB.join(',') + ')';
            inks.appendChild(chipA);
            inks.appendChild(chipB);
            inks.appendChild(document.createTextNode(inkLabel(audit.colors, pair.a) + ' ↔ ' + inkLabel(audit.colors, pair.b)));

            const ratio = document.createElement('span');
            ratio.className = 'tool-pair-ratio';
            ratio.textContent = pair.ratio.toFixed(2) + ':1';

            row.appendChild(sample);
            row.appendChild(inks);
            row.appendChild(ratio);
            row.appendChild(contrastBadge(pair.ratio));
            list.appendChild(row);
          });
          if (visible.length > PAIR_ROWS) {
            capNote.textContent = 'Showing the ' + PAIR_ROWS + ' closest of ' + visible.length + ' pairs.';
            capNote.hidden = false;
          } else {
            capNote.hidden = true;
          }
        }
        drawPairs();

        if (typeof app.proofImage === 'function') {
          const proof = app.proofImage();
          body.appendChild(Dialog.sectionHead('Colour-vision simulations', 'Machado/Brettel estimate'));
          if (proof) {
            const grid = document.createElement('div');
            grid.className = 'tool-cvd-grid';
            grid.appendChild(cvdFigure(proofPreview(proof, null), 'As printed'));
            CVD_KINDS.forEach(function (kind) {
              grid.appendChild(cvdFigure(proofPreview(proof, kind), CVD_LABELS[kind]));
            });
            body.appendChild(grid);
          } else {
            body.appendChild(Dialog.empty('Open a proof to see the colour-vision previews.'));
          }
        }
      },
      actions: [{
        label: 'Save report',
        primary: true,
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
