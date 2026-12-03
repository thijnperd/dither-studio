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

  function rampStrip(colors) {
    const ramp = document.createElement('div');
    ramp.className = 'tool-ramp';
    colors.forEach(function (color) {
      const stop = document.createElement('span');
      stop.className = 'tool-ramp-stop';
      stop.style.background = 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
      stop.title = Core.rgbToHex(color);
      ramp.appendChild(stop);
    });
    return ramp;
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
    const palette = app.currentPalette();
    if (!palette || !Array.isArray(palette.colors) || palette.colors.length < 2) {
      Dialog.open({
        id: 'ink-ration',
        kicker: 'Plugins · Ink Ration',
        title: 'Ink Ration',
        note: 'Open a proof on a palette with at least two inks, then ration it down to the number of screens you have.',
        build: function (body) {
          body.appendChild(Dialog.empty('Switch to a palette with at least two inks first.'));
        },
        actions: [],
      });
      return true;
    }

    const original = palette.colors.map(function (color) { return color.slice(); });
    const base = originalCoverage(palette);
    const top = Math.max(2, Math.min(32, original.length));
    let countTarget = Math.min(top, 8);
    let reduced = [];

    Dialog.open({
      id: 'ink-ration',
      size: 'wide',
      kicker: 'Plugins · Ink Ration',
      title: 'Ink Ration',
      note: 'Reduce the palette in the press to the number of screens you can actually print, without inventing a colour.',
      build: function (body, handle) {
        const comparePanel = document.createElement('div');
        comparePanel.className = 'tool-panel';
        comparePanel.appendChild(Dialog.sectionHead('Original', palette.name + ' · ' + original.length + ' inks'));
        comparePanel.appendChild(rampStrip(original));
        const rationHead = Dialog.sectionHead('Rationed', countTarget + ' inks');
        comparePanel.appendChild(rationHead);
        const rationRampHost = document.createElement('div');
        comparePanel.appendChild(rationRampHost);
        body.appendChild(comparePanel);

        const controls = document.createElement('div');
        controls.className = 'tool-row';
        controls.style.alignItems = 'end';

        let sliderControl = null;
        const quickCounts = [2, 4, 8, 16].filter(function (n) { return n <= top; });
        const quickButtons = [];
        if (quickCounts.length > 1) {
          const quickWrap = document.createElement('div');
          quickWrap.className = 'field';
          const qLabel = document.createElement('span');
          qLabel.textContent = 'Quick ration';
          quickWrap.appendChild(qLabel);
          const seg = document.createElement('div');
          seg.className = 'seg';
          seg.setAttribute('role', 'group');
          seg.setAttribute('aria-label', 'Quick ink counts');
          quickCounts.forEach(function (num) {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'seg-btn';
            btn.textContent = String(num);
            btn.dataset.count = String(num);
            btn.addEventListener('click', function () {
              countTarget = num;
              if (sliderControl) sliderControl.set(num);
              draw();
            });
            seg.appendChild(btn);
            quickButtons.push(btn);
          });
          quickWrap.appendChild(seg);
          controls.appendChild(quickWrap);
        }

        sliderControl = Dialog.slider('Inks to keep', {
          min: 2,
          max: top,
          step: 1,
          value: countTarget,
          format: function (v) { return v + ' inks'; },
          onInput: function (val) {
            countTarget = val;
            draw();
          },
        });
        sliderControl.classList.add('tool-grow');
        if (top <= 2) sliderControl.setDisabled(true);
        controls.appendChild(sliderControl);
        body.appendChild(controls);

        body.appendChild(Dialog.sectionHead('Kept inks', base ? 'with proof coverage' : 'open a proof for coverage'));
        const resultGrid = document.createElement('div');
        resultGrid.className = 'tool-ink-grid';
        body.appendChild(resultGrid);

        function draw() {
          reduced = Core.reducePalette(original, countTarget);
          const shares = sharesFor(reduced, base);

          rationRampHost.textContent = '';
          rationRampHost.appendChild(rampStrip(reduced));
          const rationMeta = rationHead.querySelector('.tool-sec-meta');
          if (rationMeta) rationMeta.textContent = reduced.length + ' of ' + original.length + ' inks';

          quickButtons.forEach(function (btn) {
            const active = Number(btn.dataset.count) === reduced.length;
            btn.classList.toggle('is-on', active);
            btn.setAttribute('aria-pressed', active ? 'true' : 'false');
          });

          resultGrid.textContent = '';
          reduced.forEach(function (color, index) {
            const card = document.createElement('div');
            card.className = 'tool-ink-card';

            const head = document.createElement('div');
            head.className = 'tool-ink-card-head';
            const chip = document.createElement('span');
            chip.className = 'tool-swatch';
            chip.style.background = 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
            const hexEl = document.createElement('span');
            hexEl.className = 'tool-ink-card-hex';
            hexEl.textContent = Core.rgbToHex(color);
            head.appendChild(chip);
            head.appendChild(hexEl);
            if (index === 0 || index === reduced.length - 1) {
              const tag = document.createElement('span');
              tag.className = 'tool-ink-card-tag';
              tag.textContent = index === 0 ? 'Darkest' : 'Lightest';
              head.appendChild(tag);
            }
            card.appendChild(head);

            if (shares) {
              const pct = Math.round(shares[index] * 100);
              const share = document.createElement('span');
              share.className = 'tool-ink-card-share';
              share.textContent = pct + '% of proof';
              const meter = document.createElement('div');
              meter.className = 'tool-meter';
              const fill = document.createElement('div');
              fill.className = 'tool-meter-fill';
              fill.style.width = Math.max(2, Math.min(100, pct)) + '%';
              meter.appendChild(fill);
              card.appendChild(share);
              card.appendChild(meter);
            }

            resultGrid.appendChild(card);
          });

          handle.setStatus(reduced.length + ' of ' + original.length + ' inks' +
            (shares ? ' · coverage from current proof' : ''));
        }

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
