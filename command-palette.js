// Stash v3 — Command Palette (shared across popup, sidepanel, dashboard)

class CommandPalette {
  constructor(opts = {}) {
    this.bookmarks = [];
    this.collections = [];
    this.onOpen = opts.onOpen || null;
    this.onDelete = opts.onDelete || null;
    this.onCopyUrl = opts.onCopyUrl || null;
    this.onAddToCollection = opts.onAddToCollection || null;
    this.onClose = opts.onClose || null;
    this.isVisible = false;
    this.selectedIndex = 0;
    this.results = [];
    this.el = null;
    this._built = false;
  }

  build() {
    if (this._built) return;
    this._built = true;

    this.el = document.createElement('div');
    this.el.className = 'cmd-palette-overlay';
    this.el.innerHTML = `
      <div class="cmd-palette">
        <div class="cmd-search-row">
          <svg class="cmd-search-icon" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
          <input class="cmd-input" type="text" placeholder="Search bookmarks, actions..." autofocus>
          <kbd class="cmd-esc">Esc</kbd>
        </div>
        <div class="cmd-results"></div>
        <div class="cmd-footer">
          <span class="cmd-hint"><kbd>↑↓</kbd> navigate</span>
          <span class="cmd-hint"><kbd>↵</kbd> open</span>
          <span class="cmd-hint"><kbd>⌘⌫</kbd> delete</span>
        </div>
      </div>
    `;

    this.el.addEventListener('click', (e) => {
      if (e.target === this.el) this.hide();
    });

    // CSP-safe favicon error handler
    this.el.addEventListener('error', (e) => {
      if (e.target.tagName === 'IMG' && e.target.classList.contains('cmd-fav-img')) {
        e.target.style.display = 'none';
        const letterEl = e.target.nextElementSibling;
        if (letterEl) letterEl.style.display = 'grid';
      }
    }, true);

    const input = this.el.querySelector('.cmd-input');
    input.addEventListener('input', () => this._search(input.value));
    input.addEventListener('keydown', (e) => this._onKey(e));

    document.body.appendChild(this.el);
  }

  setData(bookmarks, collections) {
    this.bookmarks = bookmarks || [];
    this.collections = collections || [];
  }

  show() {
    this.build();
    this.isVisible = true;
    this.el.classList.add('visible');
    const input = this.el.querySelector('.cmd-input');
    input.value = '';
    input.focus();
    this.selectedIndex = 0;
    this._search('');
  }

  hide() {
    if (!this.el) return;
    this.isVisible = false;
    this.el.classList.remove('visible');
    if (this.onClose) this.onClose();
  }

  toggle() {
    if (this.isVisible) this.hide();
    else this.show();
  }

  _search(query) {
    const q = query.trim().toLowerCase();
    if (!q) {
      // Show recent bookmarks
      this.results = this.bookmarks.slice(0, 8).map(bm => ({
        type: 'bookmark',
        bookmark: bm,
        title: bm.title,
        subtitle: bm.hostname || bm.url,
        icon: bm.favicon
      }));
    } else {
      // Fuzzy match: split query into words, all must match
      const words = q.split(/\s+/);
      this.results = this.bookmarks
        .filter(bm => {
          const haystack = `${bm.title} ${bm.url} ${(bm.tags || []).join(' ')} ${bm.notes || ''}`.toLowerCase();
          return words.every(w => haystack.includes(w));
        })
        .slice(0, 12)
        .map(bm => ({
          type: 'bookmark',
          bookmark: bm,
          title: bm.title,
          subtitle: bm.hostname || bm.url,
          icon: bm.favicon
        }));
    }

    this.selectedIndex = 0;
    this._render();
  }

  _render() {
    const container = this.el.querySelector('.cmd-results');
    container.innerHTML = '';

    if (this.results.length === 0) {
      container.innerHTML = '<div class="cmd-empty">No results found</div>';
      return;
    }

    this.results.forEach((r, i) => {
      const el = document.createElement('div');
      el.className = 'cmd-result' + (i === this.selectedIndex ? ' cmd-selected' : '');
      el.dataset.index = i;

      const iconHtml = r.icon
        ? `<img class="cmd-result-icon cmd-fav-img" src="${r.icon}">`
        : '';
      const fallbackLetter = (r.subtitle || r.title || '?').charAt(0).toUpperCase();

      el.innerHTML = `
        <div class="cmd-result-fav">
          ${iconHtml}
          <div class="cmd-result-letter" ${r.icon ? 'style="display:none"' : ''}>${fallbackLetter}</div>
        </div>
        <div class="cmd-result-body">
          <div class="cmd-result-title">${this._esc(r.title)}</div>
          <div class="cmd-result-sub">${this._esc(r.subtitle)}</div>
        </div>
        <div class="cmd-result-actions">
          <button class="cmd-act" data-action="copy" title="Copy URL">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
          </button>
          <button class="cmd-act cmd-act-del" data-action="delete" title="Delete">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>
          </button>
        </div>
      `;

      el.addEventListener('click', (e) => {
        const action = e.target.closest('[data-action]')?.dataset.action;
        if (action === 'copy') {
          navigator.clipboard.writeText(r.bookmark.url);
          if (this.onCopyUrl) this.onCopyUrl(r.bookmark);
        } else if (action === 'delete') {
          if (this.onDelete) this.onDelete(r.bookmark);
          this.results.splice(i, 1);
          this._render();
        } else {
          if (this.onOpen) this.onOpen(r.bookmark);
          this.hide();
        }
      });

      container.appendChild(el);
    });
  }

  _onKey(e) {
    if (e.key === 'Escape') {
      e.preventDefault();
      this.hide();
      return;
    }

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      this.selectedIndex = Math.min(this.selectedIndex + 1, this.results.length - 1);
      this._render();
      return;
    }

    if (e.key === 'ArrowUp') {
      e.preventDefault();
      this.selectedIndex = Math.max(this.selectedIndex - 1, 0);
      this._render();
      return;
    }

    if (e.key === 'Enter') {
      e.preventDefault();
      const r = this.results[this.selectedIndex];
      if (r) {
        if (this.onOpen) this.onOpen(r.bookmark);
        this.hide();
      }
      return;
    }

    // Cmd+Backspace — delete selected
    if ((e.metaKey || e.ctrlKey) && e.key === 'Backspace') {
      e.preventDefault();
      const r = this.results[this.selectedIndex];
      if (r && this.onDelete) {
        this.onDelete(r.bookmark);
        this.results.splice(this.selectedIndex, 1);
        if (this.selectedIndex >= this.results.length) this.selectedIndex = this.results.length - 1;
        this._render();
      }
      return;
    }
  }

  _esc(s) {
    const d = document.createElement('div');
    d.textContent = s || '';
    return d.innerHTML;
  }
}

if (typeof window !== 'undefined') {
  window.CommandPalette = CommandPalette;
}
