// serve.js — a site looked at in any browser while it is made. It answers this
// machine alone, and a page reloads itself when the site has changed.

import { typeOf } from './judge/frame.js';

const ASK = '/__version', LOCAL = /^(localhost|127\.0\.0\.1)(:\d+)?$/i;
// Asked for once a second rather than held open: a browser allows few open lines to one server.
const RELOAD = `<script>(() => { let at; setInterval(async () => { try { const v = await (await fetch('${ASK}', { cache: 'no-store' })).text(); if (at && v !== at) location.reload(); at = v; } catch {} }, 1000); })();</script>`;

/**
 * Serves a site on 127.0.0.1. `make` is a built site, a `site()`, or a function
 * that gives either. `{ port, url, update(make), error, close() }` comes when it
 * listens: `update` shows another site, or makes the same one again. With
 * `watch: dir` a change in that folder calls `make` again. A `make` that throws
 * leaves the site as it was, and the page says what went wrong. `answers` (of
 * answers.js) takes what the site's forms send.
 */
export function serve(make, { port = 0, watch, reload = true, answers, log } = {}) {
    let built = null, version = 0, source = make, wait = 0, looker = null;
    const server = {
        error: null,
        update(next = source) {
            source = next;
            try {
                const made = typeof source === 'function' ? source() : source;
                built = made.build ? made.build() : made;
                server.error = null;
            } catch (e) {
                server.error = e;
                log?.(`the site could not be made: ${e.message}`);
                if (!built) throw e;
            }
            version++;
            return server;
        },
        close() { looker?.close(); clearTimeout(wait); return new Promise((done) => http.close(() => done())); },
    };
    server.update();

    const answer = (path) => {
        const base = built.base || '/', at = path.startsWith(base) ? `/${path.slice(base.length)}` : null;
        if (at === null) return path === '/' ? { status: 302, to: base } : { status: 404 };
        // Before the files: a redirect has a page too, for hosts that know nothing better.
        const bare = (p) => p.replace(/^\/|\/$/g, ''), to = at !== '/' && Object.entries(built.redirects || {}).find(([k]) => bare(k) === bare(at))?.[1];
        if (to) return { status: 301, to: to.startsWith('/') ? base + to.slice(1) : to };
        const file = [at, `${at}index.html`].find((f) => built.files.has(f));
        if (file) return { status: 200, file };
        if (built.files.has(`${at}/index.html`)) return { status: 301, to: `${path}/` };
        return { status: 404 };
    };
    const http = require('http').createServer((req, res) => {
        const reply = (status, type, data, more) => { const body = typeof data === 'string' ? Buffer.from(data) : data; res.writeHead(status, { 'Content-Type': type, 'Content-Length': body.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...more }); res.end(req.method === 'HEAD' ? undefined : body); };
        // Another site's page may have a name of its own lead to this machine; it gets nothing.
        if (!LOCAL.test(req.headers.host || '')) return reply(403, 'text/plain', 'This server is for this machine alone.');
        if (answers?.handle(req, res)) return undefined;
        if (req.method !== 'GET' && req.method !== 'HEAD') return reply(405, 'text/plain; charset=utf-8', 'A finished site only gives; a form needs the server that it names.', { Allow: 'GET, HEAD' });
        let path;
        try { path = decodeURIComponent(req.url.replace(/[?#].*$/s, '')); } catch { return reply(400, 'text/plain', 'That is no address.'); }
        if (path === ASK) return reply(200, 'text/plain', String(version));
        const found = answer(path);
        if (found.to) return reply(found.status, 'text/plain', '', { Location: encodeURI(found.to) });
        const file = found.file || (built.files.has('/404.html') ? '/404.html' : null);
        if (!file) return reply(404, 'text/plain', 'There is nothing here.');
        let data = built.files.get(file);
        if (reload && /\.html?$/.test(file)) {
            const wrong = server.error && `<pre style="position:fixed;inset:auto 0 0 0;z-index:9999;margin:0;padding:16px;background:#7a1212;color:#fff;white-space:pre-wrap;font:14px monospace">${String(server.error.message).replace(/&/g, '&amp;').replace(/</g, '&lt;')}</pre>`;
            data = data.replace(/<\/body>|$/i, (end) => `${wrong || ''}${RELOAD}${end}`);
        }
        log?.(`${found.status} ${req.url}`);
        return reply(found.status, typeOf(file), data);
    });
    if (watch) {
        // An editor writes a file in several steps; the site is made once they are done.
        looker = require('fs').watch(watch, { recursive: true }, () => { clearTimeout(wait); wait = setTimeout(() => server.update(), 150); });
        looker.on('error', (e) => log?.(`the folder is not watched any more: ${e.message}`));
    }
    return new Promise((ready, failed) => {
        http.on('error', failed);
        http.listen(port, '127.0.0.1', () => {
            server.port = http.address().port;
            server.url = `http://127.0.0.1:${server.port}${built.base || '/'}`;
            ready(server);
        });
    });
}
