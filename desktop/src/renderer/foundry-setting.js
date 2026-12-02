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

  function slider(id, label, min, max, step, value, onChange) {
    const input = document.createElement('input');
    input.type = 'range';
    input.id = id;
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
      kicker: 'Plugins · Foundry Setting',
      title: 'Foundry Setting',
      note: 'Where the character block sits on the page. The set, the font and the inks stay in Type mode and Glyph Foundry; this only sets the margins, the alignment and the spacing.',
      build: function (body) {
        const info = app.state ? app.state() : {};
        const readout = Dialog.note(
          'Setting ' + (info.textRamp || 'ascii') + ' · ' + (info.algorithm || 'current press')
        );
        readout.className = 'tool-status';
        body.appendChild(readout);

        const grid = document.createElement('div');
        grid.className = 'tool-grid tool-grid--two';

        const align = document.createElement('select');
        [['left', 'Left'], ['center', 'Centred'], ['right', 'Right']].forEach(function (pair) {
          const option = document.createElement('option');
          option.value = pair[0];
          option.textContent = pair[1];
          align.appendChild(option);
        });
        align.value = draft.align;
        align.addEventListener('change', function () {
          draft.align = align.value;
          app.setTextLayout(draft);
        });
        grid.appendChild(Dialog.field('Alignment', align));

        grid.appendChild(slider('foundry-margin', 'Margin', 0, 30, 1, draft.margin, function (value) {
          draft.margin = value;
          app.setTextLayout(draft);
        }));
        grid.appendChild(slider('foundry-leading', 'Leading', 0.6, 2.5, 0.05, draft.leading, function (value) {
          draft.leading = value;
          app.setTextLayout(draft);
        }));
        grid.appendChild(slider('foundry-tracking', 'Tracking', 0.5, 2.5, 0.05, draft.tracking, function (value) {
          draft.tracking = value;
          app.setTextLayout(draft);
        }));

        body.appendChild(grid);

        const reset = document.createElement('button');
        reset.type = 'button';
        reset.className = 'btn';
        reset.textContent = 'Reset to the full frame';
        reset.addEventListener('click', function () {
          draft = { align: 'left', margin: 0, leading: 1, tracking: 1 };
          align.value = draft.align;
          ['foundry-margin', 'foundry-leading', 'foundry-tracking'].forEach(function (id) {
            const input = document.getElementById(id);
            if (!input) return;
            if (id === 'foundry-margin') input.value = '0';
            if (id === 'foundry-leading') input.value = '1';
            if (id === 'foundry-tracking') input.value = '1';
            const output = input.parentNode.querySelector('output');
            if (output) output.textContent = input.value;
          });
          app.setTextLayout(draft);
        });
        body.appendChild(reset);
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
