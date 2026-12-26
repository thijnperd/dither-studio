/* Export the open clip on its media clock. FFmpeg reads the original timestamps
 * and audio. Only one RGBA frame at a time crosses the isolated renderer bridge,
 * so an expensive recipe slows the export without dropping or retiming frames. */
'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn, execFile } = require('node:child_process');
const probe = require('node:util').promisify(execFile);
const { randomUUID } = require('node:crypto');

async function executable(tool) {
  const name = process.platform === 'win32' ? tool + '.exe' : tool;
  const dirs = (process.env.PATH || '').split(path.delimiter);
  if (process.platform === 'darwin') dirs.push('/opt/homebrew/bin', '/usr/local/bin');
  for (const dir of dirs) {
    if (!path.isAbsolute(dir)) continue;
    const file = path.join(dir, name);
    try {
      await fs.access(file, fs.constants.X_OK);
      if ((await fs.stat(file)).isFile()) return file;
    } catch { /* try the next absolute PATH entry */ }
  }
  throw new Error('Install FFmpeg and ffprobe on your PATH, then restart Dither Studio. WebM is still available.');
}

async function stamp(file) {
  const s = await fs.stat(file);
  return [s.dev, s.ino, s.size, s.mtimeMs].join('/');
}

async function destinationStamp(file) {
  try { return await stamp(file); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

// Rawvideo is a byte stream. A pipe read can span frames or split a scanline.
async function* frames(stream, size) {
  let bytes = Buffer.allocUnsafeSlow(size);
  let used = 0;
  for await (const chunk of stream) {
    for (let pos = 0; pos < chunk.length;) {
      const n = chunk.copy(bytes, used, pos);
      pos += n;
      used += n;
      if (used === size) {
        yield bytes.buffer;
        bytes = Buffer.allocUnsafeSlow(size);
        used = 0;
      }
    }
  }
  if (used) throw new Error('FFmpeg returned an incomplete frame.');
}

async function encode({ binary, ffprobe, source, output, width, height, fps, render, controller }) {
  const { signal } = controller;
  const children = [];
  function run(args, stdio) {
    const child = spawn(binary, ['-hide_banner', '-nostdin', '-loglevel', 'error', '-xerror', ...args],
      { stdio, windowsHide: true });
    let detail = '';
    child.stderr.on('data', chunk => { detail = (detail + chunk).slice(-2000); });
    child.on('error', error => controller.abort(error));
    child.closed = new Promise(resolve => child.once('close', code => {
      if (code !== 0) {
        const message = /unknown encoder|encoder .*not found/i.test(detail)
          ? 'Use an FFmpeg build with libx264 and AAC.'
          : detail.trim().slice(0, 250) || 'Check the clip, FFmpeg codecs and free space.';
        controller.abort(new Error('FFmpeg failed. ' + message));
      }
      resolve();
    }));
    children.push(child);
    return child;
  }

  // Limit input to local movie containers. Never interpret a playlist or URL.
  const input = ['-protocol_whitelist', 'file', '-format_whitelist',
    'mov,mp4,m4a,3gp,3g2,mj2,matroska,webm,avi', '-i', source];
  const stop = () => children.forEach(child => {
    if (child.exitCode === null) child.kill('SIGKILL');
  });
  signal.addEventListener('abort', stop, { once: true });
  try {
    signal.throwIfAborted();
    // Probe before mapping. A missing, unsupported or empty audio codec must
    // never turn a clip with sound into a successful silent export.
    const { stdout } = await probe(ffprobe, ['-v', 'error', '-select_streams', 'a:0',
      '-show_entries', 'stream=codec_name', '-of', 'json', ...input],
      { windowsHide: true, signal, timeout: 30000 }).catch(error => {
      signal.throwIfAborted();
      throw new Error('Cannot inspect source audio. ' + (error.stderr || 'Check ffprobe and the clip.').trim().slice(0, 200));
    });
    signal.throwIfAborted();
    const [audio] = JSON.parse(stdout).streams;
    const audioArgs = !audio ? ['-an'] : ['-map', '1:a:0', '-c:a',
      ...(audio.codec_name === 'aac' ? ['copy'] : ['aac', '-b:a', '192k'])];
    const decoder = run([...input, '-map', '0:V:0', '-vf',
      'fps=' + fps + ':start_time=0:round=near,scale=' + width + ':' + height + ':flags=lanczos',
      '-pix_fmt', 'rgba', '-f', 'rawvideo', 'pipe:1'], ['ignore', 'pipe', 'pipe']);
    const encoder = run(['-n', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-video_size', width + 'x' + height,
      '-framerate', String(fps), '-i', 'pipe:0', ...(audio ? input : []), '-map', '0:v:0', ...audioArgs,
      '-abort_on', 'empty_output_stream', '-c:v', 'libx264', '-crf', '15', '-preset', 'fast',
      '-pix_fmt', 'yuv420p', '-movflags', '+faststart',
      '-f', 'mp4', output], ['pipe', 'ignore', 'pipe']);
    encoder.stdin.on('error', error => controller.abort(error));
    let index = 0;
    for await (const data of frames(decoder.stdout, width * height * 4)) {
      signal.throwIfAborted();
      const pixels = await render(data, index++, signal);
      signal.throwIfAborted();
      if (!(pixels instanceof ArrayBuffer) || pixels.byteLength !== data.byteLength) {
        throw new Error('The press could not render this frame.');
      }
      await new Promise((resolve, reject) => {
        encoder.stdin.write(Buffer.from(pixels), error => error ? reject(error) : resolve());
      });
    }
    await decoder.closed;
    signal.throwIfAborted();
    if (!index) throw new Error('No video frames decoded.');
    encoder.stdin.end();
    await encoder.closed;
    signal.throwIfAborted();
    return !!audio;
  } catch (error) {
    controller.abort(error);
    throw signal.reason;
  } finally {
    signal.removeEventListener('abort', stop);
    await Promise.all(children.map(child => child.closed));
  }
}

function install({ ipcMain, answerSave, getWindow }) {
  let clip, active;
  const owns = event => event.sender === getWindow()?.webContents &&
    event.senderFrame === event.sender.mainFrame;

  function cancel() {
    active?.controller.abort();
  }
  ipcMain.on('ds:mp4-cancel', event => { if (owns(event)) cancel(); });

  ipcMain.handle('ds:mp4-export', async (event, settings) => {
    if (!owns(event) || active || !clip || settings?.id !== clip.id) {
      return { error: 'Open the clip again before exporting.' };
    }
    const { width, height, fps } = settings;
    if (![width, height].every(n => Number.isInteger(n) && n >= 2 && n <= 720 && n % 2 === 0)
      || !Number.isInteger(fps) || fps < 1 || fps > 30) return { error: 'Invalid frame size or rate.' };

    const { source, original } = clip;
    const controller = new AbortController();
    const { signal } = controller;
    let finish;
    active = { controller, done: new Promise(resolve => { finish = resolve; }) };
    let folder;
    try {
      const binary = await executable('ffmpeg');
      const ffprobe = await executable('ffprobe');
      signal.throwIfAborted();
      const output = await answerSave({
        title: 'Export clip as MP4', defaultPath: path.parse(source).name + '-dither.mp4',
        filters: [{ name: 'MP4 video', extensions: ['mp4'] }],
      });
      if (!output) return { cancelled: true };
      if (path.extname(output).toLowerCase() !== '.mp4') throw new Error('Choose a filename ending in .mp4.');
      const existing = await destinationStamp(output);
      if (source === output || existing === original) throw new Error('Choose a different file from the source clip.');
      if (await stamp(source) !== original) throw new Error('Clip changed. Reopen it before exporting.');
      signal.throwIfAborted();
      folder = await fs.mkdtemp(path.join(path.dirname(output), '.dither-'));
      const temporary = path.join(folder, 'proof.mp4');
      const render = (data, index, signal) => new Promise((resolve, reject) => {
        const token = randomUUID();
        const timer = setTimeout(() => controller.abort(new Error('The press stopped responding.')), 60000);
        function cleanup() {
          clearTimeout(timer);
          ipcMain.off('ds:mp4-pixels', reply);
          signal.removeEventListener('abort', aborted);
        }
        function aborted() { cleanup(); reject(signal.reason); }
        function reply(from, key, pixels) {
          if (!owns(from) || key !== token) return;
          cleanup();
          resolve(pixels);
        }
        signal.addEventListener('abort', aborted, { once: true });
        ipcMain.on('ds:mp4-pixels', reply);
        event.sender.send('ds:mp4-frame', { token, data, index });
      });
      const audio = await encode({ binary, ffprobe, source, output: temporary, width, height, fps, render, controller });
      if (await stamp(source) !== original) throw new Error('Clip changed during export. Reopen it and try again.');
      if (await destinationStamp(output) !== existing) throw new Error('Destination changed during export. Choose a new filename.');
      signal.throwIfAborted();
      await fs.rename(temporary, output);
      return { name: path.basename(output), audio };
    } catch (error) {
      return error.name === 'AbortError' ? { cancelled: true } : { error: error.message };
    } finally {
      if (folder) await fs.rm(folder, { recursive: true, force: true }).catch(() => {});
      active = null;
      finish();
    }
  });

  return {
    cancel,
    get pending() { return active?.done; },
    async open(file, read) {
      const original = await stamp(file);
      const payload = await read(file);
      clip = { source: file, original, id: randomUUID() };
      return { ...payload, clipId: clip.id };
    },
  };
}

module.exports = { install };
