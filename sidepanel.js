// Stash v2 — Side Panel

let data = null;
let activeCol = 'col_all';
let query = '';

document.addEventListener('DOMContentLoaded', async () => {
  data = await load();
  render();
  bind();
});

// Sync with popup
chrome.storage.onChanged.addListener(changes => {
  if (changes.stash_data) {
    data = changes.stash_data.newValue;
    render();
  }
});

function load() {
  return new Promise(r => {
    chrome.storage.local.get(['stash_data'], res => {
      r(res.stash_data || { collections: [], bookmarks: [], settings: { totalSaved: 0 } });
    });
  });
}

function save() {
  return new Promise(r => chrome.storage.local.set({ stash_data: data }, r));
}

function bind() {
  document.getElementById('spSearch').addEventListener('input', debounce(() => {
    query = document.getElementById('spSearch').value.trim().toLowerCase();
    renderList();
  }, 150));
}

function render() {
  renderSidebar();
  renderList();
  document.getElementById('spCount').textContent = data.bookmarks.length;
}

function renderSidebar() {
  const el = document.getElementById('spCollections');
  el.innerHTML = '';
  data.collections.forEach(c => {
    const count = c.id === 'col_all'
      ? data.bookmarks.length
      : data.bookmarks.filter(b => b.collectionId === c.id).length;

    const btn = document.createElement('button');
    btn.className = 'scol-btn' + (activeCol === c.id ? ' active' : '');
    btn.innerHTML = `
      <span class="scol-dot" style="background:${c.color}"></span>
      <span class="scol-label">${esc(c.name)}</span>
      <span class="scol-num">${count}</span>
    `;
    btn.addEventListener('click', () => {
      activeCol = c.id;
      renderSidebar();
      renderList();
    });
    el.appendChild(btn);
  });
}

function renderList() {
  const col = data.collections.find(c => c.id === activeCol);
  document.getElementById('spTitle').textContent = col ? col.name : 'All Bookmarks';

  let bms = [...data.bookmarks];
  if (activeCol !== 'col_all') {
    bms = bms.filter(b => b.collectionId === activeCol);
  }
  if (query) {
    bms = bms.filter(b =>
      b.title.toLowerCase().includes(query) ||
      b.url.toLowerCase().includes(query) ||
      b.tags.some(t => t.toLowerCase().includes(query)) ||
      (b.notes || '').toLowerCase().includes(query)
    );
  }

  document.getElementById('spResultCount').textContent = bms.length + ' bookmark' + (bms.length !== 1 ? 's' : '');

  const list = document.getElementById('spList');
  list.innerHTML = '';

  if (bms.length === 0) {
    list.innerHTML = `
      <div class="sp-empty">
        <div class="sp-empty-title">${query ? 'No results' : 'Empty collection'}</div>
        <div class="sp-empty-desc">${query ? 'Try different keywords.' : 'Save bookmarks to this collection using the popup.'}</div>
      </div>
    `;
    return;
  }

  bms.forEach(bm => {
    const card = document.createElement('a');
    card.className = 'sp-card';
    card.href = bm.url;
    card.target = '_blank';

    const favHtml = bm.favicon
      ? `<img src="${bm.favicon}" onerror="this.parentElement.innerHTML='<span class=letter>${esc(hostname(bm.url).charAt(0).toUpperCase())}</span>'">`
      : `<span class="letter">${esc(hostname(bm.url).charAt(0).toUpperCase() || '?')}</span>`;

    const tagsHtml = bm.tags.map(t => `<span class="sp-tag">${esc(t)}</span>`).join('');
    const noteHtml = bm.notes ? `<div class="sp-card-note">${esc(bm.notes)}</div>` : '';

    card.innerHTML = `
      <div class="sp-card-fav">${favHtml}</div>
      <div class="sp-card-body">
        <div class="sp-card-title">${esc(bm.title)}</div>
        <div class="sp-card-url">${esc(hostname(bm.url))}</div>
        ${noteHtml}
        ${tagsHtml ? `<div class="sp-card-tags">${tagsHtml}</div>` : ''}
      </div>
      <span class="sp-card-time">${timeAgo(bm.createdAt)}</span>
      <button class="sp-card-del" title="Delete">
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    `;

    card.querySelector('.sp-card-del').addEventListener('click', async e => {
      e.preventDefault();
      e.stopPropagation();
      card.style.opacity = '0';
      card.style.transition = 'opacity 200ms';
      setTimeout(async () => {
        data.bookmarks = data.bookmarks.filter(b => b.id !== bm.id);
        data.settings.totalSaved = Math.max(0, data.settings.totalSaved - 1);
        await save();
        render();
      }, 200);
    });

    list.appendChild(card);
  });
}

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
  d.textContent = s;
  return d.innerHTML;
}

function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}
