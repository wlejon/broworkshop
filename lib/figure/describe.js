// lib/figure/describe.js — a drawn figure in words and numbers: what its axes
// are, what each mark shows, where the extremes are, what is left out.
//
// Every number is read from the layers that were drawn, not from the spec, so
// a wrong column or a reduced bar shows up here as it does in the picture.

import { correlation, extent, mean, pick, polyfit, quantile, sorted } from "./data.js";
import { say } from "./scales.js";

const plural = (n, one, many = one + 's') => `${say(n)} ${n === 1 ? one : many}`;
const some = (list, n = 12) => (list.length <= n ? list.join(', ') : `${list.slice(0, n).join(', ')} and ${list.length - n} more`);

/** `{ title, short, text, panels, notes }`; as a string it is `text`. */
export function describe(out) {
    const P = out.P, spec = P.spec, panels = out.panels.map((p) => panelOf(p, P)), notes = [...new Set([...out.panels.flatMap((p) => p.cell.layers.flatMap((l) => l.note || [])), ...out.notes.map(noteText)])];
    const kinds = [...new Set(out.panels.flatMap((p) => p.cell.layers.filter((l) => !l.quiet).map((l) => l.type)))], a = panels[0], frame = a && a.x && a.y && a.y.label ? `${a.y.label}${a.x.label ? ` against ${a.x.label}` : ''}` : a && a.x && a.x.label;
    const short = [spec.title, `${kinds.join(', ')} ${panels.length > 1 ? `in ${panels.length} panels` : 'chart'}${frame ? ` of ${frame}` : ''}`].filter(Boolean).join('. ');
    const text = [];
    text.push(short + '.');
    if (spec.subtitle) text.push(spec.subtitle);
    let last = '';
    for (const p of panels) {
        const axes = ['x', 'y'].filter((k) => p[k]).map((k) => `  ${k}: ${p[k].text}`).join('\n');
        if (p.name) text.push(`Panel ${p.name}:`);
        if (axes && axes !== last) text.push(axes);
        last = axes;
        for (const m of p.marks) text.push('  ' + m.text);
    }
    const c = P.scales && P.scales.color, h = P.scales && P.scales.heat;
    if (c && c.domain.length > 1) text.push(`Colour: ${some(c.domain.map(c.text))}${out.direct ? ', named at the ends of the lines' : ''}.`);
    if (h) text.push(`Colour runs from ${h.text(h.domain[0])} to ${h.text(h.domain[1])}${h.mid != null ? ` about ${h.text(h.mid)}` : ''}.`);
    if (notes.length) text.push(...notes);
    const all = { title: spec.title || null, short, panels, notes, text: text.join('\n') };
    Object.defineProperty(all, 'toString', { value: () => all.text, enumerable: false });
    return all;
}

export function noteText(n) {
    if (n.kind === 'labels') return `${say(n.left)} of ${plural(n.of, 'label')} left out: ${n.why}.`;
    if (n.kind === 'ticks') return `${n.left} of ${n.of} categories on ${n.axis} are not named.`;
    if (n.kind === 'cut') return `${plural(n.n, 'name')} on ${n.axis} cut short.`;
    if (n.kind === 'dropped') return `${plural(n.n, 'value')} at or below zero left out of the log ${n.axis} axis.`;
    if (n.kind === 'cramped') return `There is little room left for ${n.where}.`;
    return String(n.kind);
}

function axisOf(s) {
    if (!s || !(s.k || s.type === 'band')) return null;
    if (s.type === 'band') { const names = s.domain.map(s.text).filter((n) => n !== ''); return names.length ? { label: s.label, type: 'band', domain: s.domain, text: `${s.label ? s.label + ', ' : ''}${plural(names.length, 'category', 'categories')} (${some(names, 8)})` } : null; }
    const [a, b] = s.domain, kind = s.type === 'linear' ? '' : s.type === 'time' ? ` (${s.zone})` : `, ${s.type} scale`;
    return { label: s.label, type: s.type, domain: [a, b], data: s.data, text: `${s.label ? s.label + ', ' : ''}${s.text(a)} to ${s.text(b)}${kind}` };
}

function panelOf(panel, whole) {
    const c = panel.cell, layers = c.layers.filter((l) => !l.quiet || l.fit), x = axisOf(panel.x), y = axisOf(panel.y);
    return { name: c.name || (whole.parts ? panel.P.spec.title || null : null), x, y, box: panel.box, marks: layers.map((l) => { const m = markOf(l, panel); return { type: l.type, n: l.n, ...m, text: `${l.name ? l.name + ': ' : ''}${m.text}` }; }) };
}

const write = (panel, a) => (v) => (typeof v === 'string' ? v : panel[a] ? panel[a].text(v) : say(v, 4));

function markOf(l, panel) {
    const tx = write(panel, 'x'), ty = write(panel, 'y');
    if (l.fit) return { text: `Fit. ${l.note.join(' ')}` };
    if (l.kind === 'line' || (l.kind === 'area' && l.z)) return linesOf(l, panel, tx, ty);
    if (l.kind === 'dot') return dotsOf(l, panel, tx, ty);
    if (l.kind === 'rect' && l.bins) return binsOf(l, panel);
    if (l.kind === 'rect' && l.bar) return barsOf(l, panel);
    if (l.q) return spreadsOf(l, panel);
    if (l.profiles) return { groups: tipRows(l), text: `${plural(l.n, 'ridge')}: ${some(tipRows(l).map((r) => `${r[0]} median ${say(r[1])}`))}.` };
    if (l.cell || l.kind === 'hex') return cellsOf(l, panel, tx, ty);
    if (l.kind === 'raster') { const e = extent(l.grid.values) || [NaN, NaN]; return { min: e[0], max: e[1], text: `Grid of ${l.grid.width} by ${l.grid.height}, ${say(e[0])} to ${say(e[1])}.` }; }
    if (l.kind === 'rule') return { text: `${plural(l.n, 'rule')}${l.x ? ` at ${some(Array.from(l.x.values, tx), 5)}` : l.y ? ` at ${some(Array.from(l.y.values, ty), 5)}` : ''}.` };
    if (l.kind === 'own') return ownOf(l);
    return { text: `${plural(l.n, l.type)}.` };
}

const tipRows = (l) => Array.from({ length: l.n }, (_, i) => l.tip.map((t) => t.values[i]));

function change(a, b) { return a && Math.sign(a) === Math.sign(b) ? `, ${b >= a ? 'up' : 'down'} ${say(Math.abs((100 * (b - a)) / a), 2)}%` : ''; }

function linesOf(l, panel, tx, ty) {
    const y = l.base || l.y || l.y2, x = l.x, series = [];
    for (const [key, idx] of l.z) {
        const ok = Array.from(idx).filter((i) => Number.isFinite(y.values[i]) && x.values[i] === x.values[i]);
        if (!ok.length) continue;
        const v = pick(y.values, ok), first = ok[0], last = ok[ok.length - 1];
        let lo = first, hi = first;
        for (const i of ok) { if (y.values[i] < y.values[lo]) lo = i; if (y.values[i] > y.values[hi]) hi = i; }
        const Y = (i) => (l.base ? say(y.values[i], 4) : ty(y.values[i])), name = key == null ? null : String(key).replace('\u0001', ', ');
        series.push({ name, n: ok.length, missing: idx.length - ok.length, first: [x.values[first], y.values[first]], last: [x.values[last], y.values[last]], min: [x.values[lo], y.values[lo]], max: [x.values[hi], y.values[hi]], mean: mean(v),
            text: `${name ? name + ': ' : ''}${plural(ok.length, 'point')}, from ${Y(first)} at ${tx(x.values[first])} to ${Y(last)} at ${tx(x.values[last])}${change(y.values[first], y.values[last])}; lowest ${Y(lo)} at ${tx(x.values[lo])}, highest ${Y(hi)} at ${tx(x.values[hi])}${idx.length > ok.length ? `; ${idx.length - ok.length} missing` : ''}` });
    }
    const head = `${plural(series.length, l.kind)}${l.layout && l.layout !== 'overlay' ? ` (${l.layout})` : ''}`;
    return { series, text: `${head}. ${series.slice(0, 12).map((s) => s.text).join('. ')}${series.length > 12 ? `, and ${series.length - 12} more` : ''}.` };
}

function dotsOf(l, panel, tx, ty) {
    const bx = panel.x.type === 'band', by = panel.y.type === 'band', groups = new Map(), c = l.color && l.color.kind === 'band' ? l.color.values : null;
    for (let i = 0; i < l.n; i++) { const k = c ? c[i] : null; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(i); }
    const out = { groups: [] }, text = [plural(l.n, 'point')];
    if (!bx && !by) {
        const r = correlation(l.x.values, l.y.values);
        out.r = r;
        if (Number.isFinite(r)) { const fit = polyfit(l.x.values, l.y.values, 1), a = Math.abs(r); text.push(`${a < 0.1 ? 'no linear relation' : `${a > 0.8 ? 'strong' : a > 0.4 ? 'moderate' : 'weak'} ${r > 0 ? 'rising' : 'falling'} relation`} (r ${say(r, 2)}${fit ? `, slope ${say(fit.slope)}` : ''})`); }
        for (const [k, idx] of groups) {
            const X = pick(l.x.values, idx), Y = pick(l.y.values, idx), q = correlation(X, Y), g = { name: k, n: idx.length, x: mean(X), y: mean(Y), r: q };
            out.groups.push(g);
            if (k != null && out.groups.length <= 12) text.push(`${k}: ${plural(g.n, 'point')}, mean ${tx(g.x)}, ${ty(g.y)}${Number.isFinite(q) ? `, r ${say(q, 2)}` : ''}`);
        }
        const e = extent(l.y.values);
        if (e && l.n > 2) { const at = Array.from(l.y.values).indexOf(e[1]); text.push(`highest ${ty(e[1])} at ${tx(l.x.values[at])}`); }
    } else {
        const [cat, val, f] = bx ? [l.x.values, l.y.values, ty] : [l.y.values, l.x.values, tx], by2 = new Map();
        for (let i = 0; i < l.n; i++) { if (!by2.has(cat[i])) by2.set(cat[i], []); by2.get(cat[i]).push(val[i]); }
        for (const [k, v] of by2) out.groups.push({ name: k, n: v.length, median: quantile(sorted(v), 0.5) });
        text.push(some(out.groups.map((g) => `${g.name} ${f(g.median)}${g.n > 1 ? ` (median of ${g.n})` : ''}`)));
    }
    if (l.r) { const e = extent(l.r.values); if (e) text.push(`size shows ${l.r.label || 'r'}, ${say(e[0])} to ${say(e[1])}`); }
    if (l.asCloud) text.push('drawn as a density');
    out.text = text.join('; ') + '.';
    return out;
}

function barsOf(l, panel) {
    const V = l.bar, A = V === 'y' ? 'x' : 'y', cat = l[A] || l.at, f = write(panel, V), names = Array.from(cat.values, write(panel, A)), series = l.color && l.tip.length > 2 ? l.color.values : null, v = l.values;
    const list = names.map((n, i) => ({ name: n, series: series ? series[i] : null, value: v[i] })), rank = list.filter((q) => q.value === q.value).sort((a, b) => b.value - a.value), g = (q) => `${q.name}${q.series != null ? ` ${q.series}` : ''} ${l.layout === 'normalize' ? say(q.value) : f(q.value)}`;
    const how = l.reduced ? `, each the ${l.reduced} of its rows` : '', text = [`${plural(l.n, 'bar')}${l.layout !== 'overlay' ? ` (${l.layout})` : ''}${how}`];
    if (rank.length <= 14) text.push(rank.map(g).join(', ')); else if (rank.length) text.push(`highest ${rank.slice(0, 5).map(g).join(', ')}; lowest ${rank.slice(-3).map(g).join(', ')}`);
    return { bars: list, total: v.reduce((a, b) => a + (b || 0), 0), text: text.join('. ') + '.' };
}

function binsOf(l, panel) {
    const V = l.bar, A = V === 'y' ? 'x' : 'y', f = write(panel, A), v = l.tip[2].values, a = l[A + '1'].values, b = l[A + '2'].values, by = new Map();
    for (let i = 0; i < l.n; i++) { const k = l.color ? l.color.values[i] : null; if (!by.has(k)) by.set(k, []); by.get(k).push(i); }
    const groups = [...by].map(([name, idx]) => { let top = idx[0], sum = 0, half = 0, mid = idx[0]; for (const i of idx) { if (v[i] > v[top]) top = i; sum += v[i]; } for (const i of idx) { half += v[i]; if (half >= sum / 2) { mid = i; break; } } return { name, sum, peak: [a[top], b[top], v[top]], median: [a[mid], b[mid]] }; });
    return { groups, text: `Histogram. ${groups.map((g) => `${g.name != null ? g.name + ': ' : ''}${V === 'y' && l[V + '2'].label === 'count' || l[V + '2'].label === 'count' ? plural(g.sum, 'row') + ', ' : ''}most from ${f(g.peak[0])} to ${f(g.peak[1])} (${say(g.peak[2])}), the middle row between ${f(g.median[0])} and ${f(g.median[1])}`).join('. ')}.` };
}

function spreadsOf(l, panel) {
    const A = l.V === 'y' ? 'x' : 'y', f = write(panel, l.V), names = Array.from(l[A].values, write(panel, A)), split = l.dodge && l.color, groups = names.map((n, i) => ({ name: split ? `${n} ${l.color.values[i]}` : n, n: l.q.n[i], q1: l.q.q1[i], median: l.q.med[i], q3: l.q.q3[i] }));
    return { groups, text: `${plural(l.n, l.type)}. ${some(groups.map((g) => `${g.name ? g.name + ' ' : ''}median ${f(g.median)} (middle half ${f(g.q1)} to ${f(g.q3)}, n ${g.n})`))}.` };
}

function cellsOf(l, panel, tx, ty) {
    if (l.color.kind === 'band') return { text: `${plural(l.n, 'cell')}.` };
    const v = l.color.values, e = extent(v);
    if (!e) return { text: 'No cells.' };
    const list = Array.from(v), at = (k) => { const i = list.indexOf(k), x = l.x || l.x1, y = l.y || l.y1; return `${say(k)} at ${tx(x.values[i])}, ${ty(y.values[i])}`; };
    return { min: e[0], max: e[1], text: `${plural(l.n, l.kind === 'hex' ? 'hexagon' : 'cell')} of ${l.color.label || 'values'}: highest ${at(e[1])}; lowest ${at(e[0])}.` };
}

function ownOf(l) {
    const v = l.values || l.sizes, names = l.tip.filter((t) => t.values !== v && typeof t.values[0] === 'string').slice(0, 2), named = (i) => names.map((t) => t.values[i]).join(' to ');
    if (l.links != null) { const top = Array.from(l.sizes, (d, i) => [d, i]).sort((a, b) => b[0] - a[0]).slice(0, 5); return { text: `Network of ${plural(l.names.length, 'node')} and ${plural(l.links, 'link')}; most linked ${top.map(([d, i]) => `${l.names[i]} (${d})`).join(', ')}.` }; }
    if (!l.n || (!v && !names.length)) return { text: `${plural(l.n, l.type + ' mark')}.` };
    if (!v) return { text: `${plural(l.n, 'item')} in a ${l.type}${l.names ? `: ${some(l.names.filter(Boolean), 8)}` : ''}.` };
    const e = extent(v);
    if (!names.length || !e) return { text: `${l.type} of ${plural(l.n, 'value')}${e ? `, ${say(e[0])} to ${say(e[1])}` : ''}.` };
    const top = Array.from({ length: Math.min(l.n, v.length) }, (_, i) => i).filter((i) => v[i] === v[i]).sort((a, b) => v[b] - v[a]);
    return { top: top.slice(0, 10).map((i) => ({ name: named(i), value: v[i] })), text: `${l.type} of ${plural(l.n, 'part')}; largest ${top.slice(0, 6).map((i) => `${named(i)} ${say(v[i])}`).join(', ')}${top.length > 6 ? `; smallest ${named(top[top.length - 1])} ${say(v[top[top.length - 1]])}` : ''}.` };
}
