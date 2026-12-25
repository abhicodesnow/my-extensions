// Writes a small paper to test with: 8 pages, wide margins, two columns on pages 2-5, bold headings without an outline,
// links to a figure and a reference, a colour photo, a black-on-white drawing, and a wide line on page 6 that a careless crop would cut.
const LOREM = 'reading long papers on a small screen is tiring because the margins waste space and the text is tiny so good tools help';
export function paper({ outline = false, salt = '' } = {}) {
  const objs = []; const add = (body) => objs.push(body) && objs.length; const reserve = () => objs.push(null) && objs.length;
  const stream = (dict, data) => Buffer.concat([Buffer.from(`<<${dict}/Length ${data.length}>>\nstream\n`), Buffer.from(data), Buffer.from('\nendstream')]);
  const catalog = reserve(), pages = reserve(), F = add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'), B = add('<</Type/Font/Subtype/Type1/BaseFont/Helvetica-Bold>>');
  const photo = Buffer.alloc(80 * 60 * 3); for (let y = 0; y < 60; y++) for (let x = 0; x < 80; x++) photo.set([200 - y * 2, 60 + x, 90 + y * 2], (y * 80 + x) * 3);
  const drawing = Buffer.alloc(80 * 60, 255); for (let i = 0; i < 60; i++) { drawing[i * 80 + 10] = 0; drawing[30 * 80 + i] = 0; }
  const im1 = add(stream('/Type/XObject/Subtype/Image/Width 80/Height 60/ColorSpace/DeviceRGB/BitsPerComponent 8', photo)), im2 = add(stream('/Type/XObject/Subtype/Image/Width 80/Height 60/ColorSpace/DeviceGray/BitsPerComponent 8', drawing));
  const ids = Array.from({ length: 8 }, reserve), T = (x, y, s, size = 10, font = 'F') => `BT /${font} ${size} Tf ${x} ${y} Td (${s.replace(/([()\\])/g, '\\$1')}) Tj ET\n`;
  const para = (x, y, rows, chars, tag) => Array.from({ length: rows }, (_, i) => T(x, y - i * 14, `${tag}${i + 1} ${LOREM.slice((i * 7) % 40)} ${LOREM}`.slice(0, chars))).join('');
  const heads = { 1: '1 Introduction', 2: '2 Method', 3: '2.1 Details', 5: '3 Results', 7: '4 Conclusion' };
  ids.forEach((id, k) => {
    const n = k + 1; let c = '', annots = '';
    if (n === 1) c += T(120, 650, 'A Paper About Reading', 22, 'B') + salt;
    if (heads[n]) c += T(100, 600, heads[n], 14, 'B');
    if (n >= 2 && n <= 5) c += para(100, 575, 34, 42, `L${n}.`) + para(320, 575, 34, 42, `R${n}.`);
    else c += para(100, 575, 30, 88, `S${n}.`);
    if (n === 1) { c += T(100, 140, 'See Figure 1 and reference [7] for more. The word zebra is here.'); annots = `/Annots[<</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[120 136 162 150]/Dest[${ids[6]} 0 R/XYZ 100 158 null]>><</Type/Annot/Subtype/Link/Border[0 0 0]/Rect[180 136 240 150]/Dest(ref7)>>]`; }
    if (n === 4) c += T(100, 85, 'zebra zebra'); if (n === 6) c += T(30, 100, 'W'.repeat(56), 10) + T(100, 60, 'zebra');
    if (n === 7) c = T(100, 600, heads[7], 14, 'B') + 'q 260 0 0 195 150 170 cm /I1 Do Q\n' + 'q 160 0 0 120 210 420 cm /I2 Do Q\n' + T(100, 150, 'Figure 1. A colourful photo of nothing in particular.');
    c += T(300, 45, String(n), 9);
    const s = add(stream('', c));
    objs[id - 1] = `<</Type/Page/Parent ${pages} 0 R/MediaBox[0 0 612 792]/Contents ${s} 0 R${annots}/Resources<</Font<</F ${F} 0 R/B ${B} 0 R>>/XObject<</I1 ${im1} 0 R/I2 ${im2} 0 R>>>>>>`;
  });
  objs[pages - 1] = `<</Type/Pages/Count 8/Kids[${ids.map((i) => `${i} 0 R`).join(' ')}]>>`;
  let extra = ''; if (outline) { const o = reserve(), i = add(`<</Title(Built in)/Parent ${o} 0 R/Dest[${ids[4]} 0 R/XYZ 0 700 null]>>`); objs[o - 1] = `<</Type/Outlines/First ${i} 0 R/Last ${i} 0 R/Count 1>>`; extra = `/Outlines ${o} 0 R`; }
  objs[catalog - 1] = `<</Type/Catalog/Pages ${pages} 0 R${extra}/Dests<</ref7[${ids[7]} 0 R/XYZ 100 400 null]>>>>`;
  const parts = [Buffer.from('%PDF-1.4\n')]; let at = parts[0].length; const where = [];
  objs.forEach((o, i) => { where.push(at); const b = Buffer.concat([Buffer.from(`${i + 1} 0 obj\n`), Buffer.isBuffer(o) ? o : Buffer.from(o), Buffer.from('\nendobj\n')]); parts.push(b); at += b.length; });
  parts.push(Buffer.from(`xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${where.map((w) => `${String(w).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${objs.length + 1}/Root ${catalog} 0 R>>\nstartxref\n${at}\n%%EOF`));
  return Buffer.concat(parts);
}

// A printed form: lines, dots, tick boxes and a small table; with `fields`, a name field and a tick box you can fill in as well; with `theirs`, a highlight from another program.
export function form({ fields, theirs } = {}) {
  const c = 'BT /F 18 Tf 60 720 Td (Application form) Tj ET BT /F 11 Tf 60 660 Td (Full name:) Tj ET 1 w 125 657 m 400 657 l S BT /F 11 Tf 60 630 Td (City:) Tj ET 90 627 m 250 627 l S BT /F 11 Tf 270 630 Td (Phone:) Tj ET 310 627 m 500 627 l S 60 560 12 12 re S BT /F 11 Tf 80 562 Td (I agree) Tj ET 60 440 400 60 re S 60 470 m 460 470 l S 260 440 m 260 500 l S BT /F 11 Tf 60 400 Td (Item) Tj 100 0 Td (Count) Tj 100 0 Td (Price) Tj -200 -16 Td (Pen) Tj 100 0 Td (2) Tj 100 0 Td (10.50) Tj -200 -16 Td (Book) Tj 100 0 Td (12) Tj 100 0 Td (99) Tj ET';
  const objects = [`<</Type/Catalog/Pages 2 0 R${fields ? '/AcroForm<</Fields[6 0 R 7 0 R]/DR<</Font<</F 5 0 R>>>>/DA(/F 11 Tf 0 g)>>' : ''}>>`, '<</Type/Pages/Kids[3 0 R]/Count 1>>', `<</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Resources<</Font<</F 5 0 R>>>>/Contents 4 0 R${fields ? '/Annots[6 0 R 7 0 R]' : theirs ? '/Annots[6 0 R]' : ''}>>`, `<</Length ${c.length}>>stream\n${c}\nendstream`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>'];
  if (fields) objects.push('<</Type/Annot/Subtype/Widget/FT/Tx/T(name)/Rect[125 650 400 670]/DA(/F 11 Tf 0 g)/F 4/P 3 0 R>>', '<</Type/Annot/Subtype/Widget/FT/Btn/T(agree)/Rect[60 560 72 572]/F 4/P 3 0 R/AS/Off/V/Off/AP<</N<</Yes 8 0 R/Off 9 0 R>>>>>>', '<</Type/XObject/Subtype/Form/BBox[0 0 12 12]/Length 25>>stream\n2 w 2 6 m 5 3 l 10 10 l S\nendstream', '<</Type/XObject/Subtype/Form/BBox[0 0 12 12]/Length 0>>stream\n\nendstream');
  if (theirs) objects.push('<</Type/Annot/Subtype/Highlight/Rect[60 716 200 734]/QuadPoints[60 734 200 734 60 716 200 716]/C[1 1 0]/Contents(their note)/F 4>>');
  let out = '%PDF-1.5\n'; const at = objects.map((o, i) => { const n = out.length; out += `${i + 1} 0 obj\n${o}\nendobj\n`; return n; }), x = out.length;
  return Buffer.from(`${out}xref\n0 ${at.length + 1}\n0000000000 65535 f \n${at.map((n) => `${String(n).padStart(10, '0')} 00000 n \n`).join('')}trailer<</Size ${at.length + 1}/Root 1 0 R>>\nstartxref\n${x}\n%%EOF`, 'latin1');
}
