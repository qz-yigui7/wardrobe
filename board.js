let boardImageUrl;

async function drawBoardPhoto(context, source, x, y, width, height) {
  const image = new Image();
  image.src = source;
  try {
    await image.decode();
    const scale = Math.min(width / image.width, height / image.height);
    const photoWidth = Math.round(image.width * scale);
    const photoHeight = Math.round(image.height * scale);
    context.drawImage(image, x + (width - photoWidth) / 2, y + (height - photoHeight) / 2, photoWidth, photoHeight);
  } catch {
    context.fillStyle = '#55565b';
    context.fillText('无法加载照片', x + 12, y + 24, width - 24);
  }
}

async function makeOutfitImage(items, positions) {
  if (positions) {
    const canvas = document.createElement('canvas');
    const size = 1200;
    canvas.width = canvas.height = size;
    const context = canvas.getContext('2d');
    context.fillStyle = '#fff';
    context.fillRect(0, 0, size, size);
    for (const item of items) {
      const {x, y, width} = positions.get(item.id);
      const tileSize = size * width;
      await drawBoardPhoto(context, outfitPhoto(item), x * size - tileSize / 2, y * size - tileSize / 2, tileSize, tileSize);
    }
    return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .9));
  }
  const tile = 260;
  const columns = Math.min(3, items.length);
  const rows = Math.ceil(items.length / columns);
  const logicalWidth = 44 + columns * tile;
  const logicalHeight = 100 + rows * tile;
  const scale = Math.min(1, 3072 / logicalHeight);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(logicalWidth * scale);
  canvas.height = Math.round(logicalHeight * scale);
  const context = canvas.getContext('2d');
  context.scale(scale, scale);
  context.fillStyle = '#eef3fa';
  context.fillRect(0, 0, logicalWidth, logicalHeight);
  context.fillStyle = '#1d1d1f';
  context.font = 'bold 34px sans-serif';
  context.fillText('我的搭配', 32, 60);

  for (const [index, item] of items.entries()) {
    const x = 32 + index % columns * tile;
    const y = 90 + Math.floor(index / columns) * tile;
    context.fillStyle = '#fff';
    context.fillRect(x, y, 240, 240);
    context.font = '18px sans-serif';
    await drawBoardPhoto(context, outfitPhoto(item), x + 12, y + 12, 216, 184);
    context.fillStyle = '#1d1d1f';
    context.fillText(item.name || item.category, x + 14, y + 222, 212);
  }

  return new Promise(resolve => canvas.toBlob(resolve, 'image/jpeg', .9));
}

async function showOutfitImage(items, positions) {
  const button = document.getElementById('export-outfit');
  const error = document.getElementById('board-error');
  button.disabled = true;
  error.hidden = true;
  try {
    const blob = await makeOutfitImage(items, positions);
    if (!blob) throw new Error('无法生成图片');
    const file = new File([blob], '我的搭配.jpg', {type: blob.type});
    if (boardImageUrl) URL.revokeObjectURL(boardImageUrl);
    boardImageUrl = URL.createObjectURL(blob);
    document.getElementById('outfit-image').src = boardImageUrl;
    document.getElementById('download-outfit').href = boardImageUrl;
    const share = document.getElementById('share-outfit');
    const status = document.getElementById('outfit-image-status');
    status.hidden = true;
    share.hidden = !navigator.canShare?.({files: [file]});
    share.onclick = async () => {
      try {
        await navigator.share({files: [file]});
      } catch (error) {
        if (error.name === 'AbortError') return;
        status.textContent = '分享失败，可以点「下载图片」或长按图片保存。';
        status.hidden = false;
      }
    };
    document.getElementById('outfit-image-dialog').showModal();
  } catch {
    error.textContent = '搭配图暂时无法生成，请重试。';
    error.hidden = false;
  } finally {
    button.disabled = false;
  }
}

const outfitCanvas = document.getElementById('outfit-canvas');
const outfitPositions = new Map();
const outfitSize = document.getElementById('outfit-size');
const smaller = document.getElementById('outfit-smaller');
const larger = document.getElementById('outfit-larger');
let activePiece;
let pinch;
let cancelOutfitDrag;

function outfitPosition(x, y, width) {
  const half = width / 2;
  const clamp = value => Math.min(1 - half, Math.max(half, value));
  return {x: clamp(x), y: clamp(y), width};
}

function resizeOutfitPiece(delta) {
  const {x, y, width} = outfitPositions.get(activePiece);
  const nextWidth = Math.min(80, Math.max(16, Math.round(width * 100) + delta)) / 100;
  outfitPositions.set(activePiece, outfitPosition(x, y, nextWidth));
  renderOutfitCanvas(selectedOutfit());
}

smaller.onclick = () => resizeOutfitPiece(-8);
larger.onclick = () => resizeOutfitPiece(8);

function renderOutfitCanvas(items) {
  outfitCanvas.replaceChildren();
  const activePosition = outfitPositions.get(activePiece);
  const hasActivePiece = activePosition && items.some(item => item.id === activePiece);
  outfitSize.hidden = outfitCanvas.hidden || !hasActivePiece;
  smaller.disabled = !hasActivePiece || activePosition.width <= .16;
  larger.disabled = !hasActivePiece || activePosition.width >= .8;
  if (outfitCanvas.hidden) return;
  for (const item of items) {
    const position = outfitPositions.get(item.id);
    if (!position) continue;
    const piece = document.createElement('button');
    piece.type = 'button';
    piece.dataset.outfitPiece = item.id;
    styleOutfitPiece(piece, position);
    piece.setAttribute('aria-pressed', String(item.id === activePiece));
    const image = document.createElement('img');
    image.src = outfitPhoto(item);
    image.alt = '';
    image.draggable = false;
    piece.append(image);
    enableOutfitDrag(piece, item, true);
    outfitCanvas.append(piece);
  }
}

function enableOutfitDrag(piece, item, placed) {
  piece.classList.add('outfit-draggable');
  const name = item.name || item.category;
  piece.setAttribute('aria-label', placed ? '移动' + name + '，方向键可调整位置' : '拖入画布：' + name);
  const place = (x, y) => {
    activePiece = item.id;
    const width = outfitPositions.get(item.id)?.width ?? .36;
    outfitPositions.set(item.id, outfitPosition(x, y, width));
    renderOutfitCanvas(selectedOutfit());
  };
  piece.onkeydown = event => {
    const offsets = {ArrowLeft: [-.04, 0], ArrowRight: [.04, 0], ArrowUp: [0, -.04], ArrowDown: [0, .04]};
    const offset = offsets[event.key];
    if (placed && offset) {
      event.preventDefault();
      const position = outfitPositions.get(item.id);
      const index = [...outfitCanvas.children].indexOf(piece);
      place(position.x + offset[0], position.y + offset[1]);
      outfitCanvas.children[index]?.focus();
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      const position = outfitPositions.get(item.id);
      const offset = outfitPositions.size % 3 * .16;
      place(position?.x ?? .34 + offset, position?.y ?? .5);
      larger.focus();
      outfitCanvas.scrollIntoView({block: 'nearest'});
    }
  };
  piece.onpointerdown = event => {
    if (!event.isPrimary || event.button !== 0) return;
    event.preventDefault();
    const image = piece.querySelector('img').cloneNode();
    const size = outfitCanvas.clientWidth * (outfitPositions.get(item.id)?.width ?? .36);
    image.className = 'outfit-drag-preview';
    image.style.width = image.style.height = size + 'px';
    document.body.append(image);
    const {pointerId} = event;
    outfitCanvas.setPointerCapture(pointerId);
    const move = current => {
      image.style.left = current.clientX + 'px';
      image.style.top = current.clientY + 'px';
    };
    move(event);
    outfitCanvas.onpointermove = current => {
      if (current.pointerId === pointerId) move(current);
    };
    cancelOutfitDrag = () => {
      image.remove();
      outfitCanvas.onpointermove = outfitCanvas.onpointerup = null;
    };
    outfitCanvas.onpointerup = current => {
      if (current.pointerId !== pointerId) return;
      if (placed && Math.hypot(current.clientX - event.clientX, current.clientY - event.clientY) < 5) {
        const {x, y} = outfitPositions.get(item.id);
        place(x, y);
        return;
      }
      const bounds = outfitCanvas.getBoundingClientRect();
      const x = (current.clientX - bounds.left) / bounds.width;
      const y = (current.clientY - bounds.top) / bounds.height;
      if (x >= 0 && x <= 1 && y >= 0 && y <= 1) place(x, y);
    };
    outfitCanvas.onlostpointercapture = () => {
      image.remove();
      cancelOutfitDrag = null;
      outfitCanvas.onpointermove = outfitCanvas.onpointerup = outfitCanvas.onlostpointercapture = null;
    };
  };
}

function styleOutfitPiece(piece, position) {
  piece.style.width = position.width * 100 + '%';
  piece.style.left = position.x * 100 + '%';
  piece.style.top = position.y * 100 + '%';
}

function touchDistance(first, second) {
  return Math.hypot(first.clientX - second.clientX, first.clientY - second.clientY);
}

outfitCanvas.addEventListener('touchstart', event => {
  if (pinch || event.touches.length !== 2) return;
  const [first, second] = event.touches;
  if (!outfitCanvas.contains(first.target) || !outfitCanvas.contains(second.target)) return;
  const piece = first.target.closest('[data-outfit-piece]') || second.target.closest('[data-outfit-piece]');
  const distance = touchDistance(first, second);
  if (!piece || distance === 0) return;
  event.preventDefault();
  cancelOutfitDrag?.();
  activePiece = piece.dataset.outfitPiece;
  pinch = {
    id: activePiece,
    fingers: [first.identifier, second.identifier],
    distance,
    position: outfitPositions.get(activePiece)
  };
}, {passive: false});

outfitCanvas.addEventListener('touchmove', event => {
  if (!pinch) return;
  event.preventDefault();
  const [first, second] = pinch.fingers.map(id =>
    Array.from(event.touches).find(touch => touch.identifier === id));
  if (!first || !second) return;
  const {x, y, width} = pinch.position;
  const ratio = touchDistance(first, second) / pinch.distance;
  const position = outfitPosition(x, y, Math.min(.8, Math.max(.16, width * ratio)));
  outfitPositions.set(pinch.id, position);
  const piece = outfitCanvas.querySelector('[data-outfit-piece="' + CSS.escape(pinch.id) + '"]');
  if (piece) styleOutfitPiece(piece, position);
}, {passive: false});

function finishOutfitPinch(event) {
  if (!pinch || !Array.from(event.changedTouches).some(touch => pinch.fingers.includes(touch.identifier))) return;
  pinch = null;
  renderOutfitCanvas(selectedOutfit());
}

outfitCanvas.addEventListener('touchend', finishOutfitPinch);
outfitCanvas.addEventListener('touchcancel', finishOutfitPinch);
