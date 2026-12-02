/* reel.js - a looping GIF (Reel plugin).
 *
 * Two ways to make one: drift the seed through N frames, or walk the animation
 * timeline's tracks frame by frame. Both render through the same engine call a
 * still uses, then the frames go to Core.encodeGif, which writes GIF89a bytes
 * in this repository. No library, no network, no downloaded code.
 *
 * Exposes: window.DitherReel - { open, close, isOpen }.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  const Dialog = global.DitherToolDialog;
  if (!Core || !Dialog) return;

  const ID = 'reel';
  const MAX_FRAMES = 48;

  function open() {
    const app = global.DS;
    if (!app || typeof app.sourceImage !== 'function') return false;
    const source = app.sourceImage();
    const base = app.currentSettings ? app.currentSettings() : null;
    const info = app.animationInfo ? app.animationInfo() : null;
    const tracks = info && Array.isArray(info.tracks) ? info.tracks : [];
    const timelineReady = !!info && info.active === true && tracks.length > 0;

    const state = {
      mode: 'seed',
      frames: 24,
      fps: 12,
      scale: 'half',
    };

    const handleRef = { current: null };

    Dialog.open({
      id: ID,
      kicker: 'Plugins · Reel',
      title: 'Reel',
      note: 'A looping GIF rendered through the same press as the proof. The seed drift needs no timeline; the animation mode uses the tracks already on the timeline.',
      build: function (body, handle) {
        handleRef.current = handle;
        if (!source || !base) {
          body.appendChild(Dialog.note('Open an image first: there is no source to encode.'));
          return;
        }

        const figure = document.createElement('figure');
        figure.className = 'tool-figure';
        const preview = document.createElement('canvas');
        preview.className = 'tool-canvas';
        preview.id = 'reel-preview';
        const caption = document.createElement('figcaption');
        figure.appendChild(preview);
        figure.appendChild(caption);
        body.appendChild(figure);

        const form = document.createElement('div');
        form.className = 'tool-grid tool-grid--two';
        body.appendChild(form);

        const mode = document.createElement('select');
        const seedOption = document.createElement('option');
        seedOption.value = 'seed';
        seedOption.textContent = 'Seed drift';
        mode.appendChild(seedOption);
        const timelineOption = document.createElement('option');
        timelineOption.value = 'timeline';
        timelineOption.textContent = 'Animation timeline';
        timelineOption.disabled = !timelineReady;
        mode.appendChild(timelineOption);
        mode.value = state.mode;
        form.appendChild(Dialog.field('Motion', mode));

        if (!timelineReady) {
          const hint = Dialog.note('Animation timeline: add at least one track in the Motion panel to use this mode.');
          hint.className = 'tool-status';
          form.appendChild(hint);
        }

        const frames = document.createElement('input');
        frames.type = 'range';
        frames.min = '8';
        frames.max = String(MAX_FRAMES);
        frames.step = '1';
        frames.value = String(state.frames);
        const framesOut = document.createElement('output');
        framesOut.textContent = String(state.frames);
        const framesField = Dialog.field('Frames', frames);
        framesField.appendChild(framesOut);
        form.appendChild(framesField);

        const fps = document.createElement('input');
        fps.type = 'range';
        fps.min = '4';
        fps.max = '24';
        fps.step = '1';
        fps.value = String(state.fps);
        const fpsOut = document.createElement('output');
        fpsOut.textContent = state.fps + ' fps';
        const fpsField = Dialog.field('Speed', fps);
        fpsField.appendChild(fpsOut);
        form.appendChild(fpsField);

        const scale = document.createElement('select');
        [['half', 'Half width'], ['third', 'Third width']].forEach(function (pair) {
          const option = document.createElement('option');
          option.value = pair[0];
          option.textContent = pair[1];
          scale.appendChild(option);
        });
        scale.value = state.scale;
        form.appendChild(Dialog.field('Frame size', scale));

        function targetWidth() {
          const factor = state.scale === 'third' ? 1 / 3 : 1 / 2;
          return Math.max(16, Math.round(source.width * factor));
        }

        let firstFrame = null;

        function drawPreview() {
          const width = targetWidth();
          const height = Math.max(1, Math.round(source.height * (width / source.width)));
          preview.width = Math.min(320, width);
          preview.height = Math.max(1, Math.round(height * (preview.width / width)));
          const context = preview.getContext('2d');
          context.imageSmoothingEnabled = false;
          if (!firstFrame) {
            context.clearRect(0, 0, preview.width, preview.height);
            caption.textContent = 'No frame yet';
            return;
          }
          const frameCanvas = Dialog.canvasFor(firstFrame);
          context.drawImage(frameCanvas, 0, 0, preview.width, preview.height);
          // The preview is the full frame scaled down; the caption names the
          // size the GIF is actually encoded at, not the size it is drawn from.
          caption.textContent = width + '×' + height + ' · ' +
            state.frames + ' frames · ' + state.fps + ' fps · ' + (state.mode === 'timeline' ? 'timeline' : 'seed drift');
        }

        function renderFirst() {
          if (!source) return;
          let settings = base;
          if (state.mode === 'timeline' && timelineReady && global.DitherLib) {
            settings = global.DitherLib.animationSettings(base, tracks, 0, state.frames);
          } else {
            settings = Object.assign({}, base, { seed: base.seed >>> 0 });
          }
          firstFrame = app.renderFrame(settings, source);
          drawPreview();
        }

        mode.addEventListener('change', function () {
          state.mode = mode.value === 'timeline' && timelineReady ? 'timeline' : 'seed';
          mode.value = state.mode;
          renderFirst();
        });
        frames.addEventListener('input', function () {
          state.frames = Math.max(8, Math.min(MAX_FRAMES, Number(frames.value) || 24));
          framesOut.textContent = String(state.frames);
          drawPreview();
        });
        fps.addEventListener('input', function () {
          state.fps = Math.max(4, Math.min(24, Number(fps.value) || 12));
          fpsOut.textContent = state.fps + ' fps';
          drawPreview();
        });
        scale.addEventListener('change', function () {
          state.scale = scale.value === 'third' ? 'third' : 'half';
          renderFirst();
        });

        renderFirst();
      },
      actions: [{
        label: 'Save GIF',
        primary: true,
        disabled: !source || !base,
        onClick: function (handle) {
          if (!source || !base) {
            handle.setStatus('Open an image first.');
            return;
          }
          const count = Math.max(8, Math.min(MAX_FRAMES, state.frames));
          const delay = Math.max(2, Math.round(100 / state.fps));
          const width = targetWidth();
          const height = Math.max(1, Math.round(source.height * (width / source.width)));
          handle.setStatus('Encoding ' + count + ' frames…');
          setTimeout(function () {
            try {
              const framesOutList = [];
              const scratch = document.createElement('canvas');
              scratch.width = width;
              scratch.height = height;
              const context = scratch.getContext('2d', { willReadFrequently: true });
              context.imageSmoothingEnabled = false;
              for (let i = 0; i < count; i++) {
                let settings = base;
                if (state.mode === 'timeline' && timelineReady && global.DitherLib) {
                  settings = global.DitherLib.animationSettings(base, tracks, i, count);
                } else {
                  settings = Object.assign({}, base, { seed: (base.seed + i * 7) >>> 0 });
                }
                const rendered = app.renderFrame(settings, source);
                if (!rendered) throw new Error('The engine returned no frame');
                // A transparent paper would otherwise reach the GIF encoder as
                // black; white is the paper a looping export is viewed on.
                context.fillStyle = '#ffffff';
                context.fillRect(0, 0, width, height);
                context.drawImage(Dialog.canvasFor(rendered), 0, 0, width, height);
                const pixels = context.getImageData(0, 0, width, height);
                framesOutList.push({ data: pixels.data, width: width, height: height });
              }
              const gif = Core.encodeGif(framesOutList, width, height, delay);
              if (!gif) throw new Error('The GIF encoder returned nothing');
              handle.saveBlob(new Blob([gif], { type: 'image/gif' }), 'dither-studio-reel.gif');
              handle.setStatus('GIF ready · ' + count + ' frames · ' + width + '×' + height +
                ' · ' + Math.max(1, Math.round(gif.length / 1024)) + ' KB');
            } catch (err) {
              handle.setStatus(err && err.message ? err.message : 'The GIF could not be encoded');
            }
          }, 30);
        },
      }],
    });
    return true;
  }

  function close() { if (Dialog.isOpenFor(ID)) Dialog.close(); }
  function isOpen() { return Dialog.isOpenFor(ID); }

  global.DitherReel = { open: open, close: close, isOpen: isOpen };
}(typeof window !== 'undefined' ? window : globalThis));
