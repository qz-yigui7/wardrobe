const outfitCutouts = new WeakMap();
let cutoutWorker;
let cuttingOut = false;

function outfitPhoto(item) {
  return outfitCutouts.get(item) || item.photo;
}

function requestCutoutMask(rgba) {
  cutoutWorker ??= new Worker('./cutout-worker.js?v=16');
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

async function cutOutPhoto(source) {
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
  let left = side, top = side, right = 0, bottom = 0;
  for (let index = 0; index < alpha.length; index++) {
    mask.data[index * 4 + 3] = alpha[index];
    if (alpha[index] < 48) continue;
    const x = index % side;
    const y = Math.floor(index / side);
    left = Math.min(left, x);
    top = Math.min(top, y);
    right = Math.max(right, x);
    bottom = Math.max(bottom, y);
  }
  maskContext.putImageData(mask, 0, 0);
  const scale = Math.min(1, 1000 / Math.max(image.width, image.height));
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const x = Math.max(0, Math.floor((left - 3) / side * width));
  const y = Math.max(0, Math.floor((top - 3) / side * height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(width, Math.ceil((right + 4) / side * width)) - x;
  canvas.height = Math.min(height, Math.ceil((bottom + 4) / side * height)) - y;
  const context = canvas.getContext('2d');
  context.drawImage(image, -x, -y, width, height);
  context.globalCompositeOperation = 'destination-in';
  context.drawImage(maskCanvas, -x, -y, width, height);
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
        const cutout = await cutOutPhoto(item.photo);
        outfitCutouts.set(item, cutout);
        await prepareGarmentFit(item, cutout).catch(error => console.warn('Garment fit:', error.message));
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
