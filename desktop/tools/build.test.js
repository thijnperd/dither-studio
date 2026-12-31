// Exercise the actual npm entry point in a disposable tree. Only packaging
// is replaced so this check needs neither Windows nor a signing identity.
'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = fs.mkdtempSync(path.join(require('node:os').tmpdir(), 'dither-build-'));
const desktop = path.join(root, 'desktop');
const calls = path.join(desktop, 'calls.jsonl');
const version = require('../package.json').version;
const names = ['Dither-Studio-Setup-' + version + '.exe', 'Dither-Studio-' + version + '-portable.exe'];

function build() {
  const result = spawnSync(process.execPath, [process.env.npm_execpath, 'run', 'build', '--', '--skip-smoke'], {
    cwd: desktop, encoding: 'utf8', timeout: 120000,
  });
  if (result.error) throw result.error;
  return result;
}

try {
  for (const file of ['launcher', 'demo', 'desktop/package.json', 'desktop/tools', 'desktop/src', 'desktop/electron']) {
    fs.cpSync(path.resolve(__dirname, '../..', file), path.join(root, file), { recursive: true });
  }
  // Cover both the direct CLI and an accidental second shell invocation.
  const modules = path.join(desktop, 'node_modules');
  const bin = path.join(modules, '.bin');
  fs.mkdirSync(bin, { recursive: true });
  fs.mkdirSync(path.join(modules, 'electron-builder'));
  const cli = path.join(modules, 'electron-builder', 'cli.js');
  fs.writeFileSync(cli, `#!/usr/bin/env node
const fs = require('node:fs');
fs.appendFileSync('calls.jsonl', JSON.stringify(process.argv.slice(2)) + '\\n');
fs.mkdirSync('dist', { recursive: true });
for (const name of ${JSON.stringify(names)}) fs.writeFileSync('dist/' + name, 'fixture');
`, { mode: 0o755 });
  if (process.platform === 'win32') {
    fs.writeFileSync(path.join(bin, 'electron-builder.cmd'), '@node "%~dp0..\\electron-builder\\cli.js" %*\r\n');
  } else {
    fs.symlinkSync(cli, path.join(bin, 'electron-builder'));
  }

  const copy = path.join(desktop, 'src/renderer/dither.js');
  const original = fs.readFileSync(copy);
  fs.appendFileSync(copy, '\n// deliberate drift\n');
  const changed = fs.readFileSync(copy);
  const drift = build();
  assert.equal(drift.status, 1, 'drift should fail before packaging');
  assert.match(drift.stderr, /desktop\/dither\.js/);
  assert.ok(!fs.existsSync(calls), 'packager ran with drift');
  assert.ok(fs.readFileSync(copy).equals(changed), 'build overwrote drift');
  console.log('Drift rejected without changing the generated copy or packaging.');

  fs.writeFileSync(copy, original);
  const clean = build();
  assert.equal(clean.status, 0, clean.stdout + clean.stderr);
  const runs = fs.readFileSync(calls, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(runs, [['--win', '--publish', 'never']]);
  assert.deepEqual(fs.readdirSync(path.join(desktop, 'dist')).sort(), names.sort());
  console.log('One nonpublishing Windows invocation produced both fixture artifacts.');
} finally {
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5 });
}
