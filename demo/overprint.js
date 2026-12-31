// One editable object layer. Keep the desktop's byte mask and opacity model,
// and composite a copy so a brush stroke cannot mutate the render cache.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const Layers = window.DitherLayers;
  const strip = $('mask-strip');
  const select = $('overprint');
  const erase = $('erase');
  const undo = $('undo-mask');
  const toggle = $('mask');

  function install({ canvas, state, presets, render, collapse }) {
    let layer, last, before, previous, frame;
    let painting = false;
    let imported;
    for (const recipe of presets) select.add(new Option(recipe.name, recipe.id));
    select.value = 'riso';

    function edit(on) {
      painting = on;
      strip.hidden = !on;
      $('studio-actions').hidden = on;
      document.documentElement.classList.toggle('painting', on);
      toggle.setAttribute('aria-expanded', String(on));
      if (on) {
        collapse();
        select.focus({ preventScroll: true });
        $('stat-status').textContent = 'Draw on the proof';
      } else {
        $('stat-status').textContent = 'Ready';
        toggle.focus({ preventScroll: true });
      }
    }

    function reset(next) {
      if (painting) edit(false);
      last = before = previous = null;
      layer = next;
      imported = next?.settings;
      undo.disabled = true;
      erase.setAttribute('aria-pressed', 'false');
      select.querySelector('[value=project]')?.remove();
      if (next) {
        select.add(new Option(next.name, 'project'), 0);
        select.value = 'project';
      } else select.value = 'riso';
    }

    function chosen() {
      return window.DitherLib.mergeSettings(presets.find(p => p.id === select.value)?.settings || imported);
    }

    toggle.onclick = () => {
      if (state.videoOn || !state.source) {
        $('stat-status').textContent = 'Open a still image to paint';
        return;
      }
      edit(true);
    };
    document.addEventListener('keydown', event => {
      if (painting && event.key === 'Escape') edit(false);
    });
    $('done-mask').onclick = () => edit(false);
    select.onchange = () => {
      if (!layer) return;
      layer.settings = chosen();
      if (previous) previous.settings = layer.settings;
      layer.name = select.selectedOptions[0].text;
      if (previous) previous.name = layer.name;
      render(true);
    };
    erase.onclick = () => erase.setAttribute('aria-pressed', String(erase.getAttribute('aria-pressed') !== 'true'));
    undo.onclick = () => {
      layer = previous;
      previous = null;
      undo.disabled = true;
      render(true);
    };
    $('clear-mask').onclick = () => {
      if (!layer) return;
      previous = layer;
      undo.disabled = false;
      layer = null;
      render(true);
    };

    function draw(event) {
      const rect = canvas.getBoundingClientRect();
      const x = (event.clientX - rect.left) / rect.width;
      const y = (event.clientY - rect.top) / rect.height;
      const radius = Math.max(2, 20 * canvas.width / rect.width);
      const start = last || { x, y };
      const count = Math.max(1, Math.ceil(Math.hypot((x - start.x) * rect.width, (y - start.y) * rect.height) / 6));
      for (let i = 1; i <= count; i++) {
        Layers.paintMask(layer.mask, canvas.width, canvas.height,
          start.x + (x - start.x) * i / count, start.y + (y - start.y) * i / count,
          radius, erase.getAttribute('aria-pressed') === 'true' ? 0 : 255);
      }
      last = { x, y };
      if (!frame) frame = requestAnimationFrame(() => { frame = 0; render(true); });
    }

    function end(cancel) {
      if (!last) return;
      if (cancel) layer = before;
      else {
        previous = before;
        undo.disabled = false;
      }
      before = last = null;
      cancelAnimationFrame(frame);
      frame = 0;
      render(true);
    }

    function begin(event) {
      if (!painting) return false;
      before = layer && { ...layer, mask: layer.mask.slice() };
      if (!layer) layer = {
        id: 'obj-1', name: select.selectedOptions[0].text, settings: chosen(),
        visible: true, opacity: 1, inverted: false,
        mask: new Uint8Array(canvas.width * canvas.height),
      };
      draw(event);
      return true;
    }

    function combine(results) {
      const base = results[0];
      if (!layer || !results[1]) return base;
      const data = Layers.compositeLayers(base.data, base.width, base.height, [{
        data: results[1].data, mask: layer.mask,
        maskW: state.source.width, maskH: state.source.height,
        opacity: Math.round(layer.opacity * 100), invert: layer.inverted,
      }]);
      return { ...base, data, colors: Math.max(base.colors, results[1].colors) };
    }

    reset();
    return {
      reset, begin, end, combine,
      move(event) { if (last) draw(event); },
      current: () => layer,
      close() { if (painting) edit(false); },
    };
  }
  window.DitherOverprint = { install };
})();
