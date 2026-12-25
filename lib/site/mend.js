// mend.js — puts right what has one right answer, and leaves the rest to whoever
// makes the site: no alt is invented here, and no colour chosen.

import { attrs, editTags, escape, tagsOf } from './html.js';
import { atRest, partsOf, readSheet } from './sheet.js';
import { sizeOf } from './images.js';
import { fileAt } from './judge/frame.js';

/** The sheet without rules that no page has an element for; what a script names stays. */
function useful(css, docs, scripts) {
    const gone = [];
    const kept = (part) => {
        const s = atRest(part), names = [...s.matchAll(/[.#]([\w-]+)/g)].map((m) => m[1]);
        if (names.some((n) => n.startsWith('is-') || scripts.includes(n)) || /\[data-/.test(s)) return true;
        return docs.some((d) => { try { return d.querySelector(s); } catch { return true; } });
    };
    const write = (list, from, to) => {
        let out = '', at = from;
        for (const r of list) {
            if (r.kind === 'rule') {
                const parts = partsOf(r.selector), left = parts.filter(kept);
                if (left.length === parts.length) continue;
                gone.push(...parts.filter((p) => !left.includes(p)));
                out += css.slice(at, r.at) + (left.length ? `\n${left.join(', ')} { ${r.body} }` : '');
                at = r.end;
            } else if (r.rules?.length) {
                const open = css.indexOf('{', r.at + r.name.length) + 1, inside = write(r.rules, open, r.end - 1);
                out += css.slice(at, r.at) + (inside.trim() ? css.slice(r.at, open) + inside + '}' : '');
                at = r.end;
            }
        }
        return out + css.slice(at, to);
    };
    return { css: write(readSheet(css), 0, css.length).replace(/\n\s*\n+/g, '\n'), gone };
}

/**
 * Mends a site as files: what `site()`, its `build()` or `readSite()` gives.
 * Gives `{ built, did }`: a new built site, and `[{ page, what }]`. It puts in
 * sizes of pictures, language, viewport, charset and canonical address where they
 * are missing, lets people zoom, takes a tabindex over 0 back to 0, leads links
 * past redirects and to the address with its slash, and takes unused rules out.
 * `lang` is the language where no page says one. `rules: false` leaves the sheets.
 */
export function mend(given, { lang, rules = true } = {}) {
    const from = given.build ? given.build() : given, built = { ...from, files: new Map(from.files) }, did = [];
    const all = built.pages.map((p) => ({ page: p, html: built.files.get(p.file) })), counts = new Map(), base = built.base || '/';
    for (const { html } of all) { const l = tagsOf(html).find((t) => t.name === 'html')?.attrs.lang; if (typeof l === 'string') counts.set(l, (counts.get(l) || 0) + 1); }
    const speaks = lang || [...counts].sort((a, b) => b[1] - a[1])[0]?.[0], moved = new Map(Object.entries(built.redirects || {}).map(([k, v]) => [`${k.replace(/\/$/, '')}/`, v]));
    let sized = false;

    for (const { page, html } of all) {
        const say = (what) => did.push({ page: page.path, what }), tags = tagsOf(html), metas = tags.filter((t) => t.name === 'meta');
        let out = editTags(html, (name, a) => {
            let changed = false;
            const set = (k, v, what) => { a[k] = v; changed = true; say(what); };
            if (name === 'html' && !a.lang && speaks) set('lang', speaks, `says its language now: ${speaks}`);
            if (name === 'img' && typeof a.src === 'string' && !a.width && !a.height) {
                const at = fileAt(built, a.src, page.file), size = at?.file && sizeOf(built.files.get(at.file));
                if (size) { a.width = Math.round(size[0]); set('height', Math.round(size[1]), `keeps room for ${a.src}: ${a.width} by ${Math.round(size[1])}`); sized = true; }
            }
            if (Number(a.tabindex) > 0) set('tabindex', 0, `leaves the order of the keyboard as it is written (tabindex was ${a.tabindex})`);
            if (name === 'meta' && a.name === 'viewport' && /user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0*)?\b/.test(a.content)) set('content', a.content.split(',').filter((s) => !/user-scalable|maximum-scale/.test(s)).map((s) => s.trim()).join(', '), 'lets people zoom in');
            if (name === 'a' && typeof a.href === 'string' && a.href) {
                const at = fileAt(built, a.href, page.file), to = at && moved.get(`${at.path.replace(/\/$/, '')}/`), hash = at?.hash ? `#${at.hash}` : '', way = (p) => (/^https?:/.test(a.href) ? built.origin : '') + base + p.slice(1);
                if (to) { const was = a.href; set('href', to.startsWith('/') ? way(to) + hash : to, `leads from ${was} straight to ${to}`); } else if (at?.file?.endsWith('/index.html') && !at.path.endsWith('/') && !/index\.html$/.test(at.path)) { const was = a.href; set('href', was.replace(/^[^?#]+/, (p) => `${p}/`), `has the whole address of ${at.path}/`); }
            }
            return changed ? a : null;
        });
        const head = [];
        if (!metas.some((t) => t.attrs.charset || /content-type/i.test(t.attrs['http-equiv']))) { head.push('<meta charset="utf-8">'); say('says how its letters are written'); }
        if (!metas.some((t) => t.attrs.name === 'viewport')) { head.push('<meta name="viewport" content="width=device-width, initial-scale=1">'); say('fits a phone\u2019s window (viewport)'); }
        if (!page.hidden && !tags.some((t) => t.name === 'link' && t.attrs.rel === 'canonical')) { head.push(`<link rel="canonical" href="${escape(built.origin + base + page.path.slice(1))}">`); say('says its own address (canonical)'); }
        if (head.length) {
            const at = tagsOf(out).find((t) => t.name === 'head' && !t.close) || tagsOf(out).find((t) => t.name === 'html' && !t.close);
            if (at) out = `${out.slice(0, at.end)}\n${head.join('\n')}${out.slice(at.end)}`; else out = head.join('\n') + out;
        }
        if (out !== html) built.files.set(page.file, out);
    }

    const sheets = [...built.files].filter(([f, t]) => f.endsWith('.css') && typeof t === 'string');
    if (rules && sheets.length) {
        const parser = new DOMParser(), docs = all.map(({ page }) => parser.parseFromString(built.files.get(page.file), 'text/html'));
        const scripts = [...[...built.files].filter(([f, t]) => /\.m?js$/.test(f) && typeof t === 'string').map(([, t]) => t), ...all.flatMap(({ html }) => tagsOf(html).filter((t) => t.name === 'script').map((t) => t.text))].join('\n');
        for (const [file, css] of sheets) {
            const { css: out, gone } = useful(css, docs, scripts);
            if (!gone.length) continue;
            built.files.set(file, out);
            did.push({ page: file, what: `is ${css.length - out.length} letters shorter, without rules that nothing has a use for: ${gone.slice(0, 8).join('  ')}${gone.length > 8 ? `  and ${gone.length - 8} more` : ''}` });
        }
    }
    // A picture with its size written on it must still keep its shape where the sheet makes it narrower.
    if (sized && !sheets.some(([, css]) => /\bimg\b[^{}]*\{[^}]*height:\s*auto/.test(css))) {
        const rule = ':where(img[width][height]) { height: auto; }\n';
        if (sheets.length) built.files.set(sheets[0][0], built.files.get(sheets[0][0]) + rule);
        else for (const { page } of all) built.files.set(page.file, built.files.get(page.file).replace(/<\/head>/i, `<style${attrs({})}>${rule}</style></head>`));
    }
    return { built, did };
}
