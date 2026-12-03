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

  function paletteColorsFor(app, paletteId) {
    const list = app && app.catalogues && Array.isArray(app.catalogues.PALETTES)
      ? app.catalogues.PALETTES : [];
    const found = list.find(function (p) { return p.id === paletteId; });
    return found && Array.isArray(found.colors) && found.colors.length
      ? found.colors
      : [[0, 0, 0], [255, 255, 255]];
  }

  function swatchStrip(colors, name) {
    const strip = document.createElement('span');
    strip.className = 'palette-manager-swatches';
    strip.setAttribute('aria-label', 'Palette inks for ' + name);
    const shown = colors.length > 16 ? 16 : colors.length;
    for (let i = 0; i < shown; i++) {
      const color = colors[i];
      const chip = document.createElement('span');
      chip.className = 'palette-manager-swatch';
      chip.style.background = 'rgb(' + color[0] + ',' + color[1] + ',' + color[2] + ')';
      strip.appendChild(chip);
    }
    return strip;
  }

  function open() {
    const app = global.DS;
    if (!app || typeof app.applyRecipe !== 'function') return false;
    let recipes = readStore();
    let fileInput = null;
    let listHost = null;
    let filterBar = null;
    let filterInput = null;
    let countNote = null;
    let handle = null;
    let query = '';
    const activeTimers = [];

    function clearTimers() {
      while (activeTimers.length) clearTimeout(activeTimers.pop());
    }

    function drawList() {
      if (!listHost) return;
      clearTimers();
      listHost.textContent = '';

      if (filterBar) filterBar.hidden = recipes.length === 0;
      if (countNote) countNote.textContent = recipes.length + ' / ' + MAX + ' recipes';

      if (!recipes.length) {
        listHost.appendChild(Dialog.empty('The shelf is empty. Name the current proof above and save it here.'));
        return;
      }

      const q = query.trim().toLowerCase();
      const shown = q
        ? recipes.filter(function (recipe) {
            return (recipe.name + ' ' + recipeLine(recipe)).toLowerCase().indexOf(q) >= 0;
          })
        : recipes;

      if (!shown.length) {
        listHost.appendChild(Dialog.empty('No recipes match “' + query.trim() + '”.'));
        return;
      }

      shown.forEach(function (recipe) {
        const row = document.createElement('div');
        row.className = 'palette-manager-row tool-recipe-row';

        row.appendChild(swatchStrip(paletteColorsFor(app, recipe.settings && recipe.settings.palette), recipe.name));

        const main = document.createElement('div');
        main.className = 'palette-manager-main';
        const nameInput = document.createElement('input');
        nameInput.type = 'text';
        nameInput.className = 'palette-manager-name';
        nameInput.maxLength = 60;
        nameInput.value = recipe.name;
        nameInput.spellcheck = false;
        nameInput.setAttribute('aria-label', 'Name of ' + recipe.name);
        const meta = document.createElement('span');
        meta.className = 'palette-manager-meta';
        meta.textContent = recipeLine(recipe) + ' · ' + savedLabel(recipe.saved);
        main.appendChild(nameInput);
        main.appendChild(meta);
        row.appendChild(main);

        const tools = document.createElement('div');
        tools.className = 'palette-manager-tools';

        const use = document.createElement('button');
        use.type = 'button';
        use.className = 'btn btn-primary';
        use.textContent = 'Use';
        use.setAttribute('aria-label', 'Use ' + recipe.name);
        use.addEventListener('click', function () {
          app.applyRecipe(recipe.settings, recipe.text);
          if (handle) handle.close();
        });

        const rename = document.createElement('button');
        rename.type = 'button';
        rename.className = 'btn';
        rename.textContent = 'Rename';
        rename.setAttribute('aria-label', 'Rename ' + recipe.name);
        rename.disabled = true;

        function commitRename() {
          const next = nameInput.value.trim();
          if (!next) {
            if (handle) handle.setStatus('A recipe needs a name');
            nameInput.focus();
            return;
          }
          if (recipes.some(function (seen) { return seen.id !== recipe.id && seen.name === next; })) {
            if (handle) handle.setStatus('Another recipe already uses “' + next + '”');
            nameInput.focus();
            return;
          }
          const prev = recipe.name;
          recipe.name = next;
          if (!writeStore(recipes)) {
            recipe.name = prev;
            if (handle) handle.setStatus('Could not save the new name');
            return;
          }
          if (handle) handle.setStatus('Renamed “' + prev + '” to “' + next + '”');
          drawList();
        }

        nameInput.addEventListener('input', function () {
          const val = nameInput.value.trim();
          rename.disabled = !val || val === recipe.name;
        });
        nameInput.addEventListener('keydown', function (event) {
          if (event.key === 'Enter') {
            event.preventDefault();
            if (!rename.disabled) commitRename();
          }
        });
        rename.addEventListener('click', commitRename);

        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn';
        remove.dataset.action = 'delete';
        remove.textContent = 'Delete';
        remove.setAttribute('aria-label', 'Delete ' + recipe.name);
        let confirming = false;
        let timer = 0;
        remove.addEventListener('click', function () {
          if (!confirming) {
            confirming = true;
            remove.textContent = 'Delete?';
            remove.classList.add('is-confirming');
            timer = setTimeout(function () {
              confirming = false;
              remove.textContent = 'Delete';
              remove.classList.remove('is-confirming');
            }, 3000);
            activeTimers.push(timer);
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

        tools.appendChild(use);
        tools.appendChild(rename);
        tools.appendChild(remove);
        row.appendChild(tools);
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
      size: 'wide',
      kicker: 'Plugins · Recipe Shelf',
      title: 'Recipe Shelf',
      note: 'Save complete looks locally with their Type layout, rename inline, or export and share the whole shelf as one JSON bundle.',
      onClose: clearTimers,
      build: function (body, opened) {
        handle = opened;
        const currentSettings = app.currentSettings();
        const currentText = app.currentText ? app.currentText() : null;

        const savePanel = document.createElement('div');
        savePanel.className = 'tool-panel';
        savePanel.appendChild(Dialog.sectionHead(
          'Save current proof',
          recipeLine({ settings: currentSettings, text: currentText })
        ));

        const row = document.createElement('div');
        row.className = 'tool-row';
        const name = document.createElement('input');
        name.type = 'text';
        name.maxLength = 60;
        name.placeholder = 'Name this recipe…';
        name.setAttribute('aria-label', 'Name for the recipe to save');
        name.style.flex = '1 1 240px';
        const keep = document.createElement('button');
        keep.type = 'button';
        keep.className = 'btn btn-primary';
        keep.textContent = 'Save current';
        row.appendChild(name);
        row.appendChild(keep);
        savePanel.appendChild(row);
        body.appendChild(savePanel);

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
          query = '';
          if (filterInput) filterInput.value = '';
          opened.setStatus('Saved “' + entry.name + '”');
          drawList();
        }

        keep.addEventListener('click', saveCurrent);
        name.addEventListener('keydown', function (event) {
          if (event.key === 'Enter') {
            event.preventDefault();
            saveCurrent();
          }
        });

        filterBar = document.createElement('div');
        filterBar.className = 'tool-row';
        const searchWrap = document.createElement('label');
        searchWrap.className = 'tool-search tool-grow';
        const searchIcon = document.createElement('span');
        searchIcon.className = 'ui-glyph ui-glyph--sm';
        searchIcon.style.setProperty('--ui-icon', "url('../assets/icons/search.svg')");
        searchIcon.setAttribute('aria-hidden', 'true');
        filterInput = document.createElement('input');
        filterInput.type = 'search';
        filterInput.placeholder = 'Filter saved recipes…';
        filterInput.setAttribute('aria-label', 'Filter saved recipes');
        filterInput.addEventListener('input', function () {
          query = filterInput.value;
          drawList();
        });
        searchWrap.appendChild(searchIcon);
        searchWrap.appendChild(filterInput);
        countNote = document.createElement('span');
        countNote.className = 'tool-readout tool-status';
        filterBar.appendChild(searchWrap);
        filterBar.appendChild(countNote);
        body.appendChild(filterBar);

        listHost = document.createElement('div');
        listHost.className = 'palette-manager-list';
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
