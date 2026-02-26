// Stash — Background Service Worker

// Open side panel when extension icon is right-clicked or via context menu
chrome.runtime.onInstalled.addListener(() => {
  // Initialize default data structure
  chrome.storage.local.get(['stash_data'], (result) => {
    if (!result.stash_data) {
      chrome.storage.local.set({
        stash_data: {
          bookmarks: [],
          collections: [
            { id: 'col_default', name: 'Unsorted', emoji: '📥', color: '#F59E0B' },
            { id: 'col_reading', name: 'Read Later', emoji: '📖', color: '#8B5CF6' },
            { id: 'col_inspo', name: 'Inspiration', emoji: '✨', color: '#EC4899' },
            { id: 'col_work', name: 'Work', emoji: '💼', color: '#3B82F6' },
          ],
          tags: [],
          settings: {
            theme: 'dark',
            saveStreak: 0,
            lastSaveDate: null,
            totalSaved: 0,
          }
        }
      });
    }
  });

  // Enable side panel
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
});

// Listen for messages from popup/sidepanel
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === 'getCurrentTab') {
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

  if (message.action === 'openSidePanel') {
    chrome.sidePanel.open({ windowId: sender.tab?.windowId });
    sendResponse({ success: true });
    return true;
  }

  if (message.action === 'importChromeBookmarks') {
    chrome.bookmarks.getTree((tree) => {
      const bookmarks = [];
      function traverse(nodes) {
        for (const node of nodes) {
          if (node.url) {
            bookmarks.push({
              id: 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
              title: node.title || node.url,
              url: node.url,
              favicon: `https://www.google.com/s2/favicons?domain=${new URL(node.url).hostname}&sz=64`,
              tags: [],
              notes: '',
              collectionId: 'col_default',
              createdAt: node.dateAdded || Date.now(),
              updatedAt: Date.now()
            });
          }
          if (node.children) {
            traverse(node.children);
          }
        }
      }
      traverse(tree);
      sendResponse({ bookmarks });
    });
    return true;
  }
});
