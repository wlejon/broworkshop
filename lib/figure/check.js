// lib/figure/check.js — the faults a reader would find in a drawn figure, each
// with where it is and what to do about it.
//
//   for (const f of fig.check()) print(f.severity, f.what, f.where, f.remedy);
//
// 'error' is what misleads or cannot be read, 'warning' what is likely to be,
// 'note' what is worth knowing. The list's `text` has them a line each.

import { closest, say } from "./scales.js";
import { VISIONS, contrast, distance, over, toHex } from "./color.js";
import { walk } from "./list.js";
import { boxOf, overlapDepth, textCorners } from "./text.js";
import { toCanvas } from "./output.js";
import { noteText } from "./describe.js";

const RANK = { error: 0, warning: 1, note: 2 };
const rect = (b) => ({ x: Math.round(b[0]), y: Math.round(b[1]), w: Math.round(b[2]), h: Math.round(b[3]) });
const frame = (p) => rect([p.box.x, p.box.y, p.box.w, p.box.h]);
const quote = (t) => `"${String(t).replace(/\n/g, ' ').slice(0, 40)}"`;

export function check(out) {
    const faults = [], say1 = (fault, severity, what, where, remedy) => faults.push({ fault, severity, what, where, remedy });
    texts(out, say1);
    for (const p of out.panels) panel(p, out, say1);
    for (const P of new Set([out.P, ...out.panels.map((p) => p.P)])) if (P.scales) colours(P, out, say1);
    for (const n of out.notes) {
        const fix = {
            labels: 'Give the figure more room, label only the rows that matter (a filtered table as the text mark\'s own data), or set `priority`.',
            ticks: 'Make the figure larger, put the categories on y, or show fewer of them.', cut: 'Shorten the names, or give the figure more width.',
            dropped: `Use \`${n.axis}: { type: 'symlog' }\` to show values at and below zero.`, cramped: 'Make the figure larger, or take away panels, labels or legends.',
        }[n.kind];
        say1(n.kind === 'dropped' ? 'values-dropped' : n.kind === 'labels' ? 'labels-dropped' : n.kind === 'cramped' ? 'cramped' : 'ticks-dropped', n.kind === 'dropped' || n.kind === 'cramped' ? 'warning' : 'note', noteText(n), null, fix);
    }
    const patches = Math.ceil((out.width * 2) / 28) * Math.ceil((out.height * 2) / 28);
    if (patches > 4784) say1('image-size', 'note', `At 192 dpi the PNG is ${patches} patches of 28 px, more than an agent sees at full detail.`, null, 'Look at it at 96 dpi, or crop.');
    if (!out.P.spec.title && !out.P.spec.caption) say1('no-title', 'note', 'Neither a title nor a caption says what the figure shows.', null, 'Set `title` to what the reader should see in it.');
    faults.sort((a, b) => RANK[a.severity] - RANK[b.severity]);
    Object.defineProperty(faults, 'ok', { value: !faults.some((f) => f.severity !== 'note'), enumerable: false });
    Object.defineProperty(faults, 'text', { value: faults.length ? faults.map((f) => `${f.severity}: ${f.what}${f.where ? ` At ${f.where.x}, ${f.where.y} (${f.where.w} by ${f.where.h}).` : ''} ${f.remedy}`).join('\n') : 'No faults found.', enumerable: false });
    return faults;
}

// --- text ------------------------------------------------------------------------------------

function texts(out, fault) {
    const list = [], th = out.P.theme;
    walk(out.items, (it, dx, dy) => { if (it.k === 'text' && String(it.text).trim()) { const c = textCorners(it, dx, dy); list.push({ it, c, b: boxOf(c) }); } });
    const near = list.slice().sort((a, b) => a.b[0] - b.b[0]);
    let hits = 0;
    for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
        const p = near[i], q = near[j];
        if (q.b[0] > p.b[0] + p.b[2]) break;
        if (q.b[1] > p.b[1] + p.b[3] || p.b[1] > q.b[1] + q.b[3]) continue;
        // Ascenders and descenders may touch; letters may not.
        const d = overlapDepth(p.c, q.c);
        if (d <= Math.min(p.it.size, q.it.size) * 0.16) continue;
        if (++hits > 12) continue;
        const x = Math.min(p.b[0], q.b[0]), y = Math.min(p.b[1], q.b[1]);
        fault('text-overlap', 'error', `${quote(p.it.text)} and ${quote(q.it.text)} lie over each other by ${say(d, 2)} px.`, rect([x, y, Math.max(p.b[0] + p.b[2], q.b[0] + q.b[2]) - x, Math.max(p.b[1] + p.b[3], q.b[1] + q.b[3]) - y]), p.it.role === 'axis' || q.it.role === 'axis' ? 'Give fewer ticks, or a larger figure.' : 'Label fewer things, or use text() without `free`, which finds places.');
    }
    if (hits > 12) fault('text-overlap', 'error', `${hits - 12} more pairs of labels lie over each other.`, null, 'Label fewer things.');
    for (const { it, b } of list) if (b[0] < -1 || b[1] < -1 || b[0] + b[2] > out.width + 1 || b[1] + b[3] > out.height + 1) fault('text-outside', 'error', `${quote(it.text)} runs off the figure.`, rect(b), 'Shorten it, or give the figure more room.');
    const small = list.filter(({ it }) => it.size < th.least - 0.01);
    if (small.length) { const m = small.reduce((a, b) => (b.it.size < a.it.size ? b : a)); fault('text-small', 'warning', `${small.length} ${small.length === 1 ? 'text is' : 'texts are'} under ${th.least} px, the smallest ${say(m.it.size, 2)} px (${quote(m.it.text)}).`, rect(m.b), 'Set a larger `text`, or make the figure for the size it is shown at.'); }
    legible(out, list, fault);
}

/** Each text's contrast with what is drawn beneath it. */
function legible(out, list, fault) {
    const under = toCanvas({ width: out.width, height: out.height, items: textless(out.items) }, 1, out.P.theme.bg), px = under.getContext('2d').getImageData(0, 0, under.width, under.height), low = [];
    for (const { it, c: q, b } of list) {
        const seen = [];
        for (let i = 0; i < 9; i++) for (let j = 0; j < 3; j++) {
            const u = (i + 0.5) / 9, v = (j + 0.5) / 3, x = Math.round(q[0][0] + (q[1][0] - q[0][0]) * u + (q[3][0] - q[0][0]) * v), y = Math.round(q[0][1] + (q[1][1] - q[0][1]) * u + (q[3][1] - q[0][1]) * v);
            if (x < 0 || y < 0 || x >= px.width || y >= px.height) continue;
            const o = 4 * (y * px.width + x);
            seen.push(toHex([px.data[o], px.data[o + 1], px.data[o + 2], 1]));
        }
        if (!seen.length) continue;
        // With a halo the letters stand on it; without, on a good part of what lies there.
        const ratios = it.halo ? [contrast(over(it.fill, it.halo), it.halo)] : seen.map((s) => contrast(over(it.fill, s), s)).sort((a, z) => a - z), r = ratios[Math.floor(ratios.length * 0.2)], need = it.size >= 24 || (it.size >= 18.5 && it.weight >= 600) ? 3 : 4.5;
        if (r < need) low.push({ it, b, r });
    }
    low.sort((a, b) => a.r - b.r).slice(0, 8).forEach(({ it, b, r }) => fault('contrast', r < 3 ? 'error' : 'warning', `${quote(it.text)} has a contrast of ${say(r, 2)} to 1 with what is under it.`, rect(b), 'Use the theme\'s ink for text, or give it a halo.'));
    if (low.length > 8) fault('contrast', 'warning', `${low.length - 8} more texts have too little contrast.`, null, 'Use the theme\'s ink for text.');
}
const textless = (items) => items.filter((it) => it.k !== 'text').map((it) => (it.k === 'group' ? { ...it, items: textless(it.items) } : it));

// --- marks -------------------------------------------------------------------------------------

function panel(p, out, fault) {
    const layers = p.cell.layers, where = frame(p), at = p.cell.name ? ` in panel ${p.cell.name}` : '';
    if (layers.every((l) => !l.n || l.reference)) { fault('empty', 'warning', `There is nothing to see${at}.`, where, 'Check the data and the columns, or leave this panel out.'); return; }
    for (const a of ['x', 'y']) {
        const s = p[a];
        if (!s || !s.k) continue;
        // Of several columns on one axis the legend, or the names at the lines, say what they are.
        if (!s.label && p.P.several !== a && !(p.P.axes[a] || {}).hide && (p.P.sugg[a] || {}).hide !== true && s.type !== 'time' && !s.blank) fault('no-axis-label', 'warning', `The ${a} axis does not say what it is.`, where, `Give \`${a}: { value, label: 'what (unit)' }\`.`);
    }
    for (const l of layers) {
        for (const V of l.bar ? [l.bar] : l.kind === 'area' && l.y1 && l.y1.values.every((v) => v === 0) ? ['y'] : []) {
            const s = p[V];
            if (!s || s.type === 'band' || l.quiet) continue;
            const lo = Math.min(...s.domain), hi = Math.max(...s.domain);
            if (s.type === 'log') fault('log-bars', 'error', `Bars on a log axis have no true length${at}: the ${V} axis has no zero.`, where, 'Use dot() on a log axis, or a linear axis for bars.');
            else if (lo > 0 || hi < 0) fault('truncated-axis', 'error', `The ${V} axis starts at ${s.text(lo > 0 ? lo : hi)}, not at zero, so the ${l.bar ? 'bars\' lengths' : 'areas'} mislead${at}.`, where, `Let the ${V} domain reach zero, or use dot() or line().`);
        }
    }
    clipped(p, where, at, fault);
    for (const t of p.targets) if (t.k === 'points' && !t.line && t.layer.kind === 'dot' && !t.layer.asCloud && !t.layer.ordered) hidden(p, t, where, at, fault);
    const lines = layers.filter((l) => l.kind === 'line' && !l.quiet).reduce((n, l) => n + l.z.size, 0);
    if (lines > 12) fault('too-many-lines', 'warning', `${lines} lines cross each other${at}.`, where, 'Facet them, or draw all in grey and colour the few that matter.');
    for (const l of layers) {
        if (l.type === 'pie' && l.n > 6) fault('too-many-parts', 'warning', `The pie has ${l.n} parts; angles are hard to compare past five or six.`, where, 'Use bar() with `y` for the categories, sorted by value.');
        if (['errorbar', 'box'].includes(l.type) && l.note.length && !p.P.spec.caption && !p.P.spec.subtitle && !p.P.spec.notes) { fault('unexplained', 'note', `Nothing says what the ${l.type === 'box' ? 'boxes and whiskers' : 'error bars'} are${at}.`, where, `Set \`notes: true\`, which adds "${l.note[0]}"`); break; }
        for (const k of ['x', 'y']) { const c = l[k]; if (!c || c.kind === 'band' || l.quiet || !ArrayBuffer.isView(c.values)) continue; let none = 0; for (const v of c.values) if (v !== v) none++; if (none) fault('missing', 'note', `${say(none)} of ${say(c.values.length)} rows have no ${c.label || k} and are not shown${at}.`, where, 'Say so in the caption, if it matters.'); }
    }
}

function clipped(p, where, at, fault) {
    if (!p.clipped) return;
    const b = p.box;
    for (const t of p.targets) {
        if (t.k !== 'points' && t.k !== 'rects') continue;
        let n = 0, all = 0;
        for (let i = 0; i < t.x.length; i++) {
            const x = t.x[i], y = t.y[i];
            if (x !== x || y !== y) continue;
            all++;
            const w = t.w ? t.w[i] : 0, h = t.h ? t.h[i] : 0;
            if (x < b.x - 1 || y < b.y - 1 || x + w > b.x + b.w + 1 || y + h > b.y + b.h + 1) n++;
        }
        if (n) fault('clipped', n > all * 0.02 || t.k === 'rects' ? 'warning' : 'note', `${say(n)} of ${say(all)} ${t.layer.type} marks lie outside the axes${at} or are cut by them.`, where, 'Widen the domain, or say in the caption that the axis is cut.');
    }
}

/** Dots so close to others that they cannot be told apart. */
function hidden(p, t, where, at, fault) {
    const n = t.x.length;
    if (n < 20) return;
    const r = typeof t.r === 'number' ? t.r : t.r.reduce((a, b) => a + (b || 0), 0) / n, cell = Math.max(0.5, r * 0.7), seen = new Map(), alpha = t.layer.style.opacity ?? (n < 60 ? 0.95 : n < 400 ? 0.8 : n < 3000 ? 0.6 : 0.4), layers = Math.max(1, Math.floor(1.6 / alpha));
    for (let i = 0; i < n; i++) { if (t.x[i] !== t.x[i]) continue; const k = Math.round(t.x[i] / cell) * 100003 + Math.round(t.y[i] / cell); seen.set(k, (seen.get(k) || 0) + 1); }
    let under = 0, most = 0, spot = null;
    for (const [k, c] of seen) { under += Math.max(0, c - layers); if (c > most) { most = c; spot = k; } }
    if (under / n < 0.12) return;
    const y = ((spot % 100003) + 100003) % 100003, x = (spot - y) / 100003, band = (p.x && p.x.type === 'band') || (p.y && p.y.type === 'band');
    fault('hidden-points', under / n > 0.4 ? 'error' : 'warning', `About ${say((100 * under) / n, 2)}% of ${say(n)} points are hidden under others${at}, up to ${most} at one place.`, rect([x * cell - 10, y * cell - 10, 20, 20]) || where, band ? 'Use strip(), box() or violin(), or give dot() `jitter: true`.' : 'Use hexbin(), heatmap() or contour(), or a smaller `r`; dot({ raster: 0 }) draws their density.');
}

// --- colours --------------------------------------------------------------------------------------

function colours(P, out, fault) {
    const s = P.scales.color, bg = P.theme.bg, panels = out.panels.filter((p) => p.P === P), where = panels[0] ? frame(panels[0]) : null;
    const layers = P.layers.filter((l) => l.color && l.color.kind === 'band' && l.legend !== false);
    if (s && layers.length && s.domain.length > 1) {
        const n = s.domain.length, only = !out.direct && !P.layers.some((l) => l.symbol && l.symbol.label === layers[0].color.label) && !layers.every((l) => ['x', 'y'].some((a) => l[a] && l[a].kind === 'band' && l[a].label === l.color.label));
        // Where position, a symbol or a name beside it tells them apart, colour need not.
        if (only) {
            if (n > 8) fault('too-many-colours', n > 12 ? 'error' : 'warning', `${n} categories have a colour each; past eight they cannot be told apart.`, where, 'Colour the few that matter and group the rest as "other", or facet by it.');
            const cols = s.colors.slice(0, 24), a = closest(cols, ['normal']), b = closest(cols, VISIONS), name = (q) => `"${s.text(s.domain[q.i])}" and "${s.text(s.domain[q.j])}"`;
            if (a.d < 0.07) fault('colours-alike', 'error', `The colours of ${name(a)} look alike.`, where, 'Choose colours further apart, or leave `scheme` out.');
            else if (b.d < 0.045) fault('colour-blind', 'warning', `The colours of ${name(b)} look alike with ${b.vision}.`, where, 'Leave `scheme` out for the default colours, or show the same column by `symbol` too.');
            const g = closest(cols, ['grey']);
            if (g.d < 0.02 && n <= 4) fault('grey-print', 'note', `${name(g)} are the same grey when printed without colour.`, where, 'Show the same column by `symbol` or `dash` too, if it may be printed so.');
        }
    }
    const faint = new Set();
    for (const p of panels) for (const l of p.cell.layers) {
        // Shares of a whole fill their bar: a pale part shows by its neighbours.
        if (!l.n || l.quiet || l.kind === 'own' || l.layout === 'normalize' || (l.color && l.color.kind !== 'band')) continue;
        for (const c of l.color && s ? s.colors : [l.style.paint || P.theme.mark]) if (contrast(c, bg) < 1.6 && distance(c, bg, 'normal') < 0.25) faint.add(c);
    }
    if (faint.size) fault('faint', 'warning', `Marks in ${[...faint].slice(0, 4).join(', ')} hardly show on the ground.`, where, 'Use a darker colour (on a dark theme, a lighter one).');
}
