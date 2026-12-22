/* Native renderer, launched by npm run smoke:render with a disposable folder. */
(async function () {
  const d = window.__dither;
  const checks = [];
  const check = (name, ok) => checks.push({name, ok: !!ok});
  const get = id => document.getElementById(id);
  async function until(fn) {
    for (let i = 0; i < 250; i++) {
      if (fn()) return;
      await new Promise(resolve => setTimeout(resolve, 40));
    }
    throw new Error('Timed out waiting for batch: ' + get('batch-status').textContent);
  }
  await d.whenRendered();
  const first = d.renderStats();
  check('desktop uses a native Web Worker', first.worker && !first.fallbacks);
  d.setQuality('full');
  const gamma = get('gamma');
  for (let i = 0; i < 12; i++) {
    gamma.value = (0.7 + 0.06 * i).toFixed(2);
    gamma.dispatchEvent(new Event('input'));
  }
  gamma.dispatchEvent(new Event('change'));
  await d.whenRendered();
  const stats = d.renderStats();
  check('burst coalesced with one source upload', stats.skipped >= 10 &&
    stats.posted - first.posted <= 2 && stats.uploads === first.uploads);
  function proofMatches() {
    const expected = window.DitherLib.process(DS.sourceImage(), DS.currentSettings());
    return DS.proofImage().data.every((value, i) => value === expected.data[i]);
  }
  check('last edit matches the synchronous output', proofMatches());
  d.setQuality('live');
  gamma.value = '1.12';
  gamma.dispatchEvent(new Event('input'));
  gamma.dispatchEvent(new Event('change'));
  await d.whenRendered();
  await new Promise(resolve => requestAnimationFrame(resolve));
  check('release cancels stale preview', !d.renderStats().pending && proofMatches());
  DS.addPalette('Batch ink', [[4,7,30],[240,200,190]]);
  await d.whenRendered();
  check('custom inks render identically', proofMatches());
  const hash = d.canvasHash();
  DS.command('file-batch');
  check('batch dialog opens', get('batch').open);
  check('no progress before processing', get('batch-progress').hidden);
  get('batch-source').click();
  await until(() => !get('batch-start').disabled);
  check('filter skips unrelated files and subfolders', get('batch-start').textContent === 'Process 3 images');
  get('batch-scale').value = '2';
  get('batch-start').click();
  check('progress and stop replace the start action', !get('batch-progress').hidden &&
    get('batch-start').hidden && document.activeElement === get('batch-close'));
  await until(() => get('batch-status').textContent.startsWith('Finished'));
  check('show exports becomes the primary action', !get('batch-reveal').hidden &&
    get('batch-reveal').classList.contains('btn-primary') && !get('batch-start').hidden &&
    !get('batch-start').classList.contains('btn-primary'));
  check('bad input skipped and two PNGs saved', get('batch-status').textContent.includes('2 saved · 1 skipped') &&
    get('batch-errors').textContent.includes('broken.png') && get('batch-progress').value === 3);
  get('batch-start').click();
  get('batch-close').click();
  await until(() => get('batch-status').textContent.startsWith('Stopped'));
  check('cancel ends the queue', get('batch-status').textContent.includes('0 saved'));
  get('batch-close').click();
  check('batch leaves the working image unchanged', d.canvasHash() === hash);
  const failures = checks.filter(c => !c.ok).map(c => c.name);
  return {ok: !failures.length, checks, failures, stats};
})();
