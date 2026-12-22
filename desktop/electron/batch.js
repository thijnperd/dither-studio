/* Only the main process chooses paths. The renderer requests an index in
 * the user's selection. Every run gets a new directory, even on retry. */
'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const png = Buffer.from([137,80,78,71,13,10,26,10]);

async function scan(folder, extensions) {
  const entries = await fs.readdir(folder, { withFileTypes: true });
  const files = entries.filter(entry => entry.isFile() &&
    extensions.includes(path.extname(entry.name).slice(1).toLowerCase()))
    .map(entry => entry.name).sort((a,b) => a.localeCompare(b, 'en', {numeric: true}));
  return { folder, files, parent: folder, output: null };
}

async function begin(batch) {
  if (!batch.files.length) throw new Error('No supported images');
  const base = path.join(batch.parent, 'Dither Studio exports');
  for (let n = 1; ; n++) {
    const folder = n === 1 ? base : base + ' ' + n;
    try {
      await fs.mkdir(folder);
      batch.output = folder;
      return folder;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

function fileAt(batch, index) {
  if (!Number.isInteger(index) || !batch.files[index]) throw new Error('Unknown batch image');
  return batch.files[index];
}

async function read(batch, index) {
  const file = path.join(batch.folder, fileAt(batch, index));
  if (!(await fs.lstat(file)).isFile()) throw new Error('Image is no longer a file');
  const data = await fs.readFile(file);
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength);
}

async function write(batch, index, bytes) {
  const file = fileAt(batch, index);
  const data = Buffer.from(bytes);
  if (!batch.output || !data.subarray(0, png.length).equals(png)) throw new Error('Invalid PNG output');
  // Numbering also disambiguates a.jpg and a.png, including on case-insensitive disks.
  const stem = path.parse(file).name;
  const name = String(index + 1).padStart(4, '0') + '-' + Array.from(stem).slice(0, 60).join('') + '.png';
  const target = path.join(batch.output, name);
  const handle = await fs.open(target, 'wx');
  try {
    await handle.writeFile(data);
    await handle.close();
  } catch (error) {
    await handle.close().catch(() => {});
    await fs.unlink(target).catch(() => {});
    throw error;
  }
  return target;
}

function install({ ipcMain, choose, extensions }) {
  const sessions = new WeakMap();
  function current(event) {
    const batch = sessions.get(event.sender);
    if (!batch) throw new Error('Choose a folder first');
    return batch;
  }
  ipcMain.handle('ds:batch-source', async event => {
    const folder = await choose('Choose a folder of images');
    if (!folder) return null;
    const batch = await scan(folder, extensions);
    sessions.set(event.sender, batch);
    return { folder, count: batch.files.length };
  });
  ipcMain.handle('ds:batch-parent', async event => {
    const batch = current(event);
    const parent = await choose('Choose where to create the export folder');
    if (parent) batch.parent = parent;
    return batch.parent;
  });
  ipcMain.handle('ds:batch-begin', event => begin(current(event)));
  ipcMain.handle('ds:batch-read', async (event, i) => {
    const batch = current(event);
    const name = fileAt(batch, i);
    try { return { name, bytes: await read(batch, i) }; }
    catch (error) { return { name, error: 'Could not read file' }; }
  });
  ipcMain.handle('ds:batch-write', (event, i, data) => write(current(event), i, data));
  ipcMain.handle('ds:batch-close', event => sessions.delete(event.sender));
}

module.exports = { install, scan, begin, read, write };
