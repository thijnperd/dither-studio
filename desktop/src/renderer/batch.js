/* One file at a time, independent of the editor's canvas, cache and history. */
(function () {
  'use strict';
  const $ = id => document.getElementById('batch-' + id);
  const dialog = document.getElementById('batch');
  const desktop = window.ditherDesktop;
  const api = desktop && desktop.batch;
  const modal = window.DitherModal;
  const status = $('status');
  const progress = $('progress');
  const errors = $('errors');
  const list = errors.querySelector('ul');
  let selection, recipe, queue, lastPath;
  let running = false;
  let stopping = false;
  let choosing = false;

  function controls() {
    $('source').disabled = $('scale').disabled = running || choosing;
    $('parent').disabled = running || choosing || !selection?.count;
    $('start').disabled = running || choosing || !selection?.count;
    progress.hidden = !running && !progress.value;
    $('start').hidden = running;
    $('start').classList.toggle('btn-primary', !lastPath);
    $('start').textContent = selection?.count ? 'Process ' + selection.count + (selection.count === 1 ? ' image' : ' images') : 'Process folder';
    $('close').disabled = stopping || choosing;
    $('close').textContent = running ? 'Stop batch' : 'Close';
    $('reveal').hidden = !lastPath;
  }

  function reset() {
    lastPath = null;
    progress.value = 0;
    list.replaceChildren();
    errors.open = false;
    errors.hidden = true;
  }

  async function choose(source) {
    choosing = true;
    controls();
    try {
      if (source) {
        const picked = await api.source();
        if (!picked) return;
        selection = picked;
        reset();
        $('folder').textContent = picked.folder;
        $('destination').textContent = 'New subfolder beside the images';
        status.textContent = picked.count ? 'Ready · ' + picked.count + (picked.count === 1 ? ' image in this folder' : ' images in this folder') :
          'No images found. Choose a folder with PNG, JPEG, WebP, GIF, BMP or AVIF files.';
      } else {
        $('destination').textContent = 'New subfolder in ' + await api.parent();
      }
    } catch (error) { status.textContent = 'Cannot open folder · ' + error.message; }
    finally { choosing = false; controls(); }
  }

  function close() {
    if (choosing) return;
    if (running) {
      stopping = true;
      queue.dispose();
      status.textContent = 'Stopping…';
      controls();
      return;
    }
    api.close();
    recipe = selection = null;
    modal.markClosed(dialog);
    dialog.close();
  }

  async function processOne(index, scale) {
    const file = await api.read(index);
    if (stopping) return;
    status.textContent = (index + 1) + ' / ' + selection.count + ' · ' + file.name;
    try {
      if (file.error) throw new Error(file.error);
      const bitmap = await createImageBitmap(new Blob([file.bytes]));
      let source;
      try { source = recipe.imageData(bitmap); }
      finally { bitmap.close(); }
      if (stopping) return;
      let result;
      queue.request(source, [recipe.settings], true, frames => { result = frames[0]; });
      await queue.ready();
      if (stopping) return;
      const bytes = await recipe.png(result, scale);
      if (stopping) return;
      lastPath = await api.write(index, bytes);
      return true;
    } catch (error) {
      throw new Error(file.name + ' · ' + error.message);
    }
  }

  async function start() {
    if (!selection?.count || running || choosing) return;
    running = true;
    reset();
    status.textContent = 'Preparing export folder…';
    controls();
    $('close').focus();
    const scale = Number($('scale').value);
    const total = selection.count;
    progress.max = total;
    queue = window.DitherRenderQueue.create(window.DitherLib);
    let saved = 0, skipped = 0;
    try {
      $('destination').textContent = await api.begin();
      for (let i = 0; i < total && !stopping; i++) {
        try {
          if (await processOne(i, scale)) saved++;
        } catch (error) {
          if (stopping) break;
          skipped++;
          const row = document.createElement('li');
          row.textContent = error.message;
          list.appendChild(row);
          errors.hidden = false;
        }
        progress.value = saved + skipped;
        queue.clear();
      }
      status.textContent = (stopping ? 'Stopped' : 'Finished') + ' · ' + saved + ' saved · ' + skipped + ' skipped';
    } catch (error) {
      status.textContent = 'Cannot create export folder · ' + error.message;
    } finally {
      queue.dispose();
      queue = null;
      running = stopping = false;
      controls();
    }
  }

  function open(snapshot) {
    if (dialog.open || modal.anyOpen()) return;
    recipe = snapshot;
    reset();
    $('folder').textContent = 'No folder selected';
    $('destination').textContent = 'New subfolder beside the images';
    $('recipe').textContent = snapshot.label;
    $('scope').textContent = snapshot.scope;
    $('scale').value = snapshot.scale;
    status.textContent = 'Choose a folder to start. Subfolders are skipped.';
    controls();
    dialog.showModal();
    modal.markOpen(dialog);
  }

  $('source').onclick = () => choose(true);
  $('parent').onclick = () => choose(false);
  $('start').onclick = start;
  $('close').onclick = close;
  $('reveal').onclick = () => desktop.reveal(lastPath);
  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  modal.bindBackdropDismiss(dialog, close);
  window.DitherBatch = { open };
})();
