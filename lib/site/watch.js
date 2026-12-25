// watch.js — a site looked at again and again: what broke since the last time,
// what was mended, and which pages came, went or changed.

import { editTags, linksOf, tagsOf } from './html.js';
import { siteOf, readSite } from './folder.js';
import { sum } from './images.js';
import { judge } from './judge/index.js';

const WAIT = 20000, LARGEST = 20 * 1024 * 1024;

/** One address fetched: `{ status, url, type, data }`, or `{ status: 0, why }` when nothing answers. */
async function get(url, take = fetch) {
    const stop = new AbortController(), timer = setTimeout(() => stop.abort(), WAIT);
    try {
        const res = await take(url, { signal: stop.signal }), type = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
        if (+res.headers.get('content-length') > LARGEST) return { status: res.status, url: res.url || url, type, data: null };
        const data = /^text\/|json|javascript|xml/.test(type) ? await res.text() : new Uint8Array(await res.arrayBuffer());
        return { status: res.status, url: res.url || url, type, data };
    } catch (e) {
        return { status: 0, url, why: stop.signal.aborted ? `did not answer within ${WAIT / 1000} s` : `cannot be reached (${e.message})` };
    } finally { clearTimeout(timer); }
}

/** A page from elsewhere as something to look at only: its scripts, handlers and frames do nothing, since here they would run with what the app may do. */
export const still = (html) => editTags(html, (name, a) => {
    let changed = false;
    for (const k of Object.keys(a)) if (/^on/.test(k) || (name === 'iframe' && /^src(doc)?$/.test(k)) || (/^(object|embed)$/.test(name) && /^(data|src)$/.test(k)) || (typeof a[k] === 'string' && /^\s*javascript:/i.test(a[k]))) { delete a[k]; changed = true; }
    if (name === 'script' && a.type !== 'application/ld+json') { a.type = 'text/plain'; changed = true; }
    return changed ? a : null;
});

/**
 * Goes through a site from its first page by its links, and takes what the pages
 * are made of: `{ built, broken, away, cut }`. `broken` are its own addresses that
 * do not answer as they should, `[{ url, status, why, pages }]`; `away` the
 * addresses of other sites with the pages they stand on; `cut` whether there was
 * more than `most` pages.
 */
export async function crawl(start, { most = 100, take, progress } = {}) {
    const first = new URL(start), origin = first.origin, files = new Map(), seen = new Map(), broken = new Map(), away = new Map(), redirects = {}, queue = [], add = (map, key, page, more = {}) => { if (!map.has(key)) map.set(key, { url: key, pages: new Set(), ...more }); if (page) map.get(key).pages.add(page); };
    const want = (url, page, asset, read = false) => {
        let u;
        try { u = new URL(url, page ? origin + page : start); } catch { return; }
        if (!/^https?:$/.test(u.protocol)) return;
        if (u.origin !== origin) { if (read) add(away, u.href.replace(/#.*$/, ''), page); return; }
        const path = u.pathname, had = seen.get(path);
        if (had) { had.pages.add(page); return; }
        const entry = { path, pages: new Set([page]), asset };
        seen.set(path, entry); queue.push(entry);
    };
    want(start, null);
    let pages = 0, cut = false, sitemap = false;
    // Assets go first: a page is judged only with all that it is made of.
    const next = () => { const i = queue.findIndex((q) => q.asset); return queue.splice(i < 0 ? 0 : i, 1)[0]; };
    while (queue.length) {
        const q = next();
        if (!q.asset && pages >= most) { cut = true; continue; }
        progress?.(q.path);
        const got = await get(origin + q.path, take), to = new URL(got.url);
        if (got.status < 200 || got.status >= 400) { q.why = got.why || `answers ${got.status}`; q.status = got.status; broken.set(q.path, q); if (!files.size && !pages) break; continue; }
        if (to.origin !== origin) continue;
        if (to.pathname !== q.path) {
            // A slash put behind an address is how servers are; anything else is a page that moved.
            if (to.pathname !== `${q.path}/`) redirects[q.path] = to.pathname;
            if (seen.has(to.pathname)) continue;
            seen.set(to.pathname, q);
        }
        if (got.data === null) continue;
        const path = to.pathname, html = got.type === 'text/html';
        files.set(!html || /\.html?$/i.test(path) ? decode(path) : `${decode(path).replace(/\/$/, '')}/index.html`, html ? still(got.data) : got.data);
        if (html) {
            pages++;
            // Where a form is sent is not asked: it is no page, and a visit is no answer.
            for (const l of linksOf(got.data)) if (l.tag !== 'form') want(l.url, path, !/^(a|area|iframe)$/.test(l.tag) && !(l.tag === 'link' && !/stylesheet|icon/.test(String(l.attrs.rel))), l.tag === 'a');
            if (!sitemap) { sitemap = true; const map = await get(`${origin}/sitemap.xml`, take); if (map.status === 200 && typeof map.data === 'string') for (const m of map.data.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)) want(m[1].replace(/&amp;/g, '&'), '/sitemap.xml', false); }
        } else if (got.type === 'text/css') for (const m of got.data.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)) if (!/^data:/.test(m[1])) want(new URL(m[1], origin + path).href, path, true);
    }
    const list = (map) => [...map.values()].map((b) => ({ url: b.url || b.path, status: b.status, why: b.why, pages: [...b.pages].filter(Boolean) }));
    const built = { ...siteOf(files, { url: `${origin}/`, name: origin }), redirects };
    return { built, broken: list(broken), away: list(away), cut };
}
const decode = (p) => { try { return decodeURIComponent(p); } catch { return p; } };

/** What a fault is known by from one time to the next: numbers in it may differ. */
const keyOf = (f) => [f.fault, f.page, f.selector || '', f.what.replace(/\d+(\.\d+)?/g, '#')].join('|');

/**
 * Looks at a site and says what is different since the last time. `target` is an
 * address, a folder, or a site. `file` is where the last time is remembered.
 *
 * Gives `{ ok, first, down, broke, mended, still, pages: { new, gone, changed },
 * text }`: `broke` are faults that were not there the last time (the first time
 * all), `mended` those that are gone; notes are left out unless `notes`. `ok` is
 * that nothing broke. A site that does not answer at all is `down`, and what was
 * known of it stays, so that the next time is not told as if all were new.
 *
 * `others: true` also asks other sites whether the addresses that lead there are
 * alive. `most` pages are looked at. The rest goes to `judge`: `widths`, `fine`.
 */
export async function watch(target, { file, others = false, most = 100, notes = false, take, progress, now = new Date(), ...how } = {}) {
    const fs = file && require('fs'), before = file && fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : null, far = typeof target === 'string' && /^https?:/i.test(target), name = typeof target === 'string' ? target : target.name || target.options?.name || 'site';
    if (before && before.of !== name) throw new Error(`${file} remembers ${before.of}, and not ${name}: give each site a file of its own`);
    let built, faults = [], cut = false;
    const say = (fault, severity, page, what) => faults.push({ fault, severity, page, selector: null, what, where: page });
    const write = (state) => { if (!file) return; fs.mkdirSync(require('path').dirname(file), { recursive: true }); fs.writeFileSync(`${file}.new`, JSON.stringify(state, null, 1)); fs.renameSync(`${file}.new`, file); };
    if (far) {
        const c = await crawl(target, { most, take, progress });
        ({ built, cut } = c);
        if (!built.pages.length) {
            const what = `${target} ${c.broken[0]?.why || 'gives no page'}`, since = before?.down || now.toISOString();
            write({ ...(before || { of: name, faults: [], pages: {} }), down: since });
            return { ok: false, first: !before, down: true, broke: [{ fault: 'down', severity: 'error', page: '/', selector: null, what, where: '/' }], mended: [], still: [], pages: { new: [], gone: [], changed: [] }, text: `${what}${before?.down ? `, since ${since.slice(0, 16).replace('T', ' ')} UTC at least` : ''}.` };
        }
        for (const b of c.broken) say('link', 'error', b.pages[0] || '/', `The address ${b.url} ${b.why}${b.pages.length ? `; ${b.pages.length === 1 ? `${b.pages[0]} leads` : `${b.pages[0]} and ${b.pages.length - 1} more lead`} there` : ''}`);
        if (others) for (const a of c.away.slice(0, 200)) { progress?.(a.url); const got = await get(a.url, take); if (got.status === 0 || got.status === 404 || got.status === 410 || got.status >= 500) say('away', 'warning', a.pages[0] || '/', `The address ${a.url} on ${a.pages[0]} ${got.why || `answers ${got.status}`}`); }
        // Links were followed for real. Where not all was fetched, what is said of addresses in the head may be wrong too.
        how = { ...how, fine: [...(how.fine || []), 'link', ...(cut ? ['meta', 'data', 'unused'] : [])] };
    } else built = typeof target === 'string' ? readSite(target) : target.build ? target.build() : target;
    const report = await judge(built, { ...how, progress });
    faults = [...faults, ...report.faults].filter((f) => notes || f.severity !== 'note').map(({ fault, severity, page, selector, what, where }) => ({ fault, severity, page, selector, what, where }));

    const pages = Object.fromEntries(built.pages.map((p) => { const html = built.files.get(p.file), main = html.match(/<main\b[\s\S]*<\/main>/i)?.[0] || html; return [p.path, { title: p.title || tagsOf(html).find((t) => t.name === 'title')?.text || '', sum: sum(main) }]; }));
    const had = new Map((before?.faults || []).map((f) => [keyOf(f), f])), have = new Set(faults.map(keyOf)), first = !before || !Object.keys(before.pages).length, old = before?.pages || {};
    const broke = faults.filter((f) => !had.has(keyOf(f))), mended = [...had].filter(([k]) => !have.has(k)).map(([, f]) => f), stays = faults.filter((f) => had.has(keyOf(f)));
    // Of pages that were not come to this time nothing is known.
    const diff = first ? { new: [], gone: [], changed: [] } : { new: Object.keys(pages).filter((p) => !old[p]), gone: cut ? [] : Object.keys(old).filter((p) => !pages[p]), changed: Object.keys(pages).filter((p) => old[p] && old[p].sum !== pages[p].sum) };
    write({ of: name, at: now.toISOString(), faults, pages });

    const line = (f) => `  ${f.severity.padEnd(7)} ${f.where}: ${f.what}${f.selector ? `  [${f.selector}]` : ''}`, count = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`, out = [first ? `${name}: looked at for the first time, ${count(built.pages.length, 'page')}.` : `${name}: ${count(built.pages.length, 'page')}, since ${before.at ? before.at.slice(0, 16).replace('T', ' ') : 'the last time'} UTC.`];
    if (before?.down) out.push(`It answers again; it did not on ${before.down.slice(0, 16).replace('T', ' ')} UTC.`);
    if (cut) out.push(`Only ${most} pages were looked at; there are more.`);
    if (broke.length) out.push(first ? 'What is wrong:' : 'What broke:', ...broke.map(line)); else out.push(first ? 'Nothing is wrong.' : 'Nothing broke.');
    if (mended.length) out.push('What was mended:', ...mended.map(line));
    if (stays.length) out.push(`${count(stays.length, 'fault')} from before ${stays.length === 1 ? 'is' : 'are'} still there.`);
    for (const [k, word] of [['new', 'New'], ['gone', 'Gone'], ['changed', 'Changed']]) if (diff[k].length) out.push(`${word}: ${diff[k].slice(0, 20).join('  ')}${diff[k].length > 20 ? `  and ${diff[k].length - 20} more` : ''}`);
    return { ok: !broke.length, first, down: false, broke, mended, still: stays, pages: diff, text: out.join('\n') };
}
