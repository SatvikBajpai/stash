// Stash v3 — Background Service Worker

const DEFAULT_COLLECTIONS = [
  { id: 'col_all', name: 'All Bookmarks', icon: 'layers', color: '#8B8B8E', emoji: '📚', system: true, rules: null },
  { id: 'col_unsorted', name: 'Unsorted', icon: 'inbox', color: '#52525B', emoji: '📥', system: true, rules: null },
  { id: 'col_ai_tools', name: 'AI Tools', icon: 'bot', color: '#A78BFA', emoji: '🤖', rules: null },
  { id: 'col_ai_learning', name: 'AI & ML', icon: 'brain', color: '#818CF8', emoji: '🧠', rules: null },
  { id: 'col_people', name: 'People & Blogs', icon: 'users', color: '#FB923C', emoji: '👥', rules: null },
  { id: 'col_dev', name: 'Dev & Code', icon: 'code', color: '#34D399', emoji: '💻', rules: null },
  { id: 'col_reading', name: 'Reading', icon: 'book', color: '#5B8DEF', emoji: '📖', rules: null },
  { id: 'col_finance', name: 'Finance', icon: 'dollar', color: '#4ADE80', emoji: '💰', rules: null },
  { id: 'col_school', name: 'School', icon: 'graduation', color: '#38BDF8', emoji: '🎓', rules: null },
  { id: 'col_fun', name: 'Fun & Games', icon: 'gamepad', color: '#F472B6', emoji: '🎮', rules: null },
  { id: 'col_tools', name: 'Daily Tools', icon: 'wrench', color: '#FBBF24', emoji: '🔧', rules: null },
  { id: 'col_social', name: 'Social & News', icon: 'globe', color: '#EF4444', emoji: '🌐', rules: null },
  { id: 'col_reference', name: 'Reference', icon: 'book-open', color: '#22D3EE', emoji: '📋', rules: null },
];

const DEFAULT_DATA = {
  bookmarks: [],
  collections: [...DEFAULT_COLLECTIONS],
  settings: {
    totalSaved: 0,
    hasImported: false,
    syncEnabled: false,
    lastSyncAt: null,
    dailyRediscoverId: null,
    dailyRediscoverDate: null,
    stashFolderId: null   // Chrome bookmarks folder ID for our "Stash" folder
  }
};

// Flag to prevent sync loops
let _syncingFromChrome = false;

// =============================================================================
// AUTO-CATEGORIZATION ENGINE
// =============================================================================

const DOMAIN_RULES = [
  { match: ['chatgpt.com', 'chat.openai.com', 'openai.com', 'openai.fm',
            'claude.ai', 'anthropic.com', 'code.claude.com',
            'gemini.google.com', 'bard.google.com', 'aistudio.google.com',
            'deepseek.com', 'chat.deepseek.com',
            'grok.com', 'x.ai',
            'chat.qwenlm.ai', 'qwen.ai',
            'perplexity.ai',
            'notebooklm.google.com',
            'sarvam.ai', 'sarvam.com',
            'huggingface.co',
            'poe.com', 'you.com', 'phind.com',
            'copilot.microsoft.com', 'github.com/copilot',
            'midjourney.com', 'leonardo.ai',
            'replicate.com', 'together.ai', 'groq.com',
            'cursor.com', 'cursor.sh',
            'v0.dev', 'bolt.new', 'replit.com/agent'], col: 'col_ai_tools' },
  { match: ['pytorch.org', 'tensorflow.org', 'keras.io',
            'paperswithcode.com', 'arxiv.org', 'semanticscholar.org',
            'kaggle.com',
            'developers.google.com/machine-learning',
            'scikit-learn.org', 'numpy.org', 'pandas.pydata.org',
            'fast.ai', 'deeplearning.ai',
            'distill.pub', 'jalammar.github.io',
            'lilianweng.github.io',
            'ssi.inc',
            'therundown.ai', 'bensbites.co',
            'magenta.github.io',
            'rundown.ai'], col: 'col_ai_learning' },
  { match: ['blog.samaltman.com', 'samaltman.com',
            'darioamodei.com',
            'sive.rs',
            'simonwillison.net',
            'kevinrooke.com',
            'dwarkesh.com', 'dwarkeshpatel.com',
            'satvikbajpai.com',
            'paulgraham.com',
            'karpathy.ai', 'karpathy.github.io',
            'waitbutwhy.com',
            'stratechery.com',
            'overreacted.io',
            'jkrishnamurti.org', 'kfoundation.org',
            'lexfridman.com',
            'naval.ravikant.com', 'nav.al',
            'fs.blog', 'farnamstreet.com',
            'calnewport.com',
            'brainpickings.org', 'themarginalian.org',
            'tim.blog'], col: 'col_people' },
  { match: ['github.com', 'gitlab.com', 'bitbucket.org',
            'stackoverflow.com', 'stackexchange.com',
            'developer.mozilla.org', 'devdocs.io', 'w3schools.com',
            'npmjs.com', 'pypi.org', 'crates.io',
            'codepen.io', 'codesandbox.io', 'stackblitz.com',
            'vercel.com', 'netlify.com', 'railway.app',
            'dev.to', 'hashnode.dev', 'hackernoon.com',
            'css-tricks.com', 'smashingmagazine.com',
            'react.dev', 'vuejs.org', 'angular.io', 'svelte.dev', 'nextjs.org',
            'tailwindcss.com', 'nodejs.org', 'python.org', 'go.dev',
            'rust-lang.org', 'typescriptlang.org',
            'docker.com', 'kubernetes.io',
            'supabase.com', 'firebase.google.com',
            'postman.com', 'insomnia.rest'], col: 'col_dev' },
  { match: ['zerodha.com', 'icicidirect.com', 'icicibank.com',
            'moneycontrol.com', 'screener.in', 'tickertape.in',
            'groww.in', 'kite.zerodha.com', 'coin.zerodha.com',
            'investopedia.com', 'tradingview.com',
            'robinhood.com', 'coinbase.com', 'coingecko.com',
            'yahoo.com/finance', 'marketwatch.com',
            'bankofamerica.com', 'chase.com'], col: 'col_finance' },
  { match: ['plaksha.edu.in', 'helpdesk.plaksha.edu.in',
            'coursera.org', 'udemy.com', 'edx.org', 'khanacademy.org',
            'mit.edu', 'stanford.edu', 'harvard.edu',
            'projects.iq.harvard.edu',
            'brilliant.org', 'skillshare.com',
            'caseinterview.com',
            'leetcode.com', 'hackerrank.com', 'codewars.com',
            'freecodecamp.org', 'codecademy.com',
            'mostrecommendedbooks.com'], col: 'col_school' },
  { match: ['netflix.com', 'primevideo.com', 'hotstar.com', 'disneyplus.com',
            'youtube.com', 'youtu.be',
            'spotify.com', 'music.apple.com', 'soundcloud.com',
            'sudoku.com', 'nytimes.com/games', 'wordle',
            'windows93.net',
            'notationsworld.com',
            'chess.com', 'lichess.org',
            'store.steampowered.com', 'epicgames.com', 'itch.io',
            'twitch.tv',
            'imdb.com', 'letterboxd.com',
            'myanimelist.net', 'crunchyroll.com',
            'goodreads.com'], col: 'col_fun' },
  { match: ['mail.google.com', 'gmail.com',
            'calendar.google.com', 'drive.google.com', 'docs.google.com',
            'icloud.com', 'apple.com',
            'loseit.com', 'myfitnesspal.com',
            'notion.so', 'trello.com', 'todoist.com',
            'dropbox.com', 'box.com',
            'zoom.us', 'meet.google.com',
            'grammarly.com',
            '1password.com', 'bitwarden.com',
            'zapier.com', 'ifttt.com',
            'speedtest.net', 'fast.com',
            'maps.google.com', 'weather.com',
            'indiahikes.com'], col: 'col_tools' },
  { match: ['twitter.com', 'x.com', 'reddit.com',
            'linkedin.com', 'facebook.com', 'instagram.com',
            'discord.com', 'slack.com', 'telegram.org',
            'mastodon.social', 'bsky.app', 'threads.net',
            'news.ycombinator.com', 'techcrunch.com', 'theverge.com',
            'wired.com', 'arstechnica.com',
            'bbc.com', 'cnn.com', 'nytimes.com',
            'theguardian.com', 'reuters.com'], col: 'col_social' },
  { match: ['medium.com', 'substack.com',
            'pocket.com', 'instapaper.com',
            'longform.org', 'longreads.com',
            'theatlantic.com', 'newyorker.com', 'nautil.us', 'aeon.co',
            'ghost.io', 'wordpress.com', 'blogger.com'], col: 'col_reading' },
  { match: ['wikipedia.org', 'wikimedia.org', 'britannica.com',
            'merriam-webster.com', 'dictionary.com',
            'wolframalpha.com', 'mathworld.wolfram.com',
            'archive.org', 'gutenberg.org',
            'scholar.google.com', 'jstor.org',
            'readthedocs.io', 'gitbook.io',
            'translate.google.com'], col: 'col_reference' },
];

const KEYWORD_RULES = [
  { keywords: ['chatbot', 'llm', 'language model', 'gpt-4', 'gpt4', 'claude 3',
               'diffusion', 'stable diffusion', 'dall-e', 'text-to-image',
               'ai assistant', 'ai chat', 'generative ai'], col: 'col_ai_tools' },
  { keywords: ['machine learning', 'deep learning', 'neural network', 'transformer',
               'attention mechanism', 'backpropagation', 'gradient descent',
               'reinforcement learning', 'computer vision', 'nlp', 'natural language',
               'fine-tuning', 'fine tuning', 'training data', 'dataset',
               'model architecture', 'benchmark', 'papers with code'], col: 'col_ai_learning' },
  { keywords: ['wikipedia.org/wiki/', 'biography', 'personal site',
               'podcast', 'interview with', 'weblog', 'blog'], col: 'col_people' },
  { keywords: ['github.com/', 'repository', 'pull request', 'npm package',
               'documentation', 'api reference', 'api docs', 'sdk',
               'framework', 'library', 'debug', 'stack trace',
               'migration guide', 'getting started'], col: 'col_dev' },
  { keywords: ['stock', 'invest', 'trading', 'portfolio', 'mutual fund',
               'demat', 'nifty', 'sensex', 'ipo', 'crypto', 'bitcoin',
               'zerodha', 'varsity'], col: 'col_finance' },
  { keywords: ['course', 'lecture', 'tutorial', 'lesson', 'assignment',
               'syllabus', 'semester', 'exam', 'quiz', 'homework',
               '.edu', 'university', 'college', 'textbook'], col: 'col_school' },
  { keywords: ['game', 'play', 'watch', 'stream', 'movie', 'series',
               'music', 'song', 'album', 'playlist', 'recipe',
               'puzzle', 'wordle', 'sudoku'], col: 'col_fun' },
  { keywords: ['article', 'essay', 'opinion', 'newsletter', 'read later',
               'long read', 'feature story', 'what i wish', 'lessons learned',
               'guide to', 'how to', 'what i learned'], col: 'col_reading' },
];

function categorize(hostname, url, title) {
  const hostLower = (hostname || '').toLowerCase();
  const urlLower = (url || '').toLowerCase();
  const titleLower = (title || '').toLowerCase();
  const combined = `${titleLower} ${urlLower}`;

  for (const rule of DOMAIN_RULES) {
    for (const domain of rule.match) {
      if (hostLower.includes(domain) || urlLower.includes(domain)) return rule.col;
    }
  }
  for (const rule of KEYWORD_RULES) {
    for (const kw of rule.keywords) {
      if (combined.includes(kw.toLowerCase())) return rule.col;
    }
  }
  if (urlLower.includes('/blog') || urlLower.includes('/post') || urlLower.includes('/article')) return 'col_reading';
  if (urlLower.includes('/docs') || urlLower.includes('/documentation') || urlLower.includes('/wiki')) return 'col_reference';
  if (urlLower.includes('/watch') || urlLower.includes('/video')) return 'col_fun';
  if (hostLower.endsWith('.edu') || hostLower.endsWith('.edu.in') || hostLower.endsWith('.ac.in')) return 'col_school';
  return 'col_unsorted';
}

function autoSortAll(data, force = false) {
  const defaultColIds = new Set(DEFAULT_COLLECTIONS.map(c => c.id));
  let changed = 0;
  for (const bm of data.bookmarks) {
    if (!force) {
      if (bm.collectionId !== 'col_unsorted') continue;
    } else {
      if (!defaultColIds.has(bm.collectionId)) {
        if (data.collections.some(c => c.id === bm.collectionId)) continue;
      }
    }
    const newCol = categorize(bm.hostname, bm.url, bm.title);
    if (newCol !== bm.collectionId || force) {
      bm.collectionId = newCol;
      bm.autoCategory = newCol;
      changed++;
    }
  }
  return changed;
}

// =============================================================================
// CHROME BOOKMARKS SYNC — find or create "Stash" folder
// =============================================================================

async function getOrCreateStashFolder() {
  return new Promise((resolve) => {
    chrome.storage.local.get(['stash_data'], (result) => {
      const d = result.stash_data;
      const cachedId = d?.settings?.stashFolderId;

      // Check if cached folder still exists
      if (cachedId) {
        chrome.bookmarks.get(cachedId, (nodes) => {
          if (!chrome.runtime.lastError && nodes && nodes.length) {
            resolve(cachedId);
          } else {
            createStashFolder(d, resolve);
          }
        });
      } else {
        // Search for existing "Stash" folder
        chrome.bookmarks.search({ title: 'Stash' }, (results) => {
          const folder = results.find(r => !r.url); // folders have no url
          if (folder) {
            if (d) { d.settings.stashFolderId = folder.id; chrome.storage.local.set({ stash_data: d }); }
            resolve(folder.id);
          } else {
            createStashFolder(d, resolve);
          }
        });
      }
    });
  });
}

function createStashFolder(d, resolve) {
  chrome.bookmarks.create({ title: 'Stash', parentId: '1' }, (folder) => {
    if (chrome.runtime.lastError) { resolve(null); return; }
    if (d) { d.settings.stashFolderId = folder.id; chrome.storage.local.set({ stash_data: d }); }
    resolve(folder.id);
  });
}

// Mirror a Stash bookmark into Chrome bookmarks
async function mirrorToChrome(bm) {
  const folderId = await getOrCreateStashFolder();
  if (!folderId) return null;

  return new Promise((resolve) => {
    _syncingFromChrome = true;
    chrome.bookmarks.create({ parentId: folderId, title: bm.title, url: bm.url }, (node) => {
      _syncingFromChrome = false;
      if (chrome.runtime.lastError) { resolve(null); return; }
      resolve(node.id);
    });
  });
}

// Remove from Chrome bookmarks
async function removeFromChrome(chromeId) {
  if (!chromeId) return;
  return new Promise((resolve) => {
    _syncingFromChrome = true;
    chrome.bookmarks.remove(chromeId, () => {
      _syncingFromChrome = false;
      resolve();
    });
  });
}

// Update in Chrome bookmarks
async function updateInChrome(chromeId, changes) {
  if (!chromeId) return;
  return new Promise((resolve) => {
    _syncingFromChrome = true;
    chrome.bookmarks.update(chromeId, changes, () => {
      _syncingFromChrome = false;
      resolve();
    });
  });
}

// =============================================================================
// CHROME BOOKMARKS LISTENERS — sync Chrome → Stash
// =============================================================================

chrome.bookmarks.onCreated.addListener((id, node) => {
  if (_syncingFromChrome) return;
  if (!node.url) return; // skip folders

  chrome.storage.local.get(['stash_data'], (result) => {
    const d = result.stash_data;
    if (!d) return;

    // Check if this URL already exists in Stash
    if (d.bookmarks.some(b => b.url === node.url)) return;

    let hostname = '';
    try { hostname = new URL(node.url).hostname.replace('www.', ''); } catch {}
    const autoCol = categorize(hostname, node.url, node.title);

    d.bookmarks.unshift({
      id: 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      chromeId: id,
      title: node.title || hostname || node.url,
      url: node.url,
      hostname,
      favicon: '',
      tags: [],
      notes: '',
      collectionId: autoCol,
      createdAt: node.dateAdded || Date.now(),
      updatedAt: Date.now(),
      clickCount: 0,
      lastClickedAt: null,
      hasScreenshot: false,
      summary: '',
      reminder: null,
      autoCategory: autoCol
    });
    d.settings.totalSaved = d.bookmarks.length;
    chrome.storage.local.set({ stash_data: d });
  });
});

chrome.bookmarks.onRemoved.addListener((id) => {
  if (_syncingFromChrome) return;

  chrome.storage.local.get(['stash_data'], (result) => {
    const d = result.stash_data;
    if (!d) return;
    const idx = d.bookmarks.findIndex(b => b.chromeId === id);
    if (idx === -1) return;
    d.bookmarks.splice(idx, 1);
    d.settings.totalSaved = d.bookmarks.length;
    chrome.storage.local.set({ stash_data: d });
  });
});

chrome.bookmarks.onChanged.addListener((id, changeInfo) => {
  if (_syncingFromChrome) return;

  chrome.storage.local.get(['stash_data'], (result) => {
    const d = result.stash_data;
    if (!d) return;
    const bm = d.bookmarks.find(b => b.chromeId === id);
    if (!bm) return;
    if (changeInfo.title) bm.title = changeInfo.title;
    if (changeInfo.url) {
      bm.url = changeInfo.url;
      try { bm.hostname = new URL(changeInfo.url).hostname.replace('www.', ''); } catch {}
      bm.collectionId = categorize(bm.hostname, bm.url, bm.title);
    }
    bm.updatedAt = Date.now();
    chrome.storage.local.set({ stash_data: d });
  });
});

// =============================================================================
// FULL SYNC — reconcile Stash data with ALL Chrome bookmarks
// =============================================================================

function fullSync(d) {
  return new Promise((resolve) => {
    chrome.bookmarks.getTree((tree) => {
      const chromeBookmarks = [];
      function traverse(nodes) {
        for (const node of nodes) {
          if (node.url) chromeBookmarks.push(node);
          if (node.children) traverse(node.children);
        }
      }
      traverse(tree);

      const stashUrls = new Set(d.bookmarks.map(b => b.url));
      const chromeUrlToId = new Map();
      for (const cb of chromeBookmarks) {
        chromeUrlToId.set(cb.url, cb.id);
      }

      let added = 0;

      // 1. Import Chrome bookmarks not in Stash
      for (const cb of chromeBookmarks) {
        if (stashUrls.has(cb.url)) {
          // Link chromeId if missing
          const existing = d.bookmarks.find(b => b.url === cb.url && !b.chromeId);
          if (existing) existing.chromeId = cb.id;
          continue;
        }

        let hostname = '';
        try { hostname = new URL(cb.url).hostname.replace('www.', ''); } catch {}
        const autoCol = categorize(hostname, cb.url, cb.title);

        d.bookmarks.push({
          id: 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 9),
          chromeId: cb.id,
          title: cb.title || hostname || cb.url,
          url: cb.url,
          hostname,
          favicon: '',
          tags: [],
          notes: '',
          collectionId: autoCol,
          createdAt: cb.dateAdded || Date.now(),
          updatedAt: Date.now(),
          clickCount: 0,
          lastClickedAt: null,
          hasScreenshot: false,
          summary: '',
          reminder: null,
          autoCategory: autoCol
        });
        added++;
      }

      // 2. Link chromeIds for existing Stash bookmarks that match Chrome URLs
      for (const bm of d.bookmarks) {
        if (!bm.chromeId && chromeUrlToId.has(bm.url)) {
          bm.chromeId = chromeUrlToId.get(bm.url);
        }
      }

      d.settings.totalSaved = d.bookmarks.length;
      d.settings.lastSyncAt = Date.now();
      resolve(added);
    });
  });
}

// =============================================================================
// CONTEXT MENU — right-click "Save to Stash"
// =============================================================================

chrome.runtime.onInstalled.addListener(() => {
  // Create context menu
  chrome.contextMenus.create({
    id: 'stash-save-link',
    title: 'Save to Stash',
    contexts: ['link']
  });
  chrome.contextMenus.create({
    id: 'stash-save-page',
    title: 'Save page to Stash',
    contexts: ['page']
  });

  // Init data & migrate
  chrome.storage.local.get(['stash_data'], async (result) => {
    if (!result.stash_data) {
      chrome.storage.local.set({ stash_data: DEFAULT_DATA });
    } else {
      const d = result.stash_data;
      let needsSave = false;

      // Ensure all default collections exist
      const existingIds = new Set(d.collections.map(c => c.id));
      for (const dc of DEFAULT_COLLECTIONS) {
        if (!existingIds.has(dc.id)) { d.collections.push({ ...dc }); needsSave = true; }
      }

      // Remove old v2 collections
      const oldIds = ['col_readlater', 'col_inspo', 'col_work', 'col_video',
                      'col_design', 'col_shopping', 'col_news', 'col_education',
                      'col_entertainment'];
      const hadOld = d.collections.length;
      d.collections = d.collections.filter(c => !oldIds.includes(c.id));
      if (d.collections.length !== hadOld) needsSave = true;

      // Settings fields
      if (d.settings.syncEnabled === undefined) { d.settings.syncEnabled = false; needsSave = true; }
      if (d.settings.dailyRediscoverId === undefined) { d.settings.dailyRediscoverId = null; needsSave = true; }
      if (d.settings.dailyRediscoverDate === undefined) { d.settings.dailyRediscoverDate = null; needsSave = true; }
      if (d.settings.stashFolderId === undefined) { d.settings.stashFolderId = null; needsSave = true; }

      // Migrate bookmark fields
      for (const bm of d.bookmarks) {
        if (bm.clickCount === undefined) { bm.clickCount = 0; needsSave = true; }
        if (bm.lastClickedAt === undefined) { bm.lastClickedAt = null; needsSave = true; }
        if (bm.hasScreenshot === undefined) { bm.hasScreenshot = false; needsSave = true; }
        if (bm.summary === undefined) { bm.summary = ''; needsSave = true; }
        if (bm.reminder === undefined) { bm.reminder = null; needsSave = true; }
        if (bm.autoCategory === undefined) { bm.autoCategory = ''; needsSave = true; }
        if (bm.updatedAt === undefined) { bm.updatedAt = bm.createdAt; needsSave = true; }
        if (bm.chromeId === undefined) { bm.chromeId = null; needsSave = true; }
        if (!bm.hostname && bm.url) {
          try { bm.hostname = new URL(bm.url).hostname.replace('www.', ''); needsSave = true; } catch {}
        }
      }

      for (const col of d.collections) {
        if (col.rules === undefined) { col.rules = null; needsSave = true; }
        if (!col.icon) { col.icon = 'folder'; needsSave = true; }
        if (!col.emoji) {
          const match = DEFAULT_COLLECTIONS.find(dc => dc.id === col.id);
          if (match) { col.emoji = match.emoji; needsSave = true; }
        }
      }

      // Full sync with Chrome bookmarks
      const added = await fullSync(d);
      if (added > 0) needsSave = true;

      // Auto-sort
      const sorted = autoSortAll(d, true);
      if (sorted > 0) needsSave = true;

      if (needsSave) chrome.storage.local.set({ stash_data: d });
    }
  });

  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
});

// Context menu click handler
chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  const url = info.menuItemId === 'stash-save-link' ? info.linkUrl : info.pageUrl;
  const title = info.menuItemId === 'stash-save-link'
    ? (info.linkUrl || '')
    : (tab?.title || info.pageUrl || '');

  if (!url) return;

  chrome.storage.local.get(['stash_data'], async (result) => {
    const d = result.stash_data;
    if (!d) return;

    // Duplicate check
    if (d.bookmarks.some(b => b.url === url)) return;

    let hostname = '';
    try { hostname = new URL(url).hostname.replace('www.', ''); } catch {}
    const autoCol = categorize(hostname, url, title);

    const bm = {
      id: 'bm_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
      chromeId: null,
      title: title || hostname || url,
      url,
      hostname,
      favicon: tab?.favIconUrl || '',
      tags: [],
      notes: '',
      collectionId: autoCol,
      createdAt: Date.now(),
      updatedAt: Date.now(),
      clickCount: 0,
      lastClickedAt: null,
      hasScreenshot: false,
      summary: title || '',
      reminder: null,
      autoCategory: autoCol
    };

    // Mirror to Chrome bookmarks
    const chromeId = await mirrorToChrome(bm);
    if (chromeId) bm.chromeId = chromeId;

    d.bookmarks.unshift(bm);
    d.settings.totalSaved = d.bookmarks.length;

    chrome.storage.local.set({ stash_data: d });
  });
});

// =============================================================================
// MESSAGE HANDLERS
// =============================================================================

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {

  if (msg.action === 'getCurrentTab') {
    chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
      sendResponse(tabs[0] ? { title: tabs[0].title, url: tabs[0].url, favIconUrl: tabs[0].favIconUrl || '' } : null);
    });
    return true;
  }

  if (msg.action === 'openSidePanel') {
    chrome.windows.getCurrent(w => {
      chrome.sidePanel.open({ windowId: w.id }).catch(() => {});
    });
    sendResponse({ success: true });
    return true;
  }

  if (msg.action === 'captureScreenshot') {
    chrome.tabs.captureVisibleTab(null, { format: 'jpeg', quality: 60 }, (dataUrl) => {
      if (chrome.runtime.lastError) sendResponse({ error: chrome.runtime.lastError.message });
      else sendResponse({ dataUrl });
    });
    return true;
  }

  if (msg.action === 'importChromeBookmarks') {
    chrome.storage.local.get(['stash_data'], async (result) => {
      const d = result.stash_data || DEFAULT_DATA;
      const added = await fullSync(d);
      autoSortAll(d, true);
      chrome.storage.local.set({ stash_data: d }, () => {
        sendResponse({ imported: added, total: d.bookmarks.length });
      });
    });
    return true;
  }

  if (msg.action === 'autoCategorizeDomain') {
    const { hostname, url, title } = msg;
    sendResponse({ category: categorize(hostname, url, title) });
    return true;
  }

  if (msg.action === 'autoSortAll') {
    chrome.storage.local.get(['stash_data'], (result) => {
      const d = result.stash_data;
      if (!d) { sendResponse({ sorted: 0 }); return; }

      const existingIds = new Set(d.collections.map(c => c.id));
      for (const dc of DEFAULT_COLLECTIONS) {
        if (!existingIds.has(dc.id)) d.collections.push({ ...dc });
      }
      for (const bm of d.bookmarks) {
        if (!bm.hostname && bm.url) {
          try { bm.hostname = new URL(bm.url).hostname.replace('www.', ''); } catch {}
        }
      }

      const sorted = autoSortAll(d, true);
      chrome.storage.local.set({ stash_data: d }, () => sendResponse({ sorted }));
    });
    return true;
  }

  // Save a bookmark (from popup instant capture) and mirror to Chrome
  if (msg.action === 'saveBookmark') {
    const { bookmark } = msg;
    mirrorToChrome(bookmark).then(chromeId => {
      sendResponse({ chromeId });
    });
    return true;
  }

  // Delete a bookmark and remove from Chrome
  if (msg.action === 'deleteBookmark') {
    removeFromChrome(msg.chromeId).then(() => sendResponse({ success: true }));
    return true;
  }

  // Update bookmark title in Chrome
  if (msg.action === 'updateBookmarkInChrome') {
    updateInChrome(msg.chromeId, { title: msg.title, url: msg.url }).then(() => sendResponse({ success: true }));
    return true;
  }

  if (msg.action === 'trackClick') {
    chrome.storage.local.get(['stash_data'], (result) => {
      const d = result.stash_data;
      if (!d) return;
      const bm = d.bookmarks.find(b => b.id === msg.bookmarkId);
      if (bm) {
        bm.clickCount = (bm.clickCount || 0) + 1;
        bm.lastClickedAt = Date.now();
        chrome.storage.local.set({ stash_data: d });
      }
    });
    sendResponse({ success: true });
    return true;
  }

  if (msg.action === 'setReminder') {
    chrome.alarms.create('reminder_' + msg.bookmarkId, { when: msg.date });
    sendResponse({ success: true });
    return true;
  }

  if (msg.action === 'cancelReminder') {
    chrome.alarms.clear('reminder_' + msg.bookmarkId);
    sendResponse({ success: true });
    return true;
  }

  // Export data as JSON
  if (msg.action === 'exportData') {
    chrome.storage.local.get(['stash_data'], (result) => {
      sendResponse({ data: result.stash_data || null });
    });
    return true;
  }

  // Full re-sync with Chrome bookmarks
  if (msg.action === 'fullSync') {
    chrome.storage.local.get(['stash_data'], async (result) => {
      const d = result.stash_data;
      if (!d) { sendResponse({ added: 0 }); return; }
      const added = await fullSync(d);
      autoSortAll(d, true);
      chrome.storage.local.set({ stash_data: d }, () => sendResponse({ added }));
    });
    return true;
  }
});

// =============================================================================
// ALARMS (Reminders)
// =============================================================================

chrome.alarms.onAlarm.addListener((alarm) => {
  if (!alarm.name.startsWith('reminder_')) return;
  const bookmarkId = alarm.name.replace('reminder_', '');
  chrome.storage.local.get(['stash_data'], (result) => {
    const d = result.stash_data;
    if (!d) return;
    const bm = d.bookmarks.find(b => b.id === bookmarkId);
    if (!bm) return;

    chrome.notifications.create(alarm.name, {
      type: 'basic',
      iconUrl: 'icons/icon128.png',
      title: 'Stash Reminder',
      message: bm.title || bm.url,
      priority: 2
    });

    if (bm.reminder) {
      bm.reminder.notified = true;
      chrome.storage.local.set({ stash_data: d });
    }
  });
});

chrome.notifications.onClicked.addListener((notificationId) => {
  if (!notificationId.startsWith('reminder_')) return;
  const bookmarkId = notificationId.replace('reminder_', '');
  chrome.storage.local.get(['stash_data'], (result) => {
    const d = result.stash_data;
    if (!d) return;
    const bm = d.bookmarks.find(b => b.id === bookmarkId);
    if (bm) chrome.tabs.create({ url: bm.url });
  });
  chrome.notifications.clear(notificationId);
});
