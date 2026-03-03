// Stash v3 — Shared Keyboard Navigation System

class KeyboardNav {
  constructor(containerSelector, itemSelector, opts = {}) {
    this.container = null;
    this.containerSelector = containerSelector;
    this.itemSelector = itemSelector;
    this.focusIndex = -1;
    this.onOpen = opts.onOpen || null;
    this.onDelete = opts.onDelete || null;
    this.onSearch = opts.onSearch || null;
    this.onCommandPalette = opts.onCommandPalette || null;
    this.enabled = true;
    this._bound = this._handleKey.bind(this);
  }

  attach() {
    document.addEventListener('keydown', this._bound);
  }

  detach() {
    document.removeEventListener('keydown', this._bound);
    this.clearFocus();
  }

  enable() { this.enabled = true; }
  disable() { this.enabled = false; }

  getItems() {
    this.container = document.querySelector(this.containerSelector);
    if (!this.container) return [];
    return Array.from(this.container.querySelectorAll(this.itemSelector));
  }

  clearFocus() {
    const items = this.getItems();
    items.forEach(el => el.classList.remove('kb-focus'));
    this.focusIndex = -1;
  }

  setFocus(index) {
    const items = this.getItems();
    if (items.length === 0) return;

    // Clear previous
    items.forEach(el => el.classList.remove('kb-focus'));

    // Clamp
    this.focusIndex = Math.max(0, Math.min(index, items.length - 1));
    const el = items[this.focusIndex];
    if (el) {
      el.classList.add('kb-focus');
      el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  _handleKey(e) {
    if (!this.enabled) return;

    // Skip if user is typing in an input/textarea (unless it's a special key)
    const tag = e.target.tagName;
    const isInput = tag === 'INPUT' || tag === 'TEXTAREA' || e.target.isContentEditable;

    // Cmd+K / Ctrl+K — command palette (always active)
    if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
      e.preventDefault();
      if (this.onCommandPalette) this.onCommandPalette();
      return;
    }

    // Escape — close overlays
    if (e.key === 'Escape') {
      this.clearFocus();
      if (document.activeElement) document.activeElement.blur();
      return;
    }

    if (isInput) return;

    // / — focus search
    if (e.key === '/') {
      e.preventDefault();
      if (this.onSearch) this.onSearch();
      return;
    }

    const items = this.getItems();
    if (items.length === 0) return;

    // j — move down
    if (e.key === 'j' || e.key === 'ArrowDown') {
      e.preventDefault();
      this.setFocus(this.focusIndex + 1);
      return;
    }

    // k — move up
    if (e.key === 'k' || e.key === 'ArrowUp') {
      e.preventDefault();
      this.setFocus(this.focusIndex < 0 ? 0 : this.focusIndex - 1);
      return;
    }

    // o or Enter — open focused bookmark
    if (e.key === 'o' || e.key === 'Enter') {
      if (this.focusIndex >= 0 && items[this.focusIndex]) {
        e.preventDefault();
        if (this.onOpen) this.onOpen(items[this.focusIndex]);
      }
      return;
    }

    // d — delete focused bookmark
    if (e.key === 'd') {
      if (this.focusIndex >= 0 && items[this.focusIndex]) {
        e.preventDefault();
        if (this.onDelete) this.onDelete(items[this.focusIndex]);
      }
      return;
    }
  }
}

if (typeof window !== 'undefined') {
  window.KeyboardNav = KeyboardNav;
}
