// series.js — posters that belong together: one band runs in at the left of each and out at the right at one height, so that any of them goes on in any other.
//
//   import { createSeries } from '/lib/series/series.js';
//   const s = createSeries({ from: ['the', 'late', 'school'], foot: ['Evenings from the first of October.', '14 Quill Street. Nothing to pay.'] });
//   const p = s.sheet({ title: 'bread', line: 'It rises while you talk.', when: 'Tuesdays at seven', ground: '#0f5a4a', places: [[215, s.level, 60], ...], before: (s) => [...] });
//   p.svg;                 // the sheet, 1000 by 1414, all of it outlines, nothing past its edges
//   p.breaks;              // where the subject has broken the system, in sentences; [] if it only bent it
//   s.wall([p, q, r], { gap: 14 }).svg
//
// What never changes: the band's width, colour and height at the edges, the name on it where it comes in, one base line for the title, whose strokes are half as wide as the
// band, or as near to it as a long word's letters can bear. What each subject has for itself: what the band does in between, the ground, up to three flat shapes behind the band or before it
// ({ fill: 'paper' | 'band' | 'deep' | 'ground', contours }), and how large its word comes out, for a title fills the width.
import { build, heavy } from '/lib/type/even.js';
import { createLettering } from '/lib/type/lettering.js';
import { band as bandOf, path } from '/lib/series/band.js';
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), light = (c) => { const [r, g, b] = hex(c).map((v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export const contrast = (a, b) => { const x = light(a), y = light(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (a, b, k) => { const x = hex(a), y = hex(b); return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join(''); };

export function createSeries({ width: W = 1000, height: H = 1414, level = 640, band: thick = 112, yellow = '#ffc42e', paper = '#f8eedd', from = [], foot = [], margin = 58, tallest = 392 } = {}) {
    const faces = new Map(), face = (weight) => { const k = Math.round(weight / 4) * 4; if (!faces.has(k)) faces.set(k, createLettering(build({ weight: k }), { space: 235 })); return faces.get(k); };
    const set = (text, o, weight) => face(weight).set(text, o), words = (text, o, weight) => set(text, o, weight).letters.flatMap((l) => l.contours);
    /** The largest size at which the word fills the width with strokes of the same breadth. A smaller word is a heavier one, up to what a letter can bear. */
    function title(text) { let size = tallest; for (let i = 0; i < 40; i++) { const w = Math.min(158, heavy(size, thick / 2)), wide = set(text, { size }, w).width; if (wide <= W - 2 * margin + 4) return { size, weight: w, width: wide }; size *= Math.max(0.9, Math.min(0.985, (W - 2 * margin) / wide)); } throw new Error(`no size at which '${text}' fits`); }
    const base = H - 280;

    function sheet({ title: name, line = '', when = '', ground, places, behind = () => [], before = () => [], over = null, joins = false }) {
        const breaks = [], deep = mix(ground, '#0a0a14', 0.42), fills = { paper, band: yellow, deep, ground }; let b;
        b = bandOf([[-thick, level], ...places, [W + thick, level]], { width: thick, over, joins }); const flat = (x) => { const near = b.points.filter((p) => (x ? p[0] >= W - 1 : p[0] <= 1)); return near.every((p) => Math.abs(p[1] - level) < 0.01); }, bends = places.filter(Array.isArray); if (!flat(0) || !flat(1) || (bends[0]?.[0] ?? W) - (bends[0]?.[2] ?? 0) < 0) breaks.push('the band does not cross the edges level');
        breaks.push(...b.pinches); const t = title(name), top = base - t.size * 0.76, low = Math.max(...b.points.filter((p) => p[0] > -1 && p[0] < W + 1).map((p) => p[1])) + thick / 2; if (low > top - 14) breaks.push(`the band comes down to ${Math.round(low)}, the title begins at ${Math.round(top)}`); const high = Math.min(...b.points.map((p) => p[1])) - thick / 2; if (high < margin * 0.6) breaks.push(`the band goes up to ${Math.round(high)}`);
        for (const [what, c, least] of [['the band', yellow, 2.8], ['the words', paper, 4.5]]) { const k = contrast(c, ground); if (k < least) breaks.push(`${what} on this ground: ${k.toFixed(1)} to 1, ${least} is needed`); } const some = behind(b), more = before(b); if (some.length + more.length > 6) breaks.push(`${some.length + more.length} shapes: the band no longer tells it`);
        // (All turned one way, so that shapes in one another make no holes.)
        for (const q of [...some, ...more]) q.contours = q.contours.map((c) => (c.reduce((s, [x, y], i) => { const [u, v] = c[(i + 1) % c.length]; return s + x * v - u * y; }, 0) < 0 ? [...c].reverse() : c));
        const list = [{ fill: ground, contours: [[[0, 0], [W, 0], [W, H], [0, H]]] }, ...some.map((q) => ({ ...q, fill: fills[q.fill] ?? q.fill })), { fill: yellow, contours: b.contours }, ...b.upper.flatMap((u) => [{ fill: ground, contours: [u.gap] }, { fill: yellow, contours: [u.band] }]), ...more.map((q) => ({ ...q, fill: fills[q.fill] ?? q.fill }))];
        // Who it is from, on the band as it comes in.
        const s = Math.min(38, thick * 0.92 / Math.max(1, from.length)); from.forEach((w, i) => list.push({ fill: ground, contours: words(w, { size: s * 1.02, x: margin * 0.55, y: level + (i - (from.length - 1) / 2) * s * 0.86 + s * 0.27 }, 150) }));
        list.push({ fill: paper, contours: words(name, { size: t.size, x: margin - t.size * 0.02, y: base }, t.weight) }); const small = 42, tiny = 26; list.push({ fill: paper, contours: words(line, { size: Math.min(small, small * (W - 2 * margin) / Math.max(1, set(line, { size: small }, 104).width)), x: margin, y: H - 142 }, 104) }, { fill: yellow, contours: words(when, { size: tiny * 1.12, x: margin, y: H - 92 }, 112) }); foot.forEach((w, i) => list.push({ fill: paper, contours: words(w, { size: tiny, x: W - margin, y: H - 92 + (i - foot.length + 1) * tiny * 1.3 + tiny * 1.3, align: 'end' }, 88) }));
        const inner = list.filter((q) => q.contours.length).map((q) => `<path fill="${q.fill}" d="${path(q.contours)}"/>`).join(''), label = `${name}. ${line} ${when}`.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
        return { name, ground, list, inner, breaks, band: b, title: t, label, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}">${inner}</svg>` };
    }
    /** Sheets side by side; `breaks` says where two alike stand together. */
    function wall(sheets, { gap = 14, ground = 'none' } = {}) { const breaks = []; sheets.forEach((p, i) => { if (i && p.ground === sheets[i - 1].ground) breaks.push(`${sheets[i - 1].name} and ${p.name} have the same ground`); }); const wide = sheets.length * W + (sheets.length - 1) * gap; return { breaks, width: wide, height: H, svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${wide} ${H}">${ground === 'none' ? '' : `<rect width="${wide}" height="${H}" fill="${ground}"/>`}${sheets.map((p, i) => `<svg x="${i * (W + gap)}" y="0" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${p.inner}</svg>`).join('')}</svg>` }; }
    /** For a printer: the sheet at a size in mm, its ground and band running `bleed` past the edge, with marks where to cut. { svg, width, height } in mm. */
    function print(p, { wide = 420, bleed = 3, marks = 6 } = {}) {
        const k = W / wide, b = bleed * k, m = (bleed + marks) * k, high = H / k, at = (x, y, dx, dy) => `M${x} ${y}l${dx} ${dy}`, far = m - b * 0.99 , cut = [0, W].flatMap((x) => [at(x, -m, 0, far), at(x, H + m, 0, -far)]).concat([0, H].flatMap((y) => [at(-m, y, far, 0), at(W + m, y, -far, 0)])).join(''); const body = p.list.map((q, i) => (i ? `<path fill="${q.fill}" d="${path(q.contours)}"/>` : `<rect x="${-b}" y="${-b}" width="${W + 2 * b}" height="${H + 2 * b}" fill="${q.fill}"/>`)).join('');
        return { width: wide + 2 * (bleed + marks), height: high + 2 * (bleed + marks), svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${-m} ${-m} ${W + 2 * m} ${H + 2 * m}"><svg x="${-b}" y="${-b}" width="${W + 2 * b}" height="${H + 2 * b}" viewBox="${-b} ${-b} ${W + 2 * b} ${H + 2 * b}">${body}</svg><path d="${cut}" stroke="#000000" stroke-width="${0.12 * k}" fill="none"/></svg>` };
    }
    /** The sheet on a canvas, its corner at 0, 0, one unit a px. */
    const draw = (g, p) => { g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); for (const q of p.list) { g.fillStyle = q.fill; g.beginPath(); for (const c of q.contours) { c.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); } g.fill(); } g.restore(); };
    return { width: W, height: H, level, thick, margin, yellow, paper, base, sheet, wall, print, draw, title };
}
