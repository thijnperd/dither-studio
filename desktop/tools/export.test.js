// npm run smoke:export. To check the test itself, append
// -- --fault=unbound, -- --fault=stale or -- --fault=encode (each must fail).
'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');

if (!process.versions.electron) {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dither-export-'));
  try {
    const child = require('node:child_process').spawnSync(require('electron'), [
      __filename, ...process.argv.slice(2),
    ], {
      env: { ...process.env, DITHER_EXPORT_DIR: dir, DITHER_NO_SPLASH: '1', DITHER_SMOKE_SAVE: '' },
      stdio: 'inherit', timeout: 60000,
    });
    if (child.error) throw child.error;
    if (child.status === 0) assert.ok(fs.existsSync(path.join(dir, 'passed')), 'export checks did not finish');
    process.exitCode = child.status ?? 1;
  } finally {
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  }
} else {
  const { app, dialog, ipcMain, Menu, BrowserWindow, nativeImage } = require('electron');
  const dir = process.env.DITHER_EXPORT_DIR;
  const fault = process.argv.find(arg => arg.startsWith('--fault='))?.slice(8);
  assert.ok([undefined, 'unbound', 'stale', 'encode'].includes(fault));
  app.setPath('userData', path.join(dir, 'profile'));
  // Keep startup offline. Use the actual window, menu, preload and file writer.
  const updates = require('../electron/update');
  updates.autoCheck = updates.rememberLaunch = () => {};
  let target;
  let dialogs = 0;
  dialog.showSaveDialog = async () => {
    dialogs++;
    return { canceled: !target, filePath: target };
  };

  async function run(web) {
    const page = code => web.executeJavaScript(code);
    const win = BrowserWindow.fromWebContents(web);
    win.show();
    win.focus();
    web.focus();
    const proof = await page(`(async () => {
      await window.__dither.whenRendered();
      const canvas = document.getElementById('canvas');
      const { width, height } = canvas;
      const { data } = canvas.getContext('2d').getImageData(0, 0, width, height);
      const samples = [];
      for (let y = 0; y < height; y += Math.ceil(height / 16)) {
        for (let x = 0; x < width; x += Math.ceil(width / 16)) {
          const i = 4 * (y * width + x);
          samples.push([i, data[i+2], data[i+1], data[i], data[i+3]]);
        }
      }
      window.saved = [];
      window.addEventListener('ds:saved', event => window.saved.push(event.detail.path));
      return { width, height, samples };
    })()`);
    assert.ok(new Set(proof.samples.map(sample => sample.slice(1).join())).size > 1, 'blank proof');

    function key() {
      const modifiers = [process.platform === 'darwin' ? 'meta' : 'control'];
      for (const type of ['keyDown', 'keyUp']) web.sendInputEvent({ type, keyCode: 'S', modifiers });
    }
    function menu() {
      const file = Menu.getApplicationMenu().items.find(item => item.label === 'File');
      file.submenu.items.find(item => item.label === 'Save Proof as PNG…').click();
    }

    const receipts = [];
    async function attempt(name, trigger, expectedError) {
      const output = path.join(dir, name + '.png');
      target = name === 'cancel' ? undefined : output;
      if (name === 'write-error') target = path.join(dir, 'missing', name + '.png');
      if (name === 'shortcut' && fault === 'stale') fs.writeFileSync(output, 'prior text');
      assert.ok(!fs.existsSync(output), 'target must be fresh');
      const before = dialogs;
      trigger();
      const deadline = Date.now() + 8000;
      const status = "document.getElementById('stat-status').textContent";
      while (Date.now() < deadline) {
        const message = await page(status);
        assert.doesNotMatch(message, /refused to build that PNG/);
        if (expectedError ? message === expectedError : await page('window.saved.length') > receipts.length) break;
        await delay(40);
      }
      assert.equal(dialogs - before, 1, name + ' must request exactly one save');
      if (expectedError) {
        assert.equal(await page(status), expectedError);
        assert.ok(!fs.existsSync(target || output));
      } else {
        receipts.push(output);
        const bytes = fs.readFileSync(output);
        assert.deepEqual([...bytes.subarray(0, 8)], [137,80,78,71,13,10,26,10]);
        const image = nativeImage.createFromBuffer(bytes);
        assert.deepEqual(image.getSize(), { width: proof.width, height: proof.height });
        const pixels = image.toBitmap(); // BGRA on Windows and Linux
        for (const [i, ...bgra] of proof.samples) {
          assert.deepEqual([...pixels.subarray(i, i + 4)], bgra, name + ' pixel at byte ' + i);
        }
      }
      assert.deepEqual(await page('window.saved'), receipts);
      console.log(name, expectedError || (proof.width + 'x' + proof.height + ', ' + proof.samples.length + ' pixels matched'));
    }

    if (fault === 'unbound') assert.ok(await page("DitherShortcuts.set('file-save-png', 'Ctrl+Shift+9').ok"));
    if (fault === 'encode') await page('HTMLCanvasElement.prototype.toBlob = callback => callback(null); true');
    await attempt('shortcut', key);
    await attempt('menu', menu);
    await attempt('cancel', menu, 'Save cancelled');
    await attempt('write-error', key, 'Could not write write-error.png');
    assert.equal(dialogs, 4);
    fs.writeFileSync(path.join(dir, 'passed'), 'ok');
  }

  ipcMain.once('ds:ready', event => {
    run(event.sender).then(() => app.exit(0), err => { console.error(err); app.exit(1); });
  });
  require('../electron/main');
}
