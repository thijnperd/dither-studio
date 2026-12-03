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

    let playTimer = 0;
    let playing = false;
    let playIndex = 0;
    let frameCache = [];

    function stopPlayback(resetIndex) {
      if (playTimer) {
        clearTimeout(playTimer);
        playTimer = 0;
      }
      playing = false;
      if (resetIndex) {
        playIndex = 0;
        frameCache = [];
      }
    }

    Dialog.open({
      id: ID,
      size: 'wide',
      kicker: 'Plugins · Reel',
      title: 'Reel',
      note: 'Encode a looping GIF directly through the press. Seed drift shifts the noise each frame; timeline mode walks your animation tracks.',
      onClose: function () { stopPlayback(true); },
      build: function (body) {
        if (!source || !base) {
          body.appendChild(Dialog.empty('Open an image first: there is no source to encode.'));
          return;
        }

        const split = document.createElement('div');
        split.className = 'tool-split';

        const stage = document.createElement('div');
        stage.className = 'tool-stage';

        // #reel-preview must remain a direct child of <figure> so the smoke check
        // reads the export size straight from its sibling <figcaption>.
        const figure = document.createElement('figure');
        figure.className = 'tool-figure';
        const preview = document.createElement('canvas');
        preview.className = 'tool-canvas';
        preview.id = 'reel-preview';
        const caption = document.createElement('figcaption');
        figure.appendChild(preview);
        figure.appendChild(caption);
        stage.appendChild(figure);

        const transport = document.createElement('div');
        transport.className = 'tool-transport';
        const playBtn = document.createElement('button');
        playBtn.type = 'button';
        playBtn.className = 'btn';
        playBtn.textContent = 'Play preview';
        const frameReadout = document.createElement('span');
        frameReadout.className = 'tool-readout';
        const meter = document.createElement('div');
        meter.className = 'tool-meter tool-grow';
        const meterFill = document.createElement('div');
        meterFill.className = 'tool-meter-fill';
        meter.appendChild(meterFill);
        transport.appendChild(playBtn);
        transport.appendChild(frameReadout);
        transport.appendChild(meter);
        stage.appendChild(transport);

        const inspector = document.createElement('div');
        inspector.className = 'tool-inspector';

        inspector.appendChild(Dialog.segmented('Motion', [
          { value: 'seed', label: 'Seed drift' },
          { value: 'timeline', label: 'Timeline', disabled: !timelineReady },
        ], state.mode, function (next) {
          state.mode = next === 'timeline' && timelineReady ? 'timeline' : 'seed';
          stopPlayback(true);
          renderFirst();
          syncTransport();
        }));

        if (!timelineReady) {
          const hint = Dialog.note('Timeline mode needs at least one active track in the Motion panel.');
          hint.className = 'tool-status';
          inspector.appendChild(hint);
        }

        inspector.appendChild(Dialog.slider('Frames', {
          min: 8, max: MAX_FRAMES, step: 1, value: state.frames,
          format: function (v) { return v + ' frames'; },
          onInput: function (val) {
            state.frames = Math.max(8, Math.min(MAX_FRAMES, val || 24));
            stopPlayback(true);
            drawCurrentFrame();
          },
        }));

        inspector.appendChild(Dialog.slider('Speed', {
          min: 4, max: 24, step: 1, value: state.fps,
          format: function (v) { return v + ' fps'; },
          onInput: function (val) {
            state.fps = Math.max(4, Math.min(24, val || 12));
            drawCurrentFrame();
          },
        }));

        inspector.appendChild(Dialog.segmented('Frame size', [
          { value: 'half', label: 'Half width' },
          { value: 'third', label: 'Third width' },
        ], state.scale, function (next) {
          state.scale = next === 'third' ? 'third' : 'half';
          stopPlayback(true);
          renderFirst();
          syncTransport();
        }));

        const stats = Dialog.statStrip([]);
        inspector.appendChild(stats);

        split.appendChild(stage);
        split.appendChild(inspector);
        body.appendChild(split);

        function targetWidth() {
          const factor = state.scale === 'third' ? 1 / 3 : 1 / 2;
          return Math.max(16, Math.round(source.width * factor));
        }

        function settingsForFrame(index, total) {
          if (state.mode === 'timeline' && timelineReady && global.DitherLib) {
            return global.DitherLib.animationSettings(base, tracks, index, total);
          }
          return Object.assign({}, base, { seed: (base.seed + index * 7) >>> 0 });
        }

        function syncTransport() {
          playBtn.textContent = playing ? 'Pause' : 'Play preview';
          playBtn.setAttribute('aria-pressed', playing ? 'true' : 'false');
          frameReadout.textContent = 'Frame ' + (playIndex + 1) + ' / ' + state.frames;
          meterFill.style.width = Math.round(((playIndex + 1) / state.frames) * 100) + '%';
        }

        function drawFrameImage(frameImg) {
          const width = targetWidth();
          const height = Math.max(1, Math.round(source.height * (width / source.width)));
          preview.width = Math.min(340, width);
          preview.height = Math.max(1, Math.round(height * (preview.width / width)));
          const context = preview.getContext('2d');
          context.imageSmoothingEnabled = false;
          if (!frameImg) {
            context.clearRect(0, 0, preview.width, preview.height);
            caption.textContent = 'No frame yet';
          } else {
            context.drawImage(Dialog.canvasFor(frameImg), 0, 0, preview.width, preview.height);
            // The preview is scaled to fit; the caption names the size the GIF encodes.
            caption.textContent = width + '×' + height + ' · ' +
              state.frames + ' frames · ' + state.fps + ' fps · ' + (state.mode === 'timeline' ? 'timeline' : 'seed drift');
          }
          stats.update([
            { label: 'Output', value: width + '×' + height },
            { label: 'Loop', value: (state.frames / state.fps).toFixed(1) + ' s' },
            { label: 'Frames', value: String(state.frames) },
          ]);
          syncTransport();
        }

        function drawCurrentFrame() {
          let frameImg = frameCache[playIndex];
          if (!frameImg) {
            frameImg = app.renderFrame(settingsForFrame(playIndex, state.frames), source);
            frameCache[playIndex] = frameImg;
          }
          drawFrameImage(frameImg);
        }

        function renderFirst() {
          if (!source) return;
          playIndex = 0;
          frameCache[0] = app.renderFrame(settingsForFrame(0, state.frames), source);
          drawFrameImage(frameCache[0]);
        }

        function tick() {
          if (!playing || !Dialog.isOpenFor(ID)) return;
          playIndex = (playIndex + 1) % state.frames;
          drawCurrentFrame();
          playTimer = setTimeout(tick, Math.max(40, Math.round(1000 / state.fps)));
        }

        playBtn.addEventListener('click', function () {
          if (playing) {
            stopPlayback(false);
            syncTransport();
            return;
          }
          playing = true;
          syncTransport();
          playTimer = setTimeout(tick, Math.max(40, Math.round(1000 / state.fps)));
        });

        renderFirst();
      },
      actions: [{
        label: 'Save GIF',
        primary: true,
        disabled: !source || !base,
        onClick: function (handle, button) {
          if (!source || !base) {
            handle.setStatus('Open an image first.');
            return;
          }
          stopPlayback(false);
          const count = Math.max(8, Math.min(MAX_FRAMES, state.frames));
          const delay = Math.max(2, Math.round(100 / state.fps));
          const factor = state.scale === 'third' ? 1 / 3 : 1 / 2;
          const width = Math.max(16, Math.round(source.width * factor));
          const height = Math.max(1, Math.round(source.height * (width / source.width)));
          if (button) button.disabled = true;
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
            } finally {
              if (button) button.disabled = false;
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
