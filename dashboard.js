// Stash v3 — Bento Box Dashboard (New Tab Override)

let data = null;
let activeFilter = 'col_all';
let stashSync = null;

document.addEventListener('DOMContentLoaded', async () => {
  data = await load();
  updateClock();
  setInterval(updateClock, 30000);

  renderRediscover();
  renderFilters();
  renderBentoGrid();
  renderHeatmap();
  renderStats();
  bind();
  initCommandPalette();
  initKeyboardNav();
  initSync();
});

// Sync with other views
chrome.storage.onChanged.addListener(changes => {
  if (changes.stash_data) {
    data = changes.stash_data.newValue;
    ensureV3Fields();
    renderFilters();
    renderBentoGrid();
    renderHeatmap();
    renderStats();
    if (window._cmdPalette) window._cmdPalette.setData(data.bookmarks, data.collections);
  }
});

function load() {
  return new Promise(r => {
    chrome.storage.local.get(['stash_data'], res => {
      const d = res.stash_data || {
        collections: [
          { id: 'col_all', name: 'All Bookmarks', icon: 'layers', color: '#8B8B8E', system: true },
          { id: 'col_unsorted', name: 'Unsorted', icon: 'inbox', color: '#8B8B8E', system: true },
        ],
        bookmarks: [],
        settings: { totalSaved: 0, hasImported: false, heatmapData: {}, syncEnabled: false,
                    dailyRediscoverId: null, dailyRediscoverDate: null, lastSyncAt: null }
      };
      ensureV3FieldsOn(d);
      r(d);
    });
  });
}

function ensureV3FieldsOn(d) {
  for (const bm of d.bookmarks) {
    if (bm.clickCount === undefined) bm.clickCount = 0;
    if (bm.lastClickedAt === undefined) bm.lastClickedAt = null;
    if (bm.hasScreenshot === undefined) bm.hasScreenshot = false;
    if (bm.summary === undefined) bm.summary = '';
    if (bm.reminder === undefined) bm.reminder = null;
    if (bm.updatedAt === undefined) bm.updatedAt = bm.createdAt;
  }
  for (const col of d.collections) {
    if (col.rules === undefined) col.rules = null;
  }
  if (!d.settings.heatmapData) d.settings.heatmapData = {};
}

function ensureV3Fields() { ensureV3FieldsOn(data); }

function save() {
  return new Promise(r => chrome.storage.local.set({ stash_data: data }, r));
}

// ===== Clock =====
function updateClock() {
  const now = new Date();
  const h = now.getHours();
  const m = now.getMinutes().toString().padStart(2, '0');
  const period = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 || 12;
  document.getElementById('dashClock').textContent = `${h12}:${m} ${period}`;
}

// ===== Rediscover =====
function renderRediscover() {
  const section = document.getElementById('rediscoverSection');
  const today = new Date().toISOString().slice(0, 10);

  // Only show bookmarks saved 7+ days ago
  const sevenDaysAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const candidates = data.bookmarks.filter(b => b.createdAt < sevenDaysAgo);

  if (candidates.length === 0) {
    section.classList.add('hidden');
    return;
  }

  let bm;
  if (data.settings.dailyRediscoverDate === today && data.settings.dailyRediscoverId) {
    bm = data.bookmarks.find(b => b.id === data.settings.dailyRediscoverId);
  }

  if (!bm) {
    bm = candidates[Math.floor(Math.random() * candidates.length)];
    data.settings.dailyRediscoverId = bm.id;
    data.settings.dailyRediscoverDate = today;
    save();
  }

  section.classList.remove('hidden');

  const card = document.getElementById('rediscoverCard');
  card.href = bm.url;

  const hn = hostname(bm.url);
  const favEl = document.getElementById('rediscoverFav');
  if (bm.favicon) {
    favEl.innerHTML = `<img src="${bm.favicon}" onerror="this.parentElement.innerHTML='<span class=letter>${esc(hn.charAt(0).toUpperCase())}</span>'">`;
  } else {
    favEl.innerHTML = `<span class="letter">${esc(hn.charAt(0).toUpperCase() || '?')}</span>`;
  }

  document.getElementById('rediscoverTitle').textContent = bm.title;
  document.getElementById('rediscoverUrl').textContent = hn;

  // Track click
  card.addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'trackClick', bookmarkId: bm.id });
  });
}

// ===== Filters =====
function renderFilters() {
  const container = document.getElementById('dashFilters');
  container.innerHTML = '';

  data.collections.forEach(c => {
    const count = c.id === 'col_all'
      ? data.bookmarks.length
      : c.rules
        ? getSmartBookmarks(c).length
        : data.bookmarks.filter(b => b.collectionId === c.id).length;

    const btn = document.createElement('button');
    btn.className = 'dash-filter' + (activeFilter === c.id ? ' active' : '');
    btn.textContent = `${c.name} (${count})`;
    btn.addEventListener('click', () => {
      activeFilter = c.id;
      renderFilters();
      renderBentoGrid();
    });
    container.appendChild(btn);
  });
}

function getSmartBookmarks(col) {
  if (!col.rules) return [];
  return data.bookmarks.filter(bm => {
    let match = true;
    if (col.rules.tags?.length) match = match && col.rules.tags.some(t => (bm.tags || []).includes(t));
    if (col.rules.domains?.length) match = match && col.rules.domains.some(d => (bm.hostname || '').includes(d));
    if (col.rules.dateRange) {
      const ranges = { 'last7d': 7, 'last30d': 30, 'last90d': 90 };
      const days = ranges[col.rules.dateRange];
      if (days) match = match && (Date.now() - bm.createdAt) < days * 24 * 60 * 60 * 1000;
    }
    return match;
  });
}

// ===== Bento Grid =====
function renderBentoGrid() {
  const grid = document.getElementById('bentoGrid');
  grid.innerHTML = '';

  let bms = [...data.bookmarks];

  if (activeFilter !== 'col_all') {
    const col = data.collections.find(c => c.id === activeFilter);
    if (col?.rules) {
      bms = getSmartBookmarks(col);
    } else {
      bms = bms.filter(b => b.collectionId === activeFilter);
    }
  }

  // Sort: most clicked first, then by date
  bms.sort((a, b) => {
    const aScore = (a.clickCount || 0);
    const bScore = (b.clickCount || 0);
    if (bScore !== aScore) return bScore - aScore;
    return b.createdAt - a.createdAt;
  });

  if (bms.length === 0) {
    grid.innerHTML = `
      <div class="bento-empty">
        <div class="bento-empty-title">No bookmarks yet</div>
        <div class="bento-empty-desc">Save pages using the Stash extension icon to see them here.</div>
      </div>
    `;
    return;
  }

  bms.forEach(bm => {
    const card = document.createElement('a');
    card.href = bm.url;
    card.target = '_blank';
    card.dataset.bmId = bm.id;
    card.draggable = true;

    // Size based on click count
    let sizeClass = '';
    if ((bm.clickCount || 0) > 10) sizeClass = 'size-large';
    else if ((bm.clickCount || 0) > 3) sizeClass = 'size-tall';

    card.className = `bento-card ${sizeClass}`;

    const hn = hostname(bm.url);
    const favHtml = bm.favicon
      ? `<img src="${bm.favicon}" onerror="this.parentElement.innerHTML='<span class=letter>${esc(hn.charAt(0).toUpperCase())}</span>'">`
      : `<span class="letter">${esc(hn.charAt(0).toUpperCase() || '?')}</span>`;

    const tagsHtml = (bm.tags || []).slice(0, 3).map(t => `<span class="bento-tag">${esc(t)}</span>`).join('');
    const freqText = (bm.clickCount || 0) > 0 ? `<span class="bento-stat">${bm.clickCount} visits</span>` : '';
    const timeText = `<span class="bento-stat">${timeAgo(bm.createdAt)}</span>`;
    const summaryText = bm.summary || bm.notes || '';

    card.innerHTML = `
      <div class="bento-screenshot" id="screenshot-${bm.id}"></div>
      <div class="bento-gradient"></div>
      <div class="bento-content">
        <div class="bento-fav">${favHtml}</div>
        <div class="bento-title">${esc(bm.title)}</div>
        <div class="bento-url">${esc(hn)}</div>
        ${tagsHtml ? `<div class="bento-tags">${tagsHtml}</div>` : ''}
        <div class="bento-stats">
          ${freqText}
          ${timeText}
        </div>
      </div>
      ${summaryText ? `<div class="bento-hover-overlay"><div class="bento-hover-summary">${esc(summaryText)}</div></div>` : ''}
    `;

    // Click tracking
    card.addEventListener('click', () => {
      chrome.runtime.sendMessage({ action: 'trackClick', bookmarkId: bm.id });
    });

    // Drag and drop
    card.addEventListener('dragstart', (e) => {
      e.dataTransfer.setData('text/plain', bm.id);
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => {
      card.classList.remove('dragging');
      document.querySelectorAll('.drop-target').forEach(el => el.classList.remove('drop-target'));
    });
    card.addEventListener('dragover', (e) => {
      e.preventDefault();
      card.classList.add('drop-target');
    });
    card.addEventListener('dragleave', () => {
      card.classList.remove('drop-target');
    });
    card.addEventListener('drop', async (e) => {
      e.preventDefault();
      card.classList.remove('drop-target');
      const draggedId = e.dataTransfer.getData('text/plain');
      const draggedBm = data.bookmarks.find(b => b.id === draggedId);
      if (draggedBm && draggedBm.id !== bm.id) {
        // Move dragged bookmark to same collection as drop target
        draggedBm.collectionId = bm.collectionId;
        draggedBm.updatedAt = Date.now();
        await save();
        renderBentoGrid();
      }
    });

    // Load screenshot
    if (bm.hasScreenshot && window.StashDB) {
      window.StashDB.getScreenshot(bm.id).then(dataUrl => {
        if (dataUrl) {
          const screenshotEl = document.getElementById(`screenshot-${bm.id}`);
          if (screenshotEl) {
            screenshotEl.innerHTML = `<img src="${dataUrl}" alt="">`;
          }
        }
      }).catch(() => {});
    }

    grid.appendChild(card);
  });
}

// ===== Heatmap =====
function renderHeatmap() {
  const grid = document.getElementById('heatmapGrid');
  grid.innerHTML = '';

  const heatmapData = data.settings.heatmapData || {};
  const today = new Date();

  // Generate 52 weeks × 7 days
  for (let week = 51; week >= 0; week--) {
    for (let day = 0; day < 7; day++) {
      const d = new Date(today);
      d.setDate(d.getDate() - (week * 7 + (6 - day)));
      const key = d.toISOString().slice(0, 10);
      const count = heatmapData[key] || 0;

      const cell = document.createElement('div');
      cell.className = 'heatmap-cell';
      if (count >= 10) cell.classList.add('l5');
      else if (count >= 7) cell.classList.add('l4');
      else if (count >= 4) cell.classList.add('l3');
      else if (count >= 2) cell.classList.add('l2');
      else if (count >= 1) cell.classList.add('l1');

      cell.title = `${key}: ${count} saves`;
      grid.appendChild(cell);
    }
  }
}

// ===== Stats =====
function renderStats() {
  const total = data.bookmarks.length;
  const collections = data.collections.filter(c => !c.system).length;
  document.getElementById('dashStats').textContent = `${total} bookmarks in ${collections} collections`;
}

// ===== Sync =====
async function initSync() {
  const toggle = document.getElementById('syncToggle');
  toggle.checked = data.settings.syncEnabled || false;

  toggle.addEventListener('change', async () => {
    data.settings.syncEnabled = toggle.checked;
    await save();

    if (toggle.checked) {
      await runSync();
    }
  });

  // Run sync on load if enabled
  if (data.settings.syncEnabled) {
    await runSync();
  }
}

async function runSync() {
  const statusEl = document.getElementById('syncStatus');
  statusEl.textContent = 'Syncing...';

  try {
    stashSync = new StashSync();
    await stashSync.init();

    if (!stashSync.enabled) {
      statusEl.textContent = 'Sync unavailable';
      return;
    }

    // Import any bookmarks from Chrome that we don't have
    const imported = await stashSync.importFromChrome(data.bookmarks);
    if (imported.length > 0) {
      data.bookmarks = [...imported, ...data.bookmarks];
      data.settings.totalSaved = data.bookmarks.length;
    }

    // Mirror all our bookmarks to Chrome
    for (const bm of data.bookmarks) {
      await stashSync.mirrorBookmark(bm);
    }

    // Sync metadata
    await stashSync.syncMetadata(data.bookmarks);

    data.settings.lastSyncAt = Date.now();
    await save();

    statusEl.textContent = `Synced ${timeAgo(Date.now())}`;

    if (imported.length > 0) {
      renderBentoGrid();
      renderFilters();
      renderStats();
    }
  } catch (e) {
    console.warn('Sync error:', e);
    statusEl.textContent = 'Sync error';
  }
}

// ===== Bind =====
function bind() {
  document.getElementById('searchTrigger').addEventListener('click', () => {
    if (window._cmdPalette) window._cmdPalette.show();
  });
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
      if (bm.hasScreenshot && window.StashDB) {
        try { await window.StashDB.deleteScreenshot(bm.id); } catch {}
      }
      await save();
      renderBentoGrid();
      renderFilters();
      renderStats();
    },
    onCopyUrl: () => {}
  });
  palette.setData(data.bookmarks, data.collections);
  window._cmdPalette = palette;
}

// ===== Keyboard Nav =====
function initKeyboardNav() {
  const kbnav = new KeyboardNav('.bento-grid', '.bento-card', {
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
      const bm = data.bookmarks.find(b => b.id === bmId);
      if (bm) {
        data.bookmarks = data.bookmarks.filter(b => b.id !== bmId);
        if (bm.hasScreenshot && window.StashDB) {
          try { await window.StashDB.deleteScreenshot(bm.id); } catch {}
        }
        await save();
        renderBentoGrid();
        renderFilters();
        renderStats();
      }
    },
    onSearch: () => {
      if (window._cmdPalette) window._cmdPalette.show();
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
  if (m < 60) return m + 'm ago';
  const h = Math.floor(m / 60);
  if (h < 24) return h + 'h ago';
  const d = Math.floor(h / 24);
  if (d < 30) return d + 'd ago';
  return Math.floor(d / 30) + 'mo ago';
}

function esc(s) {
  const d = document.createElement('div');
  d.textContent = s || '';
  return d.innerHTML;
}
