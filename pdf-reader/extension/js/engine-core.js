// Everything that changes a PDF. Runs in a worker (engine.js), on MuPDF. Places are given in the PDF's own units, as everywhere in the reader.
export function createEngine(mupdf, { unicodeFont } = {}) {
  const { Matrix } = mupdf, enc = new TextEncoder();
  const NAMES = { highlight: 'Highlight', underline: 'Underline', strike: 'StrikeOut', squiggly: 'Squiggly', ink: 'Ink', rect: 'Square', ellipse: 'Circle', line: 'Line', arrow: 'Line', text: 'FreeText', callout: 'FreeText', note: 'Text', image: 'Stamp', stamp: 'Stamp', measure: 'PolyLine' };
  let doc = null, last = null, pass = '';

  function open(bytes, password = '') {
    const d = mupdf.Document.openDocument(bytes, 'application/pdf');
    if (d.needsPassword() && !d.authenticatePassword(password)) throw new Error('password');
    return d;
  }
  const save = (d, options = 'encrypt=none') => d.saveToBuffer(options).asUint8Array().slice();
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const toFitz = (page) => Matrix.invert(page.getTransform()); // PDF units to MuPDF's page space
  const point = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
  const box = (m, [x0, y0, x1, y1]) => { const a = point(m, x0, y0), b = point(m, x1, y1); return [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])]; };
  const num = (v) => +v.toFixed(3);

  // --- Drawing onto pages
  // The page as you see it: its visible box and turn. frame() makes (0, 0) the visible bottom left corner, upright.
  function frame(page) {
    const obj = page.getObject(), r = (((obj.getInheritable('Rotate').valueOf() || 0) % 360) + 360) % 360, b = (obj.getInheritable('CropBox').isArray() ? obj.getInheritable('CropBox') : obj.getInheritable('MediaBox')).asJS().map(Number);
    const [x0, y0, x1, y1] = [Math.min(b[0], b[2]), Math.min(b[1], b[3]), Math.max(b[0], b[2]), Math.max(b[1], b[3])];
    const cm = { 0: [1, 0, 0, 1, x0, y0], 90: [0, 1, -1, 0, x1, y0], 180: [-1, 0, 0, -1, x1, y1], 270: [0, -1, 1, 0, x0, y1] }[r];
    return { turn: r, w: r % 180 ? y1 - y0 : x1 - x0, h: r % 180 ? x1 - x0 : y1 - y0, cm };
  }
  const BASE = { 'sans': 'Helvetica', 'sans-bold': 'Helvetica-Bold', 'sans-italic': 'Helvetica-Oblique', 'sans-bold-italic': 'Helvetica-BoldOblique', 'serif': 'Times-Roman', 'serif-bold': 'Times-Bold', 'serif-italic': 'Times-Italic', 'serif-bold-italic': 'Times-BoldItalic', 'mono': 'Courier', 'mono-bold': 'Courier-Bold', 'mono-italic': 'Courier-Oblique', 'mono-bold-italic': 'Courier-BoldOblique' };
  // Text as PDF instructions. Western text uses the standard fonts; anything else (₹, ≤, Greek...) an embedded one.
  function writer(d) {
    const used = new Map();
    const fontFor = (style, text) => {
      const wide = [...text].some((c) => c.codePointAt(0) > 255 && !'–—‘’“”•…€™'.includes(c)), key = wide && unicodeFont ? 'unicode' : style in BASE ? style : 'sans';
      if (!used.has(key)) { const font = key === 'unicode' ? new mupdf.Font('DejaVuSans', unicodeFont()) : new mupdf.Font(BASE[key]); used.set(key, { key, font, name: `CR${used.size}${key.replace(/\W/g, '')}`, ref: key === 'unicode' ? d.addFont(font) : d.addSimpleFont(font, 'Latin'), }); }
      return used.get(key);
    };
    const WIN = { '–': 150, '—': 151, '‘': 145, '’': 146, '“': 147, '”': 148, '•': 149, '…': 133, '€': 128, '™': 153 };
    return {
      used,
      width(text, size, style) { const { font } = fontFor(style, text); return [...text].reduce((n, c) => n + font.advanceGlyph(font.encodeCharacter(c.codePointAt(0))), 0) * size; },
      show(text, size, style) {
        const f = fontFor(style, text), hex = f.key === 'unicode' ? [...text].map((c) => f.font.encodeCharacter(c.codePointAt(0)).toString(16).padStart(4, '0')).join('') : [...text].map((c) => (WIN[c] ?? (c.codePointAt(0) < 256 ? c.codePointAt(0) : 63)).toString(16).padStart(2, '0')).join('');
        return `/${f.name} ${num(size)} Tf <${hex}> Tj`;
      },
    };
  }
  // Adds instructions after what's on the page (or before it), leaving the existing content untouched.
  function append(d, page, content, { fonts, states, images } = {}, under = false) {
    const obj = page.getObject();
    let res = obj.getInheritable('Resources'); if (!res.isDictionary()) { res = d.newDictionary(); }
    const own = d.newDictionary(); res.forEach((v, k) => own.put(k, v)); // a page's own copy: resources are often shared between pages
    for (const [kind, items] of [['Font', fonts], ['ExtGState', states], ['XObject', images]]) if (items) { const old = own.get(kind), dict = d.newDictionary(); if (old.isDictionary()) old.forEach((v, k) => dict.put(k, v)); for (const [k, v] of items) dict.put(k, v); own.put(kind, dict); }
    obj.put('Resources', own);
    const list = d.newArray(), old = obj.get('Contents'), fresh = d.addStream(enc.encode(`q\n${content}\nQ\n`), {});
    if (under) list.push(fresh);
    list.push(d.addStream(enc.encode('q\n'), {}));
    if (old.isArray()) old.forEach((v) => list.push(v)); else if (!old.isNull()) list.push(old);
    list.push(d.addStream(enc.encode('\nQ\n'), {}));
    if (!under) list.push(fresh);
    obj.put('Contents', list);
  }
  const fontsOf = (w) => [...w.used.values()].map((f) => [f.name, f.ref]);

  // --- Forms: what was typed into the PDF's own fields in the viewer
  function fill(d, values) {
    if (!values?.length) return;
    const by = new Map(values.map((v) => [v.id, v.value]));
    for (let i = 0; i < d.countPages(); i++) for (const w of d.loadPage(i).getWidgets().sort((a, b) => (by.get(b.getObject().asIndirect()) === true) - (by.get(a.getObject().asIndirect()) === true))) {
      const id = w.getObject().asIndirect(); if (!by.has(id)) continue;
      const v = by.get(id), type = w.getFieldType();
      if (type === 'checkbox' || type === 'radiobutton') { const on = !/^Off$/.test(w.getObject().get('AS').valueOf()?.toString() ?? 'Off'); if (!!v !== on) w.toggle(); }
      else if (type === 'combobox' || type === 'listbox') w.setChoiceValue(String(Array.isArray(v) ? v[0] : v));
      else if (type === 'text') w.setTextValue(String(v ?? ''));
      w.update();
    }
  }

  // --- Markups to standard annotations
  const dict = (d, items) => { const o = d.newDictionary(); for (const [k, v] of items) o.put(k, v); return o; };
  // Written straight into the file, last of all: MuPDF would otherwise draw its own version when anything else changes.
  function look(d, a, matrix, bbox, res, content) { const o = a.getObject(), form = d.addStream(enc.encode(content), { Type: 'XObject', Subtype: 'Form' }); form.put('BBox', bbox); form.put('Matrix', matrix); form.put('Resources', res); o.put('AP', dict(d, [['N', form]])); o.delete('AS'); }
  const turnOf = (page) => ({ 0: [1, 0, 0, 1, 0, 0], 90: [0, 1, -1, 0, 0, 0], 180: [-1, 0, 0, -1, 0, 0], 270: [0, -1, 1, 0, 0, 0] })[frame(page).turn];
  const edgeOf = ({ box: [x0, y0, x1, y1], pts: [[px, py]] }) => (py >= y0 && py <= y1 || Math.abs(px - (x0 + x1) / 2) / (x1 - x0) > Math.abs(py - (y0 + y1) / 2) / (y1 - y0) ? [px < (x0 + x1) / 2 ? x0 : x1, (y0 + y1) / 2] : [(x0 + x1) / 2, py < (y0 + y1) / 2 ? y0 : y1]);
  // Typed text looks in the file just as it did in the reader: lines 1.2 apart, the first baseline 0.95 under the top, 2 points in.
  function drawText(d, page, a, k, color) {
    const { turn } = frame(page), pen = writer(d), c = color.map(num).join(' '), [x0, y0, x1, y1] = k.box, w = turn % 180 ? y1 - y0 : x1 - x0, h = turn % 180 ? x1 - x0 : y1 - y0, style = k.font || 'sans', out = [];
    k.text.split('\n').forEach((line, i) => { if (line) out.push(`BT ${c} rg 1 0 0 1 2 ${num(h - k.size * (0.95 + 1.2 * i))} Tm ${pen.show(line, k.size, style)} ET`); });
    let body = out.join('\n'), bbox = [0, 0, w, h], at = turnOf(page);
    if (k.kind === 'callout') { // page units, so the pointer can reach outside the box
      const t = k.width ?? 1, [px, py] = k.pts[0], [ex, ey] = edgeOf(k), ang = Math.atan2(ey - py, ex - px), tip = (s) => `${num(px + 5 * t * Math.cos(ang + s))} ${num(py + 5 * t * Math.sin(ang + s))}`, corner = { 0: [x0, y0], 90: [x1, y0], 180: [x1, y1], 270: [x0, y1] }[turn];
      body = `${c} RG ${c} rg ${num(t)} w ${num(px)} ${num(py)} m ${num(ex)} ${num(ey)} l S ${num(px)} ${num(py)} m ${tip(0.42)} l ${tip(-0.42)} l h f 1 1 1 rg ${num(x0)} ${num(y0)} ${num(x1 - x0)} ${num(y1 - y0)} re B q ${turnOf(page).slice(0, 4).join(' ')} ${corner.map(num).join(' ')} cm ${body} Q`;
      const g = 6 * t; bbox = [Math.min(x0, px) - g, Math.min(y0, py) - g, Math.max(x1, px) + g, Math.max(y1, py) + g]; at = [1, 0, 0, 1, 0, 0];
      const obj = a.getObject(); obj.put('Rect', bbox); obj.put('RD', [x0 - bbox[0], y0 - bbox[1], bbox[2] - x1, bbox[3] - y1]);
    }
    look(d, a, at, bbox, dict(d, [['Font', dict(d, fontsOf(pen))]]), body || ' ');
  }
  function quad([x0, y0, x1, y1], m) { const p = (x, y) => point(m, x, y); return [...p(x0, y0), ...p(x1, y0), ...p(x0, y1), ...p(x1, y1)]; }
  function annotate(d, marks, author) {
    for (const k of marks) {
      if (k.kind === 'redact' || k.page < 1 || k.page > d.countPages()) continue;
      const page = d.loadPage(k.page - 1), m = toFitz(page), type = k.kind === 'measure' && k.mode === 'area' ? 'Polygon' : k.kind === 'measure' && k.pts.length === 2 ? 'Line' : NAMES[k.kind] ?? 'Highlight', a = page.createAnnotation(type), color = rgb(k.hex); let last = null;
      if (k.rects) a.setQuadPoints(k.rects.map((r) => quad([r[0], Math.max(r[1], r[3]), r[2], Math.min(r[1], r[3])], m)));
      else if (type === 'Ink') a.setInkList(k.paths.map((p) => p.map(([x, y]) => point(m, x, y))));
      else if (type === 'Line') { const [p, q] = k.pts; a.setLine(point(m, ...p), point(m, ...q)); if (k.kind === 'arrow') a.setLineEndingStyles('None', 'ClosedArrow'); if (k.kind === 'measure') a.setLineEndingStyles('Butt', 'Butt'); }
      else if (type === 'PolyLine' || type === 'Polygon') a.setVertices(k.pts.map((p) => point(m, ...p)));
      else if (type === 'Text') { const [x, y] = point(m, k.x, k.y); a.setRect([x - 10, y - 10, x + 10, y + 10]); a.setIcon('Note'); }
      else a.setRect(box(m, k.box));
      if (type === 'FreeText') {
        a.setDefaultAppearance(k.font?.startsWith('serif') ? 'TiRo' : k.font?.startsWith('mono') ? 'Cour' : 'Helv', k.size, color); a.setBorderWidth(k.kind === 'callout' ? k.width ?? 1 : 0); a.setContents(k.text);
        if (k.kind === 'callout') { a.setIntent('FreeTextCallout'); a.setCalloutLine([point(m, ...k.pts[0]), point(m, ...edgeOf(k))]); a.setCalloutStyle('ClosedArrow'); }
        a.getObject().put('Rotate', frame(page).turn);
      } else if (type === 'Stamp') {
        const turned = frame(page).turn % 180, [x0, y0, x1, y1] = k.box, w = turned ? y1 - y0 : x1 - x0, h = turned ? x1 - x0 : y1 - y0, res = d.newDictionary(); let s;
        if (k.kind === 'image') { const x = d.newDictionary(); x.put('Im', d.addImage(new mupdf.Image(k.png))); res.put('XObject', x); s = `q ${num(w)} 0 0 ${num(h)} 0 0 cm /Im Do Q`; }
        else { // a frame, the word, and the date and time
          const pen = writer(d), c = color.map(num).join(' '), big = Math.min(h * 0.44, (w * 0.84) / pen.width(k.text, 1, 'sans-bold')), small = Math.min(h * 0.2, (w * 0.86) / Math.max(0.1, pen.width(k.sub || ' ', 1, 'sans')));
          s = `${c} RG ${c} rg ${num(h * 0.05)} w ${num(h * 0.05)} ${num(h * 0.05)} ${num(w - h * 0.1)} ${num(h - h * 0.1)} re S BT 1 0 0 1 ${num((w - pen.width(k.text, big, 'sans-bold')) / 2)} ${num(h * (k.sub ? 0.45 : 0.34))} Tm ${pen.show(k.text, big, 'sans-bold')} ET` + (k.sub ? ` BT 1 0 0 1 ${num((w - pen.width(k.sub, small, 'sans')) / 2)} ${num(h * 0.17)} Tm ${pen.show(k.sub, small, 'sans')} ET` : '');
          res.put('Font', dict(d, fontsOf(pen)));
        }
        last = () => { a.getObject().put('Rect', k.box); look(d, a, turnOf(page), [0, 0, w, h], res, s); }; a.setContents(k.kind === 'image' ? '' : [k.text, k.sub].filter(Boolean).join(' · '));
      } else {
        a.setColor(color); if (k.fill && a.hasInteriorColor()) a.setInteriorColor(rgb(k.fill));
        if (k.width && a.hasBorder()) a.setBorderWidth(k.width);
        if (k.kind === 'arrow') a.setInteriorColor(color);
      }
      if (k.opacity != null && k.opacity < 1 && type !== 'FreeText') a.setOpacity(k.opacity);
      if (type !== 'FreeText' && type !== 'Stamp') a.setContents(k.kind === 'measure' ? [k.label, k.note].filter(Boolean).join(' · ') : k.note ?? '');
      else if (k.note) a.setSubject(k.note);
      try { a.setAuthor(author || ''); } catch {} // some kinds have no author
      k.at ||= Date.now(); a.setCreationDate(new Date(k.at)); a.setModificationDate(new Date(k.at)); a.setFlags(4); // printed too
      const obj = a.getObject(), { png, page: _, resolved, ...rest } = k; obj.put('NM', d.newString(k.id)); // and how it was made, for editing it here again: a standard annotation can't say all of it
      if (!png || png.length < 2e6) { obj.put('CRdata', d.newString(JSON.stringify(rest))); if (png) obj.put('CRpng', d.addStream(png, {})); }
      a.update(); if (type === 'FreeText') drawText(d, page, a, k, color); last?.();
      if (k.resolved) { // the standard way to say "done": a hidden reply carrying the state
        const page0 = page.getObject(), reply = d.addObject({ Type: 'Annot', Subtype: 'Text' }); reply.put('Rect', [0, 0, 0, 0]); reply.put('IRT', obj); reply.put('F', 30); reply.put('State', d.newString('Completed')); reply.put('StateModel', d.newString('Review')); reply.put('Contents', d.newString('Resolved')); reply.put('P', page0);
        page0.get('Annots').push(reply);
      }
    }
  }
  // The other way: takes the markups we can edit out of a file, to go on working with them.
  const KINDS = { Highlight: 'highlight', Underline: 'underline', StrikeOut: 'strike', Squiggly: 'squiggly', Ink: 'ink', Square: 'rect', Circle: 'ellipse', Line: 'line', Text: 'note', FreeText: 'text' };
  function takeAnnotations(d) {
    const out = [], hex = (c) => `#${(c?.length === 1 ? [c[0], c[0], c[0]] : c?.length === 3 ? c : [1, 0.85, 0.3]).map((v) => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
    for (let i = 0; i < d.countPages(); i++) {
      const page = d.loadPage(i), back = page.getTransform(), P = (p) => point(back, p[0], p[1]), done = new Set(), drop = [];
      const list = page.getAnnotations();
      for (const a of list) { const o = a.getObject(); if (o.get('State').isString() && o.get('IRT').isIndirect()) { if (o.get('State').asString() === 'Completed') done.add(o.get('IRT').asIndirect()); drop.push(a); } }
      for (const a of list) {
        const kind = KINDS[a.getType()], o = a.getObject();
        if (o.get('CRdata').isString() && !drop.includes(a)) try { // unless another program changed it since
          const own = JSON.parse(o.get('CRdata').asString()), png = o.get('CRpng'); if (Math.abs(a.getModificationDate().getTime() - (own.at || 0)) < 2000) { out.push({ ...own, page: i + 1, resolved: done.has(o.asIndirect()) || undefined, ...(png.isStream() ? { png: png.readStream().asUint8Array().slice() } : {}) }); drop.push(a); continue; }
        } catch { /* read it as anyone's */ }
        if (!kind || drop.includes(a) || o.get('IRT').isIndirect() || a.getFlags() & 2) continue;
        const [bx0, by0, bx1, by1] = box(back, a.hasRect() ? a.getRect() : a.getBounds()), when = a.getModificationDate()?.getTime?.(), at = when > 0 ? when : Date.now();
        const k = { id: o.get('NM').isString() && /^[\w-]{4,40}$/.test(o.get('NM').asString()) ? o.get('NM').asString() : `f${o.asIndirect()}`, kind, page: i + 1, note: kind === 'text' ? '' : a.getContents() ?? '', hex: hex(a.getColor()), at, opacity: kind === 'highlight' ? 1 : a.getOpacity(), resolved: done.has(o.asIndirect()) || undefined };
        if (a.hasQuadPoints()) { k.rects = a.getQuadPoints().map((q) => { const ps = [0, 2, 4, 6].map((n) => P([q[n], q[n + 1]])), xs = ps.map((p) => p[0]), ys = ps.map((p) => p[1]); return [Math.min(...xs), Math.max(...ys), Math.max(...xs), Math.min(...ys)]; }); k.text = ''; if (!k.rects.length) continue; }
        else if (kind === 'ink') k.paths = a.getInkList().map((s) => s.map((p) => P(p)));
        else if (kind === 'line') { k.pts = a.getLine().map(P); const e = a.getLineEndingStyles(); if (/Arrow/.test(e.end)) k.kind = 'arrow'; if (e.start === 'Butt') continue; }
        else if (kind === 'note') { k.x = (bx0 + bx1) / 2; k.y = (by0 + by1) / 2; }
        else k.box = [bx0, by0, bx1, by1];
        if (kind === 'text') { if (a.getIntent?.() === 'FreeTextCallout') continue; const f = a.getDefaultAppearance(); k.text = a.getContents(); k.size = f.size || 12; k.hex = hex(f.color); k.font = /Ti/.test(f.font) ? 'serif' : /Co/.test(f.font) ? 'mono' : 'sans'; }
        if (a.hasBorder()) k.width = a.getBorderWidth(); if (a.hasInteriorColor() && a.getInteriorColor()?.length === 3 && k.kind !== 'arrow') k.fill = hex(a.getInteriorColor());
        out.push(k); drop.push(a);
      }
      for (const a of drop) page.deleteAnnotation(a);
    }
    return out;
  }

  // --- Making files smaller
  function shrink(d, { dpi, quality }) {
    const shown = new Map(); // how large each picture (by its pixel size) is really shown, in inches
    for (let i = 0; i < d.countPages(); i++) {
      const note = (image, m) => { const key = `${image.getWidth()}x${image.getHeight()}`, w = Math.hypot(m[0], m[1]) / 72, h = Math.hypot(m[2], m[3]) / 72, s = shown.get(key) ?? [0, 0]; shown.set(key, [Math.max(s[0], w), Math.max(s[1], h)]); };
      const dev = new mupdf.Device({ fillImage: (im, m) => note(im, m), fillImageMask: (im, m) => note(im, m), clipImageMask: (im, m) => note(im, m) }); d.loadPage(i).run(dev, Matrix.identity); dev.close();
    }
    let count = 0;
    for (let n = 1, total = d.countObjects(); n < total; n++) {
      let ref; try { ref = d.newIndirect(n); if (!ref.isStream() || ref.get('Subtype').valueOf() !== 'Image' && String(ref.get('Subtype')) !== '/Image') continue; } catch { continue; }
      if (ref.get('ImageMask').valueOf() === true || ref.get('BitsPerComponent').valueOf() === 1) continue; // already black and white
      try {
        const image = d.loadImage(ref), w = image.getWidth(), h = image.getHeight(), size = shown.get(`${w}x${h}`); if (w * h < 5000) continue;
        const k = size?.[0] ? Math.min(1, Math.max((size[0] * dpi) / w, (size[1] * dpi) / h)) : 1, W = Math.max(1, Math.round(w * k)), H = Math.max(1, Math.round(h * k));
        const cs = image.getColorSpace(), grey = cs?.isGray?.() ?? cs?.getNumberOfComponents?.() === 1, space = grey ? mupdf.ColorSpace.DeviceGray : mupdf.ColorSpace.DeviceRGB;
        const pix = new mupdf.Pixmap(space, [0, 0, W, H], false); pix.clear(255); const dev = new mupdf.DrawDevice(Matrix.identity, pix); dev.fillImage(image, [W, 0, 0, H, 0, 0], 1); dev.close();
        const jpeg = pix.asJPEG(quality, false), was = ref.readRawStream().getLength(); if (jpeg.length > was * 0.92) continue;
        const mask = ref.get('SMask'); ref.writeRawStream(jpeg);
        for (const key of ['DecodeParms', 'Decode', 'Matte', 'Intent']) ref.delete(key);
        ref.put('Filter', d.newName('DCTDecode')); ref.put('Width', W); ref.put('Height', H); ref.put('BitsPerComponent', 8); ref.put('ColorSpace', d.newName(grey ? 'DeviceGray' : 'DeviceRGB')); if (mask.isIndirect()) ref.put('SMask', mask); count++;
      } catch { /* a picture in some odd format stays as it is */ }
    }
    d.getTrailer().get('Root').delete('PieceInfo'); d.getTrailer().get('Root').delete('Metadata');
    return count;
  }

  const roman = (n) => [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']].reduce((s, [v, r]) => { while (n >= v) { s += r; n -= v; } return s; }, '');
  const PAPER = (kind, w, h) => { const out = [], gap = kind === 'grid' ? 14.17 : 24; if (kind === 'blank') return ''; for (let y = h - (kind === 'grid' ? gap : 72); y > gap; y -= gap) out.push(`${kind === 'grid' ? 0 : 40} ${num(y)} m ${num(kind === 'grid' ? w : w - 40)} ${num(y)} l`); if (kind === 'grid') for (let x = gap; x < w; x += gap) out.push(`${num(x)} 0 m ${num(x)} ${num(h)} l`); return `0.75 0.8 0.88 RG 0.5 w ${out.join(' ')} S`; };

  // --- The operations. Those that change the document may return { map }: for each new page, the old page number (or 0).
  const ops = {
    // order: [{ page: 3, turn: 90 }, ...] in the new order; a page may appear twice, and pages left out are deleted
    arrange(d, { order }) {
      const turns = order.map(({ page, turn = 0 }) => [((d.loadPage(page - 1).getObject().getInheritable('Rotate').valueOf() || 0) + turn + 360) % 360, turn]);
      if (order.some((o, i) => o.page !== i + 1) || order.length !== d.countPages()) {
        const twice = new Set(), list = [];
        for (const { page } of order) { if (twice.has(page)) { d.graftPage(-1, open(save(d)), page - 1); list.push(d.countPages() - 1); } else { twice.add(page); list.push(page - 1); } } // a true copy, so the two can be edited apart
        d.rearrangePages(list);
      }
      turns.forEach(([r, turn], i) => { if (turn) d.loadPage(i).getObject().put('Rotate', r); });
      return { map: order.map((o) => o.page) };
    },
    insert(d, { at, files, papers }) { // at: 0 = before the first page
      const total = d.countPages(), like = frame(d.loadPage(Math.max(0, Math.min(total - 1, at - 1)))); let n = at;
      for (const f of files ?? []) {
        if (f.type === 'pdf') { const src = open(f.bytes, f.password); const g = d.newGraftMap(); for (let i = 0; i < src.countPages(); i++) g.graftPage(n++, src, i); }
        else { const image = new mupdf.Image(f.bytes), k = Math.min(like.w / image.getWidth(), like.h / image.getHeight()), w = image.getWidth() * k, h = image.getHeight() * k; d.insertPage(n++, d.addPage([0, 0, like.w, like.h], 0, { XObject: { Im: d.addImage(image) } }, `q ${num(w)} 0 0 ${num(h)} ${num((like.w - w) / 2)} ${num((like.h - h) / 2)} cm /Im Do Q`)); }
      }
      for (const kind of papers ?? []) d.insertPage(n++, d.addPage([0, 0, like.w, like.h], 0, {}, PAPER(kind, like.w, like.h) || ' '));
      const added = n - at; return { map: Array.from({ length: total + added }, (_, i) => (i < at ? i + 1 : i < at + added ? 0 : i + 1 - added)), added };
    },
    // Page numbers, headers, footers, Bates numbers, watermarks. {page} {pages} {roman} {bates} {date} are filled in.
    stamp(d, { pages, header, footer, watermark, size = 10, hex = '#333333', start = 1, digits = 6, margin = 28 }) {
      const [r, g, b] = rgb(hex).map(num), total = d.countPages(), date = new Date().toLocaleDateString();
      pages.forEach((n, i) => {
        const page = d.loadPage(n - 1), f = frame(page), pen = writer(d), fill = (t) => t.replace(/\{page\}/g, n).replace(/\{pages\}/g, total).replace(/\{roman\}/g, roman(n)).replace(/\{bates\}/g, String(start + i).padStart(digits, '0')).replace(/\{date\}/g, date), out = [`${f.cm.map(num).join(' ')} cm`], states = [];
        for (const [line, y] of [[header, f.h - margin], [footer, margin - size * 0.3]]) (line ?? []).forEach((t, k) => { if (!t) return; const s = fill(t), w = pen.width(s, size, 'sans'), x = k === 0 ? margin : k === 1 ? (f.w - w) / 2 : f.w - margin - w; out.push(`${r} ${g} ${b} rg BT 1 0 0 1 ${num(x)} ${num(y)} Tm ${pen.show(s, size, 'sans')} ET`); });
        if (watermark?.text) {
          const angle = ((watermark.angle ?? 45) * Math.PI) / 180, c = Math.cos(angle), s = Math.sin(angle), unit = pen.width(watermark.text, 1, 'sans-bold'), big = watermark.size || Math.min(140, (Math.min(f.w / Math.max(0.2, Math.abs(c)), f.h / Math.max(0.2, Math.abs(s))) * 0.72) / unit), w = unit * big;
          states.push(['CRw', d.addObject({ Type: 'ExtGState', ca: watermark.opacity ?? 0.16 })]); const [wr, wg, wb] = rgb(watermark.hex ?? '#d02020').map(num);
          out.push(`/CRw gs ${wr} ${wg} ${wb} rg BT ${num(c)} ${num(s)} ${num(-s)} ${num(c)} ${num(f.w / 2 - (w / 2) * c + big * 0.35 * s)} ${num(f.h / 2 - (w / 2) * s - big * 0.35 * c)} Tm ${pen.show(watermark.text, big, 'sans-bold')} ET`);
        }
        append(d, page, out.join('\n'), { fonts: fontsOf(pen), states });
      });
    },
    // Real redaction: text, pictures and lines under the boxes are taken out of the file, then the boxes are painted.
    redact(d, { boxes }) {
      const under = (n, m, q) => boxes.some((b) => { if (b.page !== n) return false; const r = box(m, b.box); return q[0] < r[2] && q[2] > r[0] && q[1] < r[3] && q[3] > r[1]; });
      for (const n of new Set(boxes.map((b) => b.page))) {
        const page = d.loadPage(n - 1), m = toFitz(page);
        for (const b of boxes) if (b.page === n) { const a = page.createAnnotation('Redact'), r = box(m, b.box); a.setRect(r); a.setQuadPoints([[r[0], r[1], r[2], r[1], r[0], r[3], r[2], r[3]]]); a.update(); }
        page.applyRedactions(true, 2, 2, 0); // pictures: blank just the covered pixels; lines: remove if touched; text: remove
        for (const a of page.getAnnotations()) if (under(n, m, a.getBounds())) page.deleteAnnotation(a); // comments on it would give it away
        for (const w of page.getWidgets()) if (under(n, m, w.getBounds())) { for (let o = w.getObject(); o?.isDictionary?.() && !o.isNull(); o = o.get('Parent')) for (const key of ['V', 'DV', 'RV', 'Opt']) o.delete(key); page.deleteAnnotation(w); }
        page.getObject().delete('Thumb');
      }
      const gone = new Set([...new Set(boxes.map((b) => b.page))].map((n) => d.findPage(n - 1).asIndirect()));
      for (let i = 1, total = d.countObjects(); i < total; i++) try { const o = d.newIndirect(i); if (o.isDictionary() && o.get('Pg').isIndirect() && gone.has(o.get('Pg').asIndirect())) for (const key of ['ActualText', 'Alt', 'E', 'T']) o.delete(key); } catch {} // text kept for screen readers
      // The document's own description can repeat what was on the page.
      const root = d.getTrailer().get('Root'); root.delete('Metadata');
    },
    // Replaces a line of text: the old words are really removed, then new ones written on the same baseline.
    replace(d, { page: n, box: b, text, x, y, size, font, hex, patch, remove = true }) {
      const page = d.loadPage(n - 1), m = toFitz(page);
      if (remove) { const a = page.createAnnotation('Redact'), r = box(m, b); a.setRect(r); a.setQuadPoints([[r[0], r[1], r[2], r[1], r[0], r[3], r[2], r[3]]]); a.update(); page.applyRedactions(false, 0, 0, 0); }
      const pen = writer(d), c = rgb(hex).map(num).join(' '), out = [];
      if (patch) out.push(`${rgb(patch).map(num).join(' ')} rg ${num(b[0])} ${num(b[1])} ${num(b[2] - b[0])} ${num(b[3] - b[1])} re f`); // on a scan there's nothing to remove, so it's covered
      const f = frame(page), inv = Matrix.invert(f.cm), at = point(inv, x, y); out.push(`${f.cm.map(num).join(' ')} cm`);
      text.split('\n').forEach((line, i) => { if (line) out.push(`${c} rg BT 1 0 0 1 ${num(at[0])} ${num(at[1] - i * size * 1.2)} Tm ${pen.show(line, size, font)} ET`); });
      append(d, d.loadPage(n - 1), out.join('\n'), { fonts: fontsOf(pen) });
    },
    // An invisible text layer over scanned pages: words with their places, stretched to fit.
    layer(d, { pages }) {
      for (const { page: n, words } of pages) { const page = d.loadPage(n - 1), pen = writer(d), out = [`${frame(page).cm.map(num).join(' ')} cm 3 Tr`];
        for (const w of words) { const size = Math.max(3, w.h), wide = pen.width(w.text, size, 'sans') || 1; out.push(`BT 1 0 0 1 ${num(w.x)} ${num(w.y)} Tm ${num((w.w / wide) * 100)} Tz ${pen.show(`${w.text} `, size, 'sans')} ET`); }
        append(d, page, out.join('\n'), { fonts: fontsOf(pen) }); }
    },
    meta(d, { info }) { for (const [k, v] of Object.entries(info)) d.setMetaData(`info:${k}`, v); d.getTrailer().get('Root').delete('Metadata'); },
    attach(d, { add, remove }) { if (add) d.insertEmbeddedFile(add.name, d.addEmbeddedFile(add.name, add.type || 'application/octet-stream', add.bytes, new Date(), new Date(), true)); if (remove) d.deleteEmbeddedFile(remove); },
    take(d) { return { marks: takeAnnotations(d) }; },
  };

  return {
    load({ bytes, password }) { doc = open(bytes, password); last = bytes; pass = password; return { pages: doc.countPages(), locked: !!doc.getTrailer().get('Encrypt')?.isDictionary?.() }; },
    // Runs one operation. If it fails halfway, the document is as it was before.
    run({ op, args, forms }) {
      try { fill(doc, forms); const rest = ops[op](doc, args) ?? {}, out = save(doc); doc = open(last = out.slice()); return { bytes: out, ...rest }; } catch (e) { doc = open(last, pass); throw e; }
    },
    // The file to save: markups written in as standard annotations (or painted onto the page), and locked if asked.
    export({ marks = [], forms, flat, author, protect, pages, smaller, from }) {
      const d = open(save(doc)); fill(d, forms); annotate(d, marks, author); if (flat) d.bake(true, true);
      let out = d;
      if (pages) { out = new mupdf.PDFDocument(); const g = out.newGraftMap(); for (const n of pages) g.graftPage(-1, d, n - 1); }
      if (smaller) shrink(out, smaller);
      const about = out.getTrailer().get('Info'); if (about.isDictionary()) about.delete('CleanReader');
      if (from) out.setMetaData('info:CleanReader', `${from}:${crypto.randomUUID().slice(0, 8)}`); // so the reader knows its own files again
      const id = out.newArray(), fresh = () => out.newByteString(crypto.getRandomValues(new Uint8Array(16))), old = out.getTrailer().get('ID'); id.push(old.isArray() && !pages ? old.get(0) : fresh()); id.push(fresh()); out.getTrailer().put('ID', id); // a new version of the file
      const lock = protect && (protect.user || protect.owner || protect.deny?.length) ? `encrypt=aes-256,user-password=${protect.user ?? ''},owner-password=${protect.owner || crypto.randomUUID()},permissions=${-1 - (protect.deny ?? []).reduce((n, k) => n | { print: 4 | 2048, edit: 8 | 32 | 1024, copy: 16 }[k], 0)}` : 'encrypt=none';
      if (/,/.test(`${protect?.user ?? ''}${protect?.owner ?? ''}`)) throw new Error('A password can’t contain a comma.');
      return save(out, `garbage=compact,compress,${smaller ? 'compress-fonts,' : ''}objstms,${lock}`);
    },
    info() {
      const meta = {}; for (const k of ['Title', 'Author', 'Subject', 'Keywords', 'Creator', 'Producer', 'CreationDate', 'ModDate']) meta[k] = doc.getMetaData(`info:${k}`) ?? '';
      const fonts = new Map(), sizes = new Map(), look = (res, deep = 0) => { if (!res?.isDictionary?.() || deep > 3) return; const f = res.get('Font'); if (f.isDictionary()) f.forEach((v) => { const name = v.get('BaseFont').isName() ? v.get('BaseFont').asName() : 'Unnamed', kid = v.get('DescendantFonts').isArray() ? v.get('DescendantFonts').get(0) : v, desc = kid.get('FontDescriptor'); fonts.set(name, { name: name.replace(/^[A-Z]{6}\+/, ''), type: v.get('Subtype').isName() ? v.get('Subtype').asName() : '', embedded: desc.isDictionary() && ['FontFile', 'FontFile2', 'FontFile3'].some((k) => !desc.get(k).isNull()) }); }); const x = res.get('XObject'); if (x.isDictionary()) x.forEach((v) => look(v.get('Resources'), deep + 1)); };
      for (let i = 0; i < doc.countPages(); i++) { const page = doc.loadPage(i), f = frame(page), k = `${Math.round(f.w)}x${Math.round(f.h)}`; sizes.set(k, (sizes.get(k) ?? 0) + 1); if (i < 300) look(page.getObject().getInheritable('Resources')); }
      const files = Object.entries(doc.getEmbeddedFiles()).map(([name, ref]) => { const p = doc.getFilespecParams(ref); return { name, size: doc.getEmbeddedFileContents(ref)?.getLength() ?? 0, type: p?.mimetype }; });
      return { version: doc.getVersion() / 10, meta, fonts: [...fonts.values()], sizes: [...sizes].map(([k, n]) => ({ w: +k.split('x')[0], h: +k.split('x')[1], n })), files };
    },
    file({ name }) { const ref = doc.getEmbeddedFiles()[name]; return doc.getEmbeddedFileContents(ref)?.asUint8Array().slice(); },
  };
}
