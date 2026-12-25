// lib/diagram/from-code/states.js — the state machine a source has in it.
//
// Two ways of writing one are read. A table: `{ idle: { start: 'running' } }`, or
// states with `on`, `always`, `after` and `initial` as XState has them. And a
// variable that is given one name after another, in any language with braces, and in
// Python, whose blocks are given some (python.js): what it was before is known from the
// `case`, the arm of a `match` or the `if` round the assignment,
// what makes it change from the function, the event tested, or the condition.

import { clip, many } from './clip.js';
import { PYTHON, RUST } from './languages.js';
import { tokensOf } from './lexed.js';
import { braced } from './python.js';
import { isTest, Sources } from './sources.js';
import { isWord, partners, quoted, said } from './tokens.js';

const SOURCE = /\.(?:[mc]?[jt]sx?|c|cc|cpp|cxx|h|hh|hpp|hxx|mm?|java|cs|go|kt|swift|pyw?|rs)$/i;
const NAMED = /state|status|mode|phase|stage|step/i;
const CONTROL = new Set(['if', 'for', 'while', 'switch', 'catch', 'return', 'function', 'with', 'else', 'do', 'foreach', 'lock', 'using', 'synchronized', 'sizeof']);
const HOLDS = /^(?:class|struct|namespace|interface|enum|union|impl|trait|mod|object|module|try|finally)$/;
const EVENT = /^(?:e|ev|event|evt|msg|message|action|type|kind|key|signal|input|cmd|command|code|name)$/i;
const START = /^(?:constructor|init|initialize|setup|create|main|new)$/i;

// --- tables ------------------------------------------------------------------------------------

/** A literal as what it says: a Map, a list, a string, `{ word }` for a name, null for what is computed. [value, where it ends]. */
function literal(toks, to, i) {
    const a = toks[i];
    if (!a) return [null, i];
    let v = null, e = i + 1;
    if (a.t === '{') {
        v = new Map(); e = to[i];
        for (let j = i + 1; j < e;) {
            const k = toks[j], name = k.k === 'string' ? quoted(k) : k.t === '[' && to[j] > j ? toks[to[j] - 1].t : k.t;
            let c = k.t === '[' && to[j] > j ? to[j] + 1 : j + 1;
            if (toks[c] && toks[c].t === ':') { const [q, z] = literal(toks, to, c + 1); v.set(name, q); c = z; } else if (isWord(k)) v.set(name, null);
            while (c < e && toks[c].t !== ',') c = to[c] > c ? to[c] + 1 : c + 1;
            j = c + 1;
        }
        e++;
    } else if (a.t === '[') {
        v = []; const end = to[i];
        for (let j = i + 1; j < end;) { const [q, z] = literal(toks, to, j); v.push(q); let c = z; while (c < end && toks[c].t !== ',') c = to[c] > c ? to[c] + 1 : c + 1; j = c + 1; }
        e = end + 1;
    } else if (a.k === 'string') v = quoted(a);
    else if (isWord(a)) { let last = a.t; while (toks[e] && toks[e].t === '.' && isWord(toks[e + 1])) { last = toks[e + 1].t; e += 2; } v = { word: last }; }
    // Only what stands alone is a value; `a + b` or `f(x)` is not.
    if (toks[e] && !/^[,}\]);]$/.test(toks[e].t) && !toks[e].nl && !/^(?:as|satisfies)$/.test(toks[e].t)) return [v instanceof Map || Array.isArray(v) ? v : null, e];
    return [v, e];
}
const textOf = (v) => (typeof v === 'string' ? v : v && v.word ? v.word : null);

/** An XState machine as `{ states, links, starts, ends, groups }`. */
function chart(root) {
    const m = { sure: true, states: new Map(), links: [], starts: [], ends: [], groups: [] }, waiting = [], ids = new Map();
    const walk = (node, path) => {
        const states = node.get('states');
        if (!(states instanceof Map)) return;
        const first = textOf(node.get('initial'));
        for (const [name, s] of states) {
            const id = path ? `${path}.${name}` : name, inner = s instanceof Map && s.get('states') instanceof Map;
            if (inner) m.groups.push({ id, label: name, parent: path || null }); else m.states.set(id, { label: name, group: path || null });
            if (!(s instanceof Map)) continue;
            if (textOf(s.get('id'))) ids.set(textOf(s.get('id')), id);
            if (textOf(s.get('type')) === 'final') m.ends.push(id);
            const go = (v, event) => {
                for (const q of Array.isArray(v) ? v : [v]) {
                    const target = q instanceof Map ? textOf(q.get('target')) : textOf(q);
                    if (!target) continue;
                    const guard = q instanceof Map ? textOf(q.get('guard') ?? q.get('cond')) : null;
                    waiting.push({ from: id, path, target, event: event + (guard ? ` [${guard}]` : '') });
                }
            };
            for (const [key, says] of [['on', (e) => e], ['after', (e) => `after ${e}`]]) if (s.get(key) instanceof Map) for (const [e, v] of s.get(key)) go(v, says(e));
            if (s.has('always')) go(s.get('always'), '');
            const calls = s.get('invoke');
            for (const q of Array.isArray(calls) ? calls : [calls]) if (q instanceof Map) for (const [k, says] of [['onDone', 'done'], ['onError', 'error']]) if (q.has(k)) go(q.get(k), says);
            if (s.has('onDone')) go(s.get('onDone'), 'done');
            walk(s, id);
        }
        if (first && states.has(first)) m.starts.push({ id: path ? `${path}.${first}` : first, group: path || null });
    };
    walk(root, '');
    const known = (id) => m.states.has(id) || m.groups.some((g) => g.id === id);
    for (const w of waiting) {
        let to = null;
        if (w.target[0] === '#') { const [id, ...rest] = w.target.slice(1).split('.'); to = [ids.get(id), ...rest].filter(Boolean).join('.'); } else if (w.target[0] === '.') to = w.from + w.target;
        else for (let p = w.path; ; p = p.includes('.') ? p.slice(0, p.lastIndexOf('.')) : '') { const id = p ? `${p}.${w.target}` : w.target; if (known(id)) { to = id; break; } if (!p) break; }
        // From a state to one inside it is where that begins, not a change.
        if (to && known(to) && !to.startsWith(`${w.from}.`) && !w.from.startsWith(`${to}.`)) m.links.push({ from: [w.from], to, event: w.event });
    }
    return m;
}

/** A table from each state to what follows it, or null when it is none: most of what it names has to be a state of it. */
function table(v) {
    const names = [...v.keys()], links = [];
    let hit = 0, all = 0;
    if (names.length < 2) return null;
    for (const [from, q] of v) {
        const pairs = q instanceof Map ? [...q.get('on') instanceof Map ? q.get('on') : q] : Array.isArray(q) ? q.map((t) => ['', t]) : typeof q === 'string' || (q && q.word) ? [['', q]] : [];
        for (const [event, t] of pairs) for (const one of Array.isArray(t) ? t : [t]) {
            const to = textOf(one instanceof Map ? one.get('target') ?? one.get('to') ?? one.get('next') : one);
            if (!to) continue;
            all++;
            if (v.has(to)) { hit++; links.push({ from: [from], to, event }); }
        }
    }
    // Words that map to words may be opposites as well as states: `{ left: 'right' }`.
    const sure = [...v.values()].some((q) => q instanceof Map || Array.isArray(q));
    if (hit < 2 || hit < all * 0.7 || (!sure && names.length < 3)) return null;
    return { sure, states: new Map(names.map((n) => [n, { label: n, group: null }])), links, starts: [], ends: [], groups: [] };
}

function tablesIn(toks, to) {
    const out = [];
    for (let i = 0; i < toks.length; i++) {
        if (toks[i].t !== '{' || to[i] <= i || (toks[i - 1] && toks[i - 1].t === ')')) continue;
        const [v] = literal(toks, to, i);
        if (!(v instanceof Map)) continue;
        const m = v.get('states') instanceof Map ? chart(v) : table(v);
        if (!m || !m.links.length) continue;
        let j = i - 1;
        while (j > 0 && toks[j].nl === false && !(isWord(toks[j]) && toks[j + 1] && /^[=:]$/.test(toks[j + 1].t))) j--;
        out.push({ ...m, name: (v.has('id') && textOf(v.get('id'))) || (isWord(toks[j]) ? toks[j].t : 'states'), line: toks[i].line });
        i = to[i];
    }
    return out;
}

// --- variables -------------------------------------------------------------------------------------

/** The end of a chain `this.a.b` whose last name is at i, and where the chain begins. */
function begins(toks, i) { while (i > 1 && /^(?:\.|->|::|\?\.)$/.test(toks[i - 1].t) && (isWord(toks[i - 2]) || toks[i - 2].t === ')')) i -= 2; return i; }

/** The state a constant at i names: `'idle'`, `State.Idle`, `State::Idle`, `IDLE`; [name, where it ends] or null. */
function constant(toks, i) {
    const a = toks[i];
    if (!a) return null;
    if (a.k === 'string') { const s = quoted(a); return s && s.length < 40 && !/[\n{}]/.test(s) ? [s, i + 1] : null; }
    if (!isWord(a)) return null;
    let j = i;
    while (toks[j + 1] && /^(?:\.|::)$/.test(toks[j + 1].t) && isWord(toks[j + 2])) j += 2;
    const last = toks[j].t, next = toks[j + 1] && toks[j + 1].t;
    if (next === '(' || next === '[' || next === '->' || /^(?:this|self|null|nullptr|undefined|true|false|NULL)$/.test(last)) return null;
    if (j > i ? /^[A-Z]/.test(toks[j - 2].t) || /^[A-Z][A-Z\d_]*$|^k[A-Z]/.test(last) : /^[A-Z][A-Z\d_]+$|^k[A-Z]\w+$/.test(last)) return [last, j + 1];
    return null;
}

const plainName = (s) => s.replace(/^(?:m_|s_|_+|#)|_+$/g, '');

/** `const [state, setState] = useState('idle')`: the setter -> the variable and what it begins as. */
function hooksIn(toks) {
    const out = new Map();
    for (let i = 0; i + 8 < toks.length; i++) {
        if (toks[i].t !== '[' || !isWord(toks[i + 1]) || toks[i + 2].t !== ',' || !isWord(toks[i + 3]) || toks[i + 4].t !== ']' || toks[i + 5].t !== '=') continue;
        let j = i + 6;
        while (j < i + 20 && toks[j] && toks[j].t !== '(' && toks[j].t !== ';') j++;
        const c = toks[j] && toks[j].t === '(' ? constant(toks, j + 1) : null;
        out.set(toks[i + 3].t, { name: toks[i + 1].t, first: c ? c[0] : null });
    }
    return out;
}

/** Variables that are given constants and asked about: name -> how likely each is a state. */
function candidates(toks, rust) {
    const out = new Map(), hooks = hooksIn(toks), of = (name) => { const n = plainName(name); if (!out.has(n)) out.set(n, { set: new Set(), asked: 0 }); return out.get(n); };
    // What stands at i, or on either side of the ? that follows.
    const given = (name, i) => {
        // state = match ... { a => X, b => Y }
        if (rust && toks[i] && toks[i].t === 'match') { for (let j = i; j < i + 400 && toks[j] && toks[j].t !== ';'; j++) if (toks[j].t === '=>') { const q = constant(toks, j + 1); if (q) of(name).set.add(q[0]); } return; }
        const c = constant(toks, i);
        if (c) { of(name).set.add(c[0]); return; }
        for (let j = i; j < i + 24 && toks[j] && !/^[;,}]$/.test(toks[j].t); j++) {
            if (toks[j].t !== '?') continue;
            const yes = constant(toks, j + 1), no = yes && toks[yes[1]] && toks[yes[1]].t === ':' ? constant(toks, yes[1] + 1) : null;
            for (const q of [yes, no]) if (q) of(name).set.add(q[0]);
            return;
        }
    };
    for (let i = 1; i < toks.length; i++) {
        const { t } = toks[i], p = toks[i - 1];
        if (rust && t === 'match') for (let j = i + 1; toks[j] && toks[j].t !== '{'; j++) if (isWord(toks[j]) && toks[j + 1] && /^[,){]$/.test(toks[j + 1].t)) of(toks[j].t).asked += 2;
        if (t === '=' && isWord(p)) given(p.t, i + 1);
        else if (/^[=!]==?$/.test(t) && isWord(p) && constant(toks, i + 1)) of(p.t).asked++;
        else if (t === '(' && p.t === 'switch') { let j = i + 1; while (toks[j + 1] && toks[j + 1].t !== ')') j++; if (isWord(toks[j])) of(toks[j].t).asked += 2; } else if (t === '(' && hooks.has(p.t)) given(hooks.get(p.t).name, i + 1);
    }
    for (const { name, first } of hooks.values()) if (first && out.has(plainName(name))) of(name).set.add(first);
    return [...out].filter(([, c]) => c.set.size > 1 && c.asked).map(([name, c]) => ({ name, score: c.set.size + Math.min(6, c.asked) + (NAMED.test(name) ? 12 : 0) })).sort((a, b) => b.score - a.score);
}

class Walk {
    constructor(toks, to, name, rust) {
        this.toks = toks; this.to = to; this.name = name; this.rust = rust; this.links = []; this.states = new Map(); this.starts = new Set(); this.setters = new Map();
        this.find();
        for (const [set, h] of hooksIn(toks)) if (plainName(h.name) === name) { this.setters.set(set, 0); if (h.first) this.starts.add(this.state(h.first)); }
        this.block(0, toks.length, { from: null, event: '', fn: '', deep: 0 });
    }
    end(i) { return this.to[i] < 0 ? this.toks.length : this.to[i]; }
    is(i, t) { return !!this.toks[i] && this.toks[i].t === t; }
    mine(i) { return isWord(this.toks[i]) && plainName(this.toks[i].t) === this.name; }
    state(s) { if (!this.states.has(s)) this.states.set(s, { label: s, group: null }); return s; }

    /** Functions that set the variable from what they are given: a call of one is an assignment. */
    find() {
        const { toks } = this;
        for (let i = 1; i < toks.length; i++) {
            if (!this.is(i, '=') || !this.mine(i - 1) || !isWord(toks[i + 1]) || /^(?:\.|\(|::|->)$/.test(toks[i + 2]?.t || '') || constant(toks, i + 1)) continue;
            // Out to the brace of the function round it, and to what it takes.
            for (let j = i, deep = 0; j > 0; j--) {
                if (this.is(j, '}')) { j = this.to[j] > 0 ? this.to[j] : j; continue; }
                if (!this.is(j, '{')) continue;
                if (++deep > 3) break;
                const f = this.header(j);
                if (!f) continue;
                const takes = [];
                for (let k = f.open + 1, start = k; k <= f.close; k++) { if (k === f.close || this.is(k, ',')) { const words = toks.slice(start, k); const cut = words.findIndex((w) => w.t === ':' || w.t === '='), own = (cut < 0 ? words : words.slice(0, cut)).filter(isWord); if (own.length) takes.push(own[own.length - 1].t); start = k + 1; } }
                if (takes[0] === 'self') takes.shift();
                const at = takes.indexOf(toks[i + 1].t);
                if (at >= 0 && f.name) this.setters.set(f.name, at);
                break;
            }
        }
    }
    /** The function whose body opens at j: `{ name, open, close }`, or null for another block. */
    header(j) {
        const { toks } = this;
        let k = j - 1, open = -1, one = false;
        // `x => {` has its one parameter where others have brackets; `open` is then what stands before it.
        if (this.is(k, '=>') && isWord(toks[--k]) && !/^(?:[:.<>|&]|=>)$/.test(toks[k - 1]?.t || '')) { open = k - 1; one = true; } else {
            // Between ) and {: a type given back, const, noexcept, override.
            for (let n = 0; n < 8 && k > 0 && toks[k].t !== ')' && (isWord(toks[k]) || /^(?:[:*&.<>?|]|::|->)$/.test(toks[k].t)) && !CONTROL.has(toks[k].t); n++) { if (HOLDS.test(toks[k].t)) return null; k--; }
            if (!this.is(k, ')') || this.to[k] < 0) return null;
            open = this.to[k];
            // Foo::Foo() : a(1), b(2) { }: back past what a constructor of C++ sets first.
            for (let q = open - 1; isWord(toks[q]) && /^[,:]$/.test(toks[q - 1]?.t || '') && /^[)}]$/.test(toks[q - 2]?.t || '') && this.to[q - 2] > 0;) { const last = this.to[q - 2]; if (this.is(q - 1, ':')) { k = q - 2; open = last; break; } q = last - 1; }
        }
        const b = one ? open : open - 1;
        if (one) k++;
        // `lock` and `using` are words of some languages and names in others: after `def`, or with nothing in the brackets, one is a name.
        if (b >= 0 && CONTROL.has(toks[b].t) && toks[b].t !== 'function' && !(isWord(toks[b]) && (/^(?:def|fn|func|function)$/.test(toks[b - 1]?.t || '') || (open + 1 === k && /^(?:lock|using|with|foreach|synchronized)$/.test(toks[b].t))))) return null;
        if (b >= 0 && isWord(toks[b]) && toks[b].t !== 'function' && toks[b].t !== 'async') return { name: toks[b].t, open, close: k };
        // Without a name: what it is given to, or the string or name beside it in a call.
        const p = toks[b] && (toks[b].t === 'function' || toks[b].t === 'async') ? b - 1 : b, q = toks[p];
        if (q && (q.t === '=' || q.t === ':') && isWord(toks[p - 1])) return { name: toks[p - 1].t, open, close: k };
        if (q && q.t === ',' && toks[p - 1].k === 'string') return { name: quoted(toks[p - 1]), open, close: k, event: true };
        if (q && q.t === '(' && isWord(toks[p - 1])) return { name: /^set(?:Timeout|Interval)$/.test(toks[p - 1].t) ? 'time passes' : /^(?:then|catch|finally)$/.test(toks[p - 1].t) ? toks[p - 1].t : '', open, close: k, event: true, inner: true };
        return { name: '', open, close: k, inner: true };
    }

    /** What a condition says: `{ is: [states], not: [states], says }`, `says` being the rest of it as text or the event it asks for. */
    asks(lo, hi) {
        const { toks } = this, is = [], not = [];
        let first = hi, last = lo, event = '';
        for (let i = lo; i < hi; i++) {
            if (!/^[=!]==?$/.test(toks[i].t)) continue;
            const left = this.mine(i - 1), c = left || EVENT.test(toks[i - 1]?.t || '') ? constant(toks, i + 1) : this.mineRight(i, hi) && constant(toks, begins(toks, i - 1));
            if (!c) continue;
            if (left || this.mineRight(i, hi)) { (toks[i].t[0] === '=' ? is : not).push(this.state(c[0])); first = Math.min(first, begins(toks, i - 1)); last = Math.max(last, left ? c[1] : this.mineRight(i, hi)); } else if (toks[i].t[0] === '=') event = event ? `${event}, ${c[0]}` : c[0];
        }
        const rest = (a, b) => { while (a < b && /^(?:&&|\|\||\()$/.test(toks[a].t)) a++; while (b > a && /^(?:&&|\|\|)$/.test(toks[b - 1].t)) b--; return b > a ? said(toks, a, b, 26) : ''; };
        return { is, not, says: event || (first < hi ? [rest(lo, first), rest(last, hi)].filter(Boolean).join(' && ') : rest(lo, hi)) };
    }
    /** When the variable is on the right of the sign at i, what follows it; else 0. */
    mineRight(i, hi) { let j = i + 1; while (j + 2 < hi && /^(?:\.|->|::|\?\.)$/.test(this.toks[j + 1].t)) j += 2; return j < hi && this.mine(j) ? j + 1 : 0; }

    /** What follows the statement at i. */
    stop(i, hi) {
        const { toks } = this;
        if (i >= hi) return hi;
        if (this.is(i, '{')) return Math.min(this.end(i) + 1, hi);
        if (/^(?:if|for|while|switch|with)$/.test(toks[i].t)) {
            let e = i + 1;
            if (this.is(e, '(')) e = this.end(e) + 1; else while (e < hi && !this.is(e, '{')) e++;
            e = this.stop(e, hi);
            while (toks[i].t === 'if' && e < hi && this.is(e, 'else')) e = this.stop(e + 1, hi);
            return e;
        }
        for (let j = i; j < hi; j++) { if (this.is(j, ';')) return j + 1; if (this.is(j, '}')) return j; if (j > i && toks[j].nl && isWord(toks[j]) && !/operator|punctuation/.test(toks[j - 1].k)) return j; if (this.to[j] > j) j = this.end(j); }
        return hi;
    }
    /** What is known where a condition did not hold. One with more to it than the state says nothing then. */
    other(q, c) {
        if (q.says || (q.is.length && q.not.length)) return { ...c };
        if (q.not.length) return { ...c, from: q.not, but: null };
        if (q.is.length) return c.from ? { ...c, from: c.from.filter((f) => !q.is.includes(f)) } : { ...c, but: [...(c.but || []), ...q.is] };
        return { ...c };
    }
    leaves(lo, hi) { for (let i = lo; i < hi; i++) { if (/^(?:return|throw|break|continue|goto)$/.test(this.toks[i].t)) return true; if (this.is(i, '{') && i > lo && this.to[i] > i) i = this.end(i); } return false; }

    go(to, c) {
        this.state(to);
        if (!c.from && (!c.fn || START.test(c.fn)) && !c.event) { if (!this.starts.size) this.starts.add(to); return; }
        this.links.push({ from: c.from ? c.from.filter((f) => f !== to || c.event) : null, but: c.but, to, event: c.event || c.fn });
    }

    /** Goes through statements; `c` is what is known: the states it may be in or cannot be in, the event, the function. */
    block(lo, hi, c) {
        const { toks } = this;
        c = { ...c };
        for (let i = lo; i < hi; i++) {
            const a = toks[i];
            if (a.k === 'string') continue;
            if (a.t === 'switch') { i = this.choose(i, hi, c); continue; }
            if (this.rust && a.t === 'match') { i = this.arms(i, hi, c, false); continue; }
            if (a.t === 'if') {
                const open = this.is(i + 1, '(') ? i + 1 : -1;
                let e = open > 0 ? this.end(open) : i + 1;
                if (open < 0) while (e < hi && !this.is(e, '{')) e++;
                const q = this.asks(open > 0 ? open + 1 : i + 1, e), body = open > 0 ? e + 1 : e, s = this.stop(body, hi), ev = q.says ? q.says : c.event;
                this.block(body, s, { ...c, event: ev, ...(q.is.length ? { from: q.is, but: null } : q.not.length ? (c.from ? { from: c.from.filter((f) => !q.not.includes(f)) } : { but: [...(c.but || []), ...q.not] }) : {}) });
                i = s - 1;
                if (s < hi && this.is(s, 'else')) { const z = this.stop(s + 1, hi); this.block(s + 1, z, this.other(q, c)); i = z - 1; }
                // A guard: what comes after knows what it let through.
                else if (this.leaves(body, s)) c = this.other(q, c);
                continue;
            }
            if (a.t === '{') {
                const f = this.header(i), e = Math.min(this.end(i), hi);
                // A function in a function runs later, in the state it was made for.
                if (f) this.block(i + 1, e, { ...c, fn: f.event ? c.fn : f.name || c.fn, event: f.event && f.name ? f.name : f.inner ? c.event : '', from: c.deep ? c.from : null, but: c.deep ? c.but : null, deep: c.deep + 1 }); else this.block(i + 1, e, c);
                i = e; continue;
            }
            if (a.t === '=' && this.mine(i - 1)) { i = this.assign(i + 1, c) - 1; continue; }
            // State state_{State::Idle}; and Foo() : state_(State::Idle)
            if (this.mine(i) && ((this.is(i + 1, '{') && isWord(toks[i - 1])) || (this.is(i + 1, '(') && /^[,:]$/.test(toks[i - 1]?.t || '')))) { const q = constant(toks, i + 2); if (q && q[1] === this.to[i + 1]) { if (!this.starts.size) this.starts.add(this.state(q[0])); i = this.end(i + 1); continue; } }
            // A field of an object that is the state: `{ state: 'idle' }`.
            if (a.t === ':' && this.mine(i - 1) && !this.is(i - 2, '?') && /^[{,(]$/.test(toks[i - 2]?.t || '')) { const q = constant(toks, i + 1); if (q) { this.go(q[0], c); i = q[1] - 1; } continue; }
            if (this.is(i + 1, '(') && this.setters.has(a.t)) {
                const e = this.end(i + 1);
                if (this.is(e + 1, '{')) continue;
                let k = i + 2;
                for (let n = this.setters.get(a.t); n > 0 && k < e; k++) { if (this.is(k, ',')) n--; else if (this.to[k] > k) k = this.end(k); }
                this.assign(k, c); i = e;
            }
        }
    }
    assign(i, c) {
        const { toks } = this, one = constant(toks, i);
        if (this.rust && this.is(i, 'match')) return this.arms(i, toks.length, c, true) + 1;
        if (one) { this.go(one[0], c); if (c.fn) { c.from = [one[0]]; c.but = null; } return one[1]; }
        for (let j = i; j < i + 40 && toks[j] && !/^[;}]$/.test(toks[j].t); j++) {
            if (!this.is(j, '?')) { if (this.to[j] > j) j = this.end(j); continue; }
            const yes = constant(toks, j + 1), no = yes && this.is(yes[1], ':') ? constant(toks, yes[1] + 1) : null, says = said(toks, i, j, 20), on = c.event ? `${c.event}, ` : '';
            if (yes) this.go(yes[0], { ...c, event: `${on}${says}` });
            if (no) this.go(no[0], { ...c, event: `${on}not ${says}` });
            if (yes && no) { c.from = [yes[0], no[0]]; c.but = null; }
            return no ? no[1] : j + 1;
        }
        return i;
    }

    /** The stretches between commas. */
    split(lo, hi) { const out = []; let a = lo; for (let i = lo; i < hi; i++) { if (this.is(i, ',')) { out.push([a, i]); a = i + 1; } else if (this.to[i] > i) i = this.end(i); } if (hi > a) out.push([a, hi]); return out; }
    /** The names a pattern asks for: `State::Idle | State::Walk`, `Event::Key(k)`. */
    asked(lo, hi) {
        const out = [], { toks } = this;
        for (let i = lo; i < hi; i++) {
            if (this.is(i + 1, '::') && isWord(toks[i])) { while (this.is(i + 1, '::') && isWord(toks[i + 2])) i += 2; out.push(toks[i].t); } else { const q = constant(toks, i); if (q) { out.push(q[0]); i = q[1] - 1; } }
            if (/^[({[]$/.test(toks[i + 1]?.t || '')) i = this.end(i + 1);
        }
        return out;
    }
    /** Rust's `match` over the state, an event, or a tuple of both; with `gives` each arm's value is what the state becomes. */
    arms(i, hi, c, gives) {
        const { toks } = this;
        let open = i + 1;
        while (open < hi && !this.is(open, '{')) open = this.is(open, '(') ? this.end(open) + 1 : open + 1;
        if (open >= hi) return i;
        const e = Math.min(this.end(open), hi), tuple = this.is(i + 1, '(') && this.end(i + 1) === open - 1, at = tuple ? this.split(i + 2, open - 1).findIndex(([, b]) => this.mine(b - 1)) : this.mine(open - 1) ? 0 : -1, seen = [];
        for (let j = open + 1; j < e;) {
            let k = j, when = -1;
            while (k < e && !this.is(k, '=>')) { if (this.is(k, 'if') && when < 0) when = k; k = this.to[k] > k ? this.end(k) + 1 : k + 1; }
            if (k >= e) break;
            const names = [], events = [], lo = k + 1;
            (tuple && this.is(j, '(') ? this.split(j + 1, this.end(j)) : [[j, when < 0 ? k : when]]).forEach(([a, b], n) => (n === at ? names : events).push(...this.asked(a, b)));
            let z = lo;
            if (this.is(lo, '{')) z = this.end(lo) + 1; else while (z < e && !this.is(z, ',')) z = this.to[z] > z ? this.end(z) + 1 : z + 1;
            const says = [...events, ...(when < 0 ? [] : [said(toks, when + 1, k, 24)])].join(', '), ctx = { ...c, event: says || c.event, ...(names.length ? { from: names.map((s) => this.state(s)), but: null } : at < 0 ? {} : tuple ? { from: null, but: null } : { from: null, but: seen.slice() }) };
            if (gives) {
                // The value is all of the arm, or what its block ends with.
                let v = lo, end = z;
                if (this.is(lo, '{')) { end = z - 1; for (v = lo + 1; v < end;) { const n = this.next(v, end); if (n >= end) break; v = n; } }
                const q = constant(toks, v);
                if (q && q[1] === end) this.go(q[0], ctx);
            } else if (this.is(lo, '{')) this.block(lo + 1, z - 1, ctx); else this.block(lo, z, ctx);
            if (when < 0) seen.push(...names);
            j = this.is(z, ',') ? z + 1 : z;
        }
        return e;
    }
    /** After the next semicolon, or the end. */
    next(i, hi) { for (; i < hi; i++) { if (this.is(i, ';')) return i + 1; if (this.to[i] > i) i = this.end(i); } return hi; }

    /** A switch over the state, or over an event. */
    choose(i, hi, c) {
        const { toks } = this;
        let open = i + 1;
        while (open < hi && !this.is(open, '{')) open = this.is(open, '(') ? this.end(open) + 1 : open + 1;
        if (open >= hi) return i;
        const e = Math.min(this.end(open), hi), x = this.is(open - 1, ')') ? open - 2 : open - 1, mine = this.mine(x), seen = [], parts = [];
        for (let j = open + 1; j < e; j++) {
            if (this.is(j, 'case') || (this.is(j, 'default') && this.is(j + 1, ':'))) {
                const names = [];
                let k = j + 1;
                if (!this.is(j, 'default')) for (;;) { const q = constant(toks, k) || (toks[k] && isWord(toks[k]) ? [toks[k].t, k + 1] : null); if (!q) break; names.push(q[0]); k = q[1]; if (!this.is(k, ',')) break; k++; }
                while (k < e && !this.is(k, ':') && !this.is(k, '=>')) k++;
                if (parts.length) parts[parts.length - 1].hi = j;
                parts.push({ names, other: this.is(j, 'default'), lo: k + 1, hi: e }); seen.push(...names); j = k;
            } else if (this.to[j] > j) j = this.end(j);
        }
        // Labels one after another, and a part that does not leave, go on into the next.
        let held = [];
        for (const p of parts) {
            const names = [...new Set([...held, ...p.names])], ctx = !mine ? { ...c, event: p.other ? c.event || 'otherwise' : names.join(', ') } : p.other ? { ...c, from: held.length ? held : null, but: seen.filter((s) => !held.includes(s)) } : { ...c, from: names.map((s) => this.state(s)), but: null, event: '' };
            if (p.lo < p.hi) this.block(p.lo, p.hi, ctx);
            held = p.lo < p.hi && this.leaves(this.is(p.lo, '{') ? p.lo + 1 : p.lo, p.hi) ? [] : names;
        }
        return e;
    }
}

function variableIn(toks, to, name, rust) {
    const w = new Walk(toks, to, plainName(name), rust), links = [];
    // From anywhere is from each state that is not ruled out, when those are few; else from one node that says so.
    for (const l of w.links) {
        if (l.from) { if (l.from.length) links.push(l); continue; }
        if (l.but && l.but.length) { const rest = [...w.states.keys()].filter((s) => !l.but.includes(s) && s !== l.to); if (rest.length <= 3) { if (rest.length) links.push({ ...l, from: rest }); continue; } }
        links.push({ ...l, from: ['*'] });
    }
    return { states: w.states, links, starts: [...w.starts].map((id) => ({ id, group: null })), ends: [], groups: [], name, line: 0 };
}

// --- the spec ----------------------------------------------------------------------------------------

const worth = (m) => m.states.size + m.links.length * 2;

/**
 * The state machine in a source as a spec: from text or files. Options: `variable` that holds the
 * state, or the name of a table, where the most likely is not the one meant; `file` to look in; `max` states;
 * `events` false leaves out what makes each change. `facts.found` lists what else might be one.
 */
export function states(from, { variable = null, file = null, max = 30, events = true, title, direction = 'down', as = 'code.js', ignore } = {}) {
    const src = Sources.of(from, { ignore, as }), every = src.list(SOURCE), named = file ? every.filter((p) => p === file || p.endsWith(`/${file}`)) : every.filter((p) => !isTest(p)), files = named.length || file ? named : every, found = [];
    if (!files.length) throw new Error(file ? `diagram: there is no source "${file}"` : 'diagram: there is no source here');
    for (const path of files) {
        const text = src.text(path);
        if (variable ? !text.includes(variable) : !/state|status|mode|phase|stage/i.test(text) && files.length > 1) continue;
        const rust = RUST.test(path), toks = PYTHON.test(path) ? braced(tokensOf(text, path)) : tokensOf(text, path), to = partners(toks);
        for (const m of tablesIn(toks, to)) if (!variable || m.name === variable) found.push({ ...m, path, score: worth(m) + (m.sure ? 12 : -10) + (NAMED.test(m.name) ? 6 : 0) });
        const names = variable ? [{ name: variable, score: 0 }] : candidates(toks, rust).slice(0, 3);
        for (const n of names) { const m = variableIn(toks, to, n.name, rust); if (m.links.length && m.states.size > 1) found.push({ ...m, path, score: worth(m) + n.score }); }
    }
    found.sort((a, b) => b.score - a.score);
    const m = found[0];
    if (!m) throw new Error(variable ? `diagram: "${variable}" is given no states here` : 'diagram: no state machine was found; name its variable with `variable`');

    // One line for all that lead from one state to another, saying each reason once.
    const lines = new Map();
    for (const l of m.links) for (const f of l.from) { const key = `${f}\n${l.to}`, q = lines.get(key) || { from: f, to: l.to, says: new Set() }; if (l.event) q.says.add(l.event); lines.set(key, q); }
    let ids = [...m.states.keys()], list = [...lines.values()];
    const notes = [...src.notes], total = ids.length;
    if (ids.length > max && !m.groups.length) {
        const c = clip(ids.map((s) => s.replace(/\//g, ' ')), list.map((l) => ({ from: l.from.replace(/\//g, ' '), to: l.to.replace(/\//g, ' ') })), { max, hubs: false, edges: Infinity }), some = new Set(c.cells.filter((q) => !q.rest).map((q) => q.id));
        ids = ids.filter((s) => some.has(s.replace(/\//g, ' '))); const stay = new Set(ids);
        list = list.filter((l) => (stay.has(l.from) || l.from === '*') && stay.has(l.to));
        notes.push(`${total - ids.length} of ${total} states are left out, those joined to the fewest others.`);
    }
    if (found.length > 1) notes.push(`Others that may be state machines: ${found.slice(1, 5).map((q) => `${q.name} in ${q.path}`).join(', ')}.`);
    const reached = new Set(list.flatMap((l) => (l.from === l.to ? [] : [l.to]))), leads = new Set(list.map((l) => l.from)), say = (s) => { const v = [...s]; return v.slice(0, 3).join(v.some((x) => x.includes(',')) ? '; ' : ', ') + (v.length > 3 ? ` and ${v.length - 3} more` : ''); };
    const nodes = ids.map((id) => { const { label, group } = m.states.get(id); return { id, label, ...(group ? { group } : {}), ...(m.starts.length && !reached.has(id) && !leads.has(id) && !m.starts.some((s) => s.id === id) ? { dashed: true } : {}) }; });
    if (leads.has('*')) nodes.push({ id: '*', label: 'any state', shape: 'pill', tone: 'grey', dashed: true });
    const shown = new Set(ids), edges = list.map((l) => ({ from: l.from, to: l.to, label: events ? say(l.says) : '' }));
    // A chart with groups may point at a group; both are in its own list.
    for (const s of m.starts) if (shown.has(s.id) || m.groups.some((g) => g.id === s.id)) edges.unshift({ from: '[*]', to: s.id, ...(s.group ? { group: s.group } : {}) });
    for (const id of m.ends) edges.push({ from: id, to: '[*]' });
    return {
        type: 'state', direction, title: title ?? `${m.name}${files.length > 1 ? ` in ${m.path}` : ''}: ${many(total, ['state', 'states'])}`, nodes, edges, groups: m.groups.map(({ parent, ...g }) => (parent ? { ...g, parent } : g)),
        problems: notes.map((what) => ({ what, remedy: '', severity: 'note' })), facts: { total, shown: ids.length, name: m.name, file: m.path, found: found.map((q) => ({ name: q.name, file: q.path, states: q.states.size })) },
    };
}
