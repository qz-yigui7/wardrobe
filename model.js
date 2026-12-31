const modelSlots = new Map([
  ['裤装', 'bottom'],
  ['裙装', 'dress'],
  ['上衣', 'top'],
  ['外套', 'outerwear'],
  ['鞋履', 'shoes'],
  ['配饰', 'accessory'],
  ['其他', 'accessory']
]);
const cutoutCache = new WeakMap();

const styleButtons = document.querySelectorAll('#model-styles button[data-model]');
for (const button of styleButtons) {
  button.onclick = () => {
    const model = document.getElementById('model-base');
    model.dataset.hair = button.dataset.model;
    model.alt = button.textContent + '模特';
    for (const option of styleButtons) option.setAttribute('aria-pressed', String(option === button));
  };
}

async function garmentCutout(item) {
  const image = new Image();
  image.src = item.photo;
  await image.decode();
  const scale = Math.min(1, 480 / Math.max(image.naturalWidth, image.naturalHeight));
  const width = Math.max(1, Math.round(image.naturalWidth * scale));
  const height = Math.max(1, Math.round(image.naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height);
  const {data} = pixels;
  const edge = [
    0, width - 1, width * (height - 1), width * height - 1,
    Math.floor(width / 2), width * (height - 1) + Math.floor(width / 2)
  ];
  const background = [0, 1, 2].map(channel =>
    edge.map(pixel => data[pixel * 4 + channel]).sort((a, b) => a - b)[3]
  );
  const queue = new Int32Array(width * height);
  const seen = new Uint8Array(queue.length);
  let end = 0;
  let removed = 0;

  function enqueue(pixel) {
    if (seen[pixel]) return;
    seen[pixel] = 1;
    const offset = pixel * 4;
    const distance = Math.hypot(
      data[offset] - background[0], data[offset + 1] - background[1], data[offset + 2] - background[2]
    );
    if (distance <= 66) queue[end++] = pixel;
  }

  for (let x = 0; x < width; x++) {
    enqueue(x);
    enqueue(width * (height - 1) + x);
  }
  for (let y = 0; y < height; y++) {
    enqueue(y * width);
    enqueue(y * width + width - 1);
  }
  for (let start = 0; start < end; start++) {
    const pixel = queue[start];
    data[pixel * 4 + 3] = 0;
    removed++;
    if (pixel % width > 0) enqueue(pixel - 1);
    if (pixel % width < width - 1) enqueue(pixel + 1);
    if (pixel >= width) enqueue(pixel - width);
    if (pixel < width * (height - 1)) enqueue(pixel + width);
  }

  if (removed < queue.length * 0.08 || removed > queue.length * 0.93) return item.photo;
  let left = width;
  let right = 0;
  let top = height;
  let bottom = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  const cropped = document.createElement('canvas');
  cropped.width = right - left + 1;
  cropped.height = bottom - top + 1;
  cropped.getContext('2d').putImageData(pixels, -left, -top);
  return cropped.toDataURL('image/png');
}

function renderModel(items) {
  const slots = new Map(items.map(item => [modelSlots.get(item.category), item]));
  const layers = Array.from(slots, ([slot, item]) => {
    const layer = document.createElement('img');
    const skirt = slot === 'dress' && !item.sleeve && !/连衣|连身/.test(item.name);
    layer.className = 'model-layer model-' + (skirt ? 'skirt' : slot);
    layer.alt = item.name || item.category;
    if (outfitCutouts.get(item)) {
      layer.src = outfitPhoto(item);
      return layer;
    }
    if (!cutoutCache.has(item)) cutoutCache.set(item, garmentCutout(item).catch(() => item.photo));
    cutoutCache.get(item).then(photo => {
      if (layer.isConnected) layer.src = photo;
    });
    return layer;
  });
  document.getElementById('model-layers').replaceChildren(...layers);
}

