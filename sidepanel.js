// Stash — Side Panel Controller

const TAG_COLORS = [
  'tag-color-1', 'tag-color-2', 'tag-color-3', 'tag-color-4',
  'tag-color-5', 'tag-color-6', 'tag-color-7', 'tag-color-8'
];

const COL_BARS = {
  '#F5A623': 'col-bar-amber',
  '#8B5CF6': 'col-bar-purple',
  '#EC4899': 'col-bar-pink',
  '#3B82F6': 'col-bar-blue',
  '#FF6B6B': 'col-bar-coral',
  '#6EE7B7': 'col-bar-sage',
};

let stashData = null;
let activeCollection = 'all';
let searchQuery = '';

// ===== Init =====

document.addEventListener('DOMContentLoaded', async () => {
  await loadData();
  renderCollections();
  renderBookmarks();
  updateStats();
  setupListeners();
});

// Listen for storage changes to keep in sync with popup
chrome.storage.onChanged.addListener((changes) => {
  if (changes.stash_data) {
    stashData = changes.stash_data.newValue;
    renderCollections();
    renderBookmarks();
    updateStats();
  }
});

async function loadData() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['stash_data'], (result) => {
      stashData = result.stash_data || {
        bookmarks: [],
        collections: [],
        tags: [],
        settings: { saveStreak: 0, totalSaved: 0 }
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

function setupListeners() {
  document.getElementById('spSearch').addEventListener('input', debounce(() => {
    searchQuery = document.getElementById('spSearch').value.trim().toLowerCase();
    renderBookmarks();
  }, 200));
}

// ===== Stats =====

function updateStats() {
  document.getElementById('spStreak').textContent = stashData.settings.saveStreak || 0;
  document.getElementById('spTotal').textContent = stashData.settings.totalSaved || 0;
}

// ===== Collections =====

function renderCollections() {
  const container = document.getElementById('spCollections');
  container.innerHTML = '';

  // All chip
  const allChip = document.createElement('button');
  allChip.className = `sp-col-chip ${activeCollection === 'all' ? 'active' : ''}`;
  allChip.innerHTML = `📚 All <span class="sp-col-count">${stashData.bookmarks.length}</span>`;
  allChip.addEventListener('click', () => {
    activeCollection = 'all';
    renderCollections();
    renderBookmarks();
  });
  container.appendChild(allChip);

  stashData.collections.forEach(col => {
    const count = stashData.bookmarks.filter(b => b.collectionId === col.id).length;
    const chip = document.createElement('button');
    chip.className = `sp-col-chip ${activeCollection === col.id ? 'active' : ''}`;
    chip.innerHTML = `${col.emoji} ${col.name} <span class="sp-col-count">${count}</span>`;
    chip.addEventListener('click', () => {
      activeCollection = col.id;
      renderCollections();
      renderBookmarks();
    });
    container.appendChild(chip);
  });
}

// ===== Bookmarks =====

function renderBookmarks() {
  const container = document.getElementById('spBookmarks');
  container.innerHTML = '';

  let bookmarks = [...stashData.bookmarks];

  // Filter by collection
  if (activeCollection !== 'all') {
    bookmarks = bookmarks.filter(b => b.collectionId === activeCollection);
  }

  // Filter by search
  if (searchQuery) {
    bookmarks = bookmarks.filter(bm =>
      bm.title.toLowerCase().includes(searchQuery) ||
      bm.url.toLowerCase().includes(searchQuery) ||
      bm.tags.some(t => t.toLowerCase().includes(searchQuery)) ||
      bm.notes.toLowerCase().includes(searchQuery)
    );
  }

  if (bookmarks.length === 0) {
    const colName = activeCollection === 'all'
      ? 'your stash'
      : stashData.collections.find(c => c.id === activeCollection)?.name || 'this collection';

    container.innerHTML = `
      <div class="sp-empty">
        <span class="sp-empty-icon">${searchQuery ? '🔭' : '🪐'}</span>
        <div class="sp-empty-title">${searchQuery ? 'No matches found' : 'Nothing here yet'}</div>
        <div class="sp-empty-desc">${searchQuery
          ? 'Try different keywords or clear the search.'
          : `Save bookmarks to ${colName} using the popup.`
        }</div>
      </div>
    `;
    return;
  }

  bookmarks.forEach((bm, idx) => {
    const card = createCard(bm, idx);
    container.appendChild(card);
  });
}

function createCard(bm, idx) {
  const col = stashData.collections.find(c => c.id === bm.collectionId);
  const colBarClass = col ? (COL_BARS[col.color] || 'col-bar-amber') : 'col-bar-amber';

  const card = document.createElement('a');
  card.className = `sp-bookmark-card ${colBarClass}`;
  card.href = bm.url;
  card.target = '_blank';
  card.style.animationDelay = `${idx * 40}ms`;

  const tagsHtml = bm.tags.map((tag, i) =>
    `<span class="sp-bm-tag ${TAG_COLORS[i % TAG_COLORS.length]}">${escapeHtml(tag)}</span>`
  ).join('');

  const notesHtml = bm.notes
    ? `<div class="sp-bm-note">"${escapeHtml(bm.notes)}"</div>`
    : '';

  card.innerHTML = `
    <div class="sp-bm-favicon">
      <img src="${bm.favicon}" alt="" onerror="this.parentElement.innerHTML='🌐'">
    </div>
    <div class="sp-bm-content">
      <div class="sp-bm-title">${escapeHtml(bm.title)}</div>
      <div class="sp-bm-url">${escapeHtml(bm.url)}</div>
      ${notesHtml}
      <div class="sp-bm-meta">
        ${tagsHtml}
        <span class="sp-bm-time">${getTimeAgo(bm.createdAt)}</span>
      </div>
    </div>
    <div class="sp-bm-actions">
      <button class="sp-bm-action-btn delete-btn" title="Delete">×</button>
    </div>
  `;

  card.querySelector('.delete-btn').addEventListener('click', async (e) => {
    e.preventDefault();
    e.stopPropagation();
    card.style.transform = 'translateX(100%)';
    card.style.opacity = '0';
    card.style.transition = 'all 0.3s ease';
    setTimeout(async () => {
      stashData.bookmarks = stashData.bookmarks.filter(b => b.id !== bm.id);
      stashData.settings.totalSaved = Math.max(0, stashData.settings.totalSaved - 1);
      await saveData();
      updateStats();
      renderBookmarks();
      renderCollections();
    }, 300);
  });

  return card;
}

// ===== Utilities =====

function getTimeAgo(timestamp) {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 30) return `${days}d ago`;
  const months = Math.floor(days / 30);
  return `${months}mo ago`;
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
