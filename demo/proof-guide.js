/* Shared by the web and desktop docks. These small prints use the same local
 * engine as the proof. Only the two explicit apply actions touch the recipe. */
(function () {
  'use strict';

  const $ = id => document.getElementById(id);
  const D = window.DitherLib;

  function print(canvas, source, settings) {
    const result = D.process(source, settings);
    canvas.width = result.width;
    canvas.height = result.height;
    canvas.getContext('2d').putImageData(new ImageData(result.data, result.width, result.height), 0, 0);
  }

  // Bound both working dimensions, even for panoramas. Sample the whole frame,
  // so comparisons show the same composition as the work on the stage.
  function sample(image) {
    const scale = Math.min(1, 200 / image.width, 150 / image.height);
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const data = new Uint8ClampedArray(width * height * 4);
    for (let y = 0; y < height; y++) {
      const row = Math.floor((y + 0.5) * image.height / height) * image.width;
      for (let x = 0; x < width; x++) {
        const offset = (row + Math.floor((x + 0.5) * image.width / width)) * 4;
        data.set(image.data.subarray(offset, offset + 4), (y * width + x) * 4);
      }
    }
    return { data, width, height };
  }

  function install({ presets, applyPreset, effects, recipe, effect, addEffect, jump }) {
    const looks = document.createElement('div');
    looks.className = 'first-print';
    looks.innerHTML = `
      <div class="guide-line"><strong>Try a recipe</strong>
        <button type="button" class="guide-link" data-go="preset">All presets</button>
      </div>
      <div id="proof-strips"></div>
      <p class="hint" id="recipe-tip" role="status">Pick a look to replace the current settings. Hold Compare to see the original.</p>
      <div class="guide-line">
        <button type="button" class="guide-link" data-go="press">Adjust pattern</button>
        <button type="button" class="guide-link" data-go="effects">Try effects</button>
        <button type="button" class="guide-link" data-go="motion">Video tools</button>
      </div>`;
    $('g-source').querySelector('.group-body').append(looks);
    const initialTip = $('recipe-tip').textContent;
    looks.querySelectorAll('[data-go]').forEach(button => {
      button.addEventListener('click', () => {
        jump(button.dataset.go);
        if (button.dataset.go === 'effects' && !trial.hidden) {
          trial.open = true;
          choice.focus({ preventScroll: true });
        }
      });
    });

    const tips = {
      newsprint: 'Newsprint turns tone into dots. Try a larger pixel size in Press.',
      riso: 'Riso Poster uses warm inks. Change the palette in Press or save with Export PNG.',
      vhs: 'VHS Decay splits the colours. Adjust the scanlines in Effects.'
    };
    const strips = Object.keys(tips).map(id => {
      const preset = presets.find(item => item.id === id);
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'proof-strip';
      button.dataset.recipe = id;
      const canvas = document.createElement('canvas');
      canvas.setAttribute('aria-hidden', 'true');
      button.append(canvas, preset.name);
      button.addEventListener('click', () => {
        applyPreset(id);
        $('recipe-tip').textContent = tips[id];
      });
      $('proof-strips').append(button);
      return { canvas, preset };
    });

    const trial = document.createElement('details');
    trial.id = 'effect-trial';
    trial.innerHTML = `
      <summary>Preview an effect</summary>
      <div class="trial-body">
        <select id="trial-choice" aria-label="Effect to preview" aria-describedby="trial-tip"></select>
        <p class="hint" id="trial-tip"></p>
        <div class="trial-prints">
          <figure><canvas></canvas><figcaption>Current</figcaption></figure>
          <figure><canvas></canvas><figcaption>With effect</figcaption></figure>
        </div>
        <div class="trial-actions">
          <label class="field"><span>Amount <em id="trial-value"></em></span>
            <input type="range" id="trial-amount" min="1" max="100" value="60">
          </label>
          <button id="trial-add" type="button" class="btn btn-primary">Add to stack</button>
        </div>
        <p class="hint">Small proof before type and masks. Close to discard the preview.</p>
      </div>`;
    $('effect-add').closest('label').before(trial);
    const choice = $('trial-choice');
    const amount = $('trial-amount');
    const [before, after] = trial.querySelectorAll('canvas');
    let source;
    let pending;
    function draw() {
      pending = null;
      if (!source || !trial.open || !choice.value || !trial.clientWidth) return;
      const meta = effects().find(item => item.id === choice.value);
      if (!meta) return;
      const current = recipe();
      const next = effect(choice.value, Number(amount.value));
      print(before, source, current);
      print(after, source, { ...current, glitches: current.glitches.concat(next) });
      $('trial-value').textContent = amount.value + '%';
      $('trial-tip').textContent = meta.hint.charAt(0).toUpperCase() + meta.hint.slice(1) + '.';
    }
    function refresh() {
      if (source && trial.open && !pending) pending = requestAnimationFrame(draw);
    }
    function choices() {
      const previous = choice.value || 'aberration';
      const active = recipe().glitches;
      const available = effects().filter(item => !active.some(row => row.id === item.id));
      choice.replaceChildren(...available.map(item => new Option(item.name, item.id)));
      if (available.some(item => item.id === previous)) choice.value = previous;
      trial.hidden = !available.length || !source;
      refresh();
    }
    function setSource(image) {
      source = image && sample(image);
      $('recipe-tip').textContent = initialTip;
      looks.hidden = !source;
      choices();
      if (!source) return;
      strips.forEach(({ canvas, preset }) => print(canvas, source, preset.settings));
    }
    choice.addEventListener('change', refresh);
    amount.addEventListener('input', refresh);
    $('trial-add').addEventListener('click', () => {
      const id = choice.value;
      if (!id) return;
      trial.open = false;
      addEffect(id, Number(amount.value));
      const control = $('effect-list').querySelector('[data-effect="' + id + '"] input[type="range"]');
      if (control) {
        control.focus({ preventScroll: true });
        control.scrollIntoView({ block: 'center', behavior: 'instant' });
      }
    });
    [trial, $('video-example')].forEach(details => {
      details.addEventListener('toggle', () => {
        if (!details.open) return;
        const box = details.getBoundingClientRect();
        const rail = $('rail').getBoundingClientRect();
        if (box.bottom > rail.bottom || box.top < rail.top) {
          details.scrollIntoView({ block: 'start', behavior: 'instant' });
        }
        refresh();
      });
    });
    $('rail').addEventListener('change', refresh);
    window.addEventListener('ds:ui', refresh);
    return { setSource, choices, refresh };
  }

  // One index for both shells. Keep the primary print path together even
  // though the scrolling rail preserves the order of the precision controls.
  function navigation({ groups, setGroup, groupOpen, select }) {
    const rail = $('rail');
    const strip = $('jump');
    const buttons = new Map();
    const descriptions = {
      source: 'Open an image or try a sample', press: 'Pattern, palette and pixel size',
      effects: 'Preview, add and reorder effects', preset: 'Apply, save and load recipes',
      tone: 'Brightness, contrast and levels', ink: 'Tone maps and transparency',
      detail: 'Sharpen, denoise and blur', glow: 'Radius and intensity',
      layers: 'Select subjects and edit masks', motion: 'Video, webcam and recording',
      type: 'Characters and text export', learn: 'Guided lessons'
    };
    let pinned;
    function mark() {
      if (pinned && $('g-' + pinned).hidden) pinned = null;
      let current = pinned || 'source';
      if (!pinned && rail.clientHeight) {
        const top = rail.getBoundingClientRect().top + 8;
        groups.forEach(({ id }) => {
          const group = $('g-' + id);
          if (!group.hidden && group.getBoundingClientRect().top <= top) current = id;
        });
      }
      buttons.forEach((button, id) => {
        button.setAttribute('aria-current', id === current ? 'true' : 'false');
      });
      select(current);
    }
    function reveal(id) {
      const group = $('g-' + id);
      if (!group || group.hidden) return;
      pinned = id;
      rail.scrollTo({
        top: rail.scrollTop + group.getBoundingClientRect().top - rail.getBoundingClientRect().top,
        behavior: 'instant'
      });
      mark();
    }
    function jump(id) {
      setGroup(id, true);
      reveal(id);
      $('g-' + id).querySelector('.group-head').focus({ preventScroll: true });
    }
    const order = !$('g-layers')
      ? ['source', 'press', 'effects', 'preset', 'motion', 'tone', 'ink', 'detail', 'glow', 'type']
      : Object.keys(descriptions);
    order.forEach(id => {
      const item = groups.find(group => group.id === id);
      if (!item) return;
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'jump-chip';
      button.dataset.target = id;
      button.title = descriptions[id];
      button.textContent = item.name;
      button.setAttribute('aria-description', button.title);
      button.setAttribute('aria-controls', 'g-' + id);
      button.addEventListener('click', () => jump(id));
      strip.append(button);
      buttons.set(id, button);
      const head = $('g-' + id).querySelector('.group-head');
      head.addEventListener('click', () => setGroup(id, !groupOpen(id)));
    });
    strip.addEventListener('keydown', event => {
      const items = Array.from(buttons.values()).filter(button => !button.hidden);
      const index = items.indexOf(event.target);
      if (index < 0 || event.altKey || event.ctrlKey || event.metaKey) return;
      const last = items.length - 1;
      const columns = items.filter(item => item.offsetTop === items[0].offsetTop).length;
      const destinations = {
        ArrowUp: Math.max(0, index - columns), ArrowDown: Math.min(last, index + columns),
        Home: 0, End: last, ArrowLeft: index ? index - 1 : last,
        ArrowRight: index === last ? 0 : index + 1
      };
      if (!Object.hasOwn(destinations, event.key)) return;
      event.preventDefault();
      items[destinations[event.key]].focus();
    });
    // Clicking a control near the bottom used to highlight a different panel
    // above it. Follow the control until the next deliberate scroll.
    ['focusin', 'pointerdown'].forEach(type => rail.addEventListener(type, event => {
      const group = event.target.closest('.group');
      if (!group) return;
      pinned = group.dataset.group;
      mark();
    }));
    ['wheel', 'touchmove'].forEach(type => rail.addEventListener(type, () => {
      pinned = null;
    }, { passive: true }));
    rail.addEventListener('scroll', () => {
      if (pinned) {
        const box = $('g-' + pinned).getBoundingClientRect();
        const view = rail.getBoundingClientRect();
        if (box.bottom <= view.top || box.top >= view.bottom) pinned = null;
      }
      mark();
    });
    return { mark, reveal, jump };
  }

  window.ProofGuide = { install, navigation };
}());
