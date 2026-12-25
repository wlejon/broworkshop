// site.js — a site as a program: pages and collections in, a folder of plain
// files out. `site(options)` reads what is asked for, `build()` writes it.

import { attrs, escape, fileOf, h, mapLinks, raw, resolve, slug, tagsOf, wordsOf } from './html.js';
import { line, markdown } from './markdown.js';
import { design, designCSS } from './design.js';
import { STYLE } from './style.js';
import { prune } from './sheet.js';
import { imageTag, sizeOf, sum, variantsOf } from './images.js';
import { SEARCH, THEME, THEME_FIRST, searchIndex } from './client.js';
import { atom, day, onward, robots, rss, sitemap, structured } from './feeds.js';
import { writeCalendars } from './events.js';
import { LAYOUTS } from './layouts.js';
import { columnsFor } from './sections.js';
import { nameOfLanguage, wordsFor } from './words.js';

// What another language of a site has from the first one, unless it says otherwise, and what is its own.
const SHARED = ['name', 'author', 'organization', 'currency', 'design', 'css', 'logo', 'icon', 'images', 'layouts', 'partials', 'search', 'themeButton', 'relative', 'drafts', 'picture', 'head', 'code', 'zone', 'today'];
const OWN = ['description', 'menu', 'action', 'footer', 'pages', 'collections', 'redirects', 'alt', 'words', 'language'];
const KNOWN = [...SHARED, ...OWN, 'url', 'lang', 'files', 'base', 'languages'];
const COLLECTION = ['path', 'title', 'description', 'items', 'layout', 'order', 'feed', 'perPage', 'list', 'groups', 'zone', 'months'];
const FEEDS = { true: ['rss'], rss: ['rss'], atom: ['atom'], both: ['rss', 'atom'] }, FEED = { rss: ['feed.xml', rss, 'application/rss+xml'], atom: ['atom.xml', atom, 'application/atom+xml'] };

const known = (o, keys, what) => { for (const k in o) if (!keys.includes(k)) throw new Error(`${what} has no option ${k}; it has ${keys.join(', ')}`); };
/** The first paragraph of a page, a line or two of it: what search engines are told of a page without a description. */
const firstWords = (html) => {
    const text = wordsOf(String(html).match(/<p(?: class="lead")?>([\s\S]*?)<\/p>/)?.[1] || '');
    return text.length <= 160 ? text : `${text.slice(0, 157).replace(/\s+\S*$/, '')}\u2026`;
};
const whole = (path) => { const p = path.startsWith('/') ? path : `/${path}`; return p.endsWith('/') || /\.\w+$/.test(p) ? p : `${p}/`; };

/** What a page's parts are written with. One is made for each page as it is written. */
class Context {
    constructor(build, page) {
        Object.assign(this, { build, site: build.site, page, words: build.site.words, ids: new Set(['content', 'menu', 'side']), headings: [], told: [], needs: new Set(), seen: false, root: build.site.options.relative ? '../'.repeat(fileOf(page.path).split('/').length - 2) : '' });
        const partial = (name, args) => this.partial(name, args), picture = (src, o) => this.picture(src, { ...o, sizes: '(min-width: 46rem) 44rem, 100vw' });
        this.how = { ids: this.ids, partial, picture, code: build.site.options.code };
    }

    /** An id no other element of the page has. */
    id(title) {
        const base = slug(wordsOf(line(title)));
        let id = base, n = 2;
        while (this.ids.has(id)) id = `${base}-${n++}`;
        this.ids.add(id);
        return id;
    }

    line(text) { return text instanceof Object ? text : line(text, this.how); }

    text(body) {
        if (body instanceof Object) return body;
        const { html, headings } = markdown(body, this.how);
        this.headings.push(...headings);
        return html;
    }

    plain(body) { return wordsOf(markdown(body, { partial: () => '' }).html); }
    items(name) { return this.build.collection(name).items; }

    date(d) { return new Intl.DateTimeFormat(this.site.options.lang, { dateStyle: 'long', timeZone: 'UTC' }).format(new Date(`${day(d)}T00:00:00Z`)); }

    /** A picture by its name among the site's `images`, or by its address. The first of a page is loaded at once. */
    picture(name, o = {}) {
        const eager = o.eager ?? !this.seen;
        this.seen = true;
        if (/^https?:/.test(name)) return h`<img${attrs({ src: name, alt: o.alt ?? '', title: o.title, width: o.width, height: o.height, loading: eager ? null : 'lazy' })}>`;
        return imageTag(this.build.picture(name), { ...o, eager });
    }

    partial(name, args = {}) {
        const make = this.site.options.partials[name];
        if (!make) throw new Error(`there is no partial ${name}; there are: ${Object.keys(this.site.options.partials).join(', ') || 'none'}`);
        return make(args, this);
    }
}

class Build {
    /** `main` is the build of the first language, and `prefix` where this one is under it, such as `/de`. */
    constructor(site, main = null, prefix = '') {
        this.site = site;
        this.main = main;
        this.prefix = prefix;
        this.family = [this];
        this.files = new Map();
        this.pictures = new Map();
        this.pages = [];
        this.lists = new Map();
    }

    collection(name) {
        const c = this.lists.get(name);
        if (!c) throw new Error(`there is no collection ${name}; there are: ${[...this.lists.keys()].join(', ') || 'none'}`);
        return c;
    }

    picture(name) {
        if (this.pictures.has(name)) return this.pictures.get(name);
        const { images, files } = this.site.options, source = images[name] ?? images[name.replace(/^\/images\/|\.\w+$/g, '')];
        let p;
        if (source !== undefined) {
            const own = source && typeof source === 'object' && 'src' in source;
            p = variantsOf(name.replace(/^\/images\/|\.\w+$/g, ''), own ? source.src : source, own ? source : {});
            for (const f of [p.files, ...(p.also || []).map((a) => a.files)].flat()) this.files.set(f.path, f.data);
        } else if (files[name] !== undefined) {
            const data = this.read(name), size = sizeOf(data);
            if (!size) throw new Error(`${name} is not a picture that can be read`);
            p = { width: size[0], height: size[1], files: [{ path: name, data, width: size[0] }] };
        } else throw new Error(`there is no picture ${name}; there are: ${[...Object.keys(images), ...Object.keys(files)].join(', ') || 'none'}`);
        p = { name, ...p };
        this.pictures.set(name, p);
        return p;
    }

    /** A file of the site's own: bytes, text to be written, or `{ from: path }` to be read. */
    read(path) {
        const v = this.site.options.files[path];
        if (v && typeof v === 'object' && 'from' in v) return new Uint8Array(require('fs').readFileSync(v.from));
        return v;
    }

    /** All pages there will be, from the pages asked for, the collections and what the site adds. */
    gather() {
        const o = this.site.options, add = (page, where) => {
            if (this.pages.some((p) => p.path === page.path)) throw new Error(`two pages are at ${page.path}`);
            if (!page.title) throw new Error(`the page ${page.path} has no title${where ? ` (${where})` : ''}`);
            this.pages.push(page);
            return page;
        };
        for (const [path, page] of Object.entries(o.pages)) add({ layout: 'page', ...page, path: whole(path) });
        for (const [name, c] of Object.entries(o.collections)) {
            known(c, COLLECTION, `the collection ${name}`);
            const path = whole(c.path || name), layout = c.layout || 'article', items = c.items.filter((i) => !i.draft || o.drafts).map((i) => add({ layout, ...i, path: i.path ? whole(i.path) : whole(`${path}${i.slug ?? slug(i.title)}`), collection: name }, `collection ${name}`));
            const by = c.order || (layout === 'event' ? 'start' : items.some((i) => i.date) ? 'newest' : items.some((i) => i.order !== undefined) ? 'order' : 'given');
            if (by === 'newest') items.sort((a, b) => String(day(b.date || 0)).localeCompare(String(day(a.date || 0))));
            else if (by === 'order') items.sort((a, b) => (a.order ?? 1e9) - (b.order ?? 1e9));
            else if (by === 'start') items.sort((a, b) => new Date(a.start) - new Date(b.start));
            else if (by !== 'given') throw new Error(`a collection's order is newest, order, start or given, and not ${by}`);
            if (c.feed && !FEEDS[c.feed]) throw new Error(`a collection's feed is rss, atom or both, and not ${c.feed}`);
            const list = { name, ...c, path, items, layout, feeds: c.feed ? FEEDS[c.feed].map((kind) => ({ kind, path: path + FEED[kind][0] })) : [] };
            this.lists.set(name, list);
            if (c.list === false || items.some((i) => i.path === path)) continue;
            if (layout === 'event') { add({ layout: 'events', title: c.title || name, description: c.description, path, of: name }); continue; }
            const each = c.perPage || Infinity, count = Math.max(1, Math.ceil(items.length / each));
            for (let n = 1; n <= count; n++) {
                const at = (k) => (k === 1 ? path : `${path}page/${k}/`);
                add({ layout: 'list', title: n === 1 ? c.title || name : `${c.title || name}, ${this.site.words.page} ${n}`, description: n === 1 ? c.description : `${c.description || c.title || name} (${this.site.words.page} ${n}/${count})`, path: at(n), of: name, items: items.slice((n - 1) * each, n * each), newer: n > 1 ? at(n - 1) : null, older: n < count ? at(n + 1) : null });
            }
        }
        if (o.search) add({ layout: 'search', title: this.site.words.search, description: `${this.site.words.search}: ${o.name}`, path: '/search/', hidden: true });
        if (!this.pages.some((p) => p.path === '/404.html')) add({ layout: 'missing', title: this.site.words.missing, description: this.site.words.missingText, path: '/404.html', hidden: true });
    }

    /** The pages above a page and itself: what stands in its trail. */
    trail(page) {
        const out = [{ title: this.site.words.home, path: '/' }];
        if (page.path === '/' || page.path === '/404.html') return out;
        const parts = page.path.split('/').filter(Boolean);
        for (let i = 1; i < parts.length; i++) { const p = this.pages.find((x) => x.path === `/${parts.slice(0, i).join('/')}/`); if (p && p.path !== '/') out.push(p); }
        return [...out, page];
    }

    /** The same page in another language of the site, by its path in the first one (`same`), or undefined. */
    partner(page, other) {
        const key = page.same ? whole(page.same) : page.path;
        return other.pages.find((p) => (p.same ? whole(p.same) : p.path) === key);
    }

    /**
     * How a page addresses another: under `base`, or for a folder opened from a disk by the way from
     * one file to the other. `lang:de:/about/` is a page in another language.
     */
    link(url, from) {
        const m = url.match(/^lang:([\w-]+):(.*)$/s), asked = m ? m[2] : url;
        if (!asked.startsWith('/') || asked.startsWith('//')) return url;
        const [, path, rest] = asked.match(/^([^?#]*)(.*)$/s), shared = !m && this.main && this.main.site.options.files[path] !== undefined;
        const root = (m ? this.family.find((b) => b.site.options.lang === m[1]).prefix : shared ? '' : this.prefix) + path;
        // A server shows the 404 page at any address, so its links are from the root.
        if (this.site.options.relative && from === '/404.html') return root + rest;
        if (!this.site.options.relative) return this.family[0].site.options.base + root.slice(1) + rest;
        const to = fileOf(root).slice(1).split('/'), at = (this.prefix + fileOf(from)).slice(1).split('/').slice(0, -1);
        while (at.length && to.length > 1 && at[0] === to[0]) { at.shift(); to.shift(); }
        return '../'.repeat(at.length) + to.join('/') + rest;
    }

    shell(ctx, inside) {
        const { site, page } = ctx, o = site.options, w = site.words, here = (url) => (url === page.path ? 'page' : url !== '/' && page.path.startsWith(url) ? 'true' : null), full = site.whole;
        const title = page.path === '/' ? page.head || (page.title === o.name ? o.name : `${o.name}: ${page.title}`) : `${page.title} \u00b7 ${o.name}`, description = page.description || ctx.about || firstWords(inside) || o.description;
        const picName = page.picture || o.picture, pic = picName && !/^https?:/.test(picName) ? this.picture(picName) : null, picture = pic ? full((pic.files.find((f) => f.width >= 1200) || pic.files.at(-1)).path) : picName;
        const graph = [...structured(site, page, { whole: full, trail: this.trail(page), picture }), ...ctx.told, ...[page.data || []].flat()];
        const feeds = [...this.lists.values()].flatMap((c) => c.feeds.map((f) => ({ ...f, title: `${o.name}: ${c.title || c.name}` }))), scripts = [o.themeButton && '/site.js', ctx.needs.has('find') && '/search.js'].filter(Boolean);
        const same = page.hidden ? [] : this.family.map((b) => [b, this.partner(page, b)]).filter(([, p]) => p && !p.hidden), tongues = same.length > 1 ? same.map(([b, p]) => [b.site.options.lang, b.site.whole(p.path)]) : [];
        if (tongues.length && same[0][0] === this.family[0]) tongues.push(['x-default', tongues[0][1]]);
        const menu = o.menu.map(([text, url]) => h`<li><a${attrs({ href: url, 'aria-current': here(url) })}>${text}</a></li>`);
        if (o.search) menu.push(h`<li><a${attrs({ href: '/search/', 'aria-current': here('/search/') })}>${w.search}</a></li>`);
        for (const b of this.family) if (b !== this) { const { lang, language } = b.site.options; menu.push(h`<li><a${attrs({ href: `lang:${lang}:${this.partner(page, b)?.path || '/'}`, lang, hreflang: lang })}>${language || nameOfLanguage(lang)}</a></li>`); }
        if (o.themeButton) menu.push(h`<li><button type="button" data-side hidden aria-pressed="false">${w.dark}</button></li>`);
        if (o.action) menu.push(h`<li><a class="button" href="${o.action[1]}">${o.action[0]}</a></li>`);
        return h`<!DOCTYPE html>
<html lang="${o.lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
${description && h`<meta name="description" content="${description}">
`}${page.path !== '/404.html' && h`<link rel="canonical" href="${full(page.path)}">
`}${tongues.map(([lang, url]) => h`<link rel="alternate" hreflang="${lang}" href="${url}">
`)}${page.hidden && h`<meta name="robots" content="noindex">
`}<meta property="og:site_name" content="${o.name}">
<meta property="og:type" content="${page.layout === 'article' ? 'article' : 'website'}">
<meta property="og:title" content="${page.title}">
${description && h`<meta property="og:description" content="${description}">
`}<meta property="og:url" content="${full(page.path)}">
${picture && h`<meta property="og:image" content="${picture}">
<meta property="og:image:alt" content="${page.picture ? page.alt || page.title : o.alt || o.name}">
`}<meta name="twitter:card" content="${picture ? 'summary_large_image' : 'summary'}">
<meta name="theme-color" content="${site.design.light.ground}"${site.design.dark && raw(' media="(prefers-color-scheme: light)"')}>
${site.design.dark && h`<meta name="theme-color" content="${site.design.dark.ground}" media="(prefers-color-scheme: dark)">
`}<link rel="icon" href="/icon.svg" type="image/svg+xml">
${o.themeButton && h`<script>${raw(THEME_FIRST)}</script>
`}<link rel="stylesheet" href="/site.css">
${feeds.map((f) => h`<link rel="alternate" type="${FEED[f.kind][2]}" title="${f.title}" href="${f.path}">
`)}${graph.length > 0 && h`<script type="application/ld+json">${raw(JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }).replace(/</g, '\\u003c'))}</script>
`}${scripts.includes('/search.js') && h`<script src="/search-index.js" defer></script>
`}${scripts.map((s) => h`<script src="${s}" defer></script>
`)}${o.head && raw(o.head)}</head>
<body>
<a class="skip" href="#content">${w.skip}</a>
<header class="top"><div class="wrap bar">
<a class="brand" href="/">${o.logo && raw(o.logo.replace(/<svg\b/, '<svg aria-hidden="true"'))}${o.name}</a>
${menu.length > 0 && h`<button class="menu-button" type="button" popovertarget="menu"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M2 5h16M2 10h16M2 15h16" stroke="currentColor" stroke-width="2"/></svg>${w.menu}</button>
<nav class="menu" id="menu" popover aria-label="${w.menu}"><ul>
${menu.map((m) => h`${m}
`)}</ul></nav>
`}</div></header>
${inside}
<footer class="foot"><div class="wrap">
${o.footer.parts?.length > 0 && h`<div class="foot-parts ${columnsFor(o.footer.parts.length, 4)}">
${o.footer.parts.map((p) => h`<div><h2>${p.title}</h2>${p.links ? h`<ul>${p.links.map(([t, u]) => h`<li><a href="${u}">${t}</a></li>`)}</ul>` : h`<p>${ctx.line(p.text)}</p>`}</div>
`)}</div>
`}<p${o.footer.parts?.length > 0 && raw(' class="last"')}>${ctx.line(o.footer.last || `\u00a9 ${o.name}`)}</p>
</div></footer>
</body>
</html>
`;
    }

    run() {
        const { site, files } = this, o = site.options;
        for (const path in o.files) files.set(path, this.read(path));
        const written = new Map();
        for (const page of this.pages) {
            const ctx = new Context(this, page), layout = o.layouts[page.layout] || LAYOUTS[page.layout];
            if (!layout) throw new Error(`the page ${page.path} asks for a layout ${page.layout}; there are ${[...Object.keys(LAYOUTS), ...Object.keys(o.layouts)].join(', ')}`);
            try { written.set(page, { html: String(this.shell(ctx, layout(ctx, page))), ctx }); } catch (e) { throw new Error(`${page.path}: ${e.message}`, { cause: e }); }
        }

        // The sheet, with only what the pages have a use for.
        const has = { classes: new Set(), ids: new Set(), tags: new Set(), attrs: new Set() };
        for (const { html } of written.values()) {
            for (const t of tagsOf(html)) {
                has.tags.add(t.name);
                for (const a in t.attrs) has.attrs.add(a);
                if (typeof t.attrs.class === 'string') for (const c of t.attrs.class.split(/\s+/)) has.classes.add(c);
                if (typeof t.attrs.id === 'string') has.ids.add(t.attrs.id);
            }
        }
        if (o.search) for (const t of ['ul', 'li', 'h2', 'h3', 'p']) has.tags.add(t);
        const css = prune(`${designCSS(site.design, { button: o.themeButton, url: (u) => this.link(u, '/site.css') })}\n${STYLE}\n${o.css}`, has);
        files.set('/site.css', css);
        if (o.themeButton) files.set('/site.js', `{${THEME}}\n`);
        if (o.search) {
            // The addresses are from the site's root; a page says how it gets there (`data-root`).
            const pages = this.pages.filter((p) => !p.hidden && p.layout !== 'list' && p.layout !== 'events');
            files.set('/search-index.js', `self.siteIndex = ${JSON.stringify(searchIndex(pages.map((p) => ({ url: this.link(p.path, '/'), title: p.title, summary: p.description, headings: written.get(p).ctx.headings.map((x) => wordsOf(x.html)), html: written.get(p).html.match(/<main\b[\s\S]*<\/main>/)?.[0] })))).replace(/</g, '\\u003c')};\n`);
            files.set('/search.js', `{${SEARCH}}\n`);
        }

        const mark = new Map(['/site.css', '/site.js', '/search.js', '/search-index.js'].filter((f) => files.has(f)).map((f) => [f, `${f}?v=${sum(files.get(f))}`]));
        for (const [page, { html }] of written) files.set(fileOf(page.path), mapLinks(html, (u) => this.link(mark.get(u) || u, page.path)));
        const open = this.pages.filter((p) => !p.hidden);
        files.set('/sitemap.xml', sitemap(open, site.whole));
        if (!this.main && !files.has('/robots.txt')) files.set('/robots.txt', robots(this.family.map((b) => b.site.whole('/sitemap.xml'))));
        if (!files.has('/icon.svg')) files.set('/icon.svg', o.icon || o.logo || icon(o.name, site.design));
        for (const c of this.lists.values()) {
            for (const f of c.feeds) files.set(f.path, FEED[f.kind][1]({ title: `${o.name}: ${c.title || c.name}`, description: c.description, path: c.path, feed: f.path, items: c.items, lang: o.lang, whole: site.whole, author: o.author || o.name }));
            if (c.layout === 'event' && c.items.length) writeCalendars(this, c);
        }
        const moved = Object.entries(o.redirects);
        for (const [from, to] of moved) {
            const file = fileOf(whole(from));
            if (files.has(file)) throw new Error(`${from} is to send on to ${to}, but there is a page there`);
            files.set(file, onward(this.link(to, whole(from)), /^https?:/.test(to) ? to : site.whole(to), o.lang));
        }
        if (moved.length) files.set('/_redirects', moved.map(([from, to]) => `${o.base}${from.replace(/^\//, '')} ${to.startsWith('/') ? o.base + to.slice(1) : to} 301\n`).join(''));

        const { prefix } = this, under = (p) => (p.startsWith('/') ? prefix + p : p);
        return {
            name: o.name, origin: site.origin, base: o.relative ? '/' : o.base, design: site.design, files, redirects: Object.fromEntries(moved.map(([from, to]) => [under(whole(from)), under(to)])),
            pages: this.pages.map((p) => ({ path: under(p.path), file: under(fileOf(p.path)), title: p.title, layout: p.layout, lang: o.lang, hidden: !!p.hidden, ...(p.from ? { from: p.from } : {}) })),
        };
    }
}

/** Builds a site in all its languages: the first at the root, each other one in a folder of its name. */
function buildAll(made) {
    const o = made.options, main = new Build(made), family = [main];
    for (const [lang, own] of Object.entries(o.languages)) {
        if (!/^[a-z]{2,3}(-[A-Za-z0-9]+)*$/.test(lang) || lang === o.lang) throw new Error(`${lang} is no other language: give one such as de or pt-BR`);
        known(own, [...SHARED, ...OWN], `the language ${lang}`);
        const shared = Object.fromEntries(SHARED.filter((k) => o[k] !== undefined).map((k) => [k, k === 'design' ? made.design : o[k]])), base = `${o.base}${lang}/`;
        try { family.push(new Build(site({ ...shared, ...own, lang, url: made.origin + base, base }), main, `/${lang}`)); } catch (e) { throw new Error(`${lang}: ${e.message}`); }
    }
    for (const b of family) { b.family = family; b.gather(); }
    const [first, ...others] = family.map((b) => { try { return b.run(); } catch (e) { if (b === main) throw e; throw new Error(`${b.site.options.lang}: ${e.message}`, { cause: e }); } });
    others.forEach((r, i) => {
        for (const [file, data] of r.files) {
            const to = file === '/_redirects' ? file : family[i + 1].prefix + file;
            if (to === '/_redirects') first.files.set(to, (first.files.get(to) || '') + data);
            else if (first.files.has(to)) throw new Error(`${to} is of the language ${family[i + 1].site.options.lang}, and the site has a file there already`);
            else first.files.set(to, data);
        }
        first.pages.push(...r.pages); Object.assign(first.redirects, r.redirects);
    });
    return first;
}

/** A letter on the site's colour, where no icon is given. */
const icon = (name, made) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="${Math.min(32, made.decisions.corners * 2)}" fill="${made.light.accent}"/><text x="32" y="45" text-anchor="middle" font-family="${escape(made.faces.heads)}" font-size="38" font-weight="700" fill="${made.light['on-accent']}">${escape([...name][0].toUpperCase())}</text></svg>\n`;

/**
 * A site. README.md has every option; the least is `name`, `url` and `pages`.
 * `build()` gives `{ files, pages, design, origin, base, redirects }`, `files`
 * a Map from a path such as `/about/index.html` to text or bytes. `change(more)`
 * is the same site with other options, for trying something out.
 */
export function site(options) {
    known(options, KNOWN, 'a site');
    for (const k of ['name', 'url', 'pages']) if (!options[k]) throw new Error(`a site needs ${k}`);
    if (!/^https?:\/\/[^/]+/.test(options.url)) throw new Error(`url is the whole address, such as https://example.org, and not ${options.url}`);
    const url = new URL(options.url), o = { lang: 'en', description: '', menu: [], footer: {}, collections: {}, images: {}, files: {}, redirects: {}, layouts: {}, partials: {}, languages: {}, css: '', base: whole(url.pathname), ...options }, origin = url.origin;
    for (const p in o.files) if (!p.startsWith('/')) throw new Error(`files are named by their place, such as /${p}, and not ${p}`);
    const made = {
        options: o, origin, words: { ...wordsFor(o.lang), ...o.words }, design: o.design?.steps ? o.design : design(o.design),
        whole: (path) => origin + o.base + (resolve(path, '/')?.path ?? path).slice(1) + (path.includes('#') ? path.slice(path.indexOf('#')) : ''),
        build: () => buildAll(made),
        change: (more) => site({ ...options, ...more }),
    };
    return made;
}
