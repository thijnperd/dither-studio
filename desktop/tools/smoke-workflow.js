/* Run with DITHER_SMOKE_OPEN and DITHER_SMOKE_SAVE pointing at the same
 * disposable .dither file. The file is overwritten by the native save route. */
(async function () {
  const d = window.__dither;
  const checks = [];
  function check(name, ok) { checks.push({name, ok: !!ok}); }
  async function until(fn) {
    for (let i = 0; i < 120; i++) {
      if (fn()) return true;
      await new Promise(resolve => setTimeout(resolve, 50));
    }
    throw new Error('Timed out: ' + DS.state().status);
  }
  d.animationAddTrack('ditherStrength');
  DS.addPalette('Night ink', [[4,7,30],[240,200,190]]);
  d.addObjectLayer();
  d.fillMaskAll();
  const hash = d.canvasHash();
  const original = d.projectBytes();
  DS.command('file-save-project');
  await until(() => DS.state().savedPath);
  d.clearMask();
  check('clear changes the proof', hash !== d.canvasHash());
  DS.command('edit-undo');
  check('undo restores the mask', hash === d.canvasHash());
  DS.command('edit-redo');
  check('redo clears the mask', hash !== d.canvasHash());
  d.clearObjectLayers();
  DS.command('edit-undo');
  check('undo restores deleted layers', d.layersState().count === 2);
  d.clearObjectLayers();
  DS.addPalette('Night ink', [[0,0,0],[255,255,255]]);
  DS.command('file-open-project');
  await until(() => d.layersState().count === 2);
  check('native project round trip restores pixels and inks', hash === d.canvasHash());
  check('project starts clean', !DS.state().canUndo && !DS.state().canRedo);
  check('timeline is present', d.stats().animation.tracks.some(t => t.property === 'ditherStrength'));
  const paletteCount = window.DitherLib.PALETTES.length;
  d.restoreProject(original);
  check('reopening reuses the project palette', window.DitherLib.PALETTES.length === paletteCount);
  let rejected = false;
  try { d.restoreProject(d.projectBytes().slice(0, -1)); } catch (error) { rejected = true; }
  check('truncated project leaves document untouched', rejected && hash === d.canvasHash());
  DS.command('press-gallery');
  check('gallery opens', !!document.querySelector('#recipe-gallery[open]'));
  const dialog = document.getElementById('recipe-gallery');
  const sides = dialog.querySelectorAll('.recipe-target');
  sides[0].click();
  dialog.querySelector('[data-id="gameboy"]').click();
  sides[1].click();
  dialog.querySelector('[data-id="newsprint"]').click();
  check('previews differ and do not touch the live image',
    sides[0].querySelector('canvas').toDataURL() !== sides[1].querySelector('canvas').toDataURL() &&
    hash === d.canvasHash() && !DS.state().canUndo);
  dialog.querySelector('.recipe-close').click();
  check('closing leaves the editor unchanged', !dialog.open && !DS.state().canUndo);
  DS.command('press-gallery');
  dialog.querySelector('[data-id="gameboy"]').click();
  dialog.querySelectorAll('.recipe-apply')[1].click();
  check('apply changes only the chosen layer', DS.state().palette === 'gameboy' &&
    d.layersState().items[0].algorithm === 'none' && DS.state().canUndo);
  DS.command('edit-undo');
  check('one undo restores the prior recipe', hash === d.canvasHash() && !DS.state().canUndo);
  d.setSetting('seed', 178);
  d.clearMask();
  DS.command('edit-undo');
  d.selectLayer('post');
  check('selecting post effects keeps redo', DS.state().canRedo);
  d.selectLayer('obj-1');
  const inject = 'abcdefghijklmnopqrstuvwxyz012345';
  d.setText(true, 'hex', 12, {inject, offset:47, category:'Data'});
  const dataProject = d.projectBytes();
  const picker = document.getElementById('text-category');
  picker.value = 'Classic';
  picker.dispatchEvent(new Event('change'));
  d.restoreProject(dataProject);
  check('character set picker follows project category', document.getElementById('text-charset').value === 'hex');
  check('long character ramps survive reopening', DS.currentText().inject === inject && DS.currentText().offset === 47);
  d.setText(false);
  DS.command('view-quality', 'full');
  d.setLayerTool('erase');
  const beforeStroke = d.canvasHash();
  const canvas = document.getElementById('canvas');
  const bounds = canvas.getBoundingClientRect();
  canvas.dispatchEvent(new PointerEvent('pointerdown', {pointerId:91, button:0, clientX:bounds.left+40, clientY:bounds.top+40}));
  document.dispatchEvent(new KeyboardEvent('keydown', {key:'Escape', bubbles:true}));
  const stroke = d.canvasHash();
  d.clearMask();
  DS.command('edit-undo');
  check('Escape finishes a separate mask stroke', stroke !== beforeStroke && d.canvasHash() === stroke);
  const old = DS.addPalette('Temporary', [[30,40,50],[130,140,150]]);
  d.selectLayer('base');
  window.DitherLib.unregisterPalette(old.id);
  let missing = false;
  try { d.projectBytes(); } catch (error) { missing = true; }
  check('missing palette on inactive layer blocks invalid save', missing);
  const failures = checks.filter(c => !c.ok).map(c => c.name);
  return {ok: !failures.length, checks, failures};
})();
