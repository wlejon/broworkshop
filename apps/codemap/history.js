// history.js — what the commits say of files: when each was changed last and how
// often, and which are changed together.

const DAY = 86400000;
/** How long ago, in steps that a colour can stand for: [days, words], the newest first. */
export const AGES = [[7, 'changed within a week'], [30, 'within a month'], [90, 'within three months'], [365, 'within a year'], [Infinity, 'longer ago']];
export const OFTEN = [[40, '40 changes and more'], [15, '15 and more'], [6, '6 and more'], [2, '2 and more'], [0, 'one or none']];
/** What the boxes of a picture can be coloured by; look.js does it. */
export const COLOURS = {
    kind: { label: 'What it is', says: 'as the picture has it' },
    age: { label: 'Last change', says: 'how long ago git saw the last change' },
    often: { label: 'How often changed', says: 'how many commits changed it' },
    together: { label: 'Changed with the chosen', says: 'the share of its commits that changed the other too' },
};
/** A commit that changes more files than this says nothing of what belongs together. */
const SWEEP = 40;

export class History {
    /** `commits` as git.js gives them, the newest first; `now` is what ages are counted from. */
    constructor(commits, now = Date.now()) {
        this.commits = commits; this.now = now; this.files = new Map();
        // A file goes on under its new name: older commits have it under the old one.
        const names = new Map(), called = (p) => { for (let k = 0; names.has(p) && k < 50; k++) p = names.get(p); return p; };
        for (const c of commits) {
            c.now = [];
            const old = [];
            for (const f of c.files) {
                const p = called(f.path);
                if (f.status === 'R' && f.from !== p) old.push([f.from, p]);
                c.now.push(p);
                if (!this.files.has(p)) this.files.set(p, []);
                this.files.get(p).push(c);
            }
            for (const [from, p] of old) names.set(from, p);
        }
    }

    /** The commits that changed any of some files, the newest first. */
    commitsOf(paths) {
        if (paths.length === 1) return this.files.get(paths[0]) || [];
        const all = new Set();
        for (const p of paths) for (const c of this.files.get(p) || []) all.add(c);
        return [...all].sort((a, b) => b.time - a.time);
    }
    /** { count, last, author }, `last` null for what git does not know. */
    of(paths) { const list = this.commitsOf(paths); return { count: list.length, last: list.length ? list[0].time : null, author: list.length ? list[0].author : '', subject: list.length ? list[0].subject : '' }; }

    /** Which step of AGES or OFTEN files are in, or -1 for those without a commit. */
    age(paths) { const { last } = this.of(paths); return last === null ? -1 : AGES.findIndex(([d]) => this.now - last <= d * DAY); }
    often(paths) { const { count } = this.of(paths); return count ? OFTEN.findIndex(([n]) => count >= n) : -1; }

    /** The files changed most: [{ path, count, last }], of those that `fits` takes. */
    most(fits = () => true, most = 20) { return [...this.files].filter(([p]) => fits(p)).map(([path, list]) => ({ path, count: list.length, last: list[0].time })).sort((a, b) => b.count - a.count || (a.path < b.path ? -1 : 1)).slice(0, most); }

    /** Pairs of files that are changed together: [{ a, b, both, share }], `share` of the commits that changed the one less often changed. */
    pairs(fits = () => true, { least = 4, share = 0.5, most = 30 } = {}) {
        const seen = new Map(), times = new Map();
        for (const c of this.commits) {
            if (c.now.length > SWEEP) continue;
            const list = [...new Set(c.now)].filter(fits).sort();
            list.forEach((a, i) => { times.set(a, (times.get(a) || 0) + 1); for (const b of list.slice(i + 1)) { const k = `${a}\n${b}`; seen.set(k, (seen.get(k) || 0) + 1); } });
        }
        return [...seen].filter(([, n]) => n >= least).map(([k, both]) => { const [a, b] = k.split('\n'); return { a, b, both, share: both / Math.min(times.get(a), times.get(b)) }; }).filter((p) => p.share >= share).sort((p, q) => q.both * q.share - p.both * p.share || (p.a < q.a ? -1 : 1)).slice(0, most);
    }

    /** The files changed in the same commits as some: [{ path, both, of, share }], `share` of the commits that changed these. */
    together(paths, { least = 2, most = 30 } = {}) {
        const own = new Set(paths), seen = new Map();
        let of = 0;
        for (const c of this.commitsOf(paths)) {
            if (c.now.length > SWEEP) continue;
            of++;
            for (const p of new Set(c.now)) if (!own.has(p)) seen.set(p, (seen.get(p) || 0) + 1);
        }
        return [...seen].filter(([, n]) => n >= least).map(([path, both]) => ({ path, both, of, share: both / of })).sort((a, b) => b.both * b.share - a.both * a.share || (a.path < b.path ? -1 : 1)).slice(0, most);
    }
}

/** "3 days ago". */
export function ago(time, now = Date.now()) {
    const d = (now - time) / DAY, say = (n, word) => `${n} ${word}${n === 1 ? '' : 's'} ago`;
    if (d < 1 / 24) return 'just now';
    if (d < 1) return say(Math.floor(d * 24), 'hour');
    if (d < 14) return say(Math.floor(d), 'day');
    if (d < 60) return say(Math.floor(d / 7), 'week');
    if (d < 730) return say(Math.floor(d / 30.4), 'month');
    return say(Math.floor(d / 365), 'year');
}
