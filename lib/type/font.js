// font.js — outlines, room and pairs, written as a TrueType font.
//
//   import { makeFont } from '/lib/type/font.js';
//   const file = makeFont({ family: 'Leaf', style: 'Regular', weight: 400, unitsPerEm: 1000, ascent: 940, descent: -260,
//       xHeight: 490, capHeight: 690, glyphs: [{ name: 'a', codes: [97], advance: 480, contours }, ...], pairs: [{ left: 'T', right: 'a', by: -60 }] });
//   writeFile('leaf.ttf', file);                     // an ArrayBuffer; or a data: URL for @font-face
//
// Contours are dense points, y up; outlines go one way round and holes the other. They
// become curves here. A glyph may be `parts` in place of contours: [{ of: 'a', x, y }, ...], other
// glyphs put together, as an accented letter is. In `pairs`, a glyph's `like` (another's name)
// makes it keep the same company as that one.
// Every font has a blank .notdef box first, and a space if none is given.

/** Dense points as quadratic curves within `error` (units of the design): [{ x, y, on }]. */
export function curves(points, error = 0.16) {
    // A long edge is given places along it, so that a curve cannot leave it unseen.
    points = points.flatMap(([x, y], i) => { const [u, v] = points[(i + 1) % points.length], k = Math.max(1, Math.ceil(Math.hypot(u - x, v - y) / 14)); return Array.from({ length: k }, (_, j) => [x + (u - x) * j / k, y + (v - y) * j / k]); });
    const n = points.length, P = (i) => points[((i % n) + n) % n], out = [];
    const way = (a, b) => { const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    // A corner is where the way turns more at once than the curve about it does.
    const bend = points.map((_, i) => { const u = way(P(i - 1), P(i)), v = way(P(i), P(i + 1)); return Math.abs(Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1])); });
    const corner = bend.map((b, i) => b > 0.3 && b > 2.2 * Math.max(bend[(i + n - 1) % n], bend[(i + 1) % n]) || b > 0.9);
    let first = corner.indexOf(true); if (first < 0) first = 0;
    const at = (i, side) => { if (corner[((i % n) + n) % n] || (side && i === first)) return side < 0 ? way(P(i - 1), P(i)) : way(P(i), P(i + 1)); const a = way(P(i - 1), P(i)), b = way(P(i), P(i + 1)), l = Math.hypot(a[0] + b[0], a[1] + b[1]) || 1; return [(a[0] + b[0]) / l, (a[1] + b[1]) / l]; };
    const smoothStart = !corner[first];
    const tangent = (i, side) => (smoothStart && ((i - first) % n + n) % n === 0 ? at(first + 0, 0) : at(i, side));
    const put = (x, y, on) => out.push({ x, y, on });
    const one = (i, j) => {
        const a = P(i), b = P(j), u = tangent(i, 1), v = tangent(j, -1), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy);
        let flat = 0; for (let k = i + 1; k < j; k++) { const p = P(k); flat = Math.max(flat, Math.abs((p[0] - a[0]) * dy - (p[1] - a[1]) * dx) / (l || 1)); }
        if (j - i <= n / 2 && flat < error * 0.5) { put(b[0], b[1], true); return; }
        const cross = u[0] * v[1] - u[1] * v[0], s = (dx * v[1] - dy * v[0]) / cross, t = (u[0] * dy - u[1] * dx) / cross;
        if (j - i <= n / 2 && Math.abs(cross) > 0.02 && s > 0 && t > 0 && s < 3 * l && t < 3 * l) {
            const c = [a[0] + u[0] * s, a[1] + u[1] * s]; let worst = 0;
            for (let k = i + 1; k < j; k++) {
                const p = P(k); let d = Infinity, last = a;
                for (let q = 1; q <= 16; q++) { const e = q / 16, r = 1 - e, w = [r * r * a[0] + 2 * r * e * c[0] + e * e * b[0], r * r * a[1] + 2 * r * e * c[1] + e * e * b[1]], sx = w[0] - last[0], sy = w[1] - last[1], m = Math.max(0, Math.min(1, ((p[0] - last[0]) * sx + (p[1] - last[1]) * sy) / (sx * sx + sy * sy || 1))); d = Math.min(d, Math.hypot(p[0] - last[0] - sx * m, p[1] - last[1] - sy * m)); last = w; }
                worst = Math.max(worst, d);
            }
            if (worst < error) { put(c[0], c[1], false); put(b[0], b[1], true); return; }
        }
        if (j - i < 2) { put(b[0], b[1], true); return; }
        const m = (i + j) >> 1; one(i, m); one(m, j);
    };
    let from = first;
    for (let k = first + 1; k <= first + n; k++) if (corner[k % n] || k === first + n) { one(from, k); from = k; }
    return out;
}

class Bytes {
    constructor() { this.b = []; }
    u8(v) { this.b.push(v & 255); return this; }
    u16(...l) { for (const v of l) this.b.push((v >> 8) & 255, v & 255); return this; }
    u32(...l) { for (const v of l) this.b.push((v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255); return this; }
    text(s) { for (const c of s) this.b.push(c.charCodeAt(0)); return this; }
    add(o) { for (const v of o.b ?? o) this.b.push(v); return this; }
    pad(k = 4) { while (this.b.length % k) this.b.push(0); return this; }
    get length() { return this.b.length; }
}

function outline(contours, scale) {
    const cs = contours.map((c) => curves(c).map((p) => ({ x: Math.round(p.x * scale), y: Math.round(p.y * scale), on: p.on }))).map((c) => c.filter((p, i) => { const q = c[(i + c.length - 1) % c.length]; return p.x !== q.x || p.y !== q.y || p.on !== q.on; })).filter((c) => c.length > 2);
    if (!cs.length) return { bytes: new Bytes(), box: [0, 0, 0, 0], points: 0, contours: 0 };
    const all = cs.flat(), box = [Math.min(...all.map((p) => p.x)), Math.min(...all.map((p) => p.y)), Math.max(...all.map((p) => p.x)), Math.max(...all.map((p) => p.y))];
    const b = new Bytes().u16(cs.length, ...box); let end = -1;
    for (const c of cs) b.u16(end += c.length);
    b.u16(0);
    // (0x40: the contours lie over one another, and are to be filled as one.)
    all.forEach((p, i) => b.u8((p.on ? 1 : 0) | (i ? 0 : 0x40)));
    let q = 0; for (const p of all) { b.u16(p.x - q); q = p.x; }
    q = 0; for (const p of all) { b.u16(p.y - q); q = p.y; }
    return { bytes: b.pad(4), box, points: all.length, contours: cs.length };
}

function charMap(glyphs) {
    const map = glyphs.flatMap((g, i) => (g.codes ?? []).map((c) => [c, i])).filter(([c]) => c < 0xffff).sort((a, b) => a[0] - b[0]), runs = [];
    for (let i = 1; i < map.length; i++) if (map[i][0] === map[i - 1][0]) throw new Error(`U+${map[i][0].toString(16)} is given to ${glyphs[map[i - 1][1]].name} and to ${glyphs[map[i][1]].name}`);
    for (const [c, i] of map) { const r = runs[runs.length - 1]; if (r && c === r.to + 1 && i - c === r.by) r.to = c; else runs.push({ from: c, to: c, by: i - c }); }
    runs.push({ from: 0xffff, to: 0xffff, by: 1 });
    const n = runs.length, k = Math.floor(Math.log2(n)), s = new Bytes().u16(4, 16 + 8 * n, 0, n * 2, 2 << k, k, n * 2 - (2 << k));
    s.u16(...runs.map((r) => r.to), 0, ...runs.map((r) => r.from), ...runs.map((r) => r.by & 0xffff), ...runs.map(() => 0));
    return { bytes: new Bytes().u16(0, 2, 0, 3).u32(20).u16(3, 1).u32(20).add(s), first: map[0]?.[0] ?? 0, last: map[map.length - 1]?.[0] ?? 0 };
}

/** Pairs as GPOS: letters that keep the same company are one class. */
function pairTable(glyphs, pairs, scale) {
    const id = new Map(glyphs.map((g, i) => [g.name, i])), alike = new Map();
    glyphs.forEach((g, i) => { const k = g.like ?? g.name; if (!alike.has(k)) alike.set(k, []); alike.get(k).push(i); });
    const classes = (names) => { const list = [...new Set(names)].filter((n) => alike.has(n)), of = new Map(); list.forEach((n, i) => alike.get(n).forEach((g) => of.set(g, i + 1))); return { list, of: [...of].sort((a, b) => a[0] - b[0]) }; };
    for (const p of pairs) for (const n of [p.left, p.right]) if (!id.has(n)) throw new Error(`a pair names '${n}', which is not a glyph`);
    const L = classes(pairs.map((p) => p.left)), R = classes(pairs.map((p) => p.right)), by = new Map(pairs.map((p) => [p.left + ' ' + p.right, p.by]));
    const classDef = ({ of }) => { const b = new Bytes().u16(2, of.length); for (const [g, c] of of) b.u16(g, g, c); return b; };
    const cover = new Bytes().u16(1, L.of.length, ...L.of.map(([g]) => g)), d1 = classDef(L), d2 = classDef(R), n1 = L.list.length + 1, n2 = R.list.length + 1, head = 16 + n1 * n2 * 2;
    const sub = new Bytes().u16(2, head, 4, 0, head + cover.length, head + cover.length + d1.length, n1, n2);
    for (let i = 0; i < n1; i++) for (let j = 0; j < n2; j++) sub.u16(i && j ? Math.round((by.get(L.list[i - 1] + ' ' + R.list[j - 1]) ?? 0) * scale) : 0);
    sub.add(cover).add(d1).add(d2);
    if (head + cover.length + d1.length > 65535) throw new Error(`${pairs.length} pairs are more than one table holds; give letters that keep the same company a 'like'`);
    const lang = new Bytes().u16(4, 0, 0, 0xffff, 1, 0), scripts = new Bytes().u16(2).text('DFLT').u16(14).text('latn').u16(14 + lang.length).add(lang).add(lang);
    const features = new Bytes().u16(1).text('kern').u16(8, 0, 1, 0), lookups = new Bytes().u16(1, 4, 2, 0, 1, 8).add(sub);
    return new Bytes().u16(1, 0, 10, 10 + scripts.length, 10 + scripts.length + features.length).add(scripts).add(features).add(lookups);
}

export function makeFont({ family, style = 'Regular', weight = 400, italic = 0, unitsPerEm = 1000, ascent, descent, lineGap = 0, xHeight = 0, capHeight = 0, glyphs, pairs = [], version = 1, note = '' }) {
    // Twice as fine as it was drawn, so that rounding is not seen.
    const scale = unitsPerEm < 1500 ? 2 : 1, S = (v) => Math.round(v * scale), em = unitsPerEm * scale;
    const list = [{ name: '.notdef', advance: unitsPerEm * 0.5, contours: [[[50, 0], [50, 700], [450, 700], [450, 0]], [[90, 40], [410, 40], [410, 660], [90, 660]]].map((c) => c.map(([x, y]) => [x * unitsPerEm / 1000, y * unitsPerEm / 1000])) }, ...(glyphs.some((g) => g.codes?.includes(32)) ? [] : [{ name: 'space', codes: [32, 160], advance: unitsPerEm * 0.24, contours: [] }]), ...glyphs];
    const id = new Map(list.map((g, i) => [g.name, i]));
    if (id.size !== list.length) throw new Error(`two glyphs are called '${list.find((g, i) => id.get(g.name) !== i).name}'`);
    const made = [], find = (name) => { const i = id.get(name); if (i === undefined) throw new Error(`no glyph '${name}'`); return i; };
    const make = (i) => {
        if (made[i]) return made[i];
        const g = list[i];
        if (!g.parts) return (made[i] = outline(g.contours, scale));
        const box = [Infinity, Infinity, -Infinity, -Infinity], b = new Bytes(); let points = 0, contours = 0;
        const parts = g.parts.filter((p) => make(find(p.of)).points);
        for (const p of parts) if (list[find(p.of)].parts) throw new Error(`'${g.name}' is made of '${p.of}', which is itself made of parts`);
        parts.forEach((p, k) => {
            const m = make(find(p.of)), [x, y] = [S(p.x ?? 0), S(p.y ?? 0)]; points += m.points; contours += m.contours;
            box[0] = Math.min(box[0], m.box[0] + x); box[1] = Math.min(box[1], m.box[1] + y); box[2] = Math.max(box[2], m.box[2] + x); box[3] = Math.max(box[3], m.box[3] + y);
            b.u16(0x0003 | (k < parts.length - 1 ? 0x20 : 0) | (k ? 0 : 0x400), find(p.of), x, y);
        });
        return (made[i] = { bytes: new Bytes().u16(-1, ...box).add(b).pad(4), box, points, contours, parts: parts.length });
    };
    list.forEach((_, i) => make(i));
    const glyf = new Bytes(), loca = new Bytes(), hmtx = new Bytes();
    made.forEach((m, i) => { loca.u32(glyf.length); glyf.add(m.bytes); hmtx.u16(S(list[i].advance), m.box[0]); });
    loca.u32(glyf.length);
    const drawn = made.filter((m) => m.points), box = [0, 1].map((k) => Math.min(...drawn.map((m) => m.box[k]))).concat([2, 3].map((k) => Math.max(...drawn.map((m) => m.box[k]))));
    const most = (f) => Math.max(0, ...made.map(f)), cmap = charMap(list), ps = `${family}-${style}`.replace(/ /g, ''), bold = weight >= 600;
    const plain = style === 'Regular' || style === 'Bold' || style === 'Italic' || style === 'Bold Italic';
    const names = [[1, plain ? family : `${family} ${style}`], [2, plain ? style : 'Regular'], [3, `${version};${ps}`], [4, `${family} ${style}`], [5, `Version ${version.toFixed(3)}`], [6, ps], ...(note ? [[10, note]] : []), ...(plain ? [] : [[16, family], [17, style]])];
    const nameText = new Bytes(), nameHead = new Bytes().u16(0, names.length, 6 + 12 * names.length);
    for (const [k, v] of names) { nameHead.u16(3, 1, 0x409, k, v.length * 2, nameText.length); for (const c of v) nameText.u16(c.charCodeAt(0)); }
    const tables = {
        'OS/2': new Bytes().u16(4, S(list.reduce((s, g) => s + g.advance, 0) / list.length), weight, 5, 0, S(unitsPerEm * 0.65), S(unitsPerEm * 0.6), 0, S(unitsPerEm * 0.075), S(unitsPerEm * 0.65), S(unitsPerEm * 0.6), 0, S(unitsPerEm * 0.35), S(unitsPerEm * 0.05), S(xHeight * 0.55), 0)
            .add([0, 0, 0, 0, 0, 0, 0, 0, 0, 0]).u32(0x00000007, 0, 0, 0).text('NONE').u16((italic ? 1 : 0) | (bold ? 0x20 : 0) | (!italic && !bold ? 0x40 : 0) | 0x80, cmap.first, Math.min(cmap.last, 0xffff), S(ascent), S(descent), S(lineGap), S(ascent), S(-descent)).u32(1, 0).u16(S(xHeight), S(capHeight), 0, 32, 2),
        cmap: cmap.bytes, glyf, loca, hmtx,
        ...(pairs.length ? { GPOS: pairTable(list, pairs, scale) } : {}),
        head: new Bytes().u32(0x00010000, Math.round(version * 65536), 0, 0x5f0f3cf5).u16(0x000b, em).u32(0, 0, 0, 0).u16(...box, (bold ? 1 : 0) | (italic ? 2 : 0), 6, 2, 1, 0),
        hhea: new Bytes().u32(0x00010000).u16(S(ascent), S(descent), S(lineGap), Math.max(...list.map((g) => S(g.advance))), box[0], Math.min(...made.map((m, i) => S(list[i].advance) - m.box[2])), box[2], 1, 0, 0, 0, 0, 0, 0, 0, list.length),
        maxp: new Bytes().u32(0x00010000).u16(list.length, most((m) => (m.parts ? 0 : m.points)), most((m) => (m.parts ? 0 : m.contours)), most((m) => (m.parts ? m.points : 0)), most((m) => (m.parts ? m.contours : 0)), 2, 0, 0, 0, 0, 0, 0, most((m) => m.parts ?? 0), 1),
        name: nameHead.add(nameText),
        post: new Bytes().u32(0x00030000, Math.round(-italic * 65536)).u16(S(-unitsPerEm * 0.1), S(unitsPerEm * 0.05)).u32(0, 0, 0, 0, 0),
    };
    const tags = Object.keys(tables).sort(), k = Math.floor(Math.log2(tags.length)), file = new Bytes().u32(0x00010000).u16(tags.length, 16 << k, k, tags.length * 16 - (16 << k));
    const sum = (b) => { let s = 0; for (let i = 0; i < b.length; i += 4) s = (s + ((b[i] << 24 | b[i + 1] << 16 | b[i + 2] << 8 | b[i + 3]) >>> 0)) >>> 0; return s; };
    let at = 12 + tags.length * 16; const body = new Bytes(); let headAt = 0;
    for (const t of tags) { const n = tables[t].length; tables[t].pad(4); if (t === 'head') headAt = at; file.text(t).u32(sum(tables[t].b), at, n); body.add(tables[t]); at += tables[t].length; }
    file.add(body);
    const out = new Uint8Array(file.b), whole = (0xb1b0afba - sum(file.b)) >>> 0;
    new DataView(out.buffer).setUint32(headAt + 8, whole);
    return out.buffer;
}
