/* tool-dialog.js - the one window the small plugin tools share.
 *
 * The Ink Extractor and the Color Scheme Maker are big enough to own a marked-up
 * dialog in index.html. The print and ink tools are smaller than that and there
 * are eight of them, so they build their body in their own module and borrow
 * this shell: the same backdrop, card, head, scroll body and footer the other
 * dialogs use, with the same focus trap, Escape and backdrop dismissal.
 *
 * Exposes: window.DitherToolDialog - { open, close, isOpen, saveCanvas,
 * saveBlob, canvasFor, field, note }.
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

  function node(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  }

  function close() {
    if (!overlay) return;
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
    wrap.appendChild(node('span', '', label));
    wrap.appendChild(control);
    if (hintText) wrap.appendChild(node('small', 'field-note', hintText));
    return wrap;
  }

  function note(text) {
    return node('p', 'pimport-note', text);
  }

  function open(spec) {
    const tool = spec || {};
    if (isOpen()) close();
    closeOthers();

    overlay = node('div', 'pimport');
    overlay.id = 'tool-dialog';
    overlay.hidden = true;
    const card = node('section', 'pimport-card');
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'tool-dialog-title');

    const head = node('header', 'pimport-head');
    const copy = node('div', 'pimport-head-copy');
    copy.appendChild(node('span', 'pimport-kicker', tool.kicker || 'Plugins · ' + (tool.title || 'Tool')));
    copy.appendChild(node('h2', 'pimport-title', tool.title || 'Tool'));
    if (tool.note) copy.appendChild(node('p', 'pimport-note', tool.note));
    head.appendChild(copy);
    const x = node('button', 'modal-close');
    x.type = 'button';
    x.title = 'Close (Esc)';
    x.setAttribute('aria-label', 'Close ' + (tool.title || 'tool'));
    x.addEventListener('click', close);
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
    const handle = {
      root: overlay,
      body: body,
      close: close,
      setStatus: setStatus,
      saveCanvas: saveCanvas,
      saveBlob: saveBlob,
      canvasFor: canvasFor,
    };
    (tool.actions || []).forEach(function (action) {
      const button = node('button', 'btn' + (action.primary ? ' btn-primary' : ''), action.label);
      button.type = 'button';
      if (action.disabled) button.disabled = true;
      button.addEventListener('click', function () {
        if (typeof action.onClick === 'function') action.onClick(handle, button);
      });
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
        const first = opening.querySelector('button, input, select, textarea');
        if (first && first.focus) first.focus();
      });
    }
    current = handle;
    return handle;
  }

  // One tool at a time: the app's other dialogs all put each other away.
  function closeOthers() {
    ['DitherPalette', 'DitherPaletteImport', 'DitherColorScheme', 'DitherPaletteManager',
      'DitherInkExtractor', 'DitherPlugins', 'DitherHelp'].forEach(function (name) {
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
    current: function () { return current; },
    isOpenFor: function (id) { return isOpen() && currentId === String(id || ''); },
  };
}(typeof window !== 'undefined' ? window : globalThis));
