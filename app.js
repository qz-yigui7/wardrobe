const categories = ['上衣', '裤装', '裙装', '外套', '鞋履', '配饰', '其他'];
const sleeveCategories = new Set(['上衣', '裙装', '外套']);
const sleeveLengths = ['长袖', '短袖', '无袖'];
const $ = id => document.getElementById(id);
let database;
let items = [];
let activeCategory = '';
let activeSleeve = '';
let browsingWardrobe = false;
let outfitMode = false;
let arrangingOutfit = false;
const selectedItems = new Set();
let editingId;
let photo;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('my-wardrobe', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('clothes', { keyPath: 'id' });
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function transact(mode, operation) {
  return new Promise((resolve, reject) => {
    const transaction = database.transaction('clothes', mode);
    const request = operation(transaction.objectStore('clothes'));
    transaction.oncomplete = () => resolve(request?.result);
    transaction.onabort = () => reject(transaction.error);
  });
}

async function refresh() {
  items = (await transact('readonly', store => store.getAll()))
    .sort((a, b) => b.createdAt - a.createdAt);
  for (const id of selectedItems) {
    if (!items.some(item => item.id === id)) selectedItems.delete(id);
  }
  render();
}

function sleeveOf(item) {
  return sleeveCategories.has(item.category) ? item.sleeve || '' : '';
}

function clothingCard(item, onClick) {
  const card = document.createElement('button');
  card.className = 'card';
  const image = document.createElement('img');
  image.src = item.photo;
  image.alt = '';
  image.loading = 'lazy';
  const title = document.createElement('strong');
  title.textContent = item.name || item.category;
  const details = document.createElement('small');
  details.textContent = [item.category, sleeveOf(item), item.color, item.season].filter(Boolean).join(' · ');
  card.append(image, title, details);
  card.onclick = onClick;
  return card;
}

const outfitOrder = ['上衣', '外套', '裙装', '裤装', '鞋履', '配饰', '其他'];

function selectedOutfit() {
  return items.filter(item => selectedItems.has(item.id))
    .sort((a, b) => outfitOrder.indexOf(a.category) - outfitOrder.indexOf(b.category));
}

function closeMenu() {
  if ($('wardrobe-menu').open) $('wardrobe-menu').close();
}

$('open-menu').onclick = () => $('wardrobe-menu').showModal();
$('wardrobe-menu').onclick = event => {
  if (event.target === $('wardrobe-menu') &&
      event.clientX > $('wardrobe-menu').getBoundingClientRect().right) closeMenu();
};

$('export-outfit').onclick = () => {
  closeMenu();
  const placed = selectedOutfit().filter(item => outfitPositions.has(item.id));
  showOutfitImage(placed.length ? placed : selectedOutfit(), placed.length ? new Map(outfitPositions) : null);
};

function renderOutfit() {
  $('outfit-toggle').setAttribute('aria-pressed', String(outfitMode));
  $('outfit-toggle').textContent = outfitMode ? '完成选择' : selectedItems.size ? '继续搭配' : '搭配衣服';
  const selected = selectedOutfit();
  $('export-outfit').hidden = selected.length === 0;
  $('clear-outfit').hidden = selected.length === 0;
  $('outfit-title').hidden = selected.length > 0;
  $('outfit-grid').hidden = selected.length === 0;
  $('outfit-grid').replaceChildren(...selected.map(item => {
    const card = document.createElement('button');
    const photo = document.createElement('img');
    card.type = 'button';
    photo.src = outfitPhoto(item);
    photo.alt = '';
    photo.draggable = false;
    card.append(photo);
    if (arrangingOutfit) {
      enableOutfitDrag(card, item, false);
    } else {
      card.setAttribute('aria-label', '从搭配移除' + (item.name || item.category));
      card.onclick = () => {
        selectedItems.delete(item.id);
        outfitPositions.delete(item.id);
        render();
        ($('outfit-grid').querySelector('button') || $('open-menu')).focus();
      };
    }
    return card;
  }));
  $('outfit').classList.toggle('arranging', arrangingOutfit);
  outfitCanvas.hidden = !arrangingOutfit;
  renderOutfitCanvas(selected);
  if (!selected.length) $('cutout-status').textContent = '';
  processOutfitCutouts();
}

function render() {
  const query = $('search').value.trim().toLowerCase();
  const visible = items.filter(item =>
    (!activeCategory || item.category === activeCategory) &&
    (!activeSleeve || (sleeveCategories.has(item.category) &&
      (sleeveOf(item) || '未标注') === activeSleeve)) &&
    [item.name, item.category, sleeveOf(item), item.color, item.season, item.notes]
      .some(value => value.toLowerCase().includes(query))
  );
  const showWardrobe = outfitMode || (browsingWardrobe && !arrangingOutfit);
  $('count').hidden = $('grid').hidden = !showWardrobe;
  $('search').closest('label').hidden = !showWardrobe;
  $('count').textContent = visible.length + ' 件衣服';
  $('grid').replaceChildren(...visible.map(item => {
    const card = clothingCard(item, () => {
      if (!outfitMode) {
        showEditor(item);
        return;
      }
      if (selectedItems.has(item.id)) {
        selectedItems.delete(item.id);
        outfitPositions.delete(item.id);
      }
      else selectedItems.add(item.id);
      card.setAttribute('aria-pressed', String(selectedItems.has(item.id)));
      renderOutfit();
    });
    if (outfitMode) card.setAttribute('aria-pressed', String(selectedItems.has(item.id)));
    return card;
  }));
  $('empty').hidden = !showWardrobe || visible.length > 0;
  $('empty-title').textContent = items.length ? '没有符合条件的衣服' : '衣柜还是空的';
  $('empty-text').textContent = items.length ? '试试其他分类或搜索词。' : '拍一张照片，把第一件衣服放进衣柜。';
  renderOutfit();
}

function updateSleeveField() {
  $('sleeve-field').hidden = !sleeveCategories.has($('category').value);
}

function showEditor(item) {
  if (!database) return;
  editingId = item?.id;
  photo = item?.photo;
  $('item-form').reset();
  $('editor-title').textContent = editingId ? '编辑衣服' : '录入衣服';
  closeMenu();
  $('category').value = item?.category ?? activeCategory;
  $('sleeve').value = item ? sleeveOf(item) : '';
  updateSleeveField();
  for (const field of ['name', 'color', 'season', 'notes']) $(field).value = item?.[field] ?? '';
  $('form-status').textContent = '';
  $('remove').hidden = !editingId;
  showPhoto();
  $('editor').showModal();
}

function showPhoto() {
  $('preview').hidden = !photo;
  if (photo) $('preview').src = photo;
  else $('preview').removeAttribute('src');
}

function compressPhoto(file) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      try {
        const scale = Math.min(1, 1200 / Math.max(image.naturalWidth, image.naturalHeight));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
        canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
        const context = canvas.getContext('2d');
        context.fillStyle = '#ffffff';
        context.fillRect(0, 0, canvas.width, canvas.height);
        context.drawImage(image, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.84));
      } catch (error) {
        reject(error);
      } finally {
        URL.revokeObjectURL(url);
      }
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('无法读取照片'));
    };
    image.src = url;
  });
}

function setEditorBusy(busy) {
  for (const button of $('item-form').querySelectorAll('button')) button.disabled = busy;
}

async function selectPhoto(event) {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  setEditorBusy(true);
  $('form-status').textContent = '正在读取照片…';
  try {
    photo = await compressPhoto(file);
    showPhoto();
    $('form-status').textContent = '';
  } catch {
    $('form-status').textContent = '无法读取这张照片，请试试 JPEG、PNG 或重新拍摄。';
  } finally {
    setEditorBusy(false);
  }
}

function newId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), byte =>
    byte.toString(16).padStart(2, '0')).join('');
}

$('item-form').onsubmit = async event => {
  event.preventDefault();
  if (!photo) {
    $('form-status').textContent = '请先拍照或从相册选择照片。';
    return;
  }
  const previous = items.find(item => item.id === editingId);
  const item = {id: editingId ?? newId(), photo, createdAt: previous?.createdAt ?? Date.now()};
  for (const field of ['category', 'name', 'color', 'season', 'notes']) item[field] = $(field).value.trim();
  item.sleeve = sleeveCategories.has(item.category) ? $('sleeve').value : '';
  setEditorBusy(true);
  try {
    await transact('readwrite', store => store.put(item));
    activeCategory = activeCategory && item.category;
    activeSleeve = activeSleeve && (item.sleeve || (sleeveCategories.has(item.category) ? '未标注' : ''));
    $('search').value = '';
    updateTabs();
    await refresh();
    $('editor').close();
    $('notice').textContent = '已保存衣服。';
  } catch {
    $('form-status').textContent = '保存失败，请检查手机可用空间后重试。';
  } finally {
    setEditorBusy(false);
  }
};

$('remove').onclick = async () => {
  if (!confirm('删除这件衣服及其照片？')) return;
  setEditorBusy(true);
  try {
    await transact('readwrite', store => store.delete(editingId));
    await refresh();
    $('editor').close();
    $('notice').textContent = '已删除衣服。';
  } catch {
    $('form-status').textContent = '删除失败，请重试。';
  } finally {
    setEditorBusy(false);
  }
};

function updateTabs() {
  for (const button of $('categories').children) {
    button.setAttribute('aria-pressed', String(button.value === activeCategory));
  }
  $('menu-sleeves').hidden = Boolean(activeCategory && !sleeveCategories.has(activeCategory));
  for (const button of $('sleeve-filters').children) {
    button.setAttribute('aria-pressed', String(button.value === activeSleeve));
  }
}
for (const category of ['', ...categories]) {
  const button = document.createElement('button');
  button.value = category;
  button.textContent = category || '全部';
  button.onclick = () => {
    closeMenu();
    browsingWardrobe = true;
    arrangingOutfit = false;
    activeCategory = category;
    if (category && !sleeveCategories.has(category)) activeSleeve = '';
    updateTabs();
    render();
  };
  $('categories').append(button);
}
for (const sleeve of ['', ...sleeveLengths, '未标注']) {
  const button = document.createElement('button');
  button.value = sleeve;
  button.textContent = sleeve || '不限袖长';
  button.onclick = () => {
    closeMenu();
    browsingWardrobe = true;
    arrangingOutfit = false;
    activeSleeve = sleeve;
    updateTabs();
    render();
  };
  $('sleeve-filters').append(button);
}
updateTabs();
$('category').append(new Option('请选择', ''), ...categories.map(category => new Option(category)));
$('category').onchange = updateSleeveField;
$('search').oninput = render;
$('browse-wardrobe').onclick = () => {
  closeMenu();
  browsingWardrobe = true;
  arrangingOutfit = false;
  outfitMode = false;
  render();
};
$('outfit-toggle').onclick = () => {
  closeMenu();
  arrangingOutfit = outfitMode && selectedItems.size > 0;
  outfitMode = !outfitMode;
  render();
};
$('clear-outfit').onclick = () => {
  closeMenu();
  selectedItems.clear();
  outfitPositions.clear();
  arrangingOutfit = false;
  render();
  $('open-menu').focus();
};
$('add').onclick = () => showEditor();
$('camera-button').onclick = () => $('camera').click();
$('album-button').onclick = () => $('album').click();
$('camera').onchange = $('album').onchange = selectPhoto;
for (const button of document.querySelectorAll('[data-close]')) {
  button.onclick = () => $(button.dataset.close).close();
}
$('editor').oncancel = event => {
  if ($('save').disabled) event.preventDefault();
};

$('backup').onclick = () => {
  if (!database) return;
  closeMenu();
  $('backup-status').textContent = '';
  $('backup-dialog').showModal();
};
$('export').onclick = async () => {
  try {
    const clothes = await transact('readonly', store => store.getAll());
    const blob = new Blob([JSON.stringify({format: 'my-wardrobe', version: 1, clothes})], {type: 'application/json'});
    const link = document.createElement('a');
    const url = URL.createObjectURL(blob);
    link.href = url;
    link.download = 'wardrobe-' + new Date().toISOString().slice(0, 10) + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    $('backup-status').textContent = '已生成备份，可在 Safari 下载列表或「文件」中查看。';
  } catch {
    $('backup-status').textContent = '导出失败，请重试。';
  }
};
$('import').onclick = () => $('backup-file').click();

function validateBackup(backup) {
  if (backup?.format !== 'my-wardrobe' || backup.version !== 1 || !Array.isArray(backup.clothes)) {
    throw new Error('请选择本应用导出的 JSON 备份。');
  }
  const ids = new Set();
  for (const item of backup.clothes) {
    if (!item || typeof item.id !== 'string' || !item.id || ids.has(item.id) ||
        !Number.isFinite(item.createdAt) || !categories.includes(item.category) ||
        (item.sleeve !== undefined && item.sleeve !== '' && !sleeveLengths.includes(item.sleeve)) ||
        !['name', 'color', 'season', 'notes'].every(field => typeof item[field] === 'string') ||
        typeof item.photo !== 'string' || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+={0,2}$/.test(item.photo)) {
      throw new Error('备份中有损坏的衣服记录。');
    }
    ids.add(item.id);
  }
}

$('backup-file').onchange = async event => {
  const file = event.target.files[0];
  event.target.value = '';
  if (!file) return;
  $('import').disabled = true;
  $('backup-status').textContent = '正在导入…';
  try {
    const backup = JSON.parse(await file.text());
    validateBackup(backup);
    let added = 0;
    await transact('readwrite', store => {
      const request = store.getAllKeys();
      request.onsuccess = () => {
        const existing = new Set(request.result);
        for (const item of backup.clothes) {
          if (existing.has(item.id)) continue;
          store.add(item);
          added++;
        }
      };
    });
    await refresh();
    $('backup-status').textContent = '已导入 ' + added + ' 件，跳过 ' + (backup.clothes.length - added) + ' 件已有记录。';
  } catch (error) {
    $('backup-status').textContent = error instanceof SyntaxError
      ? '文件无法解析，请选择有效的 JSON 备份。'
      : error instanceof Error ? error.message : '导入失败，请检查备份和可用空间。';
  } finally {
    $('import').disabled = false;
  }
};

$('add').disabled = $('backup').disabled = true;
openDatabase().then(async result => {
  database = result;
  await refresh();
  $('add').disabled = $('backup').disabled = false;
}).catch(() => {
  $('notice').textContent = '无法打开本地衣柜，请用 Safari 正常浏览模式重新打开。';
});

if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Offline cache registration failed', error));
}
