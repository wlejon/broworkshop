// lib/survey/give/server.js: the questionnaire given over a small server of its
// own, on this machine alone or on the home network. The app needs the `net`
// permission in its bro.json for either.

import { count, fail, percent } from '../common.js';
import { secret } from './answers.js';
import { answersOf, begin, page, plain, take, unpack, welcome } from './page.js';

const BIGGEST = 512 * 1024;     // bytes of a sent form
const HEADERS = { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'" };

const bare = (address) => String(address || '').replace(/^::ffff:/i, '').replace(/%.*$/, '').toLowerCase();
/** Whether an address is this machine's or one that only a home or office network has. */
export function isNear(address) {
    const a = bare(address);
    return /^(?:127\.|10\.|192\.168\.|169\.254\.|172\.(?:1[6-9]|2\d|3[01])\.)/.test(a) || a === '::1' || /^f[cd][0-9a-f]{2}:|^fe[89ab][0-9a-f]:/.test(a);
}

/** The addresses other machines of the home network reach this one by. */
export const homeAddresses = () => Object.values(require('os').networkInterfaces()).flat().filter((n) => n.family === 'IPv4' && !n.internal && isNear(n.address) && !n.address.startsWith('169.254.')).map((n) => n.address);

/**
 * Gives a questionnaire to people and keeps what they answer in `answers`.
 * @param {Answers} answers
 * @param {{ to?: 'here' | 'home', port?: number, until?: Date, most?: number, onAnswer?: Function }} [options]
 *   `to: 'here'` (the default) answers this machine alone, `'home'` the home network
 *   and nobody beyond it. It closes itself to answers after `until` or `most` people.
 * @returns {Promise<{ url, urls, port, notes, link(code), sentence, close() }>} `url` is the
 *   link to give; without its last word the server gives nothing. With codes
 *   (`answers.invite(n)`) each person needs `link(code)`.
 */
export function give(answers, { to = 'here', port = 0, until = null, most = null, onAnswer = null } = {}) {
    if (to !== 'here' && to !== 'home') fail(`a questionnaire is given to "here" or "home", not "${to}"; this server is not made for the open internet`);
    const s = answers.survey, key = secret(8), codes = !!answers.codes, sent = new Set(), hosts = new Set(['localhost', '127.0.0.1', ...(to === 'home' ? homeAddresses() : [])]);
    if (to === 'home' && hosts.size === 2) fail('this machine has no address on a home network just now');
    const notes = to === 'home' ? ['The page comes over the home network without encryption: whoever runs that network could read along.'] : [];
    const closed = () => (until && Date.now() > +until ? 'The time for answering is over.' : most && answers.count >= most ? 'Enough people have answered.' : null);

    const answer = (req, body) => {
        const [, first, code = null, ...rest] = req.url.replace(/[?#].*$/s, '').split('/');
        if (first !== key || rest.length) return [404, plain('Nothing here', 'Look at the link again: every letter counts.')];
        const state = answers.codeState(code), base = `/${key}${code ? `/${code}` : ''}`;
        if (codes && state !== 'free') return state === 'used' ? [200, plain('Answered already', 'With this link somebody has answered. Thank you.')] : [404, plain('Nothing here', 'This link needs the code that came with it; look at it again.')];
        const over = closed();
        if (over) return [200, plain('Closed', `${over} Thank you all the same.`)];
        if (req.method === 'GET' || req.method === 'HEAD') return [200, welcome(s, { ...begin(crypto.getRandomValues(new Uint32Array(1))[0]), once: secret(12) }, { action: base, codes, notes })];
        const form = new URLSearchParams(body), before = unpack(form.get('state'));
        if (!before) return [400, plain('That did not arrive whole', 'Please open the link again.')];
        if (sent.has(before.once)) return [200, plain('Thank you', s.thanks)];
        const now = take(s, before, form);
        if (!now.state.pages.length && !now.finished) return [200, welcome(s, now.state, { action: base, codes, notes })];
        if (!now.finished) {
            const on = now.state.pages[now.state.pages.length - 1];
            if (now.state.pages.length > before.pages.length) { if (!before.pages.length) answers.noteBegun(); answers.noteReached(on[0]); }
            return [200, page(s, now.state, { faults: now.faults, nudge: now.nudge, action: base })];
        }
        const { kept } = answers.add(answersOf(now.state), { code });
        if (typeof before.once === 'string') sent.add(before.once);
        if (kept) onAnswer?.(answers.count);
        return [200, plain('Thank you', kept ? s.thanks : 'You answered nothing, so nothing was kept.')];
    };

    const http = require('http').createServer((req, res) => {
        const reply = (status, text, more) => { const data = Buffer.from(text); res.writeHead(status, { ...HEADERS, 'Content-Length': data.length, ...more }); res.end(req.method === 'HEAD' ? undefined : data); };
        // A page elsewhere may have a name of its own lead to this machine; it gets nothing. Nor does anybody from beyond the network.
        if (!hosts.has(String(req.headers.host || '').replace(/:\d+$/, '').toLowerCase()) || !isNear(req.socket?.remoteAddress)) return reply(403, plain('Not from here', 'This questionnaire is for this network alone.'));
        if (!['GET', 'HEAD', 'POST'].includes(req.method)) return reply(405, plain('Not that way', 'Open the link in a browser.'), { Allow: 'GET, HEAD, POST' });
        const parts = [];
        let size = 0;
        req.on('data', (c) => { size += c.length; if (size <= BIGGEST) parts.push(c); });
        req.on('end', () => {
            if (size > BIGGEST) return reply(413, plain('Too long', 'That is more than can be kept.'));
            let status, text;
            try { [status, text] = answer(req, Buffer.concat(parts).toString()); } catch (e) { console.log(`survey: a page could not be made: ${e.stack || e}`); [status, text] = [500, plain('Something went wrong here', 'Nothing of yours is lost: go back one page and send it again.')]; }
            reply(status, text);
        });
    });
    return new Promise((ready, failed) => {
        http.on('error', failed);
        http.listen(port, to === 'home' ? '0.0.0.0' : '127.0.0.1', () => {
            const at = http.address().port, urls = [...hosts].filter((h) => h !== 'localhost' && (to === 'here') === (h === '127.0.0.1')).map((h) => `http://${h}:${at}/${key}`);
            ready({
                port: at, urls, url: urls[0], notes,
                link: (code) => `${urls[0]}/${code}`,
                get sentence() { const n = answers.count; return `${to === 'home' ? 'Open on the home network' : 'Open on this machine'} at ${urls[0]}: ${count(n, 'person has', 'people have')} answered${answers.invited ? ` (${percent(n / answers.invited)} of those asked)` : ''}${closed() ? `. ${closed()}` : '.'}`; },
                close: () => { answers.save(); return new Promise((done) => http.close(() => done())); },
            });
        });
    });
}
