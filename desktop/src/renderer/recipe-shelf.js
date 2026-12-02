/* recipe-shelf.js - a local shelf of saved recipes (Recipe Shelf plugin).
 *
 * The Presets picker holds what ships and what packs add; this shelf holds what
 * the user kept. A recipe is stored exactly as the exporter writes one (the
 * engine settings plus the schema 2 Type block), so Use is the same merge an
 * imported file gets. The whole shelf travels as one bundle.
 *
 * Exposes: window.DitherRecipeShelf - { open, close, isOpen }.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  const Dialog = global.DitherToolDialog;
  if (!Core || !Dialog) return;

  const STORE = 'dither-studio.recipes';
  const MAX = 60;

  function newId() {
    return 'slot-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 7);
  }

  function cleanRecipe(entry) {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
    const settings = entry.settings;
    if (!settings || typeof settings !== 'object' || Array.isArray(settings)) return null;
    const name = typeof entry.name === 'string' ? entry.name.trim().slice(0, 60) : '';
    if (!name) return null;
    let cloned;
    try { cloned = JSON.parse(JSON.stringify(settings)); } catch (err) { return null; }
    const text = entry.text && typeof entry.text === 'object' && !Array.isArray(entry.text)
      ? JSON.parse(JSON.stringify(entry.text))
      : null;
    return {
      id: typeof entry.id === 'string' && /^[a-z0-9-]{1,64}$/.test(entry.id) ? entry.id : newId(),
      name: name,
      saved: typeof entry.saved === 'string' && !isNaN(Date.parse(entry.saved))
        ? entry.saved
        : new Date().toISOString(),
      settings: cloned,
      text: text,
    };
  }

  function readStore() {
    let raw = null;
    try { raw = global.localStorage.getItem(STORE); } catch (err) { return []; }
    if (!raw) return [];
    let parsed;
    try { parsed = JSON.parse(raw); } catch (err) { return []; }
    const list = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.recipes) ? parsed.recipes : [];
    const out = [];
    list.slice(0, MAX).forEach(function (entry) {
      const clean = cleanRecipe(entry);
      if (clean && !out.some(function (seen) { return seen.id === clean.id || seen.name === clean.name; })) out.push(clean);
    });
    return out;
  }

  function writeStore(recipes) {
    try {
      global.localStorage.setItem(STORE, JSON.stringify({ schema: 1, recipes: recipes.slice(0, MAX) }));
      return true;
    } catch (err) {
      return false;
    }
  }

  function savedLabel(iso) {
    const when = new Date(iso);
    if (isNaN(when.getTime())) return 'saved';
    return when.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }

  function recipeLine(recipe) {
    const settings = recipe.settings || {};
    return [settings.algorithm || 'recipe', settings.palette || 'palette']
      .join(' · ') + (recipe.text && recipe.text.on ? ' · type on' : '');
  }

  function open() {
    const app = global.DS;
    if (!app || typeof app.applyRecipe !== 'function') return false;
    let recipes = readStore();
    let fileInput = null;
    let listHost = null;
    let handle = null;

    function drawList() {
      if (!listHost) return;
      listHost.textContent = '';
      if (!recipes.length) {
        listHost.appendChild(Dialog.note('The shelf is empty. Name the current proof and save it here.'));
        return;
      }
      recipes.forEach(function (recipe) {
        const row = document.createElement('div');
        row.className = 'tool-list-row';

        const copy = document.createElement('div');
        copy.className = 'tool-grow';
        const title = document.createElement('strong');
        title.textContent = recipe.name;
        const meta = document.createElement('small');
        meta.textContent = recipeLine(recipe) + ' · ' + savedLabel(recipe.saved);
        copy.appendChild(title);
        copy.appendChild(document.createElement('br'));
        copy.appendChild(meta);

        const use = document.createElement('button');
        use.type = 'button';
        use.className = 'btn btn-primary';
        use.textContent = 'Use';
        use.setAttribute('aria-label', 'Use ' + recipe.name);
        use.addEventListener('click', function () {
          app.applyRecipe(recipe.settings, recipe.text);
          // The proof sits behind the window: close so the applied recipe is
          // what the user sees, with the app's own status line reporting it.
          if (handle) handle.close();
        });

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn';
        remove.textContent = 'Delete';
        remove.setAttribute('aria-label', 'Delete ' + recipe.name);
        let confirming = false;
        let timer = 0;
        remove.addEventListener('click', function () {
          if (!confirming) {
            confirming = true;
            remove.textContent = 'Sure?';
            timer = setTimeout(function () {
              confirming = false;
              remove.textContent = 'Delete';
            }, 3000);
            return;
          }
          clearTimeout(timer);
          recipes = recipes.filter(function (seen) { return seen.id !== recipe.id; });
          if (!writeStore(recipes)) {
            if (handle) handle.setStatus('Saved recipes could not be written on this machine');
          } else if (handle) {
            handle.setStatus('Removed ' + recipe.name);
          }
          drawList();
        });

        row.appendChild(copy);
        row.appendChild(use);
        row.appendChild(remove);
        listHost.appendChild(row);
      });
    }

    function mergeBundle(parsed) {
      const incoming = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.recipes) ? parsed.recipes : null;
      if (!incoming) {
        if (handle) handle.setStatus('That file is not a recipe shelf');
        return;
      }
      let added = 0;
      let skipped = 0;
      incoming.forEach(function (entry) {
        const clean = cleanRecipe(entry);
        if (!clean) { skipped += 1; return; }
        if (recipes.some(function (seen) { return seen.id === clean.id || seen.name === clean.name; })) {
          skipped += 1;
          return;
        }
        if (recipes.length >= MAX) { skipped += 1; return; }
        recipes.push(clean);
        added += 1;
      });
      if (writeStore(recipes) && handle) {
        handle.setStatus(added + ' recipe' + (added === 1 ? '' : 's') + ' added' +
          (skipped ? ' · ' + skipped + ' skipped' : ''));
      }
      drawList();
    }

    Dialog.open({
      id: 'recipe-shelf',
      kicker: 'Plugins · Recipe Shelf',
      title: 'Recipe Shelf',
      note: 'Recipes saved on this machine, with the Type setting beside the press so a rune recipe keeps its characters. The shelf stores text and settings only: no thumbnails and no network.',
      build: function (body, opened) {
        handle = opened;

        const row = document.createElement('div');
        row.className = 'tool-row';
        const name = document.createElement('input');
        name.type = 'text';
        name.maxLength = 60;
        name.placeholder = 'Name this recipe…';
        name.setAttribute('aria-label', 'Name for the recipe to save');
        name.style.flex = '1 1 220px';
        const keep = document.createElement('button');
        keep.type = 'button';
        keep.className = 'btn btn-primary';
        keep.textContent = 'Save the current recipe';
        row.appendChild(name);
        row.appendChild(keep);
        body.appendChild(row);

        function saveCurrent() {
          if (recipes.length >= MAX) {
            opened.setStatus('The shelf holds ' + MAX + ' recipes; delete one first');
            return;
          }
          const label = name.value.trim() || 'Recipe ' + (recipes.length + 1);
          if (recipes.some(function (seen) { return seen.name === label; })) {
            opened.setStatus('A recipe on the shelf already uses that name');
            name.focus();
            return;
          }
          const entry = cleanRecipe({
            id: newId(),
            name: label,
            saved: new Date().toISOString(),
            settings: app.currentSettings(),
            text: app.currentText ? app.currentText() : null,
          });
          if (!entry) {
            opened.setStatus('The current recipe could not be read');
            return;
          }
          recipes.push(entry);
          if (!writeStore(recipes)) {
            opened.setStatus('Saved recipes could not be written on this machine');
            recipes.pop();
            return;
          }
          name.value = '';
          opened.setStatus('Saved ' + entry.name);
          drawList();
        }

        keep.addEventListener('click', saveCurrent);
        name.addEventListener('keydown', function (event) {
          if (event.key === 'Enter') {
            event.preventDefault();
            saveCurrent();
          }
        });

        body.appendChild(Dialog.note('The shelf keeps the current name ordering; newest last.'));
        listHost = document.createElement('div');
        listHost.className = 'tool-list';
        body.appendChild(listHost);

        fileInput = document.createElement('input');
        fileInput.type = 'file';
        fileInput.accept = 'application/json,.json';
        fileInput.hidden = true;
        fileInput.addEventListener('change', function () {
          const file = fileInput.files && fileInput.files[0];
          fileInput.value = '';
          if (!file) return;
          const reader = new FileReader();
          reader.onload = function () {
            try {
              mergeBundle(JSON.parse(String(reader.result || '')));
            } catch (err) {
              opened.setStatus('That shelf file could not be read');
            }
          };
          reader.onerror = function () { opened.setStatus('That shelf file could not be read'); };
          reader.readAsText(file);
        });
        body.appendChild(fileInput);

        drawList();
      },
      actions: [
        {
          label: 'Export shelf',
          onClick: function (opened) {
            opened.saveBlob(new Blob([JSON.stringify({
              app: 'dither-studio',
              version: 2,
              recipes: recipes,
            }, null, 2)], { type: 'application/json' }), 'dither-studio-recipes.json');
            opened.setStatus('Exported ' + recipes.length + ' recipe' + (recipes.length === 1 ? '' : 's'));
          },
        },
        {
          label: 'Import shelf',
          onClick: function () { if (fileInput) fileInput.click(); },
        },
      ],
    });
    return true;
  }

  function close() {
    if (Dialog.isOpenFor('recipe-shelf')) Dialog.close();
  }

  function isOpen() { return Dialog.isOpenFor('recipe-shelf'); }

  global.DitherRecipeShelf = { open: open, close: close, isOpen: isOpen };
}(typeof window !== 'undefined' ? window : globalThis));
