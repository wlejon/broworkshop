// figures.js — figures that are drawn from what they show: a chart (lib/figure)
// from its rows, a diagram (lib/diagram) from its text. The document holds the
// source, and what is drawn follows it:
//
//     { kind: 'chart', data: 'year,sales\n2024,12', file: 'sales.csv', spec: { x: 'year', y: 'sales', mark: 'line' } }
//     { kind: 'diagram', text: 'ask -> look: first\nlook -> tell' }
//
// Several marks in one chart are `spec.layers`, `[['line', {}], ['text', { text: 'name' }]]`.
// `file` is where the data was read from, if it was; it can be read again.

import { diagram } from '/lib/diagram/index.js';
import { figure } from '/lib/figure/index.js';
import { own, rowsOf, specOf } from '/lib/deck/draw.js';
import { escape } from '/lib/prose/html.js';

export { rowsOf };

export const CHART = { kind: 'chart', data: 'Year,Value\n2023,12\n2024,17\n2025,15', spec: { x: 'Year', y: 'Value', mark: 'line' } };
export const DIAGRAM = { kind: 'diagram', text: 'ask -> look: first\nlook -> tell' };

const made = new WeakMap();

/**
 * What a figure with a source looks like in a text `wide` px wide: `{ svg, said,
 * width, height, wrong, png(), check() }`, where `said` is it in words, `wrong` why it
 * cannot be drawn, and `check` tells its faults as lib/figure and lib/diagram do.
 */
export function drawing({ attrs: { source, width, height } }, wide) {
    const key = `${wide} ${width} ${height}`, kept = made.get(source) || new Map();
    let out = kept.get(key);
    if (out) return out;
    try { out = source.kind === 'diagram' ? ofDiagram(source, wide, width) : ofChart(source, Math.min(wide, width || wide), height); } catch (e) {
        const says = String(e.message || e);
        out = { wrong: /needs "x" or "y"$/.test(says) ? 'Choose what goes across and up' : says.replace(/^\w+: /, '') };
    }
    // One source is at a few sizes at most: a copy of the figure, and what it was before.
    if (kept.size > 7) kept.delete(kept.keys().next().value);
    made.set(source, kept.set(key, out));
    return out;
}

function ofChart({ data, spec }, width, height) {
    const rows = rowsOf(data);
    if (!rows.length) throw new Error('there are no rows of data yet');
    // The type and the lines of a figure for a page (lib/figure theme.js), at the size it has here.
    const size = { width: Math.round(width), height: Math.round(height || width * 0.56), text: 11.5, size: 2.8, line: 1.4, least: 8 };
    const f = figure(rows, { ...specOf(spec), size, theme: { base: 'light', bg: '#ffffff' } });
    return { svg: f.svg(), said: f.describe().short, width: size.width, height: size.height, png: () => f.png({ dpi: 192 }), check: () => f.check() };
}

function ofDiagram({ text }, wide, width) {
    const d = diagram(text || ' ', { transparent: true }), { width: w, height: h } = d.scene, scale = Math.min(wide / w, width ? width / w : 1);
    const size = [Math.round(w * scale), Math.round(h * scale)];
    return {
        svg: d.svg().replace(/(<svg[^>]*?) width="[^"]*" height="[^"]*"/, `$1 width="${size[0]}" height="${size[1]}"`), said: d.said(), width: size[0], height: size[1],
        png: () => { const p = d.pixels({ scale: 2 }); return bro.image.encodePng(p.pixels, p.width, p.height, 4); },
        check: () => d.check({ width: size[0] }),
    };
}

/** The markup of a drawn figure: its SVG, or why there is none. It is the same each time, or with `fresh` one more beside it, with ids of its own. */
export function markup(node, wide, fresh = false) {
    const d = drawing(node, wide), { alt } = node.attrs;
    if (d.wrong) return `<p class="prose-fault">${escape(d.wrong)}</p>`;
    const make = () => own(d.svg).replace('<svg ', () => `<svg aria-label="${escape(alt || d.said)}" `);
    if (fresh) return make();
    if (d.alt !== alt) Object.assign(d, { alt, html: make() });
    return d.html;
}
