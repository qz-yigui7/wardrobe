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

const styleButtons = document.querySelectorAll('#model-styles button');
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
  tryOnGarments = Array.from(slots.values(), ({category, photo}) => ({category, photo}));
  if (usePuter && tryOnGarments.length) loadPuter();
  updateTryOn();
  const layers = Array.from(slots, ([slot, item]) => {
    const layer = document.createElement('img');
    const skirt = slot === 'dress' && !item.sleeve && !/连衣|连身/.test(item.name);
    layer.className = 'model-layer model-' + (skirt ? 'skirt' : slot);
    layer.alt = item.name || item.category;
    if (!cutoutCache.has(item)) cutoutCache.set(item, garmentCutout(item).catch(() => item.photo));
    cutoutCache.get(item).then(photo => {
      if (layer.isConnected) layer.src = photo;
    });
    return layer;
  });
  document.getElementById('model-layers').replaceChildren(...layers);
}

const generateButton = document.getElementById('generate-try-on');
const tryOnStatus = document.getElementById('try-on-status');
const tryOnResult = document.getElementById('try-on-result');
const saveTryOn = document.getElementById('save-try-on');
let tryOnAvailable = false;
let tryOnRunning = false;
let tryOnGarments = [];
let resultUrl;
const usePuter = document.querySelector('meta[name="wardrobe-try-on"]')?.content === 'puter';
let puterState = 'idle';

function loadPuter() {
  if (puterState !== 'idle') return;
  puterState = 'loading';
  const script = document.createElement('script');
  script.src = 'https://js.puter.com/v2/';
  const finish = () => {
    tryOnAvailable = Boolean(window.puter?.ai && window.puter?.auth);
    puterState = tryOnAvailable ? 'ready' : 'unavailable';
    updateTryOn();
  };
  script.onload = finish;
  script.onerror = finish;
  document.head.append(script);
}

function updateTryOn() {
  generateButton.disabled = !tryOnAvailable || tryOnRunning || tryOnGarments.length === 0;
  if (tryOnRunning) return;
  tryOnStatus.textContent = tryOnAvailable
    ? (usePuter
      ? '首次生成需要登录 Puter。仅发送本次选中的衣物照片和模特图。'
      : '点生成后，仅本次选中的衣物照片和模特图会发送给试穿服务。')
    : {
      idle: usePuter ? '选中衣物后可连接试穿服务。' : '试穿服务尚未连接。',
      loading: '正在连接试穿服务…',
      unavailable: '当前网络无法连接试穿服务。衣柜其他功能仍可用。'
    }[puterState];
}

async function createModelPhoto(straight) {
  const image = document.getElementById('model-base');
  await image.decode();
  const canvas = document.createElement('canvas');
  const width = Math.floor(image.naturalWidth / 2);
  canvas.width = width;
  canvas.height = image.naturalHeight;
  canvas.getContext('2d').drawImage(image, straight ? image.naturalWidth - width : 0, 0,
    width, image.naturalHeight, 0, 0, width, image.naturalHeight);
  return canvas.toDataURL('image/jpeg', 0.9);
}

async function generateLocally(model, garments) {
  const response = await fetch('./api/try-on', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({model, garments})
  });
  if (!response.ok) {
    const error = await response.json().catch(() => null);
    throw new Error(error?.error || '生成失败，请稍后重试。');
  }
  const blob = await response.blob();
  if (blob.type !== 'image/jpeg' || !blob.size) throw new Error('试穿服务没有返回图片。');
  return blob;
}

async function generateWithPuter(model, garments) {
  const prompt = [
    'Generate one full-body studio virtual try-on image.',
    'The first photo is the model. Preserve her identity, hairstyle, body proportions, pose, framing and background.',
    'Dress her in the remaining reference garments in order: ' + garments.map(item => item.category).join(', ') + '.',
    'Preserve colors, prints, textures, pockets and cuts. Shape sleeves, waist, hems and fabric folds around her pose.',
    'Remove hangers, use realistic fabric draping, and retain the base outfit where no replacement is supplied.',
    'Show head to toe without captions or collage.'
  ].join(' ');
  const image = await puter.ai.txt2img(prompt, {
    model: 'gpt-image-2.6-flare',
    width: 1024,
    height: 1536,
    quality: 'medium',
    input_images: [model, ...garments.map(item => item.photo)]
  });
  if (!image?.src) throw new Error('试穿服务没有返回图片。');
  const response = await fetch(image.src);
  if (!response.ok) throw new Error('试穿图已生成，但无法读取图片。');
  const blob = await response.blob();
  if (!blob.type.startsWith('image/') || !blob.size) throw new Error('试穿服务没有返回有效图片。');
  return blob;
}

generateButton.onclick = async () => {
  const garments = tryOnGarments;
  const straight = document.getElementById('model-base').dataset.hair === 'straight';
  tryOnRunning = true;
  updateTryOn();
  try {
    if (usePuter && !puter.auth.isSignedIn()) {
      tryOnStatus.textContent = '请在弹出的窗口登录 Puter。';
      await puter.auth.signIn();
    }
    tryOnStatus.textContent = '正在生成试穿图，请保持页面打开…';
    const model = await createModelPhoto(straight);
    const blob = await (usePuter ? generateWithPuter(model, garments) : generateLocally(model, garments));
    const extension = {'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif'}[blob.type] || 'png';
    saveTryOn.download = '衣柜试穿.' + extension;
    if (resultUrl) URL.revokeObjectURL(resultUrl);
    resultUrl = URL.createObjectURL(blob);
    tryOnResult.src = saveTryOn.href = resultUrl;
    tryOnResult.hidden = saveTryOn.hidden = false;
    tryOnStatus.textContent = '试穿图已生成，可保存到设备。';
  } catch (error) {
    const code = error?.errorCode || error?.code || error?.error;
    const messages = {
      insufficient_funds: 'Puter 免费额度不足。请等额度刷新，衣柜其他功能仍可用。',
      subscription_required: '当前 Puter 账号无法免费使用此模型，试穿未生成。',
      phone_verification_required: 'Puter 要求验证手机号，完成验证后可以重试。',
      card_verification_required: 'Puter 要求验证银行卡。可以关闭窗口，试穿未生成。',
      popup_blocked: '登录弹窗被拦截，请用 Safari 打开衣柜后重试。',
      auth_window_closed: '登录窗口已关闭，点生成可重新登录。'
    };
    tryOnStatus.textContent = messages[code] ||
      (error instanceof TypeError ? '网络连接失败，请重试。' : error?.message || '生成失败，请稍后重试。');
  } finally {
    tryOnRunning = false;
    generateButton.disabled = !tryOnAvailable || tryOnGarments.length === 0;
  }
};

updateTryOn();
if (!usePuter) {
  fetch('./api/try-on', {cache: 'no-store'}).then(response => response.json()).then(status => {
    tryOnAvailable = status.available === true;
  }).catch(() => {}).finally(updateTryOn);
}
