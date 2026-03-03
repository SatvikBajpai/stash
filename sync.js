// Stash v3 — Cross-Device Sync (Chrome Bookmarks Mirror + storage.sync metadata)

const SYNC_FOLDER_NAME = 'Stash';

class StashSync {
  constructor() {
    this.stashFolderId = null;
    this.enabled = false;
  }

  // Initialize: find or create the Stash folder in Chrome bookmarks
  async init() {
    try {
      const results = await chrome.bookmarks.search({ title: SYNC_FOLDER_NAME });
      const folder = results.find(r => !r.url && r.title === SYNC_FOLDER_NAME);
      if (folder) {
        this.stashFolderId = folder.id;
      } else {
        const created = await chrome.bookmarks.create({ title: SYNC_FOLDER_NAME });
        this.stashFolderId = created.id;
      }
      this.enabled = true;
    } catch (e) {
      console.warn('StashSync: Could not init Chrome bookmarks folder', e);
      this.enabled = false;
    }
  }

  // Mirror a Stash bookmark to Chrome bookmarks
  async mirrorBookmark(bookmark) {
    if (!this.enabled || !this.stashFolderId) return;
    try {
      // Check if already exists
      const existing = await chrome.bookmarks.search({ url: bookmark.url });
      const inStash = existing.find(b => b.parentId === this.stashFolderId);
      if (!inStash) {
        await chrome.bookmarks.create({
          parentId: this.stashFolderId,
          title: bookmark.title,
          url: bookmark.url
        });
      }
    } catch (e) {
      console.warn('StashSync: mirror failed', e);
    }
  }

  // Remove a bookmark from Chrome bookmarks mirror
  async removeMirror(url) {
    if (!this.enabled || !this.stashFolderId) return;
    try {
      const existing = await chrome.bookmarks.search({ url });
      for (const bm of existing) {
        if (bm.parentId === this.stashFolderId) {
          await chrome.bookmarks.remove(bm.id);
        }
      }
    } catch (e) {
      console.warn('StashSync: remove mirror failed', e);
    }
  }

  // Save metadata to chrome.storage.sync (tags, notes, collectionId)
  async syncMetadata(bookmarks) {
    if (!this.enabled) return;
    try {
      // Create compact metadata keyed by short URL hash
      const meta = {};
      for (const bm of bookmarks) {
        const key = this._hashUrl(bm.url);
        meta[key] = {
          t: bm.tags || [],
          c: bm.collectionId || '',
          n: bm.notes || '',
          u: bm.updatedAt || bm.createdAt
        };
      }

      // Chunk into 8KB pieces for storage.sync limits
      const chunks = this._chunkMeta(meta);
      const syncData = {};
      chunks.forEach((chunk, i) => {
        syncData[`stash_meta_${i}`] = JSON.stringify(chunk);
      });
      syncData['stash_meta_count'] = chunks.length;

      await chrome.storage.sync.set(syncData);
    } catch (e) {
      console.warn('StashSync: metadata sync failed', e);
    }
  }

  // Import bookmarks from Chrome bookmarks Stash folder that aren't in local data
  async importFromChrome(localBookmarks) {
    if (!this.enabled || !this.stashFolderId) return [];
    try {
      const tree = await chrome.bookmarks.getSubTree(this.stashFolderId);
      if (!tree[0]?.children) return [];

      const localUrls = new Set(localBookmarks.map(b => b.url));
      const imported = [];

      // Load synced metadata
      const meta = await this._loadSyncedMeta();

      for (const node of tree[0].children) {
        if (node.url && !localUrls.has(node.url)) {
          let hostname = '';
          try { hostname = new URL(node.url).hostname.replace('www.', ''); } catch {}

          const hash = this._hashUrl(node.url);
          const m = meta[hash] || {};

          imported.push({
            id: 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
            title: node.title || hostname || node.url,
            url: node.url,
            hostname,
            favicon: '',
            tags: m.t || [],
            notes: m.n || '',
            collectionId: m.c || 'col_unsorted',
            createdAt: node.dateAdded || Date.now(),
            updatedAt: m.u || Date.now(),
            clickCount: 0,
            lastClickedAt: null,
            hasScreenshot: false,
            summary: '',
            reminder: null,
            autoCategory: ''
          });
        }
      }

      return imported;
    } catch (e) {
      console.warn('StashSync: import failed', e);
      return [];
    }
  }

  async _loadSyncedMeta() {
    try {
      const result = await chrome.storage.sync.get(null);
      const count = result.stash_meta_count || 0;
      let meta = {};
      for (let i = 0; i < count; i++) {
        const chunk = result[`stash_meta_${i}`];
        if (chunk) {
          Object.assign(meta, JSON.parse(chunk));
        }
      }
      return meta;
    } catch {
      return {};
    }
  }

  _hashUrl(url) {
    // Simple hash for URL to use as key
    let hash = 0;
    for (let i = 0; i < url.length; i++) {
      const c = url.charCodeAt(i);
      hash = ((hash << 5) - hash) + c;
      hash = hash & hash; // Convert to 32-bit int
    }
    return 's' + Math.abs(hash).toString(36);
  }

  _chunkMeta(meta) {
    const entries = Object.entries(meta);
    const chunks = [];
    let current = {};
    let size = 0;

    for (const [key, val] of entries) {
      const entrySize = JSON.stringify({ [key]: val }).length;
      if (size + entrySize > 7000) { // Leave room under 8KB limit
        chunks.push(current);
        current = {};
        size = 0;
      }
      current[key] = val;
      size += entrySize;
    }

    if (Object.keys(current).length > 0) {
      chunks.push(current);
    }

    return chunks.length > 0 ? chunks : [{}];
  }
}

if (typeof window !== 'undefined') {
  window.StashSync = StashSync;
}
