/* npm run test:mp4 — requires FFmpeg (libx264 + AAC), ffprobe and a display.
 * Exercise the real Electron menu, preload, Motion panel, renderer and muxer.
 * Only the system file dialogs use the normal smoke-test answers. */
'use strict';

const assert = require('node:assert/strict');
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dither mp4 '));
const clip = path.join(dir, 'clip & tone.mp4');
const silent = path.join(dir, 'silent.mp4');
const opus = path.join(dir, 'tone.webm');
const target = path.join(dir, 'printed clip.mp4');
const ffmpeg = (...args) => execFileSync('ffmpeg', ['-v', 'error', ...args], { maxBuffer: 8e6 });

async function inPage(action, url, motion) {
  const button = document.getElementById('video-mp4');
  const note = document.getElementById('video-note');
  async function until(done) {
    for (let i = 0; i < 1000; i++) {
      if (done()) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    throw new Error('Timed out. ' + note.textContent);
  }
  window.DitherTour.skip();
  if (!button.hidden) throw new Error('Export offered without a clip');
  window.DS.command('file-open-clip');
  await until(() => !button.hidden);
  if (!button.offsetWidth) throw new Error('Export is not visible in Motion');
  const rate = document.getElementById('video-fps');
  rate.value = '15';
  rate.dispatchEvent(new Event('input'));
  if (motion) {
    const set = (id, value, type = 'change') => {
      const field = document.getElementById(id);
      field.value = value;
      field.dispatchEvent(new Event(type));
    };
    set('algorithm', 'bayer8');
    set('video-temporal', 'freeze');
    set('video-anchor', 'transform');
    set('video-x', '30');
    set('video-turn', '45');
    const d = window.__dither;
    set('video-seek', '5', 'input');
    await until(() => d.videoStats().index === 5);
    const first = d.canvasHash();
    set('video-seek', '12', 'input');
    await until(() => d.videoStats().index === 12);
    set('video-seek', '5', 'input');
    await until(() => d.videoStats().index === 5);
    if (first !== d.canvasHash()) throw new Error('Seek did not reproduce frame 5');
  }
  button.click();
  if (action === 'cancel') {
    await until(() => note.textContent.startsWith('Exporting MP4'));
    button.click();
  }
  await until(() => button.textContent.startsWith('Export'));
  if (action === 'save' && note.textContent.startsWith('Saved')) {
    const player = document.createElement('video');
    player.muted = true;
    player.style.cssText = 'position:fixed;inset:0;z-index:9999;width:320px;height:180px';
    document.body.appendChild(player);
    player.src = url;
    try { await player.play(); }
    catch (error) { throw new Error('Cannot play ' + url + ' (' + error.message + ')'); }
    await until(() => player.ended);
    if (!player.videoWidth || player.currentTime < 1.95) throw new Error('Incomplete playback at ' + player.currentTime);
    player.remove();
  }
  return { note: note.textContent };
}

function run(source, action, output = target) {
  const script = path.join(dir, 'check.js');
  const report = path.join(dir, 'report.json');
  fs.writeFileSync(script, '(' + inPage + ')(' + JSON.stringify(action) + ',' +
    JSON.stringify(pathToFileURL(output).href) + ',' + (source === opus) + ').catch(e => ({ok:false, failures:[String(e)]}))');
  const appImage = process.env.DITHER_SMOKE_APPIMAGE;
  const result = spawnSync(appImage || require('electron'), [
    appImage ? '--appimage-extract-and-run' : '.', '--smoke', '--smoke-script', script,
  ], {
    cwd: path.join(__dirname, '..'), encoding: 'utf8', timeout: 90000,
    env: { ...process.env, DITHER_NO_SPLASH: '1', DITHER_SMOKE_REPORT: report,
      DITHER_SMOKE_DIR: dir, DITHER_SMOKE_OPEN: source, DITHER_SMOKE_SAVE: output },
  });
  assert.equal(result.status, 0, String(result.error || result.stdout + result.stderr));
  const { ok, result: { note } } = JSON.parse(fs.readFileSync(report));
  assert.ok(ok);
  assert.match(note, { save: /^Saved /, cancel: /cancelled/, overwrite: /different file/ }[action]);
  assert.ok(!fs.readdirSync(dir).some(f => f.startsWith('.dither-')), 'leftover temporary files');
  console.log(action, note);
}

function checkMovie(audio) {
  const { format, streams } = JSON.parse(execFileSync('ffprobe',
    ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', target]));
  assert.match(format.format_name, /mp4/);
  assert.ok(Math.abs(Number(format.duration) - 2) < 0.04);
  assert.deepEqual(streams.map(s => s.codec_name), audio ? ['h264', 'aac'] : ['h264']);
  const [v, a] = streams;
  assert.deepEqual([v.width, v.height, v.pix_fmt, v.avg_frame_rate, v.nb_frames],
    [320, 180, 'yuv420p', '15/1', '30']);
  const { frames } = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'v',
    '-show_entries', 'frame=pts_time', '-of', 'json', target]));
  assert.equal(frames.length, 30);
  frames.forEach((f, i) => assert.ok(Math.abs(f.pts_time - i / 15) < 0.0001));
  // The Opus case exercises Transform. All cases use a two-ink print.
  const rgb = ffmpeg('-i', target, '-frames:v', '1', '-pix_fmt', 'rgb24', '-f', 'rawvideo', '-');
  let white = 0;
  for (let i = 0; i < rgb.length; i += 3) {
    assert.ok(Math.abs(rgb[i] - rgb[i + 1]) < 8 && Math.abs(rgb[i] - rgb[i + 2]) < 8);
    if (rgb[i] > 230) white++;
  }
  assert.ok(white > 500 && white < 55000);
  if (audio) {
    // The AAC tone starts late. Its last packet may include encoder padding.
    if (audio === 'aac') {
      const packets = file => ffmpeg('-i', file, '-map', '0:a:0', '-c', 'copy', '-f', 'adts', '-');
      assert.deepEqual(packets(target), packets(clip));
      const [original] = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-select_streams', 'a:0',
        '-show_streams', '-of', 'json', clip])).streams;
      assert.ok(Math.abs(a.start_time - original.start_time) < 0.002);
      assert.ok(Math.abs(a.duration - original.duration) <= 1024 / original.sample_rate);
    } else {
      assert.ok(Math.abs(a.start_time) < 0.03);
      assert.ok(Math.abs(a.duration - 2) < 0.04);
    }
    const pcm = ffmpeg('-i', target, '-map', '0:a:0', '-ar', '48000', '-f', 's16le', '-');
    let crossings = 0;
    for (let i = 4800; i < 52800; i++) {
      if (pcm.readInt16LE(2 * i) <= 0 && pcm.readInt16LE(2 * i + 2) > 0) crossings++;
    }
    assert.ok(Math.abs(crossings - 523) < 3, 'expected a 523 Hz tone, got ' + crossings);
  }
  console.log('Decoded 30 dithered frames at 15 fps', audio ? 'with ' + audio + ' source tone' : 'without audio');
}

try {
  ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=24:d=2',
    '-itsoffset', '0.25', '-f', 'lavfi', '-i', 'sine=f=523:r=48000:d=1.5',
    '-c:v', 'libx264', '-c:a', 'aac', clip);
  ffmpeg('-i', clip, '-an', '-c:v', 'copy', silent);
  ffmpeg('-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=24:d=2',
    '-f', 'lavfi', '-i', 'sine=f=523:r=48000:d=2', '-c:v', 'libvpx', '-c:a', 'libopus', opus);
  const original = fs.readFileSync(clip);
  run(clip, 'overwrite', clip);
  assert.deepEqual(fs.readFileSync(clip), original);
  fs.writeFileSync(target, 'previous proof');
  run(clip, 'cancel');
  assert.equal(fs.readFileSync(target, 'utf8'), 'previous proof');
  run(clip, 'save');
  checkMovie('aac');
  run(opus, 'save');
  checkMovie('opus');
  run(silent, 'save');
  checkMovie(false);
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
