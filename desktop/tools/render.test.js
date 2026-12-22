'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const D = require('../src/renderer/dither.js');
const { create } = require('../src/renderer/render-queue.js');

function source(value) {
  return { width: 1, height: 1, data: Uint8ClampedArray.of(value, value, value, 255) };
}

function harness() {
  const messages = [];
  const worker = { postMessage: m => messages.push(m), terminate() {} };
  const renders = create(D, () => worker);
  const painted = [];
  function submit(image, seed) {
    renders.request(image, [{ seed }], true, frames => painted.push(frames[0].data[0]));
  }
  const receive = value => worker.onmessage({ data: source(value) });
  return { messages, worker, renders, painted, submit, receive };
}

test('only the last edit paints, without uploading the source twice', async () => {
  const { messages, renders, painted, submit, receive } = harness();
  const image = source(22);
  for (let i = 0; i < 50; i++) submit(image, i);
  assert.equal(messages.length, 1);
  receive(1);
  assert.deepEqual(painted, []);
  assert.equal(messages.length, 2);
  assert.equal(messages[1].source, null);
  assert.equal(messages[1].settings.seed, 49);
  receive(22);
  await renders.ready();
  submit(image, 49);
  assert.deepEqual(painted, [22, 22]);
  assert.equal(messages.length, 2);
});

test('release can reuse an identical render already in flight', () => {
  const { messages, painted, submit, receive } = harness();
  const image = source(100);
  submit(image, 31);
  submit(image, 31);
  receive(100);
  assert.deepEqual(painted, [100]);
  assert.equal(messages.length, 1);
});

test('switching images and cancelling discard old results', async () => {
  const { messages, renders, painted, submit, receive } = harness();
  submit(source(1), 0);
  renders.clear();
  submit(source(55), 0);
  receive(1);
  assert.equal(messages[1].source.data[0], 55);
  receive(55);
  submit(source(3), 0);
  const ready = renders.ready();
  renders.cancel();
  await ready;
  receive(3);
  assert.deepEqual(painted, [55]);
});

test('worker errors retry the newest job synchronously and keep the editor usable', () => {
  const { worker, renders, painted, submit } = harness();
  submit(source(0), 0);
  submit(source(255), 1);
  worker.onerror({preventDefault() {}});
  submit(source(0), 2);
  assert.equal(renders.stats().fallbacks, 1);
  assert.deepEqual(painted, [255, 0]);
});

test('an immediate export supersedes pending work', () => {
  const { renders, painted, submit, receive } = harness();
  submit(source(0), 1);
  submit(source(255), 2);
  renders.flush();
  receive(0);
  assert.deepEqual(painted, [255]);
});

test('gamma lookup preserves Float32 input levels and alpha', () => {
  const data = Uint8ClampedArray.from({ length: 1024 }, (_, i) => (i * 67 + (i >> 2)) % 256);
  const settings = { algorithm: 'none', alphaMode: 'keep', pixelSize: 1,
    adjustments: { black: 17, white: 208, gamma: 1.37, brightness: 1.23, contrast: 0.87 } };
  const fast = D.process({ data, width: 256, height: 1 }, settings);
  const plain = D.process({ data: Array.from(data), width: 256, height: 1 }, settings);
  assert.deepEqual(fast.data, plain.data);
  assert.equal(fast.colors, plain.colors);
  assert.equal(D.countColors([255,255,255,0,0,0,255,255,255]), 2);
});

test('render cache recognises changes to custom palette colours', () => {
  const renders = create(D, () => { throw new Error('No worker'); });
  const image = source(0);
  const painted = [];
  for (const v of [10, 25]) {
    D.registerPalette({ id: 'myink', name: 'My Ink', colors: [[v,v,v],[255,255,255]] });
    renders.request(image, [{ palette: 'myink' }], true, frames => painted.push(frames[0].data[0]));
  }
  D.unregisterPalette('myink');
  assert.deepEqual(painted, [10,25]);
});
