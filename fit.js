const garmentFits = new WeakMap();

function readSilhouette(image) {
  const ratio = Math.min(1, 200 / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  const width = canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
  const height = canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.drawImage(image, 0, 0, width, height);
  const pixels = context.getImageData(0, 0, width, height).data;
  const solid = new Uint8Array(width * height);
  for (let index = 0; index < solid.length; index++) solid[index] = Number(pixels[index * 4 + 3] >= 112);
  return {width, height, solid};
}

function skirtFit({width, height, solid}, isDress) {
  const center = Math.floor(width / 2);
  const low = Math.max(1, Math.floor(height * (isDress ? .26 : .03)));
  const high = Math.min(height - 1, Math.ceil(height * (isDress ? .68 : .23)));
  let best;
  for (let y = low; y < high; y++) {
    const start = y * width;
    if (!solid[start + center]) continue;
    let left = center;
    let right = center;
    while (left > 0 && solid[start + left - 1]) left--;
    while (right < width - 1 && solid[start + right + 1]) right++;
    const band = (right - left + 1) / width;
    if (band < .20) continue;
    const score = band + .32 * Math.abs(y / height - (isDress ? .43 : .07));
    if (!best || score < best.score) best = {band, center: (left + right) / (2 * width), y: y / height, score};
  }

  const waist = best || {band: isDress ? .44 : .52, center: .5, y: isDress ? .43 : .07};
  const fittedWidth = Math.max(.29, Math.min(.60, .168 / waist.band));
  const shoulderToWaist = .174;
  const matchedDressHeight = shoulderToWaist / Math.max(.24, waist.y - .045);
  const naturalHeight = fittedWidth * (2 / 3) * height / width;
  const fittedHeight = isDress
    ? Math.max(.30, Math.min(.66, matchedDressHeight))
    : Math.max(.18, Math.min(.49, naturalHeight));
  return {
    left: .48 - waist.center * fittedWidth,
    top: .362 - waist.y * fittedHeight,
    width: fittedWidth,
    height: fittedHeight
  };
}

function footwearComponents({width, height, solid}) {
  const visited = new Uint8Array(solid.length);
  const components = [];
  const queue = new Int32Array(solid.length);
  for (let seed = 0; seed < solid.length; seed++) {
    if (!solid[seed] || visited[seed]) continue;
    let start = 0, end = 0;
    let left = width, right = 0, top = height, bottom = 0;
    const visit = index => {
      if (!solid[index] || visited[index]) return;
      visited[index] = 1;
      queue[end++] = index;
    };
    visit(seed);
    while (start < end) {
      const pixel = queue[start++];
      const x = pixel % width;
      const y = Math.floor(pixel / width);
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      if (x > 0) visit(pixel - 1);
      if (x < width - 1) visit(pixel + 1);
      if (y > 0) visit(pixel - width);
      if (y < height - 1) visit(pixel + width);
    }
    if (end > solid.length * .012) components.push({left, right, top, bottom, area: end});
  }
  return components.sort((a, b) => b.area - a.area);
}

function splitTouchingFootwear({width, height, solid}) {
  const bins = new Uint32Array(width);
  const minY = new Int32Array(width).fill(height);
  const maxY = new Int32Array(width);
  for (let index = 0; index < solid.length; index++) {
    if (!solid[index]) continue;
    const x = index % width;
    const y = Math.floor(index / width);
    bins[x]++;
    minY[x] = Math.min(minY[x], y);
    maxY[x] = Math.max(maxY[x], y);
  }
  const total = bins.reduce((sum, count) => sum + count, 0);
  let consumed = 0;
  let cut = -1;
  let narrowest = Infinity;
  for (let x = 0; x < width; x++) {
    consumed += bins[x];
    if (x < width * .32 || x > width * .68 || consumed < total * .24 || consumed > total * .76) continue;
    if (bins[x] >= narrowest) continue;
    narrowest = bins[x];
    cut = x;
  }
  if (cut < 0 || narrowest > total / width * .48) return [];
  return [[0, cut], [cut + 1, width - 1]].map(([lo, hi]) => {
    while (lo < hi && bins[lo] === 0) lo++;
    while (hi > lo && bins[hi] === 0) hi--;
    const lower = minY.slice(lo, hi + 1);
    const upper = maxY.slice(lo, hi + 1);
    return {left: lo, right: hi, top: Math.min(...lower), bottom: Math.max(...upper)};
  });
}

function cropShoe(image, mask, bounds, mirror = false) {
  const factorX = image.naturalWidth / mask.width;
  const factorY = image.naturalHeight / mask.height;
  const x = Math.max(0, Math.floor((bounds.left - 1) * factorX));
  const y = Math.max(0, Math.floor((bounds.top - 1) * factorY));
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(image.naturalWidth, Math.ceil((bounds.right + 2) * factorX)) - x;
  canvas.height = Math.min(image.naturalHeight, Math.ceil((bounds.bottom + 2) * factorY)) - y;
  const context = canvas.getContext('2d');
  if (mirror) {
    context.translate(canvas.width, 0);
    context.scale(-1, 1);
  }
  context.drawImage(image, x, y, canvas.width, canvas.height, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/png');
}

async function prepareGarmentFit(item, cutout) {
  if (item.category !== '裙装' && item.category !== '鞋履') return;
  const image = new Image();
  image.src = cutout;
  await image.decode();
  const mask = readSilhouette(image);
  if (item.category === '裙装') {
    garmentFits.set(item, skirtFit(mask, Boolean(item.sleeve) || /连衣|连身/.test(item.name)));
    return;
  }
  const components = footwearComponents(mask);
  const [largest, second] = components;
  if (!largest) return;
  const tracks = second && second.area > largest.area * .28
    ? [largest, second].sort((a, b) => a.left + a.right - b.left - b.right)
    : splitTouchingFootwear(mask);
  const bounds = tracks.length === 2 ? tracks : [largest, largest];
  garmentFits.set(item, bounds.map((box, index) => cropShoe(image, mask, box, index === 1 && tracks.length !== 2)));
}
