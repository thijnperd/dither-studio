(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const strip = $('studio-strip');
  const help = $('app-help');
  const cacheStatus = $('cache-status');
  const repair = $('repair');
  const install = $('install');
  const prompt = $('prompt-install');
  const standalone = matchMedia('(display-mode: standalone)');
  let invitation;

  function mode() {
    const app = standalone.matches || navigator.standalone === true;
    document.documentElement.dataset.display = app ? 'standalone' : 'browser';
    $('edition').textContent = app ? 'App' : 'Web';
    install.textContent = app ? 'Help' : 'Install';
    $('install-guide').hidden = app;
    prompt.hidden = app || !invitation;
  }

  async function offline(refresh) {
    repair.disabled = true;
    if (!isSecureContext || !navigator.serviceWorker || location.protocol === 'file:') {
      cacheStatus.textContent = 'Offline installation needs HTTPS and service workers.';
      return;
    }
    cacheStatus.textContent = 'Checking offline files…';
    try {
      const registration = await navigator.serviceWorker.register('./sw.js', {
        scope: './', updateViaCache: 'none',
      });
      if (refresh) await registration.update();
      const worker = registration.active || registration.installing || registration.waiting;
      const ready = await new Promise((resolve, reject) => {
        if (!worker) return reject();
        function check() {
          if (worker.state === 'redundant') return reject();
          if (worker.state !== 'activated') return;
          worker.removeEventListener('statechange', check);
          const channel = new MessageChannel();
          channel.port1.onmessage = event => {
            channel.port1.close();
            resolve(event.data);
          };
          worker.postMessage(refresh && !registration.waiting && !registration.installing ? 'repair' : 'check', [channel.port2]);
        }
        worker.addEventListener('statechange', check);
        check();
        setTimeout(reject, 15000);
      });
      if (!ready) throw new Error();
      const report = () => {
        cacheStatus.textContent = registration.waiting
          ? 'Update ready. Close all Dither Studio windows and reopen to update.'
          : 'Ready offline · editor and three samples cached.';
      };
      registration.onupdatefound = () => registration.installing?.addEventListener('statechange', report);
      registration.installing?.addEventListener('statechange', report);
      report();
    } catch {
      cacheStatus.textContent = 'Could not verify offline files. Reconnect and refresh to retry.';
    } finally { repair.disabled = false; }
  }

  function sharing(prepare, download) {
    const dialog = $('send');
    const status = $('send-status');
    const send = $('send-file');
    const save = $('download-file');
    let revision = 0;
    dialog.onclose = () => {
      revision++;
      send.onclick = save.onclick = null;
    };
    $('share').onclick = async () => {
      const ticket = ++revision;
      send.hidden = save.hidden = true;
      status.textContent = 'Preparing PNG…';
      dialog.showModal();
      try {
        const { blob, name } = await prepare();
        if (revision !== ticket || !dialog.open) return;
        save.hidden = false;
        save.onclick = () => { download(blob, name); dialog.close(); };
        status.textContent = 'File sharing unavailable. Save the PNG instead.';
        if (!navigator.share || !navigator.canShare || !window.File) return;
        const files = [new File([blob], name, { type: 'image/png' })];
        if (!navigator.canShare({ files })) return;
        status.textContent = name + ' · ' + Math.ceil(blob.size / 1024) + ' KB';
        send.hidden = false;
        // A new tap supplies transient activation even after a slow encode.
        send.onclick = async () => {
          try {
            await navigator.share({ files });
            if (ticket === revision) dialog.close();
          } catch (error) {
            if (ticket === revision) status.textContent = error.name === 'AbortError'
              ? 'Sharing cancelled.' : 'Sharing failed. Download the PNG instead.';
          }
        };
      } catch (error) {
        if (ticket === revision) status.textContent = error.message || 'PNG unavailable.';
      }
    };
  }

  function start(prepare, download) {
    document.documentElement.classList.add('has-studio');
    strip.hidden = false;
    mode();
    standalone.addEventListener?.('change', mode);
    window.addEventListener('beforeinstallprompt', event => {
      event.preventDefault();
      invitation = event;
      mode();
    });
    prompt.onclick = async () => {
      const current = invitation;
      invitation = null;
      mode();
      try { await current.prompt(); }
      catch { cacheStatus.textContent = 'Use the installation menu in your browser.'; }
    };
    install.onclick = () => help.showModal();
    repair.onclick = () => offline(true);
    window.addEventListener('online', () => offline(false));
    for (const pack of window.DitherPacks) {
      const line = document.createElement('p');
      line.textContent = pack.name + ' · ' + pack.author;
      $('credits').append(line);
    }
    offline(false);
    sharing(prepare, download);
  }
  window.DitherStudio = { start };
})();
