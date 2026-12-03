/* foundry-setting.js - Type layout for the Foundry (Foundry Setting plugin).
 *
 * Glyph Foundry owns the character sets; this tool owns where the block sits on
 * the paper. Margin, alignment, leading and tracking are part of the Type state,
 * so a preset written by schema 2 carries them beside the set. At the defaults
 * (0, left, 1, 1) the proof is exactly the full-frame grid it always was.
 *
 * Exposes: window.DitherFoundrySetting - { open, close, isOpen }.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  const Dialog = global.DitherToolDialog;
  if (!Core || !Dialog) return;

  function open() {
    const app = global.DS;
    if (!app || typeof app.textLayout !== 'function') return false;

    // A layout is only visible while there is type to lay out, so the tool
    // turns Type mode on rather than editing settings the proof cannot show.
    const wasOn = !!(app.state && app.state().textMode);
    if (!wasOn && typeof app.setTextMode === 'function') app.setTextMode(true);

    const state = app.textLayout();
    let draft = Object.assign({}, state);

    Dialog.open({
      id: 'foundry-setting',
      size: 'wide',
      kicker: 'Plugins · Foundry Setting',
      title: 'Foundry Setting',
      note: 'Set margins, alignment, leading and tracking for Type mode and Glyph Foundry proofs. Defaults (0%, left, 1.00×) match the full-frame grid.',
      build: function (body) {
        const info = app.state ? app.state() : {};
        const rampMeta = app.catalogues && Array.isArray(app.catalogues.TEXT_RAMPS)
          ? app.catalogues.TEXT_RAMPS.find(function (r) { return r.id === info.textRamp; })
          : null;
        const glyphs = (rampMeta && rampMeta.chars ? rampMeta.chars.trim() : '') || '.:;+=xX$@';

        const split = document.createElement('div');
        split.className = 'tool-split';

        const stage = document.createElement('div');
        stage.className = 'tool-stage';
        const figure = document.createElement('figure');
        figure.className = 'tool-figure';
        const specimen = document.createElement('canvas');
        specimen.className = 'tool-canvas';
        specimen.width = 340;
        specimen.height = 250;
        specimen.setAttribute('role', 'img');
        specimen.setAttribute('aria-label', 'Live type layout specimen');
        const caption = document.createElement('figcaption');
        figure.appendChild(specimen);
        figure.appendChild(caption);
        stage.appendChild(figure);

        function paintSpecimen() {
          const ctx = specimen.getContext('2d');
          const cs = getComputedStyle(document.body);
          const bg = cs.getPropertyValue('--well').trim() || '#090b0f';
          const edge = cs.getPropertyValue('--edge').trim() || '#353d52';
          const accent = cs.getPropertyValue('--accent').trim() || '#84a9ff';
          const text = cs.getPropertyValue('--text').trim() || '#eef0f6';
          const w = specimen.width;
          const h = specimen.height;

          ctx.fillStyle = bg;
          ctx.fillRect(0, 0, w, h);

          const mx = Math.round((draft.margin / 100) * w);
          const my = Math.round((draft.margin / 100) * h);
          const boxW = Math.max(24, w - mx * 2);
          const boxH = Math.max(24, h - my * 2);

          if (draft.margin > 0) {
            ctx.save();
            ctx.strokeStyle = accent;
            ctx.lineWidth = 1;
            ctx.setLineDash([4, 4]);
            ctx.strokeRect(mx + 0.5, my + 0.5, boxW - 1, boxH - 1);
            ctx.restore();
          } else {
            ctx.strokeStyle = edge;
            ctx.strokeRect(0.5, 0.5, w - 1, h - 1);
          }

          const cell = 15;
          const stepX = Math.max(4, cell * draft.tracking);
          const stepY = Math.max(6, cell * draft.leading);
          const cols = Math.max(1, Math.floor(boxW / stepX));
          const rows = Math.max(1, Math.min(18, Math.floor(boxH / stepY)));
          const blockH = rows * stepY;
          const startY = my + Math.max(0, (boxH - blockH) / 2) + stepY * 0.5;

          ctx.save();
          ctx.beginPath();
          ctx.rect(mx, my, boxW, boxH);
          ctx.clip();
          ctx.fillStyle = text;
          ctx.font = '13px monospace';
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'center';

          for (let r = 0; r < rows; r++) {
            const lineCols = r === rows - 1 ? Math.max(2, Math.round(cols * 0.65)) : cols;
            const lineW = lineCols * stepX;
            const startX = draft.align === 'center' ? mx + (boxW - lineW) / 2
              : draft.align === 'right' ? mx + (boxW - lineW)
              : mx;
            const y = startY + r * stepY;
            for (let c = 0; c < lineCols; c++) {
              const ch = glyphs[(r * 7 + c * 3) % glyphs.length];
              ctx.fillText(ch, startX + (c + 0.5) * stepX, y);
            }
          }
          ctx.restore();

          caption.textContent = draft.align + ' · margin ' + draft.margin + '% · leading ' +
            draft.leading.toFixed(2) + '× · tracking ' + draft.tracking.toFixed(2) + '×';
        }

        const inspector = document.createElement('div');
        inspector.className = 'tool-inspector';

        const readoutPanel = document.createElement('div');
        readoutPanel.className = 'tool-panel';
        readoutPanel.appendChild(Dialog.sectionHead(
          'Active press',
          (info.textRamp || 'ascii') + ' · ' + (info.algorithm || 'press')
        ));
        inspector.appendChild(readoutPanel);

        const alignSeg = Dialog.segmented('Alignment', [
          { value: 'left', label: 'Left' },
          { value: 'center', label: 'Centred' },
          { value: 'right', label: 'Right' },
        ], draft.align, function (val) {
          draft.align = val;
          app.setTextLayout(draft);
          paintSpecimen();
        });
        inspector.appendChild(alignSeg);

        const marginSlider = Dialog.slider('Margin', {
          id: 'foundry-margin',
          min: 0, max: 30, step: 1, value: draft.margin,
          format: function (v) { return v + '%'; },
          onInput: function (value) {
            draft.margin = value;
            app.setTextLayout(draft);
            paintSpecimen();
          },
        });
        inspector.appendChild(marginSlider);

        const leadingSlider = Dialog.slider('Leading', {
          id: 'foundry-leading',
          min: 0.6, max: 2.5, step: 0.05, value: draft.leading,
          format: function (v) { return v.toFixed(2) + '×'; },
          onInput: function (value) {
            draft.leading = value;
            app.setTextLayout(draft);
            paintSpecimen();
          },
        });
        inspector.appendChild(leadingSlider);

        const trackingSlider = Dialog.slider('Tracking', {
          id: 'foundry-tracking',
          min: 0.5, max: 2.5, step: 0.05, value: draft.tracking,
          format: function (v) { return v.toFixed(2) + '×'; },
          onInput: function (value) {
            draft.tracking = value;
            app.setTextLayout(draft);
            paintSpecimen();
          },
        });
        inspector.appendChild(trackingSlider);

        const reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'btn';
        reset.textContent = 'Reset to full frame';
        reset.addEventListener('click', function () {
          draft = { align: 'left', margin: 0, leading: 1, tracking: 1 };
          alignSeg.set(draft.align);
          marginSlider.set(draft.margin);
          leadingSlider.set(draft.leading);
          trackingSlider.set(draft.tracking);
          app.setTextLayout(draft);
          paintSpecimen();
        });
        inspector.appendChild(reset);

        split.appendChild(stage);
        split.appendChild(inspector);
        body.appendChild(split);

        paintSpecimen();
      },
      actions: [{
        label: 'Keep this layout',
        primary: true,
        onClick: function (handle) {
          app.setTextLayout(draft);
          handle.setStatus('Layout kept in the recipe');
          handle.close();
        },
      }],
    });
    return true;
  }

  function close() {
    if (Dialog.isOpenFor('foundry-setting')) Dialog.close();
  }

  function isOpen() { return Dialog.isOpenFor('foundry-setting'); }

  global.DitherFoundrySetting = { open: open, close: close, isOpen: isOpen };
}(typeof window !== 'undefined' ? window : globalThis));
