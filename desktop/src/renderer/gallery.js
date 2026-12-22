/* Offscreen proofs for the recipe browser. Selecting a card never changes
 * the live editor. Closing the dialog cancels the next thumbnail. */
(function () {
  'use strict';
  const dialog = document.getElementById('recipe-gallery');
  const grid = dialog.querySelector('.recipe-grid');
  const filter = dialog.querySelector('input');
  const sides = Array.from(dialog.querySelectorAll('.recipe-side'));
  const modal = window.DitherModal;
  let frame = 0;
  let target = 1;
  let choices, apply;
  let opener;

  function sourceAt(image, max) {
    const scale = Math.min(1, max / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    return context.getImageData(0, 0, canvas.width, canvas.height);
  }

  function select(index) {
    target = index;
    sides.forEach((side, i) => {
      side.querySelector('.recipe-target').setAttribute('aria-pressed', String(i === index));
    });
    dialog.querySelector('.recipe-hint').textContent = 'Choose a recipe for ' + (index ? 'B' : 'A');
    for (const card of grid.children) {
      card.setAttribute('aria-pressed', String(card.dataset.id === choices[target].id));
    }
  }

  function close() {
    cancelAnimationFrame(frame);
    modal.markClosed(dialog);
    dialog.close();
    grid.replaceChildren();
    filter.oninput = null;
    choices = apply = null;
    opener?.focus();
  }

  dialog.addEventListener('cancel', event => { event.preventDefault(); close(); });
  dialog.querySelector('.recipe-close').onclick = close;
  modal.bindBackdropDismiss(dialog, close);
  sides.forEach((side, i) => {
    side.querySelector('.recipe-target').onclick = () => select(i);
    side.querySelector('.recipe-apply').onclick = () => {
      const chosen = choices[i];
      const commit = apply;
      close();
      if (chosen.id) commit(chosen.id);
    };
  });

  function open(image, recipes, draw, commit, scope) {
    if (dialog.open) return;
    opener = document.activeElement;
    apply = commit;
    const small = sourceAt(image, 168);
    const large = sourceAt(image, 520);
    choices = [recipes[0], recipes.find(r => r.id === 'newsprint') || recipes[1]];
    dialog.querySelector('.recipe-scope').textContent = scope;
    function preview(index, recipe) {
      choices[index] = recipe;
      const side = sides[index];
      side.querySelector('strong').textContent = recipe.name;
      side.querySelector('.recipe-apply').disabled = !recipe.id;
      draw(side.querySelector('canvas'), large, recipe);
    }

    const cards = recipes.map(recipe => {
      const card = document.createElement('button');
      card.type = 'button';
      card.dataset.id = recipe.id;
      const thumb = document.createElement('canvas');
      const name = document.createElement('span');
      name.textContent = recipe.name;
      card.append(thumb, name);
      card.title = recipe.detail;
      card.onclick = () => { preview(target, recipe); select(target); };
      grid.appendChild(card);
      return { card, thumb, recipe, drawn: false };
    });

    function search() {
      cancelAnimationFrame(frame);
      const query = filter.value.trim().toLowerCase();
      const queue = cards.filter(({card, recipe}) => {
        card.hidden = !(recipe.name + ' ' + recipe.detail).toLowerCase().includes(query);
        return !card.hidden;
      });
      dialog.querySelector('.recipe-empty').hidden = !!queue.length;
      grid.scrollTop = 0;
      function paint() {
        const job = queue.shift();
        if (!job) return;
        if (!job.drawn) {
          draw(job.thumb, small, job.recipe);
          job.drawn = true;
        }
        if (queue.length) frame = requestAnimationFrame(paint);
      }
      frame = requestAnimationFrame(paint);
    }
    filter.value = '';
    filter.oninput = search;
    choices.forEach((recipe, i) => preview(i, recipe));
    select(1);
    search();
    dialog.showModal();
    modal.markOpen(dialog);
    filter.focus();
  }

  window.DitherGallery = { open };
})();
