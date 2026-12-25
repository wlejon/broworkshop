// draw.js — lines that breakLines() made, as elements, each made exactly as wide as its place.
//
//   const lines = createLines();
//   p.append(...way.lines.map((l) => lines.line(pieces, l)));      // once they are in the document:
//   const said = lines.settle();                                    // [{ words, by, r, scale, hyphen, last }]
//
// A line is first drawn as it is, then its spaces and, within the bounds breakLines() was given, its letters take up what is
// left between what it really measures and its place.
import { h } from '/lib/kit/dom.js';

const round = (v) => Math.round(v * 1000) / 1000;

/** What lines and the marks in them look like, whatever the type. */
export const LINE_CSS = `
.bk-line { display: block; white-space: pre; }
.bk-set { display: inline-block; width: max-content; transform-origin: 0 0; }
.it { font-style: italic; }
.it .it { font-style: normal; }
.sc { font-feature-settings: 'smcp'; letter-spacing: 0.04em; }
.call { font-size: 0.62em; font-style: normal; font-variant-numeric: lining-nums; line-height: 0; vertical-align: 0.52em; margin-left: 0.08em; }
.num { font-variant-numeric: lining-nums; }
`;

export function createLines() {
    const fit = [];
    return {
        line(pieces, l) {
            // What is alike and side by side is one run, spaces and all, so that it is kerned as one.
            const runs = [], put = (cls, said) => { const text = said.replace(/\u00a0/g, ' '); if (runs.length && runs.at(-1).cls === cls) runs.at(-1).text += text; else runs.push({ cls, text }); };
            for (let i = l.from; i < l.to; i++) { const { parts, space } = pieces[i], next = pieces[i + 1]?.parts[0].cls, z = parts.at(-1).cls; for (const q of parts) put(q.cls, q.text); if (space && i < l.to - 1) put(z === next && z !== 'call' ? z : '', ' '); if (l.hyphen && i === l.to - 1) put(z, '-'); }
            const el = h('span.bk-set', null, runs.map(({ cls, text }) => (cls ? h('span', { class: cls }, text) : text)));
            fit.push({ el, l, words: pieces.slice(l.from, l.to).map((p) => p.text + (p.space ? ' ' : '')).join('') + (l.hyphen ? '-' : '') });
            return h('span.bk-line', { style: `padding-left: ${round(Math.max(0, l.x))}px; margin-left: ${round(Math.min(0, l.x))}px` }, el);
        },
        settle() {
            for (const f of fit) f.wide = f.el.offsetWidth && f.el.getBoundingClientRect().width;
            return fit.map(({ el, l, wide, words }) => {
                const gaps = (el.textContent.match(/ /g) ?? []).length, k = l.natural && l.r >= 0 ? 1 : l.scale, by = l.natural && l.r >= 0 || !gaps ? 0 : (l.w / k - wide) / gaps;
                if (by) el.style.wordSpacing = `${round(by)}px`; if (k !== 1) el.style.transform = `scaleX(${k.toFixed(5)})`;
                return { words, by, r: l.r, scale: k, hyphen: l.hyphen, last: l.last };
            });
        },
    };
}

/** How a text came out: every line, the words that were divided, the lines with the widest and the narrowest spaces. */
export const saidOf = (lines) => ({ lines, divided: lines.filter((l) => l.hyphen).map((l) => l.words.split(' ').at(-1)), loosest: [...lines].filter((l) => !l.last).sort((a, b) => b.r - a.r).slice(0, 5), tightest: [...lines].sort((a, b) => a.r - b.r).slice(0, 5) });

/** How far down a line of a role its letters stand. */
export function baselineOf(element, role) {
    const mark = h('span', { style: 'display:inline-block;width:1px;height:0' }), line = h(`div.${role}`, { style: 'position:absolute;visibility:hidden' }, h('span.bk-line', null, 'x', mark)); element.append(line);
    const y = mark.getBoundingClientRect().bottom - line.getBoundingClientRect().top; line.remove(); return y;
}
