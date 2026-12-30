/* Run with Playwright available as for browser-check.cjs. Tests the published
 * demo entry, including touch navigation and downloads. Serve the repository
 * on 127.0.0.1:4173 or point DITHER_DEMO at a local demo server. */
'use strict';
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs/promises');
const demo = process.env.DITHER_DEMO || 'http://127.0.0.1:4173/demo/';

async function download(page, selector) {
  const [file] = await Promise.all([page.waitForEvent('download'), page.click(selector)]);
  return fs.readFile(await file.path());
}

async function check(browser, touch) {
  const page = await browser.newPage({
    viewport: touch ? { width: 390, height: 844 } : { width: 1280, height: 800 },
    hasTouch: touch, reducedMotion: 'reduce',
  });
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.setDefaultTimeout(8000);
  await page.goto(demo);
  await page.waitForFunction(() => window.__dither && __dither.stats().colors);
  const stats = () => page.evaluate(() => __dither.stats());
  const current = () => page.getAttribute('#jump [aria-current=true]', 'data-target');
  if (touch) {
    await page.tap('#phone-looks');
    assert.equal(await page.evaluate(() => document.activeElement.dataset.recipe), 'newsprint');
  }
  assert.equal(await page.locator('#preset option').count(), touch ? 28 : 7);
  const original = await page.evaluate(() => __dither.canvasHash());
  await page.click('[data-recipe="riso"]');
  await page.evaluate(() => __dither.whenRendered());
  assert.equal((await stats()).palette, 'gruvbox');
  assert.notEqual(await page.evaluate(() => __dither.canvasHash()), original);
  await page.focus('[data-target="source"]');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  assert.equal(await current(), 'press');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.id), 'algorithm');
  await page.click('[data-target="effects"]');
  await page.click('#effect-trial summary');
  await page.selectOption('#trial-choice', 'wave');
  await page.locator('#trial-amount').press('ArrowRight');
  await page.waitForFunction(() => document.querySelector('#trial-value').textContent === '61%');
  const prints = await page.locator('.trial-prints canvas').evaluateAll(nodes => nodes.map(n => n.toDataURL()));
  assert.notEqual(prints[0], prints[1]);
  assert.deepEqual((await stats()).effects, []);
  await page.click('#trial-add');
  assert.deepEqual((await stats()).glitches, ['wave:61']);
  assert.equal(await current(), 'effects');
  await page.selectOption('#effect-add', 'scanlines');
  assert.deepEqual((await stats()).effects, ['wave', 'scanlines']);
  await page.click('[data-target="type"]');
  await page.check('#text-mode');
  assert.ok((await download(page, '#export-txt')).toString().trim().length > 100);
  await page.uncheck('#text-mode');
  if (touch) {
    await page.keyboard.press('Escape');
    assert.equal(await page.getAttribute('#console-toggle', 'aria-expanded'), 'false');
    assert.equal(await page.evaluate(() => document.activeElement.id), 'console-toggle');
    await page.setViewportSize({ width: 844, height: 390 });
    await page.waitForSelector('#jump button');
    await page.setViewportSize({ width: 320, height: 568 });
    await page.waitForSelector('#phone-open');
  }
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'), page.click(touch ? '#phone-open' : '#open')
  ]);
  await chooser.setFiles(path.resolve(__dirname, '../desktop/build/icon.png'));
  await page.waitForFunction(() => __dither.stats().file.includes('icon'));
  await page.selectOption('#export-scale', '2');
  const png = await download(page, '#export');
  assert.equal(png.toString('ascii', 1, 4), 'PNG');
  assert.equal(png.readUInt32BE(16), 1024);
  if (touch) await page.tap('#console-toggle');
  for (const id of ['source', 'press', 'tone', 'ink', 'detail', 'effects', 'glow', 'motion', 'type', 'preset']) {
    await page.click('[data-target="' + id + '"]');
    assert.equal(await current(), id);
    assert.ok(await page.locator('#g-' + id + ' .group-head').evaluate(head => {
      const rail = document.getElementById('rail').getBoundingClientRect();
      const box = head.getBoundingClientRect();
      return box.bottom <= rail.bottom + 1 && box.top >= rail.top - 1;
    }), id + ' heading should be visible');
  }
  assert.ok(await page.locator('#jump').evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.deepEqual(errors, []);
  await page.close();
  console.log(touch ? 'Touch navigation passed' : 'Desktop browser navigation passed');
}

(async () => {
  const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
  try {
    await check(browser, false);
    await check(browser, true);
  } finally { await browser.close(); }
})().catch(err => { console.error(err); process.exitCode = 1; });
