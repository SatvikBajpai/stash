// Stash — Popup Controller

const TAG_COLORS = [
  'tag-color-1', 'tag-color-2', 'tag-color-3', 'tag-color-4',
  'tag-color-5', 'tag-color-6', 'tag-color-7', 'tag-color-8'
];

const DOMAIN_TAG_MAP = {
  'github.com': ['dev', 'code'],
  'stackoverflow.com': ['dev', 'help'],
  'youtube.com': ['video', 'media'],
  'twitter.com': ['social'],
  'x.com': ['social'],
  'reddit.com': ['social', 'forum'],
  'medium.com': ['article', 'reading'],
  'dev.to': ['dev', 'article'],
  'figma.com': ['design'],
  'dribbble.com': ['design', 'inspo'],
  'behance.net': ['design', 'inspo'],
  'amazon.com': ['shopping'],
  'wikipedia.org': ['reference'],
  'docs.google.com': ['docs', 'work'],
  'notion.so': ['docs', 'work'],
  'linkedin.com': ['social', 'work'],
  'arxiv.org': ['research', 'paper'],
  'news.ycombinator.com': ['dev', 'news'],
};

let stashData = null;
let currentTab = null;
let selectedCollection = 'col_default';
let currentTags = [];

// ===== Init =====

document.addEventListener('DOMContentLoaded', async () => {
  await loadData();
  await loadCurrentTab();
  renderCollectionChips();
  renderRecentBookmarks();
  updateStreakUI();
  setupEventListeners();
  checkDuplicate();
  generateTagSuggestions();
});

async function loadData() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['stash_data'], (result) => {
      stashData = result.stash_data || {
        bookmarks: [],
        collections: [
          { id: 'col_default', name: 'Unsorted', emoji: '📥', color: '#F5A623' },
          { id: 'col_reading', name: 'Read Later', emoji: '📖', color: '#8B5CF6' },
          { id: 'col_inspo', name: 'Inspiration', emoji: '✨', color: '#EC4899' },
          { id: 'col_work', name: 'Work', emoji: '💼', color: '#3B82F6' },
        ],
        tags: [],
        settings: { theme: 'dark', saveStreak: 0, lastSaveDate: null, totalSaved: 0 }
      };
      resolve();
    });
  });
}

async function saveData() {
  return new Promise((resolve) => {
    chrome.storage.local.set({ stash_data: stashData }, resolve);
  });
}

async function loadCurrentTab() {
  return new Promise((resolve) => {
    chrome.runtime.sendMessage({ action: 'getCurrentTab' }, (response) => {
      if (response) {
        currentTab = response;
        document.getElementById('pageTitle').textContent = response.title || 'Untitled';
        document.getElementById('pageUrl').textContent = response.url || '';

        const faviconEl = document.getElementById('pageFavicon');
        if (response.favIconUrl) {
          faviconEl.innerHTML = `<img src="${response.favIconUrl}" alt="">`;
        } else if (response.url) {
          try {
            const domain = new URL(response.url).hostname;
            faviconEl.innerHTML = `<img src="https://www.google.com/s2/favicons?domain=${domain}&sz=64" alt="">`;
          } catch {
            faviconEl.innerHTML = '<span class="placeholder-icon">🌐</span>';
          }
        }
      }
      resolve();
    });
  });
}

// ===== Event Listeners =====

function setupEventListeners() {
  // Save button
  document.getElementById('saveBtn').addEventListener('click', saveBookmark);

  // Tags input
  const tagsInput = document.getElementById('tagsInput');
  tagsInput.addEventListener('keydown', handleTagInput);
  document.getElementById('tagsWrapper').addEventListener('click', () => tagsInput.focus());

  // Navigation
  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.addEventListener('click', () => switchView(btn.dataset.view));
  });

  // Search
  document.getElementById('searchInput').addEventListener('input', debounce(handleSearch, 200));

  // Settings buttons
  document.getElementById('btnImport').addEventListener('click', importChromeBookmarks);
  document.getElementById('btnExport').addEventListener('click', exportBookmarks);
  document.getElementById('btnAddCollection').addEventListener('click', addNewCollection);
  document.getElementById('btnSidePanel').addEventListener('click', openSidePanel);
  document.getElementById('btnSettings').addEventListener('click', () => switchView('viewSettings'));
  document.getElementById('viewAllBtn').addEventListener('click', () => switchView('viewSearch'));
}

// ===== Views =====

function switchView(viewId) {
  document.querySelectorAll('.view').forEach(v => v.classList.remove('active'));
  document.getElementById(viewId).classList.add('active');

  document.querySelectorAll('.nav-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.view === viewId);
  });

  if (viewId === 'viewSearch') {
    setTimeout(() => document.getElementById('searchInput').focus(), 100);
  }
  if (viewId === 'viewSettings') {
    renderSettingsCollections();
  }
}

// ===== Collections =====

function renderCollectionChips() {
  const container = document.getElementById('collectionChips');
  container.innerHTML = '';
  stashData.collections.forEach(col => {
    const chip = document.createElement('button');
    chip.className = `collection-chip ${col.id === selectedCollection ? 'active' : ''}`;
    chip.innerHTML = `<span class="chip-emoji">${col.emoji}</span> ${col.name}`;
    chip.addEventListener('click', () => {
      selectedCollection = col.id;
      renderCollectionChips();
    });
    container.appendChild(chip);
  });
}

// ===== Tags =====

function handleTagInput(e) {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    const value = e.target.value.trim().replace(',', '');
    if (value && !currentTags.includes(value)) {
      currentTags.push(value);
      renderTags();
      // Add to global tags
      if (!stashData.tags.includes(value)) {
        stashData.tags.push(value);
      }
    }
    e.target.value = '';
  } else if (e.key === 'Backspace' && !e.target.value && currentTags.length > 0) {
    currentTags.pop();
    renderTags();
  }
}

function renderTags() {
  const wrapper = document.getElementById('tagsWrapper');
  const input = document.getElementById('tagsInput');
  wrapper.querySelectorAll('.tag-pill').forEach(el => el.remove());

  currentTags.forEach((tag, i) => {
    const pill = document.createElement('span');
    pill.className = `tag-pill ${TAG_COLORS[i % TAG_COLORS.length]}`;
    pill.innerHTML = `${tag} <span class="remove-tag" data-tag="${tag}">×</span>`;
    pill.querySelector('.remove-tag').addEventListener('click', () => {
      currentTags = currentTags.filter(t => t !== tag);
      renderTags();
    });
    wrapper.insertBefore(pill, input);
  });
}

function generateTagSuggestions() {
  if (!currentTab?.url) return;
  const container = document.getElementById('tagSuggestions');
  container.innerHTML = '';

  let suggestions = [];
  try {
    const hostname = new URL(currentTab.url).hostname;
    for (const [domain, tags] of Object.entries(DOMAIN_TAG_MAP)) {
      if (hostname.includes(domain)) {
        suggestions = tags;
        break;
      }
    }
  } catch {}

  // Add existing popular tags
  const tagCounts = {};
  stashData.bookmarks.forEach(bm => {
    bm.tags.forEach(t => { tagCounts[t] = (tagCounts[t] || 0) + 1; });
  });
  const popularTags = Object.entries(tagCounts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 4)
    .map(([t]) => t)
    .filter(t => !suggestions.includes(t));

  suggestions = [...suggestions, ...popularTags].slice(0, 6);

  if (suggestions.length > 0) {
    container.classList.add('show');
    suggestions.forEach(tag => {
      const el = document.createElement('button');
      el.className = 'tag-suggestion';
      el.textContent = `+ ${tag}`;
      el.addEventListener('click', () => {
        if (!currentTags.includes(tag)) {
          currentTags.push(tag);
          renderTags();
        }
      });
      container.appendChild(el);
    });
  }
}

// ===== Duplicate Check =====

function checkDuplicate() {
  if (!currentTab?.url) return;
  const exists = stashData.bookmarks.some(bm => bm.url === currentTab.url);
  const warning = document.getElementById('duplicateWarning');
  warning.classList.toggle('show', exists);
  if (exists) {
    document.getElementById('saveBtn').textContent = '⚡ Stash Again';
  }
}

// ===== Save =====

async function saveBookmark() {
  if (!currentTab?.url) return;
  const btn = document.getElementById('saveBtn');

  const bookmark = {
    id: 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
    title: currentTab.title || 'Untitled',
    url: currentTab.url,
    favicon: currentTab.favIconUrl || `https://www.google.com/s2/favicons?domain=${new URL(currentTab.url).hostname}&sz=64`,
    tags: [...currentTags],
    notes: document.getElementById('notesInput').value.trim(),
    collectionId: selectedCollection,
    createdAt: Date.now(),
    updatedAt: Date.now()
  };

  stashData.bookmarks.unshift(bookmark);

  // Update streak
  const today = new Date().toDateString();
  const lastSave = stashData.settings.lastSaveDate;
  if (lastSave !== today) {
    const yesterday = new Date(Date.now() - 86400000).toDateString();
    if (lastSave === yesterday) {
      stashData.settings.saveStreak += 1;
    } else if (lastSave !== today) {
      stashData.settings.saveStreak = 1;
    }
    stashData.settings.lastSaveDate = today;
  }
  stashData.settings.totalSaved += 1;

  await saveData();

  // UI feedback
  btn.classList.add('saved');
  btn.textContent = '✓ Stashed!';
  spawnConfetti();
  updateStreakUI();
  renderRecentBookmarks();

  setTimeout(() => {
    btn.classList.remove('saved');
    btn.textContent = '⚡ Stash It';
    checkDuplicate();
  }, 2000);
}

// ===== Confetti =====

function spawnConfetti() {
  const container = document.getElementById('confettiContainer');
  const colors = ['#F5A623', '#A78BFA', '#60A5FA', '#6EE7B7', '#F472B6', '#FF6B6B', '#FBBF24'];

  for (let i = 0; i < 30; i++) {
    const piece = document.createElement('div');
    piece.className = 'confetti-piece';
    piece.style.left = Math.random() * 100 + '%';
    piece.style.top = '40%';
    piece.style.backgroundColor = colors[Math.floor(Math.random() * colors.length)];
    piece.style.animationDelay = Math.random() * 0.3 + 's';
    piece.style.width = (Math.random() * 6 + 4) + 'px';
    piece.style.height = (Math.random() * 6 + 4) + 'px';
    piece.style.borderRadius = Math.random() > 0.5 ? '50%' : '2px';
    container.appendChild(piece);
    setTimeout(() => piece.remove(), 1500);
  }
}

// ===== Streak =====

function updateStreakUI() {
  document.getElementById('streakCount').textContent = stashData.settings.saveStreak || 0;
  document.getElementById('totalSaved').textContent = stashData.settings.totalSaved || 0;
}

// ===== Recent Bookmarks =====

function renderRecentBookmarks() {
  const container = document.getElementById('recentBookmarks');
  const recent = stashData.bookmarks.slice(0, 5);

  if (recent.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">🪐</span>
        <div class="empty-title">Your stash is empty</div>
        <div class="empty-desc">Save your first bookmark above and start building your collection!</div>
      </div>
    `;
    return;
  }

  container.innerHTML = '';
  recent.forEach((bm, idx) => {
    const item = createBookmarkItem(bm, idx);
    container.appendChild(item);
  });
}

function createBookmarkItem(bm, idx) {
  const item = document.createElement('a');
  item.className = 'bookmark-item';
  item.href = bm.url;
  item.target = '_blank';
  item.style.animationDelay = `${idx * 50}ms`;

  const tagsHtml = bm.tags.slice(0, 3).map((tag, i) =>
    `<span class="bm-tag-mini ${TAG_COLORS[i % TAG_COLORS.length]}">${tag}</span>`
  ).join('');

  const timeAgo = getTimeAgo(bm.createdAt);

  item.innerHTML = `
    <div class="bm-favicon">
      <img src="${bm.favicon}" alt="" onerror="this.parentElement.innerHTML='🌐'">
    </div>
    <div class="bm-info">
      <div class="bm-title">${escapeHtml(bm.title)}</div>
      <div class="bm-tags">${tagsHtml}</div>
    </div>
    <span class="bm-time">${timeAgo}</span>
    <button class="bm-delete" title="Delete">×</button>
  `;

  item.querySelector('.bm-delete').addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    stashData.bookmarks = stashData.bookmarks.filter(b => b.id !== bm.id);
    stashData.settings.totalSaved = Math.max(0, stashData.settings.totalSaved - 1);
    await saveData();
    updateStreakUI();
    renderRecentBookmarks();
    checkDuplicate();
  });

  return item;
}

// ===== Search =====

function handleSearch() {
  const query = document.getElementById('searchInput').value.trim().toLowerCase();
  const container = document.getElementById('searchResults');
  const title = document.getElementById('searchResultsTitle');

  if (!query) {
    title.textContent = 'Start typing to search...';
    container.innerHTML = '';
    return;
  }

  const results = stashData.bookmarks.filter(bm => {
    return bm.title.toLowerCase().includes(query) ||
           bm.url.toLowerCase().includes(query) ||
           bm.tags.some(t => t.toLowerCase().includes(query)) ||
           bm.notes.toLowerCase().includes(query);
  });

  title.textContent = `${results.length} result${results.length !== 1 ? 's' : ''}`;
  container.innerHTML = '';

  if (results.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <span class="empty-icon">🔭</span>
        <div class="empty-title">Nothing found</div>
        <div class="empty-desc">Try different keywords or browse your collections.</div>
      </div>
    `;
    return;
  }

  results.forEach((bm, idx) => {
    container.appendChild(createBookmarkItem(bm, idx));
  });
}

// ===== Import / Export =====

async function importChromeBookmarks() {
  const btn = document.getElementById('btnImport');
  btn.querySelector('.btn-text').textContent = 'Importing...';

  chrome.runtime.sendMessage({ action: 'importChromeBookmarks' }, async (response) => {
    if (response?.bookmarks) {
      // Deduplicate
      const existingUrls = new Set(stashData.bookmarks.map(b => b.url));
      const newBookmarks = response.bookmarks.filter(b => !existingUrls.has(b.url));

      stashData.bookmarks = [...newBookmarks, ...stashData.bookmarks];
      stashData.settings.totalSaved += newBookmarks.length;
      await saveData();
      updateStreakUI();
      renderRecentBookmarks();

      btn.querySelector('.btn-text').textContent = `Imported ${newBookmarks.length} bookmarks!`;
      setTimeout(() => {
        btn.querySelector('.btn-text').textContent = 'Import Chrome Bookmarks';
      }, 3000);
    }
  });
}

function exportBookmarks() {
  const dataStr = JSON.stringify(stashData, null, 2);
  const blob = new Blob([dataStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `stash-bookmarks-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);

  const btn = document.getElementById('btnExport');
  btn.querySelector('.btn-text').textContent = 'Exported!';
  setTimeout(() => {
    btn.querySelector('.btn-text').textContent = 'Export as JSON';
  }, 2000);
}

// ===== Settings Collections =====

function renderSettingsCollections() {
  const container = document.getElementById('settingsCollections');
  container.innerHTML = '';
  stashData.collections.forEach(col => {
    const btn = document.createElement('div');
    btn.className = 'settings-btn';
    btn.style.cursor = 'default';
    btn.innerHTML = `
      <span class="btn-icon">${col.emoji}</span>
      <span class="btn-text">${col.name}</span>
      <span style="font-size:11px; color: var(--text-muted);">
        ${stashData.bookmarks.filter(b => b.collectionId === col.id).length}
      </span>
    `;
    container.appendChild(btn);
  });
}

function addNewCollection() {
  const name = prompt('Collection name:');
  if (!name) return;
  const emoji = prompt('Pick an emoji for this collection:', '📁') || '📁';

  const col = {
    id: 'col_' + Date.now(),
    name: name.trim(),
    emoji,
    color: TAG_COLORS[stashData.collections.length % TAG_COLORS.length]
  };
  stashData.collections.push(col);
  saveData();
  renderCollectionChips();
  renderSettingsCollections();
}

// ===== Side Panel =====

function openSidePanel() {
  chrome.runtime.sendMessage({ action: 'openSidePanel' });
}

// ===== Utilities =====

function getTimeAgo(timestamp) {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d`;
  const months = Math.floor(days / 30);
  return `${months}mo`;
}

function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}

function debounce(fn, delay) {
  let timer;
  return (...args) => {
    clearTimeout(timer);
    timer = setTimeout(() => fn(...args), delay);
  };
}
