/* Motion panel shared by the standalone, Pages and desktop shells. */
(function (global) {
  'use strict';
  const D = global.DitherLib;

  // A bevelled tile with known rigid motion. Build the source independently
  // of the press, then print it twice with the actual video render path.
  function example(frame, noise, right) {
    const width = 64, height = 52;
    const source = new ImageData(width, height);
    const motion = D.mergeMotion({
      anchor: right && !noise ? 'transform' : 'screen',
      x: 6, turn: 60, pivotX: 25 / width * 100,
      temporal: right && noise ? 'shimmer' : 'freeze',
    });
    const time = frame / motion.fps;
    const angle = time * Math.PI / 3;
    const c = Math.cos(angle), s = Math.sin(angle);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dx = x + 0.5 - 25 - 6 * time, dy = y + 0.5 - 26;
        const u = c * dx + s * dy, v = -s * dx + c * dy;
        const ax = Math.abs(u), ay = Math.abs(v);
        let shade = 0;
        if (ax < 17 && ay < 15) {
          if (ax - 13 > ay - 11 && ax > 13) shade = u < 0 ? 190 : 48;
          else if (ay > 11) shade = v < 0 ? 244 : 26;
          else shade = u + v < -4 ? 170 : 92;
        }
        const i = (y * width + x) * 4;
        source.data.fill(noise ? 128 : shade, i, i + 3);
        source.data[i + 3] = 255;
      }
    }
    const settings = D.temporalSettings({
      algorithm: noise ? 'random-noise' : 'bayer4', pixelSize: 1, motion,
    }, frame);
    const result = D.process(source, settings);
    // Mark three mask locations after printing. They never enter a recipe.
    if (!noise) {
      const ground = [12, 16, 25], light = [95, 217, 255], dark = [28, 60, 161];
      for (let i = 0; i < result.data.length; i += 4) {
        result.data.set(!source.data[i] ? ground : result.data[i] ? light : dark, i);
      }
      // Project each marker forward so it stays visible even when the
      // nearest-neighbour rotation skips a texel.
      for (const [u, v] of [[-2, -3], [3, 3], [6, -4]]) {
        const x = Math.round(25 + (right ? 6 * time + c * u - s * v : u));
        const y = Math.round(26 + (right ? s * u + c * v : v));
        for (const offset of [0, 1, width, width + 1]) {
          result.data.set([255, 91, 174], (y * width + x + offset) * 4);
        }
      }
    }
    return new ImageData(result.data, width, height);
  }

  function bindExample(box) {
    const play = box.querySelector('button');
    const slider = box.querySelector('input');
    const mode = box.querySelector('select');
    const panels = box.querySelectorAll('canvas');
    const labels = box.querySelectorAll('figcaption');
    let timer;
    function draw() {
      const noise = mode.value === 'noise';
      labels[0].textContent = noise ? 'Frozen' : 'Screen';
      labels[1].textContent = noise ? 'Shimmer' : 'Transform';
      box.querySelector('p').textContent = noise
        ? 'Both use screen coordinates. Only Shimmer changes the seed.'
        : 'Follow the pink dots. Both grids use Frozen, but only the right grid turns with the tile.';
      panels.forEach((canvas, i) => {
        canvas.getContext('2d').putImageData(example(Number(slider.value), noise, i === 1), 0, 0);
      });
    }
    function stop() {
      clearInterval(timer);
      timer = null;
      play.textContent = 'Play';
    }
    slider.oninput = () => { stop(); draw(); };
    mode.onchange = draw;
    box.ontoggle = () => { if (box.open) draw(); else stop(); };
    play.onclick = () => {
      if (timer) return stop();
      play.textContent = 'Pause';
      timer = setInterval(() => {
        if (!box.offsetWidth || document.hidden) return stop();
        slider.value = (Number(slider.value) + 1) % 29;
        draw();
      }, 1000 / 12);
    };
  }

  function bind(video, getSettings) {
    const $ = id => document.getElementById('video-' + id);
    const panel = $('motion');
    const fields = ['x', 'y', 'turn', 'pivotX', 'pivotY'];
    function transport(stats) {
      if (stats.duration) {
        $('seek').max = stats.lastIndex;
        $('seek').value = stats.index;
        $('position').textContent = stats.index;
      }
    }
    function sync() {
      const { motion, algorithm } = getSettings();
      const supported = D.supportsMotion(algorithm);
      const moving = motion.anchor === 'transform';
      $('fps-value').textContent = $('fps').value = video.setFps(motion.fps);
      const stats = video.stats();
      panel.hidden = stats.mode === 'none';
      $('seek-row').hidden = !stats.duration;
      $('temporal').value = motion.temporal;
      $('anchor').value = motion.anchor;
      $('anchor').disabled = !supported;
      $('rates').hidden = !moving || !supported;
      for (const key of fields) $(key).value = motion[key];
      $('scope').textContent = !supported
        ? 'Anchor inactive. Choose an Ordered or Stochastic algorithm in Press.'
        : moving
          ? 'Enter the subject’s speed in this ' + stats.width + ' × ' + stats.height + ' frame. The whole grid moves. No automatic tracking.'
          : 'The grid stays in the frame while the subject moves through it.';
      $('rule').textContent = motion.temporal === 'freeze' ? 'Keep the same seed for the entire clip.'
        : motion.temporal === 'crawl' ? 'Slide tiled patterns one cell per frame.'
        : 'Change the seed each frame. Fixed matrices like Bayer ignore the seed.';
      transport(stats);
    }
    function change(key, value) {
      const settings = getSettings();
      settings.motion = D.mergeMotion({ ...settings.motion, [key]: value });
      sync();
      video.redraw();
    }
    $('fps').oninput = () => change('fps', $('fps').valueAsNumber);
    $('temporal').onchange = () => change('temporal', $('temporal').value);
    $('anchor').onchange = () => change('anchor', $('anchor').value);
    for (const key of fields) $(key).onchange = () => change(key, $(key).valueAsNumber);
    $('seek').oninput = () => {
      $('toggle').textContent = 'Play';
      $('position').textContent = $('seek').value;
      video.seek($('seek').valueAsNumber);
    };
    bindExample($('example'));
    sync();
    return { sync, transport };
  }

  global.DitherMotion = { bind };
})(window);
