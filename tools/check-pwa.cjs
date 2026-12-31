// Run with Playwright available. This static fixture can publish an upgrade
// or remove a file without modifying the checkout or contacting Pages.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const { chromium, webkit } = require('playwright');
const desktop = require('../desktop/src/renderer/workflow');
const root = path.join(__dirname, '../demo');
const captures = process.env.DITHER_CAPTURES;
let version = 'original';
let disconnected = false;
const server = http.createServer(async (req, res) => {
  if (disconnected) return req.socket.destroy();
  const name = new URL(req.url, 'http://localhost').pathname.slice('/dither-studio/'.length) || 'index.html';
  try {
    assert.match(name, /^[a-z0-9.-]+$/);
    if (version === 'broken' && name === 'samples.js') throw Error();
    let value = await fs.readFile(path.join(root, name));
    if (version !== 'original' && name === 'shell.js') value = value.toString().replace('"version": "', '"version": "' + version);
    const types = { js: 'text/javascript', css: 'text/css', png: 'image/png', svg: 'image/svg+xml',
      html: 'text/html', webmanifest: 'application/manifest+json' };
    res.writeHead(200, { 'Content-Type': types[name.split('.').pop()], 'Cache-Control': 'no-cache' });
    res.end(value);
  } catch { res.writeHead(404).end(); }
});

async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
  return fs.readFile(await file.path());
}
async function shot(page, name) {
  if (captures) await page.screenshot({ path: path.join(captures, name + '.png') });
}
const painted = page => page.waitForFunction(() => window.__dither?.stats().colors && !__dither.renderStats().pending);
const hash = page => page.evaluate(async () => { await __dither.whenRendered(); return __dither.canvasHash(); });
const cached = page => page.waitForFunction(() => document.querySelector('#cache-status').textContent.includes('Ready offline'));
const phone = { width: 390, height: 844 };
const options = { viewport: phone, hasTouch: true, isMobile: true, reducedMotion: 'reduce' };
const icon = path.resolve(__dirname, '../desktop/build/icon.png');

async function run(browser, url, apple) {
  const errors = [];
  const context = await browser.newContext(options);
  context.on('page', p => p.on('pageerror', e => errors.push(e.message)));
  context.setDefaultTimeout(15000);
  const page = await context.newPage();
  await page.goto(url + '?embed=1');
  await painted(page);
  assert.equal(await page.isVisible('#studio-strip'), false);
  assert.equal(await page.evaluate(() => __dither.stats().palette), 'blueprint');
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length), 0);
  await page.goto(url);
  await painted(page);
  await cached(page);
  assert.equal(await page.textContent('#install'), 'Install');
  assert.equal(await page.evaluate(async () => (await navigator.serviceWorker.ready).scope), url);
  assert.equal(await page.locator('#palette option').count(), 55);
  assert.equal(await page.locator('#preset option').count(), 49);
  const manifest = await page.evaluate(async () => (await fetch(document.querySelector('link[rel=manifest]').href)).json());
  assert.equal(new URL(manifest.start_url, url).href, url);
  assert.equal(manifest.display, 'standalone');
  await page.click('#install');
  assert(await page.isVisible('#install-guide'));
  await page.keyboard.press('Escape');
  await page.waitForSelector('#app-help', { state: 'hidden' });
  assert.equal(await page.evaluate(() => document.activeElement.id), 'install');
  console.log('Embed, browser mode, install help, scoped registration, focus return passed');

  await context.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true, configurable: true }));
  await page.waitForFunction(() => !!navigator.serviceWorker.controller);
  // Playwright's WebKit offline emulation also blocks service-worker responses.
  disconnected = true;
  if (!apple) await context.setOffline(true);
  await page.reload();
  await painted(page);
  assert.equal(await page.textContent('#install'), 'Help');
  assert.equal(await page.isVisible('#install-guide'), false);
  await page.tap('#phone-looks');
  await page.tap('[data-recipe="riso"]');
  await page.tap('#console-toggle');
  await hash(page);
  await shot(page, 'Dither-Phone');
  const first = await page.evaluate(() => __dither.stats().file);
  await page.tap('#console-toggle');
  await page.click('[data-target=source]');
  await page.tap('#demo');
  await page.waitForFunction(name => __dither.stats().file !== name, first);
  await page.tap('#console-toggle');
  const [picker] = await Promise.all([page.waitForEvent('filechooser'), page.tap('#phone-open')]);
  await picker.setFiles(icon);
  await page.waitForFunction(() => __dither.stats().file === 'icon.png');
  await page.tap('#console-toggle');
  await page.click('[data-target=press]');
  await page.selectOption('#palette', 'maple-ember');
  await page.tap('#console-toggle');
  const before = await hash(page);
  await page.tap('#mask');
  const box = await page.locator('#canvas').boundingBox();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  await page.touchscreen.tap(x, y);
  const firstStroke = await hash(page);
  assert.notEqual(firstStroke, before);
  await page.tap('#undo-mask');
  assert.equal(await hash(page), before);
  await page.touchscreen.tap(x, y);
  await page.tap('#done-mask');
  const after = await hash(page);
  assert.notEqual(after, before);
  if (!apple) {
    const session = await context.newCDPSession(page);
    const touch = (type, points) => session.send('Input.dispatchTouchEvent', {
      type, touchPoints: points.map((dx, id) => ({ id, x: x + dx, y })),
    });
    await touch('touchStart', [-20, 20]);
    await touch('touchMove', [-85, 85]);
    await touch('touchEnd', []);
    await page.waitForFunction(() => document.querySelector('#stat-zoom').textContent !== 'Fit');
    const offset = await page.evaluate(() => document.querySelector('#canvas-wrap').scrollLeft);
    await touch('touchStart', [20]);
    await touch('touchMove', [-45]);
    await touch('touchEnd', []);
    await page.waitForFunction(left => document.querySelector('#canvas-wrap').scrollLeft > left, offset);
    await page.tap('#zoom-fit');
  }
  await page.selectOption('#export-scale', '2');
  const png = await download(page, '#export');
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  assert.equal(png.readUInt32BE(16), 1024);
  await page.tap('#projects');
  await page.click('#snapshot');
  await page.waitForSelector('#recent .open-copy');
  await page.waitForFunction(() => document.querySelectorAll('.open-copy').length === 2);
  const bytes = await download(page, '#export-project');
  const raw = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
  const { doc } = desktop.decode(raw);
  assert.equal(doc.layers.items.length, 2);
  assert(doc.layers.items[1].mask.some(Boolean));
  assert.equal(doc.palettes[0].id, 'maple-ember');
  if (captures) await fs.writeFile(path.join(captures, 'proof.dither'), bytes);
  console.log('Offline samples, image picker, custom ink, paint, undo, PNG, DST1', after);
  await page.reload();
  await painted(page);
  assert.equal(await hash(page), after);
  await page.click('#projects');
  await page.setInputFiles('#project-file', { name: 'invalid.dither', mimeType: '', buffer: bytes.subarray(0, 100) });
  await page.waitForFunction(() => /Invalid/.test(document.querySelector('#shelf-status').textContent));
  assert.equal(await hash(page), after);
  await page.setInputFiles('#project-file', process.env.DITHER_ROUNDTRIP || { name: 'proof.dither', mimeType: '', buffer: bytes });
  await page.waitForSelector('#library', { state: 'hidden' });
  assert.equal(await hash(page), after);
  await page.evaluate(() => Object.defineProperty(navigator, 'canShare', { configurable: true, value: () => false }));
  await page.tap('#share');
  await page.waitForSelector('#download-file');
  assert.equal(await page.isVisible('#send-file'), false);
  assert.equal((await download(page, '#download-file')).readUInt32BE(16), 1024);
  await page.evaluate(() => {
    Object.defineProperty(navigator, 'canShare', { configurable: true, value: ({ files }) => files[0].type === 'image/png' });
    Object.defineProperty(navigator, 'share', { value: async ({ files }) => {
      if (!files[0].size) throw Error();
      throw new DOMException('User cancelled', 'AbortError');
    } });
  });
  await page.click('#share');
  await page.click('#send-file');
  assert.match(await page.textContent('#send-status'), /cancelled/);
  await page.click('#cancel-send');
  await page.selectOption('#export-scale', '8');
  await page.click('#export');
  await page.waitForFunction(() => /smaller/.test(document.querySelector('#stat-status').textContent));
  await page.selectOption('#export-scale', '1');
  await page.setViewportSize({ width: 844, height: 390 });
  await page.waitForSelector('#jump button');
  await page.click('#demo');
  await page.waitForFunction(() => __dither.stats().file !== 'icon.png');
  await page.click('[data-target=preset]');
  await page.selectOption('#preset', 'caroline-undead-parchment');
  await hash(page);
  for (const [width, height] of [[820,1180], [1180,820], [390,844]]) {
    await page.setViewportSize({ width, height });
    await page.waitForFunction(() => {
      const b = document.querySelector('#canvas').getBoundingClientRect();
      return b.width > 100 && b.height > 60 && b.x >= 0 && b.right <= innerWidth && b.bottom <= innerHeight;
    });
    if (width === 1180) await shot(page, 'Dither-Tablet');
  }
  await page.click('#projects');
  await page.waitForFunction(() => document.querySelector('#recent')?.textContent.includes('Draft'));
  await shot(page, 'Dither-Projects');
  await page.locator('.open-copy').filter({ hasText: 'icon.png' }).last().click();
  await page.waitForSelector('#library', { state: 'hidden' });
  assert.equal(await hash(page), after);
  await page.click('#projects');
  page.on('dialog', d => d.accept());
  await page.locator('#recent .btn').last().click();
  await page.waitForFunction(() => document.querySelectorAll('.open-copy').length === 1);
  await page.click('#clear-projects');
  await page.waitForFunction(() => !document.querySelector('.open-copy'));
  console.log('Recovery, invalid import, share fallback and cancellation, rotation, reopen, delete and clear passed');
  disconnected = false;
  if (!apple) await context.setOffline(false);
  await page.reload();
  await painted(page);
  assert.notEqual(await page.evaluate(() => __dither.stats().file), 'icon.png');
  await page.evaluate(async () => {
    const key = (await caches.keys()).find(k => k.startsWith('dither-studio:'));
    await (await caches.open(key)).delete('samples.js');
    await caches.open('another-app');
  });
  await page.click('#install');
  await page.click('#repair');
  await cached(page);
  assert(await page.evaluate(async () => !!await caches.match('samples.js')));
  if (!apple) {
    await page.keyboard.press('Escape');
    await page.setInputFiles('#file', icon);
    await page.waitForFunction(() => __dither.stats().file === 'icon.png');
    await page.click('#projects');
    await page.waitForSelector('.open-copy');
    const saved = await hash(page);
    version = 'broken';
    await page.evaluate(async () => {
      const r = await navigator.serviceWorker.ready;
      await r.update();
      const worker = r.installing;
      if (worker) await new Promise(resolve => worker.onstatechange = () => {
        if (worker.state === 'redundant') resolve();
      });
    });
    version = 'next';
    await page.evaluate(async () => (await navigator.serviceWorker.ready).update().then(() => true));
    await page.waitForFunction(async () => !!(await navigator.serviceWorker.ready).waiting);
    await page.close();
    const upgraded = await context.newPage();
    await upgraded.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: false });
      const media = window.matchMedia.bind(window);
      window.matchMedia = q => q === '(display-mode: standalone)' ? { matches: true } : media(q);
    });
    await upgraded.goto(url);
    await painted(upgraded);
    await upgraded.waitForFunction(async () => {
      const names = await caches.keys();
      return names.includes('another-app') && names.some(k => k.includes(':next')) && names.length === 2;
    });
    assert.equal(await upgraded.textContent('#install'), 'Help');
    assert.equal(await upgraded.evaluate(() => __dither.stats().file), 'icon.png');
    assert.equal(await hash(upgraded), saved);
    console.log('Cache repair, failed upgrade, activation, unrelated cache and standalone media query passed');
  }
  assert.deepEqual(errors, []);
  console.log('Offline cache repaired and no page errors');
  await context.close();
}

(async () => {
  if (captures) await fs.mkdir(captures, { recursive: true });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const apple = process.env.ENGINE === 'webkit';
  const browser = apple ? await webkit.launch() : await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try { await run(browser, 'http://127.0.0.1:' + server.address().port + '/dither-studio/', apple); }
  finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; }).finally(() => server.close());
