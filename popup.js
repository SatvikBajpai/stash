// Stash v3.1 — Popup (with undo on delete + save animation)

let data = null;
let currentTab = null;
let activeFilter = 'col_all';
let searchQuery = '';
let expandedNote = null;

let lastDeleted = null;

// ===== Boot =====
document.addEventListener('DOMContentLoaded', async () => {
  data = await load();
  currentTab = await getTab();

  // First launch — import Chrome bookmarks
  if (!data.settings.hasImported) {
    await doImport();
    data.settings.hasImported = true;
    await save();
  }

  showCurrentPage();
  render();
  bind();
  initCommandPalette();
  initKeyboardNav();

  // Handle favicon load errors without inline handlers (CSP-safe)
  document.addEventListener('error', (e) => {
    if (e.target.tagName === 'IMG' && e.target.classList.contains('pop-fav-img')) {
      const letter = e.target.dataset.letter || '?';
      e.target.parentElement.innerHTML = `<span class="bm-letter">${letter}</span>`;
    }
  }, true);
});

// Live sync with sidepanel / context menu / Chrome bookmarks
chrome.storage.onChanged.addListener(changes => {
  if (changes.stash_data) {
    data = changes.stash_data.newValue;
    render();
    if (window._cmdPalette) window._cmdPalette.setData(data.bookmarks, data.collections);
  }
});

// ===== Data =====
function load() {
  return new Promise(r => {
    chrome.storage.local.get(['stash_data'], res => {
      const d = res.stash_data || { collections: [], bookmarks: [], settings: { totalSaved: 0, hasImported: false } };
      for (const bm of d.bookmarks) {
        if (bm.clickCount === undefined) bm.clickCount = 0;
        if (bm.lastClickedAt === undefined) bm.lastClickedAt = null;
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

function getTab() {
  return new Promise(r => {
    chrome.runtime.sendMessage({ action: 'getCurrentTab' }, res => r(res || null));
  });
}

// ===== Undo Toast =====
function showUndoToast(message, onUndo) {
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

// ===== Show current page (no auto-save) =====
function showCurrentPage() {
  const bar = document.getElementById('saveBar');
  if (!currentTab?.url) { bar.style.display = 'none'; return; }

  const isInternal = currentTab.url.startsWith('chrome://') ||
    currentTab.url.startsWith('chrome-extension://') ||
    currentTab.url.startsWith('about:') ||
    currentTab.url.startsWith('brave://');

  if (isInternal) { bar.style.display = 'none'; return; }

  const hostname = getHostname(currentTab.url);
  const existing = data.bookmarks.find(b => b.url === currentTab.url);

  // Favicon
  const favEl = document.getElementById('saveFav');
  if (currentTab.favIconUrl) {
    favEl.innerHTML = `<img src="${currentTab.favIconUrl}" alt="">`;
  } else {
    favEl.innerHTML = `<span class="fav-letter">${hostname.charAt(0).toUpperCase()}</span>`;
  }

  document.getElementById('saveTitle').textContent = currentTab.title || 'Untitled';
  document.getElementById('saveUrl').textContent = hostname;

  const btn = document.getElementById('btnSave');
  if (existing) {
    btn.textContent = 'Saved';
    btn.classList.add('already-saved');
    btn.disabled = true;
  }
}

// ===== Manual Save =====
async function saveCurrentPage() {
  if (!currentTab?.url) return;

  const hostname = getHostname(currentTab.url);

  // Already saved?
  if (data.bookmarks.find(b => b.url === currentTab.url)) return;

  // Auto-categorize
  let autoCol = 'col_unsorted';
  try {
    const res = await new Promise(r => chrome.runtime.sendMessage({
      action: 'autoCategorizeDomain', hostname, url: currentTab.url, title: currentTab.title
    }, r));
    if (res?.category && data.collections.some(c => c.id === res.category)) autoCol = res.category;
  } catch {}

  const bm = {
    id: 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
    chromeId: null,
    title: currentTab.title || 'Untitled',
    url: currentTab.url,
    hostname,
    favicon: currentTab.favIconUrl || '',
    tags: [],
    notes: '',
    collectionId: autoCol,
    createdAt: Date.now(),
    updatedAt: Date.now(),
    clickCount: 0,
    lastClickedAt: null,
    hasScreenshot: false,
    summary: currentTab.title || '',
    reminder: null,
    autoCategory: autoCol
  };

  // Mirror to Chrome bookmarks
  try {
    const res = await new Promise(r => chrome.runtime.sendMessage({ action: 'saveBookmark', bookmark: bm }, r));
    if (res?.chromeId) bm.chromeId = res.chromeId;
  } catch {}

  data.bookmarks.unshift(bm);
  data.settings.totalSaved++;
  await save();

  // Cache favicon
  if (bm.favicon && window.StashDB) {
    window.StashDB.cacheFavicon(hostname, bm.favicon).catch(() => {});
  }

  // Show confirmation
  const saveBar = document.getElementById('saveBar');
  saveBar.style.display = 'none';

  const savedBar = document.getElementById('savedBar');
  const col = data.collections.find(c => c.id === autoCol);
  document.getElementById('savedText').textContent = col && col.id !== 'col_unsorted'
    ? `Saved to ${col.name}` : 'Saved';
  savedBar.classList.remove('hidden');

  if (window.StashSprings) {
    savedBar.style.animation = 'none';
    savedBar.style.willChange = 'transform';
    window.StashSprings.springAnimate(savedBar, { fromX: 60, fromY: 0, toX: 0, toY: 0, stiffness: 0.14, damping: 0.65 }).then(() => {
      savedBar.style.transform = '';
    });
  }

  playSound();
  render();

  // Auto-hide after 2s
  setTimeout(() => {
    savedBar.classList.add('hidden');
    savedBar.style.willChange = '';
    savedBar.style.animation = '';
    savedBar.style.transform = '';
  }, 2000);
}

// ===== Sound =====
let audioCtx = null;
function playSound() {
  try {
    if (!audioCtx) audioCtx = new AudioContext();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.frequency.setValueAtTime(1100, audioCtx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(550, audioCtx.currentTime + 0.05);
    gain.gain.setValueAtTime(0.1, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.07);
    osc.start(audioCtx.currentTime);
    osc.stop(audioCtx.currentTime + 0.07);
  } catch {}
}

// ===== Aging (dot color only, no opacity) =====
function getAgeDot(createdAt) {
  const days = (Date.now() - createdAt) / (1000 * 60 * 60 * 24);
  if (days < 1) return '#7bc47f';   // green — fresh
  if (days < 7) return '#c9956b';   // amber — recent
  if (days < 30) return '#6b6259';  // dim — aging
  return '#3e3832';                  // muted — old
}

// ===== Render =====
function render() {
  renderPills();
  renderList();
  renderStatus();
}

function renderPills() {
  const el = document.getElementById('filters');
  el.innerHTML = '';

  const allPill = mk('button', 'pill' + (activeFilter === 'col_all' ? ' active' : ''));
  allPill.textContent = 'All';
  allPill.addEventListener('click', () => { activeFilter = 'col_all'; render(); });
  el.appendChild(allPill);

  const counts = {};
  for (const bm of data.bookmarks) {
    counts[bm.collectionId] = (counts[bm.collectionId] || 0) + 1;
  }

  for (const col of data.collections) {
    if (col.id === 'col_all' || col.system) continue;
    if (!counts[col.id]) continue;
    const pill = mk('button', 'pill' + (activeFilter === col.id ? ' active' : ''));
    pill.textContent = col.emoji ? `${col.emoji} ${col.name}` : col.name;
    pill.addEventListener('click', () => { activeFilter = col.id; render(); });
    el.appendChild(pill);
  }

  if (counts['col_unsorted']) {
    const unsortedCol = data.collections.find(c => c.id === 'col_unsorted');
    const pill = mk('button', 'pill' + (activeFilter === 'col_unsorted' ? ' active' : ''));
    pill.textContent = unsortedCol?.emoji ? `${unsortedCol.emoji} Unsorted` : 'Unsorted';
    pill.addEventListener('click', () => { activeFilter = 'col_unsorted'; render(); });
    el.appendChild(pill);
  }
}

function renderList() {
  const list = document.getElementById('bmList');
  list.innerHTML = '';

  let bms = [...data.bookmarks];

  if (activeFilter !== 'col_all') {
    bms = bms.filter(b => b.collectionId === activeFilter);
  }

  if (searchQuery) {
    const words = searchQuery.toLowerCase().split(/\s+/);
    bms = bms.filter(b => {
      const hay = `${b.title} ${b.url} ${(b.tags || []).join(' ')} ${b.hostname || ''} ${b.notes || ''}`.toLowerCase();
      return words.every(w => hay.includes(w));
    });
  }

  if (bms.length === 0) {
    list.innerHTML = `<div class="empty-state"><p>${searchQuery ? 'No results' : 'No bookmarks here yet'}</p></div>`;
    return;
  }

  bms.forEach((bm, i) => {
    const hostname = bm.hostname || getHostname(bm.url);
    const letter = hostname.charAt(0).toUpperCase() || '?';
    const ageDotColor = getAgeDot(bm.createdAt);

    const item = document.createElement('div');
    item.className = 'bm-item';
    item.dataset.bmId = bm.id;
    item.style.animationDelay = `${Math.min(i, 12) * 20}ms`;

    const favHtml = bm.favicon
      ? `<img src="${esc(bm.favicon)}" alt="" class="pop-fav-img" data-letter="${letter}">`
      : `<span class="bm-letter">${letter}</span>`;

    const freqHtml = (bm.clickCount || 0) > 0
      ? `<span class="bm-freq">${bm.clickCount}×</span>` : '';

    const noteSnippet = bm.notes
      ? `<div class="bm-note-snippet">${esc(bm.notes.slice(0, 60))}${bm.notes.length > 60 ? '...' : ''}</div>` : '';

    item.innerHTML = `
      <div class="bm-age-dot" style="background:${ageDotColor}"></div>
      <div class="bm-fav">${favHtml}</div>
      <div class="bm-body">
        <a class="bm-name" href="${esc(bm.url)}" target="_blank">${esc(bm.title)}</a>
        <div class="bm-host">${esc(hostname)}</div>
        ${noteSnippet}
      </div>
      ${freqHtml}
      <button class="bm-note-btn" title="Add note">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
      </button>
      <button class="bm-del" title="Delete">
        <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
    `;

    // Click name → track + open
    item.querySelector('.bm-name').addEventListener('click', () => {
      chrome.runtime.sendMessage({ action: 'trackClick', bookmarkId: bm.id });
    });

    // Note button
    item.querySelector('.bm-note-btn').addEventListener('click', (e) => {
      e.stopPropagation();
      if (expandedNote === bm.id) {
        expandedNote = null;
        renderList();
      } else {
        expandedNote = bm.id;
        renderList();
        setTimeout(() => {
          const ta = document.querySelector('.bm-note-editor textarea');
          if (ta) { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }
        }, 50);
      }
    });

    // Delete with undo
    item.querySelector('.bm-del').addEventListener('click', async (e) => {
      e.stopPropagation();
      const index = data.bookmarks.findIndex(b => b.id === bm.id);
      const bookmark = { ...bm };

      item.style.opacity = '0';
      item.style.transform = 'translateX(12px)';
      item.style.transition = 'all 150ms ease';
      setTimeout(async () => {
        if (bm.chromeId) chrome.runtime.sendMessage({ action: 'deleteBookmark', chromeId: bm.chromeId });
        data.bookmarks = data.bookmarks.filter(b => b.id !== bm.id);
        data.settings.totalSaved = Math.max(0, data.settings.totalSaved - 1);
        await save();
        render();

        showUndoToast('Bookmark deleted', async () => {
          data.bookmarks.splice(Math.min(index, data.bookmarks.length), 0, bookmark);
          data.settings.totalSaved++;
          await save();
          render();
        });
      }, 150);
    });

    list.appendChild(item);

    // Inline note editor
    if (expandedNote === bm.id) {
      const editor = document.createElement('div');
      editor.className = 'bm-note-editor';
      editor.innerHTML = `<textarea placeholder="Add a note..." rows="2">${esc(bm.notes || '')}</textarea>`;
      const ta = editor.querySelector('textarea');

      ta.addEventListener('blur', async () => {
        const val = ta.value.trim();
        if (val !== (bm.notes || '')) {
          bm.notes = val;
          bm.updatedAt = Date.now();
          await save();
        }
        expandedNote = null;
        renderList();
      });

      ta.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); ta.blur(); }
        if (e.key === 'Escape') { expandedNote = null; renderList(); }
      });

      list.appendChild(editor);
    }

    // Cache favicon
    if (bm.favicon && window.StashDB) {
      loadCachedFavicon(hostname, bm.favicon, item.querySelector('.bm-fav'));
    }
  });
}

async function loadCachedFavicon(hostname, faviconUrl, favEl) {
  if (!window.StashDB) return;
  try {
    const cached = await window.StashDB.getFavicon(hostname);
    if (cached) {
      const img = favEl.querySelector('img');
      if (img) img.src = cached;
    } else {
      window.StashDB.cacheFavicon(hostname, faviconUrl).catch(() => {});
    }
  } catch {}
}

function renderStatus() {
  let count = data.bookmarks.length;
  if (activeFilter !== 'col_all') {
    count = data.bookmarks.filter(b => b.collectionId === activeFilter).length;
  }
  document.getElementById('statusCount').textContent = `${count} bookmark${count !== 1 ? 's' : ''}`;
}

// ===== Bind =====
function bind() {
  document.getElementById('searchInput').addEventListener('input', (e) => {
    searchQuery = e.target.value.trim();
    renderList();
    renderStatus();
  });

  document.querySelector('.search-kbd').addEventListener('click', () => {
    if (window._cmdPalette) window._cmdPalette.toggle();
  });

  document.getElementById('btnSave').addEventListener('click', saveCurrentPage);

  document.getElementById('btnSidePanel').addEventListener('click', () => {
    chrome.runtime.sendMessage({ action: 'openSidePanel' });
    window.close();
  });

  document.getElementById('btnAutoSort').addEventListener('click', autoSort);
}

// ===== Auto-Sort =====
async function autoSort() {
  const btn = document.getElementById('btnAutoSort');
  btn.style.color = 'var(--accent)';
  try {
    const res = await new Promise(r => chrome.runtime.sendMessage({ action: 'autoSortAll' }, r));
    data = await load();
    render();
    btn.style.color = 'var(--green)';
    btn.title = `Sorted ${res?.sorted || 0} bookmarks`;
    setTimeout(() => { btn.style.color = ''; btn.title = 'Auto-sort bookmarks'; }, 1500);
  } catch {
    btn.style.color = 'var(--red)';
    setTimeout(() => { btn.style.color = ''; }, 1500);
  }
}

// ===== Import =====
async function doImport() {
  return new Promise(resolve => {
    chrome.runtime.sendMessage({ action: 'importChromeBookmarks' }, async () => {
      data = await load();
      resolve();
    });
  });
}

// ===== Command Palette =====
function initCommandPalette() {
  const palette = new CommandPalette({
    onOpen: (bm) => {
      chrome.runtime.sendMessage({ action: 'trackClick', bookmarkId: bm.id });
      chrome.tabs.create({ url: bm.url });
    },
    onDelete: async (bm) => {
      if (bm.chromeId) chrome.runtime.sendMessage({ action: 'deleteBookmark', chromeId: bm.chromeId });
      data.bookmarks = data.bookmarks.filter(b => b.id !== bm.id);
      await save();
      render();
    },
    onCopyUrl: () => {},
  });
  palette.setData(data.bookmarks, data.collections);
  window._cmdPalette = palette;
}

// ===== Keyboard =====
function initKeyboardNav() {
  const kbnav = new KeyboardNav('.bm-list', '.bm-item', {
    onOpen: (el) => {
      const bm = data.bookmarks.find(b => b.id === el.dataset.bmId);
      if (bm) {
        chrome.runtime.sendMessage({ action: 'trackClick', bookmarkId: bm.id });
        chrome.tabs.create({ url: bm.url });
      }
    },
    onDelete: async (el) => {
      const bm = data.bookmarks.find(b => b.id === el.dataset.bmId);
      if (bm?.chromeId) chrome.runtime.sendMessage({ action: 'deleteBookmark', chromeId: bm.chromeId });
      data.bookmarks = data.bookmarks.filter(b => b.id !== el.dataset.bmId);
      await save();
      render();
    },
    onSearch: () => document.getElementById('searchInput').focus(),
    onCommandPalette: () => { if (window._cmdPalette) window._cmdPalette.toggle(); }
  });
  kbnav.attach();
}

// ===== Util =====
function getHostname(url) {
  try { return new URL(url).hostname.replace('www.', ''); } catch { return url; }
}

function esc(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

function mk(tag, cls) {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  return el;
}
