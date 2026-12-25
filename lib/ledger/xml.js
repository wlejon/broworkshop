// lib/ledger/xml.js: as much XML as bank statements and electronic invoices need, read and
// written without a page, so that it works in a Worker. Prefixes of names are left off.

import { LedgerError } from './money.js';

const NAMED = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const plain = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, k) => (k[0] !== '#' ? NAMED[k] ?? all : String.fromCodePoint(/^#x/i.test(k) ? parseInt(k.slice(2), 16) : +k.slice(1))));
const local = (s) => s.slice(s.indexOf(':') + 1);

export class Node {
    constructor(name, at = {}) { this.name = name; this.at = at; this.children = []; this.own = ''; }
    /** The first element along a path: 'Acct/Id/IBAN'. */
    get(path) { let n = this; for (const k of path.split('/')) { n = n && n.children.find((c) => c.name === k); } return n || null; }
    all(path) { const k = path.split('/'), last = k.pop(); let l = [this]; for (const p of k) l = l.flatMap((n) => n.children.filter((c) => c.name === p)); return l.flatMap((n) => n.children.filter((c) => c.name === last)); }
    /** The text at a path, or ''. */
    text(path) { const n = path ? this.get(path) : this; return n ? n.own.trim() : ''; }
    /** Every element of a name below this one. */
    find(name) { return this.children.flatMap((c) => [...(c.name === name ? [c] : []), ...c.find(name)]); }
}

/** The root element. A declaration of entities is refused, not followed. */
export function readXml(text) {
    const s = String(text), root = new Node('#'), stack = [root], bit = /<!\[CDATA\[([\s\S]*?)\]\]>|<!--[\s\S]*?-->|<\?[\s\S]*?\?>|<!([^>]*)>|<\/([^\s>]+)\s*>|<([^\s/>]+)((?:[^>"']|"[^"]*"|'[^']*')*?)(\/?)>|([^<]+)/g;
    for (let m = bit.exec(s); m; m = bit.exec(s)) {
        const top = stack[stack.length - 1];
        if (m[1] !== undefined) top.own += m[1];
        else if (m[2] !== undefined) { if (/ENTITY|\[/.test(m[2])) throw new LedgerError('The file declares entities of its own, which are not read.'); } else if (m[3]) {
            if (stack.length < 2 || top.name !== local(m[3])) throw new LedgerError(`The file is broken: </${m[3]}> ends what was not begun.`);
            stack.pop();
        } else if (m[4]) {
            const n = new Node(local(m[4]));
            for (const a of (m[5] || '').matchAll(/([^\s=]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)) n.at[local(a[1])] = plain(a[2] ?? a[3]);
            top.children.push(n);
            if (!m[6]) stack.push(n);
        } else if (m[7]) top.own += plain(m[7]);
    }
    if (stack.length > 1) throw new LedgerError(`The file is broken off within <${stack[stack.length - 1].name}>.`);
    return root.children[0] || null;
}

export const escape = (s) => String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/**
 * XML of nested lists: ['cbc:ID', '7'], ['cbc:Amount', { currencyID: 'EUR' }, '1.00'] or
 * ['cac:Party', [...], [...]]. Null children are left out, and elements that end up empty.
 */
export function writeXml(node, depth = 0) {
    const [name, ...rest] = node, at = rest.length && rest[0] && typeof rest[0] === 'object' && !Array.isArray(rest[0]) ? rest.shift() : {}, pad = '  '.repeat(depth), open = `${name}${Object.entries(at).filter(([, v]) => v).map(([k, v]) => ` ${k}="${escape(v)}"`).join('')}`;
    const kids = rest.filter((c) => c !== null && c !== undefined && c !== '' && c !== false);
    if (!kids.length) return '';
    if (!Array.isArray(kids[0])) return `${pad}<${open}>${escape(kids.join(''))}</${name}>\n`;
    const inside = kids.map((c) => writeXml(c, depth + 1)).join('');
    return inside ? `${pad}<${open}>\n${inside}${pad}</${name}>\n` : '';
}
