import { Extension } from 'resource:///org/gnome/shell/extensions/extension.js';

// Ordinary browser windows end with the browser's name. Floating ones show only the page's title.
const isFloating = (w) => /^(brave|google-chrome|chromium)(-browser)?$/i.test(w.get_wm_class() ?? '')
  && Boolean(w.title) && !/ - (Brave|Google Chrome|Chromium)$|^DevTools/.test(w.title);

export default class PopOutOnTop extends Extension {
  enable() {
    this._raised = new Set();
    global.display.connectObject('window-created', (_, w) => this._watch(w), this);
    for (const actor of global.get_window_actors()) this._watch(actor.meta_window);
  }

  _watch(w) {
    const update = () => {
      const floating = isFloating(w);
      if (floating === this._raised.has(w)) return; // so you can still turn it off for one window
      if (floating) { this._raised.add(w); w.make_above(); } else { this._raised.delete(w); w.unmake_above(); }
    };
    w.connectObject('notify::title', update, 'notify::wm-class', update, 'unmanaging', () => this._raised.delete(w), this);
    update();
  }

  disable() {
    global.display.disconnectObject(this);
    for (const actor of global.get_window_actors()) actor.meta_window.disconnectObject(this);
    for (const w of this._raised) w.unmake_above();
    this._raised = null;
  }
}
