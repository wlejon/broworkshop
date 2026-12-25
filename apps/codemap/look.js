// look.js — what a picture's boxes say beside their names: colours from git or from
// how far a change reaches, sizes from lines. A spec goes in and a new one comes out.

import { called } from '/lib/diagram/from-code/calls.js';
import { clip, specOf } from '/lib/diagram/from-code/clip.js';
import { AGES, ago, OFTEN } from './history.js';

export const COLOURS = {
    kind: { label: 'What it is', says: 'as the picture has it' },
    age: { label: 'Last change', says: 'how long ago git saw the last change' },
    often: { label: 'How often changed', says: 'how many commits changed it' },
    together: { label: 'Changed with the chosen', says: 'the share of its commits that changed the other too' },
};

/** One hue from the ground up to the strongest, so that more is more of the same colour: dark, then light theme. */
const RAMP = { dark: ['#262b36', '#4a3a26', '#7a5520', '#b5761b', '#f2a33a'], light: ['#eef0f4', '#fbe3c2', '#f5c17c', '#e6923a', '#b95f0c'] };
const RIM = { dark: '#7b8496', light: '#8b94a5' };
/** Steps from 0, the strongest, as fills. */
export const ramp = (theme) => RAMP[theme].slice().reverse();

const plural = (n, word) => `${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;
const add = (n, words) => ({ ...n, detail: [n.detail, words].filter(Boolean).join(', ') });
const painted = (n, fill, theme) => { const { tone, ...rest } = n; return { ...rest, fill, stroke: RIM[theme] }; };
/** The legend without the fills it explains, which are not in the picture any more. */
const others = (spec) => (spec.legend || []).filter((l) => !l.fill || l.size);

/** Larger boxes for more lines: the area over that of the smallest goes with them. Tables keep the size of their rows. */
function sized(spec, atlas, view) {
    const lines = new Map(spec.nodes.map((n) => [n.id, linesOf(n, atlas, view, spec.facts)])), most = Math.max(...lines.values(), 0);
    if (!most) return spec;
    const nodes = spec.nodes.map((n) => {
        const l = lines.get(n.id);
        if (!l) return n;
        const k = Math.sqrt(l / most), said = add(n, plural(l, 'line'));
        return n.rows ? said : { ...said, width: Math.round(70 + 170 * k), height: Math.round(30 + 90 * k) };
    });
    return { ...spec, nodes, legend: [...(spec.legend || []), { label: 'larger: more lines', fill: 'plain', size: true }] };
}
/** The lines of a node: of a function or a class its own, else of its files. */
function linesOf(n, atlas, view, facts) {
    if (view.kind === 'states' || n.id.startsWith('from outside/') || n.id.startsWith('not made here/')) return 0;
    const s = !n.rest && atlas.symbol(view.kind, n.id.replace(/\/$/, ''));
    if (s && s.kind !== 'file' && (s.picture === 'calls' || s.picture === 'classes')) return atlas.span(s);
    if (view.kind === 'tables') return 0;
    return atlas.lines(atlas.filesOf(view.kind, n, facts));
}

/**
 * A spec with colours and sizes. `colour` is one of COLOURS, `size` true sizes by lines, `history` a History
 * (without it nothing of git is shown), `chosen` the files that 'together' is about, `theme` 'dark' or 'light'.
 */
export function dressed(spec, { atlas, view, colour = 'kind', size = false, history = null, chosen = [], theme = 'dark' }) {
    if (size) spec = sized(spec, atlas, view);
    if (!history || colour === 'kind' || view.kind === 'states') return spec;
    const fills = ramp(theme), files = new Map(spec.nodes.map((n) => [n.id, atlas.filesOf(view.kind, n, spec.facts)])), legend = others(spec), outside = (n) => !files.get(n.id).length;
    let step, words, steps;
    if (colour === 'age') { step = (n) => history.age(files.get(n.id)); words = (n) => { const { last } = history.of(files.get(n.id)); return last === null ? 'not in git' : ago(last, history.now); }; steps = AGES.map(([, w]) => w); } else if (colour === 'often') { step = (n) => history.often(files.get(n.id)); words = (n) => plural(history.of(files.get(n.id)).count, 'change'); steps = OFTEN.map(([, w]) => w); } else {
        if (!chosen.length) return { ...spec, legend: [...legend, { label: 'choose a box to see what is changed with it' }] };
        const own = new Set(chosen), found = new Map(history.together(chosen, { least: 1, most: Infinity }).map((t) => [t.path, t.share])), of = (n) => { const f = files.get(n.id); return f.length && f.every((p) => own.has(p)) ? 2 : Math.max(0, ...f.map((p) => found.get(p) || 0)); };
        step = (n) => { const s = of(n); return s > 1 ? 9 : s >= 0.6 ? 0 : s >= 0.35 ? 1 : s >= 0.15 ? 2 : s > 0 ? 3 : 4; };
        words = (n) => { const s = of(n); return s > 1 ? '' : s > 0 ? `with it ${Math.round(s * 100)}%` : ''; };
        steps = ['in 60% of its commits and more', '35% and more', '15% and more', 'fewer', 'never'];
    }
    const seen = new Set(), nodes = spec.nodes.map((n) => {
        if (outside(n)) return n;
        const k = step(n);
        if (k === 9) return { ...n, tone: 'solid' };
        if (k < 0) return add({ ...painted(n, fills[4], theme), dashed: true }, words(n));
        seen.add(k);
        return add(painted(n, fills[k], theme), words(n));
    });
    return { ...spec, nodes, legend: [...legend, ...steps.map((label, k) => ({ label, fill: fills[k], stroke: RIM[theme] })).filter((_, k) => seen.has(k))] };
}

/**
 * The picture of what a change touches, its boxes coloured by how many steps away they are. `touched` is what
 * atlas.touch() gives; `within`, `among` and `max` as in the other pictures.
 */
export function reached(touched, { theme = 'dark', within = '', among = null, max = 36 } = {}) {
    const items = [...touched.distance.keys()].filter((id) => id === touched.of.id || touched.distance.get(id) || touched.links.some((l) => l.from === id || l.to === id)), c = clip(items, touched.links, { max, within, among, keep: [touched.of.id], hubs: false }), tests = touched.tests.length, noun = { calls: ['function', 'functions'], targets: ['target', 'targets'], tables: ['table', 'tables'] }[touched.picture] || ['file', 'files'];
    const look = (q) => (touched.picture === 'calls' ? called(q, touched.src) : { label: touched.picture === 'targets' || touched.picture === 'tables' ? q.path.split('/').pop() : q.label });
    const spec = specOf(c, { noun, node: look, says: { count: 'more uses' }, notes: [touched.rows.length ? `${plural(touched.rows.length, noun[0])} in ${plural(touched.files.length + tests, 'file')} can be reached${tests ? `, ${plural(tests, 'test file')} among them` : ''}.` : 'Nothing here uses it.'] });
    const fills = ramp(theme), far = (n) => { if (touched.distance.has(n.id)) return touched.distance.get(n.id); const ids = n.rest || [n.id.replace(/\/$/, '')]; let least = Infinity; for (const [id, d] of touched.distance) if (d < least && ids.some((i) => id === i || id.startsWith(`${i}/`))) least = d; return least; }, seen = new Set();
    const nodes = spec.nodes.map((n) => { const d = far(n); if (!d) return { ...n, tone: 'solid' }; if (d === Infinity) return n; const k = Math.min(d, 4) - 1; seen.add(k); return painted(n, fills[k], theme); });
    return { ...spec, title: `What a change to ${touched.of.of ? `${touched.of.of}.` : ''}${touched.of.name} would touch`, nodes, legend: [...others(spec), ...['uses it', 'uses what uses it', 'three steps away', 'farther'].map((label, k) => ({ label, fill: fills[k], stroke: RIM[theme] })).filter((_, k) => seen.has(k))] };
}
