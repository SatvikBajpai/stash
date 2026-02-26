// Stash v2 — Background Service Worker

chrome.runtime.onInstalled.addListener(() => {
  chrome.storage.local.get(['stash_data'], (result) => {
    if (!result.stash_data) {
      chrome.storage.local.set({
        stash_data: {
          collections: [
            { id: 'col_all', name: 'All Bookmarks', icon: 'layers', color: '#8B8B8E', system: true },
            { id: 'col_unsorted', name: 'Unsorted', icon: 'inbox', color: '#8B8B8E', system: true },
            { id: 'col_readlater', name: 'Read Later', icon: 'book-open', color: '#3B82F6' },
            { id: 'col_work', name: 'Work', icon: 'briefcase', color: '#8B5CF6' },
            { id: 'col_inspo', name: 'Inspiration', icon: 'sparkles', color: '#F59E0B' },
          ],
          bookmarks: [],
          settings: {
            totalSaved: 0,
            hasImported: false,
          }
        }
      });
    }
  });
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.action === 'getCurrentTab') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      if (tabs[0]) {
        sendResponse({
          title: tabs[0].title,
          url: tabs[0].url,
          favIconUrl: tabs[0].favIconUrl || ''
        });
      }
    });
    return true;
  }

  if (msg.action === 'openSidePanel') {
    chrome.sidePanel.open({ windowId: sender.tab?.windowId }).catch(() => {});
    sendResponse({ success: true });
    return true;
  }

  if (msg.action === 'importChromeBookmarks') {
    chrome.bookmarks.getTree((tree) => {
      const bookmarks = [];
      const folderMap = {};

      function traverse(nodes, parentFolder) {
        for (const node of nodes) {
          if (node.url) {
            let hostname = '';
            try { hostname = new URL(node.url).hostname; } catch {}
            bookmarks.push({
              id: 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
              title: node.title || hostname || node.url,
              url: node.url,
              hostname: hostname,
              tags: parentFolder ? [parentFolder] : [],
              notes: '',
              collectionId: 'col_unsorted',
              createdAt: node.dateAdded || Date.now(),
            });
          }
          if (node.children) {
            const folder = node.title || '';
            if (folder && folder !== 'Bookmarks Bar' && folder !== 'Other Bookmarks' && folder !== '') {
              folderMap[folder] = true;
            }
            traverse(node.children, folder && folder !== 'Bookmarks Bar' && folder !== 'Other Bookmarks' ? folder : parentFolder);
          }
        }
      }
      traverse(tree, '');
      sendResponse({ bookmarks, folders: Object.keys(folderMap) });
    });
    return true;
  }
});
