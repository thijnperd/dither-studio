/* preload.js - the only bridge between the renderer and the operating system.
 *
 * The renderer has no Node: `contextIsolation` is on and `nodeIntegration` is
 * off (see main.js). Everything the app needs from the desktop is named here,
 * once, so the renderer can be read as a plain web app that happens to have a
 * `window.ditherDesktop` object.
 *
 * Two deliberate choices:
 *   - Files travel as BYTES, not as paths. A file:// image loaded into a
 *     file:// page is an opaque origin to Chromium and would taint the canvas,
 *     which kills getImageData, the whole app. So the main process reads the
 *     bytes and the renderer rebuilds a File from them; the path is carried
 *     along only for display and for the save dialog's default folder.
 *   - Every channel is prefixed `ds:` and every handler returns a plain
 *     object, so a missing field degrades to a status message, not a crash.
 */
'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, handler) {
  const listener = function (_event, payload) { handler(payload); };
  ipcRenderer.on(channel, listener);
  return function () { ipcRenderer.removeListener(channel, listener); };
}

const api = {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },

  /* ---- files in ---- */
  // Each returns { name, path, bytes, mime } or null when cancelled.
  openImage: function () { return ipcRenderer.invoke('ds:open-image'); },
  openVideo: function () { return ipcRenderer.invoke('ds:open-video'); },
  exportMp4: async function (settings, render) {
    const off = subscribe('ds:mp4-frame', async function ({ token, data, index }) {
      let pixels;
      try { pixels = await render(data, index); } catch { /* a missing frame fails the job */ }
      ipcRenderer.send('ds:mp4-pixels', token, pixels);
    });
    try { return await ipcRenderer.invoke('ds:mp4-export', settings); }
    finally { off(); }
  },
  cancelMp4: () => ipcRenderer.send('ds:mp4-cancel'),
  // Returns { name, path, text } or null.
  batch: {
    source: () => ipcRenderer.invoke('ds:batch-source'),
    parent: () => ipcRenderer.invoke('ds:batch-parent'),
    begin: () => ipcRenderer.invoke('ds:batch-begin'),
    read: index => ipcRenderer.invoke('ds:batch-read', index),
    write: (index, data) => ipcRenderer.invoke('ds:batch-write', index, data),
    close: () => ipcRenderer.invoke('ds:batch-close'),
  },
  openProject: function () { return ipcRenderer.invoke('ds:open-project'); },
  openJson: function () { return ipcRenderer.invoke('ds:open-json'); },
  openPalette: function () { return ipcRenderer.invoke('ds:open-palette'); },

  /* ---- files out ---- */
  // payload: { name, mime, data: ArrayBuffer }. Returns { path } or null.
  saveBlob: function (payload) { return ipcRenderer.invoke('ds:save-blob', payload); },
  // payload: { name, text, mime }. Returns { path } or null.
  saveText: function (payload) { return ipcRenderer.invoke('ds:save-text', payload); },
  copyImage: function (payload) { return ipcRenderer.invoke('ds:copy-image', payload); },
  reveal: function (target) { return ipcRenderer.invoke('ds:reveal', target); },
  openExternal: function (url) { return ipcRenderer.invoke('ds:open-external', url); },

  /* ---- the window itself ---- */
  win: {
    minimize: function () { return ipcRenderer.invoke('ds:win', 'minimize'); },
    toggleMaximize: function () { return ipcRenderer.invoke('ds:win', 'toggle-maximize'); },
    close: function () { return ipcRenderer.invoke('ds:win', 'close'); },
    isMaximized: function () { return ipcRenderer.invoke('ds:win', 'is-maximized'); },
    reload: function () { return ipcRenderer.invoke('ds:win', 'reload'); },
    toggleDevTools: function () { return ipcRenderer.invoke('ds:win', 'toggle-devtools'); },
    toggleFullScreen: function () { return ipcRenderer.invoke('ds:win', 'toggle-fullscreen'); },
  },

  /* ---- dialogs owned by the main process ---- */
  openGuide: function () { return ipcRenderer.invoke('ds:open-guide'); },
  readGuide: function () { return ipcRenderer.invoke('ds:read-guide'); },
  checkUpdates: function () { return ipcRenderer.invoke('ds:updates-check'); },
  updateStatus: function () { return ipcRenderer.invoke('ds:updates-status'); },
  installUpdate: function () { return ipcRenderer.invoke('ds:updates-install'); },
  // Declarative plugin packages: the catalogue, then one package by catalogue id.
  // Main owns the URL; the renderer never sees a fetch it can point elsewhere.
  pluginsCatalogue: function (force, localOnly) { return ipcRenderer.invoke('ds:plugins-catalogue', !!force, !!localOnly); },
  pluginsPackage: function (id, localOnly) { return ipcRenderer.invoke('ds:plugins-package', id, !!localOnly); },
  // One Lospec palette's .json, bounded and host-checked in main.
  fetchLospec: function (value) { return ipcRenderer.invoke('ds:lospec-fetch', value); },
  // The notes for this installed build; the Help window draws them.
  whatsNew: function () { return ipcRenderer.invoke('ds:whats-new'); },

  /* ---- talking back ---- */
  // Tell main the renderer is alive: it stops the splash and reveals the window.
  ready: function () { ipcRenderer.send('ds:ready'); },
  quit: function () { ipcRenderer.send('ds:quit'); },
  // Report a message for the status bar of the window (main keeps a copy for
  // the taskbar tooltip and for the native menu's checkmarks).
  sendState: function (state) { ipcRenderer.send('ds:state', state); },
  // The finished menu tree (src/menu-spec.js expanded against the app's own
  // catalogues): main turns it into the native menu and its accelerators.
  sendMenu: function (tree) { ipcRenderer.send('ds:menu', tree); },

  /* ---- listening ---- */
  // A menu item, tool button or accelerator was invoked: (name, arg).
  onCommand: function (handler) { return subscribe('ds:command', function (msg) { handler(msg.name, msg.arg); }); },
  // The menu needs fresh checkmarks: the host asks, the renderer answers.
  onStateRequest: function (handler) { return subscribe('ds:state-request', handler); },
  // Window gained or lost its maximised state (the caption button changes).
  onWindowState: function (handler) { return subscribe('ds:window-state', handler); },
  // The OS asked us to open these paths (double-clicked file, "Open with").
  onOpenPaths: function (handler) { return subscribe('ds:open-paths', handler); },
  // A pass-through line for the status bar, from main.
  onStatus: function (handler) { return subscribe('ds:status', handler); },
  // Download progress from the updater: 0..1, or null when it ends.
  onUpdateProgress: function (handler) { return subscribe('ds:update-progress', handler); },
};

contextBridge.exposeInMainWorld('ditherDesktop', api);
