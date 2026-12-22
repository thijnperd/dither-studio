/* One worker, one active render and at most one waiting document. Source
 * buffers are immutable for the life of a still. Never detach the editor's
 * original or transfer it again for every slider event. */
(function (global) {
  'use strict';
  const base = typeof document === 'undefined' ? null : document.currentScript.src;

  function create(engine, makeWorker) {
    let worker = null;
    let active = null;
    let latest = null;
    let failed = false;
    const sources = new Map();
    const cache = new Map();
    const waiting = [];
    let bytes = 0;
    const stats = { posted: 0, skipped: 0, hits: 0, uploads: 0, fallbacks: 0 };

    function remember(key, result) {
      if (cache.has(key)) return;
      cache.set(key, result);
      bytes += result.data.byteLength;
      while ((bytes > 64 * 1024 * 1024 || cache.size > 128) && cache.size > 1) {
        const first = cache.keys().next().value;
        bytes -= cache.get(first).data.byteLength;
        cache.delete(first);
      }
    }

    function settle() {
      if (!latest) waiting.splice(0).forEach(resolve => resolve());
    }

    function finish(job) {
      if (job !== latest) return;
      latest = null;
      try { job.paint(job.results); }
      finally { settle(); }
    }

    function fallback() {
      if (worker) worker.terminate();
      failed = true;
      worker = active = null;
      stats.fallbacks++;
      if (latest) advance(latest, true);
    }

    function receive(event) {
      const completed = active;
      active = null;
      // A newer job can still want the exact same layer (mask-only edits,
      // or the final change event after a slider input). Reuse its pixels.
      if (latest && completed === latest.keys[latest.index]) {
        remember(completed, event.data);
        latest.results.push(event.data);
        latest.index++;
      }
      if (latest) advance(latest, false);
    }

    function advance(job, immediate) {
      while (job.index < job.recipes.length) {
        const i = job.index;
        const key = job.keys[i];
        if (cache.has(key)) {
          stats.hits++;
          const hit = cache.get(key);
          cache.delete(key);
          cache.set(key, hit);
          job.results.push(hit);
          job.index++;
          continue;
        }
        if (immediate || failed) {
          const result = engine.process(job.source, job.recipes[i]);
          remember(key, result);
          job.results.push(result);
          job.index++;
          continue;
        }
        if (active) return;
        try {
          if (!worker) {
            worker = makeWorker ? makeWorker() : new Worker(new URL('render-worker.js', base));
            worker.onmessage = receive;
            worker.onerror = event => { event.preventDefault(); fallback(); };
            worker.onmessageerror = fallback;
          }
          active = key;
          const upload = sources.get(job.slot) !== job.source;
          worker.postMessage({
            slot: job.slot, source: upload ? job.source : null,
            settings: job.recipes[i], palette: job.palettes[i],
          });
          sources.set(job.slot, job.source);
          stats.posted++;
          if (upload) stats.uploads++;
        } catch (error) { fallback(); }
        return;
      }
      finish(job);
    }

    // Source identity and palette contents are both significant. Replacing a
    // custom palette in place keeps its id but changes the rendered pixels.
    const ids = new WeakMap();
    let serial = 0;
    function request(source, settings, full, paint, immediate) {
      if (!ids.has(source)) ids.set(source, ++serial);
      const recipes = settings.map(s => engine.mergeSettings(s));
      const palettes = recipes.map(s => engine.PALETTES.find(p => p.custom && p.id === s.palette));
      const keys = recipes.map((s, i) => JSON.stringify([ids.get(source), s, palettes[i]?.colors]));
      if (latest) stats.skipped++;
      latest = { source, recipes, palettes, keys, slot: full ? 'full' : 'preview', index: 0, results: [], paint };
      advance(latest, immediate);
    }

    function cancel() {
      latest = null;
      settle();
    }

    function clear() {
      cancel();
      cache.clear();
      sources.clear();
      bytes = 0;
    }

    function dispose() {
      clear();
      if (worker) worker.terminate();
      worker = active = null;
    }

    return {
      request, cancel, clear, dispose,
      flush() { if (latest) advance(latest, true); },
      ready() { return latest ? new Promise(resolve => waiting.push(resolve)) : Promise.resolve(); },
      busy() { return !!latest; },
      stats() { return { ...stats, pending: !!latest, worker: !!worker, bytes }; },
    };
  }
  if (typeof module !== 'undefined') module.exports = { create };
  else global.DitherRenderQueue = { create };
})(globalThis);
