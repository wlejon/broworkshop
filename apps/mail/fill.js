// Fills the store with an account's mail, the newest first, a few messages at a
// time, so that whatever the person asks for goes in between. Reading changes
// nothing on the server.

const mail = require('mail');

const AT_ONCE = 20;
const SMALL = 200 * 1024;       // up to this size a message is read whole, else only its text
const LONGEST = 200000;         // characters kept of a message
const LAST = ['junk', 'trash', 'drafts'];   // not kept
const FIRST = ['inbox', 'sent', 'archive'];

const cut = (text) => (text || '').slice(0, LONGEST);

function decode(bytes, charset) {
    try {
        return new TextDecoder(charset || 'utf-8').decode(bytes);
    } catch (_) { return new TextDecoder().decode(bytes); }
}

// The text and the names of the files of a big message, without the files.
async function partly(client, m) {
    const texts = [], files = [];
    const visit = (part) => {
        if (part.children.length) {
            const inner = part.children;
            if (part.type !== 'multipart/alternative') return inner.forEach(visit);
            const plain = inner.find((p) => p.type === 'text/plain');
            return visit(plain || inner[inner.length - 1]);
        }
        if (part.filename || part.disposition === 'attachment') files.push(part.filename || part.type);
        else if (part.type === 'text/plain' || part.type === 'text/html') texts.push(part);
    };
    if (m.structure) visit(m.structure);
    const out = [];
    for (const part of texts.slice(0, 5)) {
        if (part.size > 4 * 1024 * 1024) continue;
        const bytes = await client.part(m.uid, part);
        if (!bytes) continue;
        const text = decode(bytes, part.params.charset);
        out.push(part.type === 'text/html' ? mail.htmlToText(text) : text);
    }
    return { text: cut(out.join('\n')), files };
}

function whole(source) {
    // (One that cannot be read is kept by its envelope, and not asked for again.)
    try {
        const message = mail.parse(source);
        return { text: cut(message.text), files: message.attachments.map((p) => p.filename || p.type) };
    } catch (_) { return { text: '', files: [] }; }
}

async function read(client, account, folder, uids) {
    const items = await account.heads(client, folder, uids);
    const small = items.filter((m) => !(m.size > SMALL)), sources = new Map();
    if (small.length) for (const m of await client.fetchAll(small.map((i) => i.uid), { source: true })) sources.set(m.uid, m.source);
    const big = items.filter((m) => m.size > SMALL), structures = new Map();
    if (big.length) for (const m of await client.fetchAll(big.map((i) => i.uid), { structure: true })) structures.set(m.uid, m);
    const out = [];
    for (const item of items) {
        const source = sources.get(item.uid), structure = structures.get(item.uid);
        if (source) out.push({ ...item, ...whole(source) });
        else if (structure) out.push({ ...item, ...await partly(client, structure) });
    }
    return out;
}

/**
 * Brings the store up to date with the folders at `paths`, or with all of them.
 * said(done, total) is told how far a folder is.
 */
export async function fill(account, store, { paths, said = () => {} } = {}) {
    const place = (f) => (FIRST.includes(f.role) ? FIRST.indexOf(f.role) : f.role === 'all' ? 99 : 50);
    const folders = account.folders.filter((f) => !LAST.includes(f.role) && (!paths || paths.includes(f.path))).sort((a, b) => place(a) - place(b));
    for (const { path } of folders) {
        const { validity, there } = await account.job(async (client) => {
            await account.enter(client, path);
            return { validity: account.validity, there: await client.search({ all: true }) };
        });
        const have = new Set(store.uids(account.id, path, validity)), now = new Set(there);
        store.remove(account.id, path, Array.from(have).filter((uid) => !now.has(uid)));
        const missing = there.filter((uid) => !have.has(uid)).reverse();
        let through = true;
        for (let i = 0; i < missing.length; i += AT_ONCE) {
            if (account.closed) return;
            said(i, missing.length);
            const batch = await account.job(async (client) => {
                await account.enter(client, path);
                return account.validity === validity ? read(client, account, path, missing.slice(i, i + AT_ONCE)) : null;
            });
            if (!batch) {               // (numbered anew meanwhile: the next time)
                through = false;
                break;
            }
            if (account.closed) return;
            store.add(account.id, validity, batch);
        }
        if (through) account.filled.add(path);
        else account.filled.delete(path);
    }
    said(0, 0);
}
