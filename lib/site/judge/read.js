// read.js — what is wrong with a page as a document and with a site as files:
// headings, names, addresses, meta and structured data, weight, unused rules.

import { linksOf, tagsOf } from '../html.js';
import { atRest, partsOf, readSheet, rulesIn } from '../sheet.js';
import { sizeOf } from '../images.js';
import { fileAt } from './frame.js';
import { nameOf } from './place.js';

const size = (data) => (typeof data === 'string' ? new TextEncoder().encode(data).length : data.length);
export const kb = (n) => (n < 10240 ? `${(n / 1024).toFixed(1)} kB` : n < 1024 * 1024 ? `${Math.round(n / 1024)} kB` : `${(n / 1048576).toFixed(1)} MB`);

/** The document of one page, as assistive technology and the keyboard have it. */
export function document_(v) {
    const { doc, say } = v, root = doc.documentElement, all = (s) => [...doc.querySelectorAll(s)], quiet = (el) => el.closest('[aria-hidden="true"], template');
    if (!root.getAttribute('lang')) say('lang', 'error', root, 'does not say its language (lang), so it is read aloud in the wrong voice');
    const heads = all('h1, h2, h3, h4, h5, h6').filter((h) => !quiet(h) && !h.closest('nav')), tops = heads.filter((h) => h.localName === 'h1');
    if (!tops.length) say('headings', 'error', root, 'has no h1: nothing says what the page is about');
    else if (tops.length > 1) say('headings', 'warning', tops[1], `is another h1; the first is \u201c${tops[0].textContent.trim()}\u201d`);
    let level = 0;
    for (const h of heads) {
        const n = +h.localName[1];
        if (n > level + 1 && level) say('headings', 'warning', h, `comes after a heading ${level}: heading ${level + 1} is left out`);
        else if (!level && n > 1 && tops.length) say('headings', 'warning', h, 'stands before the h1');
        if (!nameOf(h)) say('headings', 'error', h, 'is empty');
        level = n;
    }
    if (!doc.querySelector('main, [role="main"]')) say('landmark', 'warning', root, 'has no <main>, so nobody can go straight to its content');

    for (const img of all('img, area[href], input[type="image"]')) {
        const alt = img.getAttribute('alt');
        if (quiet(img) || img.getAttribute('role') === 'presentation') continue;
        const file = v.sourceOf(img);
        if (alt === null) say('alt', 'error', img, `has no alt${file ? ` (${file})` : ''}: say what it shows, or alt="" if it only decorates`);
        else if (/\.(jpe?g|png|webp|gif|svg|avif)$/i.test(alt.trim()) || /^(image|picture|photo|img|logo|untitled)\s*\d*$/i.test(alt.trim())) say('alt', 'warning', img, `has \u201c${alt}\u201d as alt, which does not say what it shows`);
    }
    for (const svg of all('svg')) if (!quiet(svg) && !svg.closest('a, button') && !svg.parentElement.closest('svg') && !nameOf(svg) && !svg.querySelector('title')?.textContent.trim() && svg.getAttribute('role') !== 'presentation') say('alt', 'note', svg, 'has neither a name (role="img" and aria-label) nor aria-hidden="true"');
    for (const img of all('img, video, iframe')) {
        if (img.localName === 'img' && (img.getAttribute('width') && img.getAttribute('height'))) continue;
        const s = v.win.getComputedStyle(img);
        if ((img.getAttribute('width') && img.getAttribute('height')) || (s.aspectRatio && s.aspectRatio !== 'auto') || /absolute|fixed/.test(s.position) || s.display === 'none') continue;
        const r = img.getBoundingClientRect();
        say('jump', 'warning', img, `has no width and height, so what is under it jumps${r.height > 1 ? ` by ${Math.round(r.height)} px` : ''} when it comes`);
    }

    for (const f of all('input:not([type="hidden"]), select, textarea')) {
        if (quiet(f) || nameOf(f)) continue;
        say('label', 'error', f, f.getAttribute('placeholder') ? `has only a placeholder (\u201c${f.getAttribute('placeholder')}\u201d), which goes when one types: give it a <label>` : 'has no label');
    }
    for (const el of all('a[href], button, [role="button"], summary')) {
        if (quiet(el)) { if (el.getAttribute('tabindex') !== '-1') say('label', 'warning', el, 'is hidden from screen readers, yet the keyboard comes to it'); continue; }
        const name = nameOf(el);
        if (!name) say('label', 'error', el, 'has no name: a screen reader says only that it is there');
        else if (el.localName === 'a' && /^(click here|here|more|read more|link|this|learn more|details)$/i.test(name)) say('label', 'warning', el, 'says nothing of where it goes, when it is read without what is round it');
        if (el.querySelector('a[href], button, input, select, textarea')) say('label', 'error', el, 'has another thing to press inside it');
    }
    for (const f of all('iframe')) if (!nameOf(f) && !f.getAttribute('title')) say('label', 'warning', f, 'has no title');
    for (const el of all('[tabindex]')) if (+el.getAttribute('tabindex') > 0) say('order', 'warning', el, `has tabindex ${el.getAttribute('tabindex')}: the keyboard goes to it before everything else`);
    const ids = new Set(), twice = new Set();
    for (const el of all('[id]')) { if (ids.has(el.id) && !twice.has(el.id)) { twice.add(el.id); say('id', 'warning', el, `has the id \u201c${el.id}\u201d, which another element has too`); } ids.add(el.id); }
    for (const el of all('[aria-labelledby], [aria-describedby], [popovertarget], label[for]')) for (const a of ['aria-labelledby', 'aria-describedby', 'popovertarget', 'for']) for (const id of (el.getAttribute(a) || '').split(/\s+/).filter(Boolean)) if (!ids.has(id)) say('id', 'error', el, `names \u201c${id}\u201d in ${a}, and no element has that id`);
}

const NEEDS = { Article: ['headline', 'datePublished', 'author'], BlogPosting: ['headline', 'datePublished', 'author'], NewsArticle: ['headline', 'datePublished', 'author'], Product: ['name'], Offer: ['price', 'priceCurrency'], FAQPage: ['mainEntity'], Question: ['name', 'acceptedAnswer'], BreadcrumbList: ['itemListElement'], Event: ['name', 'startDate', 'location'], Organization: ['name'], LocalBusiness: ['name', 'address'], Bakery: ['name', 'address'], Restaurant: ['name', 'address'], WebSite: ['name', 'url'], Person: ['name'], Recipe: ['name', 'image'] };

function* things(o) {
    if (Array.isArray(o)) { for (const x of o) yield* things(x); return; }
    if (!o || typeof o !== 'object') return;
    yield o;
    for (const k in o) if (typeof o[k] === 'object') yield* things(o[k]);
}

/** What stands in the head: title, description, viewport, canonical, icon, structured data. */
function meta(built, page, tags, say) {
    const metas = tags.filter((t) => t.name === 'meta'), of = (key) => metas.find((t) => t.attrs.name === key || t.attrs.property === key)?.attrs.content, title = tags.find((t) => t.name === 'title')?.text.replace(/\s+/g, ' ').trim(), description = of('description');
    if (!title) say('meta', 'error', page, 'has no title');
    else if (title.length > 70) say('meta', 'note', page, `has a title of ${title.length} letters; a list of results shows some 60`);
    const view = of('viewport');
    if (!view) say('meta', 'error', page, 'has no viewport meta: a phone shows it as a tiny desktop page');
    else if (/user-scalable\s*=\s*(no|0)|maximum-scale\s*=\s*1(\.0*)?\b/.test(view)) say('meta', 'error', page, 'does not let people zoom in (its viewport meta)');
    if (!metas.some((t) => t.attrs.charset || /content-type/i.test(t.attrs['http-equiv']))) say('meta', 'warning', page, 'does not say how its letters are written (<meta charset>)');
    if (!page.hidden) {
        if (!description) say('meta', 'warning', page, 'has no description for search results and links that are shared');
        else if (description.length > 180) say('meta', 'note', page, `has a description of ${description.length} letters, of which some 160 are shown`);
        const own = tags.filter((t) => t.name === 'link' && t.attrs.rel === 'canonical');
        if (!own.length) say('meta', 'note', page, 'does not say which address is its own (rel="canonical")');
        else { const at = fileAt(built, own[0].attrs.href, page.file); if (!/^https?:/.test(own[0].attrs.href)) say('meta', 'warning', page, 'has a canonical address that is not whole'); else if (at && !at.file) say('meta', 'error', page, `says its own address is ${own[0].attrs.href}, where nothing is`); }
        const pic = of('og:image');
        if (pic) { const at = fileAt(built, pic, page.file); if (!/^https?:/.test(pic)) say('meta', 'warning', page, 'has an og:image that is not a whole address, which most readers do not follow'); else if (at && !at.file) say('meta', 'error', page, `names ${pic} as its picture, and there is none`); }
    }
    for (const t of tags) {
        if (t.name !== 'script' || t.attrs.type !== 'application/ld+json') continue;
        let data;
        try { data = JSON.parse(t.text); } catch (e) { say('data', 'error', page, `has structured data that is no JSON: ${e.message}`); continue; }
        for (const o of things(data)) for (const type of [o['@type']].flat()) for (const k of NEEDS[type] || []) if (o[k] === undefined || o[k] === '') say('data', 'warning', page, `has structured data for a ${type} without ${k}`);
        for (const o of things(data)) for (const k of ['image', 'url', 'item']) if (typeof o[k] === 'string') { const at = fileAt(built, o[k], page.file); if (at && !at.file) say('data', 'warning', page, `has structured data that leads to ${o[k]}, where nothing is`); }
    }
    return { title, description };
}

const LIMITS = { html: [100, 'markup'], css: [60, 'style sheets'], js: [100, 'scripts'], first: [1000, 'what is loaded at once'] };

/** Every page as files: addresses, meta, weight. `say(fault, severity, page, what, { url })`. Gives each page's weight. */
export function files(built, say) {
    const ids = new Map(), texts = new Map(), weights = [], idsOf = (file) => {
        if (!ids.has(file)) ids.set(file, new Set(tagsOf(built.files.get(file)).flatMap((t) => [t.attrs.id, t.name === 'a' && t.attrs.name]).filter((x) => typeof x === 'string')));
        return ids.get(file);
    };
    const moved = new Map(Object.entries(built.redirects || {}).map(([k, v]) => [`${k.replace(/\/$/, '')}/`, v])), led = new Set();
    for (const page of built.pages) {
        const html = built.files.get(page.file), tags = tagsOf(html), { title, description } = meta(built, page, tags, say), weight = { html: size(html), css: 0, js: 0, images: 0, first: size(html) }, had = new Set();
        for (const [what, text] of [['title', title], ['description', description]]) if (text && !page.hidden) { const key = `${what}|${tags.find((t) => t.name === 'html')?.attrs.lang}|${text}`; if (texts.has(key)) say('meta', 'warning', page, `has the same ${what} as ${texts.get(key)}: \u201c${text}\u201d`); else texts.set(key, page.path); }
        for (const l of linksOf(html)) {
            const word = { a: 'a link', img: 'a picture', source: 'a picture', link: 'a link in its head', script: 'a script', form: 'a form' }[l.tag] || `a <${l.tag}>`;
            if (l.tag === 'a' && (!l.url.trim() || l.url === '#' || /^javascript:/i.test(l.url))) { say('link', 'error', page, `has a link that goes nowhere (href="${l.url}")`, { url: l.url }); continue; }
            if (/^https?:/i.test(l.url) || /^\/\//.test(l.url)) { try { new URL(l.url, 'https://x'); } catch { say('link', 'error', page, `has an address that is none: ${l.url}`, { url: l.url }); } }
            if (/^http:/i.test(l.url) && l.tag !== 'a') say('link', 'warning', page, `loads ${l.url} without https, which browsers refuse on a page that has it`, { url: l.url });
            if (/^mailto:[^?]*$/i.test(l.url) && !/^mailto:[^@\s]+@[^@\s]+\.[^@\s]+$/i.test(l.url)) say('link', 'error', page, `has an address for mail that is none: ${l.url}`, { url: l.url });
            const at = fileAt(built, l.url, page.file);
            if (!at) continue;
            if (l.tag === 'form' && !at.file) { say('link', 'note', page, `sends a form to ${l.url}, which is not part of the site: see that the server takes it`, { url: l.url }); continue; }
            if (!at.file) { say('link', 'error', page, `has ${word} to ${l.url}, where nothing is`, { url: l.url }); continue; }
            const to = moved.get(`${at.path.replace(/\/$/, '')}/`);
            if (to && l.tag === 'a') say('link', 'note', page, `has a link to ${l.url}, which only sends on to ${to}`, { url: l.url });
            if (l.tag === 'a') led.add(at.file);
            if (at.hash && /\.html?$/.test(at.file) && l.tag === 'a' && at.hash !== 'top' && !idsOf(at.file).has(at.hash) && !idsOf(at.file).has(decodeURIComponent(at.hash))) say('link', 'error', page, `has a link to ${l.url}, and ${at.file === page.file ? 'the page' : at.path} has no part called ${at.hash}`, { url: l.url });
            const sheet = l.tag === 'link' && /stylesheet/.test(l.attrs.rel);
            if (had.has(at.file) || !(sheet || l.tag === 'script' || (l.tag === 'img' && l.attr === 'src'))) continue;
            had.add(at.file);
            const n = size(built.files.get(at.file)), kind = sheet ? 'css' : l.tag === 'script' ? 'js' : 'images';
            weight[kind] += n;
            if (kind !== 'images' || l.attrs.loading !== 'lazy') weight.first += n;
            if (kind === 'images' && n > 400 * 1024) say('weight', 'warning', page, `has a picture of ${kb(n)}, ${l.url}: smaller sizes and a srcset would do`, { url: l.url });
        }
        for (const k in LIMITS) if (weight[k] > LIMITS[k][0] * 1024) say('weight', 'warning', page, `has ${kb(weight[k])} of ${LIMITS[k][1]}; ${LIMITS[k][0]} kB is a lot already`);
        weights.push({ page: page.path, ...weight });
    }
    for (const p of built.pages) if (!p.hidden && p.path !== '/' && p.file !== '/index.html' && !led.has(p.file)) say('link', 'warning', p, 'cannot be come to: no page has a link to it');
    return weights;
}

/** Rules of the sheets that no page has a use for. `test(doc)` for each page, then `left()`. */
export class Rules {
    constructor() { this.open = new Map(); this.bytes = 0; this.known = new Set(); }

    add(file, css) {
        if (this.known.has(file)) return;
        this.known.add(file);
        for (const r of rulesIn(readSheet(css))) {
            const length = r.selector.length + r.body.length + 5;
            this.bytes += length;
            this.open.set(`${file}|${r.under.join()}|${r.selector}`, { file, selector: r.selector, length, tests: partsOf(r.selector).map(atRest) });
        }
    }

    test(doc) {
        for (const [key, r] of this.open) if (r.tests.some((s) => { if (/\.is-|\[data-theme/.test(s)) return true; try { return doc.querySelector(s); } catch { return true; } })) this.open.delete(key);
    }

    left() { return [...this.open.values()]; }
}

/** Pictures far larger than they are shown. */
export function heavy(v) {
    for (const img of v.doc.querySelectorAll('img')) {
        const file = v.sourceOf(img), r = img.getBoundingClientRect();
        if (!file || img.getAttribute('srcset') || !(r.width > 0)) continue;
        const at = fileAt(v.built, file, v.page.file), data = at?.file && v.built.files.get(at.file);
        if (!data || typeof data === 'string' || data.length < 100 * 1024) continue;
        const s = sizeOf(data);
        if (s && s[0] > r.width * 3) v.say('weight', 'warning', img, `is ${s[0]} px wide and ${kb(data.length)}, and is shown ${Math.round(r.width)} px wide`);
    }
}
