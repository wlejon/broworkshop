// ledger.js — every decision of a performance, with its reason, and how it is
// overruled: by a mark in the score, or by the caller.
//
// A mark is words that begin with '=': '=rubato 0.2', '=pedal off', '=breath'. What
// a musician would write is understood too: 'senza rubato', 'senza ped.', 'solo'.

const S = bro.score;

/** Rules about one place: a mark holds for its bar. The others hold from their mark to the next, or to '=rule auto'. */
export const POINTS = new Set(['breath', 'pause', 'linger', 'trill', 'trill-speed', 'grace', 'turn', 'roll', 'bow', 'swell', 'ending']);
/** What can be decided, and what its value is. */
export const RULES = {
    rubato: 'how far the tempo gives over a phrase, 0 to 1', pause: 'seconds of silence before a new phrase', linger: 'how much longer the summit of a phrase is held, 0.1 for a tenth', ending: 'the tempo at the very end, 0.5 for half', swing: 'where the offbeat eighth falls, 0.5 to 0.75',
    behind: 'milliseconds the soloist plays after the beat', 'melody-early': 'milliseconds the melody comes before its chord', spread: 'milliseconds the players are apart', touch: 'how much of its length an unmarked note sounds, 0.3 to 1.05',
    voicing: 'steps of loudness between the melody and the rest', arch: 'steps of loudness a phrase rises to its summit', metre: 'steps of loudness on a downbeat', level: 'loudness of a phrase, 1 to 127, where nothing is written', swell: 'decibels a held note grows',
    pedal: "'harmony', 'half' or 'off'", bow: "'down' or 'up'", breath: 'seconds taken for a breath', trill: "'upper' or 'main', the note it begins on", 'trill-speed': 'notes in a second', grace: "'before' or 'on' the beat", turn: "'on' the note or 'after' it", roll: "'before' or 'on' the beat", lead: "'on' where this part has the melody",
};
// Words of musicians, as rules.
const WORDS = [
    [/^(senza rubato|tempo giusto|in strict time)\b/i, 'rubato', 'off'], [/^(rubato|tempo rubato|ad lib)/i, 'rubato', '*1.6'], [/^(senza ped|secco|no pedal)/i, 'pedal', 'off'], [/^(con ped|col ped|ped\. simile)/i, 'pedal', 'auto'],
    [/^(solo|melody)\b/i, 'lead', 'on'], [/^(tutti|a 2)\b/i, 'lead', 'auto'], [/^(swing|swung)\b/i, 'swing', 'on'], [/^(straight|even) ?(eighths|8ths)?/i, 'swing', 'off'], [/^(non legato|detached)\b/i, 'touch', 0.72], [/^(sempre )?legato\b/i, 'touch', 1.02],
];

const parse = (v) => (v === undefined || v === '' ? 'on' : isFinite(Number(v)) ? Number(v) : v);

/** The marks of a score that say how to play it: [{rule, value, part, q, bar, text}], `q` in quarters as played. */
export function marksOf(score, bars) {
    const out = [];
    for (const b of bars) score.parts.forEach((p, part) => {
        for (const m of p.bars[b.bar].marks) {
            if (m.kind !== 'words') continue;
            const own = /^=\s*([a-z-]+)\s*(\S*)\s*$/i.exec(m.text), known = !own && WORDS.find((w) => w[0].test(m.text));
            if (own && !RULES[own[1]]) throw new RangeError(`lib/perform: '${m.text}' in bar ${score.bars[b.bar].number} is none of ${Object.keys(RULES).join(', ')}`);
            if (own || known) out.push({ rule: own ? own[1] : known[1], value: own ? parse(own[2]) : known[2], part, q: b.quarter + m.at.valueOf() * 4, bar: b.bar, text: m.text });
        }
    });
    return out.sort((a, b) => a.q - b.q);
}

const settle = (v, own, on) => {
    if (v === 'auto') return own;
    if (typeof v === 'function') return v(own);
    if (v === false || v === 'off' || v === 'none') return typeof own === 'number' ? 0 : 'off';
    if (v === true || v === 'on') return own === 0 || own === 'off' || own === undefined ? on : own;
    if (typeof v === 'string' && v[0] === '*') return typeof own === 'number' ? own * Number(v.slice(1)) : own;
    return v;
};

export class Ledger {
    /** `bars` as a performance has them; `override` is {rule: value}, or 'rule/Part', 'rule/12' (the printed bar), 'rule/Part/12'. */
    constructor(score, bars, override) {
        Object.assign(this, { score, bars, override: override || {}, marks: marksOf(score, bars), list: [] });
        for (const k of Object.keys(this.override)) if (!RULES[k.split('/')[0]]) throw new RangeError(`lib/perform: '${k}' is about none of ${Object.keys(RULES).join(', ')}`);
    }
    barAt(q) { const { bars } = this; let lo = 0, hi = bars.length - 1; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].quarter <= q + 1e-6) lo = m; else hi = m - 1; } return bars[lo]; }
    endOf(bar) { const next = this.bars[bar.order + 1]; return next ? next.quarter : Infinity; }
    marked(rule, part, q) {
        let found = null;
        for (const m of this.marks) {
            if (m.q > q + 0.01) break;
            if (m.rule !== rule || part !== null && m.part !== part) continue;
            found = POINTS.has(rule) && q >= this.endOf(this.barAt(m.q)) - 0.001 ? null : m;
        }
        return found;
    }
    given(rule, part, q) {
        const o = this.override, name = part === null ? '' : this.score.parts[part].name, { number } = this.score.bars[this.barAt(q).bar];
        for (const k of [`${rule}/${name}/${number}`, `${rule}/${number}`, `${rule}/${name}`, rule]) if (o[k] !== undefined) return o[k];
        return undefined;
    }
    /**
     * What holds in the end for {rule, part, q, to, value, on, text, why}: the style's
     * own `value`, or a mark's, or the caller's. `on` is for a rule switched on that the
     * style leaves off; `text(value)` says what is done.
     */
    decide(d) {
        const part = d.part === undefined ? null : d.part, where = d.about === undefined ? d.q : d.about, mark = this.marked(d.rule, part, where), given = this.given(d.rule, part, where);
        let value = d.value, by = 'style', { why } = d;
        if (mark && mark.value !== 'auto') { value = settle(mark.value, d.value, d.on); by = 'mark'; why = `'${mark.text}' stands in the score`; }
        if (given !== undefined) { value = settle(given, d.value, d.on); by = 'override'; why = 'the caller said so'; }
        if (value === undefined) value = d.value;
        if (by !== 'style' || value && value !== 'off') {
            const bar = this.barAt(where), { number } = this.score.bars[bar.bar], name = part === null ? '' : this.score.parts[part].name;
            this.list.push({ id: [d.rule, name, number].filter((x) => x !== '').join('/'), rule: d.rule, part, bar: bar.bar, order: bar.order, beat: Math.round((where - bar.quarter) * 100) / 100 + 1, from: d.q, to: d.to === undefined ? d.q : d.to, value, own: d.value, by, text: value && value !== 'off' ? d.text(value) : `no ${d.rule}`, why });
        }
        return value;
    }
    /** A rule that holds on and on, as a function of the place: decided again wherever a mark about it stands. */
    stretch(d, end) {
        const part = d.part === undefined ? null : d.part, turns = [0, ...this.marks.filter((m) => m.rule === d.rule && (part === null || m.part === part) && m.q > 0.01 && m.q < end).map((m) => m.q)].filter((q, i, all) => !i || q > all[i - 1]);
        const list = turns.map((q, i) => ({ q, value: this.decide(Object.assign({}, d, { q, to: turns[i + 1] || end })) }));
        return (q) => { let v = list[0].value; for (const x of list) { if (x.q > q + 0.01) break; ({ value: v } = x); } return v; };
    }
    /** The marks that ask for something at a place where the style may have nothing. */
    asked(rule, part) { return this.marks.filter((m) => m.rule === rule && (part === null || m.part === part) && m.value !== 'auto' && m.value !== 'off' && m.value !== 0); }
}

/**
 * Overrules a decision by a mark in the score, which is changed: the same rule with
 * another value, 'off', or 'auto' to take the mark away. A rule that holds on is given
 * back to the style where the decision ended.
 */
export function overrule(score, decision, value) {
    const { rule, part, bar, beat } = decision, p = score.parts[part === null ? 0 : part], at = S.fraction(Math.round((beat - 1) * 96), 384);
    const put = (b, place, text, end) => {
        const { marks } = p.bars[b], i = marks.findIndex((m) => m.kind === 'words' && m.at.eq(place) && new RegExp(`^=\\s*${rule}(\\s|$)`).test(m.text));
        // What somebody wrote where this one ends goes on standing.
        if (end && i >= 0 && !/\sauto\s*$/.test(marks[i].text)) return;
        if (i >= 0) marks.splice(i, 1);
        if (text) { marks.push({ at: place, staff: 0, kind: 'words', text }); marks.sort((a, c) => a.at.cmp(c.at)); }
    };
    put(bar, at, value === 'auto' ? '' : `=${rule} ${typeof value === 'number' ? Math.round(value * 1000) / 1000 : value}`);
    if (POINTS.has(rule)) return score;
    // Where it ends, in the bars as written.
    const length = decision.to - decision.from;
    let b = bar, left = length + (beat - 1);
    while (b < score.bars.length && left >= score.bars[b].length.valueOf() * 4 - 1e-6) { left -= score.bars[b].length.valueOf() * 4; b++; }
    if (b < score.bars.length && !(b === bar && left <= beat - 1 + 1e-6)) put(b, S.fraction(Math.round(left * 96), 384), value === 'auto' ? '' : `=${rule} auto`, true);
    return score;
}
