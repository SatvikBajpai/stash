// Stash v2 — Popup

const DOMAIN_TAGS = {
  'github.com': ['dev', 'code'], 'gitlab.com': ['dev', 'code'],
  'stackoverflow.com': ['dev'], 'youtube.com': ['video'],
  'twitter.com': ['social'], 'x.com': ['social'],
  'reddit.com': ['social'], 'medium.com': ['article'],
  'dev.to': ['dev', 'article'], 'figma.com': ['design'],
  'dribbble.com': ['design'], 'amazon.com': ['shopping'],
  'wikipedia.org': ['reference'], 'notion.so': ['productivity'],
  'linkedin.com': ['work'], 'arxiv.org': ['research'],
  'news.ycombinator.com': ['dev', 'news'],
};

let data = null;
let currentTab = null;
let selectedCol = 'col_unsorted';
let tags = [];
let activeFilter = 'col_all';

// ===== Boot =====
document.addEventListener('DOMContentLoaded', async () => {
  data = await load();
  currentTab = await getTab();

  // Auto-import on first launch
  if (!data.settings.hasImported) {
    await doImport(true);
    data.settings.hasImported = true;
    await save();
  }

  renderSaveTab();
  renderBookmarks();
  renderSettings();
  bind();
});

function load() {
  return new Promise(r => {
    chrome.storage.local.get(['stash_data'], res => {
      r(res.stash_data || {
        collections: [
          { id: 'col_all', name: 'All', icon: 'layers', color: '#8B8B8E', system: true },
          { id: 'col_unsorted', name: 'Unsorted', icon: 'inbox', color: '#8B8B8E', system: true },
          { id: 'col_readlater', name: 'Read Later', icon: 'book', color: '#3B82F6' },
          { id: 'col_work', name: 'Work', icon: 'briefcase', color: '#8B5CF6' },
          { id: 'col_inspo', name: 'Inspiration', icon: 'star', color: '#F59E0B' },
        ],
        bookmarks: [],
        settings: { totalSaved: 0, hasImported: false }
      });
    });
  });
}

function save() {
  return new Promise(r => chrome.storage.local.set({ stash_data: data }, r));
}

function getTab() {
  return new Promise(r => {
    chrome.runtime.sendMessage({ action: 'getCurrentTab' }, res => r(res || null));
  });
}

// ===== Bind Events =====
function bind() {
  // Tabs
  document.querySelectorAll('.tab').forEach(t => {
    t.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(x => x.classList.remove('active'));
      document.querySelectorAll('.panel').forEach(x => x.classList.remove('active'));
      t.classList.add('active');
      document.getElementById('panel' + capitalize(t.dataset.tab)).classList.add('active');
      if (t.dataset.tab === 'bookmarks') {
        renderBookmarks();
        setTimeout(() => document.getElementById('searchInput').focus(), 50);
      }
      if (t.dataset.tab === 'settings') renderSettings();
    });
  });

  // Save
  document.getElementById('saveBtn').addEventListener('click', saveBookmark);

  // Tags
  document.getElementById('tagInput').addEventListener('keydown', onTagKey);
  document.getElementById('tagBox').addEventListener('click', () => document.getElementById('tagInput').focus());

  // Search
  document.getElementById('searchInput').addEventListener('input', debounce(renderBookmarks, 150));

  // Settings
  document.getElementById('btnImport').addEventListener('click', () => doImport(false));
  document.getElementById('btnExport').addEventListener('click', exportData);
  document.getElementById('btnClear').addEventListener('click', clearData);
  document.getElementById('btnNewCol').addEventListener('click', newCollection);
  document.getElementById('btnSidePanel').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'openSidePanel' });
  });

  // Keyboard shortcut
  document.addEventListener('keydown', e => {
    if ((e.metaKey || e.ctrlKey) && e.key === 's') {
      e.preventDefault();
      saveBookmark();
    }
  });
}

// ===== Save Tab =====
function renderSaveTab() {
  if (!currentTab) return;

  // Favicon
  const favEl = document.getElementById('saveFavicon');
  if (currentTab.favIconUrl) {
    favEl.innerHTML = `<img src="${currentTab.favIconUrl}" alt="">`;
  } else {
    const letter = getHostname(currentTab.url).charAt(0).toUpperCase() || '?';
    favEl.innerHTML = `<div class="fav-fallback">${letter}</div>`;
  }

  document.getElementById('savePageTitle').textContent = currentTab.title || 'Untitled';
  document.getElementById('savePageUrl').textContent = getHostname(currentTab.url);

  // Duplicate check
  const isDupe = data.bookmarks.some(b => b.url === currentTab.url);
  document.getElementById('dupeBanner').classList.toggle('hidden', !isDupe);

  // Collection chips (exclude 'all')
  const container = document.getElementById('collectionChips');
  container.innerHTML = '';
  data.collections.filter(c => c.id !== 'col_all').forEach(c => {
    const el = document.createElement('button');
    el.className = 'chip' + (c.id === selectedCol ? ' active' : '');
    el.textContent = c.name;
    el.addEventListener('click', () => { selectedCol = c.id; renderSaveTab(); });
    container.appendChild(el);
  });

  // Tag suggestions
  const sug = document.getElementById('suggestedTags');
  sug.innerHTML = '';
  let suggestions = [];
  try {
    const host = new URL(currentTab.url).hostname;
    for (const [d, t] of Object.entries(DOMAIN_TAGS)) {
      if (host.includes(d)) { suggestions = t; break; }
    }
  } catch {}
  // Add popular existing tags
  const counts = {};
  data.bookmarks.forEach(b => b.tags.forEach(t => { counts[t] = (counts[t] || 0) + 1; }));
  const popular = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t]) => t);
  suggestions = [...new Set([...suggestions, ...popular])].filter(t => !tags.includes(t)).slice(0, 5);

  suggestions.forEach(t => {
    const el = document.createElement('button');
    el.className = 'sug-tag';
    el.textContent = t;
    el.addEventListener('click', () => {
      if (!tags.includes(t)) { tags.push(t); renderTagPills(); }
    });
    sug.appendChild(el);
  });
}

function onTagKey(e) {
  if (e.key === 'Enter' || e.key === ',') {
    e.preventDefault();
    const v = e.target.value.trim().replace(',', '');
    if (v && !tags.includes(v)) { tags.push(v); renderTagPills(); }
    e.target.value = '';
  }
  if (e.key === 'Backspace' && !e.target.value && tags.length) {
    tags.pop();
    renderTagPills();
  }
}

function renderTagPills() {
  const box = document.getElementById('tagBox');
  const input = document.getElementById('tagInput');
  box.querySelectorAll('.tag-pill').forEach(e => e.remove());
  tags.forEach(t => {
    const pill = document.createElement('span');
    pill.className = 'tag-pill';
    pill.innerHTML = `${esc(t)}<span class="tag-x">&times;</span>`;
    pill.querySelector('.tag-x').addEventListener('click', () => {
      tags = tags.filter(x => x !== t);
      renderTagPills();
    });
    box.insertBefore(pill, input);
  });
  // Update suggestions
  renderSaveTab();
}

async function saveBookmark() {
  if (!currentTab?.url) return;

  const bm = {
    id: 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
    title: currentTab.title || 'Untitled',
    url: currentTab.url,
    hostname: getHostname(currentTab.url),
    favicon: currentTab.favIconUrl || '',
    tags: [...tags],
    notes: document.getElementById('noteInput').value.trim(),
    collectionId: selectedCol,
    createdAt: Date.now(),
  };

  data.bookmarks.unshift(bm);
  data.settings.totalSaved++;
  await save();

  // Toast
  const toast = document.getElementById('saveToast');
  toast.classList.add('show');
  toast.classList.remove('hidden');
  setTimeout(() => { toast.classList.remove('show'); }, 1800);

  // Reset
  tags = [];
  document.getElementById('tagInput').value = '';
  document.getElementById('noteInput').value = '';
  renderTagPills();
  renderSaveTab();
}

// ===== Bookmarks Tab =====
function renderBookmarks() {
  const query = (document.getElementById('searchInput')?.value || '').trim().toLowerCase();

  // Filters
  const filterRow = document.getElementById('filterRow');
  filterRow.innerHTML = '';
  data.collections.forEach(c => {
    const count = c.id === 'col_all'
      ? data.bookmarks.length
      : data.bookmarks.filter(b => b.collectionId === c.id).length;
    const el = document.createElement('button');
    el.className = 'filter-chip' + (activeFilter === c.id ? ' active' : '');
    el.innerHTML = `${esc(c.name)}<span class="filter-count">${count}</span>`;
    el.addEventListener('click', () => { activeFilter = c.id; renderBookmarks(); });
    filterRow.appendChild(el);
  });

  // Filter & search
  let bms = [...data.bookmarks];
  if (activeFilter !== 'col_all') {
    bms = bms.filter(b => b.collectionId === activeFilter);
  }
  if (query) {
    bms = bms.filter(b =>
      b.title.toLowerCase().includes(query) ||
      b.url.toLowerCase().includes(query) ||
      b.tags.some(t => t.toLowerCase().includes(query)) ||
      b.notes.toLowerCase().includes(query)
    );
  }

  const list = document.getElementById('bmList');
  list.innerHTML = '';

  if (bms.length === 0) {
    list.innerHTML = `
      <div class="empty">
        <div class="empty-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>
        </div>
        <div class="empty-title">${query ? 'No results' : 'No bookmarks yet'}</div>
        <div class="empty-desc">${query ? 'Try a different search.' : 'Save a page or import your Chrome bookmarks from Settings.'}</div>
        ${!query ? '<button class="empty-action" id="emptyImport">Import Chrome bookmarks</button>' : ''}
      </div>
    `;
    const ib = document.getElementById('emptyImport');
    if (ib) ib.addEventListener('click', () => doImport(false));
    return;
  }

  bms.forEach(bm => {
    const item = document.createElement('a');
    item.className = 'bm-item';
    item.href = bm.url;
    item.target = '_blank';

    const favHtml = bm.favicon
      ? `<img src="${bm.favicon}" alt="" onerror="this.parentElement.innerHTML='<span class=fav-letter>${esc(bm.hostname.charAt(0).toUpperCase())}</span>'">`
      : `<span class="fav-letter">${esc(bm.hostname.charAt(0).toUpperCase() || '?')}</span>`;

    const tagsHtml = bm.tags.slice(0, 3).map(t => `<span class="bm-tag">${esc(t)}</span>`).join('');

    item.innerHTML = `
      <div class="bm-fav">${favHtml}</div>
      <div class="bm-body">
        <div class="bm-name">${esc(bm.title)}</div>
        <div class="bm-host">${esc(bm.hostname)}</div>
        ${tagsHtml ? `<div class="bm-tags-row">${tagsHtml}</div>` : ''}
      </div>
      <span class="bm-time">${timeAgo(bm.createdAt)}</span>
      <div class="bm-actions">
        <button class="bm-act del" title="Delete">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
        </button>
      </div>
    `;

    item.querySelector('.del').addEventListener('click', async e => {
      e.preventDefault();
      e.stopPropagation();
      item.style.opacity = '0';
      item.style.transform = 'translateX(20px)';
      item.style.transition = 'all 200ms';
      setTimeout(async () => {
        data.bookmarks = data.bookmarks.filter(b => b.id !== bm.id);
        data.settings.totalSaved = Math.max(0, data.settings.totalSaved - 1);
        await save();
        renderBookmarks();
      }, 200);
    });

    list.appendChild(item);
  });
}

// ===== Settings =====
function renderSettings() {
  document.getElementById('statCount').textContent = data.bookmarks.length;

  if (data.settings.hasImported) {
    document.getElementById('importBadge').textContent = 'Done';
  }

  const container = document.getElementById('settingsCollections');
  container.innerHTML = '';
  data.collections.filter(c => !c.system).forEach(c => {
    const count = data.bookmarks.filter(b => b.collectionId === c.id).length;
    const el = document.createElement('div');
    el.className = 'scol-item';
    el.innerHTML = `
      <span class="scol-dot" style="background:${c.color}"></span>
      <span class="scol-name">${esc(c.name)}</span>
      <span class="scol-count">${count}</span>
    `;
    container.appendChild(el);
  });
}

async function doImport(silent) {
  if (!silent) {
    document.getElementById('importBadge').textContent = '...';
  }

  return new Promise(resolve => {
    chrome.runtime.sendMessage({ action: 'importChromeBookmarks' }, async res => {
      if (res?.bookmarks) {
        const existing = new Set(data.bookmarks.map(b => b.url));
        const fresh = res.bookmarks.filter(b => !existing.has(b.url));
        data.bookmarks = [...fresh, ...data.bookmarks];
        data.settings.totalSaved = data.bookmarks.length;
        data.settings.hasImported = true;
        await save();

        if (!silent) {
          document.getElementById('importBadge').textContent = `+${fresh.length}`;
          renderBookmarks();
          renderSettings();
        }
      }
      resolve();
    });
  });
}

function exportData() {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `stash-export-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
}

async function clearData() {
  if (!confirm('This will delete all your Stash data. Are you sure?')) return;
  data.bookmarks = [];
  data.settings.totalSaved = 0;
  data.settings.hasImported = false;
  await save();
  renderBookmarks();
  renderSettings();
}

function newCollection() {
  const name = prompt('Collection name:');
  if (!name?.trim()) return;
  const colors = ['#3B82F6', '#8B5CF6', '#F59E0B', '#EC4899', '#22C55E', '#EF4444', '#06B6D4'];
  data.collections.push({
    id: 'col_' + Date.now(),
    name: name.trim(),
    icon: 'folder',
    color: colors[data.collections.length % colors.length],
  });
  save();
  renderSaveTab();
  renderSettings();
}

// ===== Util =====
function getHostname(url) {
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
  d.textContent = s;
  return d.innerHTML;
}

function capitalize(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
