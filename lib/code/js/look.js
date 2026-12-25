// look.js — goes along with a scratch run (scratch.js) and says what its places held: every
// line it prints begins with a mark and is JSON. It imports nothing: it is copied beside what runs.

const NAME = /^[A-Za-z_$][\w$]*$/;

/** A value in one line, to a depth and a length; runs no getter and no code of the value's own. */
export function show(value, most = 300) {
    const seen = new Set();
    const one = (v, depth) => {
        switch (typeof v) {
            case 'string': return JSON.stringify(v.length > most ? `${v.slice(0, most)}...` : v);
            case 'bigint': return `${v}n`;
            case 'number': return Object.is(v, -0) ? '-0' : String(v);
            case 'function': return /^class\b/.test(Function.prototype.toString.call(v)) ? `class ${v.name}` : `${v.name || 'function'}()`;
            case 'object': break;
            default: return String(v);
        }
        if (v === null) return 'null';
        if (seen.has(v)) return '(itself)';
        const kind = Object.prototype.toString.call(v).slice(8, -1);
        if (v instanceof Error) return `${v.name}: ${v.message}`;
        if (v instanceof Date) return Number.isNaN(+v) ? 'Invalid Date' : v.toISOString();
        if (v instanceof RegExp) return String(v);
        const proto = Object.getPrototypeOf(v), made = proto && Object.getOwnPropertyDescriptor(proto, 'constructor'), name = proto === null ? 'null-prototype' : made && typeof made.value === 'function' && made.value.name !== 'Object' ? made.value.name : kind === 'Object' ? '' : kind;
        if (depth > 3) return Array.isArray(v) ? '[...]' : `${name ? `${name} ` : ''}{...}`;
        seen.add(v);
        const parts = [];
        // As many as fit: a long list is not gone through to its end.
        let length = 0;
        const add = (text) => { parts.push(text); length += text.length + 2; return length < most && parts.length < 100; };
        let out;
        if (Array.isArray(v) || (ArrayBuffer.isView(v) && !(v instanceof DataView))) {
            let i = 0;
            while (i < v.length && add(i in v ? one(v[i], depth + 1) : '')) i++;
            out = `${name === 'Array' ? '' : `${name}(${v.length}) `}[${parts.join(', ')}${i < v.length - 1 ? `, ... ${v.length} in all` : ''}]`;
        } else if (v instanceof Map || v instanceof Set) {
            const map = v instanceof Map;
            for (const x of map ? Map.prototype.entries.call(v) : Set.prototype.values.call(v)) if (!add(map ? `${one(x[0], depth + 1)} => ${one(x[1], depth + 1)}` : one(x, depth + 1))) break;
            out = `${name}(${v.size}) {${parts.join(', ')}${parts.length < v.size ? ', ...' : ''}}`;
        } else {
            const keys = Object.keys(v);
            for (const k of keys) {
                const d = Object.getOwnPropertyDescriptor(v, k);
                if (!add(`${NAME.test(k) ? k : JSON.stringify(k)}: ${d && 'value' in d ? one(d.value, depth + 1) : '(getter)'}`)) break;
            }
            out = `${name ? `${name} ` : ''}{${parts.length ? ` ${parts.join(', ')}${parts.length < keys.length ? ', ...' : ''} ` : ''}}`;
        }
        seen.delete(v);
        return out;
    };
    try { const text = one(value, 0); return text.length > most * 2 ? `${text.slice(0, most * 2)}...` : text; } catch (e) { return `(cannot be shown: ${e && e.message})`; }
}

/**
 * The three that a scratch run calls. Of a place that is passed very often the first 20 values are told, then
 * ever fewer, and with end() the last one; n is always how often it was passed.
 */
export function looker(mark, print = (text) => console.log(text)) {
    const places = new Map(), FIRST = 20, LINES = 2000;
    let said = 0;
    const tell = (id, text, n) => print(mark + JSON.stringify([id, text, n]));
    return {
        look(id, value) {
            let p = places.get(id);
            if (!p) places.set(id, p = { n: 0, told: 0, last: undefined });
            p.n++;
            if (p.n <= FIRST || (p.n & (p.n - 1)) === 0) { p.told = p.n; tell(id, show(value), p.n); } else p.last = value;
            return value;
        },
        say(id) {
            return (...args) => { if (++said <= LINES) tell(id, args.map((a) => (typeof a === 'string' ? a : show(a, 2000))).join(' '), said); };
        },
        end() { for (const [id, p] of places) if (p.told < p.n) { p.told = p.n; tell(id, show(p.last), p.n); } },
    };
}
