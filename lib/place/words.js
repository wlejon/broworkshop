// lib/place/words.js: numbers and lists as they are said, and the answer every question gets:
// its sentences, what it takes for granted, and its map.

export const listed = (all, last = 'and') => (all.length < 2 ? all.join('') : `${all.slice(0, -1).join(', ')} ${last} ${all[all.length - 1]}`);
export const counted = (n, one, many = `${one}s`) => `${n ? Math.round(n).toLocaleString('en-US') : 'no'} ${Math.round(n) === 1 ? one : many}`;
export const capital = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** 0.42 as '42%', and what is next to nothing or to all as that. */
export const share = (x) => (x > 0 && x < 0.01 ? 'under 1%' : x < 1 && x > 0.99 ? 'over 99%' : `${Math.round(x * 100)}%`);
export const far = (m) => (m >= 1000 ? `${(m / 1000).toFixed(1)} km` : `${m < 100 ? Math.max(1, Math.round(m / 5) * 5 || Math.round(m)) : Math.round(m / 10) * 10} m`);
export const minutes = (seconds) => { const m = Math.max(1, Math.round(seconds / 60)); return m === 1 ? 'a minute' : `${m} minutes`; };
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));

/** What a question gets: { sentences, assumed, text } and the question's own results; `map()` draws it. */
export class Answer {
    #here;
    #draw;
    constructor(here, { sentences, assumed = [], draw, ...results }) {
        this.#here = here;
        this.#draw = draw;
        this.sentences = sentences.filter(Boolean);
        this.assumed = [...assumed.filter(Boolean), ...here.assumed];
        Object.assign(this, results);
    }
    get text() { return this.sentences.join(' '); }
    toString() { return this.text; }
    /** A bro.geo.map of it. `options` go over its title, layers' box, size and theme; some answers have their own, such as shade's `hour`. */
    map(options = {}) {
        return this.#here.map({ ...this.drawing(options), ...options });
    }
    /** What that map draws over the town, for a map of one's own: { title, subtitle, under, layers }, as bro.geo.map takes layers. */
    drawing(options = {}) {
        return { under: [], layers: [], subtitle: this.sentences[0], ...this.#draw(options) };
    }
}
