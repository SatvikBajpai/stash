// Stash v3 — IndexedDB wrapper for screenshots + favicons

const DB_NAME = 'stash_db';
const DB_VERSION = 2;
const STORE_SCREENSHOTS = 'screenshots';
const STORE_FAVICONS = 'favicons';

let _db = null;

function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_SCREENSHOTS)) {
        db.createObjectStore(STORE_SCREENSHOTS, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(STORE_FAVICONS)) {
        db.createObjectStore(STORE_FAVICONS, { keyPath: 'hostname' });
      }
    };
    req.onsuccess = (e) => { _db = e.target.result; resolve(_db); };
    req.onerror = () => reject(req.error);
  });
}

// Screenshots
async function putScreenshot(bookmarkId, dataUrl) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SCREENSHOTS, 'readwrite');
    tx.objectStore(STORE_SCREENSHOTS).put({ id: bookmarkId, data: dataUrl, savedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getScreenshot(bookmarkId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SCREENSHOTS, 'readonly');
    const req = tx.objectStore(STORE_SCREENSHOTS).get(bookmarkId);
    req.onsuccess = () => resolve(req.result?.data || null);
    req.onerror = () => reject(req.error);
  });
}

async function deleteScreenshot(bookmarkId) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SCREENSHOTS, 'readwrite');
    tx.objectStore(STORE_SCREENSHOTS).delete(bookmarkId);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getAllScreenshotIds() {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_SCREENSHOTS, 'readonly');
    const req = tx.objectStore(STORE_SCREENSHOTS).getAllKeys();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
}

// Favicons
async function putFavicon(hostname, dataUrl) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVICONS, 'readwrite');
    tx.objectStore(STORE_FAVICONS).put({ hostname, data: dataUrl, savedAt: Date.now() });
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

async function getFavicon(hostname) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_FAVICONS, 'readonly');
    const req = tx.objectStore(STORE_FAVICONS).get(hostname);
    req.onsuccess = () => resolve(req.result?.data || null);
    req.onerror = () => reject(req.error);
  });
}

// Cache a favicon — stores the URL directly (no cross-origin fetch needed)
async function cacheFavicon(hostname, faviconUrl) {
  if (!faviconUrl || !hostname) return null;
  try {
    const cached = await getFavicon(hostname);
    if (cached) return cached;
    await putFavicon(hostname, faviconUrl);
    return faviconUrl;
  } catch {
    return null;
  }
}

if (typeof window !== 'undefined') {
  window.StashDB = {
    openDB, putScreenshot, getScreenshot, deleteScreenshot, getAllScreenshotIds,
    putFavicon, getFavicon, cacheFavicon
  };
}
