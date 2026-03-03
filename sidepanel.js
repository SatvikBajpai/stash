// Stash v3.1 — Side Panel (undo, bulk actions, grid view, animations, color themes)

let data = null;
let activeCol = 'col_all';
let query = '';
let sortBy = 'recent';

let lastDeleted = null;
let bulkMode = false;
let selectedIds = new Set();
let viewMode = 'list';
let newlyAddedIds = new Set();

document.addEventListener('DOMContentLoaded', async () => {
  data = await load();

  // Restore persisted view mode
  chrome.storage.local.get(['stash_viewMode'], res => {
    if (res.stash_viewMode) {
      viewMode = res.stash_viewMode;
      updateViewToggleBtn();
    }
  });

  render();
  bind();
  initCommandPalette();
  initKeyboardNav();

  // Handle favicon load errors without inline handlers (CSP-safe)
  document.addEventListener('error', (e) => {
    if (e.target.tagName === 'IMG' && e.target.classList.contains('sp-fav-img')) {
      const letter = e.target.dataset.letter || '?';
      e.target.parentElement.innerHTML = `<span class="letter">${letter}</span>`;
    }
  }, true);
});

// Sync with popup / dashboard
chrome.storage.onChanged.addListener(changes => {
  if (changes.stash_data) {
    data = changes.stash_data.newValue;
    render();
    if (window._cmdPalette) window._cmdPalette.setData(data.bookmarks, data.collections);
  }
});

function load() {
  return new Promise(r => {
    chrome.storage.local.get(['stash_data'], res => {
      const d = res.stash_data || { collections: [], bookmarks: [], settings: { totalSaved: 0 } };

      // If no collections loaded, trigger a full sync
      if (d.collections.length === 0) {
        chrome.runtime.sendMessage({ action: 'fullSync' }, () => {
          chrome.storage.local.get(['stash_data'], res2 => {
            r(res2.stash_data || d);
          });
        });
        return;
      }

      for (const bm of d.bookmarks) {
        if (bm.clickCount === undefined) bm.clickCount = 0;
        if (bm.lastClickedAt === undefined) bm.lastClickedAt = null;
        if (bm.hasScreenshot === undefined) bm.hasScreenshot = false;
        if (bm.summary === undefined) bm.summary = '';
        if (bm.reminder === undefined) bm.reminder = null;
        if (bm.updatedAt === undefined) bm.updatedAt = bm.createdAt;
        if (bm.chromeId === undefined) bm.chromeId = null;
      }
      r(d);
    });
  });
}

function save() {
  return new Promise(r => chrome.storage.local.set({ stash_data: data }, r));
}

function showUndoToast(message, onUndo) {
  // Clear any previous undo timer
  if (lastDeleted?.timer) clearTimeout(lastDeleted.timer);

  const toast = document.getElementById('undoToast');
  const toastText = document.getElementById('undoToastText');
  toastText.textContent = message;
  toast.classList.remove('hidden');

  const undoBtn = document.getElementById('undoBtn');
  const newBtn = undoBtn.cloneNode(true);
  undoBtn.parentNode.replaceChild(newBtn, undoBtn);

  newBtn.addEventListener('click', () => {
    if (lastDeleted?.timer) clearTimeout(lastDeleted.timer);
    onUndo();
    toast.classList.add('hidden');
    lastDeleted = null;
  });

  const timer = setTimeout(() => {
    toast.classList.add('hidden');
    lastDeleted = null;
  }, 5000);

  lastDeleted = { timer };
}

async function deleteBookmarkWithUndo(bm, card) {
  const index = data.bookmarks.findIndex(b => b.id === bm.id);
  const bookmark = { ...bm };
  const collectionId = bm.collectionId;

  // Fade out
  card.style.opacity = '0';
  card.style.transition = 'opacity 200ms';

  setTimeout(async () => {
    data.bookmarks = data.bookmarks.filter(b => b.id !== bm.id);
    data.settings.totalSaved = Math.max(0, data.settings.totalSaved - 1);
    if (bm.hasScreenshot && window.StashDB) {
      try { await window.StashDB.deleteScreenshot(bm.id); } catch {}
    }
    await save();
    render();

    showUndoToast('Bookmark deleted', async () => {
      // Restore bookmark at original index
      data.bookmarks.splice(Math.min(index, data.bookmarks.length), 0, bookmark);
      data.settings.totalSaved++;
      await save();
      render();
    });
  }, 200);
}

function applyCollectionTheme(colId) {
  const col = data.collections.find(c => c.id === colId);
  if (col && col.color && colId !== 'col_all') {
    document.documentElement.style.setProperty('--col-accent', col.color);
  } else {
    document.documentElement.style.setProperty('--col-accent', 'var(--accent)');
  }
}

function bind() {
  document.getElementById('spSearch').addEventListener('input', debounce(() => {
    query = document.getElementById('spSearch').value.trim().toLowerCase();
    renderList();
  }, 150));

  document.getElementById('spSort').addEventListener('change', (e) => {
    sortBy = e.target.value;
    renderList();
  });

  document.getElementById('spCmdBtn').addEventListener('click', () => {
    if (window._cmdPalette) window._cmdPalette.toggle();
  });

  // Toolbar handlers
  document.getElementById('spAutoSort').addEventListener('click', async () => {
    const btn = document.getElementById('spAutoSort');
    btn.style.color = 'var(--accent)';
    try {
      const res = await new Promise(r => chrome.runtime.sendMessage({ action: 'autoSortAll' }, r));
      data = await load();
      render();
      btn.style.color = 'var(--green)';
      btn.title = `Sorted ${res?.sorted || 0} bookmarks`;
      setTimeout(() => { btn.style.color = ''; btn.title = 'Auto-sort'; }, 1500);
    } catch {
      btn.style.color = 'var(--red)';
      setTimeout(() => { btn.style.color = ''; }, 1500);
    }
  });

  document.getElementById('spExport').addEventListener('click', async () => {
    const btn = document.getElementById('spExport');
    btn.style.color = 'var(--accent)';
    try {
      const res = await new Promise(r => chrome.runtime.sendMessage({ action: 'exportData' }, r));
      if (!res?.data) return;
      const json = JSON.stringify(res.data, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `stash-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      btn.style.color = 'var(--green)';
      setTimeout(() => { btn.style.color = ''; }, 1500);
    } catch {
      btn.style.color = 'var(--red)';
      setTimeout(() => { btn.style.color = ''; }, 1500);
    }
  });

  document.getElementById('spSync').addEventListener('click', async () => {
    const btn = document.getElementById('spSync');
    btn.style.color = 'var(--accent)';
    try {
      const res = await new Promise(r => chrome.runtime.sendMessage({ action: 'fullSync' }, r));
      data = await load();
      render();
      btn.style.color = 'var(--green)';
      btn.title = `Synced ${res?.added || 0} new bookmarks`;
      setTimeout(() => { btn.style.color = ''; btn.title = 'Sync with Chrome'; }, 1500);
    } catch {
      btn.style.color = 'var(--red)';
      setTimeout(() => { btn.style.color = ''; }, 1500);
    }
  });

  document.getElementById('spViewToggle').addEventListener('click', () => {
    viewMode = viewMode === 'list' ? 'grid' : 'list';
    chrome.storage.local.set({ stash_viewMode: viewMode });
    updateViewToggleBtn();
    renderList();
  });

  document.getElementById('spBulkSelect').addEventListener('click', () => {
    bulkMode = !bulkMode;
    selectedIds.clear();
    const bulkLabel = document.getElementById('spBulkSelect').querySelector('.bulk-label');
    if (bulkLabel) bulkLabel.textContent = bulkMode ? 'Cancel' : 'Select';
    document.getElementById('bulkBar').classList.toggle('hidden', !bulkMode);
    updateBulkCount();
    renderList();
  });

  // Bulk action buttons
  document.getElementById('bulkCancel').addEventListener('click', exitBulkMode);

  document.getElementById('bulkDelete').addEventListener('click', async () => {
    if (selectedIds.size === 0) return;
    const count = selectedIds.size;
    const deletedBookmarks = [];

    for (const id of selectedIds) {
      const idx = data.bookmarks.findIndex(b => b.id === id);
      if (idx !== -1) {
        deletedBookmarks.push({ bookmark: { ...data.bookmarks[idx] }, index: idx });
        const bm = data.bookmarks[idx];
        if (bm.chromeId) chrome.runtime.sendMessage({ action: 'deleteBookmark', chromeId: bm.chromeId });
      }
    }

    data.bookmarks = data.bookmarks.filter(b => !selectedIds.has(b.id));
    data.settings.totalSaved = Math.max(0, data.settings.totalSaved - count);
    await save();
    exitBulkMode();
    render();

    showUndoToast(`${count} bookmark${count !== 1 ? 's' : ''} deleted`, async () => {
      // Restore all deleted bookmarks at their original indices
      deletedBookmarks.sort((a, b) => a.index - b.index);
      for (const { bookmark, index } of deletedBookmarks) {
        data.bookmarks.splice(Math.min(index, data.bookmarks.length), 0, bookmark);
      }
      data.settings.totalSaved += count;
      await save();
      render();
    });
  });

  document.getElementById('bulkMove').addEventListener('click', () => {
    if (selectedIds.size === 0) return;
    showCollectionPicker(async (targetColId) => {
      for (const id of selectedIds) {
        const bm = data.bookmarks.find(b => b.id === id);
        if (bm) {
          bm.collectionId = targetColId;
          bm.updatedAt = Date.now();
        }
      }
      await save();
      exitBulkMode();
      render();
    });
  });
}

function updateViewToggleBtn() {
  const btn = document.getElementById('spViewToggle');
  const label = btn.querySelector('.view-label');
  if (label) label.textContent = viewMode === 'list' ? 'Grid' : 'List';
}

function exitBulkMode() {
  bulkMode = false;
  selectedIds.clear();
  const bulkLabel = document.getElementById('spBulkSelect').querySelector('.bulk-label');
  if (bulkLabel) bulkLabel.textContent = 'Select';
  document.getElementById('bulkBar').classList.add('hidden');
  renderList();
}

function updateBulkCount() {
  document.getElementById('bulkCount').textContent = `${selectedIds.size} selected`;
  const delLabel = document.getElementById('bulkDelete').querySelector('.bulk-del-label');
  if (delLabel) delLabel.textContent = `Delete${selectedIds.size > 0 ? ` (${selectedIds.size})` : ''}`;
}

function showCollectionPicker(onSelect) {
  // Remove existing picker
  document.querySelectorAll('.bulk-col-picker').forEach(d => d.remove());

  const picker = document.createElement('div');
  picker.className = 'bulk-col-picker';

  data.collections.filter(c => c.id !== 'col_all').forEach(c => {
    const btn = document.createElement('button');
    btn.className = 'bulk-col-option';
    btn.textContent = c.emoji ? `${c.emoji} ${c.name}` : c.name;
    btn.addEventListener('click', () => {
      picker.remove();
      onSelect(c.id);
    });
    picker.appendChild(btn);
  });

  document.getElementById('bulkBar').appendChild(picker);

  const closeHandler = (e) => {
    if (!picker.contains(e.target) && !e.target.closest('#bulkMove')) {
      picker.remove();
      document.removeEventListener('click', closeHandler);
    }
  };
  setTimeout(() => document.addEventListener('click', closeHandler), 0);
}

function render() {
  renderSidebar();
  applyCollectionTheme(activeCol);
  renderList();
  document.getElementById('spCount').textContent = data.bookmarks.length;
}

function renderSidebar() {
  const el = document.getElementById('spCollections');
  el.innerHTML = '';
  data.collections.forEach(c => {
    const count = c.id === 'col_all'
      ? data.bookmarks.length
      : c.rules
        ? getSmartCollectionBookmarks(c).length
        : data.bookmarks.filter(b => b.collectionId === c.id).length;

    const btn = document.createElement('button');
    btn.className = 'scol-btn' + (activeCol === c.id ? ' active' : '');

    const smartBadge = c.rules ? '<span class="scol-smart">AUTO</span>' : '';

    const emojiHtml = c.emoji ? `<span class="scol-emoji">${c.emoji}</span>` : `<span class="scol-dot" style="background:${c.color}"></span>`;
    btn.innerHTML = `
      ${emojiHtml}
      <span class="scol-label">${esc(c.name)}</span>
      ${smartBadge}
      <span class="scol-num">${count}</span>
    `;
    btn.addEventListener('click', () => {
      activeCol = c.id;
      applyCollectionTheme(c.id);
      renderSidebar();
      renderList();
    });

    // Drop target for drag-to-move
    if (c.id !== 'col_all') {
      btn.addEventListener('dragover', (e) => {
        e.preventDefault();
        btn.classList.add('drop-target');
      });
      btn.addEventListener('dragleave', () => {
        btn.classList.remove('drop-target');
      });
      btn.addEventListener('drop', async (e) => {
        e.preventDefault();
        btn.classList.remove('drop-target');
        const bmId = e.dataTransfer.getData('text/plain');
        const bm = data.bookmarks.find(b => b.id === bmId);
        if (bm && bm.collectionId !== c.id) {
          bm.collectionId = c.id;
          bm.updatedAt = Date.now();
          await save();
          render();
        }
      });
    }

    // Delete button for custom (non-system, non-default) collections
    if (!c.system && c.id !== 'col_all' && c.id !== 'col_unsorted') {
      const del = document.createElement('button');
      del.className = 'scol-del';
      del.title = 'Delete collection';
      del.textContent = '×';
      del.addEventListener('click', async (e) => {
        e.stopPropagation();
        // Move bookmarks in this collection to unsorted
        data.bookmarks.forEach(bm => {
          if (bm.collectionId === c.id) {
            bm.collectionId = 'col_unsorted';
            bm.updatedAt = Date.now();
          }
        });
        data.collections = data.collections.filter(col => col.id !== c.id);
        if (activeCol === c.id) activeCol = 'col_all';
        await save();
        render();
      });
      btn.appendChild(del);
    }

    el.appendChild(btn);
  });

  // "+ New Collection" button
  const newBtn = document.createElement('button');
  newBtn.className = 'scol-new-btn';
  newBtn.innerHTML = `<span class="scol-new-plus">+</span> New`;
  newBtn.addEventListener('click', () => openCreateCollectionModal());
  el.appendChild(newBtn);
}

function openCreateCollectionModal() {
  const overlay = document.getElementById('colCreateOverlay');
  const nameInput = document.getElementById('colCreateName');
  overlay.classList.remove('hidden');
  nameInput.value = '';
  nameInput.focus();

  // Populate emoji grid
  const emojis = ['📁','🏠','✨','🎯','📝','🔬','🎨','🎵','💼','🏋️','🍕','✈️','📷','🔖','💡','🌟','🛠️','📊','🎓','🧪'];
  const emojiGrid = document.getElementById('colEmojiGrid');
  emojiGrid.innerHTML = '';
  let selectedEmoji = emojis[0];
  emojis.forEach((em, i) => {
    const btn = document.createElement('button');
    btn.className = 'col-emoji-opt' + (i === 0 ? ' selected' : '');
    btn.textContent = em;
    btn.addEventListener('click', () => {
      selectedEmoji = em;
      emojiGrid.querySelectorAll('.col-emoji-opt').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
    });
    emojiGrid.appendChild(btn);
  });

  // Populate color grid — soft pastel tones for dark bg
  const colors = ['#c4b5fd','#fdba74','#86efac','#93c5fd','#f9a8d4','#fde68a','#fca5a5','#a5f3fc'];
  const colorGrid = document.getElementById('colColorGrid');
  colorGrid.innerHTML = '';
  let selectedColor = colors[0];
  colors.forEach((col, i) => {
    const swatch = document.createElement('button');
    swatch.className = 'col-color-opt' + (i === 0 ? ' selected' : '');
    swatch.style.background = col;
    swatch.addEventListener('click', () => {
      selectedColor = col;
      colorGrid.querySelectorAll('.col-color-opt').forEach(b => b.classList.remove('selected'));
      swatch.classList.add('selected');
    });
    colorGrid.appendChild(swatch);
  });

  // Wire up cancel
  const cancelBtn = document.getElementById('colCreateCancel');
  const newCancel = cancelBtn.cloneNode(true);
  cancelBtn.parentNode.replaceChild(newCancel, cancelBtn);
  newCancel.addEventListener('click', () => overlay.classList.add('hidden'));

  // Wire up create
  const submitBtn = document.getElementById('colCreateSubmit');
  const newSubmit = submitBtn.cloneNode(true);
  submitBtn.parentNode.replaceChild(newSubmit, submitBtn);
  newSubmit.addEventListener('click', async () => {
    const name = nameInput.value.trim();
    if (!name) { nameInput.focus(); return; }

    const newCol = {
      id: 'col_' + Date.now(),
      name,
      emoji: selectedEmoji,
      color: selectedColor,
      icon: null,
      system: false,
      rules: null
    };

    // Insert before last position (before Reference, the last default)
    const insertIdx = Math.max(data.collections.length - 1, 1);
    data.collections.splice(insertIdx, 0, newCol);

    await save();
    activeCol = newCol.id;
    overlay.classList.add('hidden');
    render();
  });

  // Close on overlay background click
  overlay.onclick = (e) => {
    if (e.target === overlay) overlay.classList.add('hidden');
  };
}

function getSmartCollectionBookmarks(col) {
  if (!col.rules) return [];
  return data.bookmarks.filter(bm => {
    let match = true;
    if (col.rules.tags?.length) {
      match = match && col.rules.tags.some(t => (bm.tags || []).includes(t));
    }
    if (col.rules.domains?.length) {
      match = match && col.rules.domains.some(d => (bm.hostname || '').includes(d));
    }
    if (col.rules.dateRange) {
      const now = Date.now();
      const ranges = { 'last7d': 7, 'last30d': 30, 'last90d': 90 };
      const days = ranges[col.rules.dateRange];
      if (days) {
        match = match && (now - bm.createdAt) < days * 24 * 60 * 60 * 1000;
      }
    }
    return match;
  });
}

function renderList() {
  const col = data.collections.find(c => c.id === activeCol);
  document.getElementById('spTitle').textContent = col ? col.name : 'All Bookmarks';

  let bms = [...data.bookmarks];

  // Filter by collection
  if (activeCol !== 'col_all') {
    const activeCollection = data.collections.find(c => c.id === activeCol);
    if (activeCollection?.rules) {
      bms = getSmartCollectionBookmarks(activeCollection);
    } else {
      bms = bms.filter(b => b.collectionId === activeCol);
    }
  }

  // Search
  if (query) {
    const words = query.split(/\s+/);
    bms = bms.filter(b => {
      const haystack = `${b.title} ${b.url} ${(b.tags || []).join(' ')} ${b.notes || ''}`.toLowerCase();
      return words.every(w => haystack.includes(w));
    });
  }

  // Sort
  if (sortBy === 'frequent') {
    bms.sort((a, b) => (b.clickCount || 0) - (a.clickCount || 0));
  } else if (sortBy === 'forgotten') {
    const thirtyDays = 30 * 24 * 60 * 60 * 1000;
    bms = bms.filter(b => (Date.now() - (b.lastClickedAt || b.createdAt)) > thirtyDays);
  } else if (sortBy === 'alpha') {
    bms.sort((a, b) => a.title.localeCompare(b.title));
  }

  document.getElementById('spResultCount').textContent = bms.length + ' bookmark' + (bms.length !== 1 ? 's' : '');

  const list = document.getElementById('spList');
  list.innerHTML = '';

  list.classList.toggle('grid-view', viewMode === 'grid');

  if (bms.length === 0) {
    const pixelFaces = ['(o_o)', '(^_^)', '(>_<)', '(?_?)', '(~_~)'];
    const randomFace = pixelFaces[Math.floor(Math.random() * pixelFaces.length)];
    list.innerHTML = `
      <div class="sp-empty">
        <div class="sp-empty-icon px-char">${randomFace}</div>
        <div class="sp-empty-title">${query ? 'No results' : 'Empty collection'}</div>
        <div class="sp-empty-desc">${query ? 'Try different keywords.' : 'Save bookmarks to this collection.'}</div>
      </div>
    `;
    return;
  }

  bms.forEach((bm, i) => {
    const card = document.createElement('div');
    card.dataset.bmId = bm.id;

    if (viewMode === 'grid') {
      card.className = 'sp-card sp-tile';
      const hn = hostname(bm.url);
      const letter = esc(hn.charAt(0).toUpperCase() || '?');
      const favHtml = bm.favicon
        ? `<img src="${bm.favicon}" class="sp-fav-img" data-letter="${letter}">`
        : `<span class="letter">${letter}</span>`;

      // Collection color stripe
      const bmCol = data.collections.find(c => c.id === bm.collectionId);
      if (bmCol?.color) card.style.borderTopColor = bmCol.color;

      card.innerHTML = `
        ${bulkMode ? `<input type="checkbox" class="sp-card-check" ${selectedIds.has(bm.id) ? 'checked' : ''}>` : ''}
        <div class="sp-tile-fav">${favHtml}</div>
        <div class="sp-tile-title">${esc(bm.title)}</div>
      `;

      card.addEventListener('click', (e) => {
        if (bulkMode) {
          e.preventDefault();
          toggleBulkSelect(bm.id, card);
          return;
        }
        if (e.target.closest('.sp-card-check')) return;
        chrome.runtime.sendMessage({ action: 'trackClick', bookmarkId: bm.id });
        window.open(bm.url, '_blank');
      });
    } else {
      // Standard list card
      card.className = 'sp-card' + (bulkMode && selectedIds.has(bm.id) ? ' selected' : '');
      card.draggable = !bulkMode;

      const bmCol = data.collections.find(c => c.id === bm.collectionId);
      if (bmCol?.color) card.style.borderLeftColor = bmCol.color;

      const hn = hostname(bm.url);
      const letter = esc(hn.charAt(0).toUpperCase() || '?');
      const favHtml = bm.favicon
        ? `<img src="${bm.favicon}" class="sp-fav-img" data-letter="${letter}">`
        : `<span class="letter">${letter}</span>`;

      const tagsHtml = (bm.tags || []).map(t => `<span class="sp-tag">${esc(t)}</span>`).join('');
      const noteHtml = bm.notes ? `<div class="sp-card-note">${esc(bm.notes)}</div>` : '';
      const freqHtml = (bm.clickCount || 0) > 0 ? `<span class="sp-card-freq">${bm.clickCount}x</span>` : '';
      const reminderActive = bm.reminder && !bm.reminder.notified ? ' style="color:var(--amber)"' : '';

      card.innerHTML = `
        ${bulkMode ? `<input type="checkbox" class="sp-card-check" ${selectedIds.has(bm.id) ? 'checked' : ''}>` : '<span class="sp-grip">⠿</span>'}
        <div class="sp-card-fav">${favHtml}</div>
        <div class="sp-card-body">
          <div class="sp-card-title">${esc(bm.title)}</div>
          <div class="sp-card-url">${esc(hn)}</div>
          ${noteHtml}
          ${tagsHtml ? `<div class="sp-card-tags">${tagsHtml}</div>` : ''}
        </div>
        <div class="sp-card-meta">
          ${freqHtml}
          <span class="sp-card-time">${timeAgo(bm.createdAt)}</span>
        </div>
        ${!bulkMode ? `
        <div class="sp-card-actions">
          <button class="sp-card-act reminder" title="Set reminder"${reminderActive}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"/><path d="M13.73 21a2 2 0 0 1-3.46 0"/></svg>
          </button>
          <button class="sp-card-act del" title="Delete">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
          </button>
        </div>
        ` : ''}
      `;

      if (bulkMode) {
        card.addEventListener('click', (e) => {
          e.preventDefault();
          toggleBulkSelect(bm.id, card);
        });
      } else {
        // Click to open URL
        card.addEventListener('click', (e) => {
          if (e.target.closest('.sp-card-act') || e.target.closest('.sp-grip')) return;
          chrome.runtime.sendMessage({ action: 'trackClick', bookmarkId: bm.id });
          window.open(bm.url, '_blank');
        });

        // Reminder
        card.querySelector('.reminder').addEventListener('click', (e) => {
          e.stopPropagation();
          showReminderDropdown(e.target.closest('.sp-card-act'), bm);
        });

        // Drag to move between collections + reorder within list
        card.addEventListener('dragstart', (e) => {
          e.dataTransfer.setData('text/plain', bm.id);
          e.dataTransfer.effectAllowed = 'move';
          card.classList.add('dragging');
        });
        card.addEventListener('dragend', () => {
          card.classList.remove('dragging');
          document.querySelectorAll('.scol-btn').forEach(b => b.classList.remove('drop-target'));
          document.querySelectorAll('.sp-card').forEach(c => {
            c.classList.remove('drop-above', 'drop-below');
          });
        });

        // Reorder: dragover on cards
        card.addEventListener('dragover', (e) => {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'move';
          const rect = card.getBoundingClientRect();
          const midY = rect.top + rect.height / 2;
          card.classList.remove('drop-above', 'drop-below');
          if (e.clientY < midY) {
            card.classList.add('drop-above');
          } else {
            card.classList.add('drop-below');
          }
        });
        card.addEventListener('dragleave', () => {
          card.classList.remove('drop-above', 'drop-below');
        });
        card.addEventListener('drop', async (e) => {
          e.preventDefault();
          card.classList.remove('drop-above', 'drop-below');
          const draggedId = e.dataTransfer.getData('text/plain');
          if (draggedId === bm.id) return;

          const draggedIdx = data.bookmarks.findIndex(b => b.id === draggedId);
          if (draggedIdx === -1) return;

          const [dragged] = data.bookmarks.splice(draggedIdx, 1);
          if (dragged.collectionId !== bm.collectionId && activeCol !== 'col_all') {
            dragged.collectionId = bm.collectionId;
          }
          dragged.updatedAt = Date.now();

          const targetIdx = data.bookmarks.findIndex(b => b.id === bm.id);
          const rect = card.getBoundingClientRect();
          const insertAfter = e.clientY >= rect.top + rect.height / 2;
          data.bookmarks.splice(insertAfter ? targetIdx + 1 : targetIdx, 0, dragged);

          await save();
          render();
        });

        // Delete with undo
        card.querySelector('.del').addEventListener('click', async (e) => {
          e.stopPropagation();
          if (bm.chromeId) chrome.runtime.sendMessage({ action: 'deleteBookmark', chromeId: bm.chromeId });
          deleteBookmarkWithUndo(bm, card);
        });
      }
    }

    // Load screenshot thumbnail (list view only)
    if (viewMode === 'list' && !bulkMode && bm.hasScreenshot && window.StashDB) {
      window.StashDB.getScreenshot(bm.id).then(dataUrl => {
        if (dataUrl) {
          const thumbDiv = document.createElement('div');
          thumbDiv.className = 'sp-card-thumb';
          thumbDiv.innerHTML = `<img src="${dataUrl}" alt="">`;
          card.insertBefore(thumbDiv, card.querySelector('.sp-card-fav'));
          card.querySelector('.sp-card-fav').style.display = 'none';
        }
      }).catch(() => {});
    }

    // Stagger animation delay (cap at 15 to avoid long waits on big lists)
    card.style.animationDelay = `${Math.min(i, 15) * 25}ms`;

    list.appendChild(card);

    if (window.StashSprings && viewMode === 'list' && newlyAddedIds.has(bm.id)) {
      newlyAddedIds.delete(bm.id);
      card.style.opacity = '0';
      card.style.transform = 'translateX(-20px)';
      requestAnimationFrame(() => {
        card.style.opacity = '1';
        window.StashSprings.springAnimate(card, { fromX: -20, fromY: 0, toX: 0, toY: 0, stiffness: 0.12, damping: 0.7 }).then(() => {
          card.style.transform = '';
        });
      });
    }
  });
}

function toggleBulkSelect(bmId, card) {
  if (selectedIds.has(bmId)) {
    selectedIds.delete(bmId);
    card.classList.remove('selected');
    const cb = card.querySelector('.sp-card-check');
    if (cb) cb.checked = false;
  } else {
    selectedIds.add(bmId);
    card.classList.add('selected');
    const cb = card.querySelector('.sp-card-check');
    if (cb) cb.checked = true;
  }
  updateBulkCount();
}

function showReminderDropdown(anchorEl, bm) {
  document.querySelectorAll('.reminder-dropdown').forEach(d => d.remove());

  const dropdown = document.createElement('div');
  dropdown.className = 'reminder-dropdown';

  const options = [
    { label: 'In 1 hour', ms: 60 * 60 * 1000 },
    { label: 'Tomorrow', ms: 24 * 60 * 60 * 1000 },
    { label: 'In 3 days', ms: 3 * 24 * 60 * 60 * 1000 },
    { label: 'In 1 week', ms: 7 * 24 * 60 * 60 * 1000 },
  ];

  if (bm.reminder && !bm.reminder.notified) {
    const cancelBtn = document.createElement('button');
    cancelBtn.className = 'reminder-option';
    cancelBtn.textContent = 'Cancel reminder';
    cancelBtn.style.color = 'var(--red)';
    cancelBtn.addEventListener('click', async (e) => {
      e.stopPropagation();
      bm.reminder = null;
      chrome.runtime.sendMessage({ action: 'cancelReminder', bookmarkId: bm.id });
      await save();
      dropdown.remove();
      render();
    });
    dropdown.appendChild(cancelBtn);
  }

  options.forEach(opt => {
    const btn = document.createElement('button');
    btn.className = 'reminder-option';
    btn.textContent = opt.label;
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      const date = Date.now() + opt.ms;
      bm.reminder = { date, notified: false };
      bm.updatedAt = Date.now();
      chrome.runtime.sendMessage({ action: 'setReminder', bookmarkId: bm.id, date, title: bm.title });
      await save();
      dropdown.remove();
      render();
    });
    dropdown.appendChild(btn);
  });

  anchorEl.parentElement.style.position = 'relative';
  anchorEl.parentElement.appendChild(dropdown);

  const closeHandler = (e) => {
    if (!dropdown.contains(e.target)) {
      dropdown.remove();
      document.removeEventListener('click', closeHandler);
    }
  };
  setTimeout(() => document.addEventListener('click', closeHandler), 0);
}

// ===== Command Palette =====
function initCommandPalette() {
  const palette = new CommandPalette({
    onOpen: (bm) => {
      chrome.runtime.sendMessage({ action: 'trackClick', bookmarkId: bm.id });
      window.open(bm.url, '_blank');
    },
    onDelete: async (bm) => {
      data.bookmarks = data.bookmarks.filter(b => b.id !== bm.id);
      await save();
      render();
    },
    onCopyUrl: () => {}
  });
  palette.setData(data.bookmarks, data.collections);
  window._cmdPalette = palette;
}

// ===== Keyboard Nav =====
function initKeyboardNav() {
  const kbnav = new KeyboardNav('.main-list', '.sp-card', {
    onOpen: (el) => {
      const bmId = el.dataset.bmId;
      const bm = data.bookmarks.find(b => b.id === bmId);
      if (bm) {
        chrome.runtime.sendMessage({ action: 'trackClick', bookmarkId: bm.id });
        window.open(bm.url, '_blank');
      }
    },
    onDelete: async (el) => {
      const bmId = el.dataset.bmId;
      data.bookmarks = data.bookmarks.filter(b => b.id !== bmId);
      await save();
      render();
    },
    onSearch: () => {
      document.getElementById('spSearch').focus();
    },
    onCommandPalette: () => {
      if (window._cmdPalette) window._cmdPalette.toggle();
    }
  });
  kbnav.attach();
}

// ===== Util =====
function hostname(url) {
  try { return new URL(url).hostname.replace('www.', ''); } catch { return url; }
}

function timeAgo(ts) {
  const s = Math.floor((Date.now() - ts) / 1000);
  if (s < 60) return 'now';
  const m = Math.floor(s / 60);
  if (m < 60) return m + 'm';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h';
  const d = Math.floor(h / 24);
  if (d < 30) return d + 'd';
  return Math.floor(d / 30) + 'mo';
}

function esc(s) {
  const d = document.createElement('div');
  d.textContent = s || '';
  return d.innerHTML;
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
