// jsdoc.js — what a comment before something says: its text, its parameters with their types,
// what it returns. And types as they are written there, read into a small tree.
//
//   parseDoc('/** Adds.\n * @param {number} a  the first *\/').params   // [{ name: 'a', type, text, optional, given }]
//   parseType('Promise<string[]>')    // { t: 'name', name: 'Promise', args: [{ t: 'array', of: { t: 'name', name: 'string', args: [] } }] }

/** The text of a comment without its stars and slashes. */
export function bare(comment) {
    if (comment.startsWith('//')) return comment.split('\n').map((l) => l.replace(/^\s*\/\/+ ?/, '')).join('\n').trim();
    return comment.replace(/^\/\*+[ \t]?/, '').replace(/\s*\*+\/$/, '').split('\n').map((l) => l.replace(/^\s*\*(?!\*) ?/, '')).join('\n').trim();
}

// `{...}` at a place in a text, brackets in it counted: [inside, the place after it].
function braced(text, at) {
    if (text[at] !== '{') return ['', at];
    let deep = 0;
    for (let i = at; i < text.length; i++) { if (text[i] === '{') deep++; else if (text[i] === '}' && !--deep) return [text.slice(at + 1, i).trim(), i + 1]; }
    return ['', at];
}

const cache = new Map();

/** { text, params, returns: { type, text } | null, type, base, deprecated, examples: [text], typedefs: [{ name, type, props }], readonly }. */
export function parseDoc(comment) {
    const there = cache.get(comment);
    if (there) return there;
    const d = { text: '', params: [], returns: null, type: null, deprecated: '', examples: [], typedefs: [], readonly: false };
    // A tag begins a line, or stands in a comment of one line.
    const text = bare(comment), parts = text.split(/(?:^|\n)[ \t]*(?=@[a-z]+\b)|[ \t]+(?=@(?:type|param|returns?|readonly|deprecated)\b)/i);
    let within = null;
    for (const part of parts) {
        const m = /^@([A-Za-z]+)\s*/.exec(part);
        if (!m) { if (!d.text) d.text = part.trim(); continue; }
        let at = m[0].length;
        const tag = m[1].toLowerCase(), [inside, after] = braced(part, at);
        if (inside) at = after;
        const rest = part.slice(at).trim(), type = inside ? parseType(inside) : null;
        if (tag === 'param' || tag === 'arg' || tag === 'argument' || tag === 'property' || tag === 'prop') {
            // [name=default], or name; `options.size` is one of an object.
            const n = /^(\[)?\s*(\.\.\.)?([\w$.[\]]*[\w$]|[\w$])(?:\[\])?\s*(?:=\s*((?:[^\][]|\[[^\]]*\])*))?\s*(\])?\s*(?:-\s+)?/.exec(rest);
            if (!n) continue;
            const p = { name: n[3], type, text: rest.slice(n[0].length).trim(), optional: !!n[1] || /=$/.test(inside), given: (n[4] || '').trim() };
            if (tag[0] === 'p' && tag[1] === 'r') { if (within) within.props.push(p); } else d.params.push(p);
        } else if (tag === 'return' || tag === 'returns') d.returns = { type, text: rest.replace(/^-\s+/, '') };
        else if (tag === 'type') d.type = type;
        else if (tag === 'readonly') d.readonly = true;
        else if (tag === 'deprecated') d.deprecated = rest || 'deprecated';
        else if (tag === 'example') d.examples.push(part.slice(m[0].length).replace(/^\n+|\s+$/g, ''));
        else if (tag === 'typedef' || tag === 'callback') { const name = /^[\w$.]+/.exec(rest); if (name) d.typedefs.push(within = { name: name[0], type, props: [], text: rest.slice(name[0].length).trim() }); }
        else if (tag === 'description' || tag === 'desc') d.text = `${d.text}\n${rest}`.trim();
    }
    // Lines that only draw a box.
    d.text = d.text.replace(/^[=\-─*]{4,}$/gm, '').trim();
    if (cache.size > 4000) cache.clear();
    cache.set(comment, d);
    return d;
}

const TOKEN = /\s*(=>|\.\.\.|'[^']*'|"[^"]*"|`[^`]*`|[A-Za-z_$][\w$]*(?:\.[A-Za-z_$][\w$]*)*|-?\d[\w.]*|[^\s])/y;
const types = new Map();

/** A type as it is written: a tree, or null where it cannot be read. */
export function parseType(text) {
    if (types.has(text)) return types.get(text);
    const tokens = [];
    TOKEN.lastIndex = 0;
    for (let m; (m = TOKEN.exec(text));) tokens.push(m[1]);
    let i = 0, out = null;
    const eat = (v) => (tokens[i] === v ? (i++, true) : false), want = (v) => { if (!eat(v)) throw new Error(`${v} is missing`); };
    const list = (end, read) => { const all = []; while (tokens[i] !== end) { if (i >= tokens.length) throw new Error('too short'); all.push(read()); if (!eat(',') && !eat(';')) break; } want(end); return all; };
    const field = () => {
        const rest = eat('...');
        let name = tokens[i++];
        if (name === '[') { type(); while (tokens[i] !== ']' && i < tokens.length) i++; want(']'); name = ''; }
        const optional = eat('?');
        if (tokens[i] === '(') { const fn = arrow(); return { name, optional, type: fn }; }
        return { name: name.replace(/^['"]|['"]$/g, ''), optional, rest, type: eat(':') ? type() : null };
    };
    const arrow = () => { want('('); const params = list(')', field); const returns = eat('=>') || eat(':') ? type() : null; return { t: 'fn', params, returns }; };
    const isArrow = () => { let deep = 0; for (let k = i; k < tokens.length; k++) { if (tokens[k] === '(') deep++; else if (tokens[k] === ')' && !--deep) return tokens[k + 1] === '=>'; } return false; };
    const one = () => {
        eat('?'); eat('!');
        const v = tokens[i];
        let r;
        if (v === undefined) throw new Error('too short');
        if (v === '(') { if (isArrow()) return arrow(); i++; r = type(); want(')'); } else if (v === '{') { i++; r = { t: 'object', props: list('}', field) }; } else if (v === '[') { i++; r = { t: 'tuple', list: list(']', () => { const k = i; if (/^[A-Za-z_$][\w$]*$/.test(tokens[i]) && (tokens[i + 1] === ':' || tokens[i + 1] === '?')) { i++; eat('?'); if (eat(':')) return type(); i = k; } eat('...'); return type(); }) }; } else if (/^['"`\d-]/.test(v)) { i++; r = { t: 'literal', value: v }; } else if (v === 'typeof' || v === 'keyof' || v === 'readonly') { i++; const x = one(); r = v === 'typeof' ? { t: 'typeof', of: x } : v === 'readonly' ? x : { t: 'name', name: 'string', args: [] }; } else if (v === 'import') { i++; want('('); const from = tokens[i++]; want(')'); const name = tokens[i] === '.' ? (i++, tokens[i++]) : ''; r = { t: 'import', from: from.slice(1, -1), name }; } else if (v === 'function' && tokens[i + 1] === '(') { i++; const params = [...list(')', () => (eat('('), { name: '', type: type() }))]; r = { t: 'fn', params, returns: eat(':') ? type() : null }; } else if (/^[A-Za-z_$]/.test(v)) { i++; eat('.'); r = { t: 'name', name: v, args: eat('<') ? list('>', type) : [] }; } else if (v === '*') { i++; r = { t: 'name', name: 'any', args: [] }; } else throw new Error(`${v} is not understood`);
        while (tokens[i] === '[' && tokens[i + 1] === ']') { i += 2; r = { t: 'array', of: r }; }
        eat('=');
        return r;
    };
    const type = () => {
        eat('|');
        const all = [one()];
        while (eat('|')) all.push(one());
        while (eat('&')) all.push(one());
        return all.length === 1 ? all[0] : { t: 'union', list: all };
    };
    try { out = type(); if (i < tokens.length) out = null; } catch { out = null; }
    if (types.size > 8000) types.clear();
    types.set(text, out);
    return out;
}

/** A type tree as text again. */
export function typeText(t) {
    if (!t) return 'any';
    switch (t.t) {
        case 'name': return t.name + (t.args.length ? `<${t.args.map(typeText).join(', ')}>` : '');
        case 'array': return `${t.of && (t.of.t === 'union' || t.of.t === 'fn') ? `(${typeText(t.of)})` : typeText(t.of)}[]`;
        case 'union': return t.list.map(typeText).join(' | ');
        case 'tuple': return `[${t.list.map(typeText).join(', ')}]`;
        case 'object': return t.props.length ? `{ ${t.props.map((p) => `${p.name}${p.optional ? '?' : ''}${p.type ? `: ${typeText(p.type)}` : ''}`).join(', ')} }` : '{}';
        case 'fn': return `(${t.params.map((p) => (p.name ? `${p.name}${p.type ? `: ${typeText(p.type)}` : ''}` : typeText(p.type))).join(', ')}) => ${t.returns ? typeText(t.returns) : 'void'}`;
        case 'literal': return t.value;
        case 'typeof': return `typeof ${typeText(t.of)}`;
        case 'import': return t.name || `import('${t.from}')`;
        default: return 'any';
    }
}

/** The comment that says what a place in a text is: the last before it with nothing but spaces between. '' when there is none. */
export function commentBefore(text, comments, start) {
    let a = 0, b = comments.length;
    while (a < b) { const mid = (a + b) >> 1; if (comments[mid].start < start) a = mid + 1; else b = mid; }
    let i = a - 1;
    if (i < 0) return '';
    const c = comments[i], between = text.slice(c.end, start);
    if (!/^\s*$/.test(between) || /\n[ \t]*\r?\n/.test(between)) return '';
    // What follows code on its line is about that.
    const line = text.lastIndexOf('\n', c.start - 1) + 1;
    if (/\S/.test(text.slice(line, c.start))) return '';
    if (c.block) return text.slice(c.start, c.end);
    let from = c.start;
    while (i > 0 && !comments[i - 1].block && /^\n[ \t]*$/.test(text.slice(comments[i - 1].end, from)) && !/\S/.test(text.slice(text.lastIndexOf('\n', comments[i - 1].start - 1) + 1, comments[i - 1].start))) from = comments[--i].start;
    return text.slice(from, c.end);
}
