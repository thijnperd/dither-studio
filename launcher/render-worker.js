/* Classic worker so the offline Electron build can use the same local files. */
'use strict';
importScripts('dither.js');
const sources = new Map();
const custom = new Map();
self.onmessage = function (event) {
  const { slot, source, settings, palette } = event.data;
  if (source) sources.set(slot, source);
  if (palette) {
    const key = JSON.stringify(palette.colors);
    if (custom.get(palette.id) !== key) {
      DitherLib.registerPalette(palette);
      custom.set(palette.id, key);
    }
  } else if (custom.has(settings.palette)) {
    DitherLib.unregisterPalette(settings.palette);
    custom.delete(settings.palette);
  }
  const result = DitherLib.process(sources.get(slot), settings);
  self.postMessage(result, [result.data.buffer]);
};
