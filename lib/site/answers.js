// answers.js — a small server that takes what is sent by a site's forms: looks
// whether it is whole and whether it is spam, and keeps it in a file, a line of
// JSON for each. A visitor needs no script for it.

import { escape, tagsOf } from './html.js';

const MOST = 64 * 1024, HOUR = 36e5, ANYBODY = 'anybody';   // all whose address is not known count as one, who may send ten times as much
export const TRAP = 'website';           // a field that people do not see, and that machines fill in

/** What the forms of a built site ask for: `{ name: { fields: [{ name, type, required, most }] } }` for each that is sent to `/answers/name`. */
export function formsOf(given, prefix = '/answers/') {
    const built = given.build ? given.build() : given, out = {};
    for (const page of built.pages) {
        let form = null;
        for (const t of tagsOf(built.files.get(page.file))) {
            if (t.name === 'form') {
                const action = t.close ? '' : String(t.attrs.action || '').replace(/^https?:\/\/[^/]+/, ''), at = action.lastIndexOf(prefix);
                form = at < 0 ? null : (out[action.slice(at + prefix.length).replace(/\/$/, '')] ||= { fields: [] });
            } else if (form && !t.close && /^(input|select|textarea)$/.test(t.name) && t.attrs.name && t.attrs.name !== TRAP && !form.fields.some((f) => f.name === t.attrs.name)) form.fields.push({ name: t.attrs.name, type: t.name === 'input' ? t.attrs.type || 'text' : t.name, required: 'required' in t.attrs, most: +t.attrs.maxlength || 5000 });
        }
    }
    return out;
}

/** How much an answer looks like spam, and why: 3 and more is taken for it. */
export function spamOf(fields, before = []) {
    const why = [], add = (n, what) => why.push([n, what]), text = Object.entries(fields).filter(([k]) => k !== TRAP).map(([, v]) => v).join('\n'), links = (text.match(/https?:\/\/|www\./gi) || []).length;
    if (fields[TRAP]) add(5, 'the field that nobody sees was filled in');
    if (/\[(url|link)[=\]]|<a\s/i.test(text)) add(3, 'it has markup for links');
    if (links > 2) add(links > 5 ? 3 : 2, `it has ${links} links`);
    if (/https?:|www\./i.test(fields.name || '')) add(3, 'there is a link for a name');
    if (/\b(seo|backlinks?|crypto|casino|viagra|forex|first page of google|guest post)\b/i.test(text)) add(2, 'it offers what spam offers');
    if (text.length > 40 && before.some((b) => b === text)) add(3, 'the same was sent before');
    return { score: why.reduce((n, [x]) => n + x, 0), why: why.map(([, w]) => w), text };
}

const page = (title, text) => `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escape(title)}</title><style>:root { color-scheme: light dark; } body { max-width: 36rem; margin: 15vh auto; padding: 0 24px; font: 18px/1.6 system-ui, sans-serif; }</style></head><body><main><h1>${escape(title)}</h1><p>${escape(text)}</p></main></body></html>`;

/**
 * Takes answers. `file` is where they are kept, which is to lie outside of the
 * folder that is published. `forms` is what `formsOf(site)` gives; `thanks` the
 * page to go to after. `origins` are other sites whose forms may be sent here;
 * `perHour` how many one address may send; `proxy: true` when a web server in
 * front of it says who asks (X-Forwarded-For). `onAnswer(answer)` is told of
 * each that is no spam. Spam is kept too, marked, for it may be none.
 *
 * `{ take, handle, listen, list, csv }`: `handle(req, res)` answers a request of
 * require('http') if it is one for here, and `listen({ port })` is a server.
 */
export function answers({ file, forms, thanks = '/', prefix = '/answers/', origins = [], perHour = 10, proxy = false, onAnswer, now = Date.now }) {
    if (!file || !forms) throw new Error('answers need a file to be kept in, and the forms: formsOf(site)');
    const fs = require('fs'), asked = new Map();
    const read = () => (fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } }) : []);
    let texts = read().slice(-200).map((a) => spamOf(a.fields).text);

    /** One answer looked at and kept: `{ status, why, answer }`. */
    function take(name, fields, who = '') {
        const form = Object.hasOwn(forms, name) ? forms[name] : null, t = now();
        if (!form) return { status: 404, why: `There is no form ${name}.` };
        if (who) {
            const times = (asked.get(who) || []).filter((x) => t - x < HOUR);
            if (times.length >= (who === ANYBODY ? perHour * 10 : perHour)) return { status: 429, why: 'That was a lot at once. Please try again in an hour.' };
            asked.set(who, [...times, t]);
            if (asked.size > 5000) for (const [k, v] of asked) if (t - v.at(-1) > HOUR) asked.delete(k);
        }
        const kept = {}, wrong = [];
        for (const f of form.fields) {
            const v = String(fields[f.name] ?? '').replace(/\r\n/g, '\n').replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').trim();
            if (!v) { if (f.required) wrong.push(`${f.name} is empty`); continue; }
            if (v.length > f.most) wrong.push(`${f.name} is longer than ${f.most} letters`);
            if (f.type === 'email' && !/^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/.test(v)) wrong.push(`${f.name} is no address`);
            kept[f.name] = v;
        }
        const spam = spamOf({ ...kept, [TRAP]: fields[TRAP] }, texts);
        if (wrong.length && !fields[TRAP]) return { status: 422, why: `Please go back: ${wrong.join(', ')}.` };
        const answer = { at: new Date(t).toISOString(), form: name, fields: kept, ...(spam.score >= 3 ? { spam: spam.why } : {}) };
        fs.mkdirSync(require('path').dirname(file), { recursive: true });
        fs.appendFileSync(file, `${JSON.stringify(answer)}\n`);
        texts = [...texts.slice(-199), spam.text];
        // Whoever sends spam is not told that it was seen.
        if (!answer.spam) { try { onAnswer?.(answer); } catch (e) { console.error(`the answer is kept, but could not be passed on: ${e.message}`); } }
        return { status: 303, answer };
    }

    function handle(req, res) {
        // A site under a folder, or in another language, has its forms there too: /de/answers/ask.
        const path = req.url.replace(/[?#].*$/s, ''), at = path.lastIndexOf(prefix);
        if (at < 0) return false;
        const reply = (status, title, text, more = {}) => { const body = Buffer.from(page(title, text)); res.writeHead(status, { 'Content-Type': 'text/html; charset=utf-8', 'Content-Length': body.length, 'Cache-Control': 'no-store', ...more }); res.end(body); };
        if (req.method !== 'POST') { reply(405, 'Nothing to see', 'This address only takes what a form sends.', { Allow: 'POST' }); return true; }
        const { origin, host } = req.headers;
        if (origin && origin !== 'null' && origin.replace(/^https?:\/\//, '') !== host && !origins.includes(origin)) { reply(403, 'Not from there', 'This form belongs to another site.'); return true; }
        if (!/^application\/x-www-form-urlencoded\b/i.test(req.headers['content-type'] || '')) { reply(415, 'Not understood', 'A form is to be sent as a browser sends one.'); return true; }
        const pieces = [];
        let length = 0, over = false;
        req.on('data', (d) => { const b = Buffer.from(d); length += b.length; if (length <= MOST) pieces.push(b); else if (!over) { over = true; reply(413, 'Too long', 'That is more than this form takes.', { Connection: 'close' }); } });
        req.on('end', () => {
            if (over) return;
            const fields = {};
            for (const [k, v] of new URLSearchParams(Buffer.concat(pieces).toString('utf8'))) fields[k] = Object.hasOwn(fields, k) ? `${fields[k]}, ${v}` : v;
            const who = (proxy && String(req.headers['x-forwarded-for'] || '').split(',').pop().trim()) || (proxy ? '' : req.socket?.remoteAddress) || ANYBODY;
            let done;
            try { done = take(decodeURIComponent(path.slice(at + prefix.length).replace(/\/$/, '')), fields, who); } catch (e) { console.error(`an answer could not be kept: ${e.message}`); reply(500, 'That did not work', 'Your message could not be kept. Please try again later.'); return; }
            if (done.status === 303) { res.writeHead(303, { Location: thanks.startsWith('/') ? path.slice(0, at) + thanks : thanks, 'Content-Length': 0 }); res.end(); } else reply(done.status, 'Not sent yet', done.why);
        });
        return true;
    }

    const list = ({ form, spam = false } = {}) => read().filter((a) => (!form || a.form === form) && !!a.spam === spam);
    return {
        take, handle, list,
        /** A form's answers as a table. A value that a spreadsheet would take for a formula is made text. */
        csv(form) {
            const rows = list({ form }), names = ['at', ...new Set(rows.flatMap((a) => Object.keys(a.fields)))], cell = (v) => { const s = /^[=+\-@\t]/.test(v) ? `'${v}` : v; return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
            return [names, ...rows.map((a) => names.map((n) => (n === 'at' ? a.at : a.fields[n] ?? '')))].map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
        },
        /** A server for this alone, on this machine unless `host` says more: `{ port, close() }`. */
        listen({ port = 0, host = '127.0.0.1' } = {}) {
            const http = require('http').createServer((req, res) => { if (!handle(req, res)) { res.writeHead(404, { 'Content-Length': 0 }); res.end(); } });
            return new Promise((ready, failed) => { http.on('error', failed); http.listen(port, host, () => ready({ port: http.address().port, close: () => new Promise((done) => http.close(() => done())) })); });
        },
    };
}
