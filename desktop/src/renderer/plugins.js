/* plugins.js - the declarative plugin manager.
 *
 * A plugin is a JSON package, never a script. The app ships the capabilities
 * (the Ink Extractor and Color Scheme Maker dialogs, Glyphwright and the
 * print, ink, effect and type tools) and a package switches one on, or
 * contributes presets or palettes. That keeps the offline renderer intact even
 * when a package comes from a repository nobody has reviewed.
 *
 * The desktop process does the HTTPS fetch (electron/plugins.js); this file
 * validates the package again with renderer/core.js, stores it in localStorage
 * and paints the manager. There is deliberately no `eval`, `Function` or
 * `import()` on a downloaded value.
 *
 * Exposes: window.DitherPlugins.
 */
(function (global) {
  'use strict';

  const Core = global.DitherCore;
  if (!Core) return;
  const $ = function (id) { return document.getElementById(id); };
  const desktop = global.ditherDesktop || null;
  const STORE = 'dither-studio.plugins.v1';

  const installed = new Map();
  const disabled = new Set();
  let lastUsed = '';
  const listeners = [];
  let catalogue = null;
  let catalogueSource = '';
  let catalogueError = '';
  let busy = false;
  let overlay = null;
  let list = null;
  let statusLine = null;
  let storageLine = null;
  let searchInput = null;
  let filterGroup = null;
  let searchQuery = '';
  let activeFilter = 'all';
  let categorySelect = null;
  let activeCategory = 'all';
  let restoreFocus = null;
  let opener = null;

  function note(text) {
    if (statusLine) statusLine.textContent = text;
    listeners.forEach(function (fn) {
      try { fn('status', { message: text }); } catch (err) { /* a listener is not the app */ }
    });
  }

  function emit(type, detail) {
    listeners.forEach(function (fn) {
      try { fn(type, detail); } catch (err) { /* a listener is not the app */ }
    });
  }

  function loadStored() {
    let raw = null;
    try { raw = global.localStorage.getItem(STORE); } catch (err) { return; }
    if (!raw) return;
    let parsed;
    try { parsed = JSON.parse(raw); } catch (err) { return; }
    const listOfPackages = Array.isArray(parsed) ? parsed : parsed && Array.isArray(parsed.plugins) ? parsed.plugins : [];
    listOfPackages.slice(0, 128).forEach(function (entry) {
      try {
        const pkg = Core.validatePluginPackage(entry);
        installed.set(pkg.id, pkg);
      } catch (err) { /* a corrupt entry is skipped, not fatal */ }
    });
    if (parsed && Array.isArray(parsed.disabled)) {
      parsed.disabled.forEach(id => { if (installed.has(id)) disabled.add(id); });
    }
  }

  function save() {
    try {
      global.localStorage.setItem(STORE, JSON.stringify({ plugins: Array.from(installed.values()), disabled: Array.from(disabled) }));
    } catch (err) { /* private mode, file://, or storage disabled: this session only */ }
  }

  function catalogueEntries() {
    if (!catalogue || !Array.isArray(catalogue.plugins)) return [];
    return catalogue.plugins.filter(function (entry) {
      return entry && /^[a-z][a-z0-9-]{1,47}$/.test(String(entry.id || ''));
    });
  }

  function setCatalogue(next, source, error) {
    catalogue = next;
    catalogueSource = source || '';
    catalogueError = error || '';
    render();
  }

  function fetchCatalogue(force, localOnly) {
    if (!desktop || !desktop.pluginsCatalogue) {
      setCatalogue(null, '', 'The plugin manager needs the desktop build');
      return Promise.resolve(null);
    }
    if (catalogue && !force) {
      render();
      return Promise.resolve(catalogue);
    }
    note(localOnly ? 'Reading bundled catalogue…' : 'Checking GitHub…');
    return desktop.pluginsCatalogue(!!force, !!localOnly).then(function (out) {
      if (!out || out.error) {
        setCatalogue(out && out.catalogue ? out.catalogue : null, out && out.source, (out && out.error) || 'The catalogue could not be read');
        note((out && out.error) || 'The catalogue could not be read');
        return catalogue;
      }
      setCatalogue(out.catalogue, out.source, '');
      note(out.source === 'github' ? 'Catalogue refreshed from GitHub' : 'Showing the bundled catalogue');
      return catalogue;
    }).catch(function (err) {
      setCatalogue(null, '', err && err.message ? err.message : 'The catalogue could not be read');
      note(catalogueError);
      return null;
    });
  }

  function install(id, localOnly) {
    if (!desktop || !desktop.pluginsPackage) {
      note('The plugin manager needs the desktop build');
      return Promise.resolve(null);
    }
    if (busy) return Promise.resolve(null);
    const wasFocused = list && list.contains(document.activeElement);
    busy = true;
    note('Installing ' + id + '…');
    render();
    return desktop.pluginsPackage(id, !!localOnly).then(function (out) {
      if (!out || out.error || !out.plugin) throw new Error((out && out.error) || 'The package was empty');
      const pkg = Core.validatePluginPackage(out.plugin);
      if (pkg.id !== id) throw new Error('The package id does not match the catalogue');
      installed.set(pkg.id, pkg);
      save();
      note(pkg.name + ' installed' + (out.source === 'bundled' ? ' from the bundled copy' : ' from GitHub'));
      emit('install', pkg);
      return pkg;
    }).catch(function (err) {
      note(err && err.message ? err.message : 'That plugin could not be installed');
      return null;
    }).then(function (pkg) {
      busy = false;
      render();
      if (wasFocused && isOpen() && document.activeElement === document.body) {
        const next = list.querySelector('[data-plugin="' + id + '"] button');
        (next || searchInput).focus();
      }
      return pkg;
    });
  }

  function enabled() {
    return Array.from(installed.values()).filter(pkg => !disabled.has(pkg.id));
  }

  function setEnabled(id, on) {
    const pkg = installed.get(id);
    const alreadyEnabled = !disabled.has(id);
    if (!pkg || alreadyEnabled === on) return false;
    if (on) disabled.delete(id);
    else disabled.add(id);
    if (!on && lastUsed === id) lastUsed = '';
    save();
    note(pkg.name + (on ? ' enabled' : ' disabled'));
    emit(on ? 'enable' : 'disable', pkg);
    render();
    return true;
  }

  function remove(id) {
    const pkg = installed.get(id);
    if (!pkg) return false;
    installed.delete(id);
    disabled.delete(id);
    if (lastUsed === id) lastUsed = '';
    save();
    note(pkg.name + ' removed');
    emit('remove', pkg);
    render();
    return true;
  }

  function installFromPackage(pkg) {
    const clean = Core.validatePluginPackage(pkg);
    installed.set(clean.id, clean);
    save();
    note(clean.name + ' installed from a file');
    emit('install', clean);
    render();
    return clean;
  }

  function has(capability) {
    for (const pkg of installed.values()) {
      if (pkg.kind === 'tool' && pkg.capability === capability && !disabled.has(pkg.id)) return true;
    }
    return false;
  }

  function tool(capability) {
    let found = null;
    enabled().forEach(function (pkg) {
      if (pkg.kind === 'tool' && pkg.capability === capability) found = pkg;
    });
    return found;
  }

  function presets() {
    const out = [];
    enabled().forEach(function (pkg) {
      if (pkg.kind !== 'preset-pack') return;
      pkg.data.presets.forEach(function (preset) {
        out.push({
          id: preset.id,
          name: preset.name,
          settings: preset.settings,
          text: preset.text,
          plugin: pkg.id,
          pluginName: pkg.name,
        });
      });
    });
    return out;
  }

  // Palette packs are the shareable form of a Color Scheme Maker export. The
  // prefixed id keeps a pack from shadowing a built-in or a custom import.
  function palettes() {
    const out = [];
    enabled().forEach(function (pkg) {
      if (pkg.kind !== 'palette-pack') return;
      pkg.data.palettes.forEach(function (palette) {
        out.push({
          id: 'plugin-' + pkg.id + '-' + palette.id,
          name: palette.name,
          colors: palette.colors,
          plugin: pkg.id,
          pluginName: pkg.name,
        });
      });
    });
    return out;
  }

  function packageBytes(pkg) {
    try {
      return new TextEncoder().encode(JSON.stringify(pkg)).length;
    } catch (err) {
      return 0;
    }
  }

  function formatBytes(bytes) {
    const size = Number(bytes) || 0;
    if (!size) return '';
    if (size < 1024) return size + ' B';
    const kb = size / 1024;
    if (kb < 1024) return (kb < 10 ? kb.toFixed(1) : Math.round(kb)) + ' KB';
    return (kb / 1024).toFixed(1) + ' MB';
  }

  function iconFor(id) {
    const map = global.DitherPluginIcons;
    return (map && map[id]) || '../assets/menu/plugin-package.svg';
  }

  // Every row says what the package does, in the same words the studio menu
  // groups it by, and rows are ordered by that category before their name.
  function categoryLabel(entry) {
    return Core.pluginCategoryLabel(Core.pluginCategory(entry));
  }

  function byCategoryThenName(a, b) {
    const rank = Core.pluginCategoryRank(a) - Core.pluginCategoryRank(b);
    if (rank) return rank;
    return String(a.name || a.id).localeCompare(String(b.name || b.id), 'en', { sensitivity: 'base' });
  }

  function row(entry) {
    const pkg = installed.get(entry.id);
    const off = disabled.has(entry.id);
    const size = pkg ? packageBytes(pkg) : Number(entry.bytes) || 0;
    const box = document.createElement('div');
    box.className = 'plugin-row' + (pkg ? ' is-installed' : '');
    box.dataset.plugin = entry.id;
    box.dataset.bytes = String(size || '');

    const iconBox = document.createElement('span');
    iconBox.className = 'plugin-icon';
    iconBox.setAttribute('aria-hidden', 'true');
    const glyph = document.createElement('span');
    glyph.className = 'ui-glyph';
    glyph.style.setProperty('--ui-icon', 'url("' + iconFor(entry.id) + '")');
    iconBox.appendChild(glyph);

    const text = document.createElement('div');
    const headRow = document.createElement('div');
    headRow.className = 'plugin-head-row';
    const name = document.createElement('p');
    name.className = 'plugin-name';
    name.textContent = entry.name || entry.id;
    headRow.appendChild(name);
    if (pkg) {
      const badge = document.createElement('span');
      badge.className = 'plugin-badge';
      badge.textContent = off ? 'Disabled' : lastUsed === entry.id ? 'Last used' : 'Installed';
      headRow.appendChild(badge);
    }

    const summary = document.createElement('p');
    summary.className = 'plugin-summary';
    summary.textContent = entry.summary || '';
    const meta = document.createElement('p');
    meta.className = 'plugin-meta';
    const kindLabel = entry.kind === 'palette-pack' ? 'Palette pack'
      : entry.kind === 'preset-pack' ? 'Preset pack' : 'Tool';
    meta.textContent = kindLabel
      + ' · ' + categoryLabel(entry)
      + ' · v' + (pkg ? pkg.version : entry.version || '1.0.0')
      + (entry.author ? ' · ' + entry.author : '')
      + (size ? ' · ' + formatBytes(size) + (pkg ? ' on disk' : '') : '');
    text.appendChild(headRow);
    text.appendChild(summary);
    text.appendChild(meta);

    const actions = document.createElement('div');
    actions.className = 'plugin-actions';
    if (pkg && !off && typeof opener === 'function') {
      const useBtn = document.createElement('button');
      useBtn.className = 'btn btn-primary';
      useBtn.type = 'button';
      useBtn.textContent = 'Use';
      useBtn.dataset.action = 'use';
      useBtn.setAttribute('aria-label', 'Use ' + (entry.name || entry.id));
      useBtn.disabled = busy;
      useBtn.addEventListener('click', function () {
        close();
        opener(entry.id);
      });
      actions.appendChild(useBtn);
    }
    if (pkg) {
      const toggle = document.createElement('button');
      toggle.className = 'btn';
      toggle.type = 'button';
      toggle.textContent = off ? 'Enable' : 'Disable';
      toggle.setAttribute('aria-label', toggle.textContent + ' ' + pkg.name);
      toggle.disabled = busy;
      toggle.addEventListener('click', () => setEnabled(entry.id, off));
      actions.appendChild(toggle);
    }
    const action = document.createElement('button');
    action.className = 'btn' + (pkg ? '' : ' btn-primary');
    action.type = 'button';
    action.textContent = pkg ? 'Remove' : 'Install';
    action.setAttribute('aria-label', (pkg ? 'Remove ' : 'Install ') + (entry.name || entry.id));
    action.disabled = busy;
    action.addEventListener('click', function () {
      if (pkg) remove(entry.id);
      else install(entry.id);
    });
    actions.appendChild(action);
    box.appendChild(iconBox);
    box.appendChild(text);
    box.appendChild(actions);
    return box;
  }

  function section(id, title, noun, entries, hint) {
    const box = document.createElement('section');
    box.className = 'plugin-section';
    box.dataset.section = id;
    const head = document.createElement('div');
    head.className = 'plugin-section-head';
    const name = document.createElement('h3');
    name.className = 'plugin-section-title';
    name.textContent = title;
    const count = document.createElement('span');
    count.className = 'plugin-section-count';
    const installedHere = entries.filter(function (entry) { return installed.has(entry.id); }).length;
    const label = entries.length === 1 ? noun.replace(/s$/, '') : noun;
    count.textContent = entries.length + ' ' + label + ' · ' + installedHere + ' installed';
    head.appendChild(name);
    head.appendChild(count);
    box.appendChild(head);
    if (hint) {
      const noteEl = document.createElement('p');
      noteEl.className = 'plugin-section-note';
      noteEl.textContent = hint;
      box.appendChild(noteEl);
    }
    entries.forEach(function (entry) { box.appendChild(row(entry)); });
    return box;
  }

  function matchesFilter(entry) {
    if (activeFilter === 'installed' && !installed.has(entry.id)) return false;
    if (activeFilter === 'available' && installed.has(entry.id)) return false;
    if (activeFilter === 'disabled' && !disabled.has(entry.id)) return false;
    if (activeFilter === 'tools' && entry.kind !== 'tool') return false;
    if (activeFilter === 'packs' && entry.kind !== 'preset-pack' && entry.kind !== 'palette-pack') return false;
    if (activeCategory !== 'all' && Core.pluginCategory(entry) !== activeCategory) return false;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    const hay = [entry.id, entry.name, entry.summary, entry.author, entry.kind, categoryLabel(entry)].join(' ').toLowerCase();
    return q.split(/\s+/).every(function (token) { return hay.indexOf(token) >= 0; });
  }

  function syncFilterButtons() {
    if (!filterGroup) return;
    Array.prototype.forEach.call(filterGroup.querySelectorAll('.seg-btn'), function (btn) {
      const on = btn.dataset.filter === activeFilter;
      btn.classList.toggle('is-on', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
      btn.tabIndex = on ? 0 : -1;
    });
  }

  function render() {
    if (!list) return;
    const focused = document.activeElement && document.activeElement.closest('.plugin-row');
    const focusId = focused && focused.dataset.plugin;
    const scroll = list.scrollTop;
    list.textContent = '';
    const entries = catalogueEntries().map(entry => installed.get(entry.id) || entry);
    // Installed packages survive a catalogue that has gone away; they still
    // need a Remove button, and they are the ones already lighting up tools.
    installed.forEach(function (pkg) {
      if (entries.some(function (entry) { return entry.id === pkg.id; })) return;
      entries.push({
        id: pkg.id, name: pkg.name, summary: pkg.summary, version: pkg.version,
        kind: pkg.kind, category: pkg.category, capability: pkg.capability, author: pkg.author,
      });
    });
    const visible = entries.filter(matchesFilter).sort(byCategoryThenName);
    const tools = visible.filter(function (entry) { return entry.kind === 'tool'; });
    const packs = visible.filter(function (entry) {
      return entry.kind === 'preset-pack' || entry.kind === 'palette-pack';
    });
    if (tools.length) list.appendChild(section('functionality', 'Functionality', 'tools', tools,
      'A package switches on one of the app’s built-in tools or effects.'));
    if (packs.length) list.appendChild(section('presets', 'Presets & color schemes', 'packs', packs,
      'A package adds recipes or a set of inks without changing the app.'));
    if (!entries.length) {
      const empty = document.createElement('p');
      empty.className = 'plugin-note';
      empty.textContent = catalogueError || 'No catalogue yet. Refresh from GitHub or check the connection.';
      list.appendChild(empty);
    } else if (!visible.length) {
      const none = document.createElement('p');
      none.className = 'tool-empty';
      none.textContent = 'No plugins match this filter.';
      list.appendChild(none);
    }
    $('plugin-count').textContent = visible.length + ' of ' + entries.length + ' packages';
    list.scrollTop = scroll;
    if (focusId && !busy) {
      const next = list.querySelector('[data-plugin="' + focusId + '"] button');
      (next || searchInput).focus();
    }
    if (storageLine) {
      const packages = Array.from(installed.values());
      const used = packages.reduce(function (total, pkg) { return total + packageBytes(pkg); }, 0);
      storageLine.textContent = packages.length
        ? 'Stored on this machine: ' + packages.length + ' installed · ' + disabled.size + ' disabled · ' + formatBytes(used)
        : 'Nothing installed yet. Package sizes refer to local JSON files.';
    }
    if (catalogueSource) {
      const source = document.createElement('p');
      source.className = 'plugin-note';
      source.textContent = 'Source: ' + (catalogueSource === 'github' ? 'GitHub · main and bundled packages' : 'bundled fallback copy');
      list.appendChild(source);
    }
  }

  function build() {
    overlay = $('plugin-manager');
    list = $('plugin-list');
    statusLine = $('plugin-status');
    storageLine = $('plugin-storage');
    searchInput = $('plugin-search');
    filterGroup = $('plugin-filter');
    categorySelect = $('plugin-category');
    if (!overlay || !list || !searchInput) return false;
    $('plugin-close').addEventListener('click', close);
    const xBtn = $('plugin-x');
    if (xBtn) xBtn.addEventListener('click', close);
    $('plugin-refresh').addEventListener('click', function () { fetchCatalogue(true); });
    searchInput.addEventListener('input', function () {
      list.scrollTop = 0;
      searchQuery = searchInput.value;
      render();
    });
    searchInput.addEventListener('keydown', function (event) {
      const first = list.querySelector('.plugin-row button:not(:disabled)');
      if (event.key === 'ArrowDown' && first) {
        event.preventDefault();
        first.focus();
      } else if (event.key === 'Enter' && first && first.dataset.action === 'use') {
        event.preventDefault();
        first.click();
      }
    });
    if (filterGroup) {
      const filterButtons = Array.prototype.slice.call(filterGroup.querySelectorAll('.seg-btn'));
      filterButtons.forEach(function (btn, idx) {
        btn.addEventListener('click', function () {
          activeFilter = btn.dataset.filter || 'all';
          syncFilterButtons();
          render();
        });
        btn.addEventListener('keydown', function (event) {
          const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1
            : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
          if (!step) return;
          event.preventDefault();
          const target = filterButtons[(idx + step + filterButtons.length) % filterButtons.length];
          if (!target) return;
          activeFilter = target.dataset.filter || 'all';
          syncFilterButtons();
          target.focus();
          render();
        });
      });
    }
    if (categorySelect) {
      // The shelves come from core, so the list cannot offer one the rows do
      // not use. "All categories" then the six, then the catch-all.
      [{ id: 'all', label: 'All categories' }].concat(Core.PLUGIN_CATEGORIES, [
        { id: 'more', label: Core.pluginCategoryLabel('more') },
      ]).forEach(function (choice) {
        const option = document.createElement('option');
        option.value = choice.id;
        option.textContent = choice.label;
        categorySelect.appendChild(option);
      });
      categorySelect.addEventListener('change', function () {
        activeCategory = categorySelect.value || 'all';
        render();
      });
    }
    const fileInput = $('plugin-file-input');
    if (fileInput) {
      $('plugin-file').addEventListener('click', function () { fileInput.click(); });
      fileInput.addEventListener('change', function () {
        const file = fileInput.files && fileInput.files[0];
        fileInput.value = '';
        if (!file) return;
        const reader = new FileReader();
        reader.onload = function () {
          let pkg;
          try { pkg = JSON.parse(String(reader.result)); }
          catch (err) { note('That file is not a JSON plugin package'); return; }
          try { installFromPackage(pkg); }
          catch (err) { note(err && err.message ? err.message : 'That plugin file could not be installed'); }
        };
        reader.onerror = function () { note('That plugin file could not be read'); };
        reader.readAsText(file);
      });
    }
    if (global.DitherModal && global.DitherModal.bindBackdropDismiss) {
      global.DitherModal.bindBackdropDismiss(overlay, close);
    } else {
      overlay.addEventListener('pointerdown', function (event) { if (event.target === overlay) close(); });
    }
    overlay.addEventListener('keydown', function (event) {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
      if (event.key === 'Tab' && global.DitherModal) global.DitherModal.trapFocus(overlay, event);
    });
    return true;
  }

  function open() {
    if (!overlay && !build()) return false;
    if (global.DitherHelp && global.DitherHelp.isOpen && global.DitherHelp.isOpen()) global.DitherHelp.close();
    if (global.DitherPalette && global.DitherPalette.isOpen && global.DitherPalette.isOpen()) global.DitherPalette.close();
    if (global.DitherPaletteImport && global.DitherPaletteImport.isOpen && global.DitherPaletteImport.isOpen()) global.DitherPaletteImport.close();
    if (global.DitherInkExtractor && global.DitherInkExtractor.isOpen && global.DitherInkExtractor.isOpen()) global.DitherInkExtractor.close();
    if (global.DitherColorScheme && global.DitherColorScheme.isOpen && global.DitherColorScheme.isOpen()) global.DitherColorScheme.close();
    if (global.DitherPaletteManager && global.DitherPaletteManager.isOpen && global.DitherPaletteManager.isOpen()) global.DitherPaletteManager.close();
    if (global.DitherFeatureMenu && global.DitherFeatureMenu.isOpen && global.DitherFeatureMenu.isOpen()) global.DitherFeatureMenu.close();
    if (global.DitherToolDialog && global.DitherToolDialog.isOpen && global.DitherToolDialog.isOpen()) global.DitherToolDialog.close();
    if (isOpen()) { searchInput.focus(); return true; }
    syncFilterButtons();
    overlay.hidden = false;
    restoreFocus = document.activeElement;
    if (global.DitherModal) global.DitherModal.markOpen(overlay);
    global.requestAnimationFrame(function () {
      if (!isOpen()) return;
      overlay.classList.add('is-in');
      const focusEl = searchInput || $('plugin-refresh');
      if (focusEl) focusEl.focus();
    });
    render();
    if (!catalogue) fetchCatalogue(false);
    return true;
  }

  function close() {
    if (!overlay || overlay.hidden) return;
    overlay.classList.remove('is-in');
    overlay.hidden = true;
    if (global.DitherModal) global.DitherModal.markClosed(overlay);
    if (restoreFocus && restoreFocus.focus) {
      try { restoreFocus.focus(); } catch (err) { /* the control may be gone */ }
    }
    restoreFocus = null;
  }

  function isOpen() { return !!overlay && !overlay.hidden; }

  function onChange(fn) {
    if (typeof fn === 'function') listeners.push(fn);
  }

  loadStored();

  global.DitherPlugins = {
    open: open,
    close: close,
    isOpen: isOpen,
    refresh: function (force, localOnly) { return fetchCatalogue(force === undefined ? true : !!force, !!localOnly); },
    install: install,
    installFromPackage: installFromPackage,
    remove: remove,
    has: has,
    tool: tool,
    presets: presets,
    palettes: palettes,
    enabled,
    setEnabled,
    lastUsed: () => lastUsed,
    markUsed: id => { if (installed.has(id) && !disabled.has(id)) lastUsed = id; },
    installed: function () { return Array.from(installed.values()); },
    catalogue: function () { return catalogue; },
    onChange: onChange,
    setOpener: function (fn) { opener = typeof fn === 'function' ? fn : null; },
    status: function () { return statusLine ? statusLine.textContent : ''; },
  };
}(typeof window !== 'undefined' ? window : globalThis));
