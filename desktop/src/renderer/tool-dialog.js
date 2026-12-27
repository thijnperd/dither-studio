/* tool-dialog.js - the one window the small plugin tools share.
 *
 * The Ink Extractor and the Color Scheme Maker are big enough to own a marked-up
 * dialog in index.html. The print and ink tools share one modal shell so they
 * inherit the same backdrop, card, header, scroll body, footer, focus trap,
 * Escape and backdrop dismissal, and consistent form primitives.
 *
 * Exposes: window.DitherToolDialog - { open, close, isOpen, saveCanvas,
 * saveBlob, canvasFor, field, note, slider, segmented, toggle, sectionHead,
 * statStrip, empty, fillSlider, current, isOpenFor }.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  if (!Core) return;

  let overlay = null;
  let body = null;
  let status = null;
  let restoreFocus = null;
  let current = null;
  let currentId = '';
  let currentOnClose = null;

  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function close() {
    if (!overlay) return;
    const onClose = currentOnClose;
    currentOnClose = null;
    if (typeof onClose === 'function') {
      try { onClose(); } catch (err) { /* closing teardown must not block dismissal */ }
    }
    const card = overlay;
    card.classList.remove('is-in');
    card.hidden = true;
    if (global.DitherModal) global.DitherModal.markClosed(card);
    if (card.parentNode) card.parentNode.removeChild(card);
    if (restoreFocus && restoreFocus.focus) {
      try { restoreFocus.focus(); } catch (err) { /* the opener may be gone */ }
    }
    restoreFocus = null;
    overlay = null;
    body = null;
    status = null;
    current = null;
    currentId = '';
  }

  function isOpen() {
    return !!overlay && !overlay.hidden;
  }

  function setStatus(text) {
    if (status) status.textContent = text || '';
  }

  // One file in, one save dialog out: the desktop bridge when there is one,
  // otherwise the browser's own download.
  function saveBlob(blob, filename) {
    if (!blob) return;
    if (global.ditherDesktop && global.ditherDesktop.saveBlob) {
      blob.arrayBuffer().then(function (data) {
        return global.ditherDesktop.saveBlob({
          name: filename,
          mime: blob.type || 'application/octet-stream',
          data: data,
        });
      }).catch(function () { setStatus('That file could not be saved'); });
      return;
    }
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  function saveCanvas(canvas, filename) {
    if (!canvas || typeof canvas.toBlob !== 'function') return;
    canvas.toBlob(function (blob) {
      if (!blob) { setStatus('That image could not be encoded'); return; }
      saveBlob(blob, filename);
    }, 'image/png');
  }

  // An RGBA buffer to a canvas, the one conversion every tool needs.
  function canvasFor(image) {
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, image.width);
    canvas.height = Math.max(1, image.height);
    const context = canvas.getContext('2d');
    if (image.data) {
      const data = image.data instanceof Uint8ClampedArray
        ? image.data
        : new Uint8ClampedArray(image.data);
      context.putImageData(new ImageData(data, canvas.width, canvas.height), 0, 0);
    }
    return canvas;
  }

  function field(label, control, hintText) {
    const wrap = node('label', 'field');
    const head = document.createElement('span');
    head.appendChild(node('span', '', label));
    wrap.appendChild(head);
    wrap.appendChild(control);
    if (hintText) wrap.appendChild(node('small', 'field-note', hintText));
    return wrap;
  }

  function note(text) {
    return node('p', 'pimport-note', text);
  }

  function fillSlider(range) {
    if (!range) return;
    const min = parseFloat(range.min || '0');
    const max = parseFloat(range.max || '100');
    const value = parseFloat(range.value || '0');
    const pct = max > min ? Math.max(0, Math.min(100, ((value - min) / (max - min)) * 100)) : 0;
    range.style.setProperty('--fill', pct.toFixed(2) + '%');
  }

  function slider(label, opts) {
    const cfg = opts || {};
    const format = typeof cfg.format === 'function' ? cfg.format : function (v) { return String(v); };
    const wrap = node('label', 'field tool-slider');
    const head = document.createElement('span');
    head.appendChild(node('span', 'tool-field-name', label));
    const em = document.createElement('em');
    head.appendChild(em);
    wrap.appendChild(head);

    const input = document.createElement('input');
    input.type = 'range';
    if (cfg.id) input.id = cfg.id;
    input.min = String(cfg.min !== undefined ? cfg.min : 0);
    input.max = String(cfg.max !== undefined ? cfg.max : 100);
    input.step = String(cfg.step !== undefined ? cfg.step : 1);
    input.value = String(cfg.value !== undefined ? cfg.value : input.min);
    wrap.appendChild(input);

    function sync(val) {
      const next = Number(val !== undefined ? val : input.value);
      const formatted = format(next);
      em.textContent = formatted;
      input.setAttribute('aria-valuetext', formatted);
      fillSlider(input);
    }

    sync(input.value);
    input.addEventListener('input', function () {
      sync(input.value);
      if (typeof cfg.onInput === 'function') cfg.onInput(Number(input.value));
    });
    if (typeof cfg.onChange === 'function') {
      input.addEventListener('change', function () { cfg.onChange(Number(input.value)); });
    }

    wrap.input = input;
    wrap.output = em;
    wrap.set = function (val) {
      input.value = String(val);
      sync(input.value);
    };
    wrap.setDisabled = function (disabled) {
      input.disabled = !!disabled;
      wrap.classList.toggle('is-disabled', !!disabled);
    };
    return wrap;
  }

  function segmented(label, options, value, onChange) {
    const wrap = node('div', 'field tool-seg-field');
    const head = document.createElement('span');
    head.appendChild(node('span', 'tool-field-label', label));
    wrap.appendChild(head);

    const group = node('div', 'seg tool-seg');
    group.setAttribute('role', 'radiogroup');
    group.setAttribute('aria-label', label);
    wrap.appendChild(group);

    let currentVal = value;
    const buttons = (options || []).map(function (opt) {
      const btn = node('button', 'seg-btn', opt.label);
      btn.type = 'button';
      btn.setAttribute('role', 'radio');
      btn.dataset.value = String(opt.value);
      if (opt.disabled) btn.disabled = true;
      group.appendChild(btn);
      return btn;
    });

    function paint(focusValue) {
      let hasFocusable = false;
      buttons.forEach(function (btn) {
        const selected = !btn.disabled && btn.dataset.value === String(currentVal);
        btn.classList.toggle('is-on', selected);
        btn.setAttribute('aria-checked', selected ? 'true' : 'false');
        if (selected) hasFocusable = true;
      });
      let firstAssigned = false;
      buttons.forEach(function (btn) {
        if (btn.disabled) {
          btn.tabIndex = -1;
          return;
        }
        const selected = btn.dataset.value === String(currentVal);
        if (hasFocusable) {
          btn.tabIndex = selected ? 0 : -1;
        } else if (!firstAssigned) {
          btn.tabIndex = 0;
          firstAssigned = true;
        } else {
          btn.tabIndex = -1;
        }
        if (focusValue && selected) btn.focus();
      });
    }

    function pick(nextVal, shouldFocus) {
      const target = buttons.find(function (btn) { return btn.dataset.value === String(nextVal) && !btn.disabled; });
      if (!target) return;
      currentVal = target.dataset.value;
      paint(!!shouldFocus);
      if (typeof onChange === 'function') onChange(currentVal);
    }

    buttons.forEach(function (btn, idx) {
      btn.addEventListener('click', function () {
        if (btn.disabled) return;
        pick(btn.dataset.value, false);
      });
      btn.addEventListener('keydown', function (event) {
        const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
          : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
        if (!step) return;
        event.preventDefault();
        for (let i = 1; i <= buttons.length; i++) {
          const candidate = buttons[(idx + i * step + buttons.length) % buttons.length];
          if (candidate && !candidate.disabled) {
            pick(candidate.dataset.value, true);
            break;
          }
        }
      });
    });

    paint(false);
    wrap.set = function (nextVal) {
      currentVal = nextVal;
      paint(false);
    };
    wrap.setOptionDisabled = function (optVal, disabled) {
      buttons.forEach(function (btn) {
        if (btn.dataset.value === String(optVal)) btn.disabled = !!disabled;
      });
      paint(false);
    };
    return wrap;
  }

  function toggle(label, checked, onChange, hint) {
    const wrap = node('label', 'tool-check');
    const copy = node('span', 'tool-check-copy');
    copy.appendChild(node('strong', '', label));
    if (hint) copy.appendChild(node('small', '', hint));
    const input = document.createElement('input');
    input.type = 'checkbox';
    input.checked = !!checked;
    input.addEventListener('change', function () {
      if (typeof onChange === 'function') onChange(input.checked);
    });
    wrap.appendChild(copy);
    wrap.appendChild(input);
    wrap.checkbox = input;
    wrap.setDisabled = function (disabled) {
      input.disabled = !!disabled;
      wrap.classList.toggle('is-disabled', !!disabled);
    };
    return wrap;
  }

  function sectionHead(title, meta) {
    const head = node('div', 'tool-sec-head');
    head.appendChild(node('span', 'tool-sec-title', title));
    if (meta !== undefined && meta !== '') head.appendChild(node('span', 'tool-sec-meta', String(meta)));
    return head;
  }

  function statStrip(items) {
    const strip = node('div', 'tool-stats');
    function fill(list) {
      strip.textContent = '';
      (list || []).forEach(function (item) {
        const cell = node('div', 'tool-stat' + (item.warn ? ' is-warn' : ''));
        cell.appendChild(node('span', 'tool-stat-label', item.label));
        cell.appendChild(node('strong', 'tool-stat-value', item.value));
        strip.appendChild(cell);
      });
    }
    fill(items);
    strip.update = fill;
    return strip;
  }

  function empty(message) {
    return node('p', 'tool-empty', message);
  }

  function open(spec) {
    const tool = spec || {};
    if (isOpen()) close();
    closeOthers();

    overlay = node('div', 'pimport');
    overlay.id = 'tool-dialog';
    overlay.hidden = true;
    const card = node('section', 'pimport-card' + (tool.size === 'wide' ? ' tool-card--wide' : ''));
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'tool-dialog-title');

    const head = node('header', 'pimport-head');
    const copy = node('div', 'pimport-head-copy');
    copy.appendChild(node('span', 'pimport-kicker', tool.kicker || 'Plugins · ' + (tool.title || 'Tool')));
    const titleEl = node('h2', 'pimport-title', tool.title || 'Tool');
    titleEl.id = 'tool-dialog-title';
    copy.appendChild(titleEl);
    if (tool.note) copy.appendChild(node('p', 'pimport-note', tool.note));
    head.appendChild(copy);
    const x = node('button', 'modal-close');
    x.type = 'button';
    x.title = 'Close (Esc)';
    x.setAttribute('aria-label', 'Close ' + (tool.title || 'tool'));
    const xGlyph = node('span', 'ui-glyph ui-glyph--sm');
    xGlyph.style.setProperty('--ui-icon', "url('../assets/icons/x.svg')");
    xGlyph.setAttribute('aria-hidden', 'true');
    x.appendChild(xGlyph);
    x.addEventListener('click', close);
    const switcher = node('button', 'btn', 'Switch plugin…');
    switcher.type = 'button';
    switcher.dataset.switchPlugin = '';
    head.appendChild(switcher);
    head.appendChild(x);
    card.appendChild(head);

    body = node('div', 'pimport-body');
    card.appendChild(body);

    const foot = node('footer', 'pimport-foot');
    status = node('span', 'pimport-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    foot.appendChild(status);
    const actions = node('span', 'pimport-actions');
    const actionButtons = [];
    const handle = {
      root: overlay,
      body: body,
      close: close,
      setStatus: setStatus,
      saveCanvas: saveCanvas,
      saveBlob: saveBlob,
      canvasFor: canvasFor,
      setActionDisabled: function (index, disabled) {
        const btn = actionButtons[index];
        if (btn) btn.disabled = !!disabled;
      },
    };
    (tool.actions || []).forEach(function (action) {
      const button = node('button', 'btn' + (action.primary ? ' btn-primary' : ''), action.label);
      button.type = 'button';
      if (action.disabled) button.disabled = true;
      button.addEventListener('click', function () {
        if (typeof action.onClick === 'function') action.onClick(handle, button);
      });
      actionButtons.push(button);
      actions.appendChild(button);
    });
    const done = node('button', 'btn', 'Close');
    done.type = 'button';
    done.addEventListener('click', close);
    actions.appendChild(done);
    foot.appendChild(actions);
    card.appendChild(foot);

    overlay.appendChild(card);
    document.body.appendChild(overlay);

    if (global.DitherModal && global.DitherModal.bindBackdropDismiss) {
      global.DitherModal.bindBackdropDismiss(overlay, close);
    } else {
      overlay.addEventListener('pointerdown', function (event) {
        if (event.target === overlay) close();
      });
    }
    overlay.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        close();
        return;
      }
      if (event.key === 'Tab' && global.DitherModal) global.DitherModal.trapFocus(overlay, event);
    });

    currentOnClose = typeof tool.onClose === 'function' ? tool.onClose : null;

    // A tool that throws while building must not leave a half-made overlay in
    // the document: put it away before passing the error on.
    try {
      if (typeof tool.build === 'function') tool.build(body, handle);
    } catch (err) {
      close();
      throw err;
    }
    currentId = String(tool.id || '');
    overlay.hidden = false;
    restoreFocus = document.activeElement;
    if (global.DitherModal) global.DitherModal.markOpen(overlay);
    if (global.requestAnimationFrame) {
      const opening = overlay;
      global.requestAnimationFrame(function () {
        // The window can be closed before the first paint (a double click on
        // Use, or a test that closes it at once); the frame must not touch a
        // dialog that is already gone.
        if (opening !== overlay) return;
        opening.classList.add('is-in');
        const first = opening.querySelector('.pimport-body :is(button,input,select,textarea):not(:disabled)')
          || opening.querySelector('button');
        if (first && first.focus) first.focus();
      });
    }
    current = handle;
    return handle;
  }

  // One tool at a time: the app's other dialogs all put each other away.
  function closeOthers() {
    ['DitherPalette', 'DitherPaletteImport', 'DitherColorScheme', 'DitherPaletteManager',
      'DitherInkExtractor', 'DitherPlugins', 'DitherHelp', 'DitherFeatureMenu'].forEach(function (name) {
      const api = global[name];
      if (api && typeof api.isOpen === 'function' && api.isOpen() && typeof api.close === 'function') api.close();
    });
  }

  global.DitherToolDialog = {
    open: open,
    close: close,
    isOpen: isOpen,
    saveCanvas: saveCanvas,
    saveBlob: saveBlob,
    canvasFor: canvasFor,
    field: field,
    note: note,
    slider: slider,
    segmented: segmented,
    toggle: toggle,
    sectionHead: sectionHead,
    statStrip: statStrip,
    empty: empty,
    fillSlider: fillSlider,
    current: function () { return current; },
    isOpenFor: function (id) { return isOpen() && currentId === String(id || ''); },
  };
}(typeof window !== 'undefined' ? window : globalThis));
