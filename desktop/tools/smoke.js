/* smoke.js - run one small smoke suite, or the full in-page set.
 *
 *     node tools/smoke.js quick      # boot, chrome and a live proof (default)
 *     node tools/smoke.js plugins    # manager, sizes, Glyphwright, presets, both dialogs
 *     node tools/smoke.js animation  # timeline, playhead and transport
 *     node tools/smoke.js menu       # the studio menu and its four routes
 *     node tools/smoke.js all        # every in-page check; slower, for CI/release
 *     node tools/smoke.js list       # what is available
 *
 * `npm run smoke` is the quick suite; `npm run smoke:all` is the full one. Each
 * suite boots the real app with a fresh profile, so they are independent.
 */
'use strict';

const path = require('path');
const fs = require('node:fs');
const { spawnSync } = require('child_process');

const SUITES = {
  render: {
    script: 'smoke-render.js',
    blurb: 'worker pixel parity and a temporary folder of batch inputs',
  },
  workflow: {
    script: 'smoke-workflow.js',
    blurb: 'native project round trip, undo and recipe gallery',
  },
  quick: {
    script: 'smoke-quick.js',
    blurb: 'boot, chrome, catalogue and a live proof',
  },
  plugins: {
    script: 'smoke-plugins.js',
    blurb: 'plugin manager/sections/sizes, Glyphwright, presets, Ink Extractor, Color Scheme Maker',
  },
  animation: {
    script: 'smoke-animation.js',
    blurb: 'animation timeline, playhead and still restore',
  },
  menu: {
    script: 'smoke-menu.js',
    blurb: 'studio menu routes, counts, actions and icons',
  },
  help: {
    script: 'smoke-help.js',
    blurb: 'Help shortcuts editor, guide page, update row and Learn toggle',
  },
  all: {
    script: 'smoke-in-page.js',
    blurb: 'the complete in-page check set (slow)',
  },
};

const name = (process.argv[2] || 'quick').replace(/^--/, '');
if (name === 'list' || name === '--list') {
  Object.keys(SUITES).forEach(function (id) {
    console.log(id + '\t' + SUITES[id].blurb);
  });
  process.exit(0);
}
if (!SUITES[name]) {
  console.error('unknown smoke suite: ' + name);
  console.error('choose: ' + Object.keys(SUITES).join(', '));
  process.exit(2);
}

const desktop = path.join(__dirname, '..');
let electron;
try {
  electron = require('electron');
} catch (err) {
  console.error('electron is not installed; run npm install in desktop/ first');
  process.exit(2);
}

const env = Object.assign({}, process.env);
// The splash is a release screenshot, not a check. Skipping it is what makes
// the small suites small; the full suite still captures it.
if (name !== 'all') env.DITHER_NO_SPLASH = '1';

if (name === 'workflow') {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dither-test-'));
  env.DITHER_SMOKE_SAVE = env.DITHER_SMOKE_OPEN = path.join(dir, 'proof.dither');
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
}

if (name === 'render') {
  const dir = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dither-batch-'));
  env.DITHER_SMOKE_BATCH = dir;
  process.on('exit', () => fs.rmSync(dir, {recursive:true, force:true}));
  for (const file of ['first.png', 'second.PNG']) {
    fs.copyFileSync(path.join(desktop, 'build/icon.png'), path.join(dir, file));
  }
  fs.mkdirSync(path.join(dir, 'Dither Studio exports'));
  fs.writeFileSync(path.join(dir, 'ignored.txt'), 'skip');
  fs.writeFileSync(path.join(dir, 'broken.png'), 'not a PNG');
}

// Exercise the packaged entry point even on CI hosts without a FUSE mount.
const appImage = env.DITHER_SMOKE_APPIMAGE;
const result = spawnSync(appImage || electron, [
  appImage ? '--appimage-extract-and-run' : '.', '--smoke',
  '--smoke-script', path.join(__dirname, SUITES[name].script),
], { cwd: desktop, env: env, stdio: 'inherit' });

if (result.error) {
  console.error('could not start the smoke run: ' + result.error.message);
  process.exit(2);
}
if (name === 'render' && result.status === 0) {
  const assert = require('node:assert/strict');
  const dir = env.DITHER_SMOKE_BATCH;
  const output = path.join(dir, 'Dither Studio exports 2');
  const files = fs.readdirSync(output);
  assert.equal(files.length, 2);
  for (const file of files) {
    const bytes = fs.readFileSync(path.join(output, file));
    assert.deepEqual([bytes.readUInt32BE(16), bytes.readUInt32BE(20)], [1024, 1024]);
  }
  assert.deepEqual(fs.readFileSync(path.join(dir,'first.png')), fs.readFileSync(path.join(desktop,'build/icon.png')));
  assert.equal(fs.readdirSync(path.join(dir, 'Dither Studio exports')).length, 0);
}
process.exit(result.status === null ? 1 : result.status);
