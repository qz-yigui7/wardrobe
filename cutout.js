const outfitCutouts = new WeakMap();
let cutoutWorker;
let cuttingOut = false;

function outfitPhoto(item) {
  return outfitCutouts.get(item) || item.photo;
}

function requestCutoutMask(rgba) {
  cutoutWorker ??= new Worker('./cutout-worker.js?v=20');
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      cutoutWorker.terminate();
      cutoutWorker = null;
      reject(new Error('抠图超时'));
    }, 45000);
    cutoutWorker.onmessage = ({data}) => {
      clearTimeout(timer);
      if (data.error) reject(new Error(data.error));
      else resolve(data.alpha);
    };
    cutoutWorker.onerror = event => {
      clearTimeout(timer);
      cutoutWorker.terminate();
      cutoutWorker = null;
      reject(new Error(event.message || '无法启动抠图'));
    };
    cutoutWorker.postMessage(rgba, [rgba.buffer]);
  });
}

async function cutOutPhoto(source, category) {
  const image = new Image();
  image.src = source;
  await image.decode();
  const side = 320;
  const maskCanvas = document.createElement('canvas');
  maskCanvas.width = maskCanvas.height = side;
  const maskContext = maskCanvas.getContext('2d', {willReadFrequently: true});
  maskContext.drawImage(image, 0, 0, side, side);
  const alpha = await requestCutoutMask(maskContext.getImageData(0, 0, side, side).data);
  const mask = maskContext.createImageData(side, side);
  for (let index = 0; index < alpha.length; index++) mask.data[index * 4 + 3] = alpha[index];
  maskContext.putImageData(mask, 0, 0);

  const scale = Math.min(1, 1120 / Math.max(image.width, image.height));
  const canvas = document.createElement('canvas');
  const width = canvas.width = Math.max(1, Math.round(image.width * scale));
  const height = canvas.height = Math.max(1, Math.round(image.height * scale));
  const context = canvas.getContext('2d', {willReadFrequently: true});
  context.drawImage(maskCanvas, 0, 0, width, height);
  const enlargedMask = context.getImageData(0, 0, width, height);
  context.clearRect(0, 0, width, height);
  context.drawImage(image, 0, 0, width, height);
  const photo = context.getImageData(0, 0, width, height);
  const guided = refineMatte(photo.data, enlargedMask.data, width, height);
  const refined = cleanOutfitMatte(photo.data, guided, width, height, category === '鞋履');
  let left = width, top = height, right = 0, bottom = 0;
  for (let i = 0; i < refined.length; i++) {
    photo.data[i * 4 + 3] = refined[i];
    if (refined[i] < 48) continue;
    const x = i % width;
    const y = Math.floor(i / width);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  if (left >= right || top >= bottom) throw new Error('No usable subject');
  const x = Math.max(0, left - 6);
  const y = Math.max(0, top - 6);
  canvas.width = Math.min(width, right + 7) - x;
  canvas.height = Math.min(height, bottom + 7) - y;
  canvas.getContext('2d').putImageData(photo, -x, -y);
  return canvas.toDataURL('image/png');
}

async function processOutfitCutouts() {
  if (cuttingOut) return;
  const next = () => selectedOutfit().find(item => !outfitCutouts.has(item));
  if (!next()) return;
  cuttingOut = true;
  const status = document.getElementById('cutout-status');
  const exportButton = document.getElementById('export-outfit');
  try {
    for (let item = next(); item; item = next()) {
      status.textContent = '正在为选中的衣物去背景…';
      exportButton.disabled = true;
      try {
        const cutout = await cutOutPhoto(item.photo, item.category);
        outfitCutouts.set(item, cutout);
      } catch (error) {
        console.warn('Outfit background removal:', error.message);
        outfitCutouts.set(item, null);
      }
      renderOutfit();
    }
  } finally {
    cuttingOut = false;
    exportButton.disabled = false;
    status.textContent = selectedOutfit().some(item => outfitCutouts.get(item) === null)
      ? '有些照片的轮廓未能识别，已保留原图。'
      : '';
  }
}
