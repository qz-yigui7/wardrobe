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

function modelLayer(source, kind, alt, fit) {
  const layer = document.createElement('img');
  layer.className = 'model-layer model-' + kind;
  layer.alt = alt;
  layer.src = source;
  if (fit) {
    layer.classList.add('model-fitted');
    for (const [key, value] of Object.entries(fit)) layer.style[key] = (value * 100) + '%';
  }
  return layer;
}

const feet = [
  {left: .382, top: .878, width: .105, height: .090},
  {left: .685, top: .879, width: .111, height: .092}
];

function renderModel(items) {
  const slots = new Map(items.map(item => [modelSlots.get(item.category), item]));
  const layers = [];
  for (const [slot, item] of slots) {
    const cutout = outfitCutouts.get(item);
    if (!cutout) continue;
    const alt = item.name || item.category;
    const fit = garmentFits.get(item);
    if (slot === 'shoes' && fit) {
      fit.forEach((shoe, index) => layers.push(modelLayer(shoe, 'shoes', alt, feet[index])));
      continue;
    }
    const skirt = slot === 'dress' && !item.sleeve && !/连衣|连身/.test(item.name);
    layers.push(modelLayer(cutout, skirt ? 'skirt' : slot, alt, fit));
  }
  document.getElementById('model-layers').replaceChildren(...layers);
}
