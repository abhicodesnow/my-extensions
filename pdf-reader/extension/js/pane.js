// One scrolling view of the document. The reader has one, or two in split view, both showing the same PDF.
import '../pdfjs/pdf.min.mjs';
import { EventBus, LinkTarget, PDFFindController, PDFLinkService, PDFViewer, ScrollMode } from '../pdfjs/pdf_viewer.mjs';

class Links extends PDFLinkService {
  goToDestination(dest) { this.onLeave?.(); return super.goToDestination(dest); }
}

export class Pane {
  constructor(host, { onLeave, onUse }) {
    this.el = document.createElement('div'); this.el.className = 'pane';
    this.scroller = document.createElement('div'); this.scroller.className = 'scroller'; this.scroller.tabIndex = 0;
    this.pages = document.createElement('div'); this.pages.className = 'pdfViewer';
    this.scroller.append(this.pages); this.el.append(this.scroller); host.append(this.el);
    this.bus = new EventBus();
    this.links = new Links({ eventBus: this.bus, externalLinkTarget: LinkTarget.BLANK });
    this.links.onLeave = () => onLeave(this);
    this.finder = new PDFFindController({ eventBus: this.bus, linkService: this.links });
    this.viewer = new PDFViewer({
      container: this.scroller, viewer: this.pages, eventBus: this.bus, linkService: this.links, findController: this.finder,
      removePageBorders: true, imagesRightClickMinSize: 24, imageResourcesPath: 'pdfjs/images/', supportsPinchToZoom: true,
    });
    this.links.setViewer(this.viewer);
    this.bus.on('find', () => (this.hold = null)); // a search moves the page itself
    // A page changes size by a few pixels when it's drawn, which nudges everything below it. Put what you're reading back.
    this.scroller.addEventListener('scroll', () => { if (this.pdf) { const { page } = this.spot(); this.still = { page, y: this.offset(page), at: this.scroller.scrollTop }; } }, { passive: true });
    this.bus.on('pagerendered', () => {
      if (this.hold) return this.settle();
      const s = this.still, by = s && !this.zooming?.busy && this.scroller.scrollTop === s.at ? this.offset(s.page) - s.y : 0;
      if (by && Math.abs(by) < 20) this.scroller.scrollTop += by;
    });
    for (const type of ['pointerdown', 'focusin', 'wheel']) this.el.addEventListener(type, () => onUse(this), { passive: true, capture: true });
    // Until you do something yourself, the place it opened at is held while pages find their real sizes.
    for (const type of ['wheel', 'pointerdown', 'keydown', 'touchstart']) this.el.addEventListener(type, () => (this.hold = null), { passive: true, capture: true });
    // Fit-to-width follows the window; a fixed zoom keeps your place.
    let width = 0;
    new ResizeObserver(() => {
      if (!this.pdf || !this.ready || this.scroller.clientWidth === width) return;
      width = this.scroller.clientWidth;
      const hold = this.hold, spot = hold ?? this.spot(); // while it opens, pages have already moved a little: go by the place asked for
      if (!width) return;
      if (isNaN(this.viewer.currentScaleValue)) this.viewer.currentScaleValue = this.viewer.currentScaleValue;
      this.goTo(spot); this.hold = hold; this.viewer.update();
    }).observe(this.scroller);
  }

  view(n) { return this.viewer.getPageView(n - 1); }
  close() { this.ready = false; this.pdf = null; this.viewer.setDocument(null); this.el.remove(); }

  get single() { return this.viewer.scrollMode === ScrollMode.PAGE; }
  // spread: 0 one page, 1 two pages, 2 two pages with the cover on its own. single: one screen at a time instead of a long strip.
  layout({ spread = 0, single = false } = {}, spot = this.spot()) { this.shape = { spread, single }; if (!this.pdf) return; this.viewer.scrollMode = single ? ScrollMode.PAGE : ScrollMode.VERTICAL; this.viewer.spreadMode = spread; if (isNaN(this.viewer.currentScaleValue)) this.viewer.currentScaleValue = this.viewer.currentScaleValue; this.goTo({ ...spot, left: null }); }
  load(pdf, spot = {}) {
    this.pdf = pdf; this.ready = false;
    return new Promise((done) => {
      this.bus.on('pagesinit', () => {
        this.viewer.currentScaleValue = spot.scale ?? 'auto';
        if (this.shape && (this.shape.spread || this.shape.single)) this.layout(this.shape, spot);
        this.keepExtras();
        this.goTo(spot); this.hold = spot; this.ready = true; done();
        this.viewer.pagesPromise?.then(() => { this.settle(); setTimeout(() => { if (this.hold === spot) this.hold = null; }, 9000); }).catch(() => {});
      }, { once: true });
      this.viewer.setDocument(null);
      this.links.setDocument(pdf); this.viewer.setDocument(pdf);
    });
  }
  offset(n) { return (this.view(n)?.div.getBoundingClientRect().top ?? 0) - this.scroller.getBoundingClientRect().top; }
  settle(spot = this.hold) { if (!spot) return; const hold = this.hold; this.goTo(spot); this.hold = hold; }
  // PDF.js clears a page before drawing it at a new size. Highlights and untouched pictures stay through that, so nothing flickers.
  keepExtras() {
    for (let n = 1; n <= this.viewer.pagesCount; n++) {
      const view = this.view(n), reset = view.reset.bind(view);
      view.reset = (options) => { const mine = [...view.div.querySelectorAll(':scope > :is(.keep, .marks, .stickies, .shapes, .handles, .editor)')]; reset(options); if (view.div.querySelector(':scope > .canvasWrapper canvas')) view.div.append(...mine); };
    }
  }

  // Your exact place: a page and a point on it, in the PDF's own units, so it holds at any zoom or crop.
  spot(y = 0) {
    const box = this.scroller.getBoundingClientRect(), n = this.viewer.pagesCount;
    if (!n) return { page: 1 };
    if (this.single) { const p = this.viewer.currentPageNumber, v = this.view(p), q = v.div.getBoundingClientRect(), [left, top] = v.getPagePoint(box.left - q.left, box.top + y - q.top), value = this.viewer.currentScaleValue; return { page: p, left, top, scale: isNaN(value) ? value : this.viewer.currentScale }; }
    let lo = 1, hi = n;
    while (lo < hi) { const mid = (lo + hi) >> 1; if (this.view(mid).div.getBoundingClientRect().bottom - box.top > y) hi = mid; else lo = mid + 1; }
    const view = this.view(lo), r = view.div.getBoundingClientRect();
    const [left, top] = view.getPagePoint(box.left - r.left, box.top + y - r.top);
    const value = this.viewer.currentScaleValue;
    return { page: lo, left, top, scale: isNaN(value) ? value : this.viewer.currentScale };
  }
  // Scrolls a point of a page to `dy` pixels under the top. Without `top`: the start of the page.
  goTo({ page = 1, left, top }, dy = 0, smooth = false) {
    this.hold = null;
    const view = this.view(Math.min(Math.max(1, page), this.viewer.pagesCount));
    if (!view) return;
    if (this.single && this.viewer.currentPageNumber !== view.id) this.viewer.currentPageNumber = view.id;
    const box = this.scroller.getBoundingClientRect(), r = view.div.getBoundingClientRect();
    const [x, y] = top == null ? [null, -10] : view.viewport.convertToViewportPoint(left ?? 0, top);
    this.scroller.scrollTo({ top: this.scroller.scrollTop + r.top - box.top + y - dy, left: left == null ? this.scroller.scrollLeft : this.scroller.scrollLeft + r.left - box.left + x, behavior: smooth ? 'smooth' : 'instant' });
  }
  // How far down the whole document a point is, 0 to 1 (for the marks along the scroll bar).
  fraction(page, top) {
    const view = this.view(page); if (!view) return 0;
    if (this.single) return (page - 1) / this.viewer.pagesCount;
    const y = top == null ? 0 : view.viewport.convertToViewportPoint(0, top)[1];
    return (view.div.getBoundingClientRect().top - this.pages.getBoundingClientRect().top + y) / this.scroller.scrollHeight;
  }
  // The page under a point on the screen, and that point in PDF units.
  pointAt(clientX, clientY) {
    const div = document.elementsFromPoint(clientX, clientY).map((e) => e.closest('.page')).find((d) => d && this.pages.contains(d));
    if (!div) return null;
    const page = +div.dataset.pageNumber, view = this.view(page), r = div.getBoundingClientRect(), [x, y] = view.getPagePoint(clientX - r.left, clientY - r.top);
    return { page, view, x, y };
  }

  // Zooms smoothly so that PDF point (left, top) of a page ends up at the top left, `dx`/`dy` pixels in.
  zoomTo(scale, { page, left, top }, dx = 0, dy = 0, ms = 220) {
    const from = this.viewer.currentScale, view = () => this.view(page).div.getBoundingClientRect(), box = this.scroller.getBoundingClientRect();
    const place = () => { const r = view(), [x, y] = this.view(page).viewport.convertToViewportPoint(left, top); return [r.left - box.left + x, r.top - box.top + y]; };
    const [x0, y0] = place(), t0 = performance.now(), job = (this.zooming = { busy: true });
    return new Promise((done) => {
      const step = () => {
        if (this.zooming !== job) return done(false);
        const t = Math.min(1, ms ? (performance.now() - t0) / ms : 1), e = 1 - (1 - t) ** 3;
        this.viewer.updateScale({ scaleFactor: (from * (scale / from) ** e) / this.viewer.currentScale, drawingDelay: t < 1 ? 600 : -1 });
        if (t === 1) this.viewer.currentScale = scale;
        const [x, y] = place();
        this.scroller.scrollBy({ left: x - (x0 + (dx - x0) * e), top: y - (y0 + (dy - y0) * e), behavior: 'instant' });
        if (t < 1) requestAnimationFrame(step); else { setTimeout(() => (job.busy = false), 60); done(true); }
      };
      requestAnimationFrame(step);
    });
  }
}
