// sheet.js — a style sheet read as text: its rules, which of them a site has a
// use for, and the sheet made to take the light or the dark side.

/**
 * The rules of a sheet: `{ kind: 'rule', selector, body }`, `{ kind: 'at', name,
 * head, rules }` for one with rules in it, `{ kind: 'at', name, head, body }` for
 * one with declarations or nothing in it. Each has `at` and `end` in the text.
 */
export function readSheet(css, from = 0, to = css.length) {
    const out = [];
    let i = from, start = from;
    const skip = (p) => {                       // past a string or a comment that begins at p
        if (css[p] === '/' && css[p + 1] === '*') { const e = css.indexOf('*/', p + 2); return e < 0 ? to : e + 2; }
        if (css[p] === '"' || css[p] === "'") { let e = p + 1; while (e < to && css[e] !== css[p]) e += css[e] === '\\' ? 2 : 1; return e + 1; }
        return p;
    };
    while (i < to) {
        const past = skip(i);
        if (past !== i) { if (css[i] === '/' && !css.slice(start, i).trim()) start = past; i = past; continue; }
        const c = css[i];
        if (c === ';') {
            const text = css.slice(start, i).trim();
            if (text.startsWith('@')) { const m = text.match(/^@([\w-]+)\s*([\s\S]*)$/); out.push({ kind: 'at', name: m[1].toLowerCase(), head: m[2], body: null, at: start, end: i + 1 }); }
            start = ++i;
        } else if (c === '{') {
            let depth = 1, e = i + 1;
            while (e < to && depth) { const p = skip(e); if (p !== e) { e = p; continue; } if (css[e] === '{') depth++; else if (css[e] === '}') depth--; e++; }
            const head = css.slice(start, i).replace(/\/\*[\s\S]*?\*\//g, '').trim(), m = head.match(/^@([\w-]+)\s*([\s\S]*)$/), inner = [i + 1, depth ? e : e - 1];
            if (!m) out.push({ kind: 'rule', selector: head, body: css.slice(...inner).trim(), at: start, end: e });
            else if (/^(media|supports|layer|container|scope|starting-style)$/i.test(m[1])) out.push({ kind: 'at', name: m[1].toLowerCase(), head: m[2], rules: readSheet(css, ...inner), at: start, end: e });
            else out.push({ kind: 'at', name: m[1].toLowerCase(), head: m[2], body: css.slice(...inner).trim(), at: start, end: e });
            start = i = e;
        } else i++;
    }
    return out;
}

/** Every style rule, those within @media and the like too, each with the conditions it is under. */
export function* rulesIn(list, under = []) {
    for (const r of list) {
        if (r.kind === 'rule') yield { ...r, under };
        else if (r.rules) yield* rulesIn(r.rules, [...under, `@${r.name} ${r.head}`]);
    }
}

/** A selector list's parts; commas within brackets do not part them. */
export function partsOf(selector) {
    const out = [];
    let depth = 0, at = 0;
    for (let i = 0; i < selector.length; i++) {
        const c = selector[i];
        if (c === '(' || c === '[') depth++;
        else if (c === ')' || c === ']') depth--;
        else if (c === ',' && !depth) { out.push(selector.slice(at, i).trim()); at = i + 1; }
    }
    return [...out, selector.slice(at).trim()].filter(Boolean);
}

const STATES = /:(?:hover|active|focus-visible|focus-within|focus|visited|link|any-link|target|checked|open|popover-open|modal|disabled|enabled|invalid|valid|user-invalid|user-valid|required|optional|placeholder-shown|autofill|default|indeterminate|fullscreen|playing|paused)(?![\w-])/g;

/** A selector without what a still page does not show: states and pseudo-elements. */
export function atRest(selector) {
    const s = selector.replace(/::?(?:before|after|first-line|first-letter)(?![\w-])|::[\w-]+(?:\([^)]*\))?/g, '').replace(/:not\(\s*(?::[\w-]+\s*,?\s*)+\)/g, '').replace(STATES, '').trim();
    return s.replace(/([>+~])\s*$/, '$1 *').replace(/^$/, '*').replace(/([\s>+~])(?=[>+~]|$)/g, '$1').trim() || '*';
}

/** What a selector asks to be there: classes, ids, tags and attributes; `:is()` counts by any of its choices, `:not()` not at all. */
function wanted(selector, has) {
    let s = selector.replace(/"[^"]*"|'[^']*'/g, '""').replace(/:not\([^()]*\)/g, ''), before;
    for (const m of s.matchAll(/\[\s*([\w-]+)/g)) if (has.attrs && !has.attrs.has(m[1].toLowerCase()) && m[1] !== 'data-theme') return false;
    s = s.replace(/\[[^\]]*\]/g, '');
    do {
        before = s;
        s = s.replace(/:(is|where|not|has|matches)\(([^()]*)\)/g, (_, name, inside) => (name === 'not' ? '' : partsOf(inside).some((p) => wanted(p, has)) ? '' : ' .\u0001 '));
    } while (s !== before);
    s = s.replace(/::?[\w-]+(\([^()]*\))?/g, '');
    for (const m of s.matchAll(/([.#]?)([\w\u0001\u0080-\uffff-]+)/g)) {
        if (m[1] === '.' ? !(has.classes.has(m[2]) || m[2].startsWith('is-')) : m[1] === '#' ? !has.ids.has(m[2]) : !has.tags.has(m[2].toLowerCase())) return false;
    }
    return true;
}

/** The sheet with only the rules that `has` (`{ classes, ids, tags, attrs }`, sets) gives a use. Classes that begin with `is-` are set by scripts and stay. */
export function prune(css, has) {
    const write = (list, pad) => list.map((r) => {
        if (r.kind === 'rule') {
            const parts = partsOf(r.selector).filter((p) => wanted(p, has));
            return parts.length ? `${pad}${parts.join(', ')} { ${r.body.replace(/\s+/g, ' ')} }` : '';
        }
        if (r.rules) { const inside = write(r.rules, `${pad}  `); return inside ? `${pad}@${r.name} ${r.head} {\n${inside}\n${pad}}` : ''; }
        return r.body === null ? `${pad}@${r.name} ${r.head};` : `${pad}@${r.name}${r.head && ` ${r.head}`} { ${r.body.replace(/\s+/g, ' ')} }`;
    }).filter(Boolean).join('\n');
    const out = write(readSheet(css), '');
    // Movements and faces that nothing names any more.
    return `${out.split('\n').filter((l) => { const m = l.match(/^@keyframes ([\w-]+)/); return !m || out.split(m[1]).length > 2; }).join('\n')}\n`;
}

/** Text of a sheet or a page in which the asked-for side is settled, whatever the machine prefers. */
export function takeSide(text, dark) {
    const yes = '(min-width: 0px)', no = '(max-width: 0px)';
    return text.replace(/\(\s*prefers-color-scheme\s*:\s*(dark|light)\s*\)/gi, (_, side) => ((side.toLowerCase() === 'dark') === !!dark ? yes : no));
}

/** The declarations of a rule's body: `[[property, value]]`. */
export function declarations(body) {
    const out = [];
    let depth = 0, at = 0;
    const text = `${body.replace(/\/\*[\s\S]*?\*\//g, '')};`;
    for (let i = 0; i < text.length; i++) {
        if (text[i] === '(') depth++;
        else if (text[i] === ')') depth--;
        else if (text[i] === ';' && !depth) {
            const d = text.slice(at, i), c = d.indexOf(':');
            if (c > 0) out.push([d.slice(0, c).trim().toLowerCase(), d.slice(c + 1).trim()]);
            at = i + 1;
        }
    }
    return out;
}
