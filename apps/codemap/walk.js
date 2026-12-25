// walk.js — where one is: a view says which picture is seen and of what, a Walk
// remembers the way there. A view is plain data and can be kept and given back:
//   { kind: 'modules', within: 'src/store' }
//   { kind: 'calls', focus: 'src/a.js/load', depth: 2, way: 'in' }
//   { kind: 'modules', among: ['src/a.js', 'src/b.js'], label: 'the files of shop' }
//   { kind: 'touch', of: 'src/a.js', picture: 'modules' }
//   { kind: 'compare', within: 'src' }
//   { kind: 'impact', of: 'HEAD~3..HEAD' }

const bare = (id) => id.replace(/\/\*?$/, '');
const lastOf = (id) => { const p = bare(id).split('/'); return p.length > 1 && /\.\w+$/.test(p[p.length - 2]) ? p.slice(-1)[0] : p.length > 2 && /\.\w+$/.test(p[p.length - 3]) ? p.slice(-2).join('.') : p.pop(); };

/** The view inside a node, or null when it is one thing and not a folder of them. */
export function inside(view, node) {
    if (view.kind === 'states' || view.kind === 'impact') return null;
    const { focus, depth, way, among, label, of, picture, ...rest } = view, kind = view.kind === 'touch' ? picture : view.kind;
    if (node.rest) return { ...rest, kind, among: node.rest, within: '' };
    if (node.id.endsWith('/')) return { ...rest, kind, within: bare(node.id) };
    return null;
}
/** The view of one thing with what is joined to it. */
export function round(view, id, { depth = 1, way = 'both' } = {}) {
    return { kind: view.kind === 'touch' ? view.picture : view.kind === 'compare' ? 'modules' : view.kind, focus: bare(id), depth, way };
}
/** The view one folder further out, or null at the top. */
export function outside(view) {
    if (view.kind === 'impact') return { kind: 'modules' };
    if (view.focus || view.among || view.kind === 'touch') { const { focus, depth, way, among, label, of, picture, ...rest } = view; return { ...rest, kind: view.kind === 'touch' ? picture : view.kind }; }
    if (!view.within) return null;
    return { ...view, within: view.within.includes('/') ? view.within.slice(0, view.within.lastIndexOf('/')) : '' };
}

/** A view in a few words. */
export function named(view) {
    if (view.kind === 'impact') return `what ${!view.of ? 'is not committed' : view.of.includes('\n') ? 'a diff' : /^[0-9a-f]{12,}$/i.test(view.of) ? view.of.slice(0, 9) : view.of} touches`;
    if (view.kind === 'touch') return `what a change to ${lastOf(view.of)} touches`;
    if (view.focus) return `${view.way === 'in' ? 'what uses' : view.way === 'out' ? 'what is used by' : 'round'} ${lastOf(view.focus)}`;
    if (view.among) return view.label || `${view.among.length} more`;
    if (view.kind === 'states') return view.variable ? `${view.variable}` : view.file ? lastOf(view.file) : 'the whole';
    return view.within || 'the whole';
}

/** The folders a view is in, outermost first, each with the view that shows it: what a line of places to click needs. */
export function crumbs(view, name) {
    const base = { kind: view.kind === 'touch' ? view.picture : view.kind === 'impact' ? 'modules' : view.kind }, out = [{ label: name || 'the whole', view: base }], parts = (view.within || '').split('/').filter(Boolean);
    parts.forEach((p, i) => out.push({ label: p, view: { ...base, within: parts.slice(0, i + 1).join('/') } }));
    if (view.focus || view.among || view.kind === 'touch' || view.kind === 'impact' || view.file) out.push({ label: named(view), view });
    return out;
}

const alike = (a, b) => { const k = (v) => JSON.stringify(Object.entries(v).filter(([, x]) => x !== '' && x != null).sort(([p], [q]) => (p < q ? -1 : 1))); return k(a) === k(b); };

export class Walk {
    constructor() { this.steps = []; this.at = -1; }
    /** `{ view, chosen, look }`: `look` is where the picture was seen from. */
    get step() { return this.steps[this.at] || null; }
    get view() { return this.step && this.step.view; }
    /** Whether one is at a view. */
    is(view) { return !!this.step && alike(this.step.view, view); }
    /** Goes to a view; what was gone back from is forgotten. False when one is there already. */
    go(view) {
        if (this.is(view)) return false;
        this.steps.length = this.at + 1;
        this.steps.push({ view, chosen: [], look: null });
        if (this.steps.length > 100) this.steps.shift();
        this.at = this.steps.length - 1;
        return true;
    }
    back() { if (this.at < 1) return false; this.at--; return true; }
    forward() { if (this.at + 1 >= this.steps.length) return false; this.at++; return true; }
    clear() { this.steps = []; this.at = -1; }
}
