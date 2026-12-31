// DST1 ArrayBuffers live separately so listing eight prints never materialises
// eight full-resolution sources. A single transaction enforces both limits.
(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const draft = 'draft';
  const maxFile = 16 * 1024 * 1024;
  const budget = 64 * 1024 * 1024;
  const shelf = $('shelf-status');
  const status = $('stat-status');
  const dialog = $('library');
  let database;

  function open() {
    if (!database) database = new Promise((resolve, reject) => {
      const request = indexedDB.open('dither-projects:' + new URL('.', location.href).pathname, 1);
      request.onupgradeneeded = () => {
        request.result.createObjectStore('list', { keyPath: 'id' });
        request.result.createObjectStore('files');
      };
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = null; };
        resolve(db);
      };
      request.onerror = () => reject(request.error);
    }).catch(error => { database = null; throw error; });
    return database;
  }

  async function transaction(mode, action) {
    const db = await open();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(['list', 'files'], mode);
      const result = action(tx.objectStore('list'), tx.objectStore('files'));
      tx.oncomplete = () => resolve(result?.result);
      tx.onabort = () => reject(tx.error);
    });
  }

  function store(meta, bytes) {
    let full = false;
    return transaction('readwrite', (list, files) => {
      const read = list.getAll();
      read.onsuccess = () => {
        const copies = read.result.filter(item => item.id !== draft);
        // Reserve enough space for the next recovery draft even if it grows.
        if (meta.id !== draft && (copies.length >= 8 ||
            copies.reduce((n, item) => n + item.size, meta.size) > budget - maxFile)) { full = true; return; }
        files.put(bytes, meta.id);
        list.put(meta);
      };
      return read;
    }).then(() => {
      if (full) {
        throw new Error('Shelf full. Export and delete a saved copy first.');
      }
    });
  }

  const get = id => transaction('readonly', (_, files) => files.get(id));

  function install({ state, canvas, encode, restore, download, exportName, flush, initial, hasNewSource }) {
    let timer, revision = 0, pending = false;
    const message = line => { shelf.textContent = line; status.textContent = line; };
    const storageError = () => message('Storage unavailable or full. Export .dither to keep this print.');

    function project() {
      if (!state.source || state.videoOn) throw new Error('Open a still image first.');
      return encode();
    }

    async function save(id) {
      const at = revision;
      try {
        const bytes = project();
        const thumb = document.createElement('canvas');
        const ratio = 112 / Math.max(canvas.width, canvas.height);
        thumb.width = Math.max(1, Math.round(canvas.width * ratio));
        thumb.height = Math.max(1, Math.round(canvas.height * ratio));
        thumb.getContext('2d').drawImage(canvas, 0, 0, thumb.width, thumb.height);
        await store({ id, name: state.name, date: Date.now(), size: bytes.byteLength,
          thumb: thumb.toDataURL('image/png') }, bytes);
        if (at === revision) shelf.textContent = id === draft ? 'Draft saved locally.' : 'Saved a copy.';
        if (dialog.open) await list();
      } catch (error) {
        if (error.message?.startsWith('Shelf full')) message(error.message);
        else storageError();
      }
    }

    function commit() {
      clearTimeout(timer);
      if (!pending || state.videoOn) return;
      pending = false;
      return save(draft);
    }

    function changed() {
      if (!state.source || state.videoOn) return;
      revision++;
      pending = true;
      clearTimeout(timer);
      timer = setTimeout(commit, 650);
    }

    async function load(payload, startup = false) {
      const size = payload instanceof Blob ? payload.size : payload?.byteLength;
      if (!size || size > maxFile) throw new Error('Choose a .dither file up to 16 MiB.');
      const bytes = payload instanceof Blob ? await payload.arrayBuffer() : payload;
      if (startup && (revision || hasNewSource())) return;
      restore(bytes);
      dialog.close();
      message(startup ? 'Recovered local draft' : 'Project opened');
      if (!startup) changed();
    }

    async function remove(id) {
      if (!confirm(id ? 'Delete this local copy?' : 'Delete all local copies and the recovery draft?')) return;
      if (!id || id === draft) {
        clearTimeout(timer);
        pending = false;
        revision++;
      }
      await transaction('readwrite', (list, files) => {
        for (const store of [list, files]) id ? store.delete(id) : store.clear();
      });
      shelf.textContent = 'Removed from this device.';
      await list();
    }

    async function list() {
      const items = await transaction('readonly', list => list.getAll());
      const recent = $('recent');
      recent.replaceChildren();
      $('clear-projects').disabled = !items.length;
      if (!items.length) recent.textContent = 'No local projects yet.';
      for (const item of items.sort((a, b) => b.date - a.date)) {
        const row = document.createElement('div');
        const button = document.createElement('button');
        const image = new Image();
        image.alt = '';
        image.src = item.thumb;
        const label = document.createElement('span');
        label.textContent = item.name;
        const date = document.createElement('small');
        date.textContent = (item.id === draft ? 'Draft · ' : '') + new Date(item.date).toLocaleString();
        label.append(date);
        button.append(image, label);
        button.className = 'open-copy';
        button.onclick = () => get(item.id).then(bytes => load(bytes)).catch(error => message(error.message));
        const del = document.createElement('button');
        del.className = 'btn';
        del.textContent = 'Delete';
        del.setAttribute('aria-label', 'Delete ' + label.innerText);
        del.onclick = () => remove(item.id).catch(storageError);
        row.append(button, del);
        recent.append(row);
      }
    }

    $('projects').onclick = () => {
      $('snapshot').disabled = $('export-project').disabled = state.videoOn || !state.source;
      dialog.showModal();
      commit();
      list().catch(storageError);
    };
    $('snapshot').onclick = async () => {
      $('snapshot').disabled = true;
      try {
        await flush();
        await save(Date.now() + '-' + Math.random());
      } finally { $('snapshot').disabled = false; }
    };
    $('clear-projects').onclick = () => remove().catch(storageError);
    $('export-project').onclick = () => {
      try { download(new Blob([project()], { type: 'application/x-dither-studio' }), exportName('.dither')); }
      catch (error) { message(error.message); }
    };
    $('open-project').onclick = () => $('project-file').click();
    $('project-file').onchange = event => {
      const file = event.target.files[0];
      event.target.value = '';
      if (file) load(file).catch(error => message(error.message));
    };
    window.addEventListener('pagehide', commit);
    document.addEventListener('visibilitychange', () => { if (document.hidden) commit(); });

    // A blocked database must not leave the editor blank. Never replace
    // the source after the user has already started another print.
    const fallback = setTimeout(initial, 4000);
    get(draft).then(async bytes => {
      if (!revision && bytes) await load(bytes, true);
    }, storageError).catch(() => message('Draft unreadable. Open a copy or import a .dither file.'))
      .finally(() => {
        clearTimeout(fallback);
        if (!revision && !state.source) initial();
      });
    return { changed, commit };
  }
  window.DitherProjects = { install };
})();
