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

async function makeOutfitImage(items) {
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

async function showOutfitImage(items) {
  const button = document.getElementById('export-outfit');
  const error = document.getElementById('board-error');
  button.disabled = true;
  error.hidden = true;
  try {
    const blob = await makeOutfitImage(items);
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
