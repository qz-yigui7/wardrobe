const modelSlots = new Map([
  ['裤装', 'bottom'],
  ['裙装', 'dress'],
  ['上衣', 'top'],
  ['外套', 'outerwear'],
  ['鞋履', 'shoes'],
  ['配饰', 'accessory'],
  ['其他', 'accessory']
]);

const styleButtons = document.querySelectorAll('#model-styles button[data-model]');
for (const button of styleButtons) {
  button.onclick = () => {
    const model = document.getElementById('model-base');
    model.dataset.hair = button.dataset.model;
    model.alt = button.textContent + '模特';
    for (const option of styleButtons) option.setAttribute('aria-pressed', String(option === button));
  };
}

function renderModel(items) {
  const slots = new Map(items.map(item => [modelSlots.get(item.category), item]));
  const layers = [];
  for (const [slot, item] of slots) {
    const cutout = outfitCutouts.get(item);
    if (!cutout) continue;
    const layer = document.createElement('img');
    const skirt = slot === 'dress' && !item.sleeve && !/连衣|连身/.test(item.name);
    layer.className = 'model-layer model-' + (skirt ? 'skirt' : slot);
    layer.alt = item.name || item.category;
    layer.src = cutout;
    layers.push(layer);
  }
  document.getElementById('model-layers').replaceChildren(...layers);
}
